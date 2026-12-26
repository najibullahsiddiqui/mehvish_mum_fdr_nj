import { z } from "zod";
import { jsonOk, parseBody, routeError } from "@/lib/api";
import { refuseForeignOrigin } from "@/lib/studio/http";
import { discoverTopics } from "@/lib/studio/research";

export const dynamic = "force-dynamic";

const schema = z.object({ subject: z.string().trim().min(2).max(120) });

/** Topic ideas for a subject, ordered by real Wikipedia readership. */
export async function POST(request: Request) {
  try {
    const refused = refuseForeignOrigin(request);
    if (refused) return refused;
    return jsonOk(await discoverTopics((await parseBody(request, schema)).subject));
  } catch (error) {
    return routeError(error);
  }
}
