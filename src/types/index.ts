export interface User {
  id: string;
  email: string;
  full_name?: string;
  company?: string;
  created_at: string;
}

export interface Market {
  id: string;
  title: string;
  reference: string;
  client: string;
  deadline: string;
  budget: number;
  status: 'en_cours' | 'soumis' | 'gagne' | 'perdu';
  description?: string;
  user_id: string;
  created_at: string;
  updated_at: string;
  global_memory_prompt?: string;
  market_url?: string;
  workspace_id?: string | null;
  mode?: AppMode;
  creation_details?: CreationDetails;
}

export interface BPU {
  id: string;
  name: string;
  file_path: string;
  file_size: number;
  user_id: string;
  created_at: string;
}

export interface KnowledgeFile {
  id: string;
  name: string;
  file_path: string;
  file_size: number;
  category?: string;
  user_id: string;
  created_at: string;
  extracted_content?: string;
  extraction_status?: 'pending' | 'processing' | 'completed' | 'error';
  extraction_error?: string;
  updated_at?: string;
  summary?: string;
  keywords?: string[];
  pinned?: boolean;
  char_count?: number;
}

export interface MarketStats {
  total: number;
  en_cours: number;
  soumis: number;
  gagne: number;
  perdu: number;
  budget_total: number;
}

export interface MarketDocument {
  id: string;
  market_id: string;
  name: string;
  file_path: string;
  file_size: number;
  file_type?: string;
  analysis_status: 'pending' | 'analyzing' | 'completed' | 'error';
  analysis_result?: string;
  user_id: string;
  created_at: string;
}

export interface AdminSetting {
  id: string;
  setting_key: string;
  setting_value: any;
  description?: string;
  created_at: string;
  updated_at: string;
}

export interface AdminPrompt {
  id: string;
  prompt_type: 'document_analysis';
  section_key?: string;
  prompt_content: string;
  description?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FeatureComment {
  id: string;
  feature_request_id: string;
  user_id: string;
  content: string;
  image_url?: string;
  created_at: string;
  updated_at: string;
  is_deleted: boolean;
  user_name: string;
}

export interface ReportAsset {
  id: string;
  user_id: string;
  name: string;
  file_path: string;
  file_url: string;
  file_size: number;
  file_type?: string;
  ai_description?: string;
  created_at: string;
}

export interface AIModel {
  id: string;
  name: string;
  display_name: string;
  description?: string;
  is_free: boolean;
  credit_cost: number;
  is_active: boolean;
  created_at: string;
}

export interface ModelCredit {
  id: string;
  user_id: string;
  credits_remaining: number;
  credits_used: number;
  package_type: string;
  purchased_at: string;
  expires_at?: string;
  created_at: string;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  features: string[];
  is_unlimited: boolean;
  is_active: boolean;
}
export type AppMode = 'creation' | 'reponse';
export type WorkspaceKind = 'acheteur' | 'candidat';

/** Informations collectées sur un donneur d'ordre (workspace de type "acheteur"). */
export interface BuyerDetails {
  entity_type?: string;
  siret?: string;
  address?: string;
  postal_code?: string;
  city?: string;
  representative_name?: string;
  representative_title?: string;
  purchasing_department?: string;
  contact_name?: string;
  contact_email?: string;
  contact_phone?: string;
  buyer_profile_url?: string;
  payment_terms?: string;
  competent_court?: string;
  usual_criteria?: string;
  purchasing_policy?: string;
  presentation?: string;
}

/**
 * Conteneur de contexte : un donneur d'ordre (mode création)
 * ou une entreprise cliente (mode réponse). Tout le contexte IA en dépend.
 */
export interface Workspace {
  id: string;
  user_id: string;
  kind: WorkspaceKind;
  name: string;
  sector?: string | null;
  details: BuyerDetails;
  created_at: string;
  updated_at: string;
}

/** Définition d'un marché en cours de création pour un donneur d'ordre. */
export interface CreationDetails {
  market_type?: string;
  procedure?: string;
  duration?: string;
  execution_place?: string;
  cpv?: string;
  lots?: string;
  award_criteria?: string;
  variants_allowed?: boolean;
  needs?: string;
  specific_clauses?: string;
  /** Demande initiale de l'utilisateur, telle que saisie dans l'assistant. */
  brief?: string;
  /** Note de cadrage arrêtée par le directeur de consultation : tous les agents la suivent. */
  framing?: string;
  /** Points que l'analyste n'a pas pu déduire et que l'utilisateur doit confirmer. */
  open_questions?: string[];
}

export type ContextScope = 'general' | AppMode;

/** Document d'une bibliothèque de contexte (paramétrage), avec sa fiche rédigée par l'IA. */
export interface ContextDocument {
  id: string;
  user_id: string;
  scope: ContextScope;
  category: string;
  folder: string;
  title: string;
  file_name?: string | null;
  file_size: number;
  content?: string;
  summary: string;
  keywords: string[];
  char_count: number;
  pinned: boolean;
  status: 'pret' | 'fiche_en_cours' | 'erreur';
  created_at: string;
  updated_at: string;
}

export interface ReviewIssue {
  gravite: 'bloquant' | 'important' | 'mineur';
  passage: string;
  probleme: string;
  correction: string;
}

/** Verdict de l'agent de contrôle sur un livrable. */
export interface PieceReview {
  verdict: 'conforme' | 'reserves';
  score: number;
  issues: ReviewIssue[];
  points_a_confirmer: string[];
  /** Nombre de passes de correction effectuées par le rédacteur. */
  corrections: number;
  checked_at: string;
}

export interface PieceSource {
  ref: string;
  title: string;
  origin: 'bibliotheque' | 'dossier' | 'marche';
}

export interface MarketPiece {
  id: string;
  market_id: string;
  workspace_id: string;
  user_id: string;
  piece_type: string;
  title: string;
  content: string;
  instructions: string;
  review?: PieceReview | null;
  sources?: PieceSource[] | null;
  created_at: string;
  updated_at: string;
}
