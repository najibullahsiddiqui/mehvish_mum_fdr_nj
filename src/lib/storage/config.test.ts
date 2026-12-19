import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { resolveStorageConfig } from "@/lib/storage/config";
import { STORAGE_MARKER } from "@/lib/storage/layout";
import { remapStoredMediaPath, toPortableMediaRef } from "@/lib/storage/remap";
import { resolveRuntimeStorageEnv } from "@/lib/storage/runtime-env";

describe("portable storage config", () => {
  it("keeps the existing outputs default when no storage root is set", () => {
    const resolved = resolveStorageConfig({}, process.cwd());
    expect(resolved.portable).toBe(false);
    expect(resolved.mediaRoot.endsWith(`${path.sep}outputs`) || resolved.mediaRoot.endsWith("/outputs")).toBe(true);
  });

  it("does not fall back to the system disk when a configured root is missing", () => {
    const missing = path.join(tmpdir(), "creatorpilot-missing-storage-root");
    const resolved = resolveStorageConfig({ CREATORPILOT_STORAGE_ROOT: missing }, process.cwd());
    expect(resolved.connected).toBe(false);
    expect(resolved.warnings[0]).toMatch(/disconnected|missing/i);
    expect(resolved.mediaRoot.endsWith(`${path.sep}outputs`) || resolved.mediaRoot.endsWith("/outputs")).toBe(true);
  });

  it("resolves portable roots from a marked storage directory", () => {
    const root = mkdtempSync(path.join(tmpdir(), "cp-storage-"));
    writeFileSync(path.join(root, STORAGE_MARKER), JSON.stringify({ kind: "creatorpilot-storage", version: 1 }));
    const resolved = resolveStorageConfig({ CREATORPILOT_STORAGE_ROOT: root }, process.cwd());
    expect(resolved.connected).toBe(true);
    expect(resolved.mediaRoot).toBe(path.join(root, "media"));
    expect(resolved.modelRoot).toBe(path.join(root, "models"));
    const runtime = resolveRuntimeStorageEnv({ CREATORPILOT_STORAGE_ROOT: root });
    expect(runtime.OLLAMA_MODELS).toBe(path.join(root, "models", "ollama"));
    expect(runtime.HF_HOME).toBe(path.join(root, "cache", "huggingface"));
    expect(runtime.TORCH_HOME).toBe(path.join(root, "cache", "torch"));
  });

  it("stores relative media refs under MEDIA_ROOT", () => {
    const env = { MEDIA_ROOT: path.resolve("tmp-media-root") };
    expect(toPortableMediaRef(path.join(env.MEDIA_ROOT, "projects", "a.mp4"), env)).toBe("projects/a.mp4");
    expect(remapStoredMediaPath("projects/a.mp4", env)).toBe(path.resolve(env.MEDIA_ROOT, "projects/a.mp4"));
  });
});
