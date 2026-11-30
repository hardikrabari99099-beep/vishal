import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { contentDocs } from "../../db/schema";

type DocRecord = Record<string, unknown> & { id: string };

interface ContentStore {
  all: (collection: string) => Promise<DocRecord[]>;
  get: (collection: string, id: string) => Promise<DocRecord | null>;
  put: (collection: string, doc: DocRecord) => Promise<DocRecord>;
  del: (collection: string, id: string) => Promise<unknown>;
  delAll: (collection: string) => Promise<unknown>;
  findOne: (
    collection: string,
    predicate: (doc: DocRecord) => boolean,
  ) => Promise<DocRecord | null>;
}

const CATALOG_COLLECTIONS = new Set([
  "settings",
  "certificates",
  "weekly_payouts",
  "stories",
  "system_meta",
]);

type CacheEntry<T> = { value: T; expiresAt: number };

const STORE_CACHE_KEY = "__indifundedContentStoreCache";
const cacheState: {
  all: Map<string, CacheEntry<DocRecord[]>>;
  doc: Map<string, CacheEntry<DocRecord | null>>;
  inFlightAll: Map<string, Promise<DocRecord[]>>;
  inFlightDoc: Map<string, Promise<DocRecord | null>>;
} =
  ((globalThis as Record<string, unknown>)[STORE_CACHE_KEY] as {
    all: Map<string, CacheEntry<DocRecord[]>>;
    doc: Map<string, CacheEntry<DocRecord | null>>;
    inFlightAll: Map<string, Promise<DocRecord[]>>;
    inFlightDoc: Map<string, Promise<DocRecord | null>>;
  }) ||
  (((globalThis as Record<string, unknown>)[STORE_CACHE_KEY] = {
    all: new Map(),
    doc: new Map(),
    inFlightAll: new Map(),
    inFlightDoc: new Map(),
  }) as {
    all: Map<string, CacheEntry<DocRecord[]>>;
    doc: Map<string, CacheEntry<DocRecord | null>>;
    inFlightAll: Map<string, Promise<DocRecord[]>>;
    inFlightDoc: Map<string, Promise<DocRecord | null>>;
  });

function ttlFor(collection: string): number {
  return CATALOG_COLLECTIONS.has(collection) ? 120_000 : 20_000;
}

function invalidateCollection(collection: string, id?: string) {
  cacheState.all.delete(collection);
  if (id !== undefined) {
    cacheState.doc.delete(`${collection}:${id}`);
    return;
  }
  const prefix = `${collection}:`;
  for (const k of cacheState.doc.keys()) {
    if (k.startsWith(prefix)) cacheState.doc.delete(k);
  }
}

export function clearContentStoreCache() {
  cacheState.all.clear();
  cacheState.doc.clear();
  cacheState.inFlightAll.clear();
  cacheState.inFlightDoc.clear();
}

export function persistentContentStore(fallback: ContentStore): ContentStore {
  const persistentCollections = new Set([
    "settings",
    "stories",
    "users",
    "local_credentials",
    "trader_accounts",
    "orders",
    "virtual_orders",
    "virtual_positions",
    "virtual_trades",
    "fund_transactions",
    "payout_requests",
    "referrals",
    "journal_entries",
    "risk_events",
    "risk_breaches",
    "user_notifications",
    "support_tickets",
    "certificates",
    "insights",
    "leads",
    "league_registrations",
    "weekly_payouts",
    "ai_revisions",
    "system_meta",
  ]);
  const persistent = (collection: string) =>
    persistentCollections.has(collection);
  const all = async (collection: string): Promise<DocRecord[]> => {
    if (!persistent(collection)) return fallback.all(collection);
    const nowMs = Date.now();
    const cached = cacheState.all.get(collection);
    if (cached && cached.expiresAt > nowMs) {
      return cached.value;
    }
    const pending = cacheState.inFlightAll.get(collection);
    if (pending) return pending;
    const task = (async () => {
      try {
        const rows = await db
          .select()
          .from(contentDocs)
          .where(eq(contentDocs.collection, collection));
        const list = rows.map((row) => row.data as DocRecord);
        const exp = Date.now() + ttlFor(collection);
        cacheState.all.set(collection, { value: list, expiresAt: exp });
        for (const item of list) {
          if (item && item.id) {
            cacheState.doc.set(`${collection}:${String(item.id)}`, {
              value: item,
              expiresAt: exp,
            });
          }
        }
        return list;
      } catch {
        return fallback.all(collection);
      } finally {
        cacheState.inFlightAll.delete(collection);
      }
    })();
    cacheState.inFlightAll.set(collection, task);
    return task;
  };
  const get = async (
    collection: string,
    id: string,
  ): Promise<DocRecord | null> => {
    if (!persistent(collection)) return fallback.get(collection, id);
    const docKey = `${collection}:${String(id)}`;
    const nowMs = Date.now();
    const cached = cacheState.doc.get(docKey);
    if (cached && cached.expiresAt > nowMs) {
      return cached.value;
    }
    const colCached = cacheState.all.get(collection);
    if (colCached && colCached.expiresAt > nowMs) {
      const hit =
        colCached.value.find((item) => String(item?.id) === String(id)) ?? null;
      cacheState.doc.set(docKey, {
        value: hit,
        expiresAt: colCached.expiresAt,
      });
      return hit;
    }
    const pending = cacheState.inFlightDoc.get(docKey);
    if (pending) return pending;
    const task = (async () => {
      try {
        const rows = await db
          .select()
          .from(contentDocs)
          .where(
            and(
              eq(contentDocs.collection, collection),
              eq(contentDocs.id, String(id)),
            ),
          );
        const doc = (rows[0]?.data as DocRecord | undefined) ?? null;
        cacheState.doc.set(docKey, {
          value: doc,
          expiresAt: Date.now() + ttlFor(collection),
        });
        return doc;
      } catch {
        return fallback.get(collection, id);
      } finally {
        cacheState.inFlightDoc.delete(docKey);
      }
    })();
    cacheState.inFlightDoc.set(docKey, task);
    return task;
  };
  const put = async (
    collection: string,
    doc: DocRecord,
  ): Promise<DocRecord> => {
    invalidateCollection(collection);
    if (!persistent(collection)) return fallback.put(collection, doc);
    try {
      await db
        .insert(contentDocs)
        .values({ collection, id: String(doc.id), data: doc })
        .onConflictDoUpdate({
          target: [contentDocs.collection, contentDocs.id],
          set: { data: doc },
        });
      cacheState.doc.set(`${collection}:${String(doc.id)}`, {
        value: doc,
        expiresAt: Date.now() + ttlFor(collection),
      });
      return doc;
    } catch {
      return fallback.put(collection, doc);
    }
  };
  const del = async (collection: string, id: string) => {
    invalidateCollection(collection, String(id));
    if (!persistent(collection)) return fallback.del(collection, id);
    try {
      return await db
        .delete(contentDocs)
        .where(
          and(
            eq(contentDocs.collection, collection),
            eq(contentDocs.id, String(id)),
          ),
        );
    } catch {
      return fallback.del(collection, id);
    }
  };
  const delAll = async (collection: string) => {
    invalidateCollection(collection);
    if (!persistent(collection)) return fallback.delAll(collection);
    try {
      return await db
        .delete(contentDocs)
        .where(eq(contentDocs.collection, collection));
    } catch {
      return fallback.delAll(collection);
    }
  };
  const findOne = async (
    collection: string,
    predicate: (doc: DocRecord) => boolean,
  ) => (await all(collection)).find(predicate) || null;
  return { all, get, put, del, delAll, findOne };
}
