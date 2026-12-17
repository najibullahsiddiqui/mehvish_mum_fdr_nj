import { expect, it, vi } from "vitest";
import { decideApproval, decideProjectStatus, type ApprovalDecision } from "@/lib/quality/decision";
import type { QualityReport } from "@/lib/quality/gates";

const db = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: {
    videoProject: {
      findUnique: db.findUnique,
      update: db.update,
    },
  },
}));

function clean(): QualityReport {
  return {
    mediaCorrupt: false,
    mediaMissing: false,
    format: "short",
    aspectRatio: "9:16",
    clipped: false,
    captionsRequired: true,
    captionsPresent: true,
    rights: "licensed",
    claims: [{ evidenceId: "evidence-1" }],
    revisionId: "rev-1",
    approvedRevisionId: "rev-1",
    repairAttempts: 0,
  };
}

function codes(decision: ApprovalDecision): string[] {
  expect(decision.approved).toBe(false);
  expect(decision.publishHandoff).toBe(false);
  if (decision.approved) return [];
  return decision.failures.map((failure) => failure.code);
}

it("blocks approval and the publish handoff on hard quality failures", () => {
  const cases: QualityReport[] = [
    { ...clean(), mediaCorrupt: true },
    { ...clean(), clipped: true },
    { ...clean(), format: "story" },
    { ...clean(), rights: "unlicensed" },
    { ...clean(), aspectRatio: "1:1" },
    { ...clean(), captionsPresent: false },
    { ...clean(), claims: [{ evidenceId: "" }] },
  ];

  for (const report of cases) {
    const decision = decideApproval(report);
    expect(decision.approved).toBe(false);
    expect(decision.publishHandoff).toBe(false);
    expect(decideProjectStatus({ status: "upload_pack", quality: report }).apply).toBe(false);
    expect(decideProjectStatus({ status: "uploaded", quality: report }).apply).toBe(false);
  }

  expect(codes({ ...decideApproval({ ...clean(), mediaCorrupt: true }) })).toEqual(["media_corrupt_or_missing"]);
  expect(codes(decideApproval({ ...clean(), clipped: true }))).toEqual(["clipped"]);
  expect(codes(decideApproval({ ...clean(), format: "story" }))).toEqual(["unsupported_format"]);
  expect(codes(decideApproval({ ...clean(), rights: "unlicensed" }))).toEqual(["rights"]);
});

it("keeps repair bounded at two attempts", () => {
  expect(decideApproval({ ...clean(), repairAttempts: 2 })).toMatchObject({
    approved: true,
    publishHandoff: true,
    revisionId: "rev-1",
  });
  expect(codes(decideApproval({ ...clean(), repairAttempts: 3 }))).toEqual(["repair_limit_exceeded"]);
  expect(decideProjectStatus({ status: "upload_pack", quality: { ...clean(), repairAttempts: 3 } }).apply).toBe(false);
});

it("invalidates approval when the revision id changed", () => {
  const approved = decideApproval(clean());
  expect(approved).toEqual({ approved: true, publishHandoff: true, revisionId: "rev-1" });

  const changed = decideApproval({ ...clean(), revisionId: "rev-2" });
  expect(codes(changed)).toEqual(["approval_revision_mismatch"]);
  expect(decideProjectStatus({ status: "uploaded", quality: { ...clean(), revisionId: "rev-2" } }).apply).toBe(false);
});

it("leaves planning status updates outside the release decision", () => {
  const decision = decideProjectStatus({ status: "planning", quality: { mediaCorrupt: true } });
  expect(decision).toEqual({ apply: true, approval: null });
});

function projectRow() {
  const now = new Date("2026-12-18T00:00:00.000Z");
  return {
    id: "p1",
    channelId: "ch1",
    ideaId: null,
    topic: "Topic",
    pillar: "General",
    videoType: "short",
    targetLength: "30 seconds",
    language: "en",
    status: "editing",
    notes: null,
    researchBriefs: [],
    scripts: [],
    thumbnailPacks: [],
    uploadPacks: [],
    performanceEntries: [],
    createdAt: now,
    updatedAt: now,
  };
}

function patchRequest(body: unknown) {
  return new Request("http://localhost/api/projects/p1?channelId=ch1", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

it("refuses the project status path when quality blocks approval", async () => {
  const { PATCH } = await import("@/app/api/projects/[id]/route");
  db.findUnique.mockResolvedValue({ channelId: "ch1" });
  db.update.mockClear();

  const response = await PATCH(patchRequest({ status: "upload_pack", quality: { ...clean(), mediaCorrupt: true } }), {
    params: Promise.resolve({ id: "p1" }),
  });

  expect(response.status).toBe(422);
  expect(db.update).not.toHaveBeenCalled();
  const payload = (await response.json()) as { ok: boolean; error: string };
  expect(payload.ok).toBe(false);
  expect(payload.error).toMatch(/corrupt/i);
});

it("records the publish handoff only after approval is bound to the current revision", async () => {
  const { PATCH } = await import("@/app/api/projects/[id]/route");
  db.findUnique.mockResolvedValue({ channelId: "ch1" });
  db.update.mockResolvedValue({ ...projectRow(), status: "upload_pack" });

  const response = await PATCH(patchRequest({ status: "upload_pack", quality: clean() }), {
    params: Promise.resolve({ id: "p1" }),
  });

  expect(response.status).toBe(200);
  expect(db.update).toHaveBeenCalledTimes(1);
  const args = db.update.mock.calls[0][0] as { data: { status: string; quality?: unknown } };
  expect(args.data.status).toBe("upload_pack");
  expect(args.data.quality).toBeUndefined();
});
