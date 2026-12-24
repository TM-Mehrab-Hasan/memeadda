"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Loader2,
  UserPlus,
  UserCheck,
  Clock,
  Send,
  Shield,
  Calendar,
  Edit3,
  Check,
  Grid,
  Newspaper,
  X,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MemeCard } from "@/components/MemeCard";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials, getPostMediaUrl } from "@/lib/utils";
import type { MemePartner, PostWithDetails, Profile } from "@/types/database";

export default function UserProfilePage() {
  const params = useParams<{ username: string }>();
  const router = useRouter();
  const { user, profile: myProfile, configured, refreshProfile, refreshPartners } =
    useAuth();

  const [member, setMember] = useState<Profile | null>(null);
  const [posts, setPosts] = useState<PostWithDetails[]>([]);
  const [partnerRelation, setPartnerRelation] = useState<MemePartner | null>(null);
  const [partnersCount, setPartnersCount] = useState(0);
  const [activeTab, setActiveTab] = useState<"posts" | "media">("posts");
  const [loading, setLoading] = useState(true);

  // Edit own profile inline
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState("");
  const [editBio, setEditBio] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // Message Request modal for non-partners
  const [msgModalOpen, setMsgModalOpen] = useState(false);
  const [msgText, setMsgText] = useState("");
  const [msgFeedback, setMsgFeedback] = useState("");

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

    const found = (prof as Profile) || null;
    setMember(found);

    if (found) {
      setEditName(found.display_name || "");
      setEditBio(found.bio || "");

      const [{ data: postsData }, { count: pCount }] = await Promise.all([
        supabase
          .from("posts")
          .select(
            `*,
             author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, role),
             group:groups(id, name),
             reactions(*),
             comments(count)`
          )
          .eq("author_id", found.id)
          .order("created_at", { ascending: false }),
        supabase
          .from("meme_partners")
          .select("id", { count: "exact", head: true })
          .eq("status", "accepted")
          .or(`requester_id.eq.${found.id},addressee_id.eq.${found.id}`),
      ]);

      const mapped: PostWithDetails[] = (
        (postsData as unknown as Array<Record<string, unknown>>) || []
      ).map((row) => {
        const commentsRel = row.comments as Array<{ count: number }> | undefined;
        return {
          ...(row as unknown as PostWithDetails),
          reactions: (row.reactions as PostWithDetails["reactions"]) || [],
          comments_count: commentsRel?.[0]?.count ?? 0,
        };
      });
      setPosts(mapped);
      setPartnersCount(pCount || 0);

      if (user && user.id !== found.id) {
        const { data: rel } = await supabase
          .from("meme_partners")
          .select("*")
          .or(
            `and(requester_id.eq.${user.id},addressee_id.eq.${found.id}),and(requester_id.eq.${found.id},addressee_id.eq.${user.id})`
          )
          .maybeSingle();
        setPartnerRelation((rel as MemePartner) || null);
      }
    }
    setLoading(false);
  }, [configured, params?.username, user]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSavingEdit(true);
    try {
      const supabase = createClient();
      await supabase
        .from("profiles")
        .update({ display_name: editName.trim(), bio: editBio.trim() })
        .eq("id", user.id);
      await Promise.all([refreshProfile(), load()]);
      setEditing(false);
    } finally {
      setSavingEdit(false);
    }
  }

  async function handlePartnerAction() {
    if (!user || !member) return;
    const supabase = createClient();

    if (!partnerRelation) {
      await supabase.from("meme_partners").insert({
        requester_id: user.id,
        addressee_id: member.id,
        status: "pending",
      });
    } else if (
      partnerRelation.status === "pending" &&
      partnerRelation.addressee_id === user.id
    ) {
      await supabase
        .from("meme_partners")
        .update({ status: "accepted" })
        .eq("id", partnerRelation.id);
    }
    await Promise.all([load(), refreshPartners()]);
  }

  async function handleMessageClick() {
    if (!user || !member) return;
    if (partnerRelation?.status === "accepted") {
      const supabase = createClient();
      const { data: convId } = await supabase.rpc("get_or_create_dm", {
        other_user_id: member.id,
      });
      if (convId) router.push(`/messages?c=${convId}`);
    } else {
      setMsgModalOpen(true);
      setMsgText("");
      setMsgFeedback("");
    }
  }

  async function submitMessageRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !member) return;
    const supabase = createClient();
    const { error } = await supabase.from("message_requests").upsert(
      {
        sender_id: user.id,
        recipient_id: member.id,
        preview_text: msgText.trim() || `Hey ${member.display_name}, want to chat?`,
        status: "pending",
      },
      { onConflict: "sender_id,recipient_id" }
    );
    if (!error) {
      setMsgFeedback("Message request sent! They'll be notified.");
      setTimeout(() => setMsgModalOpen(false), 1400);
    }
  }

  const isOwnProfile = Boolean(user && member && user.id === member.id);
  const totalReactions = posts.reduce((sum, p) => sum + p.reactions.length, 0);
  const mediaPosts = posts.filter((p) => p.type === "image" && p.drive_file_id);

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
          {/* Profile Hero Card */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] shadow-sm dark:shadow-none">
            {/* Cover Banner */}
            <div className="h-28 bg-gradient-to-r from-indigo-600 via-violet-600 to-amber-500" />

            <div className="px-5 pb-5">
              <div className="-mt-10 flex flex-wrap items-end justify-between gap-3">
                <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-indigo-600 text-2xl font-bold text-white ring-4 ring-white dark:ring-[#11192c] shadow-lg">
                  {getInitials(member.display_name)}
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-2">
                  {isOwnProfile ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setEditing(!editing)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit Profile
                      </button>
                      {myProfile?.role === "admin" && (
                        <Link
                          href="/admin"
                          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500/15 px-3.5 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/30"
                        >
                          <Shield className="h-3.5 w-3.5" />
                          Admin Panel
                        </Link>
                      )}
                    </>
                  ) : user ? (
                    <>
                      <button
                        type="button"
                        onClick={handlePartnerAction}
                        disabled={
                          partnerRelation?.status === "accepted" ||
                          (partnerRelation?.status === "pending" &&
                            partnerRelation.requester_id === user.id)
                        }
                        className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                          partnerRelation?.status === "accepted"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/30 cursor-default"
                            : partnerRelation?.status === "pending" &&
                              partnerRelation.requester_id === user.id
                            ? "bg-slate-100 dark:bg-slate-800 text-slate-500 cursor-default"
                            : "bg-indigo-600 text-white hover:bg-indigo-500"
                        }`}
                      >
                        {partnerRelation?.status === "accepted" ? (
                          <>
                            <UserCheck className="h-3.5 w-3.5" />
                            Meme Partners
                          </>
                        ) : partnerRelation?.status === "pending" &&
                          partnerRelation.requester_id === user.id ? (
                          <>
                            <Clock className="h-3.5 w-3.5" />
                            Request Sent
                          </>
                        ) : partnerRelation?.status === "pending" ? (
                          <>
                            <UserCheck className="h-3.5 w-3.5" />
                            Accept Request
                          </>
                        ) : (
                          <>
                            <UserPlus className="h-3.5 w-3.5" />
                            Add Meme Partner
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={handleMessageClick}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Message
                      </button>
                    </>
                  ) : null}
                </div>
              </div>

              {/* Name, Handle, Bio */}
              <div className="mt-3">
                <div className="flex items-center gap-2">
                  <h1 className="text-xl font-bold text-slate-900 dark:text-white">
                    {member.display_name}
                  </h1>
                  {member.role === "admin" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      <Shield className="h-2.5 w-2.5" />
                      Admin
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  @{member.username}
                </p>
                {member.bio && (
                  <p className="mt-2 text-sm text-slate-700 dark:text-slate-300">
                    {member.bio}
                  </p>
                )}
                <p className="mt-2 inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Calendar className="h-3 w-3" />
                  Joined {new Date(member.created_at).toLocaleDateString()}
                </p>
              </div>

              {/* Stats Row */}
              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-200 dark:border-slate-800 pt-3 text-center">
                <div>
                  <p className="text-base font-bold text-slate-900 dark:text-white">
                    {posts.length}
                  </p>
                  <p className="text-[11px] text-slate-500">Memes</p>
                </div>
                <div>
                  <p className="text-base font-bold text-amber-600 dark:text-amber-300">
                    {totalReactions}
                  </p>
                  <p className="text-[11px] text-slate-500">Reactions</p>
                </div>
                <div>
                  <p className="text-base font-bold text-indigo-600 dark:text-indigo-400">
                    {partnersCount}
                  </p>
                  <p className="text-[11px] text-slate-500">Partners</p>
                </div>
              </div>

              {/* Inline Edit Profile Form */}
              {editing && isOwnProfile && (
                <form
                  onSubmit={handleSaveEdit}
                  className="mt-4 space-y-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3.5"
                >
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Display Name
                    </label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
                      Bio
                    </label>
                    <textarea
                      rows={2}
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditing(false)}
                      className="rounded-lg px-3 py-1.5 text-xs text-slate-500 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {savingEdit ? "Saving..." : "Save"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>

          {/* Profile Tabs: Posts vs Media Grid */}
          <div className="flex items-center gap-1 rounded-xl bg-white dark:bg-[#11192c] border border-slate-200 dark:border-slate-800/80 p-1 w-fit">
            <button
              type="button"
              onClick={() => setActiveTab("posts")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                activeTab === "posts"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <Newspaper className="h-3.5 w-3.5" />
              Posts ({posts.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("media")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium cursor-pointer ${
                activeTab === "media"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <Grid className="h-3.5 w-3.5" />
              Media ({mediaPosts.length})
            </button>
          </div>

          {activeTab === "posts" ? (
            posts.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">
                No visible memes yet.
              </p>
            ) : (
              posts.map((post) => (
                <MemeCard
                  key={post.id}
                  post={post}
                  onUpdated={load}
                  onDeleted={(id) =>
                    setPosts((prev) => prev.filter((p) => p.id !== id))
                  }
                />
              ))
            )
          ) : mediaPosts.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">No photos yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {mediaPosts.map((p) => (
                <Link
                  key={p.id}
                  href={`/m/${p.id}`}
                  className="aspect-square overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 hover:opacity-90 transition"
                >
                  <img
                    src={getPostMediaUrl(p.drive_file_id!, p.visibility, "image")}
                    alt={p.caption || "Meme"}
                    className="h-full w-full object-cover"
                  />
                </Link>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Message Request Modal for non-partners */}
      {msgModalOpen && member && (
        <div
          onClick={() => setMsgModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={submitMessageRequest}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Send Message Request
              </h3>
              <button
                type="button"
                onClick={() => setMsgModalOpen(false)}
                className="text-slate-400 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              You and <strong>{member.display_name}</strong> aren&apos;t Meme Partners yet.
              Send a message request to notify them!
            </p>
            <textarea
              rows={2}
              value={msgText}
              onChange={(e) => setMsgText(e.target.value)}
              placeholder={`Say hi to ${member.display_name}...`}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
            {msgFeedback && (
              <p className="text-xs font-medium text-emerald-600">{msgFeedback}</p>
            )}
            <div className="flex justify-end">
              <button
                type="submit"
                className="rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
              >
                Send Request
              </button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}
