import { jsonOk, parseBody, routeError } from "@/lib/api";
import { readStorageHealth } from "@/lib/storage/health";
import { initializeStorageRoot, writeMachineStorageConfig } from "@/lib/storage/init";
import { resolveStorageConfig } from "@/lib/storage/config";
import path from "node:path";
import { z } from "zod";

const schema = z.object({
  storageRoot: z.string().trim().min(1),
  initialize: z.boolean().optional(),
  useForMedia: z.boolean().optional(),
}).strict();

export async function GET() {
  try {
    return jsonOk(await readStorageHealth());
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseBody(request, schema);
    if (body.initialize) await initializeStorageRoot(body.storageRoot);
    const machine: Record<string, string> = {
      CREATORPILOT_STORAGE_ROOT: body.storageRoot,
    };
    if (body.useForMedia) {
      const root = path.resolve(body.storageRoot);
      machine.MEDIA_ROOT = path.join(root, "media");
      machine.OUTPUT_ROOT = path.join(root, "outputs");
      machine.BACKUP_ROOT = path.join(root, "backups");
      machine.CACHE_ROOT = path.join(root, "cache");
      machine.TEMP_ROOT = path.join(root, "cache", "temporary");
      machine.MODEL_STORAGE_ROOT = path.join(root, "models");
    }
    await writeMachineStorageConfig(machine);
    process.env.CREATORPILOT_STORAGE_ROOT = body.storageRoot;
    if (body.useForMedia) {
      process.env.MEDIA_ROOT = machine.MEDIA_ROOT;
      process.env.OUTPUT_ROOT = machine.OUTPUT_ROOT;
      process.env.BACKUP_ROOT = machine.BACKUP_ROOT;
      process.env.CACHE_ROOT = machine.CACHE_ROOT;
      process.env.TEMP_ROOT = machine.TEMP_ROOT;
      process.env.MODEL_STORAGE_ROOT = machine.MODEL_STORAGE_ROOT;
    }
    return jsonOk({
      saved: true,
      storage: resolveStorageConfig(),
      note: body.useForMedia
        ? "Storage root saved for models and media. Existing outputs were not moved. Preview remap before applying path updates, then restart the app and worker."
        : "Storage root saved for models and caches. Existing outputs stay in place until you choose to use this drive for media. Restart the app and worker after changing paths.",
    });
  } catch (error) {
    return routeError(error);
  }
}
