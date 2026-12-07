import React, { useState } from 'react';
import { Library, Bot, Layers } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { AppMode } from '../../types';
import { LibraryPanel } from './LibraryPanel';
import { TeamPanel } from './TeamPanel';

type Tab = 'bibliotheque' | 'equipe';

const COPY: Record<AppMode, { title: string; subtitle: string; library: string; layers: string[]; accent: string; active: string }> = {
  creation: {
    title: 'Paramétrage de la création de marché',
    subtitle: 'Ce que les agents savent et comment ils travaillent quand vous créez un marché.',
    library: 'Bibliothèque de marchés',
    layers: ['Consignes générales', 'Bibliothèque de création', "Dossier du donneur d'ordre", 'Marché à créer'],
    accent: 'bg-emerald-600',
    active: 'border-emerald-600 text-emerald-700',
  },
  reponse: {
    title: 'Paramétrage de la réponse aux appels d\'offres',
    subtitle: 'Ce que les agents savent et comment ils travaillent quand vous répondez à un appel d\'offres.',
    library: 'Bibliothèque de réponse',
    layers: ['Consignes générales', 'Bibliothèque de réponse', "Appel d'offres", 'Dossier du client'],
    accent: 'bg-blue-600',
    active: 'border-blue-600 text-blue-700',
  },
};

/** Paramétrage d'un mode : sa bibliothèque de contexte et son équipe d'agents. */
export const ContextSettings: React.FC<{ mode: AppMode }> = ({ mode }) => {
  const { isDark } = useTheme();
  const [tab, setTab] = useState<Tab>('bibliotheque');
  const copy = COPY[mode];
  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  const strong = isDark ? 'text-white' : 'text-gray-900';

  const tabs: Array<{ id: Tab; label: string; icon: React.ElementType }> = [
    { id: 'bibliotheque', label: copy.library, icon: Library },
    { id: 'equipe', label: 'Équipe d\'agents et consignes', icon: Bot },
  ];

  return (
    <div className={`p-8 min-h-screen ${isDark ? 'bg-gray-900' : 'bg-gray-50'}`}>
      <div className="flex items-center gap-4 mb-6">
        <div className={`${copy.accent} p-3 rounded-xl shadow-lg`}>
          <Layers className="w-8 h-8 text-white" />
        </div>
        <div>
          <h1 className={`text-3xl font-bold ${strong}`}>{copy.title}</h1>
          <p className={`${muted} mt-1`}>{copy.subtitle}</p>
        </div>
      </div>

      <div className={`rounded-xl border p-4 mb-6 ${isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'}`}>
        <p className={`text-xs font-semibold uppercase tracking-wide mb-3 ${muted}`}>Les couches de contexte fournies aux agents, de la plus générale à la plus précise</p>
        <div className="flex flex-wrap items-center gap-2">
          {copy.layers.map((layer, index) => (
            <React.Fragment key={layer}>
              {index > 0 && <span className={muted}>›</span>}
              <span className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm font-medium ${index < 2 ? `${copy.accent} text-white` : isDark ? 'bg-gray-700 text-gray-200' : 'bg-gray-100 text-gray-700'}`}>
                <span className="opacity-70">{index + 1}</span> {layer}
              </span>
            </React.Fragment>
          ))}
        </div>
        <p className={`text-sm mt-3 ${muted}`}>
          Les couches 1 et 2 se règlent ici. Les deux autres se remplissent dans {mode === 'creation' ? "la fiche du donneur d'ordre et dans chaque marché" : 'chaque appel d\'offres et dans le dossier de chaque client'}. En cas de contradiction, la couche la plus précise l'emporte.
        </p>
      </div>

      <div className={`flex gap-6 border-b mb-6 ${isDark ? 'border-gray-700' : 'border-gray-200'}`}>
        {tabs.map(t => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`pb-3 -mb-px border-b-2 text-sm font-medium inline-flex items-center gap-2 ${tab === t.id ? copy.active : `border-transparent ${muted} hover:text-gray-900`}`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'bibliotheque' ? <LibraryPanel mode={mode} /> : <TeamPanel mode={mode} />}
    </div>
  );
};
