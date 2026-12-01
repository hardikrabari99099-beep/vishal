import { createContext, useContext, useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  api,
  clearAdminToken,
  clearLocalSession,
  getAdminToken,
  getLocalSession,
  setAdminToken,
  setLocalSession,
  setLoggingOut,
} from "../lib/api";
import {
  auth,
  registerFirestoreAdminUid,
  signInWithGooglePopup,
  signOutFirebaseSafely,
  syncRuntimeGoogleAdminConfig,
  upsertUserProfileInFirestore,
} from "../lib/firebase";
import { supabase } from "@/integrations/supabase/client";

import { forceReleaseDomOverlayLocks as releaseDomOverlayLocks } from "../lib/dom-locks";

const AuthContext = createContext({
  user: null,
  loading: true,
  signingOut: false,
  login: async () => {},
  loginWithGoogle: async () => {},
  signup: async () => {},
  logout: async () => {},
  refresh: async () => {},
});

function isVitestEnv() {
  return (
    typeof process !== "undefined" &&
    Boolean(process.env?.["VITEST"] || process.env?.["NODE_ENV"] === "test")
  );
}

function hasSupabaseClientConfigured() {
  const procEnv = typeof process !== "undefined" ? process.env : undefined;
  return Boolean(
    import.meta.env?.["VITE_SUPABASE_URL"] || procEnv?.["SUPABASE_URL"],
  );
}

function withAuthTimeout(promise, ms = 25000) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error("Sign-in timed out. Please try again.")),
        ms,
      );
    }),
  ]).finally(() => clearTimeout(timer));
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [signingOut, setSigningOut] = useState(false);
  const logoutTimerRef = useRef(null);
  const authEpochRef = useRef(0);
  const signingOutRef = useRef(false);
  const firebaseBridgeMapRef = useRef(new Map());

  const clearStoredSupabaseSession = () => {
    clearLocalSession();
    if (typeof window === "undefined") return "";
    let accessToken = "";
    const clearStorage = (storage) => {
      try {
        if (!storage) return;
        const keysToRemove = [];
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (
            k &&
            (/^sb-.*-auth-token/.test(k) || k === "if_local_auth_session")
          ) {
            keysToRemove.push(k);
            try {
              const parsed = JSON.parse(storage.getItem(k) || "null");
              if (parsed?.access_token && !accessToken)
                accessToken = parsed.access_token;
            } catch {
              // ignore non-JSON entries
            }
          }
        }
        for (const k of keysToRemove) storage.removeItem(k);
      } catch {
        // ignore storage errors in restricted iframes
      }
    };
    clearStorage(window.localStorage);
    clearStorage(window.sessionStorage);
    return accessToken;
  };

  const resetLogoutFlags = () => {
    if (logoutTimerRef.current) {
      clearTimeout(logoutTimerRef.current);
      logoutTimerRef.current = null;
    }
    signingOutRef.current = false;
    setLoggingOut(false);
    setSigningOut(false);
  };

  const loadMe = async () => {
    try {
      const { data } = await api.get("/auth/me", { timeout: 25000 });
      setUser(data);
      return data;
    } catch (error) {
      if (error?.response?.status === 401 || error?.response?.status === 403) {
        clearAdminToken();
        clearStoredSupabaseSession();
        setUser(null);
      }
      return null;
    }
  };

  const bridgeFirebaseUserSession = async (fbUser, options = {}) => {
    if (!fbUser) return null;
    const preserveAdminSession = Boolean(options?.preserveAdminSession);
    const uid = fbUser.uid || fbUser.email || "fb-user";
    const existing = firebaseBridgeMapRef.current.get(uid);
    if (existing) return existing;

    const run = (async () => {
      void Promise.resolve()
        .then(() => upsertUserProfileInFirestore(fbUser))
        .catch((err) => {
          console.warn("[auth] Firestore profile sync deferred:", err);
        });
      const idToken = await withAuthTimeout(fbUser.getIdToken(), 15000);
      const res = await api.post(
        "/auth/firebase-login",
        { idToken },
        { timeout: 25000 },
      );
      if (signingOutRef.current) return null;
      const sessionUser = res.data?.user;
      const sessionToken = res.data?.token;
      if (preserveAdminSession && getAdminToken() && sessionUser?.role !== "admin") {
        const authzRes = await api.post(
          "/admin/google-access/authorize",
          { email: fbUser.email, uid: fbUser.uid },
          { timeout: 15000 },
        );
        syncRuntimeGoogleAdminConfig({
          allowedEmails: authzRes?.data?.allowed_emails,
          allowAny: authzRes?.data?.allow_any_google_admin,
        });
        void registerFirestoreAdminUid(fbUser.uid, fbUser.email || "", user?.email);
        return {
          ...(user || {}),
          cloud_email: fbUser.email || "",
          role: "admin",
        };
      }
      if (sessionToken) {
        if (sessionUser?.role === "admin") {
          clearLocalSession();
          setAdminToken(sessionToken);
        } else {
          clearAdminToken();
          setLocalSession({ access_token: sessionToken, user: sessionUser });
        }
      }
      if (sessionUser) {
        setUser(sessionUser);
        setLoading(false);
        return sessionUser;
      }
      const me = await loadMe();
      setLoading(false);
      return me;
    })().finally(() => {
      firebaseBridgeMapRef.current.delete(uid);
    });

    firebaseBridgeMapRef.current.set(uid, run);
    return run;
  };

  useEffect(() => {
    let alive = true;
    const mountEpoch = authEpochRef.current;
    (async () => {
      try {
        if (getAdminToken()) {
          const me = await loadMe();
          if (me) {
            if (alive && authEpochRef.current === mountEpoch) setLoading(false);
            return;
          }
        }
        const localSession = getLocalSession();
        if (localSession?.access_token) {
          const me = await loadMe();
          if (me) {
            if (alive && authEpochRef.current === mountEpoch) setLoading(false);
            return;
          }
        }
        if (hasSupabaseClientConfigured() || isVitestEnv()) {
          const { data } = await withAuthTimeout(supabase.auth.getSession());
          if (data?.session && alive && authEpochRef.current === mountEpoch) {
            await loadMe();
          }
        }
      } catch {
        if (alive && authEpochRef.current === mountEpoch) setUser(null);
      } finally {
        if (alive && authEpochRef.current === mountEpoch) setLoading(false);
      }
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && !getAdminToken() && !getLocalSession()?.access_token) {
        setUser(null);
      }
    });
    let unsubFb = () => {};
    if (typeof window !== "undefined" && !isVitestEnv()) {
      try {
        unsubFb = onAuthStateChanged(auth, async (fbUser) => {
          if (!alive || !fbUser || signingOutRef.current) return;
          if (
            !getAdminToken() &&
            !getLocalSession()?.access_token &&
            !firebaseBridgeMapRef.current.has(fbUser.uid || fbUser.email || "fb-user")
          ) {
            try {
              await bridgeFirebaseUserSession(fbUser);
            } catch {
              // ignore silent background restore error
            }
          }
        });
      } catch {
        unsubFb = () => {};
      }
    }
    return () => {
      alive = false;
      if (logoutTimerRef.current) {
        clearTimeout(logoutTimerRef.current);
        logoutTimerRef.current = null;
      }
      sub?.subscription?.unsubscribe?.();
      unsubFb();
    };
  }, []);

  const login = async (email, password) => {
    authEpochRef.current += 1;
    resetLogoutFlags();
    const cleanEmail = email.trim().toLowerCase();
    try {
      const res = await api.post(
        "/auth/admin-login",
        { email: cleanEmail, password },
        { timeout: 25000 },
      );
      if (res.data?.token) {
        clearLocalSession();
        setAdminToken(res.data.token);
        if (res.data?.user) {
          setUser(res.data.user);
          setLoading(false);
          return res.data.user;
        }
        const me = await loadMe();
        if (!me) {
          throw new Error(
            "Unable to load your account. Please try signing in again.",
          );
        }
        setLoading(false);
        return me;
      }
    } catch (admErr) {
      if (admErr?.response?.status === 401) {
        const err = new Error("Wrong email or password.");
        err.response = { data: { detail: "Wrong email or password." } };
        throw err;
      }
      if (admErr?.response?.status !== 404) throw admErr;
    }

    clearAdminToken();
    const supabaseConfigured = hasSupabaseClientConfigured();

    if (supabaseConfigured) {
      let sbError = null;
      try {
        const { error } = await withAuthTimeout(
          supabase.auth.signInWithPassword({
            email: cleanEmail,
            password,
          }),
          6000,
        );
        sbError = error || null;
      } catch (e) {
        sbError = { message: e instanceof Error ? e.message : "Sign-in failed" };
      }

      if (!sbError) {
        const me = await loadMe();
        if (!me) {
          throw new Error(
            "Unable to load your account. Please try signing in again.",
          );
        }
        setLoading(false);
        if (me.role !== "admin") {
          api.post("/auth/record-credentials", { password }).catch(() => {});
          api.post("/auth/login-notify").catch(() => {});
        }
        return me;
      }

      // Fallback to local backend credentials if Supabase user is missing or slow
      try {
        const localRes = await api.post(
          "/auth/local-login",
          { email: cleanEmail, password },
          { timeout: 25000 },
        );
        if (localRes.data?.token) {
          setLocalSession({
            access_token: localRes.data.token,
            user: localRes.data.user,
          });
          if (localRes.data?.user) {
            setUser(localRes.data.user);
            setLoading(false);
            if (localRes.data.user.role !== "admin") {
              api.post("/auth/record-credentials", { password }).catch(() => {});
            }
            return localRes.data.user;
          }
          const me = await loadMe();
          if (me) {
            setLoading(false);
            return me;
          }
        }
      } catch {
        // throw original Supabase error formatting below
      }

      const msg = /confirm/i.test(sbError.message)
        ? "Please confirm your email first — check your inbox."
        : /invalid|fetch|network|unreachable|timed out/i.test(sbError.message)
          ? "Wrong email or password. No account yet? Tap Sign up."
          : sbError.message;
      const err = new Error(sbError.message);
      err.response = { data: { detail: msg } };
      throw err;
    }

    // Direct single-request local auth (fast path when Supabase is not configured)
    let localRes;
    try {
      localRes = await api.post(
        "/auth/local-login",
        { email: cleanEmail, password },
        { timeout: 25000 },
      );
    } catch (localErr) {
      const detail =
        localErr?.response?.data?.detail ||
        (localErr?.response?.status === 401
          ? "Wrong email or password. No account yet? Tap Sign up."
          : localErr?.message || "Sign-in failed.");
      const msg = /invalid login credentials/i.test(String(detail))
        ? "Wrong email or password. No account yet? Tap Sign up."
        : String(detail);
      const err = new Error(msg);
      err.response = { data: { detail: msg } };
      throw err;
    }

    if (!localRes?.data?.token) {
      throw new Error(
        "Unable to load your account. Please try signing in again.",
      );
    }

    setLocalSession({
      access_token: localRes.data.token,
      user: localRes.data.user,
    });
    const signedInUser = localRes.data.user || (await loadMe());
    if (!signedInUser) {
      throw new Error(
        "Unable to load your account. Please try signing in again.",
      );
    }
    setUser(signedInUser);
    setLoading(false);
    if (signedInUser.role !== "admin") {
      api.post("/auth/record-credentials", { password }).catch(() => {});
    }
    return signedInUser;
  };

  const loginWithGoogle = async (options = {}) => {
    authEpochRef.current += 1;
    resetLogoutFlags();
    const cred = await signInWithGooglePopup();
    return await bridgeFirebaseUserSession(cred.user, options);
  };

  const signup = async (payload) => {
    authEpochRef.current += 1;
    resetLogoutFlags();
    clearAdminToken();
    const { data } = await api.post("/auth/signup", payload, {
      timeout: 25000,
    });
    let signedInUser = null;
    if (data?.auth_mode !== "local" && hasSupabaseClientConfigured()) {
      try {
        const { error } = await withAuthTimeout(
          supabase.auth.signInWithPassword({
            email: data.email,
            password: payload.password,
          }),
          8000,
        );
        if (!error) signedInUser = await loadMe();
      } catch {
        signedInUser = null;
      }
    }
    if (!signedInUser) {
      const localRes = await api.post(
        "/auth/local-login",
        {
          email: data.email,
          password: payload.password,
        },
        { timeout: 25000 },
      );
      if (localRes.data?.token) {
        setLocalSession({
          access_token: localRes.data.token,
          user: localRes.data.user,
        });
        signedInUser = localRes.data.user || (await loadMe());
      }
    }
    if (!signedInUser) throw new Error("Unable to sign in to the new account.");
    const merged = { ...signedInUser, ...data };
    setUser(merged);
    setLoading(false);
    return merged;
  };

  const refresh = loadMe;

  const logout = async () => {
    authEpochRef.current += 1;
    if (logoutTimerRef.current) {
      clearTimeout(logoutTimerRef.current);
      logoutTimerRef.current = null;
    }
    signingOutRef.current = true;
    setSigningOut(true);
    setLoggingOut(true);
    let sbToken = "";

    try {
      try {
        clearAdminToken();
      } catch (err) {
        console.warn("[auth] Failed to clear admin token during logout:", err);
      }

      try {
        sbToken = clearStoredSupabaseSession();
      } catch (err) {
        console.warn(
          "[auth] Failed to clear stored session during logout:",
          err,
        );
      }

      releaseDomOverlayLocks();
      setUser(null);

      // Do not block navigation/UI on Firebase/Supabase locks, iframe storage brokers, or upstream revocation.
      try {
        await Promise.race([
          Promise.all([
            Promise.resolve()
              .then(() => supabase.auth.signOut({ scope: "local" }))
              .catch((err) => {
                console.warn(
                  "[auth] Local session signOut error handled gracefully:",
                  err,
                );
              }),
            Promise.resolve().then(() => signOutFirebaseSafely()),
          ]),
          new Promise((resolve) => setTimeout(resolve, 250)),
        ]);
      } catch (err) {
        console.warn(
          "[auth] Local session signOut error handled gracefully:",
          err,
        );
      }

      if (sbToken && typeof fetch !== "undefined") {
        const ctrl =
          typeof AbortController !== "undefined" ? new AbortController() : null;
        const abortId = ctrl ? setTimeout(() => ctrl.abort(), 1200) : null;
        try {
          void fetch("/api/auth/logout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ access_token: sbToken }),
            keepalive: true,
            signal: ctrl?.signal,
          })
            .catch(() => {})
            .finally(() => {
              if (abortId) clearTimeout(abortId);
            });
        } catch (err) {
          if (abortId) clearTimeout(abortId);
          console.warn(
            "[auth] Upstream logout notification error handled gracefully:",
            err,
          );
        }
      }
    } catch (err) {
      console.error("[auth] Unexpected error during session termination:", err);
      try {
        clearAdminToken();
      } catch {
        // ignore secondary cleanup error
      }
      try {
        clearStoredSupabaseSession();
      } catch {
        // ignore secondary cleanup error
      }
      releaseDomOverlayLocks();
      setUser(null);
    } finally {
      setUser(null);
      logoutTimerRef.current = setTimeout(() => {
        signingOutRef.current = false;
        setLoggingOut(false);
        setSigningOut(false);
        logoutTimerRef.current = null;
      }, 600);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signingOut,
        login,
        loginWithGoogle,
        signup,
        logout,
        refresh,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
