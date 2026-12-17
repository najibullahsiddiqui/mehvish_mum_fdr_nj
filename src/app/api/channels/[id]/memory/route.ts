import { jsonOk, parseBody, routeError } from "@/lib/api";
import { addChannelMemory } from "@/lib/channels/policy-store";
import { memoryCreateSchema } from "@/lib/validation";

type RouteContext = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await parseBody(request, memoryCreateSchema);
    const memory = await addChannelMemory(id, data.kind, data.body);
    return jsonOk({
      id: memory.id,
      channelId: memory.channelId,
      kind: memory.kind,
      body: memory.body,
      active: memory.active,
    }, "Memory saved.");
  } catch (error) {
    return routeError(error);
  }
}
