import { readFile } from "node:fs/promises";
import { routeError } from "@/lib/api";
import { resolveLocalMediaAsset } from "@/lib/render/service";
import { mediaResponseHeaders } from "@/lib/media/response";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const resolved = await resolveLocalMediaAsset(id);
    const bytes = await readFile(resolved.path);
    return new Response(bytes, {
      headers: mediaResponseHeaders(resolved.asset, bytes.length),
    });
  } catch (error) {
    return routeError(error);
  }
}
