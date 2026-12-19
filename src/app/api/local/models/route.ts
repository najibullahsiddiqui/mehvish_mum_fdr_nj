import { jsonOk, parseBody, routeError } from "@/lib/api";
import { runLightweightModelBenchmark } from "@/lib/models/benchmark";
import { discoverInstalledModels } from "@/lib/models/registry";
import { z } from "zod";

const schema = z.object({
  modelId: z.string().trim().min(1),
  action: z.literal("benchmark"),
}).strict();

export async function GET() {
  try {
    return jsonOk({ models: await discoverInstalledModels() });
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await parseBody(request, schema);
    return jsonOk(await runLightweightModelBenchmark(body.modelId));
  } catch (error) {
    return routeError(error);
  }
}
