"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  MessageSquare,
  Send,
  Trophy,
  Bookmark,
  User as UserIcon,
  LogOut,
  LogIn,
  KeyRound,
  Shield,
  Sparkles,
  Sun,
  Moon,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { useTheme } from "@/components/ThemeProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials } from "@/lib/utils";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, profile, members, onlineUserIds, configured, refreshProfile, signOut } =
    useAuth();
  const { theme, toggleTheme } = useTheme();

  const [inviteCode, setInviteCode] = useState("");
  const [joinError, setJoinError] = useState("");
  const [joining, setJoining] = useState(false);

  const navItems = [
    { href: "/", label: "Meme Feed", icon: Home, memberOnly: false },
    { href: "/chat", label: "Group Chat", icon: MessageSquare, memberOnly: true },
    { href: "/messages", label: "Messages", icon: Send, memberOnly: true },
    { href: "/leaderboard", label: "Leaderboard", icon: Trophy, memberOnly: false },
    { href: "/bookmarks", label: "Saved", icon: Bookmark, memberOnly: true },
    { href: "/profile", label: "Profile", icon: UserIcon, memberOnly: true },
    ...(profile?.role === "admin"
      ? [{ href: "/admin", label: "Admin Panel", icon: Shield, memberOnly: true }]
      : []),
  ];

  async function handleJoinWithCode(e: React.FormEvent) {
    e.preventDefault();
    setJoinError("");
    if (!inviteCode.trim()) return;
    setJoining(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("join_group_with_code", {
        code: inviteCode.trim(),
      });
      if (error) throw error;
      const result = data as { ok: boolean; error?: string };
      if (!result?.ok) {
        setJoinError(result?.error || "Invalid invite code");
      } else {
        setInviteCode("");
        await refreshProfile();
      }
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Could not join group");
    } finally {
      setJoining(false);
    }
  }

  async function openDirectMessage(otherUserId: string) {
    try {
      const supabase = createClient();
      const { data: convId, error } = await supabase.rpc("get_or_create_dm", {
        other_user_id: otherUserId,
      });
      if (error) throw error;
      router.push(`/messages?c=${convId}`);
    } catch {
      router.push("/messages");
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-[#0b1120] dark:text-slate-100 pb-16 lg:pb-0 transition-colors">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800/80 bg-white/90 dark:bg-[#0b1120]/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4">
          <Link href="/" className="flex items-center gap-2.5 group">
            <img
              src="/logo.jpg"
              alt="MemeAdda"
              className="h-9 w-9 rounded-xl object-cover ring-1 ring-indigo-500/40 group-hover:ring-indigo-400 transition"
            />
            <div className="flex flex-col">
              <span className="text-base font-bold tracking-tight bg-gradient-to-r from-indigo-600 via-violet-600 to-amber-500 dark:from-indigo-400 dark:via-violet-300 dark:to-amber-300 bg-clip-text text-transparent">
                MemeAdda
              </span>
              <span className="text-[10px] text-slate-500 dark:text-slate-400 -mt-1 hidden sm:block">
                Memes • Group Chat • DMs
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Light / Dark Mode Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
              aria-label="Toggle color theme"
              className="rounded-xl p-2 text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 transition cursor-pointer"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-indigo-600" />
              )}
            </button>

            {profile?.role === "admin" && (
              <Link
                href="/admin"
                className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/25 transition"
              >
                <Shield className="h-3 w-3" />
                Admin
              </Link>
            )}

            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/profile"
                  className="flex items-center gap-2 rounded-full bg-slate-200/80 dark:bg-slate-800/70 py-1 pl-1 pr-3 text-sm hover:bg-slate-200 dark:hover:bg-slate-800 transition"
                >
                  <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">
                    {getInitials(profile?.display_name || user.email)}
                  </div>
                  <span className="max-w-[110px] truncate text-xs font-medium text-slate-800 dark:text-slate-200 hidden sm:inline">
                    {profile?.display_name || "Memer"}
                  </span>
                </Link>
                <button
                  onClick={() => signOut()}
                  title="Sign out"
                  className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 transition cursor-pointer"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <Link
                href="/auth"
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 transition"
              >
                <LogIn className="h-4 w-4" />
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Setup Banner if Supabase isn't configured yet */}
      {!configured && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-center text-xs text-amber-800 dark:text-amber-200">
          <strong>Setup Needed:</strong> Complete your environment configuration in{" "}
          <code className="rounded bg-slate-200 dark:bg-slate-900 px-1.5 py-0.5">.env.local</code>{" "}
          to enable login, uploads, and live chat.
        </div>
      )}

      {/* Invite Code Gate Banner for signed-in users who haven't joined the group yet */}
      {configured && user && profile && !profile.is_member && (
        <div className="border-b border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/50 px-4 py-3">
          <form
            onSubmit={handleJoinWithCode}
            className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-center gap-2 text-sm text-indigo-900 dark:text-indigo-200">
              <KeyRound className="h-4 w-4 text-amber-500 dark:text-amber-400 shrink-0" />
              <span>
                Enter your <strong>MemeAdda Invite Code</strong> (or ask an admin to approve you):
              </span>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => setInviteCode(e.target.value)}
                placeholder="Enter invite code"
                className="w-40 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={joining}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
              >
                {joining ? "Joining..." : "Unlock"}
              </button>
            </div>
            {joinError && <p className="w-full text-xs text-rose-500 dark:text-rose-400">{joinError}</p>}
          </form>
        </div>
      )}

      {/* Main 3-Column Facebook-Mini Layout */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 pt-5 lg:grid-cols-12">
        {/* Left Navigation Sidebar (Desktop) */}
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-20 space-y-3">
            <nav className="space-y-1 rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-2.5 shadow-sm dark:shadow-none">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active =
                  item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
                const locked = item.memberOnly && !profile?.is_member;

                return (
                  <Link
                    key={item.href}
                    href={locked ? "/auth" : item.href}
                    className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
                      active
                        ? "bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200 dark:bg-indigo-600/20 dark:text-indigo-300 dark:ring-indigo-500/30"
                        : "text-slate-700 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800/60 dark:hover:text-white"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </span>
                    {locked && (
                      <span className="text-[10px] uppercase tracking-wider text-slate-400 dark:text-slate-500">
                        Members
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 text-xs text-slate-600 dark:text-slate-400 shadow-sm dark:shadow-none">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-200 mb-1">
                <Sparkles className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
                Public &amp; Private Sharing
              </div>
              <p className="leading-relaxed">
                Keep inside jokes <strong>Private</strong> for the squad, or flip any banger to{" "}
                <strong>Public</strong> to share a link anywhere.
              </p>
            </div>
          </div>
        </aside>

        {/* Center Main Content */}
        <main className="lg:col-span-6 min-w-0">{children}</main>

        {/* Right Sidebar: Online Squad Members (Desktop) */}
        <aside className="hidden lg:col-span-3 lg:block">
          <div className="sticky top-20 space-y-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11192c] p-4 shadow-sm dark:shadow-none">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Squad Members
                </h2>
                <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
                  {onlineUserIds.size} online
                </span>
              </div>

              {!profile?.is_member ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Sign in with your Group Invite Code to see who&apos;s online and start 1-on-1
                  DMs.
                </p>
              ) : members.length === 0 ? (
                <p className="text-xs text-slate-500">No members yet.</p>
              ) : (
                <ul className="space-y-1.5 max-h-[60vh] overflow-y-auto pr-1">
                  {members.map((member) => {
                    const isOnline = onlineUserIds.has(member.id);
                    const isMe = member.id === user?.id;
                    return (
                      <li key={member.id}>
                        <button
                          onClick={() =>
                            isMe ? router.push("/profile") : openDirectMessage(member.id)
                          }
                          className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800/70 transition cursor-pointer"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="relative shrink-0">
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-600/90 dark:bg-slate-700 text-xs font-bold text-white">
                                {getInitials(member.display_name)}
                              </div>
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-[#11192c] ${
                                  isOnline ? "bg-emerald-500 dark:bg-emerald-400" : "bg-slate-400 dark:bg-slate-600"
                                }`}
                              />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">
                                {member.display_name}
                                {isMe && (
                                  <span className="ml-1 text-xs text-slate-400 dark:text-slate-500">
                                    (You)
                                  </span>
                                )}
                              </p>
                              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                                @{member.username}
                              </p>
                            </div>
                          </div>
                          {!isMe && (
                            <Send className="h-3.5 w-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 flex items-center justify-around border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-[#0b1120]/95 px-2 py-2 backdrop-blur-md lg:hidden">
        {navItems.slice(0, 5).map((item) => {
          const Icon = item.icon;
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const locked = item.memberOnly && !profile?.is_member;
          return (
            <Link
              key={item.href}
              href={locked ? "/auth" : item.href}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-3 py-1 text-[11px] font-medium transition ${
                active
                  ? "text-indigo-600 dark:text-indigo-400"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{item.label.split(" ")[0]}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
