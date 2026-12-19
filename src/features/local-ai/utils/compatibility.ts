import type { LocalModelManifest } from "../types/model";
import type { DeviceCapabilities, DeviceCompatibility } from "../types/runtime";
import { formatBytes } from "./manifest";

/**
 * Pure compatibility evaluation so it can be unit-tested cleanly
 * without mocking browser globals.
 */
export function evaluateCompatibility(
  capabilities: DeviceCapabilities,
  model?: LocalModelManifest
): DeviceCompatibility {
  const reasons: string[] = [];
  const warnings: string[] = [];
  const engine = model?.engine ?? "webllm";

  if (!capabilities.hasWorker) {
    reasons.push("Web Workers are not supported in this browser.");
  }

  if (!capabilities.hasWebAssembly) {
    reasons.push("WebAssembly is not supported in this browser.");
  }

  if (!capabilities.hasIndexedDB && !capabilities.hasOPFS && !capabilities.hasCacheAPI) {
    reasons.push("No persistent browser storage (OPFS, IndexedDB, or Cache API) is available.");
  }

  const requiresWebGPU = model?.requirements.webgpu ?? engine === "webllm";
  if (requiresWebGPU && !capabilities.hasWebGPU) {
    reasons.push(
      "WebGPU is unavailable in this browser or device. Use a recent Chrome, Edge, or Safari version with hardware acceleration enabled, or switch to a cloud model."
    );
  }

  // Feature requirements (e.g. shader-f16)
  const requiredFeatures = model?.requirements.requiredFeatures ?? [];
  if (capabilities.hasWebGPU && requiredFeatures.includes("shader-f16") && !capabilities.hasShaderF16) {
    reasons.push(
      "Your GPU/browser does not report WebGPU 'shader-f16' support required by this quantized model. Try the FP32 fallback model or a cloud model."
    );
  }

  // Approximate memory check (navigator.deviceMemory is rounded/capped by browsers)
  const minMemMB = model?.requirements.minimumMemoryMB ?? 1024;
  if (capabilities.approximateMemoryGB !== null) {
    const approxMB = capabilities.approximateMemoryGB * 1024;
    if (approxMB < minMemMB) {
      warnings.push(
        `Browser reports approximately ${capabilities.approximateMemoryGB} GB of device memory, which is below the recommended ${(minMemMB / 1024).toFixed(1)} GB. Performance may be degraded or loading may fail.`
      );
    } else if (capabilities.isMobile && approxMB <= 4096) {
      warnings.push(
        `Mobile device with approximately ${capabilities.approximateMemoryGB} GB memory. Keep other tabs closed while running local models.`
      );
    }
  } else {
    warnings.push(
      "Browser does not expose approximate device memory; actual runtime stability cannot be predicted in advance."
    );
  }

  // Storage quota check (with 20% headroom)
  if (model && capabilities.storageAvailableBytes !== null) {
    const requiredWithHeadroom = Math.ceil(model.downloadSizeBytes * 1.2);
    if (capabilities.storageAvailableBytes < model.downloadSizeBytes) {
      reasons.push(
        `Insufficient browser storage: need at least ${formatBytes(model.downloadSizeBytes)}, only ${formatBytes(capabilities.storageAvailableBytes)} available.`
      );
    } else if (capabilities.storageAvailableBytes < requiredWithHeadroom) {
      warnings.push(
        `Browser storage is tight (${formatBytes(capabilities.storageAvailableBytes)} available for a ${formatBytes(model.downloadSizeBytes)} model).`
      );
    }
  }

  if (capabilities.isPersistentStorage === false) {
    warnings.push(
      "Browser storage is not marked persistent; downloaded models may be evicted under disk pressure."
    );
  }

  const supported = reasons.length === 0;
  let recommendedMode: DeviceCompatibility["recommendedMode"] = "cloud";
  if (supported && capabilities.hasWebGPU) {
    recommendedMode = "webgpu";
  } else if (supported && capabilities.hasWebAssembly) {
    recommendedMode = "wasm";
  }

  return {
    supported,
    engine,
    reasons,
    warnings,
    recommendedMode,
  };
}
