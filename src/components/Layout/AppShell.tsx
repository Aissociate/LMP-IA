import React, { useState } from 'react';
import {
  BarChart3,
  Search,
  Settings as SettingsIcon,
  Shield,
  Beaker,
  MessageSquare,
  Lock,
  GraduationCap,
  Building2,
  Landmark,
  FilePlus2,
  BookOpen,
  Layers,
} from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { AppMode } from '../../types';
import { Sidebar, SidebarItem } from './Sidebar';
import { ModeSelection } from '../Workspaces/ModeSelection';
import { WorkspaceManager } from '../Workspaces/WorkspaceManager';
import { Dashboard } from '../Dashboard/Dashboard';
import { MarketSearch } from '../MarketSearch/MarketSearch';
import { MarketSentinel } from '../MarketSearch/MarketSentinel';
import { Settings } from '../Settings/Settings';
import { KnowledgeBase } from '../Settings/KnowledgeBase';
import { Admin } from '../Admin/Admin';
import { Labo } from '../Labo/Labo';
import { Assistant } from '../Assistant/Assistant';
import { SecureVault } from '../SecureVault/SecureVault';
import { Formation } from '../Formation/Formation';
import { BugReportButton } from '../Common/BugReportButton';
import { CreationMarketList } from '../Creation/CreationMarketList';
import { ContextSettings } from '../ContextSettings/ContextSettings';
import { ClientsHome } from '../Clients/ClientsHome';
import { ClientFolder, ClientTab } from '../Clients/ClientFolder';

const WORKSPACE_TAB = 'espaces';
const CONTEXT_TAB = 'parametrage';

const RESPONSE_ITEMS: SidebarItem[] = [
  { id: 'clients', label: 'Mes clients', icon: Building2 },
  { id: 'dashboard', label: 'Tableau de bord', icon: BarChart3 },
  { id: 'recherche-marches', label: 'Recherche de marchés', icon: Search, section: 'Trouver des marchés' },
  { id: 'surveillance-marches', label: 'Market Sentinel™', icon: Shield },
  { id: 'assistant', label: 'Assistant IA', icon: MessageSquare, section: 'Outils' },
  { id: 'coffre-fort', label: 'Coffre-Fort', icon: Lock },
  { id: 'formation', label: 'Formation', icon: GraduationCap },
  { id: 'labo', label: 'Labo', icon: Beaker },
  { id: CONTEXT_TAB, label: 'Paramétrage', icon: Layers, section: 'Réglages' },
  { id: 'parametres', label: 'Mon compte', icon: SettingsIcon },
];

const CREATION_ITEMS: SidebarItem[] = [
  { id: 'marches-a-creer', label: 'Mes marchés', icon: FilePlus2 },
  { id: WORKSPACE_TAB, label: "Donneurs d'ordre", icon: Landmark, section: 'Contexte des acheteurs' },
  { id: 'base-documentaire', label: "Documents du donneur d'ordre", icon: BookOpen },
  { id: CONTEXT_TAB, label: 'Paramétrage', icon: Layers, section: 'Réglages' },
  { id: 'parametres', label: 'Mon compte', icon: SettingsIcon },
];

const ADMIN_ITEM: SidebarItem = { id: 'admin', label: 'Administration', icon: Shield };

const DEFAULT_TAB: Record<AppMode, string> = {
  creation: 'marches-a-creer',
  reponse: 'clients',
};

/** Onglets utilisables sans conteneur actif (ils ne lisent aucun contexte client). */
const TABS_WITHOUT_WORKSPACE = new Set([WORKSPACE_TAB, CONTEXT_TAB, 'clients', 'marches-a-creer', 'parametres', 'admin', 'formation', 'labo', 'coffre-fort']);

export const AppShell: React.FC = () => {
  const { isAdmin } = useAuth();
  const { isDark } = useTheme();
  const { mode, activeWorkspace, setActiveWorkspaceId, loading } = useWorkspace();
  const [tabs, setTabs] = useState<Record<AppMode, string>>(DEFAULT_TAB);
  /** Dossier client ouvert depuis « Mes clients », et son onglet d'arrivée. */
  const [clientFolder, setClientFolder] = useState<{ open: boolean; tab: ClientTab }>({ open: false, tab: 'marches' });

  if (!mode) return <ModeSelection />;

  const activeTab = tabs[mode];
  const setActiveTab = (tab: string) => {
    if (tab === 'clients') setClientFolder({ open: false, tab: 'marches' });
    setTabs(prev => ({ ...prev, [mode]: tab }));
  };
  const baseItems = mode === 'creation' ? CREATION_ITEMS : RESPONSE_ITEMS;
  const items = isAdmin ? [...baseItems, ADMIN_ITEM] : baseItems;

  const renderShared = () => {
    switch (activeTab) {
      case WORKSPACE_TAB:
        return <WorkspaceManager />;
      case CONTEXT_TAB:
        return <ContextSettings mode={mode} />;
      case 'parametres':
        return <Settings mode={mode} />;
      case 'admin':
        return <Admin />;
      default:
        return null;
    }
  };

  const renderResponse = () => {
    switch (activeTab) {
      case 'recherche-marches':
        return <MarketSearch />;
      case 'surveillance-marches':
        return <MarketSentinel />;
      case 'dashboard':
        return <Dashboard />;
      case 'coffre-fort':
        return <SecureVault />;
      case 'assistant':
        return <Assistant />;
      case 'formation':
        return <Formation />;
      case 'labo':
        return <Labo />;
      default:
        return clientFolder.open && activeWorkspace ? (
          <ClientFolder initialTab={clientFolder.tab} onBack={() => setClientFolder({ open: false, tab: 'marches' })} />
        ) : (
          <ClientsHome
            onOpen={(id, tab) => {
              setActiveWorkspaceId(id);
              setClientFolder({ open: true, tab: (tab as ClientTab) || 'marches' });
            }}
            onManage={() => setActiveTab(WORKSPACE_TAB)}
          />
        );
    }
  };

  const renderCreation = () => {
    switch (activeTab) {
      case 'base-documentaire':
        return (
          <div className={`p-8 min-h-screen ${isDark ? 'bg-gray-900' : 'bg-gray-50'}`}>
            <KnowledgeBase />
          </div>
        );
      default:
        return <CreationMarketList />;
    }
  };

  const renderContent = () => {
    if (loading) {
      return (
        <div className="p-8">
          <div className={`h-40 rounded-xl animate-pulse ${isDark ? 'bg-gray-800' : 'bg-gray-200'}`} />
        </div>
      );
    }
    // Sans conteneur actif, on ne montre aucun écran dépendant d'un contexte.
    if (!activeWorkspace && !TABS_WITHOUT_WORKSPACE.has(activeTab)) {
      return <WorkspaceManager />;
    }
    return renderShared() || (mode === 'creation' ? renderCreation() : renderResponse());
  };

  return (
    <div className={`min-h-screen ${isDark ? 'bg-gray-900' : 'bg-gray-50'} flex transition-colors duration-200`}>
      <Sidebar activeTab={activeTab} onTabChange={setActiveTab} items={items} workspaceTab={WORKSPACE_TAB} />
      <div className="flex-1 ml-64 flex flex-col">
        {/* La clé force le rechargement complet de l'écran quand on change de mode ou de conteneur. */}
        <main className="flex-1" key={`${mode}-${activeWorkspace?.id || 'aucun'}`}>
          {renderContent()}
        </main>
      </div>
      <BugReportButton />
    </div>
  );
};
