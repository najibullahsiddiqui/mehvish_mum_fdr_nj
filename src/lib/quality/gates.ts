export type QualityFormat = "short" | "long";

export type QualityClaim = {
  evidenceId?: string | null;
};

export type QualityReport = {
  mediaCorrupt?: boolean;
  mediaMissing?: boolean;
  format?: string | null;
  aspectRatio?: string | null;
  clipped?: boolean;
  captionsRequired?: boolean;
  captionsPresent?: boolean;
  rights?: string | null;
  claims?: Array<QualityClaim | null> | null;
  revisionId?: string | null;
  approvedRevisionId?: string | null;
  repairAttempts?: number | null;
};

export type QualityFailureCode =
  | "media_corrupt_or_missing"
  | "unsupported_format"
  | "clipped"
  | "wrong_aspect"
  | "missing_captions"
  | "rights"
  | "factual_claim_without_evidence"
  | "approval_revision_mismatch"
  | "repair_limit_exceeded";

export type QualityFailure = {
  code: QualityFailureCode;
  message: string;
};

export type QualityResult = { pass: true } | { pass: false; failures: QualityFailure[] };

const EXPECTED_ASPECT: Record<QualityFormat, string> = {
  short: "9:16",
  long: "16:9",
};

const MAX_REPAIR_ATTEMPTS = 2;

function failure(code: QualityFailureCode, message: string): QualityFailure {
  return { code, message };
}

function isFormat(value: string | null | undefined): value is QualityFormat {
  return value === "short" || value === "long";
}

function text(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function mediaFailure(report: QualityReport): QualityFailure | null {
  if (report.mediaCorrupt !== false || report.mediaMissing !== false) {
    return failure("media_corrupt_or_missing", "Media is corrupt, missing, or was not confirmed intact.");
  }
  return null;
}

function formatFailure(report: QualityReport): QualityFailure | null {
  if (!isFormat(report.format)) {
    return failure("unsupported_format", "Format must be short or long.");
  }
  return null;
}

function clippedFailure(report: QualityReport): QualityFailure | null {
  if (report.clipped === false) return null;
  return failure(
    "clipped",
    report.clipped === true ? "Picture is clipped." : "Clip status was not confirmed.",
  );
}

function aspectFailure(report: QualityReport): QualityFailure | null {
  if (!isFormat(report.format)) return null;
  const expected = EXPECTED_ASPECT[report.format];
  const actual = text(report.aspectRatio);
  if (actual === expected) return null;
  return failure("wrong_aspect", `Aspect ${actual ?? "missing"} does not match ${expected} for ${report.format}.`);
}

function captionFailure(report: QualityReport): QualityFailure | null {
  if (report.captionsRequired !== true) return null;
  if (report.captionsPresent === true) return null;
  return failure("missing_captions", "Captions are required and were not confirmed present.");
}

function rightsFailure(report: QualityReport): QualityFailure | null {
  const rights = text(report.rights);
  if (rights === "licensed" || rights === "original") return null;
  return failure("rights", "Rights must be licensed or original.");
}

function claimFailures(report: QualityReport): QualityFailure[] {
  if (report.claims === undefined) return [];
  if (!Array.isArray(report.claims)) {
    return [failure("factual_claim_without_evidence", "Factual claims were not provided as a list.")];
  }
  const failures: QualityFailure[] = [];
  report.claims.forEach((claim, index) => {
    if (!text(claim?.evidenceId)) {
      failures.push(failure("factual_claim_without_evidence", `Factual claim ${index + 1} has no evidence id.`));
    }
  });
  return failures;
}

function approvalFailure(report: QualityReport): QualityFailure | null {
  const approved = text(report.approvedRevisionId);
  if (!approved) return null;
  const current = text(report.revisionId);
  if (current === approved) return null;
  return failure("approval_revision_mismatch", "Approval is bound to a different revision.");
}

function repairFailure(report: QualityReport): QualityFailure | null {
  if (report.repairAttempts === undefined) return null;
  const attempts = report.repairAttempts;
  if (typeof attempts === "number" && Number.isInteger(attempts) && attempts >= 0 && attempts <= MAX_REPAIR_ATTEMPTS) {
    return null;
  }
  return failure("repair_limit_exceeded", "Repair attempts exceed the limit of 2.");
}

export function evaluateQuality(report: QualityReport | null | undefined): QualityResult {
  if (!report || typeof report !== "object") {
    return { pass: false, failures: [failure("media_corrupt_or_missing", "Quality report is missing.")] };
  }

  const failures = [
    mediaFailure(report),
    formatFailure(report),
    clippedFailure(report),
    aspectFailure(report),
    captionFailure(report),
    rightsFailure(report),
    ...claimFailures(report),
    approvalFailure(report),
    repairFailure(report),
  ].filter((item): item is QualityFailure => item !== null);

  if (failures.length === 0) return { pass: true };
  return { pass: false, failures };
}
