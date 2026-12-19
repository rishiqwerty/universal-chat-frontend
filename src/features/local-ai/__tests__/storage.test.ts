import { describe, expect, it } from "vitest";
import { sanitizeStoragePath } from "../utils/storage";

describe("storage utilities", () => {
  it("sanitizes unsafe path characters for OPFS directory and file handles", () => {
    expect(sanitizeStoragePath("SmolLM2-360M-Instruct-q4f16_1-MLC")).toBe(
      "SmolLM2-360M-Instruct-q4f16_1-MLC"
    );
    expect(sanitizeStoragePath("../evil/path?x=1")).toBe(".._evil_path_x_1");
  });
});
