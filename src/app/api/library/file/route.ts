import { routeError } from "@/lib/api";
import { serveLibraryFile } from "@/lib/media/serve";

export const dynamic = "force-dynamic";

/** Streams a library file with HTTP range support, so the player can seek. download=1 saves it instead. */
export async function GET(request: Request) {
  try {
    return await serveLibraryFile(request);
  } catch (error) {
    return routeError(error);
  }
}
