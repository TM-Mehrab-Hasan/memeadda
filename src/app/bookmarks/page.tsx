"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bookmark, Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MemeCard } from "@/components/MemeCard";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import type { PostWithDetails } from "@/types/database";

export default function BookmarksPage() {
  const { user, profile, configured } = useAuth();
  const [posts, setPosts] = useState<PostWithDetails[]>([]);
  const [loading, setLoading] = useState(true);

  const loadBookmarks = useCallback(async () => {
    if (!configured || !user || !profile?.is_member) {
      setLoading(false);
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const { data: bms } = await supabase
      .from("bookmarks")
      .select("post_id")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    const ids = (bms || []).map((b: { post_id: string }) => b.post_id);
    if (ids.length === 0) {
      setPosts([]);
      setLoading(false);
      return;
    }

    const { data } = await supabase
      .from("posts")
      .select(
        `*,
         author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, role),
         reactions(*),
         comments(count)`
      )
      .in("id", ids)
      .order("created_at", { ascending: false });

    const mapped: PostWithDetails[] = (
      (data as unknown as Array<Record<string, unknown>>) || []
    ).map((row) => {
      const commentsRel = row.comments as Array<{ count: number }> | undefined;
      return {
        ...(row as unknown as PostWithDetails),
        reactions: (row.reactions as PostWithDetails["reactions"]) || [],
        comments_count: commentsRel?.[0]?.count ?? 0,
        is_bookmarked: true,
      };
    });

    setPosts(mapped);
    setLoading(false);
  }, [configured, user, profile?.is_member]);

  useEffect(() => {
    loadBookmarks();
  }, [loadBookmarks]);

  return (
    <AppShell>
      <div className="mb-4 flex items-center gap-2">
        <Bookmark className="h-5 w-5 text-amber-500 dark:text-amber-400" />
        <h1 className="text-lg font-bold text-slate-900 dark:text-white">Saved Memes</h1>
      </div>

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-400" />
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-10 text-center text-xs text-slate-500 shadow-sm dark:shadow-none">
          No saved memes yet. Click the bookmark icon on any meme to save it here.
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <MemeCard
              key={post.id}
              post={post}
              onUpdated={loadBookmarks}
              onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
            />
          ))}
        </div>
      )}
    </AppShell>
  );
}
