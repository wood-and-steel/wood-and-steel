-- Playtest turn log (docs/TURN_LOG.md): one row per player turn, a snapshot at the end of it.
-- Apply in the Supabase dashboard's SQL editor. Safe to re-run.
-- Like board_states and bot_states, access is anonymous (the app uses no auth); rows go away with their game.

create table if not exists public.turn_log (
  id bigint generated always as identity primary key,
  code text not null references public.games(code) on delete cascade,
  round integer not null,
  turn integer not null,
  player_id text not null,
  entry jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists turn_log_code_idx on public.turn_log (code, id);

alter table public.turn_log enable row level security;

drop policy if exists "turn_log anon select" on public.turn_log;
create policy "turn_log anon select" on public.turn_log for select to anon using (true);

drop policy if exists "turn_log anon insert" on public.turn_log;
create policy "turn_log anon insert" on public.turn_log for insert to anon with check (true);
