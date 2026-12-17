import { expect, it } from "vitest";
import { evaluateQuality, type QualityFailureCode, type QualityReport } from "@/lib/quality/gates";

function clean(format: "short" | "long"): QualityReport {
  return {
    mediaCorrupt: false,
    mediaMissing: false,
    format,
    aspectRatio: format === "short" ? "9:16" : "16:9",
    clipped: false,
    captionsRequired: format === "short",
    captionsPresent: format === "short",
    rights: format === "short" ? "licensed" : "original",
    claims: [{ evidenceId: "evidence-1" }],
    revisionId: "rev-1",
    approvedRevisionId: "rev-1",
    repairAttempts: format === "short" ? 2 : 0,
  };
}

function codes(report: QualityReport): QualityFailureCode[] {
  const result = evaluateQuality(report);
  expect(result.pass).toBe(false);
  if (result.pass) return [];
  return result.failures.map((failure) => failure.code);
}

it("passes a clean short at 9:16 with licensed rights and a grounded claim", () => {
  const result = evaluateQuality(clean("short"));
  expect(result.pass).toBe(true);
});

it("passes a clean long at 16:9 with original rights and no caption requirement", () => {
  const report = clean("long");
  expect(report.captionsRequired).toBe(false);
  expect(report.captionsPresent).toBe(false);
  expect(evaluateQuality(report).pass).toBe(true);
});

it("fails closed when media is corrupt", () => {
  expect(codes({ ...clean("short"), mediaCorrupt: true })).toEqual(["media_corrupt_or_missing"]);
});

it("fails closed when media is missing", () => {
  expect(codes({ ...clean("short"), mediaMissing: true })).toEqual(["media_corrupt_or_missing"]);
});

it("fails closed when the media flags are omitted", () => {
  const report = clean("short");
  delete report.mediaCorrupt;
  delete report.mediaMissing;
  expect(codes(report)).toEqual(["media_corrupt_or_missing"]);
});

it("fails when the picture is clipped", () => {
  expect(codes({ ...clean("short"), clipped: true })).toEqual(["clipped"]);
});

it("fails when a short is not 9:16", () => {
  expect(codes({ ...clean("short"), aspectRatio: "16:9" })).toEqual(["wrong_aspect"]);
});

it("fails when a long is not 16:9", () => {
  expect(codes({ ...clean("long"), aspectRatio: "9:16" })).toEqual(["wrong_aspect"]);
});

it("fails when required captions are missing", () => {
  expect(codes({ ...clean("short"), captionsPresent: false })).toEqual(["missing_captions"]);
});

it("fails when rights are not licensed or original", () => {
  expect(codes({ ...clean("short"), rights: "unlicensed" })).toEqual(["rights"]);
});

it("fails when a factual claim has no evidence id", () => {
  expect(codes({ ...clean("short"), claims: [{ evidenceId: "evidence-1" }, { evidenceId: " " }] })).toEqual([
    "factual_claim_without_evidence",
  ]);
});

it("fails when approval is bound to a different revision", () => {
  expect(codes({ ...clean("short"), revisionId: "rev-2" })).toEqual(["approval_revision_mismatch"]);
});

it("fails when repair attempts exceed 2 even if every other check passes", () => {
  expect(codes({ ...clean("long"), repairAttempts: 3 })).toEqual(["repair_limit_exceeded"]);
});

it("fails closed on an unsupported format", () => {
  expect(codes({ ...clean("short"), format: "story" })).toEqual(["unsupported_format"]);
});
