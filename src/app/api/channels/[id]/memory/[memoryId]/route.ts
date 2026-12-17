import { jsonOk, routeError } from "@/lib/api";
import { removeChannelMemory } from "@/lib/channels/policy-store";

type RouteContext = { params: Promise<{ id: string; memoryId: string }> };

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id, memoryId } = await context.params;
    return jsonOk(await removeChannelMemory(id, memoryId), "Memory removed.");
  } catch (error) {
    return routeError(error);
  }
}
