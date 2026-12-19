-- Reading board (Side Quest). One row = the book chosen to fill one prompt on
-- one year's board. The prompts themselves live in src/readingBoard.js.
--
-- NOT YET APPLIED LIVE as of 2026-12-19: written under /lithotripsy high, which
-- queues anything touching the production database for Taylor. When it is
-- applied through the Supabase MCP, rename this file to the version
-- list_migrations reports so file and live state cannot diverge.

create table public.horizon_reading (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  year smallint not null check (year between 2000 and 2100),
  prompt_id text not null check (char_length(trim(prompt_id)) between 1 and 60),
  title text not null check (char_length(trim(title)) between 1 and 300),
  author text check (author is null or char_length(trim(author)) between 1 and 200),
  status text not null default 'planned' check (status in ('planned', 'reading', 'read')),
  finished_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- A finish date only means something on a finished book.
  constraint horizon_reading_finished_only_when_read check (finished_on is null or status = 'read'),
  -- One book per prompt per year. Also the owner-scoped index.
  constraint horizon_reading_one_book_per_prompt unique (owner, year, prompt_id)
);

create trigger horizon_reading_set_updated_at before update on public.horizon_reading
for each row execute function public.set_horizon_updated_at();

alter table public.horizon_reading enable row level security;
grant select, insert, update, delete on table public.horizon_reading to authenticated;
revoke all on table public.horizon_reading from anon;

create policy "horizon owners select their reading" on public.horizon_reading for select to authenticated using ((select auth.uid()) = owner);
create policy "horizon owners insert their reading" on public.horizon_reading for insert to authenticated with check ((select auth.uid()) = owner);
create policy "horizon owners update their reading" on public.horizon_reading for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);
create policy "horizon owners delete their reading" on public.horizon_reading for delete to authenticated using ((select auth.uid()) = owner);
