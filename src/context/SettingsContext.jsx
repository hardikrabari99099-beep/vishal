import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { api } from "../lib/api";

function isVitestEnv() {
  return (
    typeof process !== "undefined" &&
    Boolean(process.env?.["VITEST"] || process.env?.["NODE_ENV"] === "test")
  );
}

import { DEFAULT_SETTINGS } from "../lib/default-settings";
import { publishWidgetsConfig } from "../lib/live-feed-config";
export { DEFAULT_SETTINGS };

const SYNC_CHANNEL = "indifunded-sync";
const SYNC_STORAGE_KEY = "indifunded:sync-ping";

export function broadcastSync(scope = "all") {
  if (typeof window === "undefined") return;
  const payload = { scope, ts: Date.now() };
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(SYNC_CHANNEL);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // ignore BroadcastChannel restrictions
  }
  try {
    window.localStorage.setItem(SYNC_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function toEpochMs(ts) {
  if (!ts) return 0;
  if (typeof ts === "number" && Number.isFinite(ts)) return ts;
  if (typeof ts === "string") {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (typeof ts === "object") {
    if (typeof ts.toMillis === "function") return ts.toMillis();
    if (typeof ts.seconds === "number") return ts.seconds * 1000;
  }
  return 0;
}

const SettingsContext = createContext({
  settings: DEFAULT_SETTINGS,
  leagueEnabled: null,
  loading: true,
  reload: () => {},
  applySettings: () => {},
  syncVersion: 0,
});

// Deep merge helper: fills missing keys from defaults
export function mergeSettings(target, source) {
  if (Array.isArray(source)) return source;
  if (source && typeof source === "object") {
    const out = { ...(target && typeof target === "object" ? target : {}) };
    for (const k of Object.keys(source)) {
      out[k] = mergeSettings(target?.[k], source[k]);
    }
    for (const k of Object.keys(target || {})) {
      if (!(k in out) || out[k] === undefined || out[k] === null) out[k] = target[k];
    }
    return out;
  }
  return source === undefined || source === null ? target : source;
}

const SETTINGS_CACHE_KEY = "if_site_settings_v1";

function readCachedSettings() {
  if (typeof window === "undefined") return null;
  try {
    const raw =
      window.localStorage.getItem(SETTINGS_CACHE_KEY) ||
      window.sessionStorage.getItem(SETTINGS_CACHE_KEY);
    return raw ? mergeSettings(DEFAULT_SETTINGS, JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function scheduleIdleWork(fn, fallbackMs = 1200) {
  if (typeof window === "undefined") return () => {};
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(fn, { timeout: fallbackMs });
    return () => window.cancelIdleCallback?.(id);
  }
  const timer = window.setTimeout(fn, fallbackMs);
  return () => window.clearTimeout(timer);
}

/**
 * @param {{ children: any, initialSettings?: any, initialLeagueEnabled?: boolean | null }} props
 */
export function SettingsProvider({
  children,
  initialSettings = null,
  initialLeagueEnabled = null,
}) {
  const hasInitialSettings = Boolean(
    initialSettings &&
    typeof initialSettings === "object" &&
    Object.keys(initialSettings).length > 0,
  );
  const [settings, setSettings] = useState(() =>
    hasInitialSettings
      ? mergeSettings(DEFAULT_SETTINGS, initialSettings)
      : DEFAULT_SETTINGS,
  );
  const [loading, setLoading] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const serverVersionRef = useRef(null);
  const lastVersionCheckRef = useRef(0);
  const sseActiveRef = useRef(false);
  const inFlightRef = useRef(null);

  const persistSettingsLocally = useCallback((rawObj) => {
    if (typeof window === "undefined" || !rawObj || typeof rawObj !== "object") return;
    try {
      const serialized = JSON.stringify(rawObj);
      try {
        window.localStorage.setItem(SETTINGS_CACHE_KEY, serialized);
      } catch {
        // ignore storage quota errors
      }
      try {
        window.sessionStorage.setItem(SETTINGS_CACHE_KEY, serialized);
      } catch {
        // ignore storage quota errors
      }
    } catch {
      // ignore serialization errors
    }
  }, []);

  const applySettings = useCallback(
    (nextRaw) => {
      if (!nextRaw || typeof nextRaw !== "object") return;
      const merged = mergeSettings(DEFAULT_SETTINGS, nextRaw);
      setSettings(merged);
      publishWidgetsConfig(merged.widgets);
      persistSettingsLocally(nextRaw);
      setSyncVersion((v) => v + 1);
      broadcastSync("settings");
    },
    [persistSettingsLocally],
  );

  const fetchSettings = useCallback(
    async (force = false) => {
      if (inFlightRef.current && !force) return inFlightRef.current;
      const task = (async () => {
        try {
          const apiRes = await api
            .get("/settings", {
              params: { _t: Date.now(), ...(force ? { _refresh: 1 } : {}) },
              headers: { "Cache-Control": "no-cache" },
            })
            .catch(() => null);

          let nextRaw =
            apiRes?.data && typeof apiRes.data === "object" && Object.keys(apiRes.data).length > 0
              ? apiRes.data
              : null;

          const serverSaved = apiRes?.headers?.["x-settings-saved"] === "true";

          if (nextRaw && Object.keys(nextRaw).length > 0) {
            const merged = mergeSettings(DEFAULT_SETTINGS, nextRaw);
            setSettings(merged);
            publishWidgetsConfig(merged.widgets);
            persistSettingsLocally(nextRaw);
          }

          // Hydrate Firestore public overrides only when the server has no saved settings yet,
          // or when Firestore has a strictly newer timestamp than the server copy.
          const isAdminPath =
            typeof window !== "undefined" &&
            window.location?.pathname?.startsWith("/admin");
          if (
            !isVitestEnv() &&
            (force || isAdminPath || (!hasInitialSettings && !serverSaved))
          ) {
            void import("../lib/firebase")
              .then(({ fetchPublicSiteConfigFromFirestore }) =>
                fetchPublicSiteConfigFromFirestore({ force }),
              )
              .then((cloudConfig) => {
                if (!cloudConfig || typeof cloudConfig !== "object") return;
                const { id: _cid, updatedAt: cloudUpdatedAt, ...cloudFields } = cloudConfig;
                if (Object.keys(cloudFields).length === 0) return;

                if (nextRaw && serverSaved) {
                  const serverMs = toEpochMs(nextRaw.updated_at);
                  const cloudMs = toEpochMs(cloudUpdatedAt);
                  // Keep authoritative server settings unless Firestore is genuinely newer
                  if (!cloudMs || (serverMs && serverMs >= cloudMs)) {
                    return;
                  }
                }

                const combined = nextRaw
                  ? serverSaved
                    ? mergeSettings(nextRaw, cloudFields)
                    : mergeSettings(nextRaw, cloudFields)
                  : cloudFields;
                const merged = mergeSettings(DEFAULT_SETTINGS, combined);
                setSettings(merged);
                publishWidgetsConfig(merged.widgets);
                persistSettingsLocally(combined);
              })
              .catch(() => {});
          }
        } catch (_) {
          /* keep defaults or cached settings */
        } finally {
          setLoading(false);
          inFlightRef.current = null;
        }
      })();
      inFlightRef.current = task;
      return task;
    },
    [hasInitialSettings, persistSettingsLocally],
  );

  const reload = useCallback(
    async (force = false) => {
      await fetchSettings(force);
      setSyncVersion((v) => v + 1);
      if (force) {
        broadcastSync("settings");
      }
    },
    [fetchSettings],
  );

  useEffect(() => {
    if (!hasInitialSettings) {
      const cached = readCachedSettings();
      if (cached) {
        setSettings(cached);
        publishWidgetsConfig(cached.widgets);
      }
      fetchSettings(false);
    } else {
      publishWidgetsConfig(settings.widgets);
      persistSettingsLocally(initialSettings);
    }
    const isAdminPath =
      typeof window !== "undefined" &&
      window.location?.pathname?.startsWith("/admin");
    if (!isAdminPath || isVitestEnv()) return () => {};
    const cancelIdle = scheduleIdleWork(() => {
      void import("../lib/firebase")
        .then(({ testConnection }) => testConnection())
        .catch(() => {});
    }, 2500);
    return cancelIdle;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchSettings, hasInitialSettings]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    let alive = true;

    const triggerRefresh = (forceFetch = false) => {
      if (!alive) return;
      fetchSettings(forceFetch);
      setSyncVersion((v) => v + 1);
    };

    const checkServerVersion = async () => {
      if (!alive || sseActiveRef.current) return;
      const now = Date.now();
      if (now - lastVersionCheckRef.current < 30000) return;
      lastVersionCheckRef.current = now;
      try {
        const res = await api.get("/sync/version", { params: { _t: now } });
        const v = Number(res.data?.version || 0);
        if (serverVersionRef.current !== null && v > serverVersionRef.current) {
          serverVersionRef.current = v;
          triggerRefresh(true);
        } else if (serverVersionRef.current === null && v > 0) {
          serverVersionRef.current = v;
        }
      } catch {
        // ignore transient network check errors
      }
    };

    let es = null;
    let sseErrors = 0;
    const cancelSseIdle = scheduleIdleWork(() => {
      if (!alive || typeof EventSource === "undefined") return;
      try {
        es = new EventSource("/api/sync/stream");
        es.addEventListener("sync", (ev) => {
          sseErrors = 0;
          sseActiveRef.current = true;
          try {
            const payload = JSON.parse(ev.data || "{}");
            const v = Number(payload.version || 0);
            if (serverVersionRef.current !== null && v > serverVersionRef.current) {
              serverVersionRef.current = v;
              triggerRefresh(true);
            } else if (serverVersionRef.current === null) {
              serverVersionRef.current = v;
            }
          } catch {
            // ignore malformed event data
          }
        });
        es.addEventListener("error", () => {
          sseErrors += 1;
          sseActiveRef.current = false;
          if (sseErrors >= 2 && es) {
            es.close();
            es = null;
          }
        });
      } catch {
        sseActiveRef.current = false;
        es = null;
      }
    }, 3500);

    let bc = null;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        bc = new BroadcastChannel(SYNC_CHANNEL);
        bc.onmessage = () => triggerRefresh(true);
      } catch {
        bc = null;
      }
    }

    const onStorage = (e) => {
      if (e.key === SYNC_STORAGE_KEY) triggerRefresh(true);
    };
    const onVisibility = () => {
      if (typeof document !== "undefined" && !document.hidden) {
        checkServerVersion();
      }
    };
    const onFocus = () => checkServerVersion();

    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", onFocus);
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", onVisibility);
    }

    return () => {
      alive = false;
      sseActiveRef.current = false;
      cancelSseIdle();
      if (es) es.close();
      if (bc) bc.close();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", onFocus);
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", onVisibility);
      }
    };
  }, [fetchSettings]);

  return (
    <SettingsContext.Provider
      value={{
        settings,
        leagueEnabled:
          typeof initialLeagueEnabled === "boolean" ? initialLeagueEnabled : null,
        loading,
        reload,
        applySettings,
        syncVersion,
      }}
    >
      {children}
    </SettingsContext.Provider>
  );
}

export const useSettings = () => useContext(SettingsContext);
