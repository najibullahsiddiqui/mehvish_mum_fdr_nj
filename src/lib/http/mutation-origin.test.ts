import { describe, expect, it } from "vitest";
import { mutationOriginDecision } from "./mutation-origin";

function decide(overrides: Partial<Parameters<typeof mutationOriginDecision>[0]> = {}) {
  return mutationOriginDecision({
    method: "POST",
    origin: null,
    secFetchSite: null,
    host: "127.0.0.1:3131",
    protocol: "http",
    ...overrides,
  });
}

describe("mutation origin boundary", () => {
  it("allows safe methods and non-browser mutations that omit origin metadata", () => {
    expect(decide({ method: "GET", origin: "https://evil.example" })).toEqual({ allow: true });
    expect(decide({ method: "HEAD" })).toEqual({ allow: true });
    expect(decide()).toEqual({ allow: true });
    expect(decide({ origin: "http://127.0.0.1:3131", secFetchSite: "same-origin" })).toEqual({ allow: true });
    expect(decide({ origin: "http://127.0.0.1:3131", protocol: "http:" })).toEqual({ allow: true });
    expect(decide({ secFetchSite: "none" })).toEqual({ allow: true });
  });

  it("blocks cross-site, opaque, malformed and foreign origins", () => {
    expect(decide({ secFetchSite: "cross-site" })).toMatchObject({ allow: false });
    expect(decide({ secFetchSite: "same-site", origin: "http://127.0.0.1:3131" })).toMatchObject({ allow: false });
    expect(decide({ origin: "null" }).allow).toBe(false);
    expect(decide({ origin: "   " }).allow).toBe(false);
    expect(decide({ origin: "not a url" }).allow).toBe(false);
    expect(decide({ origin: "http://127.0.0.1:3131/api" }).allow).toBe(false);
    expect(decide({ origin: "https://evil.example" })).toMatchObject({
      allow: false,
      reason: "Cross-origin mutations are blocked.",
    });
    expect(decide({ method: "PATCH", origin: "http://127.0.0.1:3132" }).allow).toBe(false);
    expect(decide({ origin: "https://127.0.0.1:3131" }).allow).toBe(false);
    expect(decide({ origin: "http://localhost:3131" }).allow).toBe(false);
    expect(decide({ origin: "http://127.0.0.1:3131", host: null }).allow).toBe(false);
  });
});
