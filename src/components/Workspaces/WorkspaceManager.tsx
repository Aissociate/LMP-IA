import React, { useState } from 'react';
import { Plus, Pencil, Trash2, Check, X, Save, Landmark, Building2, AlertTriangle } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { BuyerDetails, Workspace } from '../../types';

const ENTITY_TYPES = [
  'Commune',
  'Intercommunalité (EPCI)',
  'Département',
  'Région',
  'Établissement public',
  'Établissement de santé',
  'Bailleur social',
  'Société publique locale / SEM',
  'État / service déconcentré',
  'Acheteur privé',
  'Autre',
];

const BUYER_FIELDS: Array<{ key: keyof BuyerDetails; label: string; placeholder?: string; type?: 'textarea' | 'select'; wide?: boolean }> = [
  { key: 'entity_type', label: "Type d'entité", type: 'select' },
  { key: 'siret', label: 'SIRET', placeholder: '14 chiffres' },
  { key: 'address', label: 'Adresse', placeholder: 'N° et voie', wide: true },
  { key: 'postal_code', label: 'Code postal' },
  { key: 'city', label: 'Ville' },
  { key: 'representative_name', label: 'Représentant du pouvoir adjudicateur', placeholder: 'Ex : Mme Marie Dupont' },
  { key: 'representative_title', label: 'Qualité du représentant', placeholder: 'Ex : Maire, Président, Directeur général' },
  { key: 'purchasing_department', label: 'Service en charge', placeholder: 'Ex : Direction de la commande publique' },
  { key: 'contact_name', label: 'Interlocuteur' },
  { key: 'contact_email', label: 'Email de contact' },
  { key: 'contact_phone', label: 'Téléphone' },
  { key: 'buyer_profile_url', label: 'Profil acheteur (URL de dépôt des offres)', placeholder: 'https://…', wide: true },
  { key: 'payment_terms', label: 'Délai et modalités de paiement', placeholder: 'Ex : 30 jours, mandat administratif' },
  { key: 'competent_court', label: 'Tribunal compétent', placeholder: 'Ex : Tribunal administratif de La Réunion' },
  { key: 'usual_criteria', label: "Critères d'attribution habituels", placeholder: 'Ex : Valeur technique 60 %, prix 40 %', type: 'textarea', wide: true },
  { key: 'purchasing_policy', label: "Politique d'achat", placeholder: 'Clauses sociales et environnementales, allotissement, accès des TPE/PME…', type: 'textarea', wide: true },
  { key: 'presentation', label: "Présentation de l'entité", placeholder: 'Territoire, compétences, contexte, projets en cours…', type: 'textarea', wide: true },
];

interface FormState {
  id: string | null;
  name: string;
  sector: string;
  details: BuyerDetails;
}

const emptyForm: FormState = { id: null, name: '', sector: '', details: {} };

export const WorkspaceManager: React.FC = () => {
  const { isDark } = useTheme();
  const { mode, workspaces, activeWorkspace, setActiveWorkspaceId, createWorkspace, updateWorkspace, deleteWorkspace, loading, error } = useWorkspace();
  const [form, setForm] = useState<FormState | null>(null);
  const [saving, setSaving] = useState(false);

  const isBuyer = mode === 'creation';
  const Icon = isBuyer ? Landmark : Building2;
  const labels = isBuyer
    ? {
        title: "Donneurs d'ordre",
        subtitle: "Les collectivités et acheteurs pour lesquels vous créez des marchés. Chaque fiche alimente le contexte de rédaction des pièces.",
        add: "Nouveau donneur d'ordre",
        name: "Nom du donneur d'ordre",
        namePlaceholder: 'Ex : Commune de Saint-Paul',
        sector: "Domaine d'achat principal",
        sectorPlaceholder: 'Ex : Travaux, voirie, bâtiment',
        empty: "Créez votre premier donneur d'ordre pour commencer à créer des marchés.",
        deleteWarning: 'Ses marchés, pièces et documents seront supprimés.',
      }
    : {
        title: 'Entreprises clientes',
        subtitle: "Les entreprises pour lesquelles vous répondez. Chacune a son profil, sa base de connaissance, ses images et ses marchés, sans mélange.",
        add: 'Nouvelle entreprise cliente',
        name: "Nom de l'entreprise",
        namePlaceholder: 'Ex : BTP Océan Indien',
        sector: "Secteur d'activité",
        sectorPlaceholder: 'Ex : BTP, services, fournitures',
        empty: 'Créez votre première entreprise cliente pour commencer à répondre à des appels d\'offres.',
        deleteWarning: 'Son profil, sa base de connaissance, ses images et ses marchés seront supprimés.',
      };

  const accent = isBuyer ? 'bg-emerald-600 hover:bg-emerald-700' : 'bg-blue-600 hover:bg-blue-700';
  const accentRing = isBuyer ? 'ring-emerald-500 border-emerald-500' : 'ring-blue-500 border-blue-500';
  const inputClass = `w-full px-3 py-2 rounded-lg border text-sm ${
    isDark ? 'bg-gray-900 border-gray-600 text-white placeholder-gray-500' : 'bg-white border-gray-300 text-gray-900'
  }`;
  const cardClass = `rounded-xl border ${isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`;

  const startEdit = (w: Workspace) =>
    setForm({ id: w.id, name: w.name, sector: w.sector || '', details: { ...(w.details || {}) } });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form || !form.name.trim()) return;
    setSaving(true);
    const input = { name: form.name, sector: form.sector, details: isBuyer ? form.details : {} };
    const ok = form.id ? await updateWorkspace(form.id, input) : !!(await createWorkspace(input));
    setSaving(false);
    if (ok) setForm(null);
  };

  const handleDelete = async (w: Workspace) => {
    if (!confirm(`Supprimer définitivement « ${w.name} » ?\n\n${labels.deleteWarning}`)) return;
    await deleteWorkspace(w.id);
  };

  return (
    <div className={`p-8 min-h-screen transition-colors duration-200 ${isDark ? 'bg-gray-900' : 'bg-gray-50'}`}>
      <div className="flex justify-between items-start mb-8 gap-6">
        <div className="flex items-center gap-4">
          <div className={`p-3 rounded-xl shadow-lg ${isBuyer ? 'bg-emerald-600' : 'bg-blue-600'}`}>
            <Icon className="w-8 h-8 text-white" />
          </div>
          <div>
            <h1 className={`text-3xl font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>{labels.title}</h1>
            <p className={`mt-1 max-w-2xl ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>{labels.subtitle}</p>
          </div>
        </div>
        {!form && (
          <button
            onClick={() => setForm({ ...emptyForm })}
            className={`flex-shrink-0 text-white font-medium px-5 py-2.5 rounded-lg flex items-center gap-2 ${accent}`}
          >
            <Plus className="w-5 h-5" /> {labels.add}
          </button>
        )}
      </div>

      {error && (
        <div className={`mb-6 flex items-start gap-3 rounded-xl border p-4 text-sm ${isDark ? 'bg-red-900/20 border-red-800 text-red-300' : 'bg-red-50 border-red-200 text-red-700'}`}>
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {form && (
        <form onSubmit={handleSave} className={`${cardClass} p-6 mb-8`}>
          <h2 className={`text-lg font-semibold mb-4 ${isDark ? 'text-white' : 'text-gray-900'}`}>
            {form.id ? `Modifier « ${form.name} »` : labels.add}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className={`block text-sm font-medium mb-1 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>{labels.name} *</label>
              <input
                className={inputClass}
                value={form.name}
                maxLength={200}
                required
                placeholder={labels.namePlaceholder}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className={`block text-sm font-medium mb-1 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>{labels.sector}</label>
              <input
                className={inputClass}
                value={form.sector}
                maxLength={200}
                placeholder={labels.sectorPlaceholder}
                onChange={(e) => setForm({ ...form, sector: e.target.value })}
              />
            </div>

            {isBuyer && BUYER_FIELDS.map(field => {
              const value = (form.details[field.key] as string) || '';
              const onChange = (v: string) => setForm({ ...form, details: { ...form.details, [field.key]: v } });
              return (
                <div key={field.key} className={field.wide ? 'md:col-span-2' : ''}>
                  <label className={`block text-sm font-medium mb-1 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>{field.label}</label>
                  {field.type === 'select' ? (
                    <select className={inputClass} value={value} onChange={(e) => onChange(e.target.value)}>
                      <option value="">— Choisir —</option>
                      {ENTITY_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                    </select>
                  ) : field.type === 'textarea' ? (
                    <textarea className={`${inputClass} resize-y`} rows={3} value={value} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
                  ) : (
                    <input className={inputClass} value={value} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
                  )}
                </div>
              );
            })}
          </div>

          {!isBuyer && (
            <p className={`mt-4 text-sm ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
              Le profil détaillé, la base de connaissance et les images de cette entreprise se renseignent dans Paramètres, une fois l'entreprise sélectionnée.
            </p>
          )}

          <div className="flex justify-end gap-3 mt-6">
            <button
              type="button"
              onClick={() => setForm(null)}
              className={`px-4 py-2 rounded-lg font-medium flex items-center gap-2 ${isDark ? 'bg-gray-700 text-gray-200 hover:bg-gray-600' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
            >
              <X className="w-4 h-4" /> Annuler
            </button>
            <button type="submit" disabled={saving} className={`px-4 py-2 rounded-lg font-medium text-white flex items-center gap-2 disabled:opacity-50 ${accent}`}>
              <Save className="w-4 h-4" /> {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className={`h-32 rounded-xl animate-pulse ${isDark ? 'bg-gray-800' : 'bg-gray-200'}`} />
      ) : workspaces.length === 0 ? (
        !form && (
          <div className={`${cardClass} p-12 text-center`}>
            <Icon className={`w-12 h-12 mx-auto mb-4 ${isDark ? 'text-gray-500' : 'text-gray-400'}`} />
            <p className={isDark ? 'text-gray-300' : 'text-gray-700'}>{labels.empty}</p>
          </div>
        )
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {workspaces.map(w => {
            const isActive = activeWorkspace?.id === w.id;
            const d = w.details || {};
            const summary = [d.entity_type, w.sector, d.city].filter(Boolean).join(' · ');
            return (
              <div key={w.id} className={`${cardClass} p-5 ${isActive ? `ring-2 ${accentRing}` : ''}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className={`font-semibold truncate ${isDark ? 'text-white' : 'text-gray-900'}`}>{w.name}</h3>
                    <p className={`text-sm mt-0.5 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>{summary || 'Fiche à compléter'}</p>
                    {isBuyer && d.representative_name && (
                      <p className={`text-sm mt-1 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
                        {d.representative_name}{d.representative_title ? `, ${d.representative_title}` : ''}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button onClick={() => startEdit(w)} title="Modifier" className={`p-2 rounded-lg ${isDark ? 'text-gray-400 hover:bg-gray-700' : 'text-gray-500 hover:bg-gray-100'}`}>
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button onClick={() => handleDelete(w)} title="Supprimer" className={`p-2 rounded-lg ${isDark ? 'text-gray-400 hover:bg-red-900/30 hover:text-red-400' : 'text-gray-500 hover:bg-red-50 hover:text-red-600'}`}>
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
                <div className="mt-4">
                  {isActive ? (
                    <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${isBuyer ? 'text-emerald-600' : 'text-blue-600'}`}>
                      <Check className="w-4 h-4" /> Espace actif
                    </span>
                  ) : (
                    <button
                      onClick={() => setActiveWorkspaceId(w.id)}
                      className={`text-sm font-medium px-3 py-1.5 rounded-lg border ${isDark ? 'border-gray-600 text-gray-200 hover:bg-gray-700' : 'border-gray-300 text-gray-700 hover:bg-gray-50'}`}
                    >
                      Travailler sur cet espace
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
