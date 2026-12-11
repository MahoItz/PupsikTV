-- Shared admin collection. Custom admin sessions are verified by the server API.
-- Version matches the migration applied through the connected Supabase MCP.
create table public.player_holiday_movies (
  kp_id bigint primary key check (kp_id > 0 and kp_id <= 9007199254740991),
  title text not null check (length(btrim(title)) between 1 and 300),
  year integer check (year between 1888 and 2200),
  poster text check (length(poster) <= 2000 and poster like 'https://%'),
  created_at timestamptz not null default now()
);

alter table public.player_holiday_movies enable row level security;
revoke all on public.player_holiday_movies from public, anon, authenticated;
grant select, insert, delete on public.player_holiday_movies to service_role;
comment on table public.player_holiday_movies is
  'New Year movie collection; accessible only through the admin-verified API.';
