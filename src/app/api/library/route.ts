import { jsonOk, routeError } from "@/lib/api";
import { listMediaLibrary } from "@/lib/media/library";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const probe = new URL(request.url).searchParams.get("probe") !== "0";
    return jsonOk(await listMediaLibrary({ probe }));
  } catch (error) {
    return routeError(error);
  }
}
