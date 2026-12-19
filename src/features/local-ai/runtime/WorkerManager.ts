import type { LocalModelManifest } from "../types/model";
import type {
  GenerationChunk,
  GenerationOptions,
  ModelLoadProgress,
  RuntimeChatMessage,
  WorkerRequest,
  WorkerResponse,
} from "../types/runtime";

export interface WorkerLike {
  postMessage(message: WorkerRequest): void;
  terminate(): void;
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

export type WorkerFactory = () => WorkerLike;

function defaultWorkerFactory(): WorkerLike {
  return new Worker(new URL("../workers/inference.worker.ts", import.meta.url), {
    type: "module",
  });
}

interface PendingStream {
  push: (chunk: GenerationChunk) => void;
  done: () => void;
  fail: (err: Error) => void;
}

export class WorkerManager {
  private readonly createWorker: WorkerFactory;
  private worker: WorkerLike | null = null;
  private initialized = false;
  private loadedModelId: string | null = null;
  private loadingPromise: Promise<void> | null = null;
  private activeRequestId: string | null = null;
  private requestCounter = 0;

  private pendingInit: { resolve: () => void; reject: (err: Error) => void } | null = null;
  private pendingLoad: {
    modelId: string;
    onProgress?: (p: ModelLoadProgress) => void;
    resolve: () => void;
    reject: (err: Error) => void;
  } | null = null;
  private pendingUnload: { resolve: () => void; reject: (err: Error) => void } | null = null;
  private activeStream: PendingStream | null = null;

  constructor(workerFactory: WorkerFactory = defaultWorkerFactory) {
    this.createWorker = workerFactory;
  }

  private ensureWorker(): WorkerLike {
    if (this.worker) return this.worker;

    const worker = this.createWorker();
    worker.onmessage = (event) => this.handleMessage(event.data);
    worker.onerror = (event) => {
      const msg = event?.message || "Inference worker crashed unexpectedly.";
      this.handleFatalError(new Error(msg));
    };
    this.worker = worker;
    return worker;
  }

  private handleFatalError(err: Error): void {
    this.initialized = false;
    this.loadedModelId = null;
    this.loadingPromise = null;

    if (this.pendingInit) {
      this.pendingInit.reject(err);
      this.pendingInit = null;
    }
    if (this.pendingLoad) {
      this.pendingLoad.reject(err);
      this.pendingLoad = null;
    }
    if (this.pendingUnload) {
      this.pendingUnload.reject(err);
      this.pendingUnload = null;
    }
    if (this.activeStream) {
      this.activeStream.fail(err);
      this.activeStream = null;
      this.activeRequestId = null;
    }

    if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // ignore
      }
      this.worker = null;
    }
  }

  private handleMessage(msg: WorkerResponse): void {
    switch (msg.type) {
      case "INITIALIZED": {
        this.initialized = true;
        this.pendingInit?.resolve();
        this.pendingInit = null;
        return;
      }
      case "LOAD_PROGRESS": {
        if (this.pendingLoad && this.pendingLoad.modelId === msg.modelId) {
          this.pendingLoad.onProgress?.({ progress: msg.progress, text: msg.text });
        }
        return;
      }
      case "MODEL_LOADED": {
        this.loadedModelId = msg.modelId;
        this.pendingLoad?.resolve();
        this.pendingLoad = null;
        this.loadingPromise = null;
        return;
      }
      case "MODEL_UNLOADED": {
        this.loadedModelId = null;
        this.pendingUnload?.resolve();
        this.pendingUnload = null;
        return;
      }
      case "GENERATION_CHUNK": {
        if (this.activeRequestId === msg.requestId && this.activeStream) {
          this.activeStream.push({
            text: msg.text,
            done: false,
            usage: msg.usage,
          });
        }
        return;
      }
      case "GENERATION_DONE": {
        if (this.activeRequestId === msg.requestId && this.activeStream) {
          if (msg.usage || msg.finishReason) {
            this.activeStream.push({
              text: "",
              done: true,
              usage: msg.usage,
              finishReason: msg.finishReason,
            });
          }
          this.activeStream.done();
          this.activeStream = null;
          this.activeRequestId = null;
        }
        return;
      }
      case "GENERATION_STOPPED": {
        if (this.activeRequestId === msg.requestId && this.activeStream) {
          this.activeStream.done();
          this.activeStream = null;
          this.activeRequestId = null;
        }
        return;
      }
      case "ERROR": {
        const err = new Error(msg.message);
        if (msg.requestId && this.activeRequestId === msg.requestId && this.activeStream) {
          this.activeStream.fail(err);
          this.activeStream = null;
          this.activeRequestId = null;
          return;
        }
        if (this.pendingLoad) {
          this.pendingLoad.reject(err);
          this.pendingLoad = null;
          this.loadingPromise = null;
          return;
        }
        if (this.pendingInit) {
          this.pendingInit.reject(err);
          this.pendingInit = null;
          return;
        }
        if (this.pendingUnload) {
          this.pendingUnload.reject(err);
          this.pendingUnload = null;
        }
      }
    }
  }

  async initialize(): Promise<void> {
    if (this.initialized && this.worker) return;
    if (this.pendingInit) {
      return new Promise((resolve, reject) => {
        const prev = this.pendingInit!;
        this.pendingInit = {
          resolve: () => {
            prev.resolve();
            resolve();
          },
          reject: (e) => {
            prev.reject(e);
            reject(e);
          },
        };
      });
    }

    const worker = this.ensureWorker();
    return new Promise<void>((resolve, reject) => {
      this.pendingInit = { resolve, reject };
      worker.postMessage({ type: "INITIALIZE" });
    });
  }

  async loadModel(
    manifest: LocalModelManifest,
    onProgress?: (progress: ModelLoadProgress) => void
  ): Promise<void> {
    if (this.loadingPromise) {
      throw new Error("Another model is currently loading. Please wait.");
    }
    if (this.loadedModelId === manifest.id) {
      onProgress?.({ progress: 1, text: "Model ready" });
      return;
    }

    await this.initialize();
    const worker = this.ensureWorker();

    this.loadingPromise = new Promise<void>((resolve, reject) => {
      this.pendingLoad = { modelId: manifest.id, onProgress, resolve, reject };
      worker.postMessage({
        type: "LOAD_MODEL",
        modelId: manifest.id,
        manifest,
      });
    });

    return this.loadingPromise;
  }

  async *generate(
    messages: RuntimeChatMessage[],
    options?: GenerationOptions
  ): AsyncIterable<GenerationChunk> {
    if (!this.loadedModelId) {
      throw new Error("No local model is loaded. Download and load a model first.");
    }
    if (this.activeRequestId) {
      throw new Error("A generation request is already in progress.");
    }
    if (options?.signal?.aborted) {
      return;
    }

    const worker = this.ensureWorker();
    const requestId = `local-${++this.requestCounter}-${Date.now()}`;
    this.activeRequestId = requestId;

    const queue: GenerationChunk[] = [];
    let isDone = false;
    let streamError: Error | null = null;
    let wake: (() => void) | null = null;

    const notify = () => {
      if (wake) {
        const fn = wake;
        wake = null;
        fn();
      }
    };

    this.activeStream = {
      push: (chunk) => {
        queue.push(chunk);
        notify();
      },
      done: () => {
        isDone = true;
        notify();
      },
      fail: (err) => {
        streamError = err;
        isDone = true;
        notify();
      },
    };

    const onAbort = () => {
      this.stopGeneration(requestId);
    };
    options?.signal?.addEventListener("abort", onAbort, { once: true });

    worker.postMessage({
      type: "GENERATE",
      messages,
      requestId,
      options: options
        ? {
            temperature: options.temperature,
            topP: options.topP,
            maxTokens: options.maxTokens,
            frequencyPenalty: options.frequencyPenalty,
            presencePenalty: options.presencePenalty,
            repetitionPenalty: options.repetitionPenalty,
          }
        : undefined,
    });

    try {
      while (true) {
        while (queue.length > 0) {
          yield queue.shift()!;
        }
        if (streamError) {
          throw streamError;
        }
        if (isDone) {
          return;
        }
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
    } finally {
      options?.signal?.removeEventListener("abort", onAbort);
      if (this.activeRequestId === requestId) {
        this.activeRequestId = null;
        this.activeStream = null;
      }
    }
  }

  stopGeneration(requestId?: string): void {
    const target = requestId ?? this.activeRequestId;
    if (!target || !this.worker) return;
    this.worker.postMessage({ type: "STOP_GENERATION", requestId: target });
  }

  async unloadModel(): Promise<void> {
    if (!this.worker || !this.loadedModelId) {
      this.loadedModelId = null;
      return;
    }
    const worker = this.worker;
    return new Promise<void>((resolve, reject) => {
      this.pendingUnload = { resolve, reject };
      worker.postMessage({ type: "UNLOAD_MODEL" });
    });
  }

  getLoadedModelId(): string | null {
    return this.loadedModelId;
  }

  async dispose(): Promise<void> {
    if (!this.worker) return;
    try {
      this.worker.postMessage({ type: "DISPOSE" });
    } catch {
      // ignore
    }
    try {
      this.worker.terminate();
    } catch {
      // ignore
    }
    this.worker = null;
    this.initialized = false;
    this.loadedModelId = null;
    this.loadingPromise = null;
    this.activeRequestId = null;
    this.activeStream = null;
  }
}
