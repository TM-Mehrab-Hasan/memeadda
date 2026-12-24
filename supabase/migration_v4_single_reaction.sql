-- ============================================================
-- MemeAdda Migration v4: Single Reaction Per User Per Post
-- Run this in Supabase Dashboard -> SQL Editor -> New query -> Run
-- ============================================================

-- Remove any older duplicate reactions per (post_id, user_id), keeping the latest
delete from public.reactions a
using public.reactions b
where a.post_id = b.post_id
  and a.user_id = b.user_id
  and a.created_at < b.created_at;

-- Enforce at most ONE reaction per user per post
alter table public.reactions
  drop constraint if exists reactions_post_id_user_id_emoji_key;

create unique index if not exists reactions_one_per_user_per_post_idx
  on public.reactions (post_id, user_id);
