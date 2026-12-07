import React, { useEffect, useState } from 'react';
import { Crown, Users, ShieldCheck, ChevronDown, Save, RotateCcw, Check, AlertTriangle, ArrowDown, Link2, Loader2 } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { AppMode } from '../../types';
import { AGENT_TEAMS, AgentDefinition, AgentLevel, GENERAL_HARNESS, HARNESS_KEY, LEVEL_LABEL, TEAM_HARNESS } from '../../agents/agentCatalog';
import { clearTeamConfigCache } from '../../agents/harness';
import { articleToInstructions, fetchArticle } from '../../agents/contextLibrary';

interface Setting {
  enabled: boolean;
  instructions: string;
}

const LEVELS: Array<{ level: AgentLevel; icon: React.ElementType; description: string; color: string }> = [
  { level: 'direction', icon: Crown, description: 'Cadre le travail au départ et valide le résultat complet à la fin.', color: 'text-amber-600 bg-amber-50 border-amber-200' },
  { level: 'specialiste', icon: Users, description: 'Analysent, choisissent les documents utiles et rédigent.', color: 'text-sky-700 bg-sky-50 border-sky-200' },
  { level: 'controle', icon: ShieldCheck, description: 'Relit chaque livrable. Un défaut sérieux renvoie le texte au rédacteur, puis il est recontrôlé.', color: 'text-rose-700 bg-rose-50 border-rose-200' },
];

const settingKey = (team: string, agentKey: string) => `${team}:${agentKey}`;

/**
 * Champ « lien d'un article » sous des consignes : le serveur lit l'article, l'IA en
 * tire des consignes, et elles sont ajoutées au texte pour relecture avant enregistrement.
 */
const ArticleLink: React.FC<{ target: string; isDark: boolean; onInstructions: (text: string) => void }> = ({ target, isDark, onInstructions }) => {
  const [url, setUrl] = useState('');
  const [step, setStep] = useState<'lecture' | 'consignes' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const run = async () => {
    const link = url.trim();
    if (!link || step) return;
    setError(null);
    setDone(false);
    try {
      setStep('lecture');
      const article = await fetchArticle(link);
      setStep('consignes');
      onInstructions(await articleToInstructions(article, target));
      setUrl('');
      setDone(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setStep(null);
    }
  };

  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  return (
    <div className="mt-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Link2 className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${muted}`} />
          <input
            type="url"
            value={url}
            onChange={e => { setUrl(e.target.value); setDone(false); }}
            onKeyDown={e => { if (e.key === 'Enter') run(); }}
            disabled={!!step}
            placeholder="Lien d'un article dont tirer des consignes : https://…"
            maxLength={2000}
            className={`w-full pl-9 pr-3 py-1.5 rounded-lg border text-sm focus:outline-none focus:ring-2 focus:ring-gray-400 ${isDark ? 'bg-gray-900 border-gray-600 text-white' : 'bg-white border-gray-300 text-gray-900'}`}
          />
        </div>
        <button
          onClick={run}
          disabled={!url.trim() || !!step}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium inline-flex items-center gap-2 flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${isDark ? 'bg-gray-700 text-white hover:bg-gray-600' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'}`}
        >
          {step && <Loader2 className="w-4 h-4 animate-spin" />}
          {step === 'lecture' ? 'Lecture…' : step === 'consignes' ? 'Rédaction…' : 'Extraire'}
        </button>
      </div>
      {error && <p className="mt-1 text-xs text-red-600">Lien non exploité : {error}</p>}
      {done && <p className={`mt-1 text-xs ${muted}`}>Consignes ajoutées ci-dessus. Relisez-les, puis enregistrez.</p>}
    </div>
  );
};

/** Équipe d'agents du mode : activation et consignes de chaque agent. */
export const TeamPanel: React.FC<{ mode: AppMode }> = ({ mode }) => {
  const { user } = useAuth();
  const { isDark } = useTheme();
  const [settings, setSettings] = useState<Record<string, Setting>>({});
  const [saved, setSaved] = useState<Record<string, Setting>>({});
  const [openAgent, setOpenAgent] = useState<string | null>(null);
  const [showDefault, setShowDefault] = useState<string | null>(null);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    supabase
      .from('agent_settings')
      .select('team, agent_key, enabled, instructions')
      .eq('user_id', user.id)
      .in('team', ['general', mode])
      .then(({ data, error: loadError }) => {
        if (loadError) {
          setError(`Réglages illisibles : ${loadError.message}`);
          return;
        }
        const loaded: Record<string, Setting> = {};
        (data || []).forEach(row => {
          loaded[settingKey(row.team, row.agent_key)] = { enabled: row.enabled, instructions: row.instructions || '' };
        });
        setSettings(loaded);
        setSaved(loaded);
      });
  }, [user?.id, mode]);

  const get = (team: string, agentKey: string): Setting => settings[settingKey(team, agentKey)] || { enabled: true, instructions: '' };
  const isDirty = (team: string, agentKey: string) => {
    const a = get(team, agentKey);
    const b = saved[settingKey(team, agentKey)] || { enabled: true, instructions: '' };
    return a.enabled !== b.enabled || a.instructions !== b.instructions;
  };
  const patch = (team: string, agentKey: string, value: Partial<Setting>) =>
    setSettings(prev => ({ ...prev, [settingKey(team, agentKey)]: { ...get(team, agentKey), ...value } }));

  const save = async (team: string, agentKey: string, override?: Setting) => {
    if (!user) return;
    const value = override || get(team, agentKey);
    const key = settingKey(team, agentKey);
    setSavingKey(key);
    const { error: saveError } = await supabase.from('agent_settings').upsert(
      { user_id: user.id, team, agent_key: agentKey, enabled: value.enabled, instructions: value.instructions.trim(), updated_at: new Date().toISOString() },
      { onConflict: 'user_id,team,agent_key' }
    );
    setSavingKey(null);
    if (saveError) {
      setError(`Enregistrement impossible : ${saveError.message}`);
      return;
    }
    setError(null);
    clearTeamConfigCache();
    setSettings(prev => ({ ...prev, [key]: value }));
    setSaved(prev => ({ ...prev, [key]: value }));
  };

  const toggle = (agent: AgentDefinition) => {
    const value = { ...get(mode, agent.key), enabled: !get(mode, agent.key).enabled };
    patch(mode, agent.key, value);
    save(mode, agent.key, value);
  };

  /** Ajoute des consignes à la suite de celles déjà saisies, sans les enregistrer. */
  const append = (team: string, agentKey: string, text: string) =>
    setSettings(prev => {
      const key = settingKey(team, agentKey);
      const current = prev[key] || { enabled: true, instructions: '' };
      const existing = current.instructions.trim();
      return { ...prev, [key]: { ...current, instructions: existing ? `${existing}\n\n${text}` : text } };
    });

  const card = `rounded-xl border ${isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`;
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  const strong = isDark ? 'text-white' : 'text-gray-900';
  const area = `w-full px-3 py-2 rounded-lg border text-sm resize-y focus:outline-none focus:ring-2 focus:ring-gray-400 ${isDark ? 'bg-gray-900 border-gray-600 text-white' : 'bg-white border-gray-300 text-gray-900'}`;

  const saveButton = (team: string, agentKey: string) => {
    const dirty = isDirty(team, agentKey);
    return (
      <button
        onClick={() => save(team, agentKey)}
        disabled={!dirty || savingKey === settingKey(team, agentKey)}
        className={`px-3 py-1.5 rounded-lg text-sm font-medium inline-flex items-center gap-2 ${dirty ? 'bg-gray-900 text-white hover:bg-gray-800' : isDark ? 'bg-gray-700 text-gray-400' : 'bg-gray-100 text-gray-500'}`}
      >
        {dirty ? <Save className="w-4 h-4" /> : <Check className="w-4 h-4" />}
        {savingKey === settingKey(team, agentKey) ? 'Enregistrement…' : dirty ? 'Enregistrer' : 'Enregistré'}
      </button>
    );
  };

  const harnessBlock = (team: 'general' | AppMode, title: string, subtitle: string, defaultText: string, placeholder: string) => (
    <div className={`${card} p-5`}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h3 className={`font-semibold ${strong}`}>{title}</h3>
          <p className={`text-sm ${muted}`}>{subtitle}</p>
        </div>
        {saveButton(team, HARNESS_KEY)}
      </div>
      <button onClick={() => setShowDefault(showDefault === team ? null : team)} className={`mt-3 text-sm inline-flex items-center gap-1 ${muted} hover:underline`}>
        <ChevronDown className={`w-4 h-4 transition-transform ${showDefault === team ? 'rotate-180' : ''}`} />
        {showDefault === team ? 'Masquer les règles intégrées' : 'Voir les règles intégrées'}
      </button>
      {showDefault === team && (
        <pre className={`mt-2 p-3 rounded-lg text-xs whitespace-pre-wrap leading-relaxed ${isDark ? 'bg-gray-900 text-gray-300' : 'bg-gray-50 text-gray-700'}`}>{defaultText}</pre>
      )}
      <label className={`block mt-4 mb-1 text-sm font-medium ${strong}`}>Vos consignes (elles s'ajoutent aux règles intégrées)</label>
      <textarea className={area} rows={4} value={get(team, HARNESS_KEY).instructions} onChange={e => patch(team, HARNESS_KEY, { instructions: e.target.value })} placeholder={placeholder} />
      <ArticleLink target={`toute l'équipe d'agents (${title.toLowerCase()})`} isDark={isDark} onInstructions={text => append(team, HARNESS_KEY, text)} />
    </div>
  );

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <AlertTriangle className="w-5 h-5 flex-shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {harnessBlock(
          'general',
          'Consignes générales',
          'Règles de comportement suivies par tous les agents, dans les deux modes.',
          GENERAL_HARNESS,
          'Ex : Toujours vouvoyer. Citer les articles du Code de la commande publique entre parenthèses. Marchés situés à La Réunion : tenir compte du contexte ultramarin.'
        )}
        {harnessBlock(
          mode,
          mode === 'creation' ? 'Consignes de la création de marché' : 'Consignes de la réponse aux appels d\'offres',
          'Règles propres à ce mode, suivies par toute cette équipe.',
          TEAM_HARNESS[mode],
          mode === 'creation'
            ? 'Ex : Prévoir systématiquement une clause d\'insertion sociale. Délai de paiement de 30 jours.'
            : 'Ex : Toujours ouvrir une section par l\'engagement pris, puis la preuve. Pas de phrases de plus de 25 mots.'
        )}
      </div>

      <div>
        <h3 className={`text-lg font-semibold ${strong}`}>L'équipe et son organisation</h3>
        <p className={`text-sm ${muted}`}>Le travail descend de la direction aux spécialistes, passe au contrôle, puis remonte à la direction pour la validation finale.</p>
      </div>

      {LEVELS.map(({ level, icon: LevelIcon, description, color }, index) => {
        const agents = AGENT_TEAMS[mode].filter(a => a.level === level);
        return (
          <React.Fragment key={level}>
            {index > 0 && <ArrowDown className={`w-5 h-5 mx-auto ${muted}`} />}
            <section className={`${card} p-5`}>
              <div className="flex items-center gap-3 mb-4">
                <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-sm font-semibold ${color}`}>
                  <LevelIcon className="w-4 h-4" /> {LEVEL_LABEL[level]}
                </span>
                <span className={`text-sm ${muted}`}>{description}</span>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {agents.map(agent => {
                  const value = get(mode, agent.key);
                  const active = agent.required || value.enabled;
                  const opened = openAgent === agent.key;
                  return (
                    <article key={agent.key} className={`rounded-lg border p-4 transition-opacity ${isDark ? 'border-gray-700 bg-gray-900/40' : 'border-gray-200 bg-gray-50'} ${active ? '' : 'opacity-60'}`}>
                      <div className="flex items-start gap-3">
                        <div className="min-w-0 flex-1">
                          <h4 className={`font-semibold ${strong}`}>{agent.name}</h4>
                          <p className={`text-sm ${muted}`}>{agent.role}</p>
                        </div>
                        {agent.required ? (
                          <span className={`text-xs px-2 py-1 rounded-full flex-shrink-0 ${isDark ? 'bg-gray-700 text-gray-300' : 'bg-gray-200 text-gray-600'}`}>Indispensable</span>
                        ) : (
                          <button
                            role="switch"
                            aria-checked={value.enabled}
                            onClick={() => toggle(agent)}
                            title={value.enabled ? 'Désactiver cet agent' : 'Activer cet agent'}
                            className={`relative w-11 h-6 rounded-full flex-shrink-0 transition-colors ${value.enabled ? 'bg-emerald-500' : 'bg-gray-300'}`}
                          >
                            <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${value.enabled ? 'translate-x-5' : ''}`} />
                          </button>
                        )}
                      </div>
                      <button onClick={() => setOpenAgent(opened ? null : agent.key)} className={`mt-3 text-sm inline-flex items-center gap-1 ${muted} hover:underline`}>
                        <ChevronDown className={`w-4 h-4 transition-transform ${opened ? 'rotate-180' : ''}`} />
                        {value.instructions.trim() ? 'Consignes personnalisées' : 'Personnaliser ses consignes'}
                      </button>
                      {opened && (
                        <div className="mt-3 space-y-3">
                          <div>
                            <p className={`text-xs font-semibold uppercase tracking-wide mb-1 ${muted}`}>Rôle intégré</p>
                            <p className={`text-xs leading-relaxed p-3 rounded-lg ${isDark ? 'bg-gray-900 text-gray-300' : 'bg-white border border-gray-200 text-gray-700'}`}>{agent.prompt}</p>
                          </div>
                          <div>
                            <p className={`text-xs font-semibold uppercase tracking-wide mb-1 ${muted}`}>Vos consignes pour cet agent</p>
                            <textarea className={area} rows={4} value={value.instructions} onChange={e => patch(mode, agent.key, { instructions: e.target.value })} placeholder="Ce que cet agent doit toujours faire, ou ne jamais faire." />
                            <ArticleLink target={`l'agent « ${agent.name} » — ${agent.role}`} isDark={isDark} onInstructions={text => append(mode, agent.key, text)} />
                          </div>
                          <div className="flex items-center justify-between">
                            <button
                              onClick={() => { const reset = { ...value, instructions: '' }; patch(mode, agent.key, reset); save(mode, agent.key, reset); }}
                              disabled={!value.instructions.trim()}
                              className={`text-sm inline-flex items-center gap-1 ${muted} hover:underline disabled:opacity-40`}
                            >
                              <RotateCcw className="w-4 h-4" /> Réinitialiser
                            </button>
                            {saveButton(mode, agent.key)}
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          </React.Fragment>
        );
      })}
    </div>
  );
};
