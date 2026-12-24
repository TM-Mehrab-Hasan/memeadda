"use client";

import React, { useEffect, useState } from "react";
import { Shield, Save, KeyRound, Check, Users, UserMinus, Crown } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/components/AuthProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils";
import type { Profile } from "@/types/database";

export default function ProfilePage() {
  const { user, profile, members, refreshProfile } = useAuth();
  const [displayName, setDisplayName] = useState("");
  const [bio, setBio] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  // Admin invite code & member management
  const [inviteCode, setInviteCode] = useState("");
  const [savingCode, setSavingCode] = useState(false);
  const [codeSaved, setCodeSaved] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name || "");
      setBio(profile.bio || "");
    }
  }, [profile]);

  useEffect(() => {
    if (profile?.role !== "admin") return;
    const supabase = createClient();
    supabase
      .from("group_settings")
      .select("value")
      .eq("key", "invite_code")
      .maybeSingle()
      .then(({ data }) => {
        if (data?.value) setInviteCode(data.value);
      });
  }, [profile?.role]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setSaved(false);
    try {
      const supabase = createClient();
      await supabase
        .from("profiles")
        .update({ display_name: displayName.trim(), bio: bio.trim() })
        .eq("id", user.id);
      await refreshProfile();
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveInviteCode(e: React.FormEvent) {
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

  async function toggleAdminRole(member: Profile) {
    if (member.id === user?.id) return;
    setBusyMemberId(member.id);
    try {
      const supabase = createClient();
      const nextRole = member.role === "admin" ? "member" : "admin";
      await supabase.from("profiles").update({ role: nextRole }).eq("id", member.id);
      await refreshProfile();
    } finally {
      setBusyMemberId(null);
    }
  }

  async function removeMember(member: Profile) {
    if (member.id === user?.id) return;
    if (!window.confirm(`Remove ${member.display_name} from MemeAdda?`)) return;
    setBusyMemberId(member.id);
    try {
      const supabase = createClient();
      await supabase
        .from("profiles")
        .update({ is_member: false, role: "member" })
        .eq("id", member.id);
      await refreshProfile();
    } finally {
      setBusyMemberId(null);
    }
  }

  return (
    <AppShell>
      <div className="space-y-5">
        <form
          onSubmit={handleSaveProfile}
          className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-5 space-y-4 shadow-sm dark:shadow-none"
        >
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Your Profile</h1>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Display Name
            </label>
            <input
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
              Bio
            </label>
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Certified meme connoisseur..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
          >
            {saved ? <Check className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saved ? "Saved!" : saving ? "Saving..." : "Save Profile"}
          </button>
        </form>

        {profile?.role === "admin" && (
          <>
            <form
              onSubmit={handleSaveInviteCode}
              className="rounded-2xl border border-amber-500/40 bg-white dark:bg-[#11192c] p-5 space-y-3 shadow-sm dark:shadow-none"
            >
              <div className="flex items-center gap-2 text-amber-600 dark:text-amber-300">
                <Shield className="h-4 w-4" />
                <h2 className="text-sm font-bold">Admin: Group Invite Code</h2>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Share this code with your squad so they can unlock Private Memes, Group Chat,
                and DMs. Change it anytime to rotate access.
              </p>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <KeyRound className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400 dark:text-slate-500" />
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 py-2 pl-9 pr-3 text-sm font-mono uppercase text-amber-700 dark:text-amber-200 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingCode}
                  className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
                >
                  {codeSaved ? "Updated!" : savingCode ? "..." : "Update Code"}
                </button>
              </div>
            </form>

            {/* Admin Member Management */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-5 space-y-3 shadow-sm dark:shadow-none">
              <div className="flex items-center gap-2 text-slate-900 dark:text-white">
                <Users className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
                <h2 className="text-sm font-bold">
                  Admin: Squad Members ({members.length})
                </h2>
              </div>

              <div className="divide-y divide-slate-200 dark:divide-slate-800/70">
                {members.map((m) => (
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
                          disabled={busyMemberId === m.id}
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
                          disabled={busyMemberId === m.id}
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
          </>
        )}
      </div>
    </AppShell>
  );
}
