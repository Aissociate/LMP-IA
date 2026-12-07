import { supabase } from '../lib/supabase';
import { ContextService, MarketContext } from '../services/contextService';
import { CreationDetails, PieceReview, PieceSource, ReviewIssue, Workspace } from '../types';
import { MARKET_TYPES, PIECE_CATALOG, PROCEDURES, PieceDefinition } from '../components/Creation/pieceCatalog';
import { BUDGET, formatDocuments, gatherContext, toSources } from './contextLibrary';
import { formatWritten } from './contextLibrary';
import { AgentStep, StepListener, TeamConfig, isAgentEnabled, loadTeamConfig, runAgent, runAgentJson } from './harness';

/**
 * Chaîne de création d'un dossier de consultation.
 *
 *   Direction    : le directeur de consultation arrête le cadrage, le juriste le sécurise.
 *   Spécialistes : pour chaque pièce, le documentaliste choisit les sources, le rédacteur rédige.
 *   Contrôle     : le contrôleur rend un verdict ; s'il relève un défaut sérieux, le rédacteur
 *                  corrige puis la pièce repasse au contrôle.
 *   Direction    : contrôle final de cohérence entre toutes les pièces.
 */

const contextService = ContextService.getInstance();

export interface SourceDocument {
  name: string;
  text: string;
}

export interface BriefAnalysis {
  title: string;
  reference: string;
  budget: number;
  details: CreationDetails;
}

export interface CreationContext {
  userId: string;
  config: TeamConfig;
  buyer: Workspace;
  market: MarketContext;
  /** Donneur d'ordre, fiche marché et documents sources, déjà mis en forme. */
  baseBlocks: string[];
  marketSources: PieceSource[];
}

export interface PieceResult {
  content: string;
  review: PieceReview | null;
  sources: PieceSource[];
}

export interface CoherenceIssue {
  pieces: string[];
  probleme: string;
  correction: string;
}

export interface CoherenceReport {
  coherent: boolean;
  synthese: string;
  incoherences: CoherenceIssue[];
}

function formatSourceDocuments(documents: SourceDocument[]): string {
  const usable = documents.filter(d => d.text && d.text.trim().length > 20);
  if (usable.length === 0) return '';
  let remaining = BUDGET.market;
  const parts: string[] = [];
  usable.forEach((doc, index) => {
    if (remaining <= 0) return;
    const text = doc.text.length > remaining ? `${doc.text.slice(0, remaining)}\n[… document tronqué]` : doc.text;
    remaining -= text.length;
    parts.push(`## [M${index + 1}] ${doc.name}\n${text}`);
  });
  return `=== DOCUMENTS DU MARCHÉ ===\n(Documents fournis pour CE marché : ils priment sur tout le reste.)\n\n${parts.join('\n\n')}\n=== FIN : DOCUMENTS DU MARCHÉ ===`;
}

/** L'analyste du besoin transforme la demande libre et les documents fournis en fiche marché. */
export async function analyseBrief(params: {
  userId: string;
  buyer: Workspace;
  brief: string;
  documents: SourceDocument[];
  onStep?: StepListener;
}): Promise<BriefAnalysis> {
  const config = await loadTeamConfig(params.userId, 'creation');
  const year = new Date().getFullYear();
  const result = await runAgentJson<Record<string, any>>({
    config,
    agentKey: 'analyste_besoin',
    label: 'Analyse la demande et prépare la fiche du marché',
    context: [
      contextService.formatBuyerForPrompt(params.buyer),
      formatSourceDocuments(params.documents),
      `=== DEMANDE DE L'ACHETEUR ===\n${params.brief.trim()}\n=== FIN DE LA DEMANDE ===`,
    ],
    task: `Prépare la fiche de ce marché à partir de la demande et des documents fournis.
- "type_marche" doit être l'une de ces valeurs : ${MARKET_TYPES.join(' | ')}.
- "procedure" doit être l'une de ces valeurs : ${PROCEDURES.join(' | ')}. Choisis-la d'après le montant estimé et le type de marché ; sans montant, propose la procédure adaptée (MAPA).
- "description_besoin" est une description structurée et détaillée du besoin (contexte, prestations attendues, volumes, contraintes), fidèle à la demande, sans rien inventer.
- "criteres_attribution" : reprends les critères habituels de l'acheteur s'ils sont connus, sinon propose des critères pondérés adaptés.
- "questions" : les points importants que rien ne permet de déduire et que l'acheteur doit confirmer (5 au plus, formulés comme des questions courtes).
- Laisse une chaîne vide pour toute information qui ne peut pas être déduite. "montant_estime_ht" vaut 0 s'il est inconnu.`,
    shape: `{"objet": "intitulé court et précis du marché", "reference_proposee": "ex : ${year}-XX-001", "type_marche": "", "procedure": "", "montant_estime_ht": 0, "duree": "", "lieu_execution": "", "cpv": "", "allotissement": "", "criteres_attribution": "", "variantes_autorisees": false, "description_besoin": "", "clauses_particulieres": "", "questions": [""]}`,
    maxTokens: 12000,
    onStep: params.onStep,
    describe: r => String(r.objet || ''),
  });

  // La fiche est un formulaire : un champ inconnu reste vide plutôt que de contenir « [À compléter] ».
  const text = (value: unknown) => {
    const clean = typeof value === 'string' ? value.trim() : '';
    return /^\[?\s*(à|a) compl[ée]ter[^\]]*\]?\.?$/i.test(clean) || /^non précisé/i.test(clean) ? '' : clean;
  };
  const pick = (value: unknown, allowed: string[], fallback: string) =>
    allowed.find(a => a.toLowerCase() === text(value).toLowerCase()) || fallback;

  return {
    title: text(result.objet).slice(0, 200),
    reference: (text(result.reference_proposee) || `${year}-001`).slice(0, 50),
    budget: Math.max(0, Number(result.montant_estime_ht) || 0),
    details: {
      market_type: pick(result.type_marche, MARKET_TYPES, 'Services'),
      procedure: pick(result.procedure, PROCEDURES, PROCEDURES[0]),
      duration: text(result.duree),
      execution_place: text(result.lieu_execution),
      cpv: text(result.cpv),
      lots: text(result.allotissement),
      award_criteria: text(result.criteres_attribution) || params.buyer.details?.usual_criteria || '',
      variants_allowed: result.variantes_autorisees === true,
      needs: text(result.description_besoin) || params.brief.trim(),
      specific_clauses: text(result.clauses_particulieres),
      brief: params.brief.trim(),
      open_questions: Array.isArray(result.questions) ? result.questions.map(text).filter(Boolean).slice(0, 5) : [],
    },
  };
}

/** Charge tout ce qui est propre au marché : son donneur d'ordre, sa fiche, ses documents. */
export async function loadCreationContext(marketId: string, userId: string): Promise<CreationContext> {
  const [config, market] = await Promise.all([
    loadTeamConfig(userId, 'creation'),
    contextService.loadMarketContext(marketId, supabase),
  ]);
  if (!market) throw new Error('Marché introuvable');
  const buyer = await contextService.loadWorkspace(market.workspace_id, supabase);
  if (!buyer) throw new Error("Donneur d'ordre introuvable pour ce marché");

  const documents: SourceDocument[] = (market.documents || []).map(d => ({
    name: d.name,
    text: [d.analysis_result ? `Analyse : ${d.analysis_result}` : '', d.extracted_content || ''].filter(Boolean).join('\n\n'),
  }));
  const usable = documents.filter(d => d.text.trim().length > 20);

  return {
    userId,
    config,
    buyer,
    market,
    baseBlocks: [
      contextService.formatBuyerForPrompt(buyer),
      formatSourceDocuments(usable),
      contextService.formatCreationMarketForPrompt({ ...market, documents: [] }),
    ],
    marketSources: usable.map((d, i) => ({ ref: `M${i + 1}`, title: d.name, origin: 'marche' as const })),
  };
}

/**
 * Ordre de rédaction : chaque pièce s'appuie sur celles qui la précèdent. Le besoin
 * technique d'abord, puis les prix, les clauses, les règles de la consultation, et
 * enfin les pièces qui résument l'ensemble. L'ordre d'affichage du dossier ne change pas.
 */
export const WRITING_ORDER = ['cctp', 'bpu_dqe', 'ccap', 'rc', 'grille_analyse', 'ae', 'aapc'];

const writingRank = (type: string) => {
  const rank = WRITING_ORDER.indexOf(type);
  return rank === -1 ? WRITING_ORDER.length : rank;
};

export const inWritingOrder = <T extends { type: string }>(defs: T[]): T[] =>
  [...defs].sort((a, b) => writingRank(a.type) - writingRank(b.type));

export interface WrittenPiece {
  def: PieceDefinition;
  content: string;
}

const writtenBlock = (previous: WrittenPiece[]) =>
  formatWritten(
    'PIÈCES DÉJÀ RÉDIGÉES DU MÊME DOSSIER',
    "Elles font foi : reprends exactement leur objet, leurs lots, durées, délais, critères, pondérations, pénalités et forme des prix, et ne renvoie qu'à des articles qui y existent",
    inWritingOrder(previous.map(p => ({ type: p.def.type, title: `${p.def.shortName} — ${p.def.title}`, content: p.content })))
  );

const framingBlock = (framing?: string) =>
  framing?.trim() ? `=== NOTE DE CADRAGE (à suivre dans toutes les pièces) ===\n${framing.trim()}\n=== FIN DE LA NOTE DE CADRAGE ===` : '';

/**
 * Direction : le directeur de consultation arrête le cadrage commun à toutes les pièces,
 * puis le juriste le vérifie. La note est enregistrée avec le marché.
 */
export async function buildFraming(ctx: CreationContext, onStep?: StepListener): Promise<string> {
  let framing = await runAgent({
    config: ctx.config,
    agentKey: 'chef_projet',
    label: 'Arrête le cadrage du marché',
    context: ctx.baseBlocks,
    task: `Rédige la note de cadrage de ce marché : la référence commune que tous les rédacteurs suivront pour que les pièces soient cohérentes. En 400 mots au plus, sous forme de liste : objet exact, procédure et son fondement, forme du marché et des prix, allotissement, durée et reconductions, critères et pondération, délais (publicité, remise des offres, validité des offres), CCAG applicable, pièces contractuelles et leur ordre de priorité, pénalités et garanties, points de vigilance. Tranche chaque choix de rédaction que la fiche laisse ouvert (reconduction expresse ou tacite, forme des prix, délai de validité des offres, pénalités…) : retiens la solution la plus sûre et la plus courante pour ce type de marché et signale-la par « (proposé) ». Réserve « [À compléter] » aux faits que seul l'acheteur connaît.`,
    maxTokens: 8000,
    onStep,
  });

  if (isAgentEnabled(ctx.config, 'juriste')) {
    try {
      const legal = await runAgent({
        config: ctx.config,
        agentKey: 'juriste',
        label: 'Vérifie la procédure, les seuils et les délais',
        context: [...ctx.baseBlocks, framingBlock(framing)],
        task: `Vérifie la note de cadrage : procédure au regard du montant et du type de marché, seuils, délais minimaux, CCAG applicable, clauses obligatoires. Rends la note de cadrage corrigée et complète, dans la même forme, en ajoutant à la fin une rubrique « Points juridiques à respecter » (5 points au plus). Ne rends que la note.`,
        maxTokens: 8000,
        temperature: 0.2,
        onStep,
      });
      if (legal.length > 200) framing = legal;
    } catch (e) {
      console.warn('[Création] Vérification juridique ignorée :', (e as Error).message);
    }
  }

  const details: CreationDetails = { ...(ctx.market.creation_details || {}), framing };
  const { error } = await supabase.from('markets').update({ creation_details: details }).eq('id', ctx.market.id);
  if (error) console.warn('[Création] Cadrage non enregistré :', error.message);
  ctx.market = { ...ctx.market, creation_details: details };
  return framing;
}

export const REVIEW_SHAPE = `{"verdict": "conforme ou a_corriger", "note": 0, "defauts": [{"gravite": "bloquant, important ou mineur", "passage": "courte citation du passage concerné", "probleme": "ce qui ne va pas", "correction": "ce qu'il faut écrire à la place"}], "points_a_confirmer": ["information que l'utilisateur doit vérifier ou compléter"]}`;

export function normalizeReview(raw: Record<string, any>, corrections: number): PieceReview {
  const gravities: ReviewIssue['gravite'][] = ['bloquant', 'important', 'mineur'];
  const issues: ReviewIssue[] = (Array.isArray(raw.defauts) ? raw.defauts : [])
    .map((d: any) => ({
      gravite: gravities.find(g => String(d?.gravite || '').toLowerCase().includes(g)) || 'mineur',
      passage: String(d?.passage || '').slice(0, 400),
      probleme: String(d?.probleme || '').slice(0, 600),
      correction: String(d?.correction || '').slice(0, 600),
    }))
    .filter((d: ReviewIssue) => d.probleme);
  const serious = issues.some(i => i.gravite !== 'mineur');
  return {
    verdict: serious ? 'reserves' : 'conforme',
    score: Math.max(0, Math.min(100, Math.round(Number(raw.note) || 0))),
    issues,
    points_a_confirmer: (Array.isArray(raw.points_a_confirmer) ? raw.points_a_confirmer : []).map((p: any) => String(p)).filter(Boolean).slice(0, 12),
    corrections,
    checked_at: new Date().toISOString(),
  };
}

export const formatIssues = (issues: ReviewIssue[]) =>
  issues.map((i, n) => `${n + 1}. [${i.gravite}] ${i.probleme}${i.passage ? `\n   Passage : « ${i.passage} »` : ''}${i.correction ? `\n   Correction attendue : ${i.correction}` : ''}`).join('\n');

async function reviewPiece(ctx: CreationContext, def: PieceDefinition, content: string, corrections: number, onStep?: StepListener, previous: WrittenPiece[] = []): Promise<PieceReview> {
  const raw = await runAgentJson<Record<string, any>>({
    config: ctx.config,
    agentKey: 'controleur',
    label: corrections ? `Recontrôle la pièce corrigée : ${def.shortName}` : `Contrôle la pièce : ${def.shortName}`,
    context: [...ctx.baseBlocks, framingBlock(ctx.market.creation_details?.framing), writtenBlock(previous), `=== PIÈCE À CONTRÔLER : ${def.title} ===\n${content}\n=== FIN DE LA PIÈCE ===`],
    task: `Contrôle cette pièce. Relève :
- tout fait (nom, adresse, SIRET, montant, date, référence, délai) qui ne figure pas dans le contexte ou le contredit : gravité « bloquant » ;
- toute incohérence avec la note de cadrage ou la fiche du marché : « bloquant » ou « important » ;
- toute contradiction avec une pièce déjà rédigée (objet, lots, durée, délais, critères, pondération, pénalités, forme des prix) ou tout renvoi à un article qui n'y existe pas : « important » ;
- toute clause obligatoire manquante, irrégulière ou inadaptée à la procédure : « important » ;
- les rubriques attendues absentes ou bâclées : « important » ; les maladresses de forme : « mineur ».
Les mentions « [À compléter] » ne sont pas des défauts : liste-les dans "points_a_confirmer" avec l'information attendue.
"note" est une note sur 100. "verdict" vaut "a_corriger" dès qu'il y a un défaut bloquant ou important, sinon "conforme". Sois factuel et ne signale que des défauts réels.`,
    shape: REVIEW_SHAPE,
    maxTokens: 12000,
    onStep,
    describe: r => {
      const n = Array.isArray(r.defauts) ? r.defauts.length : 0;
      return n ? `${n} défaut(s) relevé(s) — ${r.note ?? '?'}/100` : `Conforme — ${r.note ?? '?'}/100`;
    },
  });
  return normalizeReview(raw, corrections);
}

/**
 * Produit une pièce : sélection des sources, rédaction, contrôle, puis une correction
 * suivie d'un nouveau contrôle si le contrôleur relève un défaut sérieux.
 */
export async function producePiece(ctx: CreationContext, def: PieceDefinition, extraInstructions = '', onStep?: StepListener, previous: WrittenPiece[] = []): Promise<PieceResult> {
  const others = previous.filter(p => p.def.type !== def.type);
  const taskSummary = `Rédiger la pièce « ${def.title} » (${def.shortName}) du marché « ${ctx.market.title} », ${ctx.market.creation_details?.market_type || ''}, ${ctx.market.creation_details?.procedure || ''}. ${def.description}`;
  const gathered = await gatherContext({
    userId: ctx.userId,
    mode: 'creation',
    workspaceId: ctx.market.workspace_id,
    task: taskSummary,
    config: ctx.config,
    onStep,
  });

  const context = [
    formatDocuments('BIBLIOTHÈQUE : EXEMPLES ET MODÈLES', "Modèles de forme, de plan et de niveau de détail. Ne recopie jamais leurs faits : noms, montants, dates, références.", gathered.library),
    formatDocuments("DOSSIER DU DONNEUR D'ORDRE", "Documents propres à cet acheteur : reprends ses clauses et ses habitudes de rédaction.", gathered.workspace),
    ...ctx.baseBlocks,
    framingBlock(ctx.market.creation_details?.framing),
    writtenBlock(others),
  ];
  const sources = [...toSources(gathered.library), ...toSources(gathered.workspace), ...ctx.marketSources];

  const writingTask = `Rédige la pièce : ${def.title}.\n\n${def.instructions}${extraInstructions.trim() ? `\n\nConsignes complémentaires de l'utilisateur :\n${extraInstructions.trim()}` : ''}${others.length ? `\n\nCette pièce complète celles déjà rédigées : reste strictement cohérente avec elles et renvoie à leurs articles par leur numéro exact plutôt que de les recopier.` : ''}\n\nRends le document complet en Markdown, structuré en articles numérotés, sans introduction ni commentaire. Il doit avoir la longueur et le niveau de détail d'une pièce réelle prête à publier : développe chaque article en clauses précises et opérationnelles, ne résume pas.`;

  let content = await runAgent({
    config: ctx.config,
    agentKey: 'redacteur',
    label: `Rédige la pièce : ${def.shortName}`,
    context,
    task: writingTask,
    onStep,
  });

  if (!isAgentEnabled(ctx.config, 'controleur')) return { content, review: null, sources };

  let review: PieceReview | null = null;
  try {
    review = await reviewPiece(ctx, def, content, 0, onStep, others);
    if (review.verdict === 'reserves') {
      const serious = review.issues.filter(i => i.gravite !== 'mineur');
      const corrected = await runAgent({
        config: ctx.config,
        agentKey: 'redacteur',
        label: `Corrige la pièce : ${def.shortName} (${serious.length} défaut(s))`,
        context: [...context, `=== TA PREMIÈRE VERSION ===\n${content}\n=== FIN DE TA PREMIÈRE VERSION ===`],
        task: `Le contrôleur qualité a relevé ces défauts dans ta première version de la pièce « ${def.title} » :\n\n${formatIssues(review.issues)}\n\nCorrige chacun de ces défauts sans dégrader le reste. Rends la pièce COMPLÈTE corrigée, en Markdown, sans commentaire ni liste des modifications.`,
        temperature: 0.3,
        onStep,
      });
      // Une correction tronquée ne remplace pas une première version complète.
      if (corrected.length >= content.length * 0.6) {
        content = corrected;
        review = await reviewPiece(ctx, def, content, 1, onStep, others);
      }
    }
  } catch (e) {
    console.warn(`[Création] Contrôle de ${def.shortName} incomplet :`, (e as Error).message);
  }

  return { content, review, sources };
}

export async function savePiece(ctx: CreationContext, def: PieceDefinition, result: PieceResult, instructions = ''): Promise<void> {
  const { error } = await supabase.from('market_pieces').upsert(
    {
      market_id: ctx.market.id,
      workspace_id: ctx.market.workspace_id,
      user_id: ctx.userId,
      piece_type: def.type,
      title: def.title,
      content: result.content,
      instructions,
      review: result.review,
      sources: result.sources,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'market_id,piece_type' }
  );
  if (error) throw new Error(`Enregistrement de « ${def.title} » impossible : ${error.message}`);
}

/** Direction : vérifie que les pièces forment un dossier cohérent. */
export async function checkCoherence(ctx: CreationContext, pieces: Array<{ def: PieceDefinition; content: string }>, onStep?: StepListener): Promise<CoherenceReport> {
  const perPiece = Math.floor(260_000 / Math.max(1, pieces.length));
  const blocks = pieces.map(p => `=== PIÈCE : ${p.def.shortName} — ${p.def.title} ===\n${p.content.slice(0, perPiece)}\n=== FIN ${p.def.shortName} ===`);
  const raw = await runAgentJson<Record<string, any>>({
    config: ctx.config,
    agentKey: 'chef_projet',
    label: 'Vérifie la cohérence du dossier complet',
    context: [contextService.formatCreationMarketForPrompt({ ...ctx.market, documents: [] }), framingBlock(ctx.market.creation_details?.framing), ...blocks],
    task: `Compare les pièces entre elles : objet, lots, durée, critères et pondération, délais, pénalités, forme des prix, renvois d'articles, pièces contractuelles. Relève uniquement les contradictions réelles entre pièces ou avec la note de cadrage (10 au plus), puis rédige une synthèse de 3 à 5 phrases sur l'état du dossier et ce qu'il reste à faire avant publication.`,
    shape: `{"coherent": true, "synthese": "", "incoherences": [{"pieces": ["RC", "CCAP"], "probleme": "", "correction": ""}]}`,
    maxTokens: 12000,
    onStep,
    describe: r => {
      const n = Array.isArray(r.incoherences) ? r.incoherences.length : 0;
      return n ? `${n} incohérence(s) relevée(s)` : 'Dossier cohérent';
    },
  });
  const incoherences: CoherenceIssue[] = (Array.isArray(raw.incoherences) ? raw.incoherences : [])
    .map((i: any) => ({
      pieces: Array.isArray(i?.pieces) ? i.pieces.map((p: any) => String(p)) : [],
      probleme: String(i?.probleme || ''),
      correction: String(i?.correction || ''),
    }))
    .filter((i: CoherenceIssue) => i.probleme);
  return { coherent: incoherences.length === 0, synthese: String(raw.synthese || ''), incoherences };
}

export interface CreationRunResult {
  produced: string[];
  failed: Array<{ type: string; error: string }>;
  coherence: CoherenceReport | null;
}

/**
 * Lance la production complète d'un dossier. Chaque pièce est enregistrée dès qu'elle
 * est prête ; le journal des agents est conservé avec le marché.
 */
export async function runCreation(params: {
  marketId: string;
  userId: string;
  pieceTypes: string[];
  onStep?: StepListener;
  onPiece?: (type: string, status: 'en_cours' | 'termine' | 'erreur') => void;
}): Promise<CreationRunResult> {
  const steps = new Map<string, AgentStep>();
  const onStep: StepListener = step => {
    steps.set(step.id, step);
    params.onStep?.(step);
  };

  const { data: run } = await supabase
    .from('agent_runs')
    .insert({ user_id: params.userId, market_id: params.marketId, team: 'creation', label: 'Production du dossier de consultation' })
    .select('id')
    .single();

  const finish = async (status: 'termine' | 'erreur', report: string) => {
    if (!run?.id) return;
    await supabase
      .from('agent_runs')
      .update({ status, report, steps: [...steps.values()], finished_at: new Date().toISOString() })
      .eq('id', run.id);
  };

  try {
    const ctx = await loadCreationContext(params.marketId, params.userId);
    await buildFraming(ctx, onStep);

    const definitions = PIECE_CATALOG.filter(def => params.pieceTypes.includes(def.type));
    const produced: WrittenPiece[] = [];
    const failed: CreationRunResult['failed'] = [];

    // Une pièce après l'autre, dans l'ordre de rédaction : chacune lit les précédentes.
    for (const def of inWritingOrder(definitions)) {
      params.onPiece?.(def.type, 'en_cours');
      try {
        const result = await producePiece(ctx, def, '', onStep, produced);
        await savePiece(ctx, def, result);
        produced.push({ def, content: result.content });
        params.onPiece?.(def.type, 'termine');
      } catch (e) {
        failed.push({ type: def.type, error: (e as Error).message });
        params.onPiece?.(def.type, 'erreur');
      }
    }

    let coherence: CoherenceReport | null = null;
    if (produced.length >= 2) {
      try {
        // Le contrôle porte sur les pièces dans l'ordre du dossier, pas dans l'ordre d'arrivée.
        const ordered = definitions.map(def => produced.find(p => p.def.type === def.type)).filter(Boolean) as typeof produced;
        coherence = await checkCoherence(ctx, ordered, onStep);
      } catch (e) {
        console.warn('[Création] Contrôle de cohérence impossible :', (e as Error).message);
      }
    }

    await finish(failed.length && !produced.length ? 'erreur' : 'termine', JSON.stringify({ coherence, failed }));
    return { produced: produced.map(p => p.def.type), failed, coherence };
  } catch (e) {
    await finish('erreur', JSON.stringify({ error: (e as Error).message }));
    throw e;
  }
}

/** Dernier rapport de cohérence enregistré pour un marché. */
export async function loadLastCoherence(marketId: string): Promise<CoherenceReport | null> {
  const { data } = await supabase
    .from('agent_runs')
    .select('report')
    .eq('market_id', marketId)
    .eq('team', 'creation')
    .eq('status', 'termine')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  try {
    return data?.report ? (JSON.parse(data.report).coherence as CoherenceReport) || null : null;
  } catch {
    return null;
  }
}
