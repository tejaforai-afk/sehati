-- Sehati database. Paste all of this into Supabase › SQL Editor › New query › Run.
-- Safe to run again: it only creates what is missing.

create table if not exists profiles (
  id uuid primary key default auth.uid() references auth.users on delete cascade,
  name text not null default '',
  birthdate date,
  photo text,                         -- small selfie (data URL, ~20 KB)
  lang text not null default 'id',
  role text not null default 'me',    -- 'me' = takes medicine, 'fam' = family helper
  meals jsonb not null default '{"b":["06:30","07:30"],"l":["12:00","13:00"],"d":["18:00","19:00"]}',
  doctors jsonb not null default '[]',
  clinic jsonb not null default '{}',
  routine jsonb not null default '{"type":"life"}',
  relatives jsonb not null default '[]',   -- contacts typed in onboarding (name, phone, relation)
  notify_after int not null default 30,    -- minutes before family is alerted
  family_access text not null default 'week' check (family_access in ('alerts','week','full')),
  activities jsonb not null default '[]',
  checkups jsonb not null default '[]',
  tone text not null default 'chime',
  vibrate boolean not null default true,
  invite_code text unique,
  created_at timestamptz not null default now()
);

create table if not exists medicines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  name text not null,
  strength text not null default '',
  qty text not null default '1',
  days int[] not null,                -- 0 = Monday … 6 = Sunday
  meals text[] not null,              -- 'b','l','d'
  timing text not null check (timing in ('before','after')),
  start_date date not null default current_date,
  stopped_at date,
  stop_reason text,
  created_at timestamptz not null default now()
);

create table if not exists doses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references profiles on delete cascade,
  medicine_id uuid not null references medicines on delete cascade,
  day date not null,
  meal text not null,
  status text not null default 'taken' check (status in ('taken','skipped')),
  at timestamptz not null default now(),
  unique (medicine_id, day, meal)
);

create table if not exists family_links (
  patient_id uuid not null references profiles on delete cascade,
  relative_id uuid not null default auth.uid() references auth.users on delete cascade,
  relative_name text not null default '',
  created_at timestamptz not null default now(),
  primary key (patient_id, relative_id)
);

-- invite code like 7KX2-9Q (no 0/O/1/I to avoid mix-ups)
create or replace function new_invite_code() returns text language sql volatile as $$
  select (select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random()*32)::int, 1), '') from generate_series(1,4))
      || '-' || (select string_agg(substr('23456789ABCDEFGHJKLMNPQRSTUVWXYZ', 1 + floor(random()*32)::int, 1), '') from generate_series(1,2))
$$;
alter table profiles alter column invite_code set default new_invite_code();

-- is the signed-in user a linked family member of this patient?
create or replace function is_family(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from family_links where patient_id = p and relative_id = auth.uid())
$$;

-- how many days back family may see (alerts only = today)
create or replace function family_days(p uuid) returns int
language sql stable security definer set search_path = public as $$
  select case family_access when 'full' then 100000 when 'week' then 7 else 0 end from profiles where id = p
$$;

-- family helper joins with the code the patient shared
create or replace function join_family(code text, my_name text) returns text
language plpgsql security definer set search_path = public as $$
declare pid uuid; pname text;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select id, name into pid, pname from profiles
   where replace(upper(invite_code),'-','') = replace(upper(trim(code)),'-','');
  if pid is null then return null; end if;
  if pid = auth.uid() then return null; end if;
  insert into family_links(patient_id, relative_id, relative_name)
  values (pid, auth.uid(), left(coalesce(my_name,''),60))
  on conflict (patient_id, relative_id) do update set relative_name = excluded.relative_name;
  return pname;
end $$;

alter table profiles enable row level security;
alter table medicines enable row level security;
alter table doses enable row level security;
alter table family_links enable row level security;

drop policy if exists p_own on profiles;
create policy p_own on profiles for all using (id = auth.uid()) with check (id = auth.uid());
drop policy if exists p_fam on profiles;
create policy p_fam on profiles for select using (is_family(id));

drop policy if exists m_own on medicines;
create policy m_own on medicines for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists m_fam on medicines;
create policy m_fam on medicines for select using (is_family(user_id));

drop policy if exists d_own on doses;
create policy d_own on doses for all using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists d_fam on doses;
create policy d_fam on doses for select using (is_family(user_id) and day >= current_date - family_days(user_id));

drop policy if exists f_see on family_links;
create policy f_see on family_links for select using (patient_id = auth.uid() or relative_id = auth.uid());
drop policy if exists f_del on family_links;
create policy f_del on family_links for delete using (patient_id = auth.uid() or relative_id = auth.uid());

-- linked family can read the patient's profile row (they were invited); strangers see nothing
revoke select on profiles from anon;
grant execute on function join_family(text, text) to authenticated;

-- newer Supabase projects don't open tables to signed-in users by default; row-level security above still limits what each user sees
grant usage on schema public to authenticated;
grant select, insert, update, delete on profiles, medicines, doses to authenticated;
grant select, delete on family_links to authenticated;
grant execute on function join_family(text, text), is_family(uuid), family_days(uuid), new_invite_code() to authenticated;

-- live updates for family members (Realtime respects the policies above)
alter publication supabase_realtime add table doses;

-- pop-up reminders: see push.sql

-- medicine photo (small JPEG data URL)
alter table medicines add column if not exists photo text;
alter table medicines add column if not exists pill_photo text;
