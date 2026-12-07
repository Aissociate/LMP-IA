/*
  # Taille des documents du dossier client / donneur d'ordre

  Le documentaliste choisit les documents sur leur fiche, sans charger leur texte.
  Il a besoin de connaître la taille de chaque document pour tenir le budget de
  contexte : char_count est tenu à jour par un déclencheur.
*/

ALTER TABLE knowledge_files ADD COLUMN IF NOT EXISTS char_count integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION set_knowledge_char_count()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.char_count := length(coalesce(NEW.extracted_content, ''));
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_knowledge_char_count ON knowledge_files;
CREATE TRIGGER trg_knowledge_char_count
  BEFORE INSERT OR UPDATE OF extracted_content ON knowledge_files
  FOR EACH ROW EXECUTE FUNCTION set_knowledge_char_count();

UPDATE knowledge_files SET char_count = length(coalesce(extracted_content, ''));
