-- Run once in EACH Supabase project (party and ORBIT-RACES): Dashboard → SQL Editor → New query → paste → Run.
-- A one-row table that anyone may read (nothing private in it). netlify/functions/supabase-keepalive.mjs reads it
-- once a day, which counts as database activity, so Supabase doesn't pause the free project for being idle.
create table if not exists public.keepalive (id int primary key, note text);
insert into public.keepalive (id, note) values (1, 'orbit keep-alive') on conflict (id) do nothing;
alter table public.keepalive enable row level security;
drop policy if exists "anyone can read keepalive" on public.keepalive;
create policy "anyone can read keepalive" on public.keepalive for select using (true);
grant select on public.keepalive to anon;
