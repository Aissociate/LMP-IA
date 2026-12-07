import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Sparkles, Save, Download, Eye, Pencil, CheckCircle2, Circle, Loader2, Landmark, BookOpen, FolderOpen, AlertTriangle, ShieldCheck, ShieldAlert, Crown, ChevronDown, HelpCircle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { marked } from 'marked';
import { saveAs } from 'file-saver';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { ContextService, KnowledgeContext, MarketContext } from '../../services/contextService';
import { Market, MarketPiece, PieceReview, PieceSource, Workspace } from '../../types';
import { PIECE_CATALOG, PieceDefinition } from './pieceCatalog';
import { CoherenceReport, CreationContext, buildFraming, loadCreationContext, loadLastCoherence, inWritingOrder, producePiece, savePiece, WrittenPiece } from '../../agents/creationPipeline';

interface PieceState {
  content: string;
  instructions: string;
  savedContent: string;
  savedInstructions: string;
  review?: PieceReview | null;
  sources?: PieceSource[] | null;
}

const emptyPiece: PieceState = { content: '', instructions: '', savedContent: '', savedInstructions: '' };

interface MarketPiecesWorkshopProps {
  market: Market;
  onClose: () => void;
}

export const MarketPiecesWorkshop: React.FC<MarketPiecesWorkshopProps> = ({ market, onClose }) => {
  const { user } = useAuth();
  const contextService = ContextService.getInstance();

  const [buyer, setBuyer] = useState<Workspace | null>(null);
  const [marketContext, setMarketContext] = useState<MarketContext | null>(null);
  const [knowledge, setKnowledge] = useState<KnowledgeContext[]>([]);
  const [pieces, setPieces] = useState<Record<string, PieceState>>({});
  const [activeType, setActiveType] = useState(PIECE_CATALOG[0].type);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activity, setActivity] = useState<Record<string, string>>({});
  const [coherence, setCoherence] = useState<CoherenceReport | null>(null);
  const [showReview, setShowReview] = useState(true);
  const creationContext = useRef<Promise<CreationContext> | null>(null);

  // Tout le contexte est dérivé du marché : son donneur d'ordre, sa base documentaire,
  // ses documents sources. Rien d'un autre espace ne peut entrer dans le prompt.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      const ctx = await contextService.loadMarketContext(market.id, supabase);
      const workspaceId = ctx?.workspace_id;
      const [buyerData, knowledgeData, piecesRes] = await Promise.all([
        contextService.loadWorkspace(workspaceId, supabase),
        contextService.loadKnowledgeContext(workspaceId, supabase),
        supabase.from('market_pieces').select('*').eq('market_id', market.id),
      ]);
      if (cancelled) return;

      setMarketContext(ctx);
      setBuyer(buyerData);
      setKnowledge(knowledgeData);

      if (piecesRes.error) setError(piecesRes.error.message);
      const loaded: Record<string, PieceState> = {};
      ((piecesRes.data as MarketPiece[]) || []).forEach(p => {
        loaded[p.piece_type] = {
          content: p.content || '',
          instructions: p.instructions || '',
          savedContent: p.content || '',
          savedInstructions: p.instructions || '',
          review: p.review,
          sources: p.sources,
        };
      });
      setPieces(loaded);
      loadLastCoherence(market.id).then(report => !cancelled && setCoherence(report));
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [market.id]);

  const definition = useMemo(() => PIECE_CATALOG.find(p => p.type === activeType)!, [activeType]);
  const piece = pieces[activeType] || emptyPiece;
  const isDirty = piece.content !== piece.savedContent || piece.instructions !== piece.savedInstructions;
  const isGenerating = generating.has(activeType);
  const sourceDocs = (marketContext?.documents || []).filter(d => d.analysis_result || d.extracted_content).length;

  const patchPiece = (type: string, patch: Partial<PieceState>) =>
    setPieces(prev => ({ ...prev, [type]: { ...(prev[type] || emptyPiece), ...patch } }));

  const persist = async (def: PieceDefinition, content: string, instructions: string) => {
    if (!user || !marketContext?.workspace_id) return false;
    const { error: saveError } = await supabase.from('market_pieces').upsert(
      {
        market_id: market.id,
        workspace_id: marketContext.workspace_id,
        user_id: user.id,
        piece_type: def.type,
        title: def.title,
        content,
        instructions,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'market_id,piece_type' }
    );
    if (saveError) {
      setError(`Enregistrement de « ${def.title} » impossible : ${saveError.message}`);
      return false;
    }
    patchPiece(def.type, { savedContent: content, savedInstructions: instructions });
    return true;
  };

  /** Contexte du marché et note de cadrage : chargés une fois, partagés par toutes les pièces. */
  const getCreationContext = () => {
    if (!creationContext.current) {
      creationContext.current = (async () => {
        const ctx = await loadCreationContext(market.id, user!.id);
        if (!ctx.market.creation_details?.framing) await buildFraming(ctx);
        return ctx;
      })();
      creationContext.current.catch(() => { creationContext.current = null; });
    }
    return creationContext.current;
  };

  /**
   * `chain` porte les textes rédigés pendant une rédaction en chaîne : l'état React
   * n'est pas encore à jour quand la pièce suivante démarre.
   */
  const generate = async (def: PieceDefinition, chain?: Record<string, string>) => {
    if (!user || !buyer || !marketContext) {
      setError("Le contexte du donneur d'ordre n'a pas pu être chargé.");
      return;
    }
    const instructions = (pieces[def.type] || emptyPiece).instructions;
    setError(null);
    setGenerating(prev => new Set(prev).add(def.type));
    setActivity(prev => ({ ...prev, [def.type]: 'Le directeur de consultation prépare le cadrage…' }));
    try {
      const ctx = await getCreationContext();
      // La pièce s'appuie sur les autres pièces déjà rédigées du dossier.
      const previous: WrittenPiece[] = PIECE_CATALOG
        .filter(other => other.type !== def.type)
        .map(other => ({ def: other, content: chain?.[other.type] ?? pieces[other.type]?.content ?? '' }))
        .filter(p => p.content.trim());
      const result = await producePiece(ctx, def, instructions, step => {
        if (step.status === 'en_cours') setActivity(prev => ({ ...prev, [def.type]: `${step.name} — ${step.label.toLowerCase()}…` }));
      }, previous);
      if (chain) chain[def.type] = result.content;
      patchPiece(def.type, { content: result.content, review: result.review, sources: result.sources });
      await savePiece(ctx, def, result, instructions);
      patchPiece(def.type, { savedContent: result.content, savedInstructions: instructions });
    } catch (e) {
      setError(`Rédaction de « ${def.title} » impossible : ${(e as Error).message}`);
    } finally {
      setGenerating(prev => {
        const next = new Set(prev);
        next.delete(def.type);
        return next;
      });
    }
  };

  const generateMissing = async () => {
    const missing = PIECE_CATALOG.filter(def => !(pieces[def.type]?.content || '').trim());
    // Une pièce après l'autre, dans l'ordre de rédaction : chacune lit les précédentes.
    const chain: Record<string, string> = {};
    for (const def of inWritingOrder(missing)) await generate(def, chain);
  };

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    await persist(definition, piece.content, piece.instructions);
    setSaving(false);
  };

  const exportWord = async () => {
    const body = await marked.parse(piece.content);
    const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>${definition.title}</title><style>body{font-family:Calibri,Arial,sans-serif;font-size:11pt}table{border-collapse:collapse;width:100%}td,th{border:1px solid #666;padding:4px 6px}h1{font-size:18pt}h2{font-size:14pt}h3{font-size:12pt}</style></head><body>${body}</body></html>`;
    const blob = new Blob(['﻿', html], { type: 'application/msword' });
    const safeRef = market.reference.replace(/[^a-zA-Z0-9-_]+/g, '_');
    saveAs(blob, `${definition.shortName.replace(/[^a-zA-Z0-9]+/g, '-')}_${safeRef}.doc`);
  };

  const handleClose = () => {
    const unsaved = Object.values(pieces).some(p => p.content !== p.savedContent || p.instructions !== p.savedInstructions);
    if (unsaved && !confirm('Des modifications ne sont pas enregistrées. Fermer quand même ?')) return;
    onClose();
  };

  const missingCount = PIECE_CATALOG.filter(def => !(pieces[def.type]?.content || '').trim()).length;

  return (
    <div className="fixed inset-0 z-50 bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between gap-6">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-gray-900 truncate">Pièces du marché — {market.title}</h2>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 mt-1 text-sm text-gray-600">
            <span className="inline-flex items-center gap-1.5"><Landmark className="w-4 h-4 text-emerald-600" />{buyer?.name || market.client}</span>
            <span className="inline-flex items-center gap-1.5"><BookOpen className="w-4 h-4" />{knowledge.length} document(s) de la base documentaire</span>
            <span className="inline-flex items-center gap-1.5"><FolderOpen className="w-4 h-4" />{sourceDocs} document(s) source</span>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-shrink-0">
          <button
            onClick={generateMissing}
            disabled={loading || generating.size > 0 || missingCount === 0}
            className="px-4 py-2 rounded-lg text-sm font-medium border border-emerald-600 text-emerald-700 hover:bg-emerald-50 inline-flex items-center gap-2 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" /> Rédiger les {missingCount} pièces manquantes
          </button>
          <button onClick={handleClose} className="p-2 text-gray-400 hover:text-gray-600" title="Fermer">
            <X className="w-6 h-6" />
          </button>
        </div>
      </header>

      {error && (
        <div className="mx-6 mt-4 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span className="flex-1">{error}</span>
          <button onClick={() => setError(null)}><X className="w-4 h-4" /></button>
        </div>
      )}

      {coherence && (coherence.synthese || coherence.incoherences.length > 0) && !loading && (
        <details className={`mx-6 mt-4 rounded-lg border text-sm ${coherence.coherent ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
          <summary className="px-4 py-3 cursor-pointer font-semibold text-gray-900 flex items-center gap-2">
            <Crown className="w-4 h-4 text-amber-600" />
            Avis du directeur de consultation sur le dossier
            {coherence.incoherences.length > 0 && <span className="font-normal text-amber-700">— {coherence.incoherences.length} incohérence(s) entre pièces</span>}
          </summary>
          <div className="px-4 pb-4 space-y-2">
            <p className="text-gray-800">{coherence.synthese}</p>
            {coherence.incoherences.map((i, n) => (
              <p key={n} className="rounded-lg bg-white border border-amber-200 p-3">
                <span className="font-medium text-gray-900">{i.pieces.join(' / ')} — </span>{i.probleme}
                {i.correction && <span className="block text-gray-600 mt-1">À faire : {i.correction}</span>}
              </p>
            ))}
          </div>
        </details>
      )}

      {loading ? (
        <div className="flex-1 flex items-center justify-center text-gray-500">
          <Loader2 className="w-6 h-6 animate-spin mr-3" /> Chargement du contexte du donneur d'ordre…
        </div>
      ) : (
        <div className="flex-1 flex min-h-0">
          <aside className="w-80 border-r border-gray-200 bg-white overflow-y-auto p-3 space-y-1">
            {PIECE_CATALOG.map(def => {
              const done = !!(pieces[def.type]?.content || '').trim();
              const busy = generating.has(def.type);
              return (
                <button
                  key={def.type}
                  onClick={() => { setActiveType(def.type); setPreview(false); }}
                  className={`w-full text-left px-3 py-3 rounded-lg flex items-start gap-3 transition-colors ${
                    activeType === def.type ? 'bg-emerald-50 ring-1 ring-emerald-500' : 'hover:bg-gray-50'
                  }`}
                >
                  {busy ? (
                    <Loader2 className="w-5 h-5 mt-0.5 text-emerald-600 animate-spin flex-shrink-0" />
                  ) : done && pieces[def.type]?.review?.verdict === 'reserves' ? (
                    <ShieldAlert className="w-5 h-5 mt-0.5 text-amber-500 flex-shrink-0" />
                  ) : done && pieces[def.type]?.review ? (
                    <ShieldCheck className="w-5 h-5 mt-0.5 text-emerald-600 flex-shrink-0" />
                  ) : done ? (
                    <CheckCircle2 className="w-5 h-5 mt-0.5 text-emerald-600 flex-shrink-0" />
                  ) : (
                    <Circle className="w-5 h-5 mt-0.5 text-gray-300 flex-shrink-0" />
                  )}
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-gray-900">{def.shortName}</span>
                    <span className="block text-xs text-gray-600">{def.title}</span>
                  </span>
                </button>
              );
            })}
          </aside>

          <section className="flex-1 flex flex-col min-w-0 p-6 overflow-y-auto">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 className="text-lg font-semibold text-gray-900">{definition.title}</h3>
                <p className="text-sm text-gray-600">{definition.description}</p>
              </div>
              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  onClick={() => setPreview(p => !p)}
                  disabled={!piece.content.trim()}
                  className="px-3 py-2 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-white inline-flex items-center gap-2 disabled:opacity-50"
                >
                  {preview ? <><Pencil className="w-4 h-4" /> Modifier</> : <><Eye className="w-4 h-4" /> Aperçu</>}
                </button>
                <button
                  onClick={exportWord}
                  disabled={!piece.content.trim()}
                  className="px-3 py-2 rounded-lg text-sm font-medium border border-gray-300 text-gray-700 hover:bg-white inline-flex items-center gap-2 disabled:opacity-50"
                >
                  <Download className="w-4 h-4" /> Word
                </button>
                <button
                  onClick={handleSave}
                  disabled={!isDirty || saving}
                  className="px-3 py-2 rounded-lg text-sm font-medium bg-gray-900 hover:bg-gray-800 text-white inline-flex items-center gap-2 disabled:opacity-40"
                >
                  <Save className="w-4 h-4" /> {saving ? 'Enregistrement…' : isDirty ? 'Enregistrer' : 'Enregistré'}
                </button>
              </div>
            </div>

            <div className="flex gap-3 mb-4">
              <textarea
                value={piece.instructions}
                onChange={e => patchPiece(activeType, { instructions: e.target.value })}
                rows={2}
                placeholder="Consignes complémentaires pour cette pièce (facultatif) : points à insister, clauses à inclure ou à exclure…"
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm resize-y bg-white"
              />
              <button
                onClick={() => {
                  if (piece.content.trim() && !confirm('Remplacer le contenu actuel de cette pièce par une nouvelle rédaction ?')) return;
                  generate(definition);
                }}
                disabled={isGenerating}
                className="px-4 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-2 disabled:opacity-50"
              >
                {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {isGenerating ? 'Rédaction…' : piece.content.trim() ? 'Rédiger à nouveau' : 'Rédiger avec l\'IA'}
              </button>
            </div>

            {isGenerating && (
              <div className="mb-4 flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" />
                {activity[activeType] || 'L\'équipe travaille…'}
              </div>
            )}

            {!isGenerating && piece.content.trim() && (piece.review || (piece.sources || []).length > 0) && (
              <div className={`mb-4 rounded-lg border ${piece.review?.verdict === 'reserves' ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
                <button onClick={() => setShowReview(v => !v)} className="w-full flex items-center gap-3 px-4 py-3 text-left text-sm">
                  {piece.review?.verdict === 'reserves' ? <ShieldAlert className="w-5 h-5 text-amber-600 flex-shrink-0" /> : <ShieldCheck className="w-5 h-5 text-emerald-600 flex-shrink-0" />}
                  <span className="font-semibold text-gray-900">
                    {!piece.review ? 'Pièce non contrôlée' : piece.review.verdict === 'reserves' ? 'Contrôle qualité : des réserves subsistent' : 'Contrôle qualité : pièce conforme'}
                  </span>
                  {piece.review && (
                    <span className="text-gray-600">
                      {piece.review.score}/100{piece.review.corrections > 0 ? ' · corrigée après un premier contrôle' : ''}
                      {piece.review.points_a_confirmer.length > 0 ? ` · ${piece.review.points_a_confirmer.length} point(s) à confirmer` : ''}
                    </span>
                  )}
                  <ChevronDown className={`w-4 h-4 ml-auto text-gray-500 transition-transform ${showReview ? 'rotate-180' : ''}`} />
                </button>
                {showReview && (
                  <div className="px-4 pb-4 space-y-3 text-sm">
                    {piece.review && piece.review.issues.length > 0 && (
                      <ul className="space-y-2">
                        {piece.review.issues.map((issue, n) => (
                          <li key={n} className="rounded-lg bg-white border border-gray-200 p-3">
                            <span className={`text-xs font-semibold uppercase mr-2 ${issue.gravite === 'mineur' ? 'text-gray-500' : issue.gravite === 'important' ? 'text-amber-600' : 'text-red-600'}`}>{issue.gravite}</span>
                            <span className="text-gray-900">{issue.probleme}</span>
                            {issue.passage && <span className="block text-gray-500 mt-1 italic">« {issue.passage} »</span>}
                            {issue.correction && <span className="block text-gray-700 mt-1">À faire : {issue.correction}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {piece.review && piece.review.points_a_confirmer.length > 0 && (
                      <div>
                        <p className="font-medium text-gray-900 flex items-center gap-2"><HelpCircle className="w-4 h-4" /> À confirmer ou compléter par vos soins</p>
                        <ul className="mt-1 list-disc pl-6 text-gray-800 space-y-0.5">
                          {piece.review.points_a_confirmer.map(point => <li key={point}>{point}</li>)}
                        </ul>
                      </div>
                    )}
                    {(piece.sources || []).length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-gray-600 mr-1">Sources fournies au rédacteur :</span>
                        {piece.sources!.map(source => (
                          <span key={source.ref} className="text-xs px-2 py-0.5 rounded-full bg-white border border-gray-200 text-gray-700" title={source.origin === 'bibliotheque' ? 'Bibliothèque' : source.origin === 'dossier' ? "Dossier du donneur d'ordre" : 'Document du marché'}>
                            {source.title}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {preview ? (
              <div className="flex-1 bg-white border border-gray-200 rounded-lg p-8 overflow-y-auto prose max-w-none">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{piece.content}</ReactMarkdown>
              </div>
            ) : (
              <textarea
                value={piece.content}
                onChange={e => patchPiece(activeType, { content: e.target.value })}
                placeholder="Le contenu de la pièce apparaîtra ici. Vous pouvez aussi le rédiger ou le coller vous-même."
                className="flex-1 min-h-[400px] px-4 py-3 border border-gray-300 rounded-lg text-sm font-mono leading-relaxed bg-white resize-none"
              />
            )}
          </section>
        </div>
      )}
    </div>
  );
};
