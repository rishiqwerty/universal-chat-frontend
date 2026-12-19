import rawManifests from "../data/models.manifest.json";
import type { LocalModelManifest } from "../types/model";
import { validateModelManifest } from "../utils/manifest";

export interface ModelRegistryOptions {
  /**
   * Optional CDN/base URL override for self-hosted model artifacts.
   * When set, file URLs are rewritten to `${baseUrl}/${modelId}/${file.path}`.
   */
  baseUrl?: string;
  /**
   * Custom manifests list (useful for testing or extending with additional engines).
   */
  manifests?: unknown[];
}

export class ModelRegistry {
  private readonly models = new Map<string, LocalModelManifest>();
  private readonly baseUrl?: string;

  constructor(options?: ModelRegistryOptions) {
    this.baseUrl = options?.baseUrl?.replace(/\/+$/, "");
    const source = options?.manifests ?? (rawManifests as unknown[]);

    for (const entry of source) {
      this.register(entry);
    }
  }

  register(entry: unknown): void {
    const validation = validateModelManifest(entry);
    if (!validation.valid) {
      throw new Error(
        `Invalid local model manifest: ${validation.errors.join(" ")}`
      );
    }
    const manifest = entry as LocalModelManifest;
    const resolved: LocalModelManifest = this.baseUrl
      ? {
          ...manifest,
          modelBaseUrl: `${this.baseUrl}/${manifest.id}`,
          files: manifest.files.map((f) => ({
            ...f,
            url: `${this.baseUrl}/${manifest.id}/${f.path}`,
          })),
        }
      : manifest;

    this.models.set(resolved.id, resolved);
  }

  listModels(): LocalModelManifest[] {
    return Array.from(this.models.values());
  }

  getModel(modelId: string): LocalModelManifest | undefined {
    return this.models.get(modelId);
  }

  hasModel(modelId: string): boolean {
    return this.models.has(modelId);
  }

  getDefaultModel(): LocalModelManifest | undefined {
    const all = this.listModels();
    return all.find((m) => m.recommended) ?? all[0];
  }
}

let defaultRegistry: ModelRegistry | null = null;

export function getModelRegistry(): ModelRegistry {
  if (!defaultRegistry) {
    const envBaseUrl =
      typeof import.meta !== "undefined" && import.meta.env
        ? (import.meta.env.VITE_LOCAL_MODEL_BASE_URL as string | undefined)
        : undefined;
    defaultRegistry = new ModelRegistry({ baseUrl: envBaseUrl || undefined });
  }
  return defaultRegistry;
}
