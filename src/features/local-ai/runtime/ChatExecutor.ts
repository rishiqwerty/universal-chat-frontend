import type {
  ChatExecutor,
  GenerationChunk,
  GenerationOptions,
  LocalRuntime,
  RuntimeChatMessage,
} from "../types/runtime";

export const LOCAL_PROVIDER_ID = "local";

export function isLocalProvider(provider: string | null | undefined): boolean {
  return (provider ?? "").trim().toLowerCase() === LOCAL_PROVIDER_ID;
}

/**
 * Executes chat generation purely on the user's device via LocalRuntime.
 * Never sends prompts or conversation history to any cloud inference API.
 */
export class LocalChatExecutor implements ChatExecutor {
  private readonly runtime: LocalRuntime;
  private readonly modelId: string;

  constructor(runtime: LocalRuntime, modelId: string) {
    this.runtime = runtime;
    this.modelId = modelId;
  }

  async *execute(
    messages: RuntimeChatMessage[],
    options?: GenerationOptions
  ): AsyncIterable<GenerationChunk> {
    if (this.runtime.getLoadedModelId() !== this.modelId) {
      await this.runtime.loadModel(this.modelId);
    }
    yield* this.runtime.generate(messages, options);
  }
}

export type CloudStreamFn = (
  message: string,
  onChunk: (chunk: string) => void,
  signal?: AbortSignal
) => Promise<void>;

/**
 * Wraps the existing Neurarch cloud SSE streaming implementation
 * behind the provider-neutral ChatExecutor interface.
 */
export class CloudChatExecutor implements ChatExecutor {
  private readonly streamFn: CloudStreamFn;

  constructor(streamFn: CloudStreamFn) {
    this.streamFn = streamFn;
  }

  async *execute(
    messages: RuntimeChatMessage[],
    options?: GenerationOptions
  ): AsyncIterable<GenerationChunk> {
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    const prompt = lastUser?.content ?? "";

    const queue: GenerationChunk[] = [];
    let finished = false;
    let error: Error | null = null;
    let wake: (() => void) | null = null;

    const notify = () => {
      if (wake) {
        const fn = wake;
        wake = null;
        fn();
      }
    };

    const runPromise = this.streamFn(
      prompt,
      (text) => {
        queue.push({ text, done: false });
        notify();
      },
      options?.signal
    )
      .then(() => {
        finished = true;
        notify();
      })
      .catch((err) => {
        error = err instanceof Error ? err : new Error(String(err));
        finished = true;
        notify();
      });

    while (true) {
      while (queue.length > 0) {
        yield queue.shift()!;
      }
      if (error) throw error;
      if (finished) {
        await runPromise;
        return;
      }
      await new Promise<void>((resolve) => {
        wake = resolve;
      });
    }
  }
}

export function createChatExecutor(params: {
  provider: string | null | undefined;
  model: string;
  localRuntime: LocalRuntime;
  cloudStreamFn: CloudStreamFn;
}): ChatExecutor {
  if (isLocalProvider(params.provider)) {
    return new LocalChatExecutor(params.localRuntime, params.model);
  }
  return new CloudChatExecutor(params.cloudStreamFn);
}
