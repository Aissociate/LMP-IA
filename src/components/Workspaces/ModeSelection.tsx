import React from 'react';
import { FilePlus2, Send, ArrowRight, LogOut } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { useTheme } from '../../hooks/useTheme';
import { useWorkspace } from '../../contexts/WorkspaceContext';
import { AppMode } from '../../types';

const choices: Array<{
  mode: AppMode;
  icon: React.ElementType;
  title: string;
  subtitle: string;
  points: string[];
  accent: string;
  button: string;
}> = [
  {
    mode: 'creation',
    icon: FilePlus2,
    title: 'Créer un marché',
    subtitle: "Pour le compte d'un donneur d'ordre",
    points: [
      'Collecter les informations de la collectivité ou de l\'acheteur',
      'Définir le besoin, la procédure et les critères',
      'Rédiger les pièces : RC, CCAP, CCTP, acte d\'engagement…',
    ],
    accent: 'from-emerald-500 to-teal-600',
    button: 'bg-emerald-600 hover:bg-emerald-700',
  },
  {
    mode: 'reponse',
    icon: Send,
    title: 'Répondre à un appel d\'offres',
    subtitle: "Pour le compte d'une entreprise cliente",
    points: [
      'Un espace cloisonné par client (BTP, services…)',
      'Recherche, veille et analyse des marchés',
      'Mémoire technique, DC1 et documents économiques',
    ],
    accent: 'from-blue-500 to-indigo-600',
    button: 'bg-blue-600 hover:bg-blue-700',
  },
];

export const ModeSelection: React.FC = () => {
  const { isDark } = useTheme();
  const { signOut } = useAuth();
  const { setMode } = useWorkspace();

  return (
    <div className={`min-h-screen flex flex-col items-center justify-center p-8 transition-colors duration-200 ${isDark ? 'bg-gray-900' : 'bg-gray-50'}`}>
      <img src={`${import.meta.env.BASE_URL}logo1.png`} alt="Le Marché Public.fr" className="h-20 w-auto mb-6" />
      <h1 className={`text-3xl font-bold mb-2 ${isDark ? 'text-white' : 'text-gray-900'}`}>
        Que souhaitez-vous faire ?
      </h1>
      <p className={`mb-10 ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
        Chaque espace a sa propre interface et ses propres contextes.
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 w-full max-w-4xl">
        {choices.map(choice => {
          const Icon = choice.icon;
          return (
            <button
              key={choice.mode}
              onClick={() => setMode(choice.mode)}
              className={`text-left rounded-2xl border p-8 transition-all duration-200 hover:shadow-xl hover:-translate-y-1 ${
                isDark ? 'bg-gray-800 border-gray-700' : 'bg-white border-gray-200'
              }`}
            >
              <div className={`inline-flex p-4 rounded-xl bg-gradient-to-br ${choice.accent} shadow-lg mb-5`}>
                <Icon className="w-8 h-8 text-white" />
              </div>
              <h2 className={`text-2xl font-bold ${isDark ? 'text-white' : 'text-gray-900'}`}>{choice.title}</h2>
              <p className={`mt-1 mb-5 text-sm font-medium ${isDark ? 'text-gray-400' : 'text-gray-500'}`}>
                {choice.subtitle}
              </p>
              <ul className={`space-y-2 text-sm mb-6 ${isDark ? 'text-gray-300' : 'text-gray-700'}`}>
                {choice.points.map(point => (
                  <li key={point} className="flex gap-2">
                    <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-current flex-shrink-0 opacity-60" />
                    {point}
                  </li>
                ))}
              </ul>
              <span className={`inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-white font-medium ${choice.button}`}>
                Entrer <ArrowRight className="w-4 h-4" />
              </span>
            </button>
          );
        })}
      </div>

      <button
        onClick={() => signOut()}
        className={`mt-10 inline-flex items-center gap-2 text-sm ${isDark ? 'text-gray-400 hover:text-red-400' : 'text-gray-500 hover:text-red-600'}`}
      >
        <LogOut className="w-4 h-4" /> Déconnexion
      </button>
    </div>
  );
};
