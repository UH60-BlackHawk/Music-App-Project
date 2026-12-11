-- Aux: notifications when someone sends you a song (Web Push; see supabase/functions/_shared/push.ts).
--
-- Students never read or write these tables directly: the `push` server function does, with server rights,
-- after checking who's signed in. Row level security is on with no policies, and students get no grants.

-- Devices that turned notifications on. The endpoint is the push service address for one browser/app install;
-- p256dh and auth are its encryption keys (public parts, made by the browser).
create table public.push_subscriptions (
  endpoint text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from public;

-- Server-only values, e.g. the VAPID key pair the server signs notifications with (made on first use).
create table public.server_keys (
  name text primary key,
  value jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.server_keys enable row level security;
revoke all on public.server_keys from public;

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.push_subscriptions, public.server_keys from anon, authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant all on public.push_subscriptions, public.server_keys to service_role;
  end if;
end $$;

-- When a message was notified, so each one is notified at most once. Students can't set it: their update
-- rights on songs_sent are limited to the columns granted in 0001.
alter table public.songs_sent add column notified_at timestamptz;
