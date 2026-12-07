-- Tables utilisées par les migrations et par l'application mais qu'aucune migration
-- ne crée (elles ont été créées à la main sur la base de production).
--
-- Rejouable : uniquement des « if not exists » et des blocs gardés. À exécuter :
--   1. avant les migrations, sur la base vide ;
--   2. de nouveau juste après 20251125220253_remove_subscription_system.sql, qui
--      supprime les tables stripe_* (créées par white_peak) alors que les migrations
--      de 2026 et les fonctions stripe-* en ont encore besoin ;
--   3. une dernière fois après toutes les migrations (clé étrangère vers
--      search_alerts et trigger de synchronisation Stripe, posés seulement si leur
--      cible existe).
--
-- Volontairement absentes :
--   - market_search_alerts : jamais utilisée par l'application. La créer ferait
--     réussir 20251116040000, qui attacherait alors market_relevance_scores.alert_id
--     à cette table vide au lieu de search_alerts (corrigé par 20251116060000
--     seulement si la table n'existe pas encore).
--   - memory_credits, upsell_requests : créées par 20251116021933, supprimées par
--     20251125220253, plus utilisées ensuite.

-- ---------------------------------------------------------------------------
-- market_alert_detections
-- Colonnes déduites de check-market-alerts, send-test-digest, CreateAlertForm.tsx,
-- MarketAlertsDetections.tsx et MarketSentinel.tsx. market_id : vu seulement dans
-- CRON-MONITORING-QUERIES.sql. Policies : créées par les migrations de 2026.
-- ---------------------------------------------------------------------------
create table if not exists public.market_alert_detections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  alert_id uuid,                       -- search_alerts(id), clé étrangère posée en fin de fichier
  market_id uuid,
  market_reference text,
  market_title text,
  market_client text,
  market_description text,
  market_amount numeric,
  market_location text,
  market_deadline timestamptz,
  market_url text,
  market_service_type text,
  detected_at timestamptz not null default now(),
  is_read boolean not null default false,
  is_favorited boolean not null default false,
  created_at timestamptz default now()
);
alter table public.market_alert_detections enable row level security;

-- ---------------------------------------------------------------------------
-- user_notification_preferences
-- Colonnes déduites de NotificationSettings.tsx, send-market-digests et
-- send-test-digest. L'upsert du front ne précise pas onConflict et n'envoie pas
-- toujours id : la clé primaire est donc user_id. Policies et trigger updated_at :
-- créés par les migrations.
-- ---------------------------------------------------------------------------
create table if not exists public.user_notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  id uuid not null default gen_random_uuid() unique,
  email_notifications_enabled boolean not null default true,
  notification_email text,
  morning_digest_enabled boolean not null default true,
  evening_digest_enabled boolean not null default true,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.user_notification_preferences enable row level security;

-- ---------------------------------------------------------------------------
-- email_digest_queue
-- Colonnes déduites de check-market-alerts et send-market-digests (service_role).
-- Policies de lecture : créées par 20260127105411.
-- ---------------------------------------------------------------------------
create table if not exists public.email_digest_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  digest_type text,
  alert_results jsonb not null default '[]'::jsonb,
  total_markets_count integer not null default 0,
  status text not null default 'pending',
  scheduled_for timestamptz,
  sent_at timestamptz,
  error_message text,
  created_at timestamptz default now()
);
alter table public.email_digest_queue enable row level security;

-- ---------------------------------------------------------------------------
-- email_digest_history
-- Colonnes déduites de send-market-digests, send-test-digest et
-- EmailDigestHistory.tsx. Policies de lecture : créées par 20260127105411.
-- ---------------------------------------------------------------------------
create table if not exists public.email_digest_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now(),
  digest_type text,
  alerts_triggered integer not null default 0,
  markets_included integer not null default 0,
  recipient_email text,
  email_content text,
  created_at timestamptz default now()
);
alter table public.email_digest_history enable row level security;

-- ---------------------------------------------------------------------------
-- alert_execution_logs
-- Aucun code ne lit ni n'écrit cette table. Seule execution_date est attestée
-- (index idx_alert_execution_logs_execution_date) ; le reste est supposé.
-- Policy de lecture admin : créée par 20260127105411.
-- ---------------------------------------------------------------------------
create table if not exists public.alert_execution_logs (
  id uuid primary key default gen_random_uuid(),
  execution_date timestamptz not null default now(),
  status text,
  alerts_checked integer,
  detections_created integer,
  users_notified integer,
  error_message text,
  details jsonb,
  created_at timestamptz default now()
);
alter table public.alert_execution_logs enable row level security;

-- ---------------------------------------------------------------------------
-- prospects
-- Aucun code applicatif ne l'utilise. Colonnes déduites du trigger
-- sanitize_prospect_data (20260208212906) : created_at, updated_at, phone.
-- Sans policy : accessible au seul service_role.
-- ---------------------------------------------------------------------------
create table if not exists public.prospects (
  id uuid primary key default gen_random_uuid(),
  phone text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
alter table public.prospects enable row level security;

-- ---------------------------------------------------------------------------
-- stripe_customers, stripe_subscriptions, stripe_orders
-- Mêmes colonnes que white_peak (20250913210828), vérifiées avec stripe-checkout,
-- stripe-webhook et stripe-cancel. Deux écarts voulus :
--   - status en text et non en enum : check_user_access passe ss.status à
--     repair_user_subscription(p_status text), ce qui échoue avec un enum ;
--   - colonnes de stripe_orders non obligatoires (payment_intent peut être nul).
-- Périodes en bigint (secondes Unix) : les fonctions SQL font to_timestamp(bigint).
-- unique(customer_id) : upsert onConflict 'customer_id' du webhook.
-- ---------------------------------------------------------------------------
create table if not exists public.stripe_customers (
  id bigint primary key generated always as identity,
  user_id uuid not null unique references auth.users(id),
  customer_id text not null unique,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz default null
);
alter table public.stripe_customers enable row level security;

create table if not exists public.stripe_subscriptions (
  id bigint primary key generated always as identity,
  customer_id text not null unique,
  subscription_id text default null,
  price_id text default null,
  current_period_start bigint default null,
  current_period_end bigint default null,
  cancel_at_period_end boolean default false,
  payment_method_brand text default null,
  payment_method_last4 text default null,
  status text not null default 'not_started',
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz default null
);
alter table public.stripe_subscriptions enable row level security;

create table if not exists public.stripe_orders (
  id bigint primary key generated always as identity,
  checkout_session_id text,
  payment_intent_id text,
  customer_id text,
  amount_subtotal bigint,
  amount_total bigint,
  currency text,
  payment_status text,
  status text not null default 'pending',
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  deleted_at timestamptz default null
);
alter table public.stripe_orders enable row level security;

-- Lecture de ses propres lignes. Noms préfixés : les migrations créent leurs propres
-- policies sous d'autres noms (white_peak sans « drop policy if exists »).
drop policy if exists "projetmp_stripe_customers_select_own" on public.stripe_customers;
create policy "projetmp_stripe_customers_select_own"
  on public.stripe_customers for select to authenticated
  using (user_id = (select auth.uid()) and deleted_at is null);

drop policy if exists "projetmp_stripe_subscriptions_select_own" on public.stripe_subscriptions;
create policy "projetmp_stripe_subscriptions_select_own"
  on public.stripe_subscriptions for select to authenticated
  using (
    deleted_at is null
    and exists (
      select 1 from public.stripe_customers c
      where c.customer_id = stripe_subscriptions.customer_id
        and c.user_id = (select auth.uid())
        and c.deleted_at is null
    )
  );

drop policy if exists "projetmp_stripe_orders_select_own" on public.stripe_orders;
create policy "projetmp_stripe_orders_select_own"
  on public.stripe_orders for select to authenticated
  using (
    deleted_at is null
    and exists (
      select 1 from public.stripe_customers c
      where c.customer_id = stripe_orders.customer_id
        and c.user_id = (select auth.uid())
        and c.deleted_at is null
    )
  );

-- ---------------------------------------------------------------------------
-- Droits, comme pour toute table de public sur Supabase (la sécurité repose sur RLS).
-- ---------------------------------------------------------------------------
grant all on table
  public.market_alert_detections,
  public.user_notification_preferences,
  public.email_digest_queue,
  public.email_digest_history,
  public.alert_execution_logs,
  public.prospects,
  public.stripe_customers,
  public.stripe_subscriptions,
  public.stripe_orders
to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Compléments posés seulement quand leur cible existe (donc sans effet avant les
-- migrations, utiles lors des passages suivants).
-- ---------------------------------------------------------------------------

-- Clé étrangère alert_id -> search_alerts : nécessaire aux jointures PostgREST
-- « alert:search_alerts(name) » (MarketAlertsDetections.tsx) et
-- « search_alerts!inner(name) » (send-test-digest).
do $$
begin
  if to_regclass('public.search_alerts') is not null
     and not exists (
       select 1 from pg_constraint
       where conrelid = 'public.market_alert_detections'::regclass
         and conname = 'market_alert_detections_alert_id_fkey'
     ) then
    begin
      alter table public.market_alert_detections
        add constraint market_alert_detections_alert_id_fkey
        foreign key (alert_id) references public.search_alerts(id) on delete cascade;
    exception when others then
      raise notice 'market_alert_detections_alert_id_fkey non posée : %', sqlerrm;
    end;
  end if;
end $$;

-- Trigger de synchronisation stripe_subscriptions -> user_subscriptions, dans sa
-- dernière définition (20260208211821). Les migrations font « drop trigger if
-- exists » avant de le créer : pas de collision.
do $$
begin
  if to_regprocedure('public.sync_stripe_subscription_to_user()') is not null
     and not exists (
       select 1 from pg_trigger
       where tgrelid = 'public.stripe_subscriptions'::regclass
         and tgname = 'trigger_sync_stripe_to_user'
         and not tgisinternal
     ) then
    create trigger trigger_sync_stripe_to_user
      after insert or update on public.stripe_subscriptions
      for each row
      when (new.subscription_id is not null)
      execute function public.sync_stripe_subscription_to_user();
  end if;
end $$;
