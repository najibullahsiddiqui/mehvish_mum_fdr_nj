const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export type MutationOriginDecision =
  | { allow: true }
  | { allow: false; reason: string };

/**
 * Browser CSRF boundary for cookie-less local API mutations.
 * A missing Origin is allowed so non-browser CI clients keep working.
 * A present Origin must be a same-origin URL, and Sec-Fetch-Site must not
 * declare another site. This is not authentication or authorization.
 */
export function mutationOriginDecision(input: {
  method: string;
  origin: string | null;
  secFetchSite: string | null;
  requestOrigin: string;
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
  if (parsed.origin !== input.requestOrigin) {
    return { allow: false, reason: "Cross-origin mutations are blocked." };
  }
  return { allow: true };
}
