import type { DownloadProgress, InstalledModelRecord, LocalModelManifest } from "../types/model";
import { getManifestTotalBytes, isHttpsUrl, verifyChecksum } from "../utils/manifest";
import { checkOrRequestPersistentStorage, getStorageEstimate } from "../utils/storage";
import { ModelStorage } from "./ModelStorage";

export interface DownloadOptions {
  onProgress?: (progress: DownloadProgress) => void;
  signal?: AbortSignal;
  /**
   * Custom fetch implementation (useful for unit testing).
   */
  fetchImpl?: typeof fetch;
}

export class ModelDownloader {
  private readonly storage: ModelStorage;
  private readonly inFlight = new Map<string, Promise<InstalledModelRecord>>();

  constructor(storage: ModelStorage) {
    this.storage = storage;
  }

  isDownloading(modelId: string): boolean {
    return this.inFlight.has(modelId);
  }

  /**
   * Downloads all files listed in a model manifest with:
   * - duplicate-download prevention
   * - storage quota pre-check
   * - HTTPS enforcement
   * - streaming byte progress reporting
   * - file size and optional SHA-256 checksum verification
   * - metadata persistence on completion
   */
  async download(
    manifest: LocalModelManifest,
    options?: DownloadOptions
  ): Promise<InstalledModelRecord> {
    const existing = this.inFlight.get(manifest.id);
    if (existing) {
      return existing;
    }

    const promise = this.performDownload(manifest, options).finally(() => {
      this.inFlight.delete(manifest.id);
    });

    this.inFlight.set(manifest.id, promise);
    return promise;
  }

  private async performDownload(
    manifest: LocalModelManifest,
    options?: DownloadOptions
  ): Promise<InstalledModelRecord> {
    const fetchFn = options?.fetchImpl ?? fetch;
    const totalExpectedBytes = getManifestTotalBytes(manifest);

    // Request persistent storage (best-effort)
    await checkOrRequestPersistentStorage(true);

    // Check available browser storage quota before downloading
    const estimate = await getStorageEstimate();
    if (estimate.availableBytes !== null && estimate.availableBytes < totalExpectedBytes) {
      throw new Error(
        `Insufficient storage to download ${manifest.name}. Free up space and try again.`
      );
    }

    // Validate all URLs are HTTPS
    for (const file of manifest.files) {
      if (!isHttpsUrl(file.url)) {
        throw new Error(`Refusing insecure download URL for ${file.path}. HTTPS is required.`);
      }
    }

    let loadedBytes = 0;
    let storageBackend: InstalledModelRecord["storageBackend"] = "indexeddb";
    const recordedFiles: InstalledModelRecord["files"] = [];

    for (let i = 0; i < manifest.files.length; i++) {
      const file = manifest.files[i];
      if (options?.signal?.aborted) {
        throw new DOMException("Download cancelled by user.", "AbortError");
      }

      const response = await fetchFn(file.url, {
        method: "GET",
        signal: options?.signal,
      });

      if (!response.ok) {
        throw new Error(
          `Failed to download ${file.path} (HTTP ${response.status}). Check your connection and retry.`
        );
      }

      const buffer = await this.readResponseWithProgress(
        response,
        file.sizeBytes,
        (delta) => {
          loadedBytes += delta;
          options?.onProgress?.({
            modelId: manifest.id,
            loadedBytes: Math.min(loadedBytes, totalExpectedBytes),
            totalBytes: totalExpectedBytes,
            progress:
              totalExpectedBytes > 0
                ? Math.min(1, loadedBytes / totalExpectedBytes)
                : 0,
            currentFile: file.path,
            fileIndex: i + 1,
            totalFiles: manifest.files.length,
          });
        },
        options?.signal
      );

      // Verify exact byte size when manifest specifies > 0
      if (file.sizeBytes > 0 && buffer.byteLength !== file.sizeBytes) {
        throw new Error(
          `Downloaded file "${file.path}" appears corrupted or incomplete (expected ${file.sizeBytes} bytes, got ${buffer.byteLength}).`
        );
      }

      // Verify SHA-256 checksum if provided
      let verified = false;
      if (file.checksum) {
        const ok = await verifyChecksum(buffer, file.checksum);
        if (!ok) {
          throw new Error(
            `Checksum mismatch for "${file.path}". Download may be corrupted or tampered with.`
          );
        }
        verified = true;
      }

      // Persist file to OPFS / IndexedDB
      storageBackend = await this.storage.writeFile(manifest.id, file.path, buffer);

      recordedFiles.push({
        path: file.path,
        sizeBytes: buffer.byteLength,
        checksum: file.checksum,
        verified,
      });
    }

    const record: InstalledModelRecord = {
      modelId: manifest.id,
      version: manifest.version,
      engine: manifest.engine,
      totalSizeBytes: recordedFiles.reduce((sum, f) => sum + f.sizeBytes, 0) || totalExpectedBytes,
      downloadedAt: new Date().toISOString(),
      storageBackend,
      files: recordedFiles,
      complete: true,
    };

    await this.storage.saveMetadata(record);

    options?.onProgress?.({
      modelId: manifest.id,
      loadedBytes: totalExpectedBytes,
      totalBytes: totalExpectedBytes,
      progress: 1,
    });

    return record;
  }

  private async readResponseWithProgress(
    response: Response,
    fallbackSize: number,
    onBytes: (delta: number) => void,
    signal?: AbortSignal
  ): Promise<ArrayBuffer> {
    if (!response.body || typeof response.body.getReader !== "function") {
      const buf = await response.arrayBuffer();
      onBytes(buf.byteLength || fallbackSize);
      return buf;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;

    while (true) {
      if (signal?.aborted) {
        await reader.cancel().catch(() => {});
        throw new DOMException("Download cancelled by user.", "AbortError");
      }
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        total += value.byteLength;
        onBytes(value.byteLength);
      }
    }

    const combined = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return combined.buffer;
  }
}
