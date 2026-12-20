import { describe, expect, it } from "vitest";
import { syntheticDisclosure } from "@/lib/export/handoff";

describe("synthetic media disclosure in export metadata", () => {
  it("asks for the platform disclosure when the manifest records AI pictures", () => {
    const result = syntheticDisclosure(JSON.stringify({ provenance: { syntheticMedia: true, sources: [] } }));
    expect(result.syntheticMedia).toBe(true);
    expect(result.disclosure).toMatch(/synthetic/);
  });

  it("detects AI sources even when the summary flag is absent", () => {
    expect(syntheticDisclosure(JSON.stringify({ provenance: { sources: [{ rights: "ai-generated" }] } })).syntheticMedia).toBe(true);
  });

  it("reports no AI pictures for an all-original manifest", () => {
    expect(syntheticDisclosure(JSON.stringify({ provenance: { sources: [{ rights: "original" }] } })).syntheticMedia).toBe(false);
  });

  it("does not claim either way when the manifest is missing or broken", () => {
    expect(syntheticDisclosure(null).syntheticMedia).toBeNull();
    expect(syntheticDisclosure("{").syntheticMedia).toBeNull();
  });
});
