"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ChatRoom } from "@/components/ChatRoom";
import { useAuth } from "@/components/AuthProvider";
import { MAIN_GROUP_CHAT_ID } from "@/types/database";

export default function GroupChatPage() {
  const { profile, loading } = useAuth();

  return (
    <AppShell>
      {loading ? null : !profile?.is_member ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-10 text-center shadow-sm dark:shadow-none">
          <Lock className="mx-auto mb-3 h-8 w-8 text-indigo-500 dark:text-indigo-400" />
          <h1 className="text-base font-semibold text-slate-900 dark:text-white">
            Members-Only Group Chat
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Sign in and enter your MemeAdda Invite Code to join the live group chat.
          </p>
          <Link
            href="/auth"
            className="mt-4 inline-block rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Sign In
          </Link>
        </div>
      ) : (
        <ChatRoom
          conversationId={MAIN_GROUP_CHAT_ID}
          title="MemeAdda Lounge"
          subtitle="Real-time group chat for the whole squad"
        />
      )}
    </AppShell>
  );
}
