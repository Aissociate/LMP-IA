import React, { useState } from 'react';
import { X, Save } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { CreationDetails, Market } from '../../types';

const MARKET_TYPES = ['Travaux', 'Fournitures', 'Services', 'Prestations intellectuelles', "Maîtrise d'œuvre"];

const PROCEDURES = [
  'Procédure adaptée (MAPA)',
  "Appel d'offres ouvert",
  "Appel d'offres restreint",
  'Procédure avec négociation',
  'Dialogue compétitif',
  'Marché sans publicité ni mise en concurrence',
  'Accord-cadre à bons de commande',
];

interface CreationMarketFormProps {
  market?: Market | null;
  onClose: () => void;
  onSaved: () => void;
}

export const CreationMarketForm: React.FC<CreationMarketFormProps> = ({ market, onClose, onSaved }) => {
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const [title, setTitle] = useState(market?.title || '');
  const [reference, setReference] = useState(market?.reference || '');
  const [deadline, setDeadline] = useState(market?.deadline ? market.deadline.split('T')[0] : '');
  const [budget, setBudget] = useState(market?.budget ? String(market.budget) : '');
  const [details, setDetails] = useState<CreationDetails>({
    market_type: 'Services',
    procedure: PROCEDURES[0],
    variants_allowed: false,
    award_criteria: activeWorkspace?.details?.usual_criteria || '',
    ...(market?.creation_details || {}),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (key: keyof CreationDetails, value: string | boolean) =>
    setDetails(prev => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !activeWorkspace) return;

    const amount = parseFloat(budget) || 0;
    if (amount < 0 || amount > 999999999) {
      setError('Montant estimé invalide');
      return;
    }

    setSaving(true);
    setError(null);

    const payload = {
      title: title.trim(),
      reference: reference.trim(),
      client: activeWorkspace.name,
      deadline,
      budget: amount,
      description: (details.needs || '').slice(0, 1000),
      creation_details: details,
    };

    const { error: saveError } = market
      ? await supabase.from('markets').update(payload).eq('id', market.id)
      : await supabase.from('markets').insert({
          ...payload,
          status: 'en_cours',
          mode: 'creation',
          user_id: user.id,
          workspace_id: activeWorkspace.id,
        });

    setSaving(false);
    if (saveError) {
      setError(saveError.message);
      return;
    }
    onSaved();
  };

  const input = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500';
  const label = 'block text-sm font-medium text-gray-700 mb-1';

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-xl w-full max-w-3xl max-h-[92vh] overflow-y-auto">
        <div className="flex justify-between items-center p-6 border-b border-gray-200">
          <div>
            <h2 className="text-2xl font-bold text-gray-900">{market ? 'Modifier le marché' : 'Nouveau marché à créer'}</h2>
            <p className="text-sm text-gray-600 mt-1">Pour le compte de {activeWorkspace?.name}</p>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">
            <X className="w-6 h-6" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <label className={label}>Objet du marché *</label>
              <input className={input} value={title} maxLength={200} required onChange={e => setTitle(e.target.value)} placeholder="Ex : Entretien des espaces verts communaux" />
            </div>
            <div>
              <label className={label}>Référence *</label>
              <input className={input} value={reference} maxLength={50} required onChange={e => setReference(e.target.value)} placeholder="Ex : 2027-ST-004" />
            </div>
            <div>
              <label className={label}>Date limite de remise des offres *</label>
              <input type="date" className={input} value={deadline} required onChange={e => setDeadline(e.target.value)} />
            </div>
            <div>
              <label className={label}>Type de marché</label>
              <select className={input} value={details.market_type || ''} onChange={e => set('market_type', e.target.value)}>
                {MARKET_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Procédure de passation</label>
              <select className={input} value={details.procedure || ''} onChange={e => set('procedure', e.target.value)}>
                {PROCEDURES.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>
            <div>
              <label className={label}>Montant estimé HT (€)</label>
              <input type="number" min="0" step="0.01" className={input} value={budget} onChange={e => setBudget(e.target.value)} placeholder="0" />
            </div>
            <div>
              <label className={label}>Durée ou délai d'exécution</label>
              <input className={input} value={details.duration || ''} onChange={e => set('duration', e.target.value)} placeholder="Ex : 1 an reconductible 3 fois" />
            </div>
            <div>
              <label className={label}>Lieu d'exécution</label>
              <input className={input} value={details.execution_place || ''} onChange={e => set('execution_place', e.target.value)} />
            </div>
            <div>
              <label className={label}>Code CPV</label>
              <input className={input} value={details.cpv || ''} onChange={e => set('cpv', e.target.value)} placeholder="Ex : 77310000-6" />
            </div>
          </div>

          <div>
            <label className={label}>Description du besoin *</label>
            <textarea className={`${input} resize-y`} rows={5} required value={details.needs || ''} onChange={e => set('needs', e.target.value)} placeholder="Contexte, prestations attendues, volumes, contraintes, objectifs…" />
          </div>
          <div>
            <label className={label}>Allotissement</label>
            <textarea className={`${input} resize-y`} rows={2} value={details.lots || ''} onChange={e => set('lots', e.target.value)} placeholder="Ex : Lot 1 – Gros œuvre ; Lot 2 – Électricité. Ou « Marché unique » avec la justification." />
          </div>
          <div>
            <label className={label}>Critères d'attribution</label>
            <textarea className={`${input} resize-y`} rows={2} value={details.award_criteria || ''} onChange={e => set('award_criteria', e.target.value)} placeholder="Ex : Valeur technique 60 %, prix 40 %" />
          </div>
          <div>
            <label className={label}>Clauses particulières souhaitées</label>
            <textarea className={`${input} resize-y`} rows={2} value={details.specific_clauses || ''} onChange={e => set('specific_clauses', e.target.value)} placeholder="Clause d'insertion, visite obligatoire, pénalités spécifiques…" />
          </div>
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={!!details.variants_allowed} onChange={e => set('variants_allowed', e.target.checked)} />
            Variantes autorisées
          </label>

          {error && <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-700 text-sm">{error}</div>}

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-200">
            <button type="button" onClick={onClose} className="px-5 py-2.5 text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-lg font-medium">
              Annuler
            </button>
            <button type="submit" disabled={saving} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-medium flex items-center gap-2 disabled:opacity-50">
              <Save className="w-4 h-4" />
              {saving ? 'Enregistrement…' : 'Enregistrer'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
