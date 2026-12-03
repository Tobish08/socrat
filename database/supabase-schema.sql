create table if not exists public.socrates_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nick text not null,
  language_code text not null,
  language_name text not null,
  language_ru text not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.socrates_conversations (
  id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.socrates_profiles enable row level security;
alter table public.socrates_conversations enable row level security;

drop policy if exists "Users can read their own profile" on public.socrates_profiles;
create policy "Users can read their own profile"
  on public.socrates_profiles for select to authenticated
  using (auth.uid() = id);

drop policy if exists "Users can create their own profile" on public.socrates_profiles;
create policy "Users can create their own profile"
  on public.socrates_profiles for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "Users can update their own profile" on public.socrates_profiles;
create policy "Users can update their own profile"
  on public.socrates_profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "Users can read their own conversations" on public.socrates_conversations;
create policy "Users can read their own conversations"
  on public.socrates_conversations for select to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Users can create their own conversations" on public.socrates_conversations;
create policy "Users can create their own conversations"
  on public.socrates_conversations for insert to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own conversations" on public.socrates_conversations;
create policy "Users can update their own conversations"
  on public.socrates_conversations for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own conversations" on public.socrates_conversations;
create policy "Users can delete their own conversations"
  on public.socrates_conversations for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update on public.socrates_profiles to authenticated;
grant select, insert, update, delete on public.socrates_conversations to authenticated;
