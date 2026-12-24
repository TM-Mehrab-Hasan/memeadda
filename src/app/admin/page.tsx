"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Shield,
  KeyRound,
  Users,
  UserCheck,
  UserMinus,
  Crown,
  Copy,
  Check,
  Shuffle,
  Lock,
  Loader2,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils";
import type { Profile } from "@/types/database";

export default function AdminPage() {
  const { user, profile, loading: authLoading, refreshProfile } = useAuth();

  const [allProfiles, setAllProfiles] = useState<Profile[]>([]);
  const [stats, setStats] = useState({ totalPosts: 0, publicPosts: 0, privatePosts: 0 });
  const [inviteCode, setInviteCode] = useState("");
  const [savingCode, setSavingCode] = useState(false);
  const [codeSaved, setCodeSaved] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(true);

  const loadAdminData = useCallback(async () => {
    if (profile?.role !== "admin") {
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const supabase = createClient();
    const [{ data: codeRow }, { data: profilesData }, { data: postsData }] =
      await Promise.all([
        supabase
          .from("group_settings")
          .select("value")
          .eq("key", "invite_code")
          .maybeSingle(),
        supabase.from("profiles").select("*").order("created_at", { ascending: false }),
        supabase.from("posts").select("id, visibility"),
      ]);

    if (codeRow?.value) setInviteCode(codeRow.value);
    setAllProfiles((profilesData as Profile[]) || []);

    const posts = (postsData as Array<{ id: string; visibility: string }>) || [];
    setStats({
      totalPosts: posts.length,
      publicPosts: posts.filter((p) => p.visibility === "public").length,
      privatePosts: posts.filter((p) => p.visibility === "private").length,
    });
    setLoadingData(false);
  }, [profile?.role]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData]);

  function generateRandomCode() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let rand = "ADDA-";
    for (let i = 0; i < 6; i++) {
      rand += chars[Math.floor(Math.random() * chars.length)];
    }
    setInviteCode(rand);
  }

  async function handleSaveCode(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteCode.trim()) return;
    setSavingCode(true);
    setCodeSaved(false);
    try {
      const supabase = createClient();
      await supabase
        .from("group_settings")
        .upsert({ key: "invite_code", value: inviteCode.trim().toUpperCase() });
      setCodeSaved(true);
      setTimeout(() => setCodeSaved(false), 2000);
    } finally {
      setSavingCode(false);
    }
  }

  async function copyCode() {
    if (!inviteCode) return;
    await navigator.clipboard.writeText(inviteCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  }

  async function approveUser(member: Profile) {
    setBusyId(member.id);
    try {
      const supabase = createClient();
      await supabase
        .from("profiles")
        .update({ is_member: true })
        .eq("id", member.id);
      await Promise.all([loadAdminData(), refreshProfile()]);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleAdminRole(member: Profile) {
    if (member.id === user?.id) return;
    setBusyId(member.id);
    try {
      const supabase = createClient();
      const nextRole = member.role === "admin" ? "member" : "admin";
      await supabase.from("profiles").update({ role: nextRole }).eq("id", member.id);
      await Promise.all([loadAdminData(), refreshProfile()]);
    } finally {
      setBusyId(null);
    }
  }

  async function removeMember(member: Profile) {
    if (member.id === user?.id) return;
    if (!window.confirm(`Remove ${member.display_name} from MemeAdda?`)) return;
    setBusyId(member.id);
    try {
      const supabase = createClient();
      await supabase
        .from("profiles")
        .update({ is_member: false, role: "member" })
        .eq("id", member.id);
      await Promise.all([loadAdminData(), refreshProfile()]);
    } finally {
      setBusyId(null);
    }
  }

  const verifiedMembers = allProfiles.filter((p) => p.is_member);
  const pendingUsers = allProfiles.filter((p) => !p.is_member);

  return (
    <AppShell>
      {authLoading || loadingData ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-indigo-500" />
        </div>
      ) : profile?.role !== "admin" ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-10 text-center shadow-sm dark:shadow-none">
          <Lock className="mx-auto mb-3 h-8 w-8 text-rose-500" />
          <h1 className="text-base font-bold text-slate-900 dark:text-white">
            Admin Access Only
          </h1>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            This panel is restricted to MemeAdda administrators.
          </p>
          <Link
            href="/"
            className="mt-4 inline-block rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            Back to Feed
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div>
              <h1 className="flex items-center gap-2 text-lg font-bold text-slate-900 dark:text-white">
                <Shield className="h-5 w-5 text-amber-500 dark:text-amber-400" />
                MemeAdda Admin Panel
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Only visible to Admins. Manage invite codes, approvals, and members.
              </p>
            </div>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              { label: "Members", value: verifiedMembers.length },
              { label: "Pending", value: pendingUsers.length },
              { label: "Private Memes", value: stats.privatePosts },
              { label: "Public Memes", value: stats.publicPosts },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-3.5 text-center shadow-sm dark:shadow-none"
              >
                <p className="text-xl font-bold text-slate-900 dark:text-white">
                  {item.value}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {item.label}
                </p>
              </div>
            ))}
          </div>

          {/* Invite Code Manager */}
          <form
            onSubmit={handleSaveCode}
            className="rounded-2xl border border-amber-500/40 bg-white dark:bg-[#11192c] p-5 space-y-3 shadow-sm dark:shadow-none"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-300">
                <KeyRound className="h-4 w-4" />
                <h2 className="text-sm font-bold">Group Invite Code</h2>
              </div>
              <button
                type="button"
                onClick={generateRandomCode}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Shuffle className="h-3 w-3" />
                Generate
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Regular users who enter this code join as standard <strong>Members</strong>{" "}
              (never Admin). Change it anytime to revoke old invites.
            </p>
            <div className="flex flex-wrap gap-2">
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                className="flex-1 min-w-[160px] rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm font-mono uppercase text-amber-700 dark:text-amber-200 focus:border-amber-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={copyCode}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCode ? "Copied" : "Copy"}
              </button>
              <button
                type="submit"
                disabled={savingCode}
                className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                {codeSaved ? "Saved!" : savingCode ? "..." : "Save Code"}
              </button>
            </div>
          </form>

          {/* Pending Approvals */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-5 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <UserCheck className="h-4 w-4 text-emerald-500" />
              <h2 className="text-sm font-bold">
                Pending Signups ({pendingUsers.length})
              </h2>
            </div>

            {pendingUsers.length === 0 ? (
              <p className="text-xs text-slate-500">
                No users waiting for approval right now.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {pendingUsers.map((u) => (
                  <div
                    key={u.id}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-600 text-xs font-bold text-white">
                        {getInitials(u.display_name)}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                          {u.display_name}
                        </p>
                        <p className="truncate text-[11px] text-slate-500">@{u.username}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busyId === u.id}
                      onClick={() => approveUser(u)}
                      className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                    >
                      {busyId === u.id ? "..." : "Approve"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Verified Squad Members */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-5 space-y-3 shadow-sm dark:shadow-none">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white">
              <Users className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
              <h2 className="text-sm font-bold">
                Verified Squad Members ({verifiedMembers.length})
              </h2>
            </div>

            <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
              {verifiedMembers.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between gap-2 py-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                      {getInitials(m.display_name)}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-slate-900 dark:text-white">
                        {m.display_name}
                        {m.role === "admin" && (
                          <span className="ml-1.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-600 dark:text-amber-300">
                            Admin
                          </span>
                        )}
                      </p>
                      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                        @{m.username}
                      </p>
                    </div>
                  </div>

                  {m.id !== user?.id && (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => toggleAdminRole(m)}
                        title={
                          m.role === "admin" ? "Demote to member" : "Promote to admin"
                        }
                        className="rounded-lg bg-slate-100 dark:bg-slate-800 p-1.5 text-slate-600 hover:text-amber-600 dark:text-slate-300 dark:hover:text-amber-300 transition cursor-pointer"
                      >
                        <Crown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busyId === m.id}
                        onClick={() => removeMember(m)}
                        title="Remove from group"
                        className="rounded-lg bg-slate-100 dark:bg-slate-800 p-1.5 text-slate-600 hover:text-rose-600 dark:text-slate-300 dark:hover:text-rose-400 transition cursor-pointer"
                      >
                        <UserMinus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
