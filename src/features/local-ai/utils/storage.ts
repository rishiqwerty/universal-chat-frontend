export type StorageBackend = "opfs" | "indexeddb" | "cache";

export function detectStorageBackends(): {
  hasOPFS: boolean;
  hasIndexedDB: boolean;
  hasCacheAPI: boolean;
  preferred: StorageBackend | null;
} {
  const hasOPFS =
    typeof navigator !== "undefined" &&
    typeof navigator.storage?.getDirectory === "function";
  const hasIndexedDB = typeof indexedDB !== "undefined";
  const hasCacheAPI = typeof caches !== "undefined";

  let preferred: StorageBackend | null = null;
  if (hasOPFS) preferred = "opfs";
  else if (hasIndexedDB) preferred = "indexeddb";
  else if (hasCacheAPI) preferred = "cache";

  return { hasOPFS, hasIndexedDB, hasCacheAPI, preferred };
}

export async function getStorageEstimate(): Promise<{
  quotaBytes: number | null;
  usageBytes: number | null;
  availableBytes: number | null;
}> {
  if (typeof navigator === "undefined" || typeof navigator.storage?.estimate !== "function") {
    return { quotaBytes: null, usageBytes: null, availableBytes: null };
  }
  try {
    const est = await navigator.storage.estimate();
    const quotaBytes = typeof est.quota === "number" ? est.quota : null;
    const usageBytes = typeof est.usage === "number" ? est.usage : null;
    const availableBytes =
      quotaBytes !== null && usageBytes !== null ? Math.max(0, quotaBytes - usageBytes) : null;
    return { quotaBytes, usageBytes, availableBytes };
  } catch {
    return { quotaBytes: null, usageBytes: null, availableBytes: null };
  }
}

export async function checkOrRequestPersistentStorage(request = false): Promise<boolean | null> {
  if (typeof navigator === "undefined" || !navigator.storage) {
    return null;
  }
  try {
    if (typeof navigator.storage.persisted === "function") {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    if (request && typeof navigator.storage.persist === "function") {
      return await navigator.storage.persist();
    }
    return false;
  } catch {
    return null;
  }
}

export function sanitizeStoragePath(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9._-]/g, "_");
}
