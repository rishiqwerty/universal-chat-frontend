import type { DeviceCapabilities } from "../types/runtime";
import { checkOrRequestPersistentStorage, detectStorageBackends, getStorageEstimate } from "../utils/storage";

type NavigatorWithGPUAndMemory = Omit<Navigator, "gpu"> & {
  gpu?: {
    requestAdapter(): Promise<{ features?: { has(feature: string): boolean } } | null>;
  };
  deviceMemory?: number;
};

let cachedCapabilities: DeviceCapabilities | null = null;

export async function detectDeviceCapabilities(options?: {
  forceRefresh?: boolean;
  requestPersistentStorage?: boolean;
}): Promise<DeviceCapabilities> {
  if (cachedCapabilities && !options?.forceRefresh) {
    return cachedCapabilities;
  }

  const nav = (typeof navigator !== "undefined" ? navigator : undefined) as NavigatorWithGPUAndMemory | undefined;
  const userAgent = nav?.userAgent ?? "";
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);

  let hasWebGPU = false;
  let hasShaderF16 = false;
  if (nav?.gpu && typeof nav.gpu.requestAdapter === "function") {
    try {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) {
        hasWebGPU = true;
        hasShaderF16 = Boolean(adapter.features?.has?.("shader-f16"));
      }
    } catch {
      hasWebGPU = false;
      hasShaderF16 = false;
    }
  }

  const hasWebAssembly = typeof WebAssembly === "object" && typeof WebAssembly.compile === "function";
  const hasWorker = typeof Worker === "function";
  const storage = detectStorageBackends();
  const estimate = await getStorageEstimate();
  const isPersistentStorage = await checkOrRequestPersistentStorage(Boolean(options?.requestPersistentStorage));
  const approximateMemoryGB =
    typeof nav?.deviceMemory === "number" && Number.isFinite(nav.deviceMemory)
      ? nav.deviceMemory
      : null;

  const result: DeviceCapabilities = {
    hasWebGPU,
    hasShaderF16,
    hasWebAssembly,
    hasWorker,
    hasOPFS: storage.hasOPFS,
    hasIndexedDB: storage.hasIndexedDB,
    hasCacheAPI: storage.hasCacheAPI,
    storageQuotaBytes: estimate.quotaBytes,
    storageUsageBytes: estimate.usageBytes,
    storageAvailableBytes: estimate.availableBytes,
    isPersistentStorage,
    approximateMemoryGB,
    userAgent,
    isMobile,
  };

  cachedCapabilities = result;
  return result;
}

export function clearCapabilitiesCache(): void {
  cachedCapabilities = null;
}
