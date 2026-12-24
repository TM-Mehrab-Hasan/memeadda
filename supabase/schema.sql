-- ============================================================
-- MemeAdda — Complete Supabase Database Schema, RLS & Realtime
-- Paste this entire file into Supabase Dashboard -> SQL Editor -> Run
-- ============================================================

-- 1. Extensions
create extension if not exists "pgcrypto";

-- 2. Tables
create table if not exists public.profiles (
    id uuid primary key references auth.users (id) on delete cascade,
    username text unique not null,
    display_name text not null,
    avatar_url text,
    bio text default '',
    role text not null default 'member' check (role in ('admin', 'member')),
    is_member boolean not null default false,
    drive_folder_id text,
    created_at timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_idx on public.profiles (lower(username));

create table if not exists public.group_settings (
    key text primary key,
    value text not null,
    updated_at timestamptz not null default now()
);

create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references public.profiles(id) on delete cascade,
  type text not null check (type in ('image', 'video', 'link')),
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  caption text not null default '',
  drive_file_id text,
  mime_type text,
  external_url text,
  og_title text,
  og_description text,
  og_image text,
  og_site_name text,
  tags text[] not null default '{}',
  is_nsfw boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists posts_created_at_idx on public.posts (created_at desc);

create index if not exists posts_visibility_idx on public.posts (visibility);

create index if not exists posts_author_idx on public.posts (author_id);

create table if not exists public.reactions (
    id uuid primary key default gen_random_uuid (),
    post_id uuid not null references public.posts (id) on delete cascade,
    user_id uuid not null references public.profiles (id) on delete cascade,
    emoji text not null,
    created_at timestamptz not null default now(),
    unique (post_id, user_id, emoji)
);

create index if not exists reactions_post_idx on public.reactions (post_id);

create table if not exists public.comments (
    id uuid primary key default gen_random_uuid (),
    post_id uuid not null references public.posts (id) on delete cascade,
    user_id uuid not null references public.profiles (id) on delete cascade,
    body text not null,
    created_at timestamptz not null default now()
);

create index if not exists comments_post_idx on public.comments (post_id, created_at asc);

create table if not exists public.bookmarks (
    user_id uuid not null references public.profiles (id) on delete cascade,
    post_id uuid not null references public.posts (id) on delete cascade,
    created_at timestamptz not null default now(),
    primary key (user_id, post_id)
);

create table if not exists public.conversations (
    id uuid primary key default gen_random_uuid (),
    type text not null check (type in ('group', 'dm')),
    name text,
    created_at timestamptz not null default now()
);

create table if not exists public.conversation_participants (
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    user_id uuid not null references public.profiles (id) on delete cascade,
    last_read_at timestamptz not null default now(),
    joined_at timestamptz not null default now(),
    primary key (conversation_id, user_id)
);

create table if not exists public.messages (
    id uuid primary key default gen_random_uuid (),
    conversation_id uuid not null references public.conversations (id) on delete cascade,
    sender_id uuid not null references public.profiles (id) on delete cascade,
    body text not null default '',
    reply_to_id uuid references public.messages (id) on delete set null,
    shared_post_id uuid references public.posts (id) on delete set null,
    drive_file_id text,
    mime_type text,
    created_at timestamptz not null default now()
);

create index if not exists messages_conv_created_idx on public.messages (
    conversation_id,
    created_at asc
);

-- 3. Default Seed Data
insert into
    public.group_settings (key, value)
values ('invite_code', 'MEMEADDA2026') on conflict (key) do nothing;

-- Fixed UUID for the main MemeAdda Group Chat
insert into public.conversations (id, type, name)
values ('00000000-0000-0000-0000-000000000001', 'group', 'MemeAdda Lounge')
on conflict (id) do nothing;

-- 4. Security Helper Functions (SECURITY DEFINER avoids RLS recursion)
create or replace function public.is_group_member(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = uid and is_member = true
  );
$$;

create or replace function public.is_group_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = uid and is_member = true and role = 'admin'
  );
$$;

create or replace function public.is_conversation_participant(conv_id uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.conversation_participants
    where conversation_id = conv_id and user_id = uid
  );
$$;

-- 5. Auto-create Profile on Signup (honors unique requested username or auto-generates one)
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

drop trigger if exists on_auth_user_created on auth.users;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 6. Auto-enroll verified members into the main Group Chat
create or replace function public.handle_member_approved()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_member = true and (old.is_member is distinct from true) then
    insert into public.conversation_participants (conversation_id, user_id)
    values ('00000000-0000-0000-0000-000000000001', new.id)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_profile_member_approved on public.profiles;

create trigger on_profile_member_approved
  after insert or update of is_member on public.profiles
  for each row execute procedure public.handle_member_approved();

-- 7. RPC: Join MemeAdda with Invite Code (First member becomes Admin!)
create or replace function public.join_group_with_code(code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  expected_code text;
  uid uuid := auth.uid();
  has_admin boolean;
  assigned_role text := 'member';
begin
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'Not authenticated');
  end if;

  select value into expected_code from public.group_settings where key = 'invite_code';
  if expected_code is null or trim(upper(code)) <> trim(upper(expected_code)) then
    return jsonb_build_object('ok', false, 'error', 'Invalid invite code');
  end if;

  select exists (select 1 from public.profiles where role = 'admin' and is_member = true)
    into has_admin;

  if not has_admin then
    assigned_role := 'admin';
  end if;

  update public.profiles
  set is_member = true,
      role = case when assigned_role = 'admin' then 'admin' else role end
  where id = uid;

  insert into public.conversation_participants (conversation_id, user_id)
  values ('00000000-0000-0000-0000-000000000001', uid)
  on conflict do nothing;

  return jsonb_build_object('ok', true, 'role', assigned_role);
end;
$$;

-- 8. RPC: Get or Create 1-on-1 DM Conversation
create or replace function public.get_or_create_dm(other_user_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  existing_id uuid;
  new_id uuid;
begin
  if uid is null or uid = other_user_id then
    raise exception 'Invalid DM participants';
  end if;

  if not public.is_group_member(uid) or not public.is_group_member(other_user_id) then
    raise exception 'Both users must be verified group members';
  end if;

  select c.id into existing_id
  from public.conversations c
  join public.conversation_participants p1 on p1.conversation_id = c.id and p1.user_id = uid
  join public.conversation_participants p2 on p2.conversation_id = c.id and p2.user_id = other_user_id
  where c.type = 'dm'
  limit 1;

  if existing_id is not null then
    return existing_id;
  end if;

  insert into public.conversations (type) values ('dm') returning id into new_id;
  insert into public.conversation_participants (conversation_id, user_id)
  values (new_id, uid), (new_id, other_user_id);

  return new_id;
end;
$$;

-- 9. Enable Row Level Security (RLS)
alter table public.profiles enable row level security;

alter table public.group_settings enable row level security;

alter table public.posts enable row level security;

alter table public.reactions enable row level security;

alter table public.comments enable row level security;

alter table public.bookmarks enable row level security;

alter table public.conversations enable row level security;

alter table public.conversation_participants enable row level security;

alter table public.messages enable row level security;

-- Profiles policies
create policy "Profiles are readable by everyone" on public.profiles for
select using (true);

create policy "Users can update own profile" on public.profiles for
update using (auth.uid () = id)
with
    check (auth.uid () = id);

create policy "Admins can update any profile" on public.profiles for
update using (
    public.is_group_admin (auth.uid ())
);

-- Group settings policies (Admin only)
create policy "Admins can view group settings" on public.group_settings for
select using (
        public.is_group_admin (auth.uid ())
    );

create policy "Admins can update group settings" on public.group_settings for all using (
    public.is_group_admin (auth.uid ())
)
with
    check (
        public.is_group_admin (auth.uid ())
    );

-- Posts policies (Strict Public vs Private isolation!)
create policy "Public posts readable by anyone, private posts by members only" on public.posts for
select using (
        visibility = 'public'
        or public.is_group_member (auth.uid ())
    );

create policy "Group members can create posts" on public.posts for
insert
with
    check (
        auth.uid () = author_id
        and public.is_group_member (auth.uid ())
    );

create policy "Authors and admins can update posts" on public.posts for
update using (
    auth.uid () = author_id
    or public.is_group_admin (auth.uid ())
);

create policy "Authors and admins can delete posts" on public.posts for delete using (
    auth.uid () = author_id
    or public.is_group_admin (auth.uid ())
);

-- Reactions policies
create policy "Reactions readable if parent post is accessible" on public.reactions for
select using (
        exists (
            select 1
            from public.posts p
            where
                p.id = post_id
                and (
                    p.visibility = 'public'
                    or public.is_group_member (auth.uid ())
                )
        )
    );

create policy "Group members can add reactions" on public.reactions for
insert
with
    check (
        auth.uid () = user_id
        and public.is_group_member (auth.uid ())
    );

create policy "Users can remove own reactions" on public.reactions for delete using (auth.uid () = user_id);

-- Comments policies
create policy "Comments readable if parent post is accessible" on public.comments for
select using (
        exists (
            select 1
            from public.posts p
            where
                p.id = post_id
                and (
                    p.visibility = 'public'
                    or public.is_group_member (auth.uid ())
                )
        )
    );

create policy "Group members can comment" on public.comments for
insert
with
    check (
        auth.uid () = user_id
        and public.is_group_member (auth.uid ())
    );

create policy "Comment authors and admins can delete comments" on public.comments for delete using (
    auth.uid () = user_id
    or public.is_group_admin (auth.uid ())
);

-- Bookmarks policies
create policy "Users can manage own bookmarks" on public.bookmarks for all using (
    auth.uid () = user_id
    and public.is_group_member (auth.uid ())
)
with
    check (
        auth.uid () = user_id
        and public.is_group_member (auth.uid ())
    );

-- Conversations & Messages policies (Strictly Private to Participants!)
create policy "Participants can view their conversations" on public.conversations for
select using (
        public.is_group_member (auth.uid ())
        and public.is_conversation_participant (id, auth.uid ())
    );

create policy "Participants can view members of their conversations" on public.conversation_participants for
select using (
        public.is_group_member (auth.uid ())
        and public.is_conversation_participant (conversation_id, auth.uid ())
    );

create policy "Participants can update own read timestamp" on public.conversation_participants for
update using (auth.uid () = user_id)
with
    check (auth.uid () = user_id);

create policy "Participants can read messages in their conversations" on public.messages for
select using (
        public.is_group_member (auth.uid ())
        and public.is_conversation_participant (conversation_id, auth.uid ())
    );

create policy "Participants can send messages in their conversations" on public.messages for
insert
with
    check (
        auth.uid () = sender_id
        and public.is_group_member (auth.uid ())
        and public.is_conversation_participant (conversation_id, auth.uid ())
    );

create policy "Senders and admins can delete messages" on public.messages for delete using (
    auth.uid () = sender_id
    or public.is_group_admin (auth.uid ())
);

-- 10. Enable Realtime Publication
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;

end if;

if not exists (
    select 1
    from pg_publication_tables
    where
        pubname = 'supabase_realtime'
        and tablename = 'posts'
) then
alter publication supabase_realtime
add
table public.posts;

end if;

if not exists (
    select 1
    from pg_publication_tables
    where
        pubname = 'supabase_realtime'
        and tablename = 'reactions'
) then
alter publication supabase_realtime
add
table public.reactions;

end if;

if not exists (
    select 1
    from pg_publication_tables
    where
        pubname = 'supabase_realtime'
        and tablename = 'comments'
) then
alter publication supabase_realtime
add
table public.comments;

end if;

end $$;