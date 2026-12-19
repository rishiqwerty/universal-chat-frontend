import type { WorkerRequest, WorkerResponse } from "../types/runtime";
import { WebLLMEngine } from "../runtime/WebLLMEngine";

const engine = new WebLLMEngine();

let activeRequestId: string | null = null;
let isLoadingModel = false;

function post(msg: WorkerResponse): void {
  self.postMessage(msg);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;

  try {
    switch (req.type) {
      case "INITIALIZE": {
        await engine.initialize();
        post({ type: "INITIALIZED" });
        return;
      }

      case "LOAD_MODEL": {
        if (isLoadingModel) {
          post({
            type: "ERROR",
            code: "LOAD_IN_PROGRESS",
            message: "A model is already loading. Please wait for it to finish.",
          });
          return;
        }
        if (activeRequestId) {
          engine.interruptGenerate();
          activeRequestId = null;
        }
        isLoadingModel = true;
        try {
          await engine.loadModel(req.manifest, (progress) => {
            post({
              type: "LOAD_PROGRESS",
              modelId: req.modelId,
              progress: progress.progress,
              text: progress.text,
            });
          });
          post({ type: "MODEL_LOADED", modelId: req.modelId });
        } finally {
          isLoadingModel = false;
        }
        return;
      }

      case "GENERATE": {
        if (isLoadingModel) {
          post({
            type: "ERROR",
            requestId: req.requestId,
            code: "MODEL_LOADING",
            message: "Cannot generate while a model is still loading.",
          });
          return;
        }
        if (activeRequestId) {
          post({
            type: "ERROR",
            requestId: req.requestId,
            code: "GENERATION_BUSY",
            message: "Another generation request is already running.",
          });
          return;
        }
        activeRequestId = req.requestId;
        try {
          let lastUsage: { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number } | undefined;
          let lastFinishReason: string | null = null;

          for await (const chunk of engine.generate(req.messages, req.options)) {
            if (activeRequestId !== req.requestId) {
              post({ type: "GENERATION_STOPPED", requestId: req.requestId });
              return;
            }
            if (chunk.usage) lastUsage = chunk.usage;
            if (chunk.finishReason) lastFinishReason = chunk.finishReason;
            if (chunk.text) {
              post({
                type: "GENERATION_CHUNK",
                requestId: req.requestId,
                text: chunk.text,
                usage: chunk.usage,
              });
            }
          }

          if (activeRequestId === req.requestId) {
            post({
              type: "GENERATION_DONE",
              requestId: req.requestId,
              finishReason: lastFinishReason,
              usage: lastUsage,
            });
          } else {
            post({ type: "GENERATION_STOPPED", requestId: req.requestId });
          }
        } finally {
          if (activeRequestId === req.requestId) {
            activeRequestId = null;
          }
        }
        return;
      }

      case "STOP_GENERATION": {
        if (activeRequestId === req.requestId) {
          engine.interruptGenerate();
          activeRequestId = null;
        }
        post({ type: "GENERATION_STOPPED", requestId: req.requestId });
        return;
      }

      case "UNLOAD_MODEL": {
        if (activeRequestId) {
          engine.interruptGenerate();
          activeRequestId = null;
        }
        await engine.unloadModel();
        post({ type: "MODEL_UNLOADED" });
        return;
      }

      case "DISPOSE": {
        if (activeRequestId) {
          engine.interruptGenerate();
          activeRequestId = null;
        }
        await engine.dispose();
        post({ type: "MODEL_UNLOADED" });
        return;
      }
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    post({
      type: "ERROR",
      requestId: "requestId" in req ? req.requestId : undefined,
      message,
    });
  }
};
