import React, { useMemo, useRef, useState } from 'react';
import {
  X, Landmark, Plus, ArrowRight, ArrowLeft, Sparkles, UploadCloud, FileText, Trash2, Loader2, Check,
  CheckCircle2, AlertTriangle, HelpCircle, Circle, FileStack, Crown, Users, ShieldCheck,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { CreationDetails, Market, Workspace } from '../../types';
import { MARKET_TYPES, PIECE_CATALOG, PROCEDURES } from './pieceCatalog';
import { CoherenceReport, SourceDocument, analyseBrief, runCreation } from '../../agents/creationPipeline';
import { AgentStep } from '../../agents/harness';
import { AGENT_TEAMS } from '../../agents/agentCatalog';

const STEPS = ['Pour qui ?', 'Votre besoin', 'La fiche du marché', 'Les pièces'];
const ACCEPTED = ['pdf', 'doc', 'docx', 'txt', 'xlsx'];

interface UploadedDoc extends SourceDocument {
  size: number;
}

type PieceStatus = 'attente' | 'en_cours' | 'termine' | 'erreur';

const LEVEL_ICON = { direction: Crown, specialiste: Users, controle: ShieldCheck } as const;
const agentLevel = (key: string) => AGENT_TEAMS.creation.find(a => a.key === key)?.level || 'specialiste';

const defaultDeadline = () => {
  const date = new Date();
  date.setDate(date.getDate() + 35);
  return date.toISOString().split('T')[0];
};

interface CreationWizardProps {
  onClose: () => void;
  /** Appelé quand le marché est créé ; `open` demande d'ouvrir l'atelier des pièces. */
  onFinished: (market: Market | null, open: boolean) => void;
}

export const CreationWizard: React.FC<CreationWizardProps> = ({ onClose, onFinished }) => {
  const { user } = useAuth();
  const { workspaces, activeWorkspace, createWorkspace, setActiveWorkspaceId } = useWorkspace();

  const [step, setStep] = useState(0);
  const [buyerId, setBuyerId] = useState<string | null>(activeWorkspace?.id || null);
  const [newBuyer, setNewBuyer] = useState<{ name: string; type: string; city: string } | null>(workspaces.length === 0 ? { name: '', type: 'Commune', city: '' } : null);
  const [brief, setBrief] = useState('');
  const [documents, setDocuments] = useState<UploadedDoc[]>([]);
  const [reading, setReading] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [reference, setReference] = useState('');
  const [deadline, setDeadline] = useState(defaultDeadline());
  const [budget, setBudget] = useState('');
  const [details, setDetails] = useState<CreationDetails>({ market_type: 'Services', procedure: PROCEDURES[0], variants_allowed: false });
  const [analysed, setAnalysed] = useState(false);

  const [selected, setSelected] = useState<Set<string>>(new Set(PIECE_CATALOG.map(p => p.type)));
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState(false);
  const [market, setMarket] = useState<Market | null>(null);
  const [agentSteps, setAgentSteps] = useState<AgentStep[]>([]);
  const [pieceStatus, setPieceStatus] = useState<Record<string, PieceStatus>>({});
  const [coherence, setCoherence] = useState<CoherenceReport | null>(null);
  const [failures, setFailures] = useState<Array<{ type: string; error: string }>>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const journalEnd = useRef<HTMLDivElement>(null);

  const buyer: Workspace | null = useMemo(() => workspaces.find(w => w.id === buyerId) || null, [workspaces, buyerId]);
  const setDetail = (key: keyof CreationDetails, value: string | boolean) => setDetails(prev => ({ ...prev, [key]: value }));

  const input = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-white';
  const label = 'block text-sm font-medium text-gray-700 mb-1';
  const primary = 'px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-medium inline-flex items-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed';
  const secondary = 'px-5 py-2.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium inline-flex items-center gap-2 disabled:opacity-50';

  const addFiles = async (list: FileList | File[]) => {
    const { documentExtractor } = await import('../../lib/documentExtractor');
    for (const file of Array.from(list)) {
      const extension = file.name.split('.').pop()?.toLowerCase() || '';
      if (!ACCEPTED.includes(extension)) {
        setError(`« ${file.name} » : format non pris en charge (PDF, Word, Excel ou texte).`);
        continue;
      }
      setReading(prev => [...prev, file.name]);
      try {
        const result = await documentExtractor.extractContent(file, file.name);
        const text = (result.text || '').trim();
        if (text.length < 20) throw new Error('aucun texte lisible');
        setDocuments(prev => [...prev.filter(d => d.name !== file.name), { name: file.name, text, size: file.size }]);
      } catch (e) {
        setError(`« ${file.name} » n'a pas pu être lu : ${(e as Error).message}`);
      } finally {
        setReading(prev => prev.filter(n => n !== file.name));
      }
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  const confirmBuyer = async () => {
    setError(null);
    if (newBuyer) {
      if (!newBuyer.name.trim()) return;
      setBusy(true);
      const created = await createWorkspace({ name: newBuyer.name, details: { entity_type: newBuyer.type, city: newBuyer.city.trim() || undefined } });
      setBusy(false);
      if (!created) {
        setError("Le donneur d'ordre n'a pas pu être créé.");
        return;
      }
      setBuyerId(created.id);
      setNewBuyer(null);
    } else if (buyerId) {
      setActiveWorkspaceId(buyerId);
    } else return;
    setStep(1);
  };

  const analyse = async () => {
    if (!user || !buyer) return;
    setBusy(true);
    setError(null);
    try {
      const result = await analyseBrief({ userId: user.id, buyer, brief, documents });
      setTitle(result.title);
      setReference(result.reference);
      setBudget(result.budget ? String(result.budget) : '');
      setDetails(result.details);
      setAnalysed(true);
      setStep(2);
    } catch (e) {
      setError(`L'analyse n'a pas abouti : ${(e as Error).message}. Vous pouvez réessayer ou remplir la fiche vous-même.`);
    } finally {
      setBusy(false);
    }
  };

  const fillManually = () => {
    setDetails(prev => ({ ...prev, needs: prev.needs || brief.trim(), brief: brief.trim(), award_criteria: prev.award_criteria || buyer?.details?.usual_criteria || '' }));
    setStep(2);
  };

  const launch = async () => {
    if (!user || !buyer) return;
    setError(null);
    setRunning(true);
    setAgentSteps([]);
    setFailures([]);
    setCoherence(null);
    const types = PIECE_CATALOG.filter(p => selected.has(p.type)).map(p => p.type);
    setPieceStatus(Object.fromEntries(types.map(t => [t, 'attente' as PieceStatus])));

    try {
      let current = market;
      if (!current) {
        const { data, error: insertError } = await supabase
          .from('markets')
          .insert({
            title: title.trim(),
            reference: reference.trim(),
            client: buyer.name,
            deadline,
            budget: parseFloat(budget) || 0,
            description: (details.needs || '').slice(0, 1000),
            creation_details: details,
            status: 'en_cours',
            mode: 'creation',
            user_id: user.id,
            workspace_id: buyer.id,
          })
          .select()
          .single();
        if (insertError || !data) throw new Error(insertError?.message || 'création du marché impossible');
        current = data as Market;
        setMarket(current);

        if (documents.length > 0) {
          const { error: docsError } = await supabase.from('market_documents').insert(
            documents.map(d => ({
              market_id: current!.id,
              user_id: user.id,
              name: d.name,
              file_path: '',
              file_size: d.size,
              file_type: d.name.split('.').pop()?.toLowerCase() || '',
              analysis_status: 'completed',
              extracted_content: d.text,
            }))
          );
          if (docsError) setError(`Les documents sources n'ont pas été enregistrés : ${docsError.message}`);
        }
      }

      const result = await runCreation({
        marketId: current.id,
        userId: user.id,
        pieceTypes: types,
        onStep: s => {
          setAgentSteps(prev => (prev.some(p => p.id === s.id) ? prev.map(p => (p.id === s.id ? s : p)) : [...prev, s]));
          requestAnimationFrame(() => journalEnd.current?.scrollIntoView({ block: 'end' }));
        },
        onPiece: (type, status) => setPieceStatus(prev => ({ ...prev, [type]: status })),
      });
      setCoherence(result.coherence);
      setFailures(result.failed);
      setDone(true);
    } catch (e) {
      setError(`La rédaction s'est interrompue : ${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  };

  const close = () => {
    if (running) {
      if (!confirm('La rédaction est en cours. Si vous fermez, les pièces déjà terminées sont conservées mais les autres seront à relancer. Fermer ?')) return;
    } else if (!market && (brief.trim() || title.trim()) && !confirm('Abandonner la création de ce marché ?')) {
      return;
    }
    if (market) onFinished(market, false);
    else onClose();
  };

  const canCreate = title.trim() && reference.trim() && deadline && (details.needs || '').trim();
  const finishedCount = Object.values(pieceStatus).filter(s => s === 'termine').length;

  return (
    <div className="fixed inset-0 z-50 bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-200 px-8 py-4 flex items-center gap-8">
        <div className="flex items-center gap-3 flex-shrink-0">
          <div className="bg-emerald-600 p-2 rounded-lg"><Sparkles className="w-5 h-5 text-white" /></div>
          <div>
            <h2 className="font-bold text-gray-900 leading-tight">Nouveau marché</h2>
            <p className="text-xs text-gray-500">{buyer ? `Pour ${buyer.name}` : 'Assistant de création'}</p>
          </div>
        </div>
        <ol className="flex-1 flex items-center justify-center gap-2">
          {STEPS.map((name, index) => (
            <li key={name} className="flex items-center gap-2">
              {index > 0 && <span className={`w-10 h-0.5 ${index <= step ? 'bg-emerald-500' : 'bg-gray-200'}`} />}
              <span className={`w-7 h-7 rounded-full flex items-center justify-center text-sm font-semibold ${index < step ? 'bg-emerald-500 text-white' : index === step ? 'bg-emerald-600 text-white ring-4 ring-emerald-100' : 'bg-gray-200 text-gray-500'}`}>
                {index < step ? <Check className="w-4 h-4" /> : index + 1}
              </span>
              <span className={`text-sm font-medium hidden lg:inline ${index === step ? 'text-gray-900' : 'text-gray-500'}`}>{name}</span>
            </li>
          ))}
        </ol>
        <button onClick={close} className="p-2 text-gray-400 hover:text-gray-600 flex-shrink-0" title="Fermer"><X className="w-6 h-6" /></button>
      </header>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-8 py-8">
          {error && (
            <div className="mb-6 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              <AlertTriangle className="w-5 h-5 flex-shrink-0" />
              <span className="flex-1">{error}</span>
              <button onClick={() => setError(null)}><X className="w-4 h-4" /></button>
            </div>
          )}

          {step === 0 && (
            <>
              <h3 className="text-2xl font-bold text-gray-900">Pour quel donneur d'ordre créez-vous ce marché ?</h3>
              <p className="text-gray-600 mt-1 mb-6">Sa fiche et ses documents seront fournis aux agents, sans mélange avec les autres.</p>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {workspaces.map(w => (
                  <button
                    key={w.id}
                    onClick={() => { setBuyerId(w.id); setNewBuyer(null); }}
                    className={`text-left rounded-xl border-2 p-5 bg-white transition-all hover:shadow-md ${buyerId === w.id && !newBuyer ? 'border-emerald-500 ring-4 ring-emerald-50' : 'border-gray-200'}`}
                  >
                    <Landmark className="w-7 h-7 text-emerald-600 mb-3" />
                    <p className="font-semibold text-gray-900">{w.name}</p>
                    <p className="text-sm text-gray-500">{[w.details?.entity_type, w.details?.city].filter(Boolean).join(' · ') || 'Fiche à compléter'}</p>
                  </button>
                ))}
                <button
                  onClick={() => setNewBuyer({ name: '', type: 'Commune', city: '' })}
                  className={`text-left rounded-xl border-2 border-dashed p-5 transition-all hover:bg-white ${newBuyer ? 'border-emerald-500 bg-white' : 'border-gray-300'}`}
                >
                  <Plus className="w-7 h-7 text-gray-400 mb-3" />
                  <p className="font-semibold text-gray-900">Nouveau donneur d'ordre</p>
                  <p className="text-sm text-gray-500">Collectivité, établissement, bailleur…</p>
                </button>
              </div>
              {newBuyer && (
                <div className="mt-6 rounded-xl border border-gray-200 bg-white p-5 grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-1">
                    <label className={label}>Nom *</label>
                    <input className={input} autoFocus value={newBuyer.name} onChange={e => setNewBuyer({ ...newBuyer, name: e.target.value })} placeholder="Ex : Commune de Saint-Paul" />
                  </div>
                  <div>
                    <label className={label}>Type</label>
                    <select className={input} value={newBuyer.type} onChange={e => setNewBuyer({ ...newBuyer, type: e.target.value })}>
                      {['Commune', 'Intercommunalité (EPCI)', 'Département', 'Région', 'Établissement public', 'Établissement de santé', 'Bailleur social', 'Société publique locale / SEM', 'État / service déconcentré', 'Acheteur privé', 'Autre'].map(t => <option key={t}>{t}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={label}>Ville</label>
                    <input className={input} value={newBuyer.city} onChange={e => setNewBuyer({ ...newBuyer, city: e.target.value })} />
                  </div>
                  <p className="md:col-span-3 text-sm text-gray-500">Vous compléterez sa fiche (représentant, SIRET, profil acheteur…) dans « Donneurs d'ordre » : plus elle est complète, moins les pièces contiendront de « [À compléter] ».</p>
                </div>
              )}
            </>
          )}

          {step === 1 && (
            <>
              <h3 className="text-2xl font-bold text-gray-900">Décrivez le besoin, avec vos mots</h3>
              <p className="text-gray-600 mt-1 mb-6">Quelques lignes suffisent. L'analyste du besoin en tire la fiche du marché, que vous vérifierez à l'étape suivante.</p>
              <textarea
                className={`${input} text-base leading-relaxed`}
                rows={8}
                autoFocus
                value={brief}
                onChange={e => setBrief(e.target.value)}
                placeholder={"Ex : Nous voulons confier l'entretien des espaces verts de la commune (12 hectares, 3 écoles, 2 cimetières) pour 1 an reconductible 3 fois, environ 80 000 € HT par an. Tonte, taille, désherbage sans produits phytosanitaires. Une clause d'insertion est souhaitée."}
              />
              <div
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); addFiles(e.dataTransfer.files); }}
                onClick={() => fileInput.current?.click()}
                className="mt-5 cursor-pointer rounded-xl border-2 border-dashed border-gray-300 hover:border-emerald-400 bg-white p-6 text-center"
              >
                <UploadCloud className="w-8 h-8 mx-auto mb-2 text-emerald-600" />
                <p className="font-medium text-gray-900">Ajoutez les documents de ce marché (facultatif)</p>
                <p className="text-sm text-gray-500">Note de besoin, délibération, plans, ancien marché, estimation… Ils primeront sur tout le reste.</p>
                <input ref={fileInput} type="file" multiple className="hidden" accept={ACCEPTED.map(e => `.${e}`).join(',')} onChange={e => e.target.files && addFiles(e.target.files)} />
              </div>
              {(documents.length > 0 || reading.length > 0) && (
                <ul className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-2">
                  {documents.map(d => (
                    <li key={d.name} className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
                      <FileText className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                      <span className="truncate flex-1 text-gray-900">{d.name}</span>
                      <span className="text-gray-500 flex-shrink-0">{Math.max(1, Math.round(d.text.length / 1000))} k car.</span>
                      <button onClick={() => setDocuments(prev => prev.filter(x => x.name !== d.name))} className="text-gray-400 hover:text-red-600"><Trash2 className="w-4 h-4" /></button>
                    </li>
                  ))}
                  {reading.map(name => (
                    <li key={name} className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-500">
                      <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" /> <span className="truncate">Lecture de {name}…</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <h3 className="text-2xl font-bold text-gray-900">Vérifiez la fiche du marché</h3>
              <p className="text-gray-600 mt-1 mb-6">
                {analysed ? "L'analyste a rempli ce qu'il a pu déduire. Corrigez ce qui doit l'être : tous les agents s'appuieront sur cette fiche." : 'Renseignez la fiche : tous les agents s\'appuieront dessus.'}
              </p>
              {(details.open_questions || []).length > 0 && (
                <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <p className="font-semibold text-amber-900 flex items-center gap-2"><HelpCircle className="w-5 h-5" /> Points à confirmer</p>
                  <ul className="mt-2 space-y-1 text-sm text-amber-900 list-disc pl-6">
                    {details.open_questions!.map(q => <li key={q}>{q}</li>)}
                  </ul>
                  <p className="text-xs text-amber-800 mt-2">Répondez-y dans les champs ci-dessous, ou dans « Clauses particulières ».</p>
                </div>
              )}
              <div className="rounded-xl border border-gray-200 bg-white p-6 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="md:col-span-3">
                    <label className={label}>Objet du marché *</label>
                    <input className={input} value={title} maxLength={200} onChange={e => setTitle(e.target.value)} />
                  </div>
                  <div>
                    <label className={label}>Référence *</label>
                    <input className={input} value={reference} maxLength={50} onChange={e => setReference(e.target.value)} placeholder="Ex : 2027-ST-004" />
                  </div>
                  <div>
                    <label className={label}>Date limite de remise des offres *</label>
                    <input type="date" className={input} value={deadline} onChange={e => setDeadline(e.target.value)} />
                  </div>
                  <div>
                    <label className={label}>Montant estimé HT (€)</label>
                    <input type="number" min="0" className={input} value={budget} onChange={e => setBudget(e.target.value)} placeholder="0" />
                  </div>
                  <div>
                    <label className={label}>Type de marché</label>
                    <select className={input} value={details.market_type || ''} onChange={e => setDetail('market_type', e.target.value)}>
                      {MARKET_TYPES.map(t => <option key={t}>{t}</option>)}
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className={label}>Procédure de passation</label>
                    <select className={input} value={details.procedure || ''} onChange={e => setDetail('procedure', e.target.value)}>
                      {PROCEDURES.map(p => <option key={p}>{p}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={label}>Durée ou délai d'exécution</label>
                    <input className={input} value={details.duration || ''} onChange={e => setDetail('duration', e.target.value)} />
                  </div>
                  <div>
                    <label className={label}>Lieu d'exécution</label>
                    <input className={input} value={details.execution_place || ''} onChange={e => setDetail('execution_place', e.target.value)} />
                  </div>
                  <div>
                    <label className={label}>Code CPV</label>
                    <input className={input} value={details.cpv || ''} onChange={e => setDetail('cpv', e.target.value)} />
                  </div>
                </div>
                <div>
                  <label className={label}>Description du besoin *</label>
                  <textarea className={`${input} resize-y`} rows={7} value={details.needs || ''} onChange={e => setDetail('needs', e.target.value)} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className={label}>Allotissement</label>
                    <textarea className={`${input} resize-y`} rows={3} value={details.lots || ''} onChange={e => setDetail('lots', e.target.value)} placeholder="Lots, ou « marché unique » avec sa justification" />
                  </div>
                  <div>
                    <label className={label}>Critères d'attribution</label>
                    <textarea className={`${input} resize-y`} rows={3} value={details.award_criteria || ''} onChange={e => setDetail('award_criteria', e.target.value)} placeholder="Ex : Valeur technique 60 %, prix 40 %" />
                  </div>
                </div>
                <div>
                  <label className={label}>Clauses particulières souhaitées</label>
                  <textarea className={`${input} resize-y`} rows={2} value={details.specific_clauses || ''} onChange={e => setDetail('specific_clauses', e.target.value)} />
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-700">
                  <input type="checkbox" checked={!!details.variants_allowed} onChange={e => setDetail('variants_allowed', e.target.checked)} />
                  Variantes autorisées
                </label>
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <h3 className="text-2xl font-bold text-gray-900">{done ? 'Votre dossier est prêt à relire' : running ? "L'équipe rédige votre dossier" : 'Quelles pièces faut-il rédiger ?'}</h3>
              <p className="text-gray-600 mt-1 mb-6">
                {done
                  ? `${finishedCount} pièce(s) rédigée(s) et contrôlée(s). Ouvrez l'atelier pour les relire, les modifier et les exporter.`
                  : running
                    ? 'Chaque pièce est rédigée, contrôlée, puis corrigée si le contrôleur relève un défaut. Comptez quelques minutes.'
                    : 'Tout est coché par défaut. Vous pourrez rédiger ou refaire une pièce plus tard depuis l\'atelier.'}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {PIECE_CATALOG.map(piece => {
                  const status = pieceStatus[piece.type];
                  const checked = selected.has(piece.type);
                  const locked = running || done;
                  return (
                    <button
                      key={piece.type}
                      disabled={locked}
                      onClick={() => setSelected(prev => { const n = new Set(prev); n.has(piece.type) ? n.delete(piece.type) : n.add(piece.type); return n; })}
                      className={`text-left rounded-xl border-2 p-4 bg-white transition-all ${checked ? 'border-emerald-500' : 'border-gray-200 opacity-60'} ${locked ? 'cursor-default' : 'hover:shadow-md'}`}
                    >
                      <div className="flex items-center gap-2">
                        {status === 'en_cours' ? <Loader2 className="w-5 h-5 text-emerald-600 animate-spin" />
                          : status === 'termine' ? <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                          : status === 'erreur' ? <AlertTriangle className="w-5 h-5 text-red-500" />
                          : checked ? <span className="w-5 h-5 rounded bg-emerald-600 flex items-center justify-center"><Check className="w-3.5 h-3.5 text-white" /></span>
                          : <Circle className="w-5 h-5 text-gray-300" />}
                        <span className="font-semibold text-gray-900">{piece.shortName}</span>
                        {status && (
                          <span className="ml-auto text-xs text-gray-500">
                            {status === 'attente' ? 'en attente' : status === 'en_cours' ? 'en cours' : status === 'termine' ? 'terminée' : 'échec'}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-gray-700 mt-1">{piece.title}</p>
                      <p className="text-xs text-gray-500 mt-0.5">{piece.description}</p>
                    </button>
                  );
                })}
              </div>

              {agentSteps.length > 0 && (
                <div className="mt-6 rounded-xl border border-gray-200 bg-white">
                  <p className="px-5 py-3 border-b border-gray-200 font-semibold text-gray-900">Journal de l'équipe</p>
                  <ul className="max-h-72 overflow-y-auto divide-y divide-gray-100">
                    {agentSteps.map(s => {
                      const LevelIcon = LEVEL_ICON[agentLevel(s.agent)];
                      return (
                        <li key={s.id} className="px-5 py-2.5 flex items-center gap-3 text-sm">
                          {s.status === 'en_cours' ? <Loader2 className="w-4 h-4 text-emerald-600 animate-spin flex-shrink-0" />
                            : s.status === 'termine' ? <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                            : <AlertTriangle className="w-4 h-4 text-red-500 flex-shrink-0" />}
                          <span className="inline-flex items-center gap-1.5 font-medium text-gray-900 w-56 flex-shrink-0"><LevelIcon className="w-4 h-4 text-gray-400" />{s.name}</span>
                          <span className="text-gray-700 flex-1 truncate">{s.label}</span>
                          {s.detail && <span className={`text-xs flex-shrink-0 ${s.status === 'erreur' ? 'text-red-600' : 'text-gray-500'}`}>{s.detail}</span>}
                        </li>
                      );
                    })}
                    <div ref={journalEnd} />
                  </ul>
                </div>
              )}

              {done && (
                <div className={`mt-6 rounded-xl border p-5 ${coherence && !coherence.coherent ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
                  <p className="font-semibold text-gray-900 flex items-center gap-2">
                    <Crown className="w-5 h-5 text-amber-600" /> Avis du directeur de consultation
                  </p>
                  <p className="text-sm text-gray-800 mt-2">{coherence?.synthese || 'Le contrôle de cohérence d\'ensemble n\'a pas pu être réalisé : relisez les pièces dans l\'atelier.'}</p>
                  {coherence && coherence.incoherences.length > 0 && (
                    <ul className="mt-3 space-y-2 text-sm">
                      {coherence.incoherences.map((i, n) => (
                        <li key={n} className="rounded-lg bg-white border border-amber-200 p-3">
                          <span className="font-medium text-gray-900">{i.pieces.join(' / ')} — </span>{i.probleme}
                          {i.correction && <span className="block text-gray-600 mt-1">À faire : {i.correction}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {failures.length > 0 && (
                    <p className="text-sm text-red-700 mt-3">
                      Non rédigées : {failures.map(f => PIECE_CATALOG.find(p => p.type === f.type)?.shortName).join(', ')}. Relancez-les depuis l'atelier.
                    </p>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      <footer className="bg-white border-t border-gray-200 pl-8 pr-28 py-4 flex items-center justify-between">
        <div>
          {step > 0 && !running && !done && !market && (
            <button className={secondary} onClick={() => setStep(step - 1)} disabled={busy}><ArrowLeft className="w-4 h-4" /> Retour</button>
          )}
        </div>
        <div className="flex items-center gap-3">
          {step === 0 && (
            <button className={primary} onClick={confirmBuyer} disabled={busy || (newBuyer ? !newBuyer.name.trim() : !buyerId)}>
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : null} Continuer <ArrowRight className="w-4 h-4" />
            </button>
          )}
          {step === 1 && (
            <>
              <button className={secondary} onClick={fillManually} disabled={busy}>Remplir la fiche moi-même</button>
              <button className={primary} onClick={analyse} disabled={busy || reading.length > 0 || brief.trim().length < 20}>
                {busy ? <><Loader2 className="w-4 h-4 animate-spin" /> L'analyste étudie votre demande…</> : <><Sparkles className="w-4 h-4" /> Analyser ma demande</>}
              </button>
            </>
          )}
          {step === 2 && (
            <button className={primary} onClick={() => setStep(3)} disabled={!canCreate}>
              Choisir les pièces <ArrowRight className="w-4 h-4" />
            </button>
          )}
          {step === 3 && !done && (
            <button className={primary} onClick={launch} disabled={running || selected.size === 0}>
              {running ? <><Loader2 className="w-4 h-4 animate-spin" /> Rédaction en cours… {finishedCount}/{Object.keys(pieceStatus).length}</> : <><Sparkles className="w-4 h-4" /> Lancer la rédaction de {selected.size} pièce(s)</>}
            </button>
          )}
          {step === 3 && done && (
            <button className={primary} onClick={() => onFinished(market, true)}>
              <FileStack className="w-4 h-4" /> Ouvrir l'atelier des pièces
            </button>
          )}
        </div>
      </footer>
    </div>
  );
};
