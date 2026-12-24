-- ============================================================
-- MemeAdda Migration v3: Open Signup (No Invite Code Required!)
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================

-- 1. Make all new signups active members automatically
alter table public.profiles
  alter column is_member set default true;

-- 2. Activate any existing users who already signed up
update public.profiles
set is_member = true
where is_member = false;

-- 3. Ensure all existing members are enrolled in MemeAdda Lounge (Group Chat)
insert into public.conversation_participants (conversation_id, user_id)
select '00000000-0000-0000-0000-000000000001', id
from public.profiles
where is_member = true
on conflict do nothing;

-- 4. Update signup trigger: auto-unlock membership + auto-join Group Chat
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
  has_admin boolean;
  assigned_role text := 'member';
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

  select exists (select 1 from public.profiles where role = 'admin') into has_admin;
  if not has_admin then
    assigned_role := 'admin';
  end if;

  insert into public.profiles (id, username, display_name, avatar_url, role, is_member)
  values (
    new.id,
    final_username,
    display,
    new.raw_user_meta_data->>'avatar_url',
    assigned_role,
    true
  )
  on conflict (id) do nothing;

  insert into public.conversation_participants (conversation_id, user_id)
  values ('00000000-0000-0000-0000-000000000001', new.id)
  on conflict do nothing;

  return new;
end;
$$;
