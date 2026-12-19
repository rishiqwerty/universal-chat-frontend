import type { InstalledModelRecord, LocalModelManifest } from "../types/model";
import { detectStorageBackends, sanitizeStoragePath } from "../utils/storage";

const DB_NAME = "neurarch-local-ai";
const DB_VERSION = 1;
const METADATA_STORE = "installed_models";
const FILES_STORE = "model_files";
const WEBLLM_CACHE_PREFIX = "webllm/";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available in this environment."));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(METADATA_STORE)) {
        db.createObjectStore(METADATA_STORE, { keyPath: "modelId" });
      }
      if (!db.objectStoreNames.contains(FILES_STORE)) {
        db.createObjectStore(FILES_STORE, { keyPath: "key" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB."));
  });
}

function txPromise<T>(tx: IDBTransaction, req?: IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve, reject) => {
    tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed."));
    tx.onabort = () => reject(tx.error ?? new Error("IndexedDB transaction aborted."));
    if (req) {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed."));
    } else {
      tx.oncomplete = () => resolve(undefined);
    }
  });
}

async function getOpfsModelDir(modelId: string, create = false): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  const base = await root.getDirectoryHandle("neurarch-models", { create });
  return base.getDirectoryHandle(sanitizeStoragePath(modelId), { create });
}

export class ModelStorage {
  async saveMetadata(record: InstalledModelRecord): Promise<void> {
    const db = await openDb();
    try {
      const tx = db.transaction(METADATA_STORE, "readwrite");
      tx.objectStore(METADATA_STORE).put(record);
      await txPromise(tx);
    } finally {
      db.close();
    }
  }

  async getMetadata(modelId: string): Promise<InstalledModelRecord | null> {
    try {
      const db = await openDb();
      try {
        const tx = db.transaction(METADATA_STORE, "readonly");
        const req = tx.objectStore(METADATA_STORE).get(modelId);
        const result = await txPromise<InstalledModelRecord>(tx, req);
        return result ?? null;
      } finally {
        db.close();
      }
    } catch {
      return null;
    }
  }

  async listInstalled(): Promise<InstalledModelRecord[]> {
    try {
      const db = await openDb();
      try {
        const tx = db.transaction(METADATA_STORE, "readonly");
        const req = tx.objectStore(METADATA_STORE).getAll();
        const result = await txPromise<InstalledModelRecord[]>(tx, req);
        return Array.isArray(result) ? result : [];
      } finally {
        db.close();
      }
    } catch {
      return [];
    }
  }

  async deleteMetadata(modelId: string): Promise<void> {
    try {
      const db = await openDb();
      try {
        const tx = db.transaction(METADATA_STORE, "readwrite");
        tx.objectStore(METADATA_STORE).delete(modelId);
        await txPromise(tx);
      } finally {
        db.close();
      }
    } catch {
      // ignore if DB unavailable
    }
  }

  /**
   * Stores an individual artifact file in OPFS when supported,
   * falling back to IndexedDB.
   */
  async writeFile(
    modelId: string,
    filePath: string,
    data: ArrayBuffer
  ): Promise<"opfs" | "indexeddb"> {
    const backends = detectStorageBackends();

    if (backends.hasOPFS) {
      try {
        const dir = await getOpfsModelDir(modelId, true);
        const fileHandle = await dir.getFileHandle(sanitizeStoragePath(filePath), { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(data);
        await writable.close();
        return "opfs";
      } catch {
        // Fall through to IndexedDB
      }
    }

    const db = await openDb();
    try {
      const tx = db.transaction(FILES_STORE, "readwrite");
      tx.objectStore(FILES_STORE).put({
        key: `${modelId}::${filePath}`,
        modelId,
        filePath,
        data,
        updatedAt: Date.now(),
      });
      await txPromise(tx);
      return "indexeddb";
    } finally {
      db.close();
    }
  }

  async hasFile(modelId: string, filePath: string, backend?: InstalledModelRecord["storageBackend"]): Promise<boolean> {
    if (backend === "opfs" || (!backend && detectStorageBackends().hasOPFS)) {
      try {
        const dir = await getOpfsModelDir(modelId, false);
        await dir.getFileHandle(sanitizeStoragePath(filePath), { create: false });
        return true;
      } catch {
        if (backend === "opfs") return false;
      }
    }

    if (backend === "indexeddb" || !backend) {
      try {
        const db = await openDb();
        try {
          const tx = db.transaction(FILES_STORE, "readonly");
          const req = tx.objectStore(FILES_STORE).getKey(`${modelId}::${filePath}`);
          const result = await txPromise(tx, req);
          return result !== undefined;
        } finally {
          db.close();
        }
      } catch {
        return false;
      }
    }

    return false;
  }

  /**
   * Checks whether a model's artifacts are still present in storage
   * (detects browser eviction or incomplete downloads).
   */
  async verifyModelPresent(manifest: LocalModelManifest): Promise<boolean> {
    const meta = await this.getMetadata(manifest.id);
    if (!meta || !meta.complete) return false;

    if (meta.storageBackend === "webllm-cache") {
      // Also verify WebLLM's Cache API still holds entries (detect eviction)
      if (typeof caches !== "undefined") {
        try {
          const cacheNames = await caches.keys();
          const webllmCaches = cacheNames.filter((n) => n.startsWith(WEBLLM_CACHE_PREFIX));
          if (webllmCaches.length === 0) {
            return false;
          }
          for (const name of webllmCaches) {
            const cache = await caches.open(name);
            const keys = await cache.keys();
            if (keys.some((req) => req.url.includes(manifest.id))) {
              return true;
            }
          }
          // Metadata says installed but cache evicted
          return false;
        } catch {
          return meta.complete;
        }
      }
      return meta.complete;
    }

    // Verify every file listed in metadata exists
    if (manifest.files.length === 0) return meta.complete;
    for (const file of manifest.files) {
      const exists = await this.hasFile(manifest.id, file.path, meta.storageBackend);
      if (!exists) return false;
    }
    return true;
  }

  async deleteModel(modelId: string): Promise<void> {
    // 1. Delete metadata
    await this.deleteMetadata(modelId);

    // 2. Delete OPFS directory if present
    if (detectStorageBackends().hasOPFS) {
      try {
        const root = await navigator.storage.getDirectory();
        const base = await root.getDirectoryHandle("neurarch-models", { create: false });
        await base.removeEntry(sanitizeStoragePath(modelId), { recursive: true });
      } catch {
        // Not present in OPFS
      }
    }

    // 3. Delete IndexedDB file entries
    try {
      const db = await openDb();
      try {
        const tx = db.transaction(FILES_STORE, "readwrite");
        const store = tx.objectStore(FILES_STORE);
        const req = store.getAllKeys();
        const keys = (await txPromise<IDBValidKey[]>(tx, req)) ?? [];
        const prefix = `${modelId}::`;
        for (const key of keys) {
          if (typeof key === "string" && key.startsWith(prefix)) {
            store.delete(key);
          }
        }
        await txPromise(tx);
      } finally {
        db.close();
      }
    } catch {
      // Ignore if DB unavailable
    }

    // 4. Delete matching WebLLM Cache API entries
    if (typeof caches !== "undefined") {
      try {
        const cacheNames = await caches.keys();
        for (const name of cacheNames) {
          if (!name.startsWith(WEBLLM_CACHE_PREFIX)) continue;
          const cache = await caches.open(name);
          const keys = await cache.keys();
          for (const req of keys) {
            if (req.url.includes(modelId)) {
              await cache.delete(req);
            }
          }
        }
      } catch {
        // Ignore cache API errors
      }
    }
  }

  async getTotalStoredBytes(): Promise<number> {
    const installed = await this.listInstalled();
    return installed.reduce((sum, item) => sum + (item.totalSizeBytes || 0), 0);
  }
}
