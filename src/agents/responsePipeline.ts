import { supabase } from '../lib/supabase';
import { PieceReview } from '../types';
import { BUDGET, WrittenText, formatDocuments, formatWritten, gatherContext } from './contextLibrary';
import { REVIEW_SHAPE, formatIssues, normalizeReview } from './creationPipeline';
import { StepListener, TeamConfig, isAgentEnabled, loadTeamConfig, runAgent, runAgentJson } from './harness';

/**
 * Chaîne de réponse à un appel d'offres, section par section.
 *
 *   Direction    : une fois par marché, l'analyste lit le dossier de consultation et le
 *                  directeur de réponse arrête la stratégie que toutes les sections suivent.
 *   Spécialistes : le documentaliste choisit les mémoires gagnants et les documents du
 *                  client utiles à la section, le rédacteur rédige.
 *   Contrôle     : le contrôleur vérifie la section ; défaut sérieux = correction puis recontrôle.
 *
 * Couches de contexte, de la plus générale à la plus spécifique :
 *   consignes générales, bibliothèque de réponse, dossier du client, appel d'offres.
 */

interface MarketLike {
  id?: string;
  title?: string;
  reference?: string;
  client?: string;
  description?: string;
  workspace_id?: string | null;
  documents?: Array<{ name: string; extracted_content?: string; analysis_result?: string }>;
}

function formatTenderDocuments(market: MarketLike): string {
  const docs = (market.documents || []).filter(d => (d.extracted_content || d.analysis_result || '').trim().length > 20);
  if (docs.length === 0) return '';
  let remaining = BUDGET.market;
  const parts: string[] = [];
  docs.forEach((doc, index) => {
    if (remaining <= 0) return;
    const full = [doc.analysis_result ? `Analyse : ${doc.analysis_result}` : '', doc.extracted_content || ''].filter(Boolean).join('\n\n');
    const text = full.length > remaining ? `${full.slice(0, remaining)}\n[… document tronqué]` : full;
    remaining -= text.length;
    parts.push(`## [M${index + 1}] ${doc.name}\n${text}`);
  });
  return `=== DOSSIER DE CONSULTATION DE L'APPEL D'OFFRES ===\n(Marché « ${market.title || ''} », acheteur : ${market.client || ''}. Ces documents fixent les exigences.)\n\n${parts.join('\n\n')}\n=== FIN : DOSSIER DE CONSULTATION ===`;
}

const strategyCache = new Map<string, Promise<string>>();

const docsSignature = (market: MarketLike) =>
  (market.documents || []).map(d => `${d.name}:${(d.extracted_content || '').length}`).sort().join('|');

/**
 * Stratégie de réponse d'un marché : calculée une fois, réutilisée par toutes les sections
 * et conservée tant que les documents du marché ne changent pas.
 */
export function getResponseStrategy(params: {
  userId: string;
  config: TeamConfig;
  market: MarketLike;
  companyBlock: string;
  onStep?: StepListener;
}): Promise<string> {
  const { market } = params;
  if (!market.id) return Promise.resolve('');
  const tender = formatTenderDocuments(market);
  if (!tender) return Promise.resolve('');

  const signature = docsSignature(market);
  const key = `${market.id}:${signature}`;
  const cached = strategyCache.get(key);
  if (cached) return cached;

  const promise = (async () => {
    const { data: saved } = await supabase
      .from('agent_runs')
      .select('report, label')
      .eq('market_id', market.id!)
      .eq('team', 'reponse')
      .eq('status', 'termine')
      .eq('label', `strategie:${signature.length}:${hash(signature)}`)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (saved?.report) return saved.report as string;

    const requirements = await runAgent({
      config: params.config,
      agentKey: 'analyste_dce',
      label: 'Analyse le dossier de consultation',
      context: [tender],
      task: `Analyse ce dossier de consultation pour l'équipe de réponse. En 500 mots au plus, sous forme de listes : 1. objet et périmètre ; 2. critères et sous-critères de jugement avec leur pondération ; 3. format imposé pour le mémoire (plan, nombre de pages, pièces à joindre) ; 4. exigences techniques et moyens attendus ; 5. points de vigilance et causes possibles d'élimination. Indique entre crochets la référence du document d'où vient chaque élément. Écris « non précisé » plutôt que de supposer.`,
      maxTokens: 8000,
      temperature: 0.2,
      onStep: params.onStep,
    });

    const strategy = await runAgent({
      config: params.config,
      agentKey: 'directeur_reponse',
      label: 'Arrête la stratégie de réponse',
      context: [params.companyBlock, `=== ANALYSE DU DOSSIER DE CONSULTATION ===\n${requirements}\n=== FIN DE L'ANALYSE ===`],
      task: `Arrête la stratégie de réponse que tous les rédacteurs suivront. En 300 mots au plus : 1. ce que l'acheteur attend avant tout ; 2. les atouts RÉELS de l'entreprise à mettre en avant, tirés de son profil, et dans quelles sections ; 3. les faiblesses ou manques à traiter et comment ; 4. le ton et le niveau de preuve attendus. N'attribue à l'entreprise aucun atout absent de son profil.`,
      maxTokens: 6000,
      onStep: params.onStep,
    });

    const report = `ANALYSE DU DOSSIER DE CONSULTATION\n${requirements}\n\nSTRATÉGIE DE RÉPONSE\n${strategy}`;
    await supabase.from('agent_runs').insert({
      user_id: params.userId,
      market_id: market.id,
      team: 'reponse',
      label: `strategie:${signature.length}:${hash(signature)}`,
      status: 'termine',
      report,
      finished_at: new Date().toISOString(),
    });
    return report;
  })();

  strategyCache.set(key, promise);
  promise.catch(() => strategyCache.delete(key));
  return promise;
}

function hash(text: string): string {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

export interface SectionResult {
  content: string;
  review: PieceReview | null;
  sources: string[];
}

/**
 * Ordre de rédaction d'un mémoire : la compréhension du besoin d'abord, puis la
 * méthode, l'organisation et les moyens qui en découlent ; la lettre d'engagement et
 * la page de garde en dernier, car elles résument le reste. L'ordre du mémoire ne change pas.
 */
export const SECTION_WRITING_ORDER = [
  'comprehension_besoin', 'methodologie_execution', 'organisation_gouvernance', 'moyens_humains_materiels',
  'planification_phasage', 'qsse', 'gestion_documentaire', 'engagements_kpi', 'annexes', 'lettre_engagement', 'page_garde',
];

export const inSectionWritingOrder = <T extends { id: string }>(sections: T[]): T[] => {
  const rank = (id: string) => {
    const r = SECTION_WRITING_ORDER.indexOf(id);
    return r === -1 ? SECTION_WRITING_ORDER.length : r;
  };
  return [...sections].sort((a, b) => rank(a.id) - rank(b.id));
};

export async function produceSection(params: {
  userId: string;
  sectionTitle: string;
  /** Consignes de la section, déjà complétées par les consignes générales du mémoire. */
  instructions: string;
  market: MarketLike | null;
  /** Profil du client mis en forme (identité, moyens, références). */
  companyBlock: string;
  /** Bibliothèque d'images disponibles, déjà mise en forme. */
  imagesBlock: string;
  useMarketContext: boolean;
  useClientDocuments: boolean;
  /** Sections déjà rédigées du même mémoire, dans l'ordre du mémoire. */
  previousSections?: WrittenText[];
  onStep?: StepListener;
}): Promise<SectionResult> {
  const config = await loadTeamConfig(params.userId, 'reponse');
  const market = params.useMarketContext ? params.market : null;
  const task = `Rédiger la section « ${params.sectionTitle} » du mémoire technique${market?.title ? ` pour le marché « ${market.title} »` : ''}. ${params.instructions.slice(0, 600)}`;

  const [gathered, strategy] = await Promise.all([
    gatherContext({
      userId: params.userId,
      mode: 'reponse',
      workspaceId: params.useClientDocuments ? params.market?.workspace_id : null,
      task,
      config,
      onStep: params.onStep,
    }),
    market
      ? getResponseStrategy({ userId: params.userId, config, market, companyBlock: params.companyBlock, onStep: params.onStep }).catch(e => {
          console.warn('[Réponse] Stratégie indisponible :', (e as Error).message);
          return '';
        })
      : Promise.resolve(''),
  ]);

  const clientDocs = formatDocuments(
    'DOSSIER DU CLIENT',
    "Documents de l'entreprise cliente : seule source autorisée, avec son profil, pour tout fait la concernant.",
    gathered.workspace
  );
  const tender = market ? formatTenderDocuments(market) : '';
  const strategyBlock = strategy ? `=== STRATÉGIE ARRÊTÉE PAR LE DIRECTEUR DE RÉPONSE ===\n${strategy}\n=== FIN DE LA STRATÉGIE ===` : '';
  const writtenBlock = formatWritten(
    'SECTIONS DÉJÀ RÉDIGÉES DU MÊME MÉMOIRE',
    "Elles engagent l'entreprise : reprends les mêmes noms, effectifs, moyens, délais, chiffres et engagements, ne les contredis pas, et renvoie à une section par son titre plutôt que de la répéter",
    params.previousSections || [],
    50_000
  );
  const marketLine = market
    ? `=== APPEL D'OFFRES ===\nTitre : ${market.title || ''}\nRéférence : ${market.reference || ''}\nAcheteur : ${market.client || ''}${market.description ? `\nDescription : ${market.description}` : ''}\n=== FIN ===`
    : '';

  const context = [
    formatDocuments(
      'BIBLIOTHÈQUE : MÉMOIRES GAGNANTS ET BONNES PRATIQUES',
      "Modèles de structure, de ton et de niveau de preuve. Ils concernent d'AUTRES entreprises et d'AUTRES marchés : ne reprends aucun de leurs faits.",
      gathered.library
    ),
    params.companyBlock,
    clientDocs,
    params.imagesBlock,
    marketLine,
    tender,
    strategyBlock,
    writtenBlock,
  ];

  let content = await runAgent({
    config,
    agentKey: 'redacteur_memoire',
    label: `Rédige la section : ${params.sectionTitle}`,
    context,
    task: `Rédige la section « ${params.sectionTitle} » du mémoire technique.\n\n${params.instructions}${writtenBlock ? `\n\nCette section s'inscrit dans un mémoire déjà en partie rédigé : reste strictement cohérente avec les sections déjà rédigées et ne répète pas ce qu'elles développent.` : ''}\n\nRends uniquement le contenu de la section, en Markdown, sans introduction ni commentaire.`,
    onStep: params.onStep,
  });

  const sources = [...gathered.library, ...gathered.workspace].map(d => d.title);
  if (!isAgentEnabled(config, 'controleur')) return { content, review: null, sources };

  const review = async (corrections: number): Promise<PieceReview> => {
    const raw = await runAgentJson<Record<string, any>>({
      config,
      agentKey: 'controleur',
      label: corrections ? `Recontrôle la section corrigée : ${params.sectionTitle}` : `Contrôle la section : ${params.sectionTitle}`,
      context: [params.companyBlock, clientDocs, marketLine, tender, strategyBlock, writtenBlock, `=== SECTION À CONTRÔLER : ${params.sectionTitle} ===\n${content}\n=== FIN DE LA SECTION ===`],
      task: `Contrôle cette section du mémoire technique. Consignes données au rédacteur : ${params.instructions.slice(0, 1500)}

Relève :
- tout fait sur l'entreprise (nom, SIRET, effectif, certification, matériel, référence, chiffre) absent de son profil et de son dossier : gravité « bloquant » ;
- toute exigence ou tout critère du dossier de consultation concerné par cette section et laissé sans réponse : « important » ;
- toute contradiction avec une section déjà rédigée (nom, effectif, moyen, délai, chiffre, engagement) : « important » ;
- un texte générique qui pourrait convenir à n'importe quel marché, ou qui ne suit pas les consignes : « important » ;
- les maladresses de forme : « mineur ».
Les mentions « [À compléter] » ne sont pas des défauts : liste-les dans "points_a_confirmer" avec l'information attendue.
"note" est une note sur 100. "verdict" vaut "a_corriger" dès qu'il y a un défaut bloquant ou important, sinon "conforme". Ne signale que des défauts réels.`,
      shape: REVIEW_SHAPE,
      maxTokens: 10000,
      onStep: params.onStep,
      describe: r => {
        const n = Array.isArray(r.defauts) ? r.defauts.length : 0;
        return n ? `${n} défaut(s) relevé(s) — ${r.note ?? '?'}/100` : `Conforme — ${r.note ?? '?'}/100`;
      },
    });
    return normalizeReview(raw, corrections);
  };

  let verdict: PieceReview | null = null;
  try {
    verdict = await review(0);
    if (verdict.verdict === 'reserves') {
      const corrected = await runAgent({
        config,
        agentKey: 'redacteur_memoire',
        label: `Corrige la section : ${params.sectionTitle}`,
        context: [...context, `=== TA PREMIÈRE VERSION ===\n${content}\n=== FIN DE TA PREMIÈRE VERSION ===`],
        task: `Le contrôleur de conformité a relevé ces défauts dans ta première version de la section « ${params.sectionTitle} » :\n\n${formatIssues(verdict.issues)}\n\nCorrige chacun de ces défauts sans dégrader le reste. Un fait que le dossier du client ne confirme pas est retiré ou remplacé par « [À compléter] ». Rends la section COMPLÈTE corrigée, en Markdown, sans commentaire.`,
        temperature: 0.3,
        onStep: params.onStep,
      });
      if (corrected.length >= content.length * 0.6) {
        content = corrected;
        verdict = await review(1);
      }
    }
  } catch (e) {
    console.warn(`[Réponse] Contrôle de « ${params.sectionTitle} » incomplet :`, (e as Error).message);
  }

  return { content, review: verdict, sources };
}
