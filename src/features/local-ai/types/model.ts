export type LocalInferenceEngineType = "webllm" | "transformers" | "onnx";

export type LocalModelStatus =
  | "not_downloaded"
  | "downloading"
  | "downloaded"
  | "loading"
  | "ready"
  | "unsupported"
  | "error";

export interface LocalModelFile {
  path: string;
  url: string;
  sizeBytes: number;
  checksum?: string; // Optional SHA-256 hex digest
}

export interface LocalModelRequirements {
  webgpu?: boolean;
  requiredFeatures?: string[];
  minimumMemoryMB?: number;
  estimatedVramMB?: number;
}

export interface LocalModelManifest {
  id: string;
  name: string;
  description: string;
  version: string;

  engine: LocalInferenceEngineType;
  modelFormat: string;
  quantization?: string;
  contextWindow?: number;
  defaultMaxTokens?: number;

  downloadSizeBytes: number;
  files: LocalModelFile[];

  capabilities: string[];
  requirements: LocalModelRequirements;

  /**
   * Optional engine-specific library URL (for WebLLM WASM model_lib).
   */
  modelLibUrl?: string;
  /**
   * Optional HuggingFace repository base URL for WebLLM.
   */
  modelBaseUrl?: string;

  license: string;
  source: string;
  recommended?: boolean;
  notes?: string;
}

export interface InstalledModelRecord {
  modelId: string;
  version: string;
  engine: LocalInferenceEngineType;
  totalSizeBytes: number;
  downloadedAt: string;
  lastUsedAt?: string;
  storageBackend: "opfs" | "indexeddb" | "cache" | "webllm-cache";
  files: Array<{
    path: string;
    sizeBytes: number;
    checksum?: string;
    verified: boolean;
  }>;
  complete: boolean;
}

export interface DownloadProgress {
  modelId: string;
  loadedBytes: number;
  totalBytes: number;
  progress: number; // 0..1
  currentFile?: string;
  fileIndex?: number;
  totalFiles?: number;
}
