import { spawn } from "node:child_process";
import { z } from "zod";
import { HttpError, jsonOk, parseBody, routeError } from "@/lib/api";
import { resolveExistingMediaFile } from "@/lib/media/local-file";

const schema = z.object({ path: z.string().trim().min(1) }).strict();

/** Opens Windows Explorer on the file's folder with the file selected. Local desktop use only. */
export async function POST(request: Request) {
  try {
    const input = await parseBody(request, schema);
    const filePath = await resolveExistingMediaFile(input.path);
    if (process.platform !== "win32") throw new HttpError("Opening the folder is available on Windows only.", 501);
    const child = spawn("explorer.exe", [`/select,${filePath}`], { detached: true, stdio: "ignore", windowsHide: false });
    child.unref();
    return jsonOk({ path: filePath }, "Opened the containing folder.");
  } catch (error) {
    return routeError(error);
  }
}
