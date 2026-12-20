import { z } from "zod";
import { jsonOk, parseBody, routeError } from "@/lib/api";
import { generateCharacterReferenceCandidates } from "@/lib/random-rooms/local-references";

const schema = z.object({
  characterId: z.string().trim().min(1),
  count: z.number().int().min(1).max(6).default(3),
});

/** Creates non-primary reference candidates with the local image model. The owner picks the primary. */
export async function POST(request: Request) {
  try {
    const body = await parseBody(request, schema);
    const created = await generateCharacterReferenceCandidates(body.characterId, body.count);
    return jsonOk(created, `Created ${created.length} local reference candidate(s). Mark one primary to fix the look.`);
  } catch (error) {
    return routeError(error);
  }
}
