import type { LocalInferenceEngineType, LocalModelManifest } from "./model";

export interface RuntimeChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface GenerationOptions {
  temperature?: number;
  topP?: number;
  maxTokens?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  repetitionPenalty?: number;
  signal?: AbortSignal;
}

export interface GenerationChunk {
  text: string;
  done: boolean;
  usage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
  };
  finishReason?: string | null;
}

export interface DeviceCapabilities {
  hasWebGPU: boolean;
  hasShaderF16: boolean;
  hasWebAssembly: boolean;
  hasWorker: boolean;
  hasOPFS: boolean;
  hasIndexedDB: boolean;
  hasCacheAPI: boolean;
  storageQuotaBytes: number | null;
  storageUsageBytes: number | null;
  storageAvailableBytes: number | null;
  isPersistentStorage: boolean | null;
  /**
   * Approximate device memory in GB (from navigator.deviceMemory when exposed).
   * Browsers round/cap this value for privacy — treat as approximate only.
   */
  approximateMemoryGB: number | null;
  userAgent: string;
  isMobile: boolean;
}

export interface DeviceCompatibility {
  supported: boolean;
  engine: string;
  reasons: string[];
  warnings: string[];
  recommendedMode: "webgpu" | "wasm" | "cloud";
}

export interface ModelLoadProgress {
  progress: number; // 0..1
  text: string;
}

export interface LocalRuntime {
  initialize(): Promise<void>;
  getCapabilities(): Promise<DeviceCapabilities>;
  checkCompatibility(model?: LocalModelManifest): Promise<DeviceCompatibility>;
  downloadModel(
    modelId: string,
    onProgress?: (progress: number, detail?: { loadedBytes: number; totalBytes: number; currentFile?: string }) => void,
    signal?: AbortSignal
  ): Promise<void>;
  loadModel(
    modelId: string,
    onProgress?: (progress: ModelLoadProgress) => void
  ): Promise<void>;
  generate(
    messages: RuntimeChatMessage[],
    options?: GenerationOptions
  ): AsyncIterable<GenerationChunk>;
  stopGeneration(): void;
  unloadModel(): Promise<void>;
  getLoadedModelId(): string | null;
  isModelDownloaded(modelId: string): Promise<boolean>;
  deleteModel(modelId: string): Promise<void>;
  dispose(): Promise<void>;
}

export interface InferenceEngine {
  readonly type: LocalInferenceEngineType;
  initialize(): Promise<void>;
  loadModel(
    manifest: LocalModelManifest,
    onProgress?: (progress: ModelLoadProgress) => void
  ): Promise<void>;
  generate(
    messages: RuntimeChatMessage[],
    options?: GenerationOptions
  ): AsyncIterable<GenerationChunk>;
  interruptGenerate(): void;
  unloadModel(): Promise<void>;
  isLoaded(): boolean;
  getLoadedModelId(): string | null;
  dispose(): Promise<void>;
}

export interface ChatExecutor {
  execute(
    messages: RuntimeChatMessage[],
    options?: GenerationOptions
  ): AsyncIterable<GenerationChunk>;
}

export type WorkerRequest =
  | { type: "INITIALIZE" }
  | { type: "LOAD_MODEL"; modelId: string; manifest: LocalModelManifest }
  | {
      type: "GENERATE";
      messages: RuntimeChatMessage[];
      requestId: string;
      options?: Omit<GenerationOptions, "signal">;
    }
  | { type: "STOP_GENERATION"; requestId: string }
  | { type: "UNLOAD_MODEL" }
  | { type: "DISPOSE" };

export type WorkerResponse =
  | { type: "INITIALIZED" }
  | { type: "LOAD_PROGRESS"; modelId: string; progress: number; text: string }
  | { type: "MODEL_LOADED"; modelId: string }
  | { type: "MODEL_UNLOADED" }
  | {
      type: "GENERATION_CHUNK";
      requestId: string;
      text: string;
      usage?: GenerationChunk["usage"];
    }
  | {
      type: "GENERATION_DONE";
      requestId: string;
      finishReason?: string | null;
      usage?: GenerationChunk["usage"];
    }
  | { type: "GENERATION_STOPPED"; requestId: string }
  | { type: "ERROR"; requestId?: string; message: string; code?: string };
