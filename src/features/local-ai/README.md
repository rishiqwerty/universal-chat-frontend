# Neurarch On-Device AI Runtime

Modular browser-based local LLM inference runtime built with TypeScript, Web Workers, WebGPU (`@mlc-ai/web-llm`), and persistent browser storage (Cache API / OPFS / IndexedDB).

## Architecture Overview

```text
src/features/local-ai/
  data/models.manifest.json   # Verified model manifests (sizes, URLs, requirements, licenses)
  types/
    model.ts                  # Manifest, status, installed metadata types
    runtime.ts                # LocalRuntime, InferenceEngine, ChatExecutor, Worker protocol
  utils/
    manifest.ts               # Schema validation, HTTPS checks, SHA-256 verification
    compatibility.ts          # Pure device compatibility evaluator
    storage.ts                # OPFS / IndexedDB / Cache API detection & quota helpers
  services/
    DeviceCapabilities.ts     # WebGPU, shader-f16, deviceMemory, storage quota probe
    ModelRegistry.ts          # Manifest loader + optional VITE_LOCAL_MODEL_BASE_URL override
    ModelStorage.ts           # Metadata (IndexedDB) + artifact storage (OPFS/IDB/Cache)
    ModelDownloader.ts        # Multi-file HTTPS downloader with progress & checksum check
  runtime/
    InferenceEngine.ts        # Engine interface
    WebLLMEngine.ts           # @mlc-ai/web-llm implementation (MLC-WebGPU)
    WorkerManager.ts          # Typed main-thread bridge with crash & concurrency guards
    LocalRuntime.ts           # Coordinates registry, storage, downloader, capabilities, worker
    ChatExecutor.ts           # Provider-neutral CloudChatExecutor / LocalChatExecutor
  workers/
    inference.worker.ts       # Dedicated Web Worker (keeps inference off main thread)
  hooks/
    useLocalModels.ts         # React hook for model status, download/load/unload/delete
  components/
    DeviceCompatibility.tsx
    ModelDownloadProgress.tsx
    ModelDownloadButton.tsx
    LocalModelCard.tsx
    LocalModelSettings.tsx
```

## Initial Model Choice

From `@mlc-ai/web-llm`'s official `prebuiltAppConfig` (v0.2.87):

| Model ID | Quantization | Real Download Size | Est. VRAM | Required Features | License |
| --- | --- | --- | --- | --- | --- |
| `SmolLM2-360M-Instruct-q4f16_1-MLC` (recommended) | `q4f16_1` | 198 MB (207,239,934 B) | ~377 MB | `shader-f16` | Apache-2.0 |
| `SmolLM2-135M-Instruct-q0f16-MLC` | `q0f16` | 260 MB (272,547,965 B) | ~360 MB | `shader-f16` | Apache-2.0 |
| `SmolLM2-135M-Instruct-q0f32-MLC` | `q0f32` | 260 MB (272,616,970 B) | ~720 MB | none | Apache-2.0 |

**Why `SmolLM2-360M-Instruct-q4f16_1-MLC` is marked recommended:** WebLLM does not publish a 4-bit (`q4`) build for `SmolLM2-135M-Instruct` (only unquantized `q0f16`/`q0f32`). The `q4f16_1` build of `SmolLM2-360M-Instruct` is **smaller to download** (~198 MB vs ~260 MB) and substantially more capable while keeping VRAM under ~380 MB.

## Configuration

- `VITE_LOCAL_MODEL_BASE_URL` (optional): Override the HuggingFace model base URL with a self-hosted HTTPS CDN mirror. File URLs resolve as `${baseUrl}/${modelId}/${path}`.

## How to Add Another Model

1. Verify the model artifact format matches an existing engine (`webllm`, `transformers`, or `onnx`) and check its license.
2. Add an entry to `src/features/local-ai/data/models.manifest.json` with accurate `downloadSizeBytes`, `files[]` (all HTTPS), optional `checksum` (SHA-256 hex), `requirements`, `license`, and `source`.
3. Run `npx vitest run src/features/local-ai/__tests__/manifest.test.ts` to validate the manifest.

## How to Add Another Inference Engine

1. Implement `InferenceEngine` (from `types/runtime.ts`) in a new file such as `runtime/TransformersEngine.ts` or `runtime/OnnxEngine.ts`.
2. Add a corresponding worker or dispatch on `manifest.engine` inside `workers/inference.worker.ts`.
3. Register models with `"engine": "transformers"` or `"engine": "onnx"` in `models.manifest.json`. `LocalRuntimeImpl` automatically uses `ModelDownloader` for non-WebLLM file manifests.

## Privacy Guarantees

- When a `local` model is selected in `Chat.tsx`, prompts are executed exclusively through `LocalChatExecutor` inside the Web Worker.
- No cloud `createConversation`, `sendMessageStream`, or `syncMessages` API calls are made for local turns.
- User prompts and generated responses are never logged by the runtime.

## Manual Testing Guide

1. **Desktop Chrome with WebGPU**
   - Open Settings → On-Device AI (`/settings?tab=local`) or open the model picker → **Local**.
   - Confirm `WebGPU Ready` and `shader-f16` badges appear.
   - Click **Download** on `SmolLM2 360M Instruct (Q4)`, observe progress percentage and bytes.
   - Once **Ready**, send a prompt and confirm streaming output and the **LOCAL** badge.
   - Test **Stop** mid-generation.
2. **Android Chrome**
   - Open Neurarch on a WebGPU-capable Android device over HTTPS.
   - Confirm approximate RAM warning if device memory ≤ 4 GB.
   - Download `SmolLM2 360M Instruct (Q4)` and send a short prompt.
3. **Browser without WebGPU support**
   - Open Neurarch in a browser without WebGPU (or with hardware acceleration disabled).
   - Confirm models show `Unsupported` with an actionable explanation recommending cloud models.
   - Verify cloud chat continues working normally.
4. **Device with insufficient storage**
   - Simulate low quota in DevTools (Application → Storage → Custom quota, e.g., 50 MB).
   - Confirm download is blocked with a clear insufficient-storage message.
5. **Offline operation after download**
   - After a model reaches **Ready**, disconnect the network (or enable DevTools Network → Offline).
   - Reload Neurarch, open model picker → **Local**, click **Load** on the downloaded model.
   - Send a prompt and confirm streaming replies work with zero network requests.
