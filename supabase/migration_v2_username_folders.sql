-- ============================================================
-- MemeAdda Migration v2: Per-User Drive Folder + Unique Username Check
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================

alter table public.profiles
  add column if not exists drive_folder_id text;

create unique index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));

create or replace function public.is_username_available(candidate text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles
    where lower(username) = lower(trim(candidate))
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_username text;
  base_username text;
  final_username text;
  display text;
begin
  display := coalesce(
    new.raw_user_meta_data->>'full_name',
    new.raw_user_meta_data->>'name',
    split_part(new.email, '@', 1),
    'Memer'
  );

  requested_username := lower(regexp_replace(coalesce(new.raw_user_meta_data->>'username', ''), '[^a-z0-9_]', '', 'g'));

  if length(requested_username) >= 3 and public.is_username_available(requested_username) then
    final_username := requested_username;
  else
    base_username := lower(regexp_replace(split_part(coalesce(new.email, 'memer'), '@', 1), '[^a-z0-9_]', '', 'g'));
    if length(base_username) < 2 then
      base_username := 'memer';
    end if;
    if public.is_username_available(base_username) then
      final_username := base_username;
    else
      final_username := base_username || '_' || substr(replace(new.id::text, '-', ''), 1, 4);
    end if;
  end if;

  insert into public.profiles (id, username, display_name, avatar_url)
  values (
    new.id,
    final_username,
    display,
    new.raw_user_meta_data->>'avatar_url'
  )
  on conflict (id) do nothing;

  return new;
end;
$$;
