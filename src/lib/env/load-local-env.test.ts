import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadLocalEnv } from "@/lib/env/load-local-env";

const keys = ["CP2_LOAD_ENV_TEST", "CP2_LOAD_ENV_KEEP"];

afterEach(() => {
  for (const key of keys) delete process.env[key];
});

describe("loadLocalEnv", () => {
  it("loads unset keys from a local env file and does not override existing values", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "cp2-env-"));
    const file = path.join(dir, ".env");
    writeFileSync(file, "CP2_LOAD_ENV_TEST=\"from-file\"\nCP2_LOAD_ENV_KEEP=from-file\n");
    process.env.CP2_LOAD_ENV_KEEP = "already-set";
    loadLocalEnv(file);
    expect(process.env.CP2_LOAD_ENV_TEST).toBe("from-file");
    expect(process.env.CP2_LOAD_ENV_KEEP).toBe("already-set");
  });
});
