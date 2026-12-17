import { jsonOk, routeError } from "@/lib/api";
import { readChannelBudget } from "@/lib/workflow/store";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    return jsonOk(await readChannelBudget(id));
  } catch (error) {
    return routeError(error);
  }
}
