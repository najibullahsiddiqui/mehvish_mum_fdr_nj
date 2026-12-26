import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { STORAGE_DIRECTORIES, STORAGE_MARKER, type StorageMarker } from "@/lib/storage/layout";
import { machineConfigPath, readMachineStorageConfig } from "@/lib/storage/config";
import { buildComfyExtraModelPathsYaml } from "@/lib/storage/comfy";

export async function initializeStorageRoot(storageRoot: string) {
  const root = path.resolve(storageRoot);
  await mkdir(root, { recursive: true });
  for (const directory of STORAGE_DIRECTORIES) {
    await mkdir(path.join(root, directory), { recursive: true });
  }
  const marker: StorageMarker = {
    kind: "creatorpilot-storage",
    version: 1,
    createdAt: new Date().toISOString(),
    note: "CreatorPilot portable storage. Drive letters may change. Reconnect by path, not by letter.",
  };
  await writeFile(path.join(root, STORAGE_MARKER), `${JSON.stringify(marker, null, 2)}\n`, "utf8");
  await writeFile(path.join(root, "workflows", "comfyui", "extra_model_paths.yaml.example"), buildComfyExtraModelPathsYaml({
    CREATORPILOT_STORAGE_ROOT: root,
  }), "utf8");
  return { root, marker };
}

export async function writeMachineStorageConfig(input: Record<string, string>, cwd = process.cwd()) {
  const file = machineConfigPath(cwd);
  await mkdir(path.dirname(file), { recursive: true });
  const existing = readMachineStorageConfig(cwd);
  await writeFile(file, `${JSON.stringify({ ...existing, ...input }, null, 2)}\n`, "utf8");
  return file;
}
