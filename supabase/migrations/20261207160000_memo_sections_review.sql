/*
  # Verdict du contrôleur sur chaque section du mémoire technique

  Comme pour les pièces d'un marché (market_pieces), chaque section conserve le verdict
  de l'agent de contrôle et la liste des documents fournis au rédacteur.
*/

ALTER TABLE memo_sections ADD COLUMN IF NOT EXISTS review jsonb;
ALTER TABLE memo_sections ADD COLUMN IF NOT EXISTS sources jsonb;

-- Recharge le cache de schéma de l'API pour que les nouvelles colonnes soient visibles tout de suite.
NOTIFY pgrst, 'reload schema';
