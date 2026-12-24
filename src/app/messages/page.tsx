"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Lock,
  MessageCircle,
  ArrowLeft,
  Inbox,
  Check,
  X,
  UserPlus,
  Clock,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ChatRoom } from "@/components/ChatRoom";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials, timeAgo } from "@/lib/utils";
import type { MessageRequest, Profile } from "@/types/database";

interface DmThread {
  conversationId: string;
  peer: Profile;
  lastMessageBody: string;
  lastMessageAt: string | null;
  unreadCount: number;
}

interface OutgoingMessageRequest extends MessageRequest {
  recipient?: Pick<Profile, "id" | "username" | "display_name" | "avatar_url"> | null;
}

function MessagesContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    user,
    profile,
    sortedPartners,
    onlineUserIds,
    loading,
    refreshPartners,
    refreshUnreadMessages,
  } = useAuth();

  const activeConvId = searchParams.get("c");
  const [tab, setTab] = useState<"chats" | "requests">("chats");
  const [activePeer, setActivePeer] = useState<Profile | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const [dmThreads, setDmThreads] = useState<DmThread[]>([]);
  const [incomingRequests, setIncomingRequests] = useState<MessageRequest[]>([]);
  const [sentRequests, setSentRequests] = useState<OutgoingMessageRequest[]>([]);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  // Load ALL active DM conversations (so anyone who has messaged you ALWAYS shows!)
  const loadDmThreads = useCallback(async () => {
    if (!user) return;
    const supabase = createClient();

    const { data: myParts } = await supabase
      .from("conversation_participants")
      .select("conversation_id, last_read_at, conversation:conversations(id, type)")
      .eq("user_id", user.id);

    const dmParts = (
      (myParts as unknown as Array<{
        conversation_id: string;
        last_read_at: string;
        conversation: { id: string; type: string } | null;
      }>) || []
    ).filter((p) => p.conversation?.type === "dm");

    if (dmParts.length === 0) {
      setDmThreads([]);
      return;
    }

    const threads = await Promise.all(
      dmParts.map(async (part) => {
        const [{ data: peerPart }, { data: lastMsg }, { count: unread }] =
          await Promise.all([
            supabase
              .from("conversation_participants")
              .select("profile:profiles(*)")
              .eq("conversation_id", part.conversation_id)
              .neq("user_id", user.id)
              .maybeSingle(),
            supabase
              .from("messages")
              .select("body, drive_file_id, shared_post_id, created_at")
              .eq("conversation_id", part.conversation_id)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle(),
            supabase
              .from("messages")
              .select("id", { count: "exact", head: true })
              .eq("conversation_id", part.conversation_id)
              .neq("sender_id", user.id)
              .gt("created_at", part.last_read_at),
          ]);

        const peer = (peerPart as unknown as { profile?: Profile } | null)?.profile;
        if (!peer) return null;

        const lm = lastMsg as {
          body: string;
          drive_file_id: string | null;
          shared_post_id: string | null;
          created_at: string;
        } | null;

        return {
          conversationId: part.conversation_id,
          peer,
          lastMessageBody: lm
            ? lm.body || (lm.shared_post_id ? "Shared a meme" : "Sent an attachment")
            : "Start chatting",
          lastMessageAt: lm?.created_at || null,
          unreadCount: unread || 0,
        } satisfies DmThread;
      })
    );

    const valid = threads
      .filter((t): t is DmThread => t !== null)
      .sort((a, b) => {
        const ta = a.lastMessageAt ? new Date(a.lastMessageAt).getTime() : 0;
        const tb = b.lastMessageAt ? new Date(b.lastMessageAt).getTime() : 0;
        return tb - ta;
      });

    setDmThreads(valid);
  }, [user]);

  // Load BOTH incoming and sent pending Message Requests
  const loadRequests = useCallback(async () => {
    if (!user) return;
    const supabase = createClient();

    const [{ data: incoming }, { data: sent }] = await Promise.all([
      supabase
        .from("message_requests")
        .select(
          "*, sender:profiles!message_requests_sender_id_fkey(id, username, display_name, avatar_url)"
        )
        .eq("recipient_id", user.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
      supabase
        .from("message_requests")
        .select(
          "*, recipient:profiles!message_requests_recipient_id_fkey(id, username, display_name, avatar_url)"
        )
        .eq("sender_id", user.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false }),
    ]);

    setIncomingRequests((incoming as unknown as MessageRequest[]) || []);
    setSentRequests((sent as unknown as OutgoingMessageRequest[]) || []);
  }, [user]);

  useEffect(() => {
    loadDmThreads();
    loadRequests();
  }, [loadDmThreads, loadRequests, activeConvId]);

  // Live Realtime updates for messages & message_requests
  useEffect(() => {
    if (!user) return;
    const supabase = createClient();
    const channel = supabase
      .channel(`messages-inbox-${user.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_requests" },
        () => {
          loadRequests();
          refreshUnreadMessages();
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages" },
        () => {
          loadDmThreads();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, loadRequests, loadDmThreads, refreshUnreadMessages]);

  useEffect(() => {
    if (!activeConvId || !user || !profile?.is_member) {
      setActivePeer(null);
      return;
    }

    const supabase = createClient();
    supabase
      .from("conversation_participants")
      .select("user_id, profile:profiles(*)")
      .eq("conversation_id", activeConvId)
      .neq("user_id", user.id)
      .maybeSingle()
      .then(({ data }) => {
        const peer = (data as unknown as { profile?: Profile } | null)?.profile || null;
        setActivePeer(peer);
      });
  }, [activeConvId, user, profile?.is_member]);

  async function startDmWith(member: Profile) {
    setOpeningId(member.id);
    try {
      const supabase = createClient();
      const { data: convId, error } = await supabase.rpc("get_or_create_dm", {
        other_user_id: member.id,
      });
      if (!error && convId) {
        setActivePeer(member);
        router.push(`/messages?c=${convId}`);
      }
    } finally {
      setOpeningId(null);
    }
  }

  async function handleAcceptRequest(reqId: string) {
    setBusyReqId(reqId);
    try {
      const supabase = createClient();
      const { data: convId, error } = await supabase.rpc("accept_message_request", {
        req_id: reqId,
      });
      if (!error) {
        await Promise.all([
          loadRequests(),
          loadDmThreads(),
          refreshPartners(),
          refreshUnreadMessages(),
        ]);
        if (convId) router.push(`/messages?c=${convId}`);
      }
    } finally {
      setBusyReqId(null);
    }
  }

  async function handleDeclineOrCancelRequest(reqId: string) {
    setBusyReqId(reqId);
    try {
      const supabase = createClient();
      await supabase.from("message_requests").delete().eq("id", reqId);
      await Promise.all([loadRequests(), refreshUnreadMessages()]);
    } finally {
      setBusyReqId(null);
    }
  }

  if (loading) return null;

  if (!user) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-10 text-center shadow-sm dark:shadow-none">
        <Lock className="mx-auto mb-3 h-8 w-8 text-indigo-500 dark:text-indigo-400" />
        <h1 className="text-base font-semibold text-slate-900 dark:text-white">
          Private 1-on-1 Messages
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Sign in to message your Meme Partners privately.
        </p>
        <Link
          href="/auth"
          className="mt-4 inline-block rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (activeConvId) {
    return (
      <div>
        <button
          type="button"
          onClick={() => router.push("/messages")}
          className="mb-2.5 inline-flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          All Direct Messages
        </button>
        <ChatRoom
          conversationId={activeConvId}
          title={activePeer ? activePeer.display_name : "Direct Message"}
          subtitle={
            activePeer
              ? onlineUserIds.has(activePeer.id)
                ? "Online now"
                : `@${activePeer.username}`
              : "Private 1-on-1 conversation"
          }
        />
      </div>
    );
  }

  // Partners who don't have an active DM thread yet
  const threadPeerIds = new Set(dmThreads.map((t) => t.peer.id));
  const newPartnersToChat = sortedPartners.filter((p) => !threadPeerIds.has(p.id));
  const totalRequestsCount = incomingRequests.length + sentRequests.length;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 shadow-sm dark:shadow-none space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-bold text-slate-900 dark:text-white">
            Direct Messages
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Recent conversations, Meme Partners, and Message Requests.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-900/80 p-1">
          <button
            type="button"
            onClick={() => setTab("chats")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === "chats"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Chats ({dmThreads.length + newPartnersToChat.length})
          </button>
          <button
            type="button"
            onClick={() => setTab("requests")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === "requests"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <Inbox className="h-3.5 w-3.5" />
            Requests {totalRequestsCount > 0 && `(${totalRequestsCount})`}
          </button>
        </div>
      </div>

      {tab === "chats" ? (
        dmThreads.length === 0 && newPartnersToChat.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-xs text-slate-500">
              No conversations yet. Add someone as a Meme Partner to start messaging!
            </p>
            <Link
              href="/partners"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Find Meme Partners
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Active Conversations (Anyone who has messaged you!) */}
            {dmThreads.length > 0 && (
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {dmThreads.map((t) => {
                  const isOnline = onlineUserIds.has(t.peer.id);
                  return (
                    <button
                      key={t.conversationId}
                      type="button"
                      onClick={() => router.push(`/messages?c=${t.conversationId}`)}
                      className="flex w-full items-center justify-between gap-3 py-3 px-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/50 rounded-xl transition cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="relative shrink-0">
                          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                            {getInitials(t.peer.display_name)}
                          </div>
                          <span
                            className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full ring-2 ring-white dark:ring-[#11192c] ${
                              isOnline
                                ? "bg-emerald-500 dark:bg-emerald-400"
                                : "bg-slate-400 dark:bg-slate-600"
                            }`}
                          />
                        </div>
                        <div className="min-w-0">
                          <p
                            className={`truncate text-sm ${
                              t.unreadCount > 0
                                ? "font-bold text-slate-900 dark:text-white"
                                : "font-semibold text-slate-800 dark:text-slate-100"
                            }`}
                          >
                            {t.peer.display_name}
                          </p>
                          <p
                            className={`truncate text-xs ${
                              t.unreadCount > 0
                                ? "font-semibold text-indigo-600 dark:text-indigo-300"
                                : "text-slate-500 dark:text-slate-400"
                            }`}
                          >
                            {t.lastMessageBody}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {t.lastMessageAt && (
                          <span className="text-[10px] text-slate-400">
                            {timeAgo(t.lastMessageAt)}
                          </span>
                        )}
                        {t.unreadCount > 0 && (
                          <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white">
                            {t.unreadCount}
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Meme Partners without a chat yet */}
            {newPartnersToChat.length > 0 && (
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Start a Chat with Meme Partners
                </p>
                <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                  {newPartnersToChat.map((member) => {
                    const isOnline = onlineUserIds.has(member.id);
                    return (
                      <button
                        key={member.id}
                        type="button"
                        disabled={openingId === member.id}
                        onClick={() => startDmWith(member)}
                        className="flex w-full items-center justify-between py-2.5 px-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/50 rounded-xl transition cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative">
                            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                              {getInitials(member.display_name)}
                            </div>
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-[#11192c] ${
                                isOnline ? "bg-emerald-500" : "bg-slate-400"
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                              {member.display_name}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              @{member.username}
                            </p>
                          </div>
                        </div>
                        <span className="rounded-lg bg-indigo-50 dark:bg-slate-800 px-3 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-300">
                          {openingId === member.id ? "Opening..." : "Message"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )
      ) : totalRequestsCount === 0 ? (
        <p className="py-10 text-center text-xs text-slate-500">
          No pending message requests.
        </p>
      ) : (
        <div className="space-y-5">
          {/* Incoming Message Requests */}
          {incomingRequests.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Incoming Requests ({incomingRequests.length})
              </h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {incomingRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-xs font-bold text-amber-700 dark:text-amber-300">
                        {getInitials(req.sender?.display_name)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {req.sender?.display_name || "Someone"}{" "}
                          <span className="text-xs font-normal text-slate-400">
                            • {timeAgo(req.created_at)}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                          &ldquo;{req.preview_text}&rdquo;
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyReqId === req.id}
                        onClick={() => handleAcceptRequest(req.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Accept &amp; Chat
                      </button>
                      <button
                        type="button"
                        disabled={busyReqId === req.id}
                        onClick={() => handleDeclineOrCancelRequest(req.id)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-rose-500 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sent Message Requests */}
          {sentRequests.length > 0 && (
            <div className="space-y-2">
              <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Sent Requests ({sentRequests.length})
              </h2>
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {sentRequests.map((req) => (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-600 text-xs font-bold text-white">
                        {getInitials(req.recipient?.display_name)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {req.recipient?.display_name || "User"}{" "}
                          <span className="text-xs font-normal text-slate-400">
                            • {timeAgo(req.created_at)}
                          </span>
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                          &ldquo;{req.preview_text}&rdquo;
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyReqId === req.id}
                      onClick={() => handleDeclineOrCancelRequest(req.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-rose-500 cursor-pointer"
                    >
                      <Clock className="h-3.5 w-3.5" />
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function MessagesPage() {
  return (
    <AppShell>
      <Suspense fallback={null}>
        <MessagesContent />
      </Suspense>
    </AppShell>
  );
}
