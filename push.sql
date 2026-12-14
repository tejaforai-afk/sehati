-- Sehati: pop-up reminders (web push). Run once in Supabase › SQL Editor.

-- each person's time zone, so reminders fire at their local meal times
alter table profiles add column if not exists tz text not null default 'Asia/Jakarta';

-- where to send pop-ups: one row per phone
create table if not exists push_subs (
  endpoint text primary key,
  user_id uuid not null default auth.uid() references profiles(id) on delete cascade,
  sub jsonb not null,
  created_at timestamptz not null default now()
);
alter table push_subs enable row level security;
drop policy if exists "own push subs" on push_subs;
create policy "own push subs" on push_subs for all using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on push_subs to authenticated;

-- which pop-ups were already sent (only the server function reads it)
create table if not exists push_log (
  user_id uuid not null references profiles(id) on delete cascade,
  key text not null,
  at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table push_log enable row level security;

-- run the sender every minute
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('sehati-push') where exists (select 1 from cron.job where jobname = 'sehati-push');
select cron.schedule('sehati-push', '* * * * *', $$
  select net.http_post(
    url := 'https://gcotcwdiysnabxtvdsze.supabase.co/functions/v1/push',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb)
$$);

-- the sender runs as service_role; this project does not grant table access to it by default
grant usage on schema public to service_role;
grant select, insert, update, delete on profiles, medicines, doses, family_links, push_subs, push_log to service_role;
