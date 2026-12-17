import { jsonOk, parseBody, routeError } from "@/lib/api";
import {
  ingestChannelSources,
  listChannelDiscovery,
  readChannelSource,
  scheduleChannelSlot,
} from "@/lib/discovery/store";
import { manualSourceSchema } from "@/lib/discovery/sources";
import { z } from "zod";

const ingestSchema = z.object({
  action: z.literal("ingest"),
  adapter: z.string().trim().min(1).max(40),
  allowlist: z.array(z.string().trim().min(1).max(253)).max(50).optional(),
  items: z.array(manualSourceSchema).max(100).optional(),
  fixtureId: z.string().trim().min(1).max(80).optional(),
}).strict();

const scheduleSchema = z.object({
  action: z.literal("schedule"),
  scheduledOn: z.string().trim().min(1).max(10),
  title: z.string().trim().min(1).max(200),
  claim: z.string().trim().min(1).max(4000),
  sourceId: z.string().trim().max(500).nullable().optional(),
}).strict();

const discoveryPostSchema = z.discriminatedUnion("action", [ingestSchema, scheduleSchema]);

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const sourceId = new URL(request.url).searchParams.get("sourceId")?.trim() ?? "";
    if (sourceId) {
      return jsonOk(await readChannelSource(id, sourceId));
    }
    return jsonOk(await listChannelDiscovery(id));
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await parseBody(request, discoveryPostSchema);
    if (data.action === "ingest") {
      const discovery = await ingestChannelSources(id, {
        adapter: data.adapter,
        allowlist: data.allowlist,
        items: data.items,
        fixtureId: data.fixtureId,
      });
      return jsonOk(discovery, "Sources saved.");
    }

    const slot = await scheduleChannelSlot(id, {
      scheduledOn: data.scheduledOn,
      title: data.title,
      claim: data.claim,
      sourceId: data.sourceId,
    });
    return jsonOk(slot, "Calendar slot saved.");
  } catch (error) {
    return routeError(error);
  }
}
