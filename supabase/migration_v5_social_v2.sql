-- ============================================================
-- MemeAdda Migration v5:
--   1. Default Public posts + Strict Only-Me Private + Multi-Group posts
--   2. Real-time Notifications (reactions, comments, partner & message requests)
--   3. Multi-Groups (create & join multiple groups with dedicated feeds & chats)
--   4. Meme Partners (Add Friend) + Messenger-style Message Requests
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================

-- 1. Multi-Groups Tables
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text not null default '',
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- Link posts and conversations optionally to a group
alter table public.posts
  add column if not exists group_id uuid references public.groups(id) on delete cascade;

alter table public.posts
  alter column visibility set default 'public';

alter table public.posts
  drop constraint if exists posts_visibility_check;

alter table public.posts
  add constraint posts_visibility_check
  check (visibility in ('public', 'private', 'group'));

alter table public.conversations
  add column if not exists group_id uuid references public.groups(id) on delete cascade;

-- Helper: check if user is in a specific group
create or replace function public.is_in_group(gid uuid, uid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.group_members
    where group_id = gid and user_id = uid
  );
$$;

-- 2. Strict Post RLS:
--    - public: anyone can read
--    - private (Only Me): ONLY author_id can read!
--    - group: ONLY members of posts.group_id can read!
drop policy if exists "Public posts readable by anyone, private posts by members only" on public.posts;
drop policy if exists "Posts visibility policy" on public.posts;
create policy "Posts visibility policy"
  on public.posts for select
  using (
    visibility = 'public'
    or (visibility = 'private' and auth.uid() = author_id)
    or (visibility = 'group' and group_id is not null and public.is_in_group(group_id, auth.uid()))
  );

-- Update reactions & comments SELECT policies to respect Only-Me private & Group posts
drop policy if exists "Reactions readable if parent post is accessible" on public.reactions;
create policy "Reactions readable if parent post is accessible"
  on public.reactions for select
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id
        and (
          p.visibility = 'public'
          or (p.visibility = 'private' and auth.uid() = p.author_id)
          or (p.visibility = 'group' and p.group_id is not null and public.is_in_group(p.group_id, auth.uid()))
        )
    )
  );

drop policy if exists "Comments readable if parent post is accessible" on public.comments;
create policy "Comments readable if parent post is accessible"
  on public.comments for select
  using (
    exists (
      select 1 from public.posts p
      where p.id = post_id
        and (
          p.visibility = 'public'
          or (p.visibility = 'private' and auth.uid() = p.author_id)
          or (p.visibility = 'group' and p.group_id is not null and public.is_in_group(p.group_id, auth.uid()))
        )
    )
  );

-- Group RLS
alter table public.groups enable row level security;
alter table public.group_members enable row level security;

drop policy if exists "Users can view groups they belong to" on public.groups;
create policy "Users can view groups they belong to"
  on public.groups for select
  using (created_by = auth.uid() or public.is_in_group(id, auth.uid()));

drop policy if exists "Authenticated members can create groups" on public.groups;
create policy "Authenticated members can create groups"
  on public.groups for insert
  with check (auth.uid() = created_by);

drop policy if exists "Group owners can update or delete groups" on public.groups;
create policy "Group owners can update or delete groups"
  on public.groups for all
  using (auth.uid() = created_by);

drop policy if exists "Group members can view roster" on public.group_members;
create policy "Group members can view roster"
  on public.group_members for select
  using (public.is_in_group(group_id, auth.uid()));

drop policy if exists "Group owners can add or remove members" on public.group_members;
create policy "Group owners can add or remove members"
  on public.group_members for insert
  with check (
    exists (
      select 1 from public.groups g
      where g.id = group_id and g.created_by = auth.uid()
    )
    or user_id = auth.uid()
  );

drop policy if exists "Members can leave or owners can remove" on public.group_members;
create policy "Members can leave or owners can remove"
  on public.group_members for delete
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.groups g
      where g.id = group_id and g.created_by = auth.uid()
    )
  );

-- RPC: Create a Group + auto-enroll creator & initial members + create its Group Chat
create or replace function public.create_meme_group(
  group_name text,
  group_desc text default '',
  initial_member_ids uuid[] default '{}'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  new_gid uuid;
  new_conv_id uuid;
  mid uuid;
begin
  if uid is null then
    raise exception 'Not authenticated';
  end if;

  insert into public.groups (name, description, created_by)
  values (trim(group_name), coalesce(trim(group_desc), ''), uid)
  returning id into new_gid;

  insert into public.group_members (group_id, user_id, role)
  values (new_gid, uid, 'owner');

  insert into public.conversations (type, name, group_id)
  values ('group', trim(group_name), new_gid)
  returning id into new_conv_id;

  insert into public.conversation_participants (conversation_id, user_id)
  values (new_conv_id, uid)
  on conflict do nothing;

  foreach mid in array initial_member_ids loop
    if mid <> uid then
      insert into public.group_members (group_id, user_id, role)
      values (new_gid, mid, 'member')
      on conflict do nothing;

      insert into public.conversation_participants (conversation_id, user_id)
      values (new_conv_id, mid)
      on conflict do nothing;

      insert into public.notifications (user_id, actor_id, type, group_id, message)
      values (mid, uid, 'group_added', new_gid, 'added you to the group "' || trim(group_name) || '"');
    end if;
  end loop;

  return new_gid;
end;
$$;

-- RPC: Add a member to an existing group (syncs group chat + notifies them)
create or replace function public.add_member_to_group(gid uuid, target_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  gname text;
  conv_id uuid;
begin
  if uid is null or not public.is_in_group(gid, uid) then
    raise exception 'Not authorized';
  end if;

  select name into gname from public.groups where id = gid;
  select id into conv_id from public.conversations where group_id = gid limit 1;

  insert into public.group_members (group_id, user_id, role)
  values (gid, target_user_id, 'member')
  on conflict do nothing;

  if conv_id is not null then
    insert into public.conversation_participants (conversation_id, user_id)
    values (conv_id, target_user_id)
    on conflict do nothing;
  end if;

  insert into public.notifications (user_id, actor_id, type, group_id, message)
  values (target_user_id, uid, 'group_added', gid, 'added you to the group "' || coalesce(gname, 'Group') || '"');
end;
$$;

-- 3. Meme Partners (Add Friend) Table
create table if not exists public.meme_partners (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references public.profiles(id) on delete cascade,
  addressee_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id)
);

create unique index if not exists meme_partners_pair_idx
  on public.meme_partners (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

alter table public.meme_partners enable row level security;

drop policy if exists "Users can view own partner requests" on public.meme_partners;
create policy "Users can view own partner requests"
  on public.meme_partners for select
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "Users can send partner requests" on public.meme_partners;
create policy "Users can send partner requests"
  on public.meme_partners for insert
  with check (auth.uid() = requester_id);

drop policy if exists "Users can update own partner requests" on public.meme_partners;
create policy "Users can update own partner requests"
  on public.meme_partners for update
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

drop policy if exists "Users can remove partner relationships" on public.meme_partners;
create policy "Users can remove partner relationships"
  on public.meme_partners for delete
  using (auth.uid() = requester_id or auth.uid() = addressee_id);

-- Helper: check if two users are accepted meme partners
create or replace function public.are_meme_partners(u1 uuid, u2 uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.meme_partners
    where status = 'accepted'
      and ((requester_id = u1 and addressee_id = u2) or (requester_id = u2 and addressee_id = u1))
  );
$$;

-- 4. Messenger-style Message Requests Table
create table if not exists public.message_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  preview_text text not null default 'Wants to message you',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  unique (sender_id, recipient_id)
);

alter table public.message_requests enable row level security;

drop policy if exists "Users can view own message requests" on public.message_requests;
create policy "Users can view own message requests"
  on public.message_requests for select
  using (auth.uid() = sender_id or auth.uid() = recipient_id);

drop policy if exists "Users can send message requests" on public.message_requests;
create policy "Users can send message requests"
  on public.message_requests for insert
  with check (auth.uid() = sender_id);

drop policy if exists "Recipients can respond to message requests" on public.message_requests;
create policy "Recipients can respond to message requests"
  on public.message_requests for update
  using (auth.uid() = recipient_id or auth.uid() = sender_id);

drop policy if exists "Users can delete own message requests" on public.message_requests;
create policy "Users can delete own message requests"
  on public.message_requests for delete
  using (auth.uid() = recipient_id or auth.uid() = sender_id);

-- 5. Notifications Table
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete cascade,
  type text not null check (
    type in ('reaction', 'comment', 'partner_request', 'partner_accepted', 'message_request', 'group_added')
  ),
  post_id uuid references public.posts(id) on delete cascade,
  group_id uuid references public.groups(id) on delete cascade,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on public.notifications (user_id, created_at desc);

alter table public.notifications enable row level security;

drop policy if exists "Users can read own notifications" on public.notifications;
create policy "Users can read own notifications"
  on public.notifications for select
  using (auth.uid() = user_id);

drop policy if exists "Users can create notifications for others" on public.notifications;
create policy "Users can create notifications for others"
  on public.notifications for insert
  with check (auth.uid() = actor_id);

drop policy if exists "Users can mark own notifications read" on public.notifications;
create policy "Users can mark own notifications read"
  on public.notifications for update
  using (auth.uid() = user_id);

drop policy if exists "Users can delete own notifications" on public.notifications;
create policy "Users can delete own notifications"
  on public.notifications for delete
  using (auth.uid() = user_id);

-- 6. Automatic Notification Triggers (Reactions, Comments, Partner Requests, Message Requests)
create or replace function public.notify_on_reaction()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id uuid;
begin
  select author_id into owner_id from public.posts where id = new.post_id;
  if owner_id is not null and owner_id <> new.user_id then
    insert into public.notifications (user_id, actor_id, type, post_id, message)
    values (owner_id, new.user_id, 'reaction', new.post_id, 'reacted ' || new.emoji || ' to your meme');
  end if;
  return new;
end;
$$;

drop trigger if exists on_reaction_notify on public.reactions;
create trigger on_reaction_notify
  after insert on public.reactions
  for each row execute procedure public.notify_on_reaction();

create or replace function public.notify_on_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  owner_id uuid;
begin
  select author_id into owner_id from public.posts where id = new.post_id;
  if owner_id is not null and owner_id <> new.user_id then
    insert into public.notifications (user_id, actor_id, type, post_id, message)
    values (owner_id, new.user_id, 'comment', new.post_id, 'commented on your meme: "' || left(new.body, 50) || '"');
  end if;
  return new;
end;
$$;

drop trigger if exists on_comment_notify on public.comments;
create trigger on_comment_notify
  after insert on public.comments
  for each row execute procedure public.notify_on_comment();

create or replace function public.notify_on_partner_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' and new.status = 'pending' then
    insert into public.notifications (user_id, actor_id, type, message)
    values (new.addressee_id, new.requester_id, 'partner_request', 'sent you a Meme Partner request');
  elsif tg_op = 'UPDATE' and new.status = 'accepted' and old.status <> 'accepted' then
    insert into public.notifications (user_id, actor_id, type, message)
    values (new.requester_id, new.addressee_id, 'partner_accepted', 'accepted your Meme Partner request!');
  end if;
  return new;
end;
$$;

drop trigger if exists on_partner_notify on public.meme_partners;
create trigger on_partner_notify
  after insert or update on public.meme_partners
  for each row execute procedure public.notify_on_partner_change();

create or replace function public.notify_on_message_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pending' then
    insert into public.notifications (user_id, actor_id, type, message)
    values (new.recipient_id, new.sender_id, 'message_request', 'wants to message you: "' || left(new.preview_text, 60) || '"');
  end if;
  return new;
end;
$$;

drop trigger if exists on_message_request_notify on public.message_requests;
create trigger on_message_request_notify
  after insert on public.message_requests
  for each row execute procedure public.notify_on_message_request();

-- 7. Update get_or_create_dm to require accepted Meme Partner (or accepted message request)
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

  if not public.are_meme_partners(uid, other_user_id) then
    raise exception 'PARTNER_REQUIRED';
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

-- RPC: Accept a Messenger-style Message Request (makes them partners + opens DM + posts initial message!)
create or replace function public.accept_message_request(req_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  req record;
  conv_id uuid;
begin
  select * into req from public.message_requests
  where id = req_id and recipient_id = uid;

  if req is null then
    raise exception 'Message request not found';
  end if;

  update public.message_requests set status = 'accepted' where id = req_id;

  -- Upsert as accepted meme partners so they can freely message
  delete from public.meme_partners
  where (requester_id = req.sender_id and addressee_id = req.recipient_id)
     or (requester_id = req.recipient_id and addressee_id = req.sender_id);

  insert into public.meme_partners (requester_id, addressee_id, status)
  values (req.sender_id, req.recipient_id, 'accepted');

  conv_id := public.get_or_create_dm(req.sender_id);

  if length(trim(coalesce(req.preview_text, ''))) > 0 then
    insert into public.messages (conversation_id, sender_id, body)
    values (conv_id, req.sender_id, req.preview_text);
  end if;

  return conv_id;
end;
$$;

-- 8. Enable Realtime on new tables
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'meme_partners'
  ) then
    alter publication supabase_realtime add table public.meme_partners;
  end if;

  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and tablename = 'message_requests'
  ) then
    alter publication supabase_realtime add table public.message_requests;
  end if;
end $$;
