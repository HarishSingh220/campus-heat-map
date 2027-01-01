"use client";

import type { Session, User as SupabaseUser } from "@supabase/supabase-js";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { oauthIdentityIssue } from "@/lib/account";
import { supabase } from "@/lib/supabase";

interface AuthContextValue {
  session: Session | null;
  user: SupabaseUser | null;
  loading: boolean;
  signOut: () => Promise<void>;
  /**
   * Drop a session the API has rejected (HTTP 401). Clears local state at
   * once, then revokes the stored session for this device only, so views can
   * switch straight to their sign-in prompt.
   */
  clearSession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    const dropDisallowedSession = () => {
      setSession(null);
      setLoading(false);
      // Defer signOut so we never await another auth call inside this callback.
      window.setTimeout(() => {
        void supabase.auth
          .signOut({ scope: "local" })
          .catch(() => undefined);
      }, 0);
    };

    const { data: listener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!active) return;
        if (nextSession?.user && oauthIdentityIssue(nextSession.user)) {
          dropDisallowedSession();
          return;
        }
        setSession(nextSession);
        setLoading(false);
      },
    );

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        if (data.session?.user && oauthIdentityIssue(data.session.user)) {
          dropDisallowedSession();
          return;
        }
        setSession((current) => current ?? data.session);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
      });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  const clearSession = useCallback(() => {
    setSession(null);
    setLoading(false);
    void supabase.auth.signOut({ scope: "local" }).catch(() => undefined);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      signOut,
      clearSession,
    }),
    [session, loading, signOut, clearSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return context;
}
