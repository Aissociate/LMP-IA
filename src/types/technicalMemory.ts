import { PieceReview } from './index';

export interface Section {
  id: string;
  title: string;
  icon: React.ComponentType<any>;
  defaultPrompt: string;
  content: string;
  isEditing: boolean;
  isGenerating: boolean;
  /** Rédaction en chaîne : la section attend son tour. */
  isQueued?: boolean;
  isEnabled?: boolean;
  /** Verdict du contrôleur de conformité sur la dernière rédaction par l'équipe d'agents. */
  review?: PieceReview | null;
  /** Titres des documents fournis au rédacteur. */
  sources?: string[] | null;
}