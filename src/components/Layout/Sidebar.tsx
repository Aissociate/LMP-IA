import React from 'react';
import { LogOut, ArrowLeftRight, Building2, Landmark } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../contexts/WorkspaceContext';

export interface SidebarItem {
  id: string;
  label: string;
  icon: React.ElementType;
  /** Titre de rubrique affiché au-dessus de cet élément. */
  section?: string;
}

interface SidebarProps {
  activeTab: string;
  onTabChange: (tab: string) => void;
  items: SidebarItem[];
  /** Onglet où l'on gère les conteneurs (clients ou donneurs d'ordre). */
  workspaceTab: string;
}

const MODE_UI = {
  creation: {
    label: 'Création de marché',
    workspaceLabel: "Donneur d'ordre",
    emptyLabel: "Aucun donneur d'ordre",
    icon: Landmark,
    active: 'bg-emerald-600 text-white shadow-sm',
    badge: 'bg-emerald-600',
    ring: 'focus:ring-emerald-500',
  },
  reponse: {
    label: "Réponse aux appels d'offres",
    workspaceLabel: 'Client en cours',
    emptyLabel: 'Aucune entreprise cliente',
    icon: Building2,
    active: 'bg-blue-600 text-white shadow-sm',
    badge: 'bg-blue-600',
    ring: 'focus:ring-blue-500',
  },
};

export const Sidebar: React.FC<SidebarProps> = ({ activeTab, onTabChange, items, workspaceTab }) => {
  const { signOut } = useAuth();
  const { isDark } = useTheme();
  const { mode, setMode, workspaces, activeWorkspace, setActiveWorkspaceId } = useWorkspace();

  if (!mode) return null;
  const ui = MODE_UI[mode];
  const ModeIcon = ui.icon;

  return (
    <div className={`${isDark ? 'bg-gray-900 border-gray-800' : 'bg-white border-gray-200'} h-screen w-64 fixed left-0 top-0 flex flex-col border-r transition-colors duration-200`}>
      <div className={`px-4 pt-4 pb-3 border-b ${isDark ? 'border-gray-800' : 'border-gray-200'}`}>
        <div className="flex items-center justify-center">
          <img src={`${import.meta.env.BASE_URL}logo1.png`} alt="Le Marché Public.fr" className="h-16 w-auto" />
        </div>

        <div className={`mt-3 flex items-center gap-2 px-3 py-2 rounded-lg text-white text-xs font-semibold uppercase tracking-wide ${ui.badge}`}>
          <ModeIcon className="w-4 h-4 flex-shrink-0" />
          <span className="flex-1">{ui.label}</span>
        </div>

        <label className={`block mt-3 mb-1 text-[11px] font-semibold uppercase tracking-wide ${isDark ? 'text-gray-500' : 'text-gray-500'}`}>
          {ui.workspaceLabel}
        </label>
        {workspaces.length > 0 ? (
          <select
            value={activeWorkspace?.id || ''}
            onChange={(e) => setActiveWorkspaceId(e.target.value)}
            className={`w-full px-3 py-2 rounded-lg border text-sm font-medium focus:outline-none focus:ring-2 ${ui.ring} ${
              isDark ? 'bg-gray-800 border-gray-700 text-white' : 'bg-white border-gray-300 text-gray-900'
            }`}
          >
            {workspaces.map(w => (
              <option key={w.id} value={w.id}>{w.name}</option>
            ))}
          </select>
        ) : (
          <button
            onClick={() => onTabChange(workspaceTab)}
            className={`w-full px-3 py-2 rounded-lg border border-dashed text-sm text-left ${
              isDark ? 'border-gray-600 text-gray-400 hover:text-white' : 'border-gray-300 text-gray-500 hover:text-gray-900'
            }`}
          >
            {ui.emptyLabel} — en créer un
          </button>
        )}
      </div>

      <nav className="flex-1 px-4 py-4 overflow-y-auto">
        <ul className="space-y-1.5">
          {items.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <li key={item.id}>
                {item.section && (
                  <p className={`px-3 pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wide ${isDark ? 'text-gray-500' : 'text-gray-400'}`}>{item.section}</p>
                )}
                <button
                  onClick={() => onTabChange(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-all duration-200 focus-visible-ring ${
                    isActive
                      ? ui.active
                      : isDark
                        ? 'text-gray-300 hover:bg-gray-800 hover:text-white'
                        : 'text-gray-700 hover:bg-gray-100 hover:text-gray-900'
                  }`}
                >
                  <Icon className="w-5 h-5 flex-shrink-0" />
                  <span className="text-sm font-medium">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={`p-4 border-t space-y-1 ${isDark ? 'border-gray-700' : 'border-gray-200'}`}>
        <button
          onClick={() => setMode(null)}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
            isDark ? 'text-gray-300 hover:bg-gray-800' : 'text-gray-700 hover:bg-gray-100'
          }`}
        >
          <ArrowLeftRight className="w-4 h-4" />
          Créer / répondre : changer
        </button>
        <button
          onClick={() => signOut()}
          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
            isDark ? 'text-gray-300 hover:bg-red-900/20 hover:text-red-400' : 'text-gray-700 hover:bg-red-50 hover:text-red-600'
          }`}
        >
          <LogOut className="w-4 h-4" />
          Déconnexion
        </button>
      </div>
    </div>
  );
};
