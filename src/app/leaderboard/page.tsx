"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Trophy, Crown, Loader2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils";

interface LeaderRow {
  id: string;
  username: string;
  display_name: string;
  postsCount: number;
  reactionsCount: number;
}

export default function LeaderboardPage() {
  const { configured } = useAuth();
  const [leaders, setLeaders] = useState<LeaderRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    const supabase = createClient();
    supabase
      .from("posts")
      .select("id, author_id, author:profiles!posts_author_id_fkey(id, username, display_name), reactions(id)")
      .then(({ data }) => {
        const map = new Map<string, LeaderRow>();
        for (const row of (data as unknown as Array<{
          author_id: string;
          author: { id: string; username: string; display_name: string } | null;
          reactions: Array<{ id: string }>;
        }>) || []) {
          if (!row.author) continue;
          const existing = map.get(row.author.id) || {
            id: row.author.id,
            username: row.author.username,
            display_name: row.author.display_name,
            postsCount: 0,
            reactionsCount: 0,
          };
          existing.postsCount += 1;
          existing.reactionsCount += row.reactions?.length || 0;
          map.set(row.author.id, existing);
        }

        const sorted = Array.from(map.values()).sort(
          (a, b) => b.reactionsCount - a.reactionsCount || b.postsCount - a.postsCount
        );
        setLeaders(sorted);
        setLoading(false);
      });
  }, [configured]);

  return (
    <AppShell>
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-5 shadow-sm dark:shadow-none">
        <div className="mb-5">
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
            <Trophy className="h-5 w-5 text-amber-500 dark:text-amber-400" />
            Meme Lord Leaderboard
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Ranked by total reactions received across MemeAdda
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-500 dark:text-indigo-400" />
          </div>
        ) : leaders.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            No memes posted yet—be the first Meme Lord!
          </p>
        ) : (
          <div className="space-y-2">
            {leaders.map((leader, index) => (
              <Link
                key={leader.id}
                href={`/u/${leader.username}`}
                className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-800/70 bg-slate-50 dark:bg-slate-900/50 px-4 py-3 hover:border-indigo-400 dark:hover:border-indigo-500/40 transition"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      index === 0
                        ? "bg-amber-500/20 text-amber-600 dark:text-amber-300 ring-1 ring-amber-400/50"
                        : index === 1
                        ? "bg-slate-300/60 text-slate-700 dark:bg-slate-400/20 dark:text-slate-200"
                        : index === 2
                        ? "bg-orange-500/20 text-orange-600 dark:text-orange-300"
                        : "bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400"
                    }`}
                  >
                    {index === 0 ? <Crown className="h-4 w-4" /> : index + 1}
                  </div>
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    {getInitials(leader.display_name)}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                      {leader.display_name}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {leader.postsCount} {leader.postsCount === 1 ? "meme" : "memes"}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  <p className="text-sm font-bold text-amber-600 dark:text-amber-300">
                    {leader.reactionsCount}
                  </p>
                  <p className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    reactions
                  </p>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
