import { describe, expect, it } from "vitest";
import type { LocalModelManifest } from "../types/model";
import type { DeviceCapabilities } from "../types/runtime";
import { evaluateCompatibility } from "../utils/compatibility";

const baseCaps: DeviceCapabilities = {
  hasWebGPU: true,
  hasShaderF16: true,
  hasWebAssembly: true,
  hasWorker: true,
  hasOPFS: true,
  hasIndexedDB: true,
  hasCacheAPI: true,
  storageQuotaBytes: 4 * 1024 * 1024 * 1024,
  storageUsageBytes: 100 * 1024 * 1024,
  storageAvailableBytes: 3.9 * 1024 * 1024 * 1024,
  isPersistentStorage: true,
  approximateMemoryGB: 8,
  userAgent: "Mozilla/5.0 Chrome/130",
  isMobile: false,
};

const modelF16: LocalModelManifest = {
  id: "SmolLM2-360M-Instruct-q4f16_1-MLC",
  name: "SmolLM2 360M",
  description: "Test model",
  version: "1.0.0",
  engine: "webllm",
  modelFormat: "MLC-WebGPU",
  quantization: "q4f16_1",
  downloadSizeBytes: 207239934,
  files: [],
  capabilities: ["chat"],
  requirements: {
    webgpu: true,
    requiredFeatures: ["shader-f16"],
    minimumMemoryMB: 1024,
  },
  license: "Apache-2.0",
  source: "https://huggingface.co/mlc-ai/SmolLM2-360M-Instruct-q4f16_1-MLC",
};

describe("evaluateCompatibility", () => {
  it("reports webgpu mode when device meets all requirements", () => {
    const res = evaluateCompatibility(baseCaps, modelF16);
    expect(res.supported).toBe(true);
    expect(res.recommendedMode).toBe("webgpu");
    expect(res.reasons).toHaveLength(0);
  });

  it("recommends cloud when WebGPU is unavailable", () => {
    const res = evaluateCompatibility({ ...baseCaps, hasWebGPU: false, hasShaderF16: false }, modelF16);
    expect(res.supported).toBe(false);
    expect(res.recommendedMode).toBe("cloud");
    expect(res.reasons.some((r) => r.includes("WebGPU"))).toBe(true);
  });

  it("blocks shader-f16 model when adapter lacks shader-f16", () => {
    const res = evaluateCompatibility({ ...baseCaps, hasShaderF16: false }, modelF16);
    expect(res.supported).toBe(false);
    expect(res.reasons.some((r) => r.includes("shader-f16"))).toBe(true);
  });

  it("blocks download when storage is insufficient", () => {
    const res = evaluateCompatibility(
      { ...baseCaps, storageAvailableBytes: 50 * 1024 * 1024 },
      modelF16
    );
    expect(res.supported).toBe(false);
    expect(res.reasons.some((r) => r.includes("Insufficient browser storage"))).toBe(true);
  });

  it("warns when device memory is hidden or storage is non-persistent", () => {
    const res = evaluateCompatibility(
      { ...baseCaps, approximateMemoryGB: null, isPersistentStorage: false },
      modelF16
    );
    expect(res.supported).toBe(true);
    expect(res.warnings.length).toBeGreaterThanOrEqual(2);
  });
});
