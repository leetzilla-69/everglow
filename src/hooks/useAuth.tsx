import type { User } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router";
import { supabase } from "@/lib/supabase";

/** undefined while loading, null when signed out. */
const Ctx = createContext<User | null | undefined>(undefined);
export const useUser = () => useContext(Ctx);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, set] = useState<User | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_e, s) => set((old) => (old && s && old.id === s.user.id && old.updated_at === s.user.updated_at ? old : s?.user ?? null)));
    return () => data.subscription.unsubscribe();
  }, []);
  return <Ctx value={user}>{children}</Ctx>;
}

export function Private({ children }: { children: React.ReactNode }) {
  const user = useUser(), at = useLocation();
  if (user === undefined) return <div className="min-h-dvh" aria-busy="true" />;
  if (!user) return <Navigate to={`/login/?next=${encodeURIComponent(at.pathname + at.search + at.hash)}`} replace />;
  return children;
}
/** Only paths inside this site may be used as a return address. */
export const safeNext = (v: string | null) => (v && /^\/(?![/\\])/.test(v) ? v : "/my/");
