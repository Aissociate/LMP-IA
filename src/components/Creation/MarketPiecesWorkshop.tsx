import React, { useEffect, useMemo, useState } from 'react';
import { X, Sparkles, Save, Download, Eye, Pencil, CheckCircle2, Circle, Loader2, Landmark, BookOpen, FolderOpen, AlertTriangle } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { marked } from 'marked';
import { saveAs } from 'file-saver';
import { supabase } from '../../lib/supabase';
import { openRouterService } from '../../lib/openrouter';
import { useAuth } from '../../hooks/useAuth';
import { ContextService, KnowledgeContext, MarketContext } from '../../services/contextService';
import { Market, MarketPiece, Workspace } from '../../types';
import { CREATION_SYSTEM_PROMPT, PIECE_CATALOG, PieceDefinition } from './pieceCatalog';

interface PieceState {
  content: string;
  instructions: string;
  savedContent: string;
  savedInstructions: string;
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
        };
      });
      setPieces(loaded);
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

  const generate = async (def: PieceDefinition) => {
    if (!buyer || !marketContext) {
      setError("Le contexte du donneur d'ordre n'a pas pu être chargé.");
      return;
    }
    const instructions = (pieces[def.type] || emptyPiece).instructions;
    setError(null);
    setGenerating(prev => new Set(prev).add(def.type));
    try {
      const prompt = contextService.buildCreationPrompt(def.title, def.instructions, buyer, marketContext, knowledge, instructions);
      const content = await openRouterService.generateContent(prompt, CREATION_SYSTEM_PROMPT, { maxTokens: 100000 });
      patchPiece(def.type, { content });
      await persist(def, content, instructions);
    } catch (e) {
      setError(`Génération de « ${def.title} » impossible : ${(e as Error).message}`);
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
    await Promise.all(missing.map(generate));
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
