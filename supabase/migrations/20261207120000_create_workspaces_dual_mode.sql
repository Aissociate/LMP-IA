/*
  # Espaces de travail conteneurisés + double mode (création / réponse)

  Un utilisateur unique travaille pour plusieurs tiers :
    - des donneurs d'ordre (kind = 'acheteur') pour lesquels il CRÉE des marchés et leurs pièces ;
    - des entreprises clientes (kind = 'candidat') pour lesquelles il RÉPOND à des appels d'offres.

  Chaque tiers est un "workspace" : un conteneur qui porte son propre contexte
  (fiche, base de connaissance, images, marchés). Toutes les données de contexte
  sont rattachées à un workspace pour ne jamais se mélanger.

  1. Nouvelles tables
    - `workspaces` : conteneur de contexte (donneur d'ordre ou entreprise cliente)
    - `market_pieces` : pièces de marché rédigées en mode création (RC, CCAP, CCTP, ...)

  2. Colonnes ajoutées
    - `markets.workspace_id`, `markets.mode` ('creation' | 'reponse'), `markets.creation_details`
    - `company_profiles.workspace_id` (un profil par entreprise cliente, plus un par utilisateur)
    - `knowledge_files.workspace_id`
    - `report_assets.workspace_id`

  3. Reprise de l'existant
    - Chaque utilisateur ayant déjà des données reçoit une entreprise cliente par défaut,
      à laquelle ses marchés, son profil, sa base de connaissance et ses images sont rattachés.

  4. Sécurité
    - RLS activé sur les nouvelles tables, accès limité au propriétaire.
*/

-- 1. Workspaces --------------------------------------------------------------

CREATE TABLE IF NOT EXISTS workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  kind text NOT NULL CHECK (kind IN ('acheteur', 'candidat')),
  name text NOT NULL,
  sector text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspaces_user_kind ON workspaces(user_id, kind);

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own workspaces" ON workspaces;
CREATE POLICY "Users can view own workspaces" ON workspaces
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own workspaces" ON workspaces;
CREATE POLICY "Users can insert own workspaces" ON workspaces
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own workspaces" ON workspaces;
CREATE POLICY "Users can update own workspaces" ON workspaces
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own workspaces" ON workspaces;
CREATE POLICY "Users can delete own workspaces" ON workspaces
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);

-- 2. Rattachement des tables existantes --------------------------------------

ALTER TABLE markets
  ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS mode text NOT NULL DEFAULT 'reponse',
  ADD COLUMN IF NOT EXISTS creation_details jsonb NOT NULL DEFAULT '{}'::jsonb;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'markets_mode_check') THEN
    ALTER TABLE markets ADD CONSTRAINT markets_mode_check CHECK (mode IN ('creation', 'reponse'));
  END IF;
END $$;

ALTER TABLE company_profiles
  ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;

ALTER TABLE knowledge_files
  ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;

ALTER TABLE report_assets
  ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;

-- L'historique de l'assistant est lui aussi propre à chaque entreprise cliente
ALTER TABLE assistant_conversations
  ADD COLUMN IF NOT EXISTS workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_assistant_conversations_workspace ON assistant_conversations(workspace_id);
CREATE INDEX IF NOT EXISTS idx_markets_workspace ON markets(workspace_id, mode);
CREATE INDEX IF NOT EXISTS idx_knowledge_files_workspace ON knowledge_files(workspace_id);
CREATE INDEX IF NOT EXISTS idx_report_assets_workspace ON report_assets(workspace_id);

-- 3. Reprise de l'existant : une entreprise cliente par défaut par utilisateur --

INSERT INTO workspaces (user_id, kind, name)
SELECT u.user_id, 'candidat', COALESCE(NULLIF(trim(cp.company_name), ''), 'Mon entreprise')
FROM (
  SELECT user_id FROM markets
  UNION SELECT user_id FROM company_profiles
  UNION SELECT user_id FROM knowledge_files
  UNION SELECT user_id FROM report_assets
  UNION SELECT user_id FROM assistant_conversations
) u
LEFT JOIN company_profiles cp ON cp.user_id = u.user_id
WHERE NOT EXISTS (
  SELECT 1 FROM workspaces w WHERE w.user_id = u.user_id AND w.kind = 'candidat'
);

UPDATE markets m SET workspace_id = (
  SELECT w.id FROM workspaces w
  WHERE w.user_id = m.user_id AND w.kind = 'candidat' ORDER BY w.created_at LIMIT 1
) WHERE m.workspace_id IS NULL;

UPDATE company_profiles c SET workspace_id = (
  SELECT w.id FROM workspaces w
  WHERE w.user_id = c.user_id AND w.kind = 'candidat' ORDER BY w.created_at LIMIT 1
) WHERE c.workspace_id IS NULL;

UPDATE knowledge_files k SET workspace_id = (
  SELECT w.id FROM workspaces w
  WHERE w.user_id = k.user_id AND w.kind = 'candidat' ORDER BY w.created_at LIMIT 1
) WHERE k.workspace_id IS NULL;

UPDATE report_assets r SET workspace_id = (
  SELECT w.id FROM workspaces w
  WHERE w.user_id = r.user_id AND w.kind = 'candidat' ORDER BY w.created_at LIMIT 1
) WHERE r.workspace_id IS NULL;

UPDATE assistant_conversations a SET workspace_id = (
  SELECT w.id FROM workspaces w
  WHERE w.user_id = a.user_id AND w.kind = 'candidat' ORDER BY w.created_at LIMIT 1
) WHERE a.workspace_id IS NULL;

-- Un profil entreprise par entreprise cliente (et non plus un par utilisateur)
ALTER TABLE company_profiles DROP CONSTRAINT IF EXISTS unique_user_company_profile;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'unique_workspace_company_profile') THEN
    ALTER TABLE company_profiles
      ADD CONSTRAINT unique_workspace_company_profile UNIQUE (workspace_id);
  END IF;
END $$;

-- 4. Pièces de marché (mode création) ----------------------------------------

CREATE TABLE IF NOT EXISTS market_pieces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id uuid REFERENCES markets(id) ON DELETE CASCADE NOT NULL,
  workspace_id uuid REFERENCES workspaces(id) ON DELETE CASCADE NOT NULL,
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
  piece_type text NOT NULL,
  title text NOT NULL,
  content text NOT NULL DEFAULT '',
  instructions text NOT NULL DEFAULT '',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now(),
  CONSTRAINT unique_market_piece UNIQUE (market_id, piece_type)
);

CREATE INDEX IF NOT EXISTS idx_market_pieces_market ON market_pieces(market_id);
CREATE INDEX IF NOT EXISTS idx_market_pieces_user ON market_pieces(user_id);
CREATE INDEX IF NOT EXISTS idx_market_pieces_workspace ON market_pieces(workspace_id);

ALTER TABLE market_pieces ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own market pieces" ON market_pieces;
CREATE POLICY "Users can view own market pieces" ON market_pieces
  FOR SELECT TO authenticated USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can insert own market pieces" ON market_pieces;
CREATE POLICY "Users can insert own market pieces" ON market_pieces
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can update own market pieces" ON market_pieces;
CREATE POLICY "Users can update own market pieces" ON market_pieces
  FOR UPDATE TO authenticated
  USING ((select auth.uid()) = user_id) WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Users can delete own market pieces" ON market_pieces;
CREATE POLICY "Users can delete own market pieces" ON market_pieces
  FOR DELETE TO authenticated USING ((select auth.uid()) = user_id);
