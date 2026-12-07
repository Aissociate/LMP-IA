-- La fonction is_user_admin(uuid), créée au début de l'historique, a été supprimée
-- par une migration de sécurité alors que celle-ci s'en sert encore.
create or replace function public.is_user_admin(user_id_param uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
begin
  return coalesce((select is_admin from user_profiles where user_id = user_id_param), false);
end $$;
