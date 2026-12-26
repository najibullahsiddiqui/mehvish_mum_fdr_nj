import { jsonOk, routeError } from "@/lib/api";
import { refuseForeignOrigin } from "@/lib/studio/http";
import { createRun, listRuns } from "@/lib/studio/service";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return jsonOk(await listRuns());
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request) {
  try {
    const refused = refuseForeignOrigin(request);
    if (refused) return refused;
    const run = await createRun(await request.json());
    return jsonOk({ id: run.id }, "Queued.");
  } catch (error) {
    return routeError(error);
  }
}
