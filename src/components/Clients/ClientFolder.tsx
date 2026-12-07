import React, { useState } from 'react';
import { ArrowLeft, FileText, Building2, BookOpen, Image as ImageIcon } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { MarketList } from '../Markets/MarketList';
import { CompanyProfile } from '../Settings/CompanyProfile';
import { KnowledgeBase } from '../Settings/KnowledgeBase';
import { ReportAssetManager } from '../Settings/ReportAssetManager';

export type ClientTab = 'marches' | 'profil' | 'documents' | 'images';

const TABS: Array<{ id: ClientTab; label: string; icon: React.ElementType; hint: string }> = [
  { id: 'marches', label: "Appels d'offres", icon: FileText, hint: '' },
  { id: 'profil', label: 'Profil du client', icon: Building2, hint: "L'identité, les moyens, les certifications et les références de l'entreprise. Les agents n'affirment rien sur le client qui ne figure pas ici ou dans ses documents." },
  { id: 'documents', label: 'Documents du client', icon: BookOpen, hint: "Plaquettes, anciens mémoires, CV, fiches matériel, attestations, procédures qualité… Pour chaque section, le documentaliste choisit ceux qui sont utiles. Les mémoires gagnants à réutiliser pour tous vos clients se rangent dans « Paramétrage »." },
  { id: 'images', label: 'Images', icon: ImageIcon, hint: 'Photos de chantiers, organigrammes, logos : ils peuvent être insérés dans les mémoires de ce client.' },
];

interface ClientFolderProps {
  initialTab?: ClientTab;
  onBack: () => void;
}

/** Dossier d'une entreprise cliente : ses appels d'offres et tout son contexte. */
export const ClientFolder: React.FC<ClientFolderProps> = ({ initialTab = 'marches', onBack }) => {
  const { isDark } = useTheme();
  const { activeWorkspace } = useWorkspace();
  const [tab, setTab] = useState<ClientTab>(initialTab);
  if (!activeWorkspace) return null;

  const muted = isDark ? 'text-gray-400' : 'text-gray-600';
  const strong = isDark ? 'text-white' : 'text-gray-900';
  const current = TABS.find(t => t.id === tab)!;

  return (
    <div className={`min-h-screen ${isDark ? 'bg-gray-900' : 'bg-gray-50'}`}>
      <div className={`px-8 pt-6 border-b ${isDark ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-200'}`}>
        <button onClick={onBack} className={`text-sm inline-flex items-center gap-1.5 mb-4 ${muted} hover:text-blue-600`}>
          <ArrowLeft className="w-4 h-4" /> Mes clients
        </button>
        <div className="flex items-center gap-4 mb-5">
          <div className="w-14 h-14 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white font-bold text-2xl flex items-center justify-center">
            {activeWorkspace.name.trim().charAt(0).toUpperCase()}
          </div>
          <div>
            <h1 className={`text-2xl font-bold ${strong}`}>{activeWorkspace.name}</h1>
            <p className={muted}>{activeWorkspace.sector || 'Dossier client'}</p>
          </div>
        </div>
        <div className="flex gap-6">
          {TABS.map(t => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className={`pb-3 -mb-px border-b-2 text-sm font-medium inline-flex items-center gap-2 ${tab === t.id ? 'border-blue-600 text-blue-600' : `border-transparent ${muted} hover:text-blue-600`}`}
              >
                <Icon className="w-4 h-4" /> {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {tab === 'marches' ? (
        <MarketList />
      ) : (
        <div className="p-8">
          {current.hint && (
            <p className={`mb-6 rounded-xl border px-4 py-3 text-sm ${isDark ? 'bg-blue-900/20 border-blue-800 text-blue-200' : 'bg-blue-50 border-blue-200 text-blue-900'}`}>{current.hint}</p>
          )}
          {tab === 'profil' && <CompanyProfile />}
          {tab === 'documents' && <KnowledgeBase />}
          {tab === 'images' && <ReportAssetManager />}
        </div>
      )}
    </div>
  );
};
