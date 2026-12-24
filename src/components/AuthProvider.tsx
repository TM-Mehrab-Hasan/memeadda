"use client";

import React, {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
} from "react";
import type { User } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Group, NotificationItem, Profile } from "@/types/database";

export interface LiveToast {
  id: string;
  title: string;
  body: string;
  href?: string;
}

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  configured: boolean;
  onlineUserIds: Set<string>;
  members: Profile[];
  sortedPartners: Profile[];
  myGroups: Group[];
  partnerIds: Set<string>;
  notifications: NotificationItem[];
  unreadNotificationsCount: number;
  unreadMessagesCount: number;
  toasts: LiveToast[];
  dismissToast: (id: string) => void;
  refreshProfile: () => Promise<void>;
  refreshGroups: () => Promise<void>;
  refreshPartners: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
  refreshUnreadMessages: () => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  loading: true,
  configured: false,
  onlineUserIds: new Set(),
  members: [],
  sortedPartners: [],
  myGroups: [],
  partnerIds: new Set(),
  notifications: [],
  unreadNotificationsCount: 0,
  unreadMessagesCount: 0,
  toasts: [],
  dismissToast: () => {},
  refreshProfile: async () => {},
  refreshGroups: async () => {},
  refreshPartners: async () => {},
  refreshNotifications: async () => {},
  refreshUnreadMessages: async () => {},
  markAllNotificationsRead: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isSupabaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [members, setMembers] = useState<Profile[]>([]);
  const [sortedPartners, setSortedPartners] = useState<Profile[]>([]);
  const [myGroups, setMyGroups] = useState<Group[]>([]);
  const [partnerIds, setPartnerIds] = useState<Set<string>>(new Set());
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [toasts, setToasts] = useState<LiveToast[]>([]);
  const [loading, setLoading] = useState(true);

  const ensuredFolderForRef = useRef<string | null>(null);

  const pushToast = useCallback((toast: Omit<LiveToast, "id">) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const refreshGroups = useCallback(async () => {
    if (!configured) return;
    const supabase = createClient();
    const {
      data: { user: u },
    } = await supabase.auth.getUser();
    if (!u) {
      setMyGroups([]);
      return;
    }
    const { data } = await supabase
      .from("groups")
      .select("*")
      .order("created_at", { ascending: false });
    setMyGroups((data as Group[]) || []);
  }, [configured]);

  const refreshPartners = useCallback(async () => {
    if (!configured) return;
    const supabase = createClient();
    const {
      data: { user: u },
    } = await supabase.auth.getUser();
    if (!u) {
      setPartnerIds(new Set());
      return;
    }
    const { data } = await supabase
      .from("meme_partners")
      .select("requester_id, addressee_id")
      .eq("status", "accepted")
      .or(`requester_id.eq.${u.id},addressee_id.eq.${u.id}`);

    const set = new Set<string>();
    for (const row of (data as Array<{ requester_id: string; addressee_id: string }>) || []) {
      set.add(row.requester_id === u.id ? row.addressee_id : row.requester_id);
    }
    setPartnerIds(set);

    if (set.size === 0) {
      setSortedPartners([]);
      return;
    }

    const partnerList = Array.from(set);
    // Compute recent activity score per partner from recent posts + recent chat messages
    const [{ data: partnerProfiles }, { data: recentPosts }, { data: recentMsgs }] =
      await Promise.all([
        supabase.from("profiles").select("*").in("id", partnerList),
        supabase
          .from("posts")
          .select("author_id, created_at")
          .in("author_id", partnerList)
          .order("created_at", { ascending: false })
          .limit(60),
        supabase
          .from("messages")
          .select("sender_id, created_at")
          .in("sender_id", partnerList)
          .order("created_at", { ascending: false })
          .limit(60),
      ]);

    const latestActivity = new Map<string, number>();
    for (const p of (recentPosts as Array<{ author_id: string; created_at: string }>) || []) {
      const ts = new Date(p.created_at).getTime();
      if (ts > (latestActivity.get(p.author_id) || 0)) {
        latestActivity.set(p.author_id, ts);
      }
    }
    for (const m of (recentMsgs as Array<{ sender_id: string; created_at: string }>) || []) {
      const ts = new Date(m.created_at).getTime();
      if (ts > (latestActivity.get(m.sender_id) || 0)) {
        latestActivity.set(m.sender_id, ts);
      }
    }

    const sorted = ((partnerProfiles as Profile[]) || []).sort((a, b) => {
      const diff = (latestActivity.get(b.id) || 0) - (latestActivity.get(a.id) || 0);
      if (diff !== 0) return diff;
      return a.display_name.localeCompare(b.display_name);
    });
    setSortedPartners(sorted);
  }, [configured]);

  const refreshNotifications = useCallback(async () => {
    if (!configured) return;
    const supabase = createClient();
    const {
      data: { user: u },
    } = await supabase.auth.getUser();
    if (!u) {
      setNotifications([]);
      return;
    }
    const { data } = await supabase
      .from("notifications")
      .select("*, actor:profiles!notifications_actor_id_fkey(id, username, display_name, avatar_url)")
      .eq("user_id", u.id)
      .order("created_at", { ascending: false })
      .limit(30);
    setNotifications((data as unknown as NotificationItem[]) || []);
  }, [configured]);

  const refreshUnreadMessages = useCallback(async () => {
    if (!configured) return;
    const supabase = createClient();
    const {
      data: { user: u },
    } = await supabase.auth.getUser();
    if (!u) {
      setUnreadMessagesCount(0);
      return;
    }

    // 1. Count unread messages across user's DM conversations
    const { data: parts } = await supabase
      .from("conversation_participants")
      .select("conversation_id, last_read_at, conversation:conversations(type)")
      .eq("user_id", u.id);

    let totalUnread = 0;
    const dmParts = (
      (parts as unknown as Array<{
        conversation_id: string;
        last_read_at: string;
        conversation: { type: string } | null;
      }>) || []
    ).filter((p) => p.conversation?.type === "dm");

    if (dmParts.length > 0) {
      const counts = await Promise.all(
        dmParts.map(async (p) => {
          const { count } = await supabase
            .from("messages")
            .select("id", { count: "exact", head: true })
            .eq("conversation_id", p.conversation_id)
            .neq("sender_id", u.id)
            .gt("created_at", p.last_read_at);
          return count || 0;
        })
      );
      totalUnread += counts.reduce((a, b) => a + b, 0);
    }

    // 2. Also include pending incoming message requests
    const { count: reqCount } = await supabase
      .from("message_requests")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", u.id)
      .eq("status", "pending");

    totalUnread += reqCount || 0;
    setUnreadMessagesCount(totalUnread);
  }, [configured]);

  const markAllNotificationsRead = useCallback(async () => {
    if (!configured || !user) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    const supabase = createClient();
    await supabase
      .from("notifications")
      .update({ is_read: true })
      .eq("user_id", user.id)
      .eq("is_read", false);
  }, [configured, user]);

  const loadProfileAndSocial = useCallback(
    async (currentUser: User | null) => {
      if (!configured) {
        setLoading(false);
        return;
      }
      const supabase = createClient();
      if (!currentUser) {
        setProfile(null);
        setMembers([]);
        setMyGroups([]);
        setPartnerIds(new Set());
        setNotifications([]);
        setUnreadMessagesCount(0);
        setLoading(false);
        return;
      }

      const [{ data: myProfile }, { data: allMembers }] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", currentUser.id).maybeSingle(),
        supabase
          .from("profiles")
          .select("*")
          .eq("is_member", true)
          .order("display_name", { ascending: true }),
      ]);

      setProfile((myProfile as Profile) || null);
      setMembers((allMembers as Profile[]) || []);
      setLoading(false);

      // Load social graphs & counters in parallel
      Promise.all([
        refreshGroups(),
        refreshPartners(),
        refreshNotifications(),
        refreshUnreadMessages(),
      ]).catch(() => {});

      // Ensure personal storage folder once on first login
      if (
        myProfile &&
        !(myProfile as Profile).drive_folder_id &&
        ensuredFolderForRef.current !== currentUser.id
      ) {
        ensuredFolderForRef.current = currentUser.id;
        fetch("/api/drive/ensure-folder", { method: "POST" }).catch(() => {});
      }
    },
    [configured, refreshGroups, refreshPartners, refreshNotifications, refreshUnreadMessages]
  );

  const refreshProfile = useCallback(async () => {
    if (!configured) return;
    const supabase = createClient();
    const {
      data: { user: currentUser },
    } = await supabase.auth.getUser();
    setUser(currentUser);
    await loadProfileAndSocial(currentUser);
  }, [configured, loadProfileAndSocial]);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    const supabase = createClient();

    supabase.auth.getUser().then(({ data: { user: initialUser } }) => {
      setUser(initialUser);
      loadProfileAndSocial(initialUser);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      loadProfileAndSocial(nextUser);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [configured, loadProfileAndSocial]);

  // Global Supabase Realtime: Presence + Notifications + Incoming Messages
  useEffect(() => {
    if (!configured || !user || !profile?.is_member) {
      setOnlineUserIds(new Set());
      return;
    }

    const supabase = createClient();

    const presenceChannel = supabase.channel("memeadda-online-presence", {
      config: { presence: { key: user.id } },
    });
    presenceChannel
      .on("presence", { event: "sync" }, () => {
        const state = presenceChannel.presenceState();
        setOnlineUserIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await presenceChannel.track({
            user_id: user.id,
            display_name: profile.display_name,
            online_at: new Date().toISOString(),
          });
        }
      });

    const alertsChannel = supabase
      .channel(`memeadda-alerts-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        async (payload) => {
          await refreshNotifications();
          const row = payload.new as {
            type: string;
            message: string;
            post_id: string | null;
            group_id: string | null;
          };
          if (row.type === "message_request") {
            refreshUnreadMessages();
          }
          if (row.type === "partner_accepted") {
            refreshPartners();
          }
          if (row.type === "group_added") {
            refreshGroups();
          }
          pushToast({
            title:
              row.type === "message_request"
                ? "New Message Request"
                : row.type === "partner_request"
                ? "New Meme Partner Request"
                : "New Notification",
            body: row.message,
            href: row.post_id
              ? `/m/${row.post_id}`
              : row.type === "message_request"
              ? "/messages"
              : row.type === "partner_request" || row.type === "partner_accepted"
              ? "/partners"
              : row.group_id
              ? `/groups?g=${row.group_id}`
              : "/",
          });
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        async (payload) => {
          const msg = payload.new as {
            sender_id: string;
            conversation_id: string;
            body: string;
          };
          if (msg.sender_id === user.id) return;
          await refreshUnreadMessages();
          pushToast({
            title: "New Message",
            body: msg.body ? msg.body.slice(0, 70) : "Sent you an attachment",
            href: `/messages?c=${msg.conversation_id}`,
          });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(presenceChannel);
      supabase.removeChannel(alertsChannel);
    };
  }, [
    configured,
    user,
    profile?.is_member,
    profile?.display_name,
    refreshNotifications,
    refreshUnreadMessages,
    refreshPartners,
    refreshGroups,
    pushToast,
  ]);

  // Silent background auto-refresher for notifications, unread messages, groups & partners
  useEffect(() => {
    if (!configured || !user) return;

    const syncAll = () => {
      if (document.visibilityState !== "visible") return;
      refreshNotifications();
      refreshUnreadMessages();
      refreshPartners();
      refreshGroups();
    };

    const interval = setInterval(syncAll, 25_000);
    window.addEventListener("focus", syncAll);

    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", syncAll);
    };
  }, [
    configured,
    user,
    refreshNotifications,
    refreshUnreadMessages,
    refreshPartners,
    refreshGroups,
  ]);

  const signOut = useCallback(async () => {
    if (!configured) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setMembers([]);
    setMyGroups([]);
    setPartnerIds(new Set());
    setNotifications([]);
    setUnreadMessagesCount(0);
  }, [configured]);

  const unreadNotificationsCount = notifications.filter((n) => !n.is_read).length;

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        configured,
        onlineUserIds,
        members,
        sortedPartners,
        myGroups,
        partnerIds,
        notifications,
        unreadNotificationsCount,
        unreadMessagesCount,
        toasts,
        dismissToast,
        refreshProfile,
        refreshGroups,
        refreshPartners,
        refreshNotifications,
        refreshUnreadMessages,
        markAllNotificationsRead,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
