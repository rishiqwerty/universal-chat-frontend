import { detectDeviceCapabilities } from "../services/DeviceCapabilities";
import { ModelDownloader } from "../services/ModelDownloader";
import { ModelRegistry, getModelRegistry } from "../services/ModelRegistry";
import { ModelStorage } from "../services/ModelStorage";
import type { LocalModelManifest } from "../types/model";
import type {
  DeviceCapabilities,
  DeviceCompatibility,
  GenerationChunk,
  GenerationOptions,
  LocalRuntime,
  ModelLoadProgress,
  RuntimeChatMessage,
} from "../types/runtime";
import { evaluateCompatibility } from "../utils/compatibility";
import { WorkerManager } from "./WorkerManager";

export class LocalRuntimeImpl implements LocalRuntime {
  readonly registry: ModelRegistry;
  readonly storage: ModelStorage;
  readonly downloader: ModelDownloader;
  readonly workerManager: WorkerManager;

  constructor(deps?: {
    registry?: ModelRegistry;
    storage?: ModelStorage;
    downloader?: ModelDownloader;
    workerManager?: WorkerManager;
  }) {
    this.registry = deps?.registry ?? getModelRegistry();
    this.storage = deps?.storage ?? new ModelStorage();
    this.downloader = deps?.downloader ?? new ModelDownloader(this.storage);
    this.workerManager = deps?.workerManager ?? new WorkerManager();
  }

  async initialize(): Promise<void> {
    await this.workerManager.initialize();
  }

  async getCapabilities(): Promise<DeviceCapabilities> {
    return detectDeviceCapabilities();
  }

  async checkCompatibility(model?: LocalModelManifest): Promise<DeviceCompatibility> {
    const caps = await detectDeviceCapabilities();
    return evaluateCompatibility(caps, model);
  }

  async downloadModel(
    modelId: string,
    onProgress?: (
      progress: number,
      detail?: { loadedBytes: number; totalBytes: number; currentFile?: string }
    ) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const manifest = this.registry.getModel(modelId);
    if (!manifest) {
      throw new Error(`Unknown local model: "${modelId}".`);
    }

    const compat = await this.checkCompatibility(manifest);
    if (!compat.supported) {
      throw new Error(compat.reasons[0] || "This device does not support the selected local model.");
    }

    // For WebLLM models, WebLLM itself fetches and caches weights into the Cache API
    // during engine load so that subsequent offline loads are instant and avoid double-storing
    // hundreds of megabytes. If the manifest has custom non-WebLLM engine files, use ModelDownloader.
    if (manifest.engine === "webllm") {
      await this.workerManager.loadModel(manifest, (p) => {
        onProgress?.(p.progress, {
          loadedBytes: Math.round(manifest.downloadSizeBytes * p.progress),
          totalBytes: manifest.downloadSizeBytes,
          currentFile: p.text,
        });
      });

      await this.storage.saveMetadata({
        modelId: manifest.id,
        version: manifest.version,
        engine: manifest.engine,
        totalSizeBytes: manifest.downloadSizeBytes,
        downloadedAt: new Date().toISOString(),
        lastUsedAt: new Date().toISOString(),
        storageBackend: "webllm-cache",
        files: manifest.files.map((f) => ({
          path: f.path,
          sizeBytes: f.sizeBytes,
          checksum: f.checksum,
          verified: false,
        })),
        complete: true,
      });
      return;
    }

    await this.downloader.download(manifest, {
      signal,
      onProgress: (p) => {
        onProgress?.(p.progress, {
          loadedBytes: p.loadedBytes,
          totalBytes: p.totalBytes,
          currentFile: p.currentFile,
        });
      },
    });
  }

  async loadModel(
    modelId: string,
    onProgress?: (progress: ModelLoadProgress) => void
  ): Promise<void> {
    const manifest = this.registry.getModel(modelId);
    if (!manifest) {
      throw new Error(`Unknown local model: "${modelId}".`);
    }

    const compat = await this.checkCompatibility(manifest);
    if (!compat.supported) {
      throw new Error(compat.reasons[0] || "This device does not support the selected local model.");
    }

    await this.workerManager.loadModel(manifest, onProgress);

    const existing = await this.storage.getMetadata(modelId);
    if (existing) {
      await this.storage.saveMetadata({
        ...existing,
        lastUsedAt: new Date().toISOString(),
      });
    } else if (manifest.engine === "webllm") {
      await this.storage.saveMetadata({
        modelId: manifest.id,
        version: manifest.version,
        engine: manifest.engine,
        totalSizeBytes: manifest.downloadSizeBytes,
        downloadedAt: new Date().toISOString(),
        lastUsedAt: new Date().toISOString(),
        storageBackend: "webllm-cache",
        files: manifest.files.map((f) => ({
          path: f.path,
          sizeBytes: f.sizeBytes,
          checksum: f.checksum,
          verified: false,
        })),
        complete: true,
      });
    }
  }

  async *generate(
    messages: RuntimeChatMessage[],
    options?: GenerationOptions
  ): AsyncIterable<GenerationChunk> {
    const loadedId = this.workerManager.getLoadedModelId();
    if (!loadedId) {
      throw new Error("No local model is loaded. Select and load a downloaded model first.");
    }
    const manifest = this.registry.getModel(loadedId);
    const caps = await this.getCapabilities();
    const defaultMaxTokens = manifest?.defaultMaxTokens ?? 512;
    const maxTokens = options?.maxTokens ?? (caps.isMobile ? Math.min(defaultMaxTokens, 256) : defaultMaxTokens);

    // Trim context to a safe window for the device (smaller on mobile to reduce KV-cache stalls)
    const maxMessages = caps.isMobile ? 8 : 16;
    const trimmed =
      messages.length > maxMessages
        ? [
            ...(messages[0]?.role === "system" ? [messages[0]] : []),
            ...messages.slice(-maxMessages),
          ]
        : messages;

    yield* this.workerManager.generate(trimmed, {
      ...options,
      maxTokens,
    });
  }

  stopGeneration(): void {
    this.workerManager.stopGeneration();
  }

  async unloadModel(): Promise<void> {
    await this.workerManager.unloadModel();
  }

  getLoadedModelId(): string | null {
    return this.workerManager.getLoadedModelId();
  }

  async isModelDownloaded(modelId: string): Promise<boolean> {
    const manifest = this.registry.getModel(modelId);
    if (!manifest) return false;
    return this.storage.verifyModelPresent(manifest);
  }

  async deleteModel(modelId: string): Promise<void> {
    if (this.workerManager.getLoadedModelId() === modelId) {
      await this.workerManager.unloadModel();
    }
    await this.storage.deleteModel(modelId);
  }

  async dispose(): Promise<void> {
    await this.workerManager.dispose();
  }
}
