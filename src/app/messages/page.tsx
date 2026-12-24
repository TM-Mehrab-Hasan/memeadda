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
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ChatRoom } from "@/components/ChatRoom";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials, timeAgo } from "@/lib/utils";
import type { MessageRequest, Profile } from "@/types/database";

function MessagesContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    user,
    profile,
    members,
    partnerIds,
    onlineUserIds,
    loading,
    refreshPartners,
    refreshUnreadMessages,
  } = useAuth();

  const activeConvId = searchParams.get("c");
  const [tab, setTab] = useState<"partners" | "requests">("partners");
  const [activePeer, setActivePeer] = useState<Profile | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [requests, setRequests] = useState<MessageRequest[]>([]);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  const partnerMembers = members.filter(
    (m) => m.id !== user?.id && partnerIds.has(m.id)
  );

  const loadRequests = useCallback(async () => {
    if (!user) return;
    const supabase = createClient();
    const { data } = await supabase
      .from("message_requests")
      .select(
        "*, sender:profiles!message_requests_sender_id_fkey(id, username, display_name, avatar_url)"
      )
      .eq("recipient_id", user.id)
      .eq("status", "pending")
      .order("created_at", { ascending: false });
    setRequests((data as unknown as MessageRequest[]) || []);
  }, [user]);

  useEffect(() => {
    loadRequests();
  }, [loadRequests]);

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
        await Promise.all([loadRequests(), refreshPartners(), refreshUnreadMessages()]);
        if (convId) router.push(`/messages?c=${convId}`);
      }
    } finally {
      setBusyReqId(null);
    }
  }

  async function handleDeclineRequest(reqId: string) {
    setBusyReqId(reqId);
    try {
      const supabase = createClient();
      await supabase
        .from("message_requests")
        .update({ status: "declined" })
        .eq("id", reqId);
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

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 shadow-sm dark:shadow-none space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-base font-bold text-slate-900 dark:text-white">
            Direct Messages
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Chat with your accepted Meme Partners or review incoming Message Requests.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-slate-100 dark:bg-slate-900/80 p-1">
          <button
            type="button"
            onClick={() => setTab("partners")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === "partners"
                ? "bg-indigo-600 text-white"
                : "text-slate-600 dark:text-slate-400"
            }`}
          >
            <MessageCircle className="h-3.5 w-3.5" />
            Partners ({partnerMembers.length})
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
            Requests {requests.length > 0 && `(${requests.length})`}
          </button>
        </div>
      </div>

      {tab === "partners" ? (
        partnerMembers.length === 0 ? (
          <div className="py-10 text-center space-y-2">
            <p className="text-xs text-slate-500">
              You haven&apos;t added any Meme Partners yet. Add someone as a Meme Partner to
              message them directly!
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
          <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
            {partnerMembers.map((member) => {
              const isOnline = onlineUserIds.has(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  disabled={openingId === member.id}
                  onClick={() => startDmWith(member)}
                  className="flex w-full items-center justify-between py-3 px-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/50 rounded-xl transition cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                        {getInitials(member.display_name)}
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
                      <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {member.display_name}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {isOnline ? "Online" : `@${member.username}`}
                      </p>
                    </div>
                  </div>
                  <span className="rounded-lg bg-indigo-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-300">
                    {openingId === member.id ? "Opening..." : "Message"}
                  </span>
                </button>
              );
            })}
          </div>
        )
      ) : requests.length === 0 ? (
        <p className="py-10 text-center text-xs text-slate-500">
          No pending message requests.
        </p>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
          {requests.map((req) => (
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
                  onClick={() => handleDeclineRequest(req.id)}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-rose-500 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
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
