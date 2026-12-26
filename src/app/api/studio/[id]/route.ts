import { jsonOk, parseBody, routeError } from "@/lib/api";
import { refuseForeignOrigin } from "@/lib/studio/http";
import { actionSchema, controlRun, runDetail } from "@/lib/studio/service";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function GET(_request: Request, { params }: Params) {
  try {
    return jsonOk(await runDetail((await params).id));
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const refused = refuseForeignOrigin(request);
    if (refused) return refused;
    return jsonOk(await controlRun((await params).id, await parseBody(request, actionSchema)));
  } catch (error) {
    return routeError(error);
  }
}
