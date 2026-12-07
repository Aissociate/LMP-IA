import React, { useEffect, useState } from 'react';
import { Building2, Plus, FileText, BookOpen, ArrowRight, CheckCircle2, AlertCircle, X, Loader2, Settings2, Trophy } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../contexts/WorkspaceContext';

interface ClientStats {
  open: number;
  won: number;
  documents: number;
  profile: boolean;
}

interface ClientsHomeProps {
  onOpen: (workspaceId: string, tab?: string) => void;
  onManage: () => void;
}

/** Accueil du mode réponse : un dossier par entreprise cliente. */
export const ClientsHome: React.FC<ClientsHomeProps> = ({ onOpen, onManage }) => {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const { workspaces, createWorkspace, error } = useWorkspace();
  const [stats, setStats] = useState<Record<string, ClientStats>>({});
  const [creating, setCreating] = useState<{ name: string; sector: string } | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user || workspaces.length === 0) return;
    const ids = workspaces.map(w => w.id);
    Promise.all([
      supabase.from('markets').select('workspace_id, status').eq('mode', 'reponse').in('workspace_id', ids),
      supabase.from('knowledge_files').select('workspace_id').in('workspace_id', ids),
      supabase.from('company_profiles').select('workspace_id, company_name, main_activity').in('workspace_id', ids),
    ]).then(([markets, files, profiles]) => {
      const next: Record<string, ClientStats> = {};
      ids.forEach(id => (next[id] = { open: 0, won: 0, documents: 0, profile: false }));
      (markets.data || []).forEach(m => {
        if (!next[m.workspace_id]) return;
        if (m.status === 'en_cours') next[m.workspace_id].open++;
        if (m.status === 'gagne') next[m.workspace_id].won++;
      });
      (files.data || []).forEach(f => next[f.workspace_id] && next[f.workspace_id].documents++);
      (profiles.data || []).forEach(p => {
        if (next[p.workspace_id]) next[p.workspace_id].profile = !!(p.company_name?.trim() && p.main_activity?.trim());
      });
      setStats(next);
    });
  }, [user?.id, workspaces.length]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!creating?.name.trim()) return;
    setSaving(true);
    const created = await createWorkspace({ name: creating.name, sector: creating.sector });
    setSaving(false);
    if (created) {
      setCreating(null);
      onOpen(created.id, 'profil');
    }
  };

  const card = `rounded-2xl border ${isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`;
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  const strong = isDark ? 'text-white' : 'text-gray-900';

  return (
    <div className={`p-8 min-h-screen ${isDark ? 'bg-gray-900' : 'bg-gray-50'}`}>
      <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
        <div className="flex items-center gap-4">
          <div className="bg-blue-600 p-3 rounded-xl shadow-lg"><Building2 className="w-8 h-8 text-white" /></div>
          <div>
            <h1 className={`text-3xl font-bold ${strong}`}>Mes clients</h1>
            <p className={`${muted} mt-1`}>Un dossier par entreprise : son contexte, ses documents et ses appels d'offres, sans mélange.</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {workspaces.length > 0 && (
            <button onClick={onManage} className={`px-4 py-2.5 rounded-lg border text-sm font-medium inline-flex items-center gap-2 ${isDark ? 'border-gray-600 text-gray-200 hover:bg-gray-800' : 'border-gray-300 text-gray-700 hover:bg-white'}`}>
              <Settings2 className="w-4 h-4" /> Renommer ou supprimer
            </button>
          )}
          <button onClick={() => setCreating({ name: '', sector: '' })} className="bg-blue-600 hover:bg-blue-700 text-white font-semibold px-6 py-3 rounded-xl inline-flex items-center gap-2 shadow-lg shadow-blue-600/20">
            <Plus className="w-5 h-5" /> Nouveau client
          </button>
        </div>
      </div>

      {error && <div className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}

      {workspaces.length === 0 ? (
        <div className={`${card} p-12 text-center`}>
          <Building2 className={`w-12 h-12 mx-auto mb-4 ${muted}`} />
          <h3 className={`text-lg font-medium mb-2 ${strong}`}>Aucun client pour l'instant</h3>
          <p className={`${muted} mb-6 max-w-xl mx-auto`}>Créez le dossier de l'entreprise pour laquelle vous répondez. Vous y déposerez son profil et ses documents : c'est ce contexte que les agents utiliseront pour rédiger ses mémoires.</p>
          <button onClick={() => setCreating({ name: '', sector: '' })} className="bg-blue-600 hover:bg-blue-700 text-white font-medium px-5 py-2.5 rounded-lg inline-flex items-center gap-2">
            <Plus className="w-5 h-5" /> Créer mon premier client
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {workspaces.map(client => {
            const s = stats[client.id];
            const ready = s?.profile && s.documents > 0;
            return (
              <button key={client.id} onClick={() => onOpen(client.id)} className={`${card} p-6 text-left transition-all hover:shadow-xl hover:-translate-y-0.5 group`}>
                <div className="flex items-start gap-4">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white font-bold text-lg flex items-center justify-center flex-shrink-0">
                    {client.name.trim().charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className={`font-semibold text-lg truncate ${strong}`}>{client.name}</h3>
                    <p className={`text-sm truncate ${muted}`}>{client.sector || 'Secteur non renseigné'}</p>
                  </div>
                  <ArrowRight className={`w-5 h-5 mt-1 ${muted} group-hover:text-blue-600 group-hover:translate-x-1 transition-all`} />
                </div>

                <div className="grid grid-cols-3 gap-2 mt-5">
                  {[
                    { icon: FileText, value: s?.open ?? '–', label: 'en cours' },
                    { icon: Trophy, value: s?.won ?? '–', label: 'gagné(s)' },
                    { icon: BookOpen, value: s?.documents ?? '–', label: 'document(s)' },
                  ].map(({ icon: Icon, value, label }) => (
                    <div key={label} className={`rounded-lg px-3 py-2 ${isDark ? 'bg-gray-900/50' : 'bg-gray-50'}`}>
                      <p className={`text-xl font-bold ${strong}`}>{value}</p>
                      <p className={`text-xs flex items-center gap-1 ${muted}`}><Icon className="w-3.5 h-3.5" /> {label}</p>
                    </div>
                  ))}
                </div>

                {s && (
                  <p className={`mt-4 text-sm flex items-center gap-2 ${ready ? 'text-emerald-600' : 'text-amber-600'}`}>
                    {ready ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    {ready ? 'Contexte client prêt' : !s.profile ? 'Profil à compléter' : 'Aucun document déposé'}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      )}

      {creating && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <form onSubmit={submit} className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-xl font-bold text-gray-900">Nouveau client</h2>
              <button type="button" onClick={() => setCreating(null)} className="text-gray-400 hover:text-gray-600"><X className="w-5 h-5" /></button>
            </div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nom de l'entreprise *</label>
            <input autoFocus required className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" value={creating.name} onChange={e => setCreating({ ...creating, name: e.target.value })} placeholder="Ex : BTP Océan Indien" />
            <label className="block text-sm font-medium text-gray-700 mb-1 mt-4">Secteur d'activité</label>
            <input className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" value={creating.sector} onChange={e => setCreating({ ...creating, sector: e.target.value })} placeholder="Ex : BTP, services, fournitures" />
            <p className="text-sm text-gray-500 mt-4">Son dossier s'ouvrira sur le profil à compléter.</p>
            <div className="flex justify-end gap-3 mt-6">
              <button type="button" onClick={() => setCreating(null)} className="px-4 py-2 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium">Annuler</button>
              <button type="submit" disabled={saving || !creating.name.trim()} className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-2 disabled:opacity-50">
                {saving && <Loader2 className="w-4 h-4 animate-spin" />} Créer le dossier
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
