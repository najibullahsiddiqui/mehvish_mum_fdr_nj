import { describe, expect, it } from "vitest";
import { classifySimilarity } from "@/lib/brain/originality";
import { cosineSimilarity, bagOfWordsVector } from "@/lib/brain/embeddings";

describe("originality guard", () => {
  it("blocks near duplicates by cosine threshold", () => {
    const text = "why airline seats got narrower in economy class";
    const a = bagOfWordsVector(text);
    const b = bagOfWordsVector(text);
    expect(classifySimilarity(cosineSimilarity(a, b))).not.toBe("allow");
  });
});