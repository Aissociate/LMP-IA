/*
  # Bibliothèques de contexte et équipes d'agents

  1. context_documents
     Documents de référence que l'utilisateur ajoute dans le paramétrage, par niveau :
       - scope 'general'  : valables partout
       - scope 'creation' : exemples de marchés, modèles de pièces, clausiers
       - scope 'reponse'  : bonnes pratiques et mémoires techniques gagnants
     Chaque document garde son texte intégral et une fiche (résumé + mots-clés) rédigée
     par l'IA : l'agent documentaliste choisit sur les fiches, puis le texte intégral des
     documents retenus est injecté. Le contexte d'un client ou d'un donneur d'ordre reste
     dans knowledge_files, celui d'un marché dans market_documents.

  2. knowledge_files : ajout de la fiche (summary, keywords) pour la même sélection.

  3. agent_settings
     Réglages de l'utilisateur pour chaque agent (activation, consignes, modèle) et pour
     les consignes générales (agent_key = 'harness') de chaque équipe.

  4. agent_runs
     Journal des exécutions : étapes, verdicts de contrôle, documents utilisés.

  5. market_pieces : verdict du contrôleur et sources utilisées pour chaque pièce.
*/

CREATE TABLE IF NOT EXISTS context_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  scope text NOT NULL CHECK (scope IN ('general', 'creation', 'reponse')),
  category text NOT NULL DEFAULT 'autre',
  folder text NOT NULL DEFAULT '',
  title text NOT NULL,
  file_name text,
  file_size bigint DEFAULT 0,
  content text NOT NULL DEFAULT '',
  summary text NOT NULL DEFAULT '',
  keywords text[] NOT NULL DEFAULT '{}',
  char_count integer NOT NULL DEFAULT 0,
  pinned boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pret' CHECK (status IN ('pret', 'fiche_en_cours', 'erreur')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_context_documents_user_scope ON context_documents(user_id, scope);

ALTER TABLE context_documents ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own context documents" ON context_documents;
CREATE POLICY "Users manage own context documents"
  ON context_documents FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER TABLE knowledge_files ADD COLUMN IF NOT EXISTS summary text NOT NULL DEFAULT '';
ALTER TABLE knowledge_files ADD COLUMN IF NOT EXISTS keywords text[] NOT NULL DEFAULT '{}';
ALTER TABLE knowledge_files ADD COLUMN IF NOT EXISTS pinned boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS agent_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  team text NOT NULL CHECK (team IN ('general', 'creation', 'reponse')),
  agent_key text NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  instructions text NOT NULL DEFAULT '',
  model text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT agent_settings_unique UNIQUE (user_id, team, agent_key)
);

ALTER TABLE agent_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own agent settings" ON agent_settings;
CREATE POLICY "Users manage own agent settings"
  ON agent_settings FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

CREATE TABLE IF NOT EXISTS agent_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  market_id uuid REFERENCES markets(id) ON DELETE CASCADE,
  team text NOT NULL,
  label text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'en_cours' CHECK (status IN ('en_cours', 'termine', 'erreur')),
  steps jsonb NOT NULL DEFAULT '[]'::jsonb,
  report text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_market ON agent_runs(market_id, created_at DESC);

ALTER TABLE agent_runs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage own agent runs" ON agent_runs;
CREATE POLICY "Users manage own agent runs"
  ON agent_runs FOR ALL TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

ALTER TABLE market_pieces ADD COLUMN IF NOT EXISTS review jsonb;
ALTER TABLE market_pieces ADD COLUMN IF NOT EXISTS sources jsonb;
