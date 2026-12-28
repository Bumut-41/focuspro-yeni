import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { hasAdminAccess } from "../lib/userRoles.js";
import { supabase, supabaseConfigured } from "../lib/supabase.js";
import { getViewAs, savedViewAsUserId, startViewAs, stopViewAs, subscribeViewAs } from "../lib/viewAs.js";
import { fetchUserView } from "../services/viewAsUser.js";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (uid) => {
    if (!supabase || !uid) {
      setProfile(null);
      return;
    }
    const { data, error } = await supabase.from("profiles").select("*").eq("id", uid).maybeSingle();
    if (error) console.warn(error);
    setProfile(data ?? null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user?.id) await loadProfile(user.id);
  }, [loadProfile, user?.id]);

  useEffect(() => {
    if (!supabaseConfigured || !supabase) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      if (data.session?.user?.id) loadProfile(data.session.user.id);
      setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
      setUser(session?.user ?? null);
      if (session?.user?.id) loadProfile(session.user.id);
      else setProfile(null);
    });

    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  /* Süper admin "kullanıcının gözünden gör" (salt okunur). */
  const [viewData, setViewData] = useState(getViewAs());
  useEffect(() => subscribeViewAs(setViewData), []);

  /** @returns {Promise<"ok"|"setup"|"forbidden"|"notfound">} */
  const beginViewAs = useCallback(async (userId) => {
    stopViewAs();
    const r = await fetchUserView(userId);
    if (r.setupMissing) return "setup";
    if (r.forbidden) return "forbidden";
    if (r.notFound || !r.data) return "notfound";
    startViewAs(r.data);
    return "ok";
  }, []);

  const endViewAs = useCallback(() => stopViewAs(), []);

  // Sayfa yenilenince görüntülemeye devam et (yalnızca gerçek oturum süper admin ise).
  useEffect(() => {
    if (!profile) return;
    if (profile.role !== "super_admin") {
      if (getViewAs() || savedViewAsUserId()) stopViewAs();
      return;
    }
    const saved = savedViewAsUserId();
    if (saved && !getViewAs()) beginViewAs(saved).catch(() => stopViewAs());
  }, [profile, beginViewAs]);

  const signOut = useCallback(async () => {
    stopViewAs();
    if (supabase) await supabase.auth.signOut();
    setUser(null);
    setProfile(null);
  }, []);

  const needsProfileCompletion = Boolean(user && profile && profile.profile_completed === false);

  const value = useMemo(() => {
    const realIsSuperAdmin = profile?.role === "super_admin";
    const base = {
      loading,
      isSupabaseReady: supabaseConfigured,
      realProfile: profile,
      realIsSuperAdmin,
      beginViewAs,
      endViewAs
    };
    if (viewData && realIsSuperAdmin) {
      const vp = viewData.profile ?? {};
      return {
        ...base,
        user: { id: vp.id, email: vp.email },
        profile: vp,
        isViewAs: true,
        viewAsData: viewData,
        isSuperAdmin: false,
        isAdmin: hasAdminAccess(vp.role),
        isPsychologist: vp.role === "psychologist",
        credits: vp.test_credits ?? 0,
        needsProfileCompletion: false,
        refreshProfile: async () => {},
        signOut: async () => stopViewAs()
      };
    }
    return {
      ...base,
      user,
      profile,
      isViewAs: false,
      viewAsData: null,
      isSupabaseReady: supabaseConfigured,
      isSuperAdmin: profile?.role === "super_admin",
      isAdmin: hasAdminAccess(profile?.role),
      isPsychologist: profile?.role === "psychologist",
      credits: profile?.test_credits ?? 0,
      needsProfileCompletion,
      refreshProfile,
      signOut
    };
  }, [user, profile, loading, needsProfileCompletion, refreshProfile, signOut, viewData, beginViewAs, endViewAs]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth: AuthProvider gerekli");
  return ctx;
}
