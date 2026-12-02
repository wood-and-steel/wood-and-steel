-- Server-set timestamps for the games table (src/utils/storage/supabaseAdapter.ts).
-- Apply in the Supabase dashboard's SQL editor. Safe to re-run.
--
-- last_modified is the version of a game's state. Devices compare it to order realtime
-- updates and send it back when saving, so a save only lands if nobody else saved since.
-- That only works if Postgres sets it, not each device's clock, so this trigger:
--   - sets it to the server's clock on insert;
--   - moves it forward when the state changes, always by at least 1 ms, so every state
--     version has a distinct timestamp at the millisecond precision JavaScript dates keep;
--   - leaves it alone when only metadata (seats, names) changes, so joining a game or
--     renaming a seat doesn't make another device's next save look like a conflict.
-- Whatever last_modified a client sends is ignored.

create or replace function public.games_set_last_modified()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.last_modified := date_trunc('milliseconds', clock_timestamp());
  elsif new.state is distinct from old.state then
    new.last_modified := greatest(
      date_trunc('milliseconds', clock_timestamp()),
      old.last_modified + interval '1 millisecond'
    );
  else
    new.last_modified := old.last_modified;
  end if;
  return new;
end;
$$;

drop trigger if exists games_set_last_modified on public.games;
create trigger games_set_last_modified
  before insert or update on public.games
  for each row execute function public.games_set_last_modified();
