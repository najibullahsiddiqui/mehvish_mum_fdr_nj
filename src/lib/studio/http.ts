import { jsonError } from "@/lib/api";
import { mutationOriginDecision } from "@/lib/http/mutation-origin";

/** Refuses a state-changing request that did not come from this app's own pages. */
export function refuseForeignOrigin(request: Request) {
  const decision = mutationOriginDecision({
    method: request.method,
    origin: request.headers.get("origin"),
    secFetchSite: request.headers.get("sec-fetch-site"),
    host: request.headers.get("host"),
    protocol: new URL(request.url).protocol,
  });
  return decision.allow ? null : jsonError(decision.reason, 403);
}
