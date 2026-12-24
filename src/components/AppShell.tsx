"use client";

import React, { useState, useRef, useEffect } from "react";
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
  Shield,
  Sun,
  Moon,
  Bell,
  Users,
  UserPlus,
  CheckCheck,
  X,
} from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { useTheme } from "@/components/ThemeProvider";
import { createClient } from "@/lib/supabase/client";
import { getInitials, timeAgo } from "@/lib/utils";
import type { NotificationItem, Profile } from "@/types/database";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    profile,
    members,
    partnerIds,
    onlineUserIds,
    notifications,
    unreadNotificationsCount,
    unreadMessagesCount,
    toasts,
    dismissToast,
    markAllNotificationsRead,
    configured,
    signOut,
  } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  // Message Request modal when clicking a non-partner member in sidebar
  const [msgReqTarget, setMsgReqTarget] = useState<Profile | null>(null);
  const [msgReqText, setMsgReqText] = useState("");
  const [sendingReq, setSendingReq] = useState(false);
  const [reqFeedback, setReqFeedback] = useState("");

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const navItems = [
    { href: "/", label: "Meme Feed", icon: Home, memberOnly: false },
    { href: "/groups", label: "Groups", icon: Users, memberOnly: true },
    { href: "/partners", label: "Meme Partners", icon: UserPlus, memberOnly: true },
    { href: "/chat", label: "Lounge Chat", icon: MessageSquare, memberOnly: true },
    {
      href: "/messages",
      label: unreadMessagesCount > 0 ? `Messages (${unreadMessagesCount})` : "Messages",
      shortLabel: unreadMessagesCount > 0 ? `DMs (${unreadMessagesCount})` : "DMs",
      icon: Send,
      memberOnly: true,
    },
    { href: "/leaderboard", label: "Leaderboard", icon: Trophy, memberOnly: false },
    { href: "/bookmarks", label: "Saved", icon: Bookmark, memberOnly: true },
    {
      href: profile?.username ? `/u/${profile.username}` : "/profile",
      label: "Profile",
      icon: UserIcon,
      memberOnly: true,
    },
    ...(profile?.role === "admin"
      ? [{ href: "/admin", label: "Admin Panel", icon: Shield, memberOnly: true }]
      : []),
  ];

  async function handleMemberClick(member: Profile) {
    if (member.id === user?.id) {
      router.push(profile?.username ? `/u/${profile.username}` : "/profile");
      return;
    }

    if (partnerIds.has(member.id)) {
      try {
        const supabase = createClient();
        const { data: convId, error } = await supabase.rpc("get_or_create_dm", {
          other_user_id: member.id,
        });
        if (!error && convId) {
          router.push(`/messages?c=${convId}`);
          return;
        }
      } catch {
        // fallback below
      }
    }

    // Not a Meme Partner yet -> Messenger-style Message Request prompt!
    setMsgReqTarget(member);
    setMsgReqText("");
    setReqFeedback("");
  }

  async function sendMessageRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!user || !msgReqTarget) return;
    setSendingReq(true);
    setReqFeedback("");
    try {
      const supabase = createClient();
      const { error } = await supabase.from("message_requests").upsert(
        {
          sender_id: user.id,
          recipient_id: msgReqTarget.id,
          preview_text: msgReqText.trim() || "Hey! I'd like to message you on MemeAdda.",
          status: "pending",
        },
        { onConflict: "sender_id,recipient_id" }
      );
      if (error) throw error;
      setReqFeedback("Message request sent! They will get a notification.");
      setTimeout(() => {
        setMsgReqTarget(null);
        setReqFeedback("");
      }, 1600);
    } catch (err) {
      setReqFeedback(err instanceof Error ? err.message : "Could not send request");
    } finally {
      setSendingReq(false);
    }
  }

  function notificationHref(n: NotificationItem): string {
    if (n.post_id) return `/m/${n.post_id}`;
    if (n.type === "message_request") return "/messages";
    if (n.type === "partner_request" || n.type === "partner_accepted") return "/partners";
    if (n.group_id) return `/groups?g=${n.group_id}`;
    return "/";
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 dark:bg-[#0b1120] dark:text-slate-100 pb-16 lg:pb-0 transition-colors">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#0b1120] shadow-xs">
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
                Memes • Groups • Partners • DMs
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-2.5">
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

            {/* Notification Bell */}
            {user && (
              <div className="relative" ref={bellRef}>
                <button
                  type="button"
                  onClick={() => setBellOpen(!bellOpen)}
                  title="Notifications"
                  className="relative rounded-xl p-2 text-slate-600 hover:bg-slate-200/70 dark:text-slate-300 dark:hover:bg-slate-800 transition cursor-pointer"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotificationsCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">
                      {unreadNotificationsCount > 9 ? "9+" : unreadNotificationsCount}
                    </span>
                  )}
                </button>

                {bellOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] shadow-2xl z-50">
                    <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-4 py-2.5">
                      <span className="text-xs font-bold text-slate-900 dark:text-white">
                        Notifications
                      </span>
                      {unreadNotificationsCount > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotificationsRead}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline cursor-pointer"
                        >
                          <CheckCheck className="h-3.5 w-3.5" />
                          Mark all read
                        </button>
                      )}
                    </div>

                    <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
                      {notifications.length === 0 ? (
                        <p className="py-8 text-center text-xs text-slate-500">
                          No notifications yet.
                        </p>
                      ) : (
                        notifications.map((n) => (
                          <Link
                            key={n.id}
                            href={notificationHref(n)}
                            onClick={() => setBellOpen(false)}
                            className={`flex items-start gap-2.5 px-4 py-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-800/60 transition ${
                              !n.is_read ? "bg-indigo-50/50 dark:bg-indigo-950/30" : ""
                            }`}
                          >
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">
                              {getInitials(n.actor?.display_name)}
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-slate-800 dark:text-slate-200 leading-snug">
                                <span className="font-semibold">
                                  {n.actor?.display_name || "Someone"}
                                </span>{" "}
                                {n.message}
                              </p>
                              <p className="mt-0.5 text-[10px] text-slate-400">
                                {timeAgo(n.created_at)}
                              </p>
                            </div>
                            {!n.is_read && (
                              <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                            )}
                          </Link>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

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
                  href={profile?.username ? `/u/${profile.username}` : "/profile"}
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

      {!configured && (
        <div className="border-b border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-center text-xs text-amber-800 dark:text-amber-200">
          <strong>Setup Needed:</strong> Complete your environment configuration in{" "}
          <code className="rounded bg-slate-200 dark:bg-slate-900 px-1.5 py-0.5">.env.local</code>.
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
                const locked = item.memberOnly && !user;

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
                        Sign In
                      </span>
                    )}
                  </Link>
                );
              })}
            </nav>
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
                  People
                </h2>
                <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
                  {onlineUserIds.size} online
                </span>
              </div>

              {!user ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Sign in to add Meme Partners, see who&apos;s online, and message friends.
                </p>
              ) : members.length === 0 ? (
                <p className="text-xs text-slate-500">No users yet.</p>
              ) : (
                <ul className="space-y-1.5 max-h-[65vh] overflow-y-auto pr-1">
                  {members.map((member) => {
                    const isOnline = onlineUserIds.has(member.id);
                    const isMe = member.id === user?.id;
                    const isPartner = partnerIds.has(member.id);
                    return (
                      <li key={member.id} className="flex items-center justify-between gap-1 rounded-xl px-2 py-1.5 hover:bg-slate-100 dark:hover:bg-slate-800/70 transition">
                        <Link
                          href={`/u/${member.username}`}
                          className="flex items-center gap-2.5 min-w-0 flex-1"
                        >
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
                            <p className="truncate text-xs font-semibold text-slate-800 dark:text-slate-200">
                              {member.display_name}
                              {isMe && (
                                <span className="ml-1 font-normal text-slate-400">(You)</span>
                              )}
                            </p>
                            <p className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                              {isPartner ? "Meme Partner" : `@${member.username}`}
                            </p>
                          </div>
                        </Link>
                        {!isMe && (
                          <button
                            type="button"
                            onClick={() => handleMemberClick(member)}
                            title={
                              isPartner
                                ? `Message ${member.display_name}`
                                : `Send message request to ${member.display_name}`
                            }
                            className={`rounded-lg p-1.5 transition cursor-pointer ${
                              isPartner
                                ? "text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/60"
                                : "text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700"
                            }`}
                          >
                            <Send className="h-3.5 w-3.5" />
                          </button>
                        )}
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
          const locked = item.memberOnly && !user;
          return (
            <Link
              key={item.href}
              href={locked ? "/auth" : item.href}
              className={`flex flex-col items-center gap-0.5 rounded-xl px-2 py-1 text-[10px] font-medium transition ${
                active
                  ? "text-indigo-600 dark:text-indigo-400"
                  : "text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{"shortLabel" in item && item.shortLabel ? item.shortLabel : item.label.split(" ")[0]}</span>
            </Link>
          );
        })}
      </nav>

      {/* Live Toast Notification Alerts */}
      {toasts.length > 0 && (
        <div className="fixed bottom-20 right-4 z-50 flex flex-col gap-2 lg:bottom-5 max-w-xs w-full">
          {toasts.map((t) => (
            <div
              key={t.id}
              className="flex items-start justify-between gap-2 rounded-2xl border border-indigo-500/30 bg-white dark:bg-[#11192c] p-3.5 shadow-xl"
            >
              <Link
                href={t.href || "/"}
                onClick={() => dismissToast(t.id)}
                className="min-w-0 flex-1"
              >
                <p className="text-xs font-bold text-indigo-600 dark:text-indigo-400">
                  {t.title}
                </p>
                <p className="mt-0.5 text-xs text-slate-700 dark:text-slate-200 line-clamp-2">
                  {t.body}
                </p>
              </Link>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Messenger-style Message Request Modal (for non-partners) */}
      {msgReqTarget && (
        <div
          onClick={() => setMsgReqTarget(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
        >
          <form
            onSubmit={sendMessageRequest}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#11192c] p-5 shadow-2xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Send Message Request
              </h3>
              <button
                type="button"
                onClick={() => setMsgReqTarget(null)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              You and <strong>{msgReqTarget.display_name}</strong> aren&apos;t Meme Partners yet.
              Send a message request—they&apos;ll get a notification and can accept to start chatting!
            </p>
            <textarea
              rows={2}
              value={msgReqText}
              onChange={(e) => setMsgReqText(e.target.value)}
              placeholder={`Say hi to ${msgReqTarget.display_name}...`}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs text-slate-900 dark:text-white focus:border-indigo-500 focus:outline-none"
            />
            {reqFeedback && (
              <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                {reqFeedback}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Link
                href={`/u/${msgReqTarget.username}`}
                onClick={() => setMsgReqTarget(null)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                View Profile
              </Link>
              <button
                type="submit"
                disabled={sendingReq}
                className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50 cursor-pointer"
              >
                {sendingReq ? "Sending..." : "Send Request"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
