import { describe, expect, it, vi } from "vitest";
import {
  CloudChatExecutor,
  LocalChatExecutor,
  createChatExecutor,
  isLocalProvider,
} from "../runtime/ChatExecutor";
import type { LocalRuntime } from "../types/runtime";

function createMockRuntime(loadedId: string | null = null): LocalRuntime {
  let current = loadedId;
  return {
    initialize: vi.fn(async () => {}),
    getCapabilities: vi.fn(),
    checkCompatibility: vi.fn(),
    downloadModel: vi.fn(async () => {}),
    loadModel: vi.fn(async (id: string) => {
      current = id;
    }),
    generate: vi.fn(async function* () {
      yield { text: "On-device ", done: false };
      yield { text: "reply", done: true };
    }),
    stopGeneration: vi.fn(),
    unloadModel: vi.fn(async () => {
      current = null;
    }),
    getLoadedModelId: () => current,
    isModelDownloaded: vi.fn(async () => true),
    deleteModel: vi.fn(async () => {}),
    dispose: vi.fn(async () => {}),
  } as unknown as LocalRuntime;
}

describe("ChatExecutor selection and routing", () => {
  it("selects LocalChatExecutor for local provider and never calls cloud stream", async () => {
    const runtime = createMockRuntime(null);
    const cloudStream = vi.fn(async () => {});

    expect(isLocalProvider("local")).toBe(true);
    expect(isLocalProvider("openai")).toBe(false);

    const executor = createChatExecutor({
      provider: "local",
      model: "SmolLM2-360M-Instruct-q4f16_1-MLC",
      localRuntime: runtime,
      cloudStreamFn: cloudStream,
    });

    expect(executor).toBeInstanceOf(LocalChatExecutor);

    const output: string[] = [];
    for await (const chunk of executor.execute([{ role: "user", content: "Hello" }])) {
      output.push(chunk.text);
    }

    expect(output.join("")).toBe("On-device reply");
    expect(runtime.loadModel).toHaveBeenCalledWith("SmolLM2-360M-Instruct-q4f16_1-MLC");
    expect(cloudStream).not.toHaveBeenCalled();
  });

  it("selects CloudChatExecutor for cloud providers and streams chunks", async () => {
    const runtime = createMockRuntime("some-model");
    const cloudStream = vi.fn(async (_msg: string, onChunk: (c: string) => void) => {
      onChunk("Cloud ");
      onChunk("answer");
    });

    const executor = createChatExecutor({
      provider: "gemini",
      model: "gemini-2.0-flash",
      localRuntime: runtime,
      cloudStreamFn: cloudStream,
    });

    expect(executor).toBeInstanceOf(CloudChatExecutor);

    const output: string[] = [];
    for await (const chunk of executor.execute([{ role: "user", content: "Hi cloud" }])) {
      output.push(chunk.text);
    }

    expect(output.join("")).toBe("Cloud answer");
    expect(runtime.generate).not.toHaveBeenCalled();
    expect(cloudStream).toHaveBeenCalledTimes(1);
  });
});
