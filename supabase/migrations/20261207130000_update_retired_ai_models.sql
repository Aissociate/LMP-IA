/*
  # Modèles IA retirés d'OpenRouter

  Les modèles posés par défaut à l'origine (openai/gpt-4, aperçus Gemini 2.5 / 3 / 3.1)
  ne sont plus servis par OpenRouter : toute génération échouait en 404.
  On bascule le réglage global sur un modèle disponible lorsqu'il pointe encore
  sur l'un d'eux. Un modèle choisi par l'administrateur et toujours valide n'est pas touché.
*/

UPDATE admin_settings
SET setting_value = '"google/gemini-3.5-flash-lite"'::jsonb
WHERE setting_key = 'selected_ai_model'
  AND setting_value IN (
    '"openai/gpt-4"'::jsonb,
    '"openai/gpt-4-turbo"'::jsonb,
    '"openai/gpt-3.5-turbo"'::jsonb,
    '"google/gemini-2.5-flash-lite-preview-09-2025"'::jsonb,
    '"google/gemini-3-pro-preview"'::jsonb,
    '"google/gemini-3.1-flash-lite-preview"'::jsonb,
    '"google/gemini-2.0-flash-001"'::jsonb
  );
