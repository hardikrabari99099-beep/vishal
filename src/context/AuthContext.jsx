import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  api,
  clearAdminToken,
  clearLocalSession,
  clearSupabaseAccessToken,
  getAdminToken,
  getLocalSession,
  setAdminToken,
  setLocalSession,
  setLoggingOut,
  setSupabaseAccessToken,
} from "../lib/api";

import { forceReleaseDomOverlayLocks as releaseDomOverlayLocks } from "../lib/dom-locks";

const FB_SIGNED_IN_HINT_KEY = "if_fb_signed_in_hint";
let memFbSignedInHint = false;
let firebaseModPromise = null;
let supabaseClientPromise = null;

function loadFirebase() {
  if (!firebaseModPromise) {
    firebaseModPromise = import("../lib/firebase");
  }
  return firebaseModPromise;
}

function loadSupabase() {
  if (!supabaseClientPromise) {
    supabaseClientPromise = import("@/integrations/supabase/client").then(
      (mod) => mod.supabase,
    );
  }
  return supabaseClientPromise;
}

function hasSupabaseSessionHint() {
  if (typeof window === "undefined") return false;
  try {
    const ls = window.localStorage;
    for (let i = 0; i < ls.length; i += 1) {
      const k = ls.key(i);
      if (k && /^sb-.*-auth-token/.test(k)) return true;
    }
  } catch {
    // ignore storage errors
  }
  try {
    const combined = `${window.location?.search || ""}${window.location?.hash || ""}`;
    if (
      /(?:^|[?&#])(code|access_token|refresh_token|error_description)=|type=(?:recovery|signup|magiclink)/i.test(
        combined,
      )
    ) {
      return true;
    }
  } catch {
    // ignore location errors
  }
  return false;
}

function hasFirebaseHintOrAuthRoute() {
  if (memFbSignedInHint) return true;
  if (typeof window === "undefined") return false;
  try {
    const p = window.location?.pathname || "";
    if (
      /^\/(?:login|app|admin|checkout|payout-request|refer|reset-password)(?:\/|$)/i.test(
        p,
      )
    ) {
      return true;
    }
  } catch {
    // ignore location errors
  }
  try {
    const ls = window.localStorage;
    if (ls.getItem(FB_SIGNED_IN_HINT_KEY) === "1") return true;
    for (let i = 0; i < ls.length; i += 1) {
      const k = ls.key(i);
      if (k && /^firebase:/i.test(k)) return true;
    }
  } catch {
    // ignore storage errors
  }
  return false;
}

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
  const hasVite = Boolean(
    import.meta.env?.["VITE_SUPABASE_URL"] &&
      import.meta.env?.["VITE_SUPABASE_PUBLISHABLE_KEY"],
  );
  const hasProc = Boolean(
    procEnv?.["SUPABASE_URL"] && procEnv?.["SUPABASE_PUBLISHABLE_KEY"],
  );
  const runtimeCfg = globalThis?.__INDIFUNDED_SUPABASE_PUBLIC__;
  const hasRuntime = Boolean(runtimeCfg?.url && runtimeCfg?.publishableKey);
  return hasVite || hasProc || hasRuntime;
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
    clearSupabaseAccessToken();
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

  const loadMe = async (options = {}) => {
    const reqEpoch = authEpochRef.current;
    try {
      const { data } = await api.get("/auth/me", { timeout: 25000 });
      if (authEpochRef.current !== reqEpoch || signingOutRef.current) {
        return null;
      }
      setUser(data);
      return data;
    } catch (error) {
      if (authEpochRef.current !== reqEpoch || signingOutRef.current) {
        return null;
      }
      if (error?.response?.status === 401 || error?.response?.status === 403) {
        if (options?.scope === "admin") {
          clearAdminToken();
        } else if (options?.scope === "local") {
          clearStoredSupabaseSession();
        } else {
          clearAdminToken();
          clearStoredSupabaseSession();
        }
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
      const fb = await loadFirebase();
      void Promise.resolve()
        .then(() => fb.upsertUserProfileInFirestore(fbUser))
        .catch((err) => {
          console.warn("[auth] Firestore profile sync deferred:", err);
        });
      const idToken = await withAuthTimeout(fbUser.getIdToken(), 15000);
      let res;
      try {
        res = await api.post(
          "/auth/firebase-login",
          { idToken },
          { timeout: 25000 },
        );
      } catch (firstErr) {
        if (
          firstErr?.response?.status === 401 &&
          typeof fbUser.getIdToken === "function"
        ) {
          const freshToken = await withAuthTimeout(
            fbUser.getIdToken(true),
            15000,
          ).catch(() => "");
          if (freshToken && freshToken !== idToken) {
            res = await api.post(
              "/auth/firebase-login",
              { idToken: freshToken },
              { timeout: 25000 },
            );
          } else {
            throw firstErr;
          }
        } else {
          throw firstErr;
        }
      }
      if (signingOutRef.current) return null;
      memFbSignedInHint = true;
      try {
        window.localStorage.setItem(FB_SIGNED_IN_HINT_KEY, "1");
      } catch {
        // ignore storage errors
      }
      const sessionUser = res.data?.user;
      const sessionToken = res.data?.token;
      if (preserveAdminSession && getAdminToken() && sessionUser?.role !== "admin") {
        const authzRes = await api.post(
          "/admin/google-access/authorize",
          { email: fbUser.email, uid: fbUser.uid },
          { timeout: 15000 },
        );
        fb.syncRuntimeGoogleAdminConfig({
          allowedEmails: authzRes?.data?.allowed_emails,
          allowAny: authzRes?.data?.allow_any_google_admin,
        });
        void fb.registerFirestoreAdminUid(fbUser.uid, fbUser.email || "", user?.email);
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
    let sbSubscription = null;
    const shouldInitSupabase =
      isVitestEnv() ||
      (hasSupabaseClientConfigured() &&
        (hasSupabaseSessionHint() ||
          /^\/(?:login|app|admin|reset-password)(?:\/|$)/i.test(
            typeof window !== "undefined" ? window.location?.pathname || "" : "",
          )));

    (async () => {
      try {
        if (getAdminToken()) {
          const me = await loadMe({ scope: "admin" });
          if (me) {
            if (alive && authEpochRef.current === mountEpoch) setLoading(false);
            return;
          }
        }
        const localSession = getLocalSession();
        if (localSession?.access_token) {
          const me = await loadMe({ scope: "local" });
          if (me) {
            if (alive && authEpochRef.current === mountEpoch) setLoading(false);
            return;
          }
        }
        if (shouldInitSupabase && (hasSupabaseClientConfigured() || isVitestEnv())) {
          const sb = await loadSupabase();
          const { data } = await withAuthTimeout(sb.auth.getSession());
          if (data?.session && alive && authEpochRef.current === mountEpoch) {
            if (data.session.access_token) {
              setSupabaseAccessToken(data.session.access_token);
            }
            await loadMe();
          }
        }
      } catch {
        if (alive && authEpochRef.current === mountEpoch) setUser(null);
      } finally {
        if (alive && authEpochRef.current === mountEpoch) setLoading(false);
      }
    })();

    if (shouldInitSupabase) {
      void loadSupabase()
        .then((sb) => {
          if (!alive) return;
          const { data: sub } = sb.auth.onAuthStateChange((event, session) => {
            if (session?.access_token) {
              setSupabaseAccessToken(session.access_token);
            }
            if (event === "SIGNED_OUT") {
              clearSupabaseAccessToken();
              if (!getAdminToken() && !getLocalSession()?.access_token) {
                setUser(null);
              }
            }
          });
          sbSubscription = sub?.subscription || null;
        })
        .catch(() => {});
    }

    let unsubFb = () => {};
    if (
      typeof window !== "undefined" &&
      !isVitestEnv() &&
      hasFirebaseHintOrAuthRoute()
    ) {
      void loadFirebase()
        .then((fb) => {
          if (!alive) return;
          unsubFb = fb.subscribeFirebaseAuthState(async (fbUser) => {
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
        })
        .catch(() => {
          unsubFb = () => {};
        });
    }
    return () => {
      alive = false;
      if (logoutTimerRef.current) {
        clearTimeout(logoutTimerRef.current);
        logoutTimerRef.current = null;
      }
      sbSubscription?.unsubscribe?.();
      unsubFb();
    };
  }, []);

  const login = async (email, password) => {
    authEpochRef.current += 1;
    resetLogoutFlags();
    const cleanEmail = email.trim().toLowerCase();
    const looksBuiltInAdmin =
      !cleanEmail.includes("@") ||
      cleanEmail === "admin@indifunded.com" ||
      cleanEmail === "owner@indifunded.com";

    if (looksBuiltInAdmin) {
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
    }

    clearAdminToken();
    const supabaseConfigured = hasSupabaseClientConfigured();

    const applyLocalLoginResponse = async (localRes) => {
      const token = localRes?.data?.token;
      if (!token) return null;
      const respUser = localRes.data.user || null;
      if (respUser?.role === "admin" || String(token).startsWith("ifa.")) {
        clearLocalSession();
        setAdminToken(token);
      } else {
        clearAdminToken();
        setLocalSession({
          access_token: token,
          user: respUser,
        });
      }
      const signedInUser = respUser || (await loadMe());
      if (!signedInUser) return null;
      setUser(signedInUser);
      setLoading(false);
      if (signedInUser.role !== "admin") {
        api.post("/auth/record-credentials", { password }).catch(() => {});
      }
      return signedInUser;
    };

    if (supabaseConfigured) {
      let sbData = null;
      let sbError = null;
      try {
        const sb = await loadSupabase();
        const res = await withAuthTimeout(
          sb.auth.signInWithPassword({
            email: cleanEmail,
            password,
          }),
          8000,
        );
        sbData = res?.data || null;
        sbError = res?.error || null;
      } catch (e) {
        sbError = { message: e instanceof Error ? e.message : "Sign-in failed" };
      }

      if (!sbError) {
        if (sbData?.session?.access_token) {
          setSupabaseAccessToken(sbData.session.access_token);
        }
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

      // Fallback to local backend credentials if Supabase user is missing or local-only
      try {
        const localRes = await api.post(
          "/auth/local-login",
          { email: cleanEmail, password },
          { timeout: 25000 },
        );
        clearSupabaseAccessToken();
        const fallbackUser = await applyLocalLoginResponse(localRes);
        if (fallbackUser) return fallbackUser;
      } catch (localFallbackErr) {
        const localDetail = localFallbackErr?.response?.data?.detail;
        if (localDetail && /Google Sign-In/i.test(String(localDetail))) {
          const err = new Error(String(localDetail));
          err.response = { data: { detail: String(localDetail) } };
          throw err;
        }
        // throw original Supabase error formatting below
      }

      const rawSbMsg = String(sbError.message || "");
      const msg = /confirm/i.test(rawSbMsg)
        ? "Please confirm your email first — check your inbox."
        : /invalid login credentials|invalid credentials/i.test(rawSbMsg)
          ? "Wrong email or password. No account yet? Tap Sign up."
          : rawSbMsg;
      const err = new Error(rawSbMsg);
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

    const signedInUser = await applyLocalLoginResponse(localRes);
    if (!signedInUser) {
      throw new Error(
        "Unable to load your account. Please try signing in again.",
      );
    }
    return signedInUser;
  };

  const loginWithGoogle = async (options = {}) => {
    authEpochRef.current += 1;
    resetLogoutFlags();
    const fb = await loadFirebase();
    const cred = await fb.signInWithGooglePopup();
    return await bridgeFirebaseUserSession(cred.user, options);
  };

  const signup = async (payload) => {
    authEpochRef.current += 1;
    resetLogoutFlags();
    clearAdminToken();
    const { data } = await api.post("/auth/signup", payload, {
      timeout: 25000,
    });
    const { token: signupToken, ...userProfile } = data || {};
    let signedInUser = null;
    if (data?.auth_mode !== "local" && hasSupabaseClientConfigured()) {
      try {
        const sb = await loadSupabase();
        const { data: sbData, error } = await withAuthTimeout(
          sb.auth.signInWithPassword({
            email: data.email,
            password: payload.password,
          }),
          8000,
        );
        if (!error) {
          if (sbData?.session?.access_token) {
            setSupabaseAccessToken(sbData.session.access_token);
          }
          signedInUser = await loadMe();
        }
      } catch {
        signedInUser = null;
      }
    }
    if (!signedInUser && signupToken) {
      setLocalSession({
        access_token: signupToken,
        user: userProfile,
      });
      signedInUser = userProfile;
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
    const merged = { ...signedInUser, ...userProfile };
    setUser(merged);
    setLoading(false);
    return merged;
  };

  const refresh = loadMe;

  const logout = async () => {
    authEpochRef.current += 1;
    memFbSignedInHint = false;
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

      try {
        window.localStorage.removeItem(FB_SIGNED_IN_HINT_KEY);
      } catch {
        // ignore storage errors
      }
      releaseDomOverlayLocks();
      setUser(null);

      // Do not block navigation/UI on Firebase/Supabase locks, iframe storage brokers, or upstream revocation.
      try {
        const tasks = [];
        if (supabaseClientPromise || isVitestEnv() || hasSupabaseSessionHint()) {
          tasks.push(
            loadSupabase()
              .then((sb) => sb.auth.signOut({ scope: "local" }))
              .catch((err) => {
                console.warn(
                  "[auth] Local session signOut error handled gracefully:",
                  err,
                );
              }),
          );
        }
        if (firebaseModPromise || hasFirebaseHintOrAuthRoute()) {
          tasks.push(
            loadFirebase()
              .then((fb) => fb.signOutFirebaseSafely())
              .catch(() => {}),
          );
        }
        if (tasks.length > 0) {
          await Promise.race([
            Promise.all(tasks),
            new Promise((resolve) => setTimeout(resolve, 250)),
          ]);
        }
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
