"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import type { User } from "@supabase/supabase-js";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  configured: boolean;
  onlineUserIds: Set<string>;
  members: Profile[];
  refreshProfile: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  profile: null,
  loading: true,
  configured: false,
  onlineUserIds: new Set(),
  members: [],
  refreshProfile: async () => {},
  signOut: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const configured = isSupabaseConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [members, setMembers] = useState<Profile[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const ensuredFolderForRef = useRef<string | null>(null);

  const loadProfileAndMembers = useCallback(
    async (currentUser: User | null) => {
      if (!configured) {
        setLoading(false);
        return;
      }
      const supabase = createClient();
      if (!currentUser) {
        setProfile(null);
        setMembers([]);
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

      // Automatically ensure personal storage folder exists once on first login
      if (
        myProfile &&
        !(myProfile as Profile).drive_folder_id &&
        ensuredFolderForRef.current !== currentUser.id
      ) {
        ensuredFolderForRef.current = currentUser.id;
        fetch("/api/drive/ensure-folder", { method: "POST" }).catch(() => {});
      }
    },
    [configured]
  );

  const refreshProfile = useCallback(async () => {
    if (!configured) return;
    const supabase = createClient();
    const {
      data: { user: currentUser },
    } = await supabase.auth.getUser();
    setUser(currentUser);
    await loadProfileAndMembers(currentUser);
  }, [configured, loadProfileAndMembers]);

  useEffect(() => {
    if (!configured) {
      setLoading(false);
      return;
    }

    const supabase = createClient();

    supabase.auth.getUser().then(({ data: { user: initialUser } }) => {
      setUser(initialUser);
      loadProfileAndMembers(initialUser);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      loadProfileAndMembers(nextUser);
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [configured, loadProfileAndMembers]);

  // Global Supabase Realtime Presence for Online Members sidebar
  useEffect(() => {
    if (!configured || !user || !profile?.is_member) {
      setOnlineUserIds(new Set());
      return;
    }

    const supabase = createClient();
    const channel = supabase.channel("memeadda-online-presence", {
      config: { presence: { key: user.id } },
    });

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        setOnlineUserIds(new Set(Object.keys(state)));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await channel.track({
            user_id: user.id,
            display_name: profile.display_name,
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [configured, user, profile?.is_member, profile?.display_name]);

  const signOut = useCallback(async () => {
    if (!configured) return;
    const supabase = createClient();
    await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
    setMembers([]);
  }, [configured]);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        configured,
        onlineUserIds,
        members,
        refreshProfile,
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
