import { describe, expect, it, vi } from "vitest";
import { ModelDownloader } from "../services/ModelDownloader";
import type { ModelStorage } from "../services/ModelStorage";
import type { InstalledModelRecord, LocalModelManifest } from "../types/model";
import { computeSha256Hex } from "../utils/manifest";

function createMockStorage(): ModelStorage & { saved: InstalledModelRecord[] } {
  const saved: InstalledModelRecord[] = [];
  return {
    saved,
    saveMetadata: vi.fn(async (record: InstalledModelRecord) => {
      saved.push(record);
    }),
    getMetadata: vi.fn(async () => null),
    listInstalled: vi.fn(async () => saved),
    deleteMetadata: vi.fn(async () => {}),
    writeFile: vi.fn(async () => "indexeddb" as const),
    hasFile: vi.fn(async () => true),
    verifyModelPresent: vi.fn(async () => true),
    deleteModel: vi.fn(async () => {}),
    getTotalStoredBytes: vi.fn(async () => 0),
  } as unknown as ModelStorage & { saved: InstalledModelRecord[] };
}

describe("ModelDownloader", () => {
  it("downloads multi-file model, reports progress, verifies checksum, and persists metadata", async () => {
    const content = new TextEncoder().encode("hello world");
    const checksum = await computeSha256Hex(content.buffer.slice(0));

    const manifest: LocalModelManifest = {
      id: "test-model",
      name: "Test Model",
      description: "Test",
      version: "1.0.0",
      engine: "transformers",
      modelFormat: "onnx",
      downloadSizeBytes: content.byteLength,
      files: [
        {
          path: "weights.bin",
          url: "https://example.com/weights.bin",
          sizeBytes: content.byteLength,
          checksum,
        },
      ],
      capabilities: ["chat"],
      requirements: {},
      license: "Apache-2.0",
      source: "https://example.com",
    };

    const storage = createMockStorage();
    const downloader = new ModelDownloader(storage);
    const progressEvents: number[] = [];

    const mockFetch = vi.fn(async () => new Response(content, { status: 200 }));

    const record = await downloader.download(manifest, {
      fetchImpl: mockFetch as unknown as typeof fetch,
      onProgress: (p) => progressEvents.push(p.progress),
    });

    expect(record.complete).toBe(true);
    expect(record.files[0].verified).toBe(true);
    expect(progressEvents[progressEvents.length - 1]).toBe(1);
    expect(storage.saveMetadata).toHaveBeenCalledTimes(1);
  });

  it("rejects downloads with a mismatched checksum", async () => {
    const content = new TextEncoder().encode("corrupted payload");
    const manifest: LocalModelManifest = {
      id: "corrupt-model",
      name: "Corrupt Model",
      description: "Test",
      version: "1.0.0",
      engine: "onnx",
      modelFormat: "onnx",
      downloadSizeBytes: content.byteLength,
      files: [
        {
          path: "weights.bin",
          url: "https://example.com/weights.bin",
          sizeBytes: content.byteLength,
          checksum: "a".repeat(64),
        },
      ],
      capabilities: ["chat"],
      requirements: {},
      license: "MIT",
      source: "https://example.com",
    };

    const storage = createMockStorage();
    const downloader = new ModelDownloader(storage);
    const mockFetch = vi.fn(async () => new Response(content, { status: 200 }));

    await expect(
      downloader.download(manifest, { fetchImpl: mockFetch as unknown as typeof fetch })
    ).rejects.toThrow(/Checksum mismatch/);
    expect(storage.saveMetadata).not.toHaveBeenCalled();
  });

  it("prevents duplicate concurrent downloads for the same model", async () => {
    const content = new TextEncoder().encode("abc");
    const manifest: LocalModelManifest = {
      id: "dedup-model",
      name: "Dedup Model",
      description: "Test",
      version: "1.0.0",
      engine: "onnx",
      modelFormat: "onnx",
      downloadSizeBytes: content.byteLength,
      files: [{ path: "a.bin", url: "https://example.com/a.bin", sizeBytes: content.byteLength }],
      capabilities: ["chat"],
      requirements: {},
      license: "MIT",
      source: "https://example.com",
    };

    const storage = createMockStorage();
    const downloader = new ModelDownloader(storage);
    const mockFetch = vi.fn(async () => new Response(content, { status: 200 }));

    const [r1, r2] = await Promise.all([
      downloader.download(manifest, { fetchImpl: mockFetch as unknown as typeof fetch }),
      downloader.download(manifest, { fetchImpl: mockFetch as unknown as typeof fetch }),
    ]);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(r1).toEqual(r2);
  });
});
