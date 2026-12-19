import type { LocalModelManifest } from "../types/model";
import type {
  GenerationChunk,
  GenerationOptions,
  InferenceEngine,
  ModelLoadProgress,
  RuntimeChatMessage,
} from "../types/runtime";
import { CreateMLCEngine, prebuiltAppConfig, type AppConfig, type MLCEngine } from "@mlc-ai/web-llm";

export class WebLLMEngine implements InferenceEngine {
  readonly type = "webllm" as const;

  private engine: MLCEngine | null = null;
  private loadedModelId: string | null = null;
  private loading = false;
  private interrupted = false;

  async initialize(): Promise<void> {
    if (typeof navigator === "undefined" || !("gpu" in navigator)) {
      throw new Error(
        "WebGPU is not available in this browser context. On-device WebLLM inference requires WebGPU."
      );
    }
  }

  private buildAppConfig(manifest: LocalModelManifest): AppConfig {
    // Prefer prebuilt config if model exists in @mlc-ai/web-llm's registry
    const existing = prebuiltAppConfig.model_list.find((m) => m.model_id === manifest.id);
    if (existing) {
      return {
        ...prebuiltAppConfig,
        model_list: [
          {
            ...existing,
            // Respect configurable CDN/base URL when overridden in manifest
            model: manifest.modelBaseUrl ?? existing.model,
            model_lib: manifest.modelLibUrl ?? existing.model_lib,
          },
        ],
      };
    }

    if (!manifest.modelBaseUrl || !manifest.modelLibUrl) {
      throw new Error(
        `Model "${manifest.id}" is missing required WebLLM URLs (modelBaseUrl / modelLibUrl).`
      );
    }

    return {
      model_list: [
        {
          model: manifest.modelBaseUrl,
          model_id: manifest.id,
          model_lib: manifest.modelLibUrl,
          vram_required_MB: manifest.requirements.estimatedVramMB ?? 512,
          low_resource_required: true,
          required_features: manifest.requirements.requiredFeatures,
          overrides: {
            context_window_size: manifest.contextWindow ?? 2048,
          },
        },
      ],
    };
  }

  async loadModel(
    manifest: LocalModelManifest,
    onProgress?: (progress: ModelLoadProgress) => void
  ): Promise<void> {
    if (this.loading) {
      throw new Error("Another model is currently loading. Please wait.");
    }
    if (this.loadedModelId === manifest.id && this.engine) {
      onProgress?.({ progress: 1, text: "Model ready" });
      return;
    }

    this.loading = true;
    try {
      // Unload previous model to keep memory footprint bounded (one local LLM at a time)
      if (this.engine) {
        await this.unloadModel();
      }

      const appConfig = this.buildAppConfig(manifest);
      this.engine = await CreateMLCEngine(manifest.id, {
        appConfig,
        initProgressCallback: (report) => {
          onProgress?.({
            progress: Math.max(0, Math.min(1, report.progress ?? 0)),
            text: report.text || "Loading model…",
          });
        },
      });
      this.loadedModelId = manifest.id;
    } finally {
      this.loading = false;
    }
  }

  async *generate(
    messages: RuntimeChatMessage[],
    options?: GenerationOptions
  ): AsyncIterable<GenerationChunk> {
    if (!this.engine || !this.loadedModelId) {
      throw new Error("No local model is currently loaded.");
    }

    this.interrupted = false;

    const normalizedMessages =
      messages[0]?.role === "system"
        ? messages
        : [
            {
              role: "system" as const,
              content:
                "You are a helpful, concise AI assistant. Answer the user's question directly without repeating yourself.",
            },
            ...messages,
          ];

    const stream = await this.engine.chat.completions.create({
      messages: normalizedMessages.map((m) => ({ role: m.role, content: m.content })),
      stream: true,
      stream_options: { include_usage: true },
      temperature: options?.temperature ?? 0.5,
      top_p: options?.topP ?? 0.9,
      max_tokens: options?.maxTokens ?? 512,
      // Mild repetition penalty prevents degenerate loops without suppressing repeated code tokens
      frequency_penalty: options?.frequencyPenalty ?? 0.1,
      presence_penalty: options?.presencePenalty ?? 0.0,
      repetition_penalty: options?.repetitionPenalty ?? 1.05,
    });

    for await (const chunk of stream) {
      if (this.interrupted || options?.signal?.aborted) {
        this.engine.interruptGenerate();
        break;
      }

      const delta = chunk.choices?.[0]?.delta?.content ?? "";
      const finishReason = chunk.choices?.[0]?.finish_reason ?? null;
      const usage = chunk.usage
        ? {
            prompt_tokens: chunk.usage.prompt_tokens,
            completion_tokens: chunk.usage.completion_tokens,
            total_tokens: chunk.usage.total_tokens,
          }
        : undefined;

      if (delta || finishReason || usage) {
        yield {
          text: delta,
          done: Boolean(finishReason),
          finishReason,
          usage,
        };
      }
    }
  }

  interruptGenerate(): void {
    this.interrupted = true;
    try {
      this.engine?.interruptGenerate();
    } catch {
      // Ignore if no active generation
    }
  }

  async unloadModel(): Promise<void> {
    this.interruptGenerate();
    if (this.engine) {
      try {
        await this.engine.unload();
      } finally {
        this.engine = null;
        this.loadedModelId = null;
      }
    }
  }

  isLoaded(): boolean {
    return this.engine !== null && this.loadedModelId !== null;
  }

  getLoadedModelId(): string | null {
    return this.loadedModelId;
  }

  async dispose(): Promise<void> {
    await this.unloadModel();
  }
}
