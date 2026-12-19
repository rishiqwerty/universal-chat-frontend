import { describe, expect, it } from "vitest";
import { WorkerManager, type WorkerLike } from "../runtime/WorkerManager";
import type { LocalModelManifest } from "../types/model";
import type { WorkerRequest, WorkerResponse } from "../types/runtime";

class FakeWorker implements WorkerLike {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  terminated = false;
  received: WorkerRequest[] = [];

  postMessage(message: WorkerRequest): void {
    this.received.push(message);
    if (message.type === "INITIALIZE") {
      queueMicrotask(() => this.emit({ type: "INITIALIZED" }));
    } else if (message.type === "LOAD_MODEL") {
      queueMicrotask(() => {
        this.emit({ type: "LOAD_PROGRESS", modelId: message.modelId, progress: 0.5, text: "Halfway" });
        this.emit({ type: "MODEL_LOADED", modelId: message.modelId });
      });
    } else if (message.type === "GENERATE") {
      queueMicrotask(() => {
        this.emit({ type: "GENERATION_CHUNK", requestId: message.requestId, text: "Hello " });
        this.emit({ type: "GENERATION_CHUNK", requestId: message.requestId, text: "local!" });
        this.emit({ type: "GENERATION_DONE", requestId: message.requestId, finishReason: "stop" });
      });
    } else if (message.type === "STOP_GENERATION") {
      queueMicrotask(() => {
        this.emit({ type: "GENERATION_STOPPED", requestId: message.requestId });
      });
    } else if (message.type === "UNLOAD_MODEL") {
      queueMicrotask(() => this.emit({ type: "MODEL_UNLOADED" }));
    }
  }

  emit(data: WorkerResponse): void {
    this.onmessage?.({ data } as MessageEvent<WorkerResponse>);
  }

  crash(message: string): void {
    this.onerror?.({ message } as ErrorEvent);
  }

  terminate(): void {
    this.terminated = true;
  }
}

const sampleManifest: LocalModelManifest = {
  id: "SmolLM2-360M-Instruct-q4f16_1-MLC",
  name: "SmolLM2 360M",
  description: "Test",
  version: "1.0.0",
  engine: "webllm",
  modelFormat: "MLC-WebGPU",
  downloadSizeBytes: 1000,
  files: [],
  capabilities: ["chat"],
  requirements: { webgpu: true },
  license: "Apache-2.0",
  source: "https://example.com",
};

describe("WorkerManager", () => {
  it("initializes, loads model with progress, and streams generation chunks", async () => {
    const fake = new FakeWorker();
    const manager = new WorkerManager(() => fake);
    const progresses: number[] = [];

    await manager.loadModel(sampleManifest, (p) => progresses.push(p.progress));
    expect(manager.getLoadedModelId()).toBe(sampleManifest.id);
    expect(progresses).toContain(0.5);

    const chunks: string[] = [];
    for await (const chunk of manager.generate([{ role: "user", content: "Hi" }])) {
      if (chunk.text) chunks.push(chunk.text);
    }

    expect(chunks.join("")).toBe("Hello local!");
  });

  it("supports stopping generation via AbortSignal", async () => {
    const fake = new FakeWorker();
    fake.postMessage = (message: WorkerRequest) => {
      fake.received.push(message);
      if (message.type === "INITIALIZE") {
        queueMicrotask(() => fake.emit({ type: "INITIALIZED" }));
      } else if (message.type === "LOAD_MODEL") {
        queueMicrotask(() => fake.emit({ type: "MODEL_LOADED", modelId: message.modelId }));
      } else if (message.type === "STOP_GENERATION") {
        queueMicrotask(() => fake.emit({ type: "GENERATION_STOPPED", requestId: message.requestId }));
      }
    };

    const manager = new WorkerManager(() => fake);
    await manager.loadModel(sampleManifest);

    const controller = new AbortController();
    const iter = manager.generate([{ role: "user", content: "Stop me" }], {
      signal: controller.signal,
    });

    const nextPromise = iter[Symbol.asyncIterator]().next();
    controller.abort();
    const res = await nextPromise;
    expect(res.done).toBe(true);
    expect(fake.received.some((m) => m.type === "STOP_GENERATION")).toBe(true);
  });

  it("rejects active operations and resets state on worker crash", async () => {
    const fake = new FakeWorker();
    fake.postMessage = (message: WorkerRequest) => {
      fake.received.push(message);
      if (message.type === "INITIALIZE") {
        queueMicrotask(() => fake.crash("GPU process lost"));
      }
    };

    const manager = new WorkerManager(() => fake);
    await expect(manager.initialize()).rejects.toThrow("GPU process lost");
    expect(fake.terminated).toBe(true);
    expect(manager.getLoadedModelId()).toBeNull();
  });
});
