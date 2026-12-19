import { describe, expect, it } from "vitest";
import rawManifests from "../data/models.manifest.json";
import {
  computeSha256Hex,
  formatBytes,
  getManifestTotalBytes,
  validateModelManifest,
  verifyChecksum,
} from "../utils/manifest";
import { ModelRegistry } from "../services/ModelRegistry";

describe("manifest validation", () => {
  it("validates every entry in models.manifest.json", () => {
    expect(Array.isArray(rawManifests)).toBe(true);
    expect(rawManifests.length).toBeGreaterThan(0);

    for (const entry of rawManifests) {
      const result = validateModelManifest(entry);
      expect(result.valid, result.errors.join("; ")).toBe(true);
    }
  });

  it("rejects non-HTTPS file URLs and invalid engine types", () => {
    const result = validateModelManifest({
      id: "bad-model",
      name: "Bad Model",
      description: "Invalid test manifest",
      version: "1.0.0",
      engine: "unknown-engine",
      modelFormat: "custom",
      downloadSizeBytes: 100,
      files: [{ path: "weights.bin", url: "http://example.com/weights.bin", sizeBytes: 100 }],
      capabilities: ["chat"],
      requirements: {},
      license: "MIT",
      source: "https://example.com/model",
    });

    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("Invalid engine"))).toBe(true);
    expect(result.errors.some((e) => e.includes("HTTPS"))).toBe(true);
  });

  it("rejects malformed SHA-256 checksums", () => {
    const result = validateModelManifest({
      id: "bad-hash",
      name: "Bad Hash",
      description: "Bad checksum test",
      version: "1.0.0",
      engine: "webllm",
      modelFormat: "MLC-WebGPU",
      downloadSizeBytes: 100,
      files: [
        {
          path: "model.bin",
          url: "https://example.com/model.bin",
          sizeBytes: 100,
          checksum: "not-a-valid-sha256",
        },
      ],
      capabilities: ["chat"],
      requirements: {},
      license: "Apache-2.0",
      source: "https://example.com/model",
    });

    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => e.includes("SHA-256"))).toBe(true);
  });

  it("computes and verifies SHA-256 checksums accurately", async () => {
    const data = new TextEncoder().encode("neurarch-local-ai").buffer;
    const hash = await computeSha256Hex(data);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(await verifyChecksum(data, hash)).toBe(true);
    expect(await verifyChecksum(data, "0".repeat(64))).toBe(false);
  });

  it("formats byte sizes and rewrites CDN base URL in ModelRegistry", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(207239934)).toBe("198 MB");

    const registry = new ModelRegistry({ baseUrl: "https://cdn.neurarch.app/models/" });
    const def = registry.getDefaultModel();
    expect(def).toBeDefined();
    expect(def!.modelBaseUrl).toBe(`https://cdn.neurarch.app/models/${def!.id}`);
    expect(getManifestTotalBytes(def!)).toBeGreaterThan(0);
  });
});
