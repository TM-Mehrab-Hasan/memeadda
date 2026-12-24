"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Lock,
  Globe,
  MessageCircle,
  Bookmark,
  Share2,
  Trash2,
  ExternalLink,
  Check,
  Send,
  EyeOff,
  Eye,
  X,
  Download,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import {
  extractYouTubeId,
  getInitials,
  getPostMediaUrl,
  timeAgo,
} from "@/lib/utils";
import {
  MAIN_GROUP_CHAT_ID,
  REACTION_EMOJIS,
  type CommentWithAuthor,
  type PostWithDetails,
} from "@/types/database";

interface MemeCardProps {
  post: PostWithDetails;
  onUpdated: () => void;
  onDeleted: (postId: string) => void;
  onTagClick?: (tag: string) => void;
}

export function MemeCard({ post, onUpdated, onDeleted, onTagClick }: MemeCardProps) {
  const { user, profile, members, partnerIds } = useAuth();
  const [visibility, setVisibility] = useState(post.visibility);
  const [togglingVis, setTogglingVis] = useState(false);

  const [revealed, setRevealed] = useState(!post.is_nsfw);
  const [nsfwModal, setNsfwModal] = useState<"none" | "signin" | "adult">("none");
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const [sendModalOpen, setSendModalOpen] = useState(false);
  const [sendingTarget, setSendingTarget] = useState<string | null>(null);
  const [sentTargets, setSentTargets] = useState<Set<string>>(new Set());

  const [reactions, setReactions] = useState(post.reactions);
  const [bookmarked, setBookmarked] = useState(Boolean(post.is_bookmarked));

  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<CommentWithAuthor[]>([]);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [commentsCount, setCommentsCount] = useState(post.comments_count);
  const [commentBody, setCommentBody] = useState("");
  const [sendingComment, setSendingComment] = useState(false);

  const [copied, setCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const canManage =
    Boolean(user) && (post.author_id === user?.id || profile?.role === "admin");

  useEffect(() => {
    if (!lightboxOpen && !sendModalOpen && nsfwModal === "none") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setLightboxOpen(false);
        setSendModalOpen(false);
        setNsfwModal("none");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxOpen, sendModalOpen, nsfwModal]);

  // Auto revert NSFW meme back to blurred mode when scrolled out of viewport
  useEffect(() => {
    if (!post.is_nsfw || !revealed) return;
    const el = cardRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && !entry.isIntersecting) {
          setRevealed(false);
        }
      },
      { threshold: 0 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [post.is_nsfw, revealed]);

  function handleNsfwRevealClick() {
    if (!user) {
      setNsfwModal("signin");
      return;
    }
    setNsfwModal("adult");
  }

  async function toggleVisibility() {
    if (!canManage || togglingVis) return;
    const next = visibility === "private" ? "public" : "private";
    setTogglingVis(true);
    try {
      const res = await fetch(`/api/posts/${post.id}/visibility`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visibility: next }),
      });
      if (res.ok) {
        setVisibility(next);
        onUpdated();
      }
    } finally {
      setTogglingVis(false);
    }
  }

  async function toggleReaction(emoji: string) {
    if (!user || !profile?.is_member) return;
    const supabase = createClient();

    // Facebook-style: each user can have AT MOST ONE reaction per post
    const myExisting = reactions.filter((r) => r.user_id === user.id);
    const sameEmoji = myExisting.find((r) => r.emoji === emoji);

    // Clicking the same emoji again removes it
    if (sameEmoji) {
      setReactions((prev) => prev.filter((r) => r.user_id !== user.id));
      await supabase
        .from("reactions")
        .delete()
        .eq("post_id", post.id)
        .eq("user_id", user.id);
      return;
    }

    // Otherwise replace any previous reaction by this user with the new emoji
    const optimisticId = `temp-${Date.now()}`;
    setReactions((prev) => [
      ...prev.filter((r) => r.user_id !== user.id),
      {
        id: optimisticId,
        post_id: post.id,
        user_id: user.id,
        emoji,
        created_at: new Date().toISOString(),
      },
    ]);

    if (myExisting.length > 0) {
      await supabase
        .from("reactions")
        .delete()
        .eq("post_id", post.id)
        .eq("user_id", user.id);
    }

    const { data } = await supabase
      .from("reactions")
      .insert({ post_id: post.id, user_id: user.id, emoji })
      .select("*")
      .single();

    if (data) {
      setReactions((prev) =>
        prev.map((r) => (r.id === optimisticId ? (data as typeof r) : r))
      );
    }
  }

  async function toggleBookmark() {
    if (!user || !profile?.is_member) return;
    const supabase = createClient();
    if (bookmarked) {
      setBookmarked(false);
      await supabase
        .from("bookmarks")
        .delete()
        .eq("user_id", user.id)
        .eq("post_id", post.id);
    } else {
      setBookmarked(true);
      await supabase.from("bookmarks").insert({ user_id: user.id, post_id: post.id });
    }
  }

  async function openComments() {
    const next = !showComments;
    setShowComments(next);
    if (next && !commentsLoaded) {
      const supabase = createClient();
      const { data } = await supabase
        .from("comments")
        .select("*, author:profiles!comments_user_id_fkey(id, username, display_name, avatar_url)")
        .eq("post_id", post.id)
        .order("created_at", { ascending: true });
      setComments((data as unknown as CommentWithAuthor[]) || []);
      setCommentsLoaded(true);
    }
  }

  async function submitComment(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !profile?.is_member || !commentBody.trim()) return;
    setSendingComment(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase
        .from("comments")
        .insert({
          post_id: post.id,
          user_id: user.id,
          body: commentBody.trim(),
        })
        .select("*, author:profiles!comments_user_id_fkey(id, username, display_name, avatar_url)")
        .single();
      if (!error && data) {
        setComments((prev) => [...prev, data as unknown as CommentWithAuthor]);
        setCommentsCount((c) => c + 1);
        setCommentBody("");
      }
    } finally {
      setSendingComment(false);
    }
  }

  async function deleteComment(commentId: string) {
    const supabase = createClient();
    await supabase.from("comments").delete().eq("id", commentId);
    setComments((prev) => prev.filter((c) => c.id !== commentId));
    setCommentsCount((c) => Math.max(0, c - 1));
  }

  async function handleCopyShareLink() {
    const shareUrl = `${window.location.origin}/m/${post.id}`;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function sendMemeToConversation(targetKey: string, conversationId: string) {
    if (!user || !profile?.is_member) return;
    setSendingTarget(targetKey);
    try {
      const supabase = createClient();
      const { error } = await supabase.from("messages").insert({
        conversation_id: conversationId,
        sender_id: user.id,
        body: post.caption ? `Shared a meme: ${post.caption}` : "Shared a meme 👇",
        shared_post_id: post.id,
      });
      if (!error) {
        setSentTargets((prev) => new Set(prev).add(targetKey));
      }
    } finally {
      setSendingTarget(null);
    }
  }

  async function sendMemeToMemberDm(memberId: string) {
    if (!user || !profile?.is_member) return;
    setSendingTarget(memberId);
    try {
      const supabase = createClient();
      const { data: convId, error } = await supabase.rpc("get_or_create_dm", {
        other_user_id: memberId,
      });
      if (!error && convId) {
        await sendMemeToConversation(memberId, convId as string);
      }
    } finally {
      setSendingTarget(null);
    }
  }

  async function handleDeletePost() {
    if (!canManage || deleting) return;
    if (!window.confirm("Delete this meme permanently?")) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/posts/${post.id}`, { method: "DELETE" });
      if (res.ok) onDeleted(post.id);
    } finally {
      setDeleting(false);
    }
  }

  const youtubeId =
    post.type === "link" && post.external_url ? extractYouTubeId(post.external_url) : null;
  const imageUrl =
    post.type === "image" && post.drive_file_id
      ? getPostMediaUrl(post.drive_file_id, visibility, "image")
      : null;
  const otherMembers = members.filter((m) => m.id !== user?.id && partnerIds.has(m.id));

  return (
    <>
      <article
        ref={cardRef}
        className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] shadow-sm dark:shadow-md"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 px-4 pt-3.5 pb-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <Link
              href={post.author?.username ? `/u/${post.author.username}` : "#"}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white"
            >
              {getInitials(post.author?.display_name)}
            </Link>
            <div className="min-w-0">
              <Link
                href={post.author?.username ? `/u/${post.author.username}` : "#"}
                className="block truncate text-sm font-semibold text-slate-900 dark:text-slate-100 hover:underline"
              >
                {post.author?.display_name || "Unknown Memer"}
              </Link>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {timeAgo(post.created_at)}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {post.is_nsfw && (
              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-600 dark:text-rose-300 ring-1 ring-rose-500/30">
                <EyeOff className="h-2.5 w-2.5" />
                NSFW
              </span>
            )}

            {visibility === "group" ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 dark:bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-200 dark:ring-indigo-500/30">
                <Users className="h-3 w-3" />
                {post.group?.name || "Group"}
              </span>
            ) : (
              <button
                type="button"
                onClick={canManage ? toggleVisibility : undefined}
                disabled={!canManage || togglingVis}
                title={
                  canManage
                    ? "Click to switch between Public and Only Me (Private)"
                    : visibility === "private"
                    ? "Only visible to you"
                    : "Public meme"
                }
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
                  visibility === "private"
                    ? "bg-slate-100 text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800/90 dark:text-slate-300 dark:ring-slate-700"
                    : "bg-amber-500/15 text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/40"
                } ${canManage ? "cursor-pointer hover:brightness-95 dark:hover:brightness-110" : "cursor-default"}`}
              >
                {visibility === "private" ? (
                  <>
                    <Lock className="h-3 w-3 text-indigo-500 dark:text-indigo-400" />
                    Only Me
                  </>
                ) : (
                  <>
                    <Globe className="h-3 w-3 text-amber-500 dark:text-amber-400" />
                    Public
                  </>
                )}
              </button>
            )}

            {canManage && (
              <button
                type="button"
                onClick={handleDeletePost}
                disabled={deleting}
                title="Delete meme"
                className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400 transition cursor-pointer"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Caption */}
        {post.caption && (
          <p className="px-4 pb-2.5 text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
            {post.caption}
          </p>
        )}

        {/* Media Content with optional NSFW/18+ Blur & Guest Protection */}
        <div className="relative">
          {post.is_nsfw && !user ? (
            <div className="flex h-64 flex-col items-center justify-center bg-slate-950/90 p-6 text-center">
              <EyeOff className="mb-2 h-8 w-8 text-rose-400" />
              <p className="text-sm font-bold text-white">18+ / NSFW Content</p>
              <p className="mt-1 text-xs text-slate-400">
                Sign in to confirm your age and view this meme.
              </p>
              <button
                type="button"
                onClick={handleNsfwRevealClick}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 transition cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                Sign In to View
              </button>
            </div>
          ) : (
            <>
              <div
                className={
                  !revealed
                    ? "blur-2xl scale-105 pointer-events-none select-none transition"
                    : "transition"
                }
              >
                {imageUrl && (
                  <div className="bg-slate-950/95">
                    <img
                      src={imageUrl}
                      alt={post.caption || "Meme"}
                      loading="lazy"
                      onClick={() => revealed && setLightboxOpen(true)}
                      className="max-h-[540px] w-full cursor-zoom-in object-contain"
                    />
                  </div>
                )}

                {post.type === "video" && post.drive_file_id && (
                  <div className="bg-slate-950">
                    <video
                      src={getPostMediaUrl(post.drive_file_id, visibility, "video")}
                      controls
                      playsInline
                      className="max-h-[540px] w-full bg-black"
                    />
                  </div>
                )}

                {post.type === "link" && post.external_url && (
                  <div className="px-4 pb-2">
                    {youtubeId ? (
                      <div className="overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-black">
                        <iframe
                          src={`https://www.youtube.com/embed/${youtubeId}`}
                          className="aspect-video w-full border-0"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    ) : (
                      <a
                        href={post.external_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/70 hover:border-indigo-500/50 transition"
                      >
                        {post.og_image && (
                          <img
                            src={post.og_image}
                            alt={post.og_title || "Link preview"}
                            loading="lazy"
                            className="max-h-72 w-full object-cover"
                          />
                        )}
                        <div className="flex items-start justify-between gap-3 p-3.5">
                          <div className="min-w-0">
                            <span className="inline-block rounded bg-indigo-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                              {post.og_site_name || "External Link"}
                            </span>
                            <h3 className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100 line-clamp-2">
                              {post.og_title || post.external_url}
                            </h3>
                            {post.og_description && (
                              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                                {post.og_description}
                              </p>
                            )}
                          </div>
                          <ExternalLink className="h-4 w-4 shrink-0 text-slate-400 mt-1" />
                        </div>
                      </a>
                    )}
                  </div>
                )}
              </div>

              {!revealed && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4 text-center">
                  <EyeOff className="mb-2 h-7 w-7 text-rose-400" />
                  <p className="text-xs font-semibold text-white">18+ / NSFW Meme</p>
                  <button
                    type="button"
                    onClick={handleNsfwRevealClick}
                    className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-xs font-semibold text-white ring-1 ring-white/30 hover:bg-white/25 transition cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    Tap to Reveal (18+)
                  </button>
                </div>
              )}
            </>
          )}
        </div>

        {/* Tags */}
        {post.tags && post.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-4 pt-2.5">
            {post.tags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onTagClick?.(tag)}
                className="rounded-full bg-indigo-50 dark:bg-slate-800/80 px-2.5 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-600/25 transition cursor-pointer"
              >
                #{tag}
              </button>
            ))}
          </div>
        )}

        {/* Reactions Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {REACTION_EMOJIS.map((emoji) => {
              const count = reactions.filter((r) => r.emoji === emoji).length;
              const reacted = Boolean(
                user && reactions.some((r) => r.user_id === user.id && r.emoji === emoji)
              );
              return (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => toggleReaction(emoji)}
                  disabled={!profile?.is_member}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition ${
                    reacted
                      ? "bg-indigo-100 text-indigo-700 ring-1 ring-indigo-300 dark:bg-indigo-600/30 dark:text-indigo-200 dark:ring-indigo-500/50"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:hover:bg-slate-800"
                  } ${profile?.is_member ? "cursor-pointer" : "cursor-default opacity-80"}`}
                >
                  <span>{emoji}</span>
                  {count > 0 && <span className="text-[11px]">{count}</span>}
                </button>
              );
            })}
          </div>
        </div>

        {/* Action Footer */}
        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800/80 px-3 py-2 text-xs text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={openComments}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-slate-100 transition cursor-pointer"
          >
            <MessageCircle className="h-4 w-4" />
            <span>{commentsCount > 0 ? `${commentsCount} Comments` : "Comment"}</span>
          </button>

          <div className="flex items-center gap-1">
            {profile?.is_member && (
              <button
                type="button"
                onClick={() => setSendModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 hover:bg-slate-100 hover:text-indigo-600 dark:hover:bg-slate-800/70 dark:hover:text-indigo-300 transition cursor-pointer"
                title="Send meme to Group Chat or a Friend's DM"
              >
                <Send className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Send</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-slate-100 transition cursor-pointer"
              title="Copy share link"
            >
              {copied ? (
                <>
                  <Check className="h-4 w-4 text-emerald-500 dark:text-emerald-400" />
                  <span className="text-emerald-600 dark:text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="h-4 w-4" />
                  <span className="hidden sm:inline">Copy Link</span>
                </>
              )}
            </button>

            {profile?.is_member && (
              <button
                type="button"
                onClick={toggleBookmark}
                className={`rounded-xl p-1.5 transition cursor-pointer ${
                  bookmarked
                    ? "text-amber-500 dark:text-amber-400 hover:bg-amber-500/10"
                    : "hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800/70 dark:hover:text-slate-100"
                }`}
                title="Save meme"
              >
                <Bookmark className={`h-4 w-4 ${bookmarked ? "fill-current" : ""}`} />
              </button>
            )}
          </div>
        </div>

        {/* Expandable Comments Section */}
        {showComments && (
          <div className="border-t border-slate-200 dark:border-slate-800/80 bg-slate-50 dark:bg-slate-950/40 px-4 py-3 space-y-3">
            {comments.length === 0 ? (
              <p className="text-xs text-slate-500">No comments yet. Roast or react first!</p>
            ) : (
              <div className="space-y-2.5">
                {comments.map((c) => (
                  <div key={c.id} className="flex items-start justify-between gap-2 text-xs">
                    <div className="flex items-start gap-2 min-w-0">
                      <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600/80 dark:bg-slate-700 text-[10px] font-bold text-white">
                        {getInitials(c.author?.display_name)}
                      </div>
                      <div className="rounded-xl bg-white dark:bg-slate-800/70 border border-slate-200 dark:border-transparent px-3 py-1.5 min-w-0">
                        <span className="font-semibold text-slate-900 dark:text-slate-200 mr-1.5">
                          {c.author?.display_name || "Memer"}
                        </span>
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                          {timeAgo(c.created_at)}
                        </span>
                        <p className="mt-0.5 text-slate-700 dark:text-slate-300 break-words">
                          {c.body}
                        </p>
                      </div>
                    </div>
                    {(user?.id === c.user_id || profile?.role === "admin") && (
                      <button
                        type="button"
                        onClick={() => deleteComment(c.id)}
                        className="text-slate-400 hover:text-rose-500 dark:text-slate-600 dark:hover:text-rose-400 p-1 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {profile?.is_member && (
              <form onSubmit={submitComment} className="flex gap-2">
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a comment..."
                  className="flex-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={sendingComment || !commentBody.trim()}
                  className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                >
                  Post
                </button>
              </form>
            )}
          </div>
        )}
      </article>

      {/* 18+ Adult Warning / Sign-In Gate Modal */}
      {nsfwModal !== "none" && (
        <div
          onClick={() => setNsfwModal("none")}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-rose-500/30 bg-white dark:bg-[#11192c] p-5 shadow-2xl text-center space-y-3"
          >
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-500">
              <EyeOff className="h-6 w-6" />
            </div>

            {nsfwModal === "signin" ? (
              <>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Sign In Required
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  This post contains 18+ / NSFW content. Please sign in to confirm your
                  age and view it.
                </p>
                <div className="flex justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setNsfwModal("none")}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <Link
                    href="/auth"
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
                  >
                    Sign In
                  </Link>
                </div>
              </>
            ) : (
              <>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Are you an adult (18+)?
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  This meme is marked as <strong>18+ / NSFW</strong>. Confirm you are at
                  least 18 years old to reveal it. It will automatically blur again when
                  you scroll past.
                </p>
                <div className="flex justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setNsfwModal("none")}
                    className="rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    No, Go Back
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRevealed(true);
                      setNsfwModal("none");
                    }}
                    className="rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer"
                  >
                    Yes, I&apos;m 18+
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Fullscreen Image Lightbox */}
      {lightboxOpen && imageUrl && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[92vh] max-w-5xl flex flex-col items-center"
          >
            <div className="mb-3 flex w-full items-center justify-end gap-2">
              <a
                href={imageUrl}
                download={`memeadda-${post.id}.jpg`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/25 transition"
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </a>
              <button
                type="button"
                onClick={() => setLightboxOpen(false)}
                className="rounded-xl bg-white/15 p-1.5 text-white hover:bg-white/25 transition cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={imageUrl}
              alt={post.caption || "Meme"}
              className="max-h-[82vh] max-w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}

      {/* Send to Group Chat or Individual DM Modal */}
      {sendModalOpen && (
        <div
          onClick={() => setSendModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Send Meme to Chat
              </h3>
              <button
                type="button"
                onClick={() => setSendModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5 max-h-72 overflow-y-auto">
              {/* Group Chat Option */}
              <div className="flex items-center justify-between rounded-xl bg-indigo-50/70 dark:bg-indigo-950/40 px-3 py-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-white">
                    <Users className="h-4 w-4" />
                  </div>
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      MemeAdda Lounge
                    </p>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400">
                      Main Group Chat
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={sendingTarget === "group" || sentTargets.has("group")}
                  onClick={() => sendMemeToConversation("group", MAIN_GROUP_CHAT_ID)}
                  className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-60 cursor-pointer"
                >
                  {sentTargets.has("group")
                    ? "Sent ✓"
                    : sendingTarget === "group"
                    ? "..."
                    : "Send"}
                </button>
              </div>

              {/* Individual Squad Members */}
              {otherMembers.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between rounded-xl px-3 py-2 hover:bg-slate-100 dark:hover:bg-slate-800/60"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-bold text-white">
                      {getInitials(member.display_name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {member.display_name}
                      </p>
                      <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        DM • @{member.username}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={sendingTarget === member.id || sentTargets.has(member.id)}
                    onClick={() => sendMemeToMemberDm(member.id)}
                    className="rounded-lg bg-slate-200 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-800 dark:text-indigo-300 hover:bg-indigo-600 hover:text-white disabled:opacity-60 transition cursor-pointer"
                  >
                    {sentTargets.has(member.id)
                      ? "Sent ✓"
                      : sendingTarget === member.id
                      ? "..."
                      : "Send"}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
