import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  inMemoryPersistence,
  indexedDBLocalPersistence,
  initializeAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from "firebase/auth";
import {
  collection,
  deleteDoc,
  doc,
  type FirestoreSettings,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  getRuntimeAdminGoogleAccess,
  isAuthorizedAdminEmail,
  isBootstrappedAdminEmail,
  sanitizeAdminRecordPayload,
  sanitizeBlogPayload,
  sanitizeCertificatePayload,
  sanitizeId,
  sanitizePlanPayload,
  sanitizeSiteConfigPayload,
  sanitizeUserPrivatePayload,
  sanitizeUserPublicPayload,
  setRuntimeAdminGoogleAccess,
} from "./firebase-schema";

export {
  setRuntimeAdminGoogleAccess as syncRuntimeGoogleAdminConfig,
  getRuntimeAdminGoogleAccess,
};

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreDb() {
  const isBrowser = typeof window !== "undefined" && !isVitestEnv();
  if (isBrowser) {
    try {
      const settings: FirestoreSettings & { useFetchStreams?: boolean } = {
        experimentalForceLongPolling: true,
        useFetchStreams: false,
      };
      return initializeFirestore(
        app,
        settings,
        firebaseConfig.firestoreDatabaseId,
      );
    } catch {
      return getFirestore(app, firebaseConfig.firestoreDatabaseId);
    }
  }
  return getFirestore(app, firebaseConfig.firestoreDatabaseId);
}

function createFirebaseAuth() {
  if (typeof window === "undefined" || isVitestEnv()) {
    return getAuth(app);
  }
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
        inMemoryPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
    });
  } catch {
    return getAuth(app);
  }
}

// CRITICAL: Always bind the provisioned named Firestore database from firebase-applet-config.json
export const db = createFirestoreDb();
export const auth = createFirebaseAuth();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) ?? [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error: ", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

function isVitestEnv(): boolean {
  return (
    typeof process !== "undefined" &&
    Boolean(process.env["VITEST"] || process.env["NODE_ENV"] === "test")
  );
}

const FB_CONN_SESSION_KEY = "if_fb_conn_checked_v1";
const FB_SITE_CFG_CACHE_KEY = "if_fb_site_config_v1";
const FB_SITE_CFG_TTL_MS = 300_000;
let connectionTested = false;
let memSiteConfigCache: {
  data: Record<string, unknown> | null;
  ts: number;
} | null = null;
let inflightSiteConfigRead: Promise<Record<string, unknown> | null> | null =
  null;

function readCachedSiteConfig(): {
  data: Record<string, unknown> | null;
  ts: number;
} | null {
  const nowMs = Date.now();
  if (
    memSiteConfigCache &&
    nowMs - memSiteConfigCache.ts < FB_SITE_CFG_TTL_MS
  ) {
    return memSiteConfigCache;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw =
      window.sessionStorage.getItem(FB_SITE_CFG_CACHE_KEY) ||
      window.localStorage.getItem(FB_SITE_CFG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      data?: Record<string, unknown> | null;
      ts?: number;
    };
    if (
      parsed &&
      typeof parsed.ts === "number" &&
      nowMs - parsed.ts < FB_SITE_CFG_TTL_MS
    ) {
      memSiteConfigCache = { data: parsed.data ?? null, ts: parsed.ts };
      return memSiteConfigCache;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedSiteConfig(data: Record<string, unknown> | null) {
  const entry = { data, ts: Date.now() };
  memSiteConfigCache = entry;
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(entry);
    try {
      window.sessionStorage.setItem(FB_SITE_CFG_CACHE_KEY, serialized);
    } catch {
      // ignore
    }
    try {
      window.localStorage.setItem(FB_SITE_CFG_CACHE_KEY, serialized);
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

export async function testConnection(): Promise<boolean> {
  if (typeof window === "undefined" || isVitestEnv()) return false;
  if (connectionTested) return true;
  try {
    if (window.sessionStorage.getItem(FB_CONN_SESSION_KEY) === "1") {
      connectionTested = true;
      return true;
    }
  } catch {
    // ignore storage access errors
  }
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, "test", "connection"));
    try {
      window.sessionStorage.setItem(FB_CONN_SESSION_KEY, "1");
    } catch {
      // ignore
    }
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      console.error("Please check your Firebase configuration.");
    }
    return false;
  }
}

export function isFirebaseAdminUser(
  user: FirebaseUser | null | undefined = auth.currentUser,
) {
  return Boolean(user?.emailVerified && isAuthorizedAdminEmail(user.email));
}

export async function registerFirestoreAdminUid(
  targetUid: string,
  targetEmail: string,
  addedByEmail?: string | null,
): Promise<boolean> {
  if (
    typeof window === "undefined" ||
    isVitestEnv() ||
    !targetUid ||
    !targetEmail ||
    !isFirebaseAdminUser(auth.currentUser)
  ) {
    return false;
  }
  const safeUid = sanitizeId(targetUid, targetUid, 128);
  const cleanEmail = String(targetEmail).trim().toLowerCase().slice(0, 200);
  const cleanAddedBy =
    String(addedByEmail || auth.currentUser?.email || BOOTSTRAPPED_ADMIN_EMAIL)
      .trim()
      .toLowerCase()
      .slice(0, 200) || BOOTSTRAPPED_ADMIN_EMAIL;
  try {
    await setDoc(doc(db, "admins", safeUid), {
      uid: safeUid,
      email: cleanEmail,
      addedBy: cleanAddedBy,
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.warn("[firebase] Deferred /admins UID registration:", err);
    return false;
  }
}

export function subscribeFirebaseAuthState(
  callback: (user: FirebaseUser | null) => void,
) {
  return onAuthStateChanged(auth, callback);
}

export async function signInWithGooglePopup() {
  googleProvider.setCustomParameters({ prompt: "select_account" });
  return signInWithPopup(auth, googleProvider);
}

export async function signOutFirebaseSafely() {
  try {
    await firebaseSignOut(auth);
  } catch (err) {
    console.warn("[firebase] Sign-out error handled gracefully:", err);
  }
}

export async function upsertUserProfileInFirestore(firebaseUser: FirebaseUser) {
  if (!firebaseUser?.uid) return null;
  const uid = sanitizeId(firebaseUser.uid, firebaseUser.uid);
  const profileSig = `${firebaseUser.displayName || ""}|${firebaseUser.email || ""}|${firebaseUser.phoneNumber || ""}|${Boolean(firebaseUser.emailVerified)}`;
  const sessKey = `if_fb_profile_synced_v1_${uid}`;
  if (typeof window !== "undefined" && !isVitestEnv()) {
    try {
      const cachedRaw = window.sessionStorage.getItem(sessKey);
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw) as {
          sig?: string;
          payload?: Record<string, unknown>;
        };
        if (parsed?.sig === profileSig && parsed?.payload) {
          return parsed.payload;
        }
      }
    } catch {
      // ignore storage errors
    }
  }
  const userPath = `users/${uid}`;
  const privatePath = `users/${uid}/private/info`;
  const isAdminEmail =
    Boolean(firebaseUser.emailVerified) &&
    isAuthorizedAdminEmail(firebaseUser.email);

  let existingPublic = null;
  try {
    const snap = await getDoc(doc(db, "users", uid));
    if (snap.exists()) existingPublic = snap.data();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, userPath);
  }

  const publicPayload = sanitizeUserPublicPayload({
    uid,
    displayName: firebaseUser.displayName,
    email: firebaseUser.email,
    role: isAdminEmail
      ? "admin"
      : existingPublic?.["role"] === "admin"
        ? "admin"
        : "user",
  });

  if (!existingPublic) {
    try {
      await setDoc(doc(db, "users", uid), {
        ...publicPayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  } else {
    try {
      await updateDoc(doc(db, "users", uid), {
        displayName: publicPayload.displayName,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  }

  let existingPrivate = null;
  try {
    const privSnap = await getDoc(doc(db, "users", uid, "private", "info"));
    if (privSnap.exists()) existingPrivate = privSnap.data();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, privatePath);
  }

  const privatePayload = sanitizeUserPrivatePayload({
    uid,
    email: firebaseUser.email || `${uid}@users.indifunded.com`,
    phone: firebaseUser.phoneNumber || "",
    kycStatus: "none",
  });

  if (!existingPrivate) {
    try {
      await setDoc(doc(db, "users", uid, "private", "info"), {
        ...privatePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, privatePath);
    }
  } else {
    try {
      await updateDoc(doc(db, "users", uid, "private", "info"), {
        email: privatePayload.email,
        phone: privatePayload.phone,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, privatePath);
    }
  }

  if (typeof window !== "undefined" && !isVitestEnv()) {
    try {
      window.sessionStorage.setItem(
        sessKey,
        JSON.stringify({ sig: profileSig, payload: publicPayload }),
      );
    } catch {
      // ignore storage errors
    }
  }
  return publicPayload;
}

export async function fetchPublicSiteConfigFromFirestore(
  options: { force?: boolean } = {},
): Promise<Record<string, unknown> | null> {
  if (typeof window === "undefined" || isVitestEnv()) return null;
  const force = Boolean(options?.force);
  if (!force) {
    const cached = readCachedSiteConfig();
    if (cached) return cached.data;
  }
  if (inflightSiteConfigRead && !force) return inflightSiteConfigRead;
  const path = "site_config/public";
  const task = (async () => {
    try {
      const snap = await getDoc(doc(db, "site_config", "public"));
      const data = snap.exists() ? snap.data() : null;
      const normalized =
        data && typeof data === "object"
          ? (data as Record<string, unknown>)
          : null;
      writeCachedSiteConfig(normalized);
      return normalized;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/offline|unavailable|network/i.test(msg)) return null;
      handleFirestoreError(err, OperationType.GET, path);
    } finally {
      inflightSiteConfigRead = null;
    }
  })();
  inflightSiteConfigRead = task;
  return task;
}

export async function savePublicSiteConfigToFirestore(
  settings: Record<string, unknown>,
) {
  const path = "site_config/public";
  const sanitized = sanitizeSiteConfigPayload(settings, "public");
  try {
    await setDoc(doc(db, "site_config", "public"), {
      ...sanitized,
      id: "public",
      updatedAt: serverTimestamp(),
    });
    writeCachedSiteConfig({ ...sanitized, id: "public" });
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

const FB_PLANS_CACHE_KEY = "if_fb_plans_v1";
const FB_PLANS_TTL_MS = 60_000;
let memPlansCache: { data: Record<string, unknown>[]; ts: number } | null =
  null;
let inflightPlansRead: Promise<Record<string, unknown>[]> | null = null;

function readCachedPlans(): Record<string, unknown>[] | null {
  const nowMs = Date.now();
  if (memPlansCache && nowMs - memPlansCache.ts < FB_PLANS_TTL_MS) {
    return memPlansCache.data;
  }
  if (typeof window === "undefined") return null;
  try {
    const raw =
      window.sessionStorage.getItem(FB_PLANS_CACHE_KEY) ||
      window.localStorage.getItem(FB_PLANS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      data?: Record<string, unknown>[];
      ts?: number;
    };
    if (
      parsed &&
      typeof parsed.ts === "number" &&
      nowMs - parsed.ts < FB_PLANS_TTL_MS &&
      Array.isArray(parsed.data)
    ) {
      memPlansCache = { data: parsed.data, ts: parsed.ts };
      return parsed.data;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function writeCachedPlans(data: Record<string, unknown>[]) {
  const entry = { data, ts: Date.now() };
  memPlansCache = entry;
  if (typeof window === "undefined") return;
  try {
    const serialized = JSON.stringify(entry);
    try {
      window.sessionStorage.setItem(FB_PLANS_CACHE_KEY, serialized);
    } catch {
      // ignore
    }
    try {
      window.localStorage.setItem(FB_PLANS_CACHE_KEY, serialized);
    } catch {
      // ignore
    }
  } catch {
    // ignore
  }
}

function clearCachedPlans() {
  memPlansCache = null;
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(FB_PLANS_CACHE_KEY);
  } catch {
    // ignore
  }
  try {
    window.localStorage.removeItem(FB_PLANS_CACHE_KEY);
  } catch {
    // ignore
  }
}

export async function saveFundingProductsToFirestore(
  fundingProducts: Record<string, unknown>,
) {
  const existing = await fetchPublicSiteConfigFromFirestore({
    force: true,
  }).catch(() => null);
  const base: Record<string, unknown> = {};
  if (existing && typeof existing === "object") {
    for (const [k, v] of Object.entries(existing)) {
      if (k !== "id" && k !== "updatedAt") base[k] = v;
    }
  }
  base["funding_products"] = fundingProducts;
  return savePublicSiteConfigToFirestore(base);
}

export async function fetchPublicPlansFromFirestore(
  options: { force?: boolean } = {},
): Promise<Record<string, unknown>[]> {
  if (typeof window === "undefined" || isVitestEnv()) return [];
  const force = Boolean(options?.force);
  if (!force) {
    const cached = readCachedPlans();
    if (cached) return cached;
  }
  if (inflightPlansRead && !force) return inflightPlansRead;
  const path = "plans";
  const task = (async () => {
    try {
      const q = query(collection(db, path), where("account_size", ">=", 0));
      const snap = await getDocs(q);
      const list = snap.docs
        .map((d) => d.data() as Record<string, unknown>)
        .sort((a, b) => Number(a["order"] ?? 0) - Number(b["order"] ?? 0));
      writeCachedPlans(list);
      return list;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/offline|unavailable|network|quota|permission/i.test(msg)) return [];
      handleFirestoreError(err, OperationType.LIST, path);
    } finally {
      inflightPlansRead = null;
    }
  })();
  inflightPlansRead = task;
  return task;
}

export async function savePlanToFirestore(plan: Record<string, unknown>) {
  const sanitized = sanitizePlanPayload(plan);
  const planId = String(sanitized["id"]);
  const path = `plans/${planId}`;
  try {
    await setDoc(doc(db, "plans", planId), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
    clearCachedPlans();
    return sanitized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePlanFromFirestore(planId: string) {
  const safeId = sanitizeId(planId, "plan");
  const path = `plans/${safeId}`;
  try {
    await deleteDoc(doc(db, "plans", safeId));
    clearCachedPlans();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchPublishedBlogsFromFirestore(): Promise<
  Record<string, unknown>[]
> {
  if (typeof window === "undefined" || isVitestEnv()) return [];
  const path = "blogs";
  try {
    const q = query(collection(db, path), where("published", "==", true));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Record<string, unknown>);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/offline|unavailable|network/i.test(msg)) return [];
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveBlogToFirestore(blog: Record<string, unknown>) {
  const sanitized = sanitizeBlogPayload(blog);
  const blogId = String(sanitized["id"]);
  const path = `blogs/${blogId}`;
  try {
    await setDoc(doc(db, "blogs", blogId), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteBlogFromFirestore(blogId: string) {
  const safeId = sanitizeId(blogId, "blog");
  const path = `blogs/${safeId}`;
  try {
    await deleteDoc(doc(db, "blogs", safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchVisibleCertificatesFromFirestore(): Promise<
  Record<string, unknown>[]
> {
  if (typeof window === "undefined" || isVitestEnv()) return [];
  const path = "certificates";
  try {
    const q = query(collection(db, path), where("visible", "==", true));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Record<string, unknown>);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/offline|unavailable|network/i.test(msg)) return [];
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveCertificateToFirestore(
  cert: Record<string, unknown>,
) {
  const sanitized = sanitizeCertificatePayload(cert);
  const certId = String(sanitized["id"]);
  const path = `certificates/${certId}`;
  try {
    await setDoc(doc(db, "certificates", certId), {
      ...sanitized,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteCertificateFromFirestore(certId: string) {
  const safeId = sanitizeId(certId, "cert");
  const path = `certificates/${safeId}`;
  try {
    await deleteDoc(doc(db, "certificates", safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchMyTraderAccountsFromFirestore(
  uid: string,
): Promise<Record<string, unknown>[]> {
  if (typeof window === "undefined" || isVitestEnv() || !uid) return [];
  const safeUid = sanitizeId(uid, uid);
  const path = "trader_accounts";
  try {
    const q = query(collection(db, path), where("uid", "==", safeUid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function syncCollectionsToFirestore(
  collectionsMap: Record<string, Record<string, unknown>[]>,
  siteSettings?: Record<string, unknown> | null,
): Promise<{ syncedCount: number; updatedAt: string }> {
  const currentUser = auth.currentUser;
  if (!isFirebaseAdminUser(currentUser)) {
    throw new Error(
      "Sign in with your verified Google Admin account (e.g., rubifunded@gmail.com or indifunded@gmail.com) first.",
    );
  }
  const updatedBy = currentUser?.email || BOOTSTRAPPED_ADMIN_EMAIL;
  const tasks: Array<() => Promise<unknown>> = [];

  if (
    siteSettings &&
    typeof siteSettings === "object" &&
    Object.keys(siteSettings).length > 0
  ) {
    tasks.push(() => savePublicSiteConfigToFirestore(siteSettings));
  }

  for (const [colName, docs] of Object.entries(collectionsMap || {})) {
    if (!Array.isArray(docs)) continue;
    for (const rawDoc of docs) {
      if (!rawDoc || typeof rawDoc !== "object") continue;
      if (colName === "plans") {
        tasks.push(() => savePlanToFirestore(rawDoc));
      } else if (colName === "blogs") {
        tasks.push(() => saveBlogToFirestore(rawDoc));
      } else if (colName === "certificates") {
        tasks.push(() => saveCertificateToFirestore(rawDoc));
      }
      const record = sanitizeAdminRecordPayload(colName, rawDoc, updatedBy);
      const recordId = record.id;
      tasks.push(async () => {
        try {
          await setDoc(doc(db, "admin_records", recordId), {
            ...record,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(
            err,
            OperationType.WRITE,
            `admin_records/${recordId}`,
          );
        }
      });
    }
  }

  const chunkSize = 12;
  for (let i = 0; i < tasks.length; i += chunkSize) {
    await Promise.all(tasks.slice(i, i + chunkSize).map((fn) => fn()));
  }

  return { syncedCount: tasks.length, updatedAt: new Date().toISOString() };
}

async function readAdminRecordsDocs() {
  const path = "admin_records";
  const currentEmail = auth.currentUser?.email || "";
  try {
    return await getDocs(collection(db, path));
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isPermDenied =
      /permission[-_ ]denied|missing or insufficient permissions/i.test(msg);
    if (
      isPermDenied &&
      currentEmail &&
      !isBootstrappedAdminEmail(currentEmail)
    ) {
      const q = query(
        collection(db, path),
        where("updatedBy", "==", currentEmail),
      );
      return await getDocs(q);
    }
    throw err;
  }
}

export async function fetchCloudDatabaseSummary(): Promise<{
  connected: boolean;
  email: string;
  totalRecords: number;
  counts: Record<string, number>;
  error?: string;
}> {
  if (
    typeof window === "undefined" ||
    isVitestEnv() ||
    !isFirebaseAdminUser()
  ) {
    return {
      connected: false,
      email: auth.currentUser?.email || "",
      totalRecords: 0,
      counts: {},
    };
  }
  const path = "admin_records";
  try {
    const snap = await readAdminRecordsDocs();
    const counts: Record<string, number> = {};
    for (const d of snap.docs) {
      const data = d.data() as Record<string, unknown>;
      const col = String(data["collection"] || "unknown");
      counts[col] = (counts[col] || 0) + 1;
    }
    return {
      connected: true,
      email: auth.currentUser?.email || BOOTSTRAPPED_ADMIN_EMAIL,
      totalRecords: snap.size,
      counts,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (/offline|unavailable|network/i.test(msg)) {
      return {
        connected: false,
        email: auth.currentUser?.email || "",
        totalRecords: 0,
        counts: {},
        error: msg,
      };
    }
    const errInfo = {
      error: msg,
      authInfo: {
        userId: auth.currentUser?.uid ?? null,
        email: auth.currentUser?.email ?? null,
        emailVerified: auth.currentUser?.emailVerified ?? null,
      },
      operationType: OperationType.LIST,
      path,
    };
    console.error("Firestore Error: ", JSON.stringify(errInfo));
    return {
      connected: true,
      email: auth.currentUser?.email || "",
      totalRecords: 0,
      counts: {},
      error: msg,
    };
  }
}

export async function fetchCloudDatabaseSnapshot(): Promise<{
  collections: Record<string, Record<string, unknown>[]>;
  siteConfig: Record<string, unknown> | null;
  totalRecords: number;
}> {
  if (!isFirebaseAdminUser()) {
    throw new Error("Sign in with an authorized Google Admin account first.");
  }
  const path = "admin_records";
  try {
    const [recordsSnap, siteConfig] = await Promise.all([
      readAdminRecordsDocs(),
      fetchPublicSiteConfigFromFirestore().catch(() => null),
    ]);
    const collections: Record<string, Record<string, unknown>[]> = {};
    for (const d of recordsSnap.docs) {
      const data = d.data() as Record<string, unknown>;
      const colName = String(data["collection"] || "").trim();
      const payload = data["payload"];
      if (
        !colName ||
        !payload ||
        typeof payload !== "object" ||
        Array.isArray(payload)
      )
        continue;
      if (!collections[colName]) collections[colName] = [];
      collections[colName]!.push(payload as Record<string, unknown>);
    }
    return { collections, siteConfig, totalRecords: recordsSnap.size };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
