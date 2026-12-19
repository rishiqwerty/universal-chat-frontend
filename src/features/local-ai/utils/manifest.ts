import type { LocalInferenceEngineType, LocalModelManifest } from "../types/model";

const VALID_ENGINES: readonly LocalInferenceEngineType[] = ["webllm", "transformers", "onnx"];

export interface ManifestValidationResult {
  valid: boolean;
  errors: string[];
}

export function isHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function validateModelManifest(value: unknown): ManifestValidationResult {
  const errors: string[] = [];

  if (!value || typeof value !== "object") {
    return { valid: false, errors: ["Manifest must be a non-null object."] };
  }

  const m = value as Record<string, unknown>;

  const requiredStrings = ["id", "name", "description", "version", "modelFormat", "license", "source"];
  for (const field of requiredStrings) {
    if (typeof m[field] !== "string" || (m[field] as string).trim() === "") {
      errors.push(`Missing or invalid string field: "${field}".`);
    }
  }

  if (typeof m.engine !== "string" || !VALID_ENGINES.includes(m.engine as LocalInferenceEngineType)) {
    errors.push(`Invalid engine "${String(m.engine)}". Expected one of: ${VALID_ENGINES.join(", ")}.`);
  }

  if (typeof m.downloadSizeBytes !== "number" || !Number.isFinite(m.downloadSizeBytes) || m.downloadSizeBytes <= 0) {
    errors.push("downloadSizeBytes must be a positive finite number.");
  }

  if (!Array.isArray(m.files)) {
    errors.push("files must be an array.");
  } else {
    for (let i = 0; i < m.files.length; i++) {
      const f = m.files[i] as Record<string, unknown>;
      if (!f || typeof f !== "object") {
        errors.push(`files[${i}] must be an object.`);
        continue;
      }
      if (typeof f.path !== "string" || f.path.trim() === "") {
        errors.push(`files[${i}].path must be a non-empty string.`);
      }
      if (typeof f.url !== "string" || !isHttpsUrl(f.url)) {
        errors.push(`files[${i}].url must be a valid HTTPS URL.`);
      }
      if (typeof f.sizeBytes !== "number" || !Number.isFinite(f.sizeBytes) || f.sizeBytes < 0) {
        errors.push(`files[${i}].sizeBytes must be a non-negative finite number.`);
      }
      if (f.checksum !== undefined && (typeof f.checksum !== "string" || !/^[a-fA-F0-9]{64}$/.test(f.checksum))) {
        errors.push(`files[${i}].checksum must be a 64-character SHA-256 hex string when provided.`);
      }
    }
  }

  if (m.modelBaseUrl !== undefined && (typeof m.modelBaseUrl !== "string" || !isHttpsUrl(m.modelBaseUrl))) {
    errors.push("modelBaseUrl must be a valid HTTPS URL when provided.");
  }
  if (m.modelLibUrl !== undefined && (typeof m.modelLibUrl !== "string" || !isHttpsUrl(m.modelLibUrl))) {
    errors.push("modelLibUrl must be a valid HTTPS URL when provided.");
  }
  if (typeof m.source === "string" && m.source.trim() !== "" && !isHttpsUrl(m.source)) {
    errors.push("source must be a valid HTTPS URL.");
  }

  if (!Array.isArray(m.capabilities) || m.capabilities.some((c) => typeof c !== "string")) {
    errors.push("capabilities must be an array of strings.");
  }

  if (!m.requirements || typeof m.requirements !== "object") {
    errors.push("requirements must be an object.");
  }

  return { valid: errors.length === 0, errors };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (!globalThis.crypto?.subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is unavailable for checksum verification.");
  }
  const digest = await globalThis.crypto.subtle.digest("SHA-256", buffer);
  const bytes = new Uint8Array(digest);
  let hex = "";
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, "0");
  }
  return hex;
}

export async function verifyChecksum(buffer: ArrayBuffer, expectedSha256Hex: string): Promise<boolean> {
  const actual = await computeSha256Hex(buffer);
  return actual.toLowerCase() === expectedSha256Hex.trim().toLowerCase();
}

export function getManifestTotalBytes(manifest: LocalModelManifest): number {
  if (manifest.files.length > 0) {
    return manifest.files.reduce((sum, f) => sum + f.sizeBytes, 0);
  }
  return manifest.downloadSizeBytes;
}
