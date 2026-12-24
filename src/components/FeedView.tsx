"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Flame, Globe, Lock, X, Loader2, Shuffle, RefreshCw } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { MemeComposer } from "@/components/MemeComposer";
import { MemeCard } from "@/components/MemeCard";
import { createClient } from "@/lib/supabase/client";
import type { PostType, PostWithDetails } from "@/types/database";

type FeedTab = "all" | "only_me" | "trending";

export function FeedView() {
  const router = useRouter();
  const { user, profile, configured } = useAuth();
  const [tab, setTab] = useState<FeedTab>("all");
  const [typeFilter, setTypeFilter] = useState<"all" | PostType>("all");
  const [search, setSearch] = useState("");
  const [activeTag, setActiveTag] = useState<string | null>(null);

  const [posts, setPosts] = useState<PostWithDetails[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const effectiveTab: FeedTab = !user && tab === "only_me" ? "all" : tab;

  const fetchPosts = useCallback(
    async (silent = false) => {
      if (!configured) {
        setLoading(false);
        return;
      }

      if (!silent) setLoading(true);
      setLoadError("");
    try {
      const supabase = createClient();

      let query = supabase
        .from("posts")
        .select(
          `*,
           author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, role),
           group:groups(id, name),
           reactions(*),
           comments(count)`
        )
        .order("created_at", { ascending: false })
        .limit(50);

      if (effectiveTab === "only_me" && user) {
        query = query.eq("visibility", "private").eq("author_id", user.id);
      } else if (effectiveTab === "all") {
        query = query.in("visibility", ["public", "group"]);
      }
      if (typeFilter !== "all") {
        query = query.eq("type", typeFilter);
      }
      if (activeTag) {
        query = query.contains("tags", [activeTag]);
      }

      const { data, error } = await query;
      if (error) {
        setLoadError(error.message);
        return;
      }

      let bookmarkedSet = new Set<string>();
      if (user && profile?.is_member) {
        const { data: bms } = await supabase
          .from("bookmarks")
          .select("post_id")
          .eq("user_id", user.id);
        bookmarkedSet = new Set((bms || []).map((b: { post_id: string }) => b.post_id));
      }

      let mapped: PostWithDetails[] = (
        (data as unknown as Array<Record<string, unknown>>) || []
      ).map((row) => {
        const commentsRel = row.comments as Array<{ count: number }> | undefined;
        return {
          ...(row as unknown as PostWithDetails),
          reactions: (row.reactions as PostWithDetails["reactions"]) || [],
          comments_count: commentsRel?.[0]?.count ?? 0,
          is_bookmarked: bookmarkedSet.has(row.id as string),
        };
      });

      if (search.trim()) {
        const q = search.trim().toLowerCase();
        mapped = mapped.filter(
          (p) =>
            p.caption.toLowerCase().includes(q) ||
            (p.og_title || "").toLowerCase().includes(q) ||
            (p.author?.display_name || "").toLowerCase().includes(q) ||
            p.tags.some((t) => t.toLowerCase().includes(q))
        );
      }

      if (effectiveTab === "trending") {
        mapped.sort((a, b) => b.reactions.length - a.reactions.length);
      }

      setPosts(mapped);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load feed");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [configured, effectiveTab, typeFilter, activeTag, search, user, profile?.is_member]);

  useEffect(() => {
    fetchPosts(false);
  }, [fetchPosts]);

  // Silent background auto-refresher (every 20s + on tab focus, zero page reload)
  useEffect(() => {
    if (!configured) return;

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        fetchPosts(true);
      }
    }, 20_000);

    const onFocus = () => fetchPosts(true);
    const onVisibility = () => {
      if (document.visibilityState === "visible") fetchPosts(true);
    };

    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    const supabase = createClient();
    const channel = supabase
      .channel("memeadda-feed-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "posts" },
        () => {
          fetchPosts(true);
        }
      )
      .subscribe();

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
      supabase.removeChannel(channel);
    };
  }, [configured, fetchPosts]);

  function handleCreated() {
    setTypeFilter("all");
    setActiveTag(null);
    fetchPosts();
  }

  function openRandomMeme() {
    if (posts.length === 0) return;
    const random = posts[Math.floor(Math.random() * posts.length)];
    router.push(`/m/${random.id}`);
  }

  return (
    <div>
      {/* Meme Composer (only for verified group members) */}
      <MemeComposer onCreated={handleCreated} />

      {/* Feed Controls */}
      <div className="mb-4 space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-3 shadow-sm dark:shadow-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-900/80 p-1">
            <button
              type="button"
              onClick={() => setTab("all")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                effectiveTab === "all"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              Feed
            </button>
            {user && (
              <button
                type="button"
                onClick={() => setTab("only_me")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  effectiveTab === "only_me"
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                Only Me
              </button>
            )}
            <button
              type="button"
              onClick={() => setTab("trending")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                effectiveTab === "trending"
                  ? "bg-amber-500/20 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/40"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
              }`}
            >
              <Flame className="h-3.5 w-3.5" />
              Trending
            </button>
          </div>

          <div className="flex items-center gap-1">
            {(["all", "image", "video", "link"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium capitalize transition cursor-pointer ${
                  typeFilter === t
                    ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-slate-800 dark:text-indigo-300 dark:ring-indigo-500/30"
                    : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400 dark:text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search memes, captions, #tags, or members..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => fetchPosts(false)}
            title="Refresh feed"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 p-1.5 text-slate-600 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>

          {posts.length > 1 && (
            <button
              type="button"
              onClick={openRandomMeme}
              title="Open a random meme"
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 transition cursor-pointer"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Random</span>
            </button>
          )}

          {activeTag && (
            <button
              type="button"
              onClick={() => setActiveTag(null)}
              className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-600/20 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-300 dark:ring-indigo-500/40 cursor-pointer"
            >
              #{activeTag}
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Feed Error */}
      {loadError && (
        <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-600 dark:text-rose-300">
          Failed to load feed: {loadError}
        </div>
      )}

      {/* Feed List */}
      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-500 dark:text-indigo-400" />
        </div>
      ) : posts.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-10 text-center shadow-sm dark:shadow-none">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No memes found here yet.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {profile?.is_member
              ? "Drop the first meme above—paste an image, upload a video, or share a link!"
              : "Sign in to see Private squad memes and start posting."}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => (
            <MemeCard
              key={post.id}
              post={post}
              onUpdated={fetchPosts}
              onDeleted={(id) => setPosts((prev) => prev.filter((p) => p.id !== id))}
              onTagClick={(tag) => setActiveTag(tag)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
