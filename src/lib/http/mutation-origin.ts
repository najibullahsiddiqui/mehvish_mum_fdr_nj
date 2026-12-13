const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export type MutationOriginDecision =
  | { allow: true }
  | { allow: false; reason: string };

/**
 * Browser CSRF boundary for cookie-less local API mutations.
 * A missing Origin is allowed so non-browser CI clients keep working.
 * A present Origin must match the request Host and http(s) protocol.
 * Next's internal URL is not used, because it can differ from the browser host.
 * Sec-Fetch-Site must not declare another site. This is not authentication.
 */
export function mutationOriginDecision(input: {
  method: string;
  origin: string | null;
  secFetchSite: string | null;
  host: string | null;
  protocol: string;
}): MutationOriginDecision {
  if (!MUTATING_METHODS.has(input.method.toUpperCase())) return { allow: true };

  const site = input.secFetchSite?.trim().toLowerCase() || null;
  if (site && site !== "same-origin" && site !== "none") {
    return { allow: false, reason: "Cross-site mutations are blocked." };
  }

  if (input.origin === null) return { allow: true };
  const origin = input.origin.trim();
  if (!origin || origin === "null") {
    return { allow: false, reason: "Opaque origins cannot mutate application state." };
  }

  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return { allow: false, reason: "The Origin header is not a valid URL." };
  }
  if (parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
    return { allow: false, reason: "The Origin header must be a bare origin." };
  }
  const host = input.host?.trim().toLowerCase();
  const protocol = input.protocol.trim().toLowerCase().replace(/:$/, "");
  if (!host || (protocol !== "http" && protocol !== "https")) {
    return { allow: false, reason: "Cross-origin mutations are blocked." };
  }
  if (parsed.origin.toLowerCase() !== `${protocol}://${host}`) {
    return { allow: false, reason: "Cross-origin mutations are blocked." };
  }
  return { allow: true };
}
