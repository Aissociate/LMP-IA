-- À exécuter une fois, avant les migrations de supabase/migrations, sur la base
-- dédiée (projetmp-db). Reproduit ce que Supabase fournit d'office et que les
-- migrations supposent présent.

create extension if not exists pg_trgm with schema extensions;

-- Comme sur Supabase : tout objet créé dans public est accessible aux rôles de l'API,
-- la sécurité reposant sur les policies RLS.
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;

-- Fonctions utilitaires du stockage utilisées par les policies.
create or replace function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1 : greatest(array_length(string_to_array(name, '/'), 1) - 1, 0)]
$$;
create or replace function storage.filename(name text) returns text language sql immutable as $$
  select (string_to_array(name, '/'))[array_length(string_to_array(name, '/'), 1)]
$$;
create or replace function storage.extension(name text) returns text language sql immutable as $$
  select reverse(split_part(reverse(storage.filename(name)), '.', 1))
$$;
grant execute on all functions in schema storage to anon, authenticated, service_role;

-- Publication citée par certaines migrations (le temps réel passe par l'API).
do $$ begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
end $$;

-- Suivi des migrations appliquées.
create table if not exists public._migrations_appliquees (
  nom text primary key,
  appliquee_le timestamptz not null default now()
);
revoke all on public._migrations_appliquees from anon, authenticated;

-- vault.create_secret (signature Supabase : secret, nom, description).
create or replace function vault.create_secret(new_secret text, new_name text default null, new_description text default '')
returns uuid language plpgsql security definer set search_path = vault as $$
begin
  insert into vault.secrets (name, secret) values (new_name, new_secret)
  on conflict (name) do update set secret = excluded.secret, updated_at = now();
  return gen_random_uuid();
end $$;
