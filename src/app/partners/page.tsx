"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  UserPlus,
  UserCheck,
  UserX,
  Send,
  Search,
  Loader2,
  Clock,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils";
import type { MemePartner } from "@/types/database";

export default function PartnersPage() {
  const router = useRouter();
  const { user, members, refreshPartners } = useAuth();

  const [relations, setRelations] = useState<MemePartner[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadRelations = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { data } = await supabase
      .from("meme_partners")
      .select(
        `*,
         requester:profiles!meme_partners_requester_id_fkey(id, username, display_name, avatar_url),
         addressee:profiles!meme_partners_addressee_id_fkey(id, username, display_name, avatar_url)`
      )
      .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
      .order("created_at", { ascending: false });

    setRelations((data as unknown as MemePartner[]) || []);
    setLoading(false);
  }, [user]);

  useEffect(() => {
    loadRelations();
  }, [loadRelations]);

  async function sendPartnerRequest(targetId: string) {
    if (!user) return;
    setBusyId(targetId);
    try {
      const supabase = createClient();
      await supabase.from("meme_partners").insert({
        requester_id: user.id,
        addressee_id: targetId,
        status: "pending",
      });
      await Promise.all([loadRelations(), refreshPartners()]);
    } finally {
      setBusyId(null);
    }
  }

  async function acceptRequest(relId: string) {
    setBusyId(relId);
    try {
      const supabase = createClient();
      await supabase
        .from("meme_partners")
        .update({ status: "accepted" })
        .eq("id", relId);
      await Promise.all([loadRelations(), refreshPartners()]);
    } finally {
      setBusyId(null);
    }
  }

  async function removeRelation(relId: string) {
    setBusyId(relId);
    try {
      const supabase = createClient();
      await supabase.from("meme_partners").delete().eq("id", relId);
      await Promise.all([loadRelations(), refreshPartners()]);
    } finally {
      setBusyId(null);
    }
  }

  async function messagePartner(partnerId: string) {
    const supabase = createClient();
    const { data: convId } = await supabase.rpc("get_or_create_dm", {
      other_user_id: partnerId,
    });
    if (convId) router.push(`/messages?c=${convId}`);
  }

  const incoming = relations.filter(
    (r) => r.status === "pending" && r.addressee_id === user?.id
  );
  const outgoing = relations.filter(
    (r) => r.status === "pending" && r.requester_id === user?.id
  );
  const accepted = relations.filter((r) => r.status === "accepted");

  const relatedUserIds = new Set(
    relations.map((r) => (r.requester_id === user?.id ? r.addressee_id : r.requester_id))
  );

  const discoverUsers = members.filter((m) => {
    if (m.id === user?.id || relatedUserIds.has(m.id)) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (
      m.display_name.toLowerCase().includes(q) ||
      m.username.toLowerCase().includes(q)
    );
  });

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 shadow-sm dark:shadow-none">
          <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
            <UserPlus className="h-5 w-5 text-indigo-500" />
            Meme Partners
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Add Meme Partners to unlock direct 1-on-1 messaging!
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-indigo-500" />
          </div>
        ) : (
          <>
            {/* Incoming Requests */}
            {incoming.length > 0 && (
              <div className="rounded-2xl border border-indigo-500/30 bg-white dark:bg-[#11192c] p-4 space-y-2.5 shadow-sm dark:shadow-none">
                <h2 className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                  Incoming Requests ({incoming.length})
                </h2>
                {incoming.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-2 py-1.5"
                  >
                    <Link
                      href={`/u/${req.requester?.username}`}
                      className="flex items-center gap-2.5 min-w-0"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                        {getInitials(req.requester?.display_name)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                          {req.requester?.display_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          @{req.requester?.username}
                        </p>
                      </div>
                    </Link>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => acceptRequest(req.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 cursor-pointer"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        Accept
                      </button>
                      <button
                        type="button"
                        disabled={busyId === req.id}
                        onClick={() => removeRelation(req.id)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-500 hover:text-rose-500 cursor-pointer"
                      >
                        <UserX className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Accepted Meme Partners */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 space-y-2.5 shadow-sm dark:shadow-none">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Your Meme Partners ({accepted.length})
              </h2>
              {accepted.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  No Meme Partners yet—add someone below!
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                  {accepted.map((rel) => {
                    const peer =
                      rel.requester_id === user?.id ? rel.addressee : rel.requester;
                    if (!peer) return null;
                    return (
                      <div
                        key={rel.id}
                        className="flex items-center justify-between gap-2 py-2.5"
                      >
                        <Link
                          href={`/u/${peer.username}`}
                          className="flex items-center gap-2.5 min-w-0"
                        >
                          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                            {getInitials(peer.display_name)}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                              {peer.display_name}
                            </p>
                            <p className="text-[11px] text-slate-500">@{peer.username}</p>
                          </div>
                        </Link>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => messagePartner(peer.id)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-600/20 px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-600/30 cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Message
                          </button>
                          <button
                            type="button"
                            disabled={busyId === rel.id}
                            onClick={() => removeRelation(rel.id)}
                            title="Remove Meme Partner"
                            className="rounded-lg p-1.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                          >
                            <UserX className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Sent Pending Requests */}
            {outgoing.length > 0 && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 space-y-2 shadow-sm dark:shadow-none">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Sent Requests ({outgoing.length})
                </h2>
                {outgoing.map((req) => (
                  <div
                    key={req.id}
                    className="flex items-center justify-between gap-2 py-1.5"
                  >
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-600 text-xs font-bold text-white">
                        {getInitials(req.addressee?.display_name)}
                      </div>
                      <div>
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {req.addressee?.display_name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          @{req.addressee?.username}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeRelation(req.id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs text-slate-600 dark:text-slate-400 hover:text-rose-500 cursor-pointer"
                    >
                      <Clock className="h-3 w-3" />
                      Cancel
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Discover People */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 space-y-3 shadow-sm dark:shadow-none">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Add Meme Partners
              </h2>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search people by name or @username..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 py-1.5 pl-8 pr-3 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {discoverUsers.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-500">
                  No new people to add right now.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                  {discoverUsers.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <Link
                        href={`/u/${m.username}`}
                        className="flex items-center gap-2.5 min-w-0"
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-700 text-xs font-bold text-white">
                          {getInitials(m.display_name)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900 dark:text-white">
                            {m.display_name}
                          </p>
                          <p className="text-[11px] text-slate-500">@{m.username}</p>
                        </div>
                      </Link>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => sendPartnerRequest(m.id)}
                        className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Add Partner
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
