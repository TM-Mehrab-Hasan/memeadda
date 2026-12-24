"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MemeCard } from "@/components/MemeCard";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils";
import type { PostWithDetails, Profile } from "@/types/database";

export default function UserProfilePage() {
  const params = useParams<{ username: string }>();
  const { configured } = useAuth();
  const [member, setMember] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<PostWithDetails[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!configured || !params?.username) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { data: prof } = await supabase
      .from("profiles")
      .select("*")
      .eq("username", params.username)
      .maybeSingle();

    setMember((prof as Profile) || null);

    if (prof) {
      const { data } = await supabase
        .from("posts")
        .select(
          `*,
           author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, role),
           reactions(*),
           comments(count)`
        )
        .eq("author_id", prof.id)
        .order("created_at", { ascending: false });

      const mapped: PostWithDetails[] = (
        (data as unknown as Array<Record<string, unknown>>) || []
      ).map((row) => {
        const commentsRel = row.comments as Array<{ count: number }> | undefined;
        return {
          ...(row as unknown as PostWithDetails),
          reactions: (row.reactions as PostWithDetails["reactions"]) || [],
          comments_count: commentsRel?.[0]?.count ?? 0,
        };
      });
      setPosts(mapped);
    }
    setLoading(false);
  }, [configured, params?.username]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <AppShell>
      {loading ? (
        <div className="flex justify-center py-14">
          <Loader2 className="h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-400" />
        </div>
      ) : !member ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-10 text-center text-sm text-slate-500 dark:text-slate-400">
          Member not found.
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-4 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-5 shadow-sm dark:shadow-none">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-indigo-600 text-lg font-bold text-white">
              {getInitials(member.display_name)}
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                {member.display_name}
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                @{member.username}
              </p>
              {member.bio && (
                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300">
                  {member.bio}
                </p>
              )}
            </div>
          </div>

          {posts.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">No visible memes yet.</p>
          ) : (
            posts.map((post) => (
              <MemeCard
                key={post.id}
                post={post}
                onUpdated={load}
                onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
              />
            ))
          )}
        </div>
      )}
    </AppShell>
  );
}
