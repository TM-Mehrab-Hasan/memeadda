"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { Lock, MessageCircle, ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ChatRoom } from "@/components/ChatRoom";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils";
import type { Profile } from "@/types/database";

function MessagesContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { user, profile, members, onlineUserIds, loading } = useAuth();

  const activeConvId = searchParams.get("c");
  const [activePeer, setActivePeer] = useState<Profile | null>(null);
  const [openingId, setOpeningId] = useState<string | null>(null);

  const otherMembers = members.filter((m) => m.id !== user?.id);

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

  if (loading) return null;

  if (!profile?.is_member) {
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-10 text-center shadow-sm dark:shadow-none">
        <Lock className="mx-auto mb-3 h-8 w-8 text-indigo-500 dark:text-indigo-400" />
        <h1 className="text-base font-semibold text-slate-900 dark:text-white">
          Private 1-on-1 Messages
        </h1>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Sign in with your Group Invite Code to message squad members privately.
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
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 shadow-sm dark:shadow-none">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="text-base font-bold text-slate-900 dark:text-white">
            Direct Messages
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pick any squad member to start a private 1-on-1 chat.
          </p>
        </div>
        <MessageCircle className="h-5 w-5 text-indigo-500 dark:text-indigo-400" />
      </div>

      {otherMembers.length === 0 ? (
        <p className="py-8 text-center text-xs text-slate-500">
          Invite your friends with your Group Invite Code so you can DM them here!
        </p>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
          {otherMembers.map((member) => {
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
                        isOnline ? "bg-emerald-500 dark:bg-emerald-400" : "bg-slate-400 dark:bg-slate-600"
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
