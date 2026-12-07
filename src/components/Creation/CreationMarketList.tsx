import React, { useEffect, useState } from 'react';
import { Plus, FilePlus2, Calendar, Euro, Pencil, Trash2, FileStack, FolderOpen, AlertTriangle, Landmark, Sparkles, ShieldCheck } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { Market } from '../../types';
import { CreationMarketForm } from './CreationMarketForm';
import { MarketPiecesWorkshop } from './MarketPiecesWorkshop';
import { CreationWizard } from './CreationWizard';
import { DocumentAnalysisModal } from '../Markets/DocumentAnalysisModal';
import { PIECE_CATALOG } from './pieceCatalog';

export const CreationMarketList: React.FC = () => {
  const { isDark } = useTheme();
  const { user } = useAuth();
  const { workspaces, setActiveWorkspaceId } = useWorkspace();
  const [buyerFilter, setBuyerFilter] = useState<string>('tous');
  const [wizardOpen, setWizardOpen] = useState(false);
  const [reviewCounts, setReviewCounts] = useState<Record<string, number>>({});
  const [checkedCounts, setCheckedCounts] = useState<Record<string, number>>({});
  const [markets, setMarkets] = useState<Market[]>([]);
  const [pieceCounts, setPieceCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formMarket, setFormMarket] = useState<Market | null | undefined>(undefined);
  const [workshopMarket, setWorkshopMarket] = useState<Market | null>(null);
  const [documentsMarket, setDocumentsMarket] = useState<Market | null>(null);

  const fetchMarkets = async () => {
    if (!user) return;

    const { data, error: loadError } = await supabase
      .from('markets')
      .select('*')
      .eq('user_id', user.id)
      .eq('mode', 'creation')
      .order('created_at', { ascending: false });

    if (loadError) {
      setError(loadError.message);
      setMarkets([]);
      setLoading(false);
      return;
    }

    setError(null);
    setMarkets(data || []);

    const ids = (data || []).map(m => m.id);
    if (ids.length > 0) {
      const { data: pieces } = await supabase
        .from('market_pieces')
        .select('market_id, content, review')
        .in('market_id', ids);
      const counts: Record<string, number> = {};
      const reserves: Record<string, number> = {};
      const checked: Record<string, number> = {};
      (pieces || []).forEach(p => {
        if (p.content?.trim()) counts[p.market_id] = (counts[p.market_id] || 0) + 1;
        if (p.review) checked[p.market_id] = (checked[p.market_id] || 0) + 1;
        if (p.review?.verdict === 'reserves') reserves[p.market_id] = (reserves[p.market_id] || 0) + 1;
      });
      setPieceCounts(counts);
      setReviewCounts(reserves);
      setCheckedCounts(checked);
    } else {
      setPieceCounts({});
    }
    setLoading(false);
  };

  useEffect(() => {
    fetchMarkets();
  }, [user?.id]);

  const buyerName = (market: Market) => workspaces.find(w => w.id === market.workspace_id)?.name || market.client;
  const visibleMarkets = buyerFilter === 'tous' ? markets : markets.filter(m => m.workspace_id === buyerFilter);
  const buyersWithMarkets = workspaces.filter(w => markets.some(m => m.workspace_id === w.id));

  /** Le formulaire et les documents lisent le donneur d'ordre actif : on l'aligne sur le marché. */
  const focus = (market: Market) => {
    if (market.workspace_id) setActiveWorkspaceId(market.workspace_id);
  };

  const handleDelete = async (market: Market) => {
    if (!confirm(`Supprimer définitivement le marché « ${market.title} » et ses pièces ?`)) return;
    const { error: deleteError } = await supabase.from('markets').delete().eq('id', market.id);
    if (deleteError) {
      alert(`Erreur lors de la suppression : ${deleteError.message}`);
      return;
    }
    fetchMarkets();
  };

  const card = `rounded-xl border ${isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`;
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';

  return (
    <div className={`p-8 min-h-screen transition-colors duration-200 ${isDark ? 'bg-gray-900' : 'bg-gray-50'}`}>
      <div className="flex justify-between items-center mb-8">
        <div className="flex items-center gap-4">
          <div className="bg-emerald-600 p-3 rounded-xl shadow-lg">
            <FilePlus2 className="w-8 h-8 text-white" />
          </div>
          <div>
            <h1 className={`text-3xl font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>Mes marchés</h1>
            <p className={`${muted} mt-1`}>Les dossiers de consultation que vous préparez pour vos donneurs d'ordre</p>
          </div>
        </div>
        <button
          onClick={() => setWizardOpen(true)}
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 py-3 rounded-xl flex items-center gap-2 shadow-lg shadow-emerald-600/20"
        >
          <Sparkles className="w-5 h-5" /> Nouveau marché
        </button>
      </div>

      {error && (
        <div className={`mb-6 flex items-start gap-3 rounded-xl border p-4 text-sm ${isDark ? 'bg-red-900/20 border-red-800 text-red-300' : 'bg-red-50 border-red-200 text-red-700'}`}>
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[...Array(3)].map((_, i) => (
            <div key={i} className={`h-28 rounded-xl animate-pulse ${isDark ? 'bg-gray-800' : 'bg-gray-200'}`} />
          ))}
        </div>
      ) : markets.length === 0 ? (
        <div className={`${card} p-12 text-center`}>
          <FilePlus2 className={`w-12 h-12 mx-auto mb-4 ${isDark ? 'text-gray-500' : 'text-gray-400'}`} />
          <h3 className={`text-lg font-medium mb-2 ${isDark ? 'text-white' : 'text-gray-900'}`}>Aucun marché en préparation</h3>
          <p className={`${muted} mb-6 max-w-xl mx-auto`}>Décrivez le besoin en quelques lignes : l'assistant prépare la fiche du marché, puis l'équipe d'agents rédige et contrôle les pièces du dossier de consultation.</p>
          <button onClick={() => setWizardOpen(true)} className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium px-5 py-2.5 rounded-lg inline-flex items-center gap-2">
            <Plus className="w-5 h-5" /> Créer mon premier marché
          </button>
        </div>
      ) : (
        <>
        {buyersWithMarkets.length > 1 && (
          <div className="flex flex-wrap gap-2 mb-5">
            {[{ id: 'tous', name: 'Tous les donneurs d\'ordre' }, ...buyersWithMarkets].map(b => (
              <button
                key={b.id}
                onClick={() => setBuyerFilter(b.id)}
                className={`px-3 py-1.5 rounded-full text-sm font-medium border ${buyerFilter === b.id ? 'bg-emerald-600 border-emerald-600 text-white' : isDark ? 'border-gray-600 text-gray-300 hover:bg-gray-800' : 'border-gray-300 text-gray-700 hover:bg-white'}`}
              >
                {b.name}
              </button>
            ))}
          </div>
        )}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {visibleMarkets.map(market => {
            const d = market.creation_details || {};
            const done = pieceCounts[market.id] || 0;
            return (
              <div key={market.id} className={`${card} p-5 flex flex-col`}>
                <div className="flex flex-col gap-4 flex-1">
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2.5 py-1 mb-2">
                      <Landmark className="w-3.5 h-3.5" /> {buyerName(market)}
                    </span>
                    <h3 className={`font-semibold text-lg truncate ${isDark ? 'text-white' : 'text-gray-900'}`}>{market.title}</h3>
                    <p className={`text-sm ${muted}`}>
                      {[market.reference, d.market_type, d.procedure].filter(Boolean).join(' · ')}
                    </p>
                    <div className={`flex flex-wrap items-center gap-4 mt-3 text-sm ${muted}`}>
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-4 h-4" />
                        Remise des offres : {new Date(market.deadline).toLocaleDateString('fr-FR')}
                      </span>
                      {market.budget > 0 && (
                        <span className="inline-flex items-center gap-1.5">
                          <Euro className="w-4 h-4" />
                          {new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(market.budget)} HT estimés
                        </span>
                      )}
                      <span className={`inline-flex items-center gap-1.5 font-medium ${done === PIECE_CATALOG.length ? 'text-emerald-600' : ''}`}>
                        <FileStack className="w-4 h-4" />
                        {done} / {PIECE_CATALOG.length} pièces rédigées
                      </span>
                      {checkedCounts[market.id] > 0 && (
                        <span className={`inline-flex items-center gap-1.5 font-medium ${reviewCounts[market.id] ? 'text-amber-600' : 'text-emerald-600'}`}>
                          <ShieldCheck className="w-4 h-4" />
                          {reviewCounts[market.id] ? `${reviewCounts[market.id]} pièce(s) avec réserves` : 'Contrôle sans réserve'}
                        </span>
                      )}
                    </div>
                    <div className={`mt-3 h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-gray-700' : 'bg-gray-100'}`}>
                      <div className="h-full bg-emerald-500" style={{ width: `${Math.round((done / PIECE_CATALOG.length) * 100)}%` }} />
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0 mt-auto">
                    <button
                      onClick={() => { focus(market); setDocumentsMarket(market); }}
                      className={`px-3 py-2 rounded-lg text-sm font-medium border inline-flex items-center gap-2 ${isDark ? 'border-gray-600 text-gray-200 hover:bg-gray-700' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}
                    >
                      <FolderOpen className="w-4 h-4" /> Documents sources
                    </button>
                    <button
                      onClick={() => setWorkshopMarket(market)}
                      className="px-3 py-2 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-700 text-white inline-flex items-center gap-2 mr-auto"
                    >
                      <FileStack className="w-4 h-4" /> Pièces du marché
                    </button>
                    <button onClick={() => { focus(market); setFormMarket(market); }} title="Modifier la fiche" className={`p-2 rounded-lg ${isDark ? 'text-gray-400 hover:bg-gray-700' : 'text-gray-500 hover:bg-gray-100'}`}>
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleDelete(market)} title="Supprimer" className={`p-2 rounded-lg ${isDark ? 'text-gray-400 hover:bg-red-900/30 hover:text-red-400' : 'text-gray-500 hover:bg-red-50 hover:text-red-600'}`}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        </>
      )}

      {wizardOpen && (
        <CreationWizard
          onClose={() => setWizardOpen(false)}
          onFinished={(created, open) => {
            setWizardOpen(false);
            fetchMarkets();
            if (created && open) setWorkshopMarket(created);
          }}
        />
      )}

      {formMarket !== undefined && (
        <CreationMarketForm
          market={formMarket}
          onClose={() => setFormMarket(undefined)}
          onSaved={() => {
            setFormMarket(undefined);
            fetchMarkets();
          }}
        />
      )}

      {documentsMarket && (
        <DocumentAnalysisModal
          isOpen={true}
          onClose={() => setDocumentsMarket(null)}
          marketId={documentsMarket.id}
          marketTitle={documentsMarket.title}
        />
      )}

      {workshopMarket && (
        <MarketPiecesWorkshop
          market={workshopMarket}
          onClose={() => {
            setWorkshopMarket(null);
            fetchMarkets();
          }}
        />
      )}
    </div>
  );
};
