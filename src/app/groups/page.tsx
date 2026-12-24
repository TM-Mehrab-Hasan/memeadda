"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Users,
  Plus,
  MessageSquare,
  Newspaper,
  UserPlus,
  LogOut,
  Loader2,
  X,
  ArrowLeft,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { MemeComposer } from "@/components/MemeComposer";
import { MemeCard } from "@/components/MemeCard";
import { ChatRoom } from "@/components/ChatRoom";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils";
import type { Group, GroupMember, PostWithDetails } from "@/types/database";

function GroupsContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, members, myGroups, refreshGroups } = useAuth();

  const activeGroupId = searchParams.get("g");
  const activeGroup: Group | null =
    myGroups.find((g) => g.id === activeGroupId) || null;

  const [subTab, setSubTab] = useState<"feed" | "chat" | "members">("feed");
  const [groupPosts, setGroupPosts] = useState<PostWithDetails[]>([]);
  const [groupMembers, setGroupMembers] = useState<GroupMember[]>([]);
  const [groupConvId, setGroupConvId] = useState<string | null>(null);
  const [loadingGroup, setLoadingGroup] = useState(false);

  // Create group modal
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState("");

  // Add member inside group
  const [addingMemberId, setAddingMemberId] = useState<string | null>(null);

  const loadGroupDetails = useCallback(async () => {
    if (!activeGroupId || !user) return;
    setLoadingGroup(true);
    const supabase = createClient();

    const [{ data: postsData }, { data: membersData }, { data: convData }] =
      await Promise.all([
        supabase
          .from("posts")
          .select(
            `*,
             author:profiles!posts_author_id_fkey(id, username, display_name, avatar_url, role),
             group:groups(id, name),
             reactions(*),
             comments(count)`
          )
          .eq("group_id", activeGroupId)
          .order("created_at", { ascending: false }),
        supabase
          .from("group_members")
          .select("*, profile:profiles(id, username, display_name, avatar_url)")
          .eq("group_id", activeGroupId),
        supabase
          .from("conversations")
          .select("id")
          .eq("group_id", activeGroupId)
          .limit(1)
          .maybeSingle(),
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

    setGroupPosts(mapped);
    setGroupMembers((membersData as unknown as GroupMember[]) || []);
    setGroupConvId((convData as { id: string } | null)?.id || null);
    setLoadingGroup(false);
  }, [activeGroupId, user]);

  useEffect(() => {
    if (activeGroupId) {
      setSubTab("feed");
      loadGroupDetails();
    }
  }, [activeGroupId, loadGroupDetails]);

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    setCreateErr("");
    try {
      const supabase = createClient();
      const { data: newGid, error } = await supabase.rpc("create_meme_group", {
        group_name: newName.trim(),
        group_desc: newDesc.trim(),
        initial_member_ids: Array.from(selectedIds),
      });
      if (error) throw error;
      setNewName("");
      setNewDesc("");
      setSelectedIds(new Set());
      setCreateOpen(false);
      await refreshGroups();
      if (newGid) router.push(`/groups?g=${newGid}`);
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : "Could not create group");
    } finally {
      setCreating(false);
    }
  }

  async function handleAddMember(targetUserId: string) {
    if (!activeGroupId) return;
    setAddingMemberId(targetUserId);
    try {
      const supabase = createClient();
      await supabase.rpc("add_member_to_group", {
        gid: activeGroupId,
        target_user_id: targetUserId,
      });
      await loadGroupDetails();
    } finally {
      setAddingMemberId(null);
    }
  }

  async function handleLeaveGroup() {
    if (!activeGroupId || !user) return;
    if (!window.confirm("Leave this group?")) return;
    const supabase = createClient();
    await supabase
      .from("group_members")
      .delete()
      .eq("group_id", activeGroupId)
      .eq("user_id", user.id);
    await refreshGroups();
    router.push("/groups");
  }

  const otherUsers = members.filter((m) => m.id !== user?.id);
  const existingMemberIds = new Set(groupMembers.map((gm) => gm.user_id));
  const addableUsers = otherUsers.filter((u) => !existingMemberIds.has(u.id));

  if (activeGroup) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => router.push("/groups")}
          className="inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All Groups
        </button>

        {/* Group Header */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 shadow-sm dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-lg font-bold text-slate-900 dark:text-white">
                {activeGroup.name}
              </h1>
              {activeGroup.description && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeGroup.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleLeaveGroup}
              className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Leave
            </button>
          </div>

          <div className="mt-3 flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-900/80 p-1 w-fit">
            <button
              type="button"
              onClick={() => setSubTab("feed")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                subTab === "feed"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <Newspaper className="h-3.5 w-3.5" />
              Group Feed
            </button>
            <button
              type="button"
              onClick={() => setSubTab("chat")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                subTab === "chat"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Group Chat
            </button>
            <button
              type="button"
              onClick={() => setSubTab("members")}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                subTab === "members"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-600 dark:text-slate-400"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Members ({groupMembers.length})
            </button>
          </div>
        </div>

        {/* Group Sub-tabs */}
        {loadingGroup ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
          </div>
        ) : subTab === "feed" ? (
          <div>
            <MemeComposer
              defaultGroupId={activeGroup.id}
              onCreated={loadGroupDetails}
            />
            {groupPosts.length === 0 ? (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-10 text-center text-xs text-slate-500">
                No memes in {activeGroup.name} yet—post the first one above!
              </div>
            ) : (
              <div className="space-y-4">
                {groupPosts.map((post) => (
                  <MemeCard
                    key={post.id}
                    post={post}
                    onUpdated={loadGroupDetails}
                    onDeleted={(id) =>
                      setGroupPosts((prev) => prev.filter((p) => p.id !== id))
                    }
                  />
                ))}
              </div>
            )}
          </div>
        ) : subTab === "chat" ? (
          groupConvId ? (
            <ChatRoom
              conversationId={groupConvId}
              title={`${activeGroup.name} Chat`}
              subtitle="Private group chat"
            />
          ) : (
            <p className="text-center text-xs text-slate-500 py-8">
              Group chat not available.
            </p>
          )
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-4 space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Current Members
              </h2>
              {groupMembers.map((gm) => (
                <div
                  key={gm.user_id}
                  className="flex items-center justify-between py-1.5"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                      {getInitials(gm.profile?.display_name)}
                    </div>
                    <div>
                      <p className="text-xs font-semibold text-slate-900 dark:text-white">
                        {gm.profile?.display_name || "Memer"}
                        {gm.role === "owner" && (
                          <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-600 dark:text-amber-300">
                            Owner
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        @{gm.profile?.username}
                      </p>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {addableUsers.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-4 space-y-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Add People to {activeGroup.name}
                </h2>
                {addableUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between py-1.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-600 text-xs font-bold text-white">
                        {getInitials(u.display_name)}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {u.display_name}
                        </p>
                        <p className="text-[11px] text-slate-500">@{u.username}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={addingMemberId === u.id}
                      onClick={() => handleAddMember(u.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      {addingMemberId === u.id ? "..." : "Add"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 shadow-sm dark:shadow-none">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
            <Users className="h-5 w-5 text-indigo-500" />
            Your Groups
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Create multiple groups for office, college, or friend squads—each with its own feed &amp; chat!
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" />
          New Group
        </button>
      </div>

      {myGroups.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            You&apos;re not in any groups yet.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Click <strong>New Group</strong> above to create your first meme squad!
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {myGroups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => router.push(`/groups?g=${g.id}`)}
              className="flex flex-col items-start rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 text-left hover:border-indigo-500/60 transition cursor-pointer shadow-sm dark:shadow-none"
            >
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600/15 text-indigo-600 dark:text-indigo-400">
                <Users className="h-5 w-5" />
              </div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {g.name}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                {g.description || "Private meme group & chat"}
              </p>
            </button>
          ))}
        </div>
      )}

      {/* Create Group Modal */}
      {createOpen && (
        <div
          onClick={() => setCreateOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={handleCreateGroup}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-5 shadow-2xl space-y-3.5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                Create a New Group
              </h2>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Group Name
              </label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Office Meme Squad"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Description (optional)
              </label>
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="Daily memes & roast sessions"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {otherUsers.length > 0 && (
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Add Members (optional)
                </label>
                <div className="max-h-36 overflow-y-auto space-y-1 rounded-xl border border-slate-200 dark:border-slate-800 p-2">
                  {otherUsers.map((u) => {
                    const checked = selectedIds.has(u.id);
                    return (
                      <label
                        key={u.id}
                        className="flex items-center gap-2 rounded-lg px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = new Set(selectedIds);
                            if (checked) next.delete(u.id);
                            else next.add(u.id);
                            setSelectedIds(next);
                          }}
                        />
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {u.display_name}
                        </span>
                        <span className="text-slate-400">@{u.username}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            {createErr && <p className="text-xs text-rose-500">{createErr}</p>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !newName.trim()}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
              >
                {creating ? "Creating..." : "Create Group"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

export default function GroupsPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <GroupsContent />
      </Suspense>
    </AppShell>
  );
}
