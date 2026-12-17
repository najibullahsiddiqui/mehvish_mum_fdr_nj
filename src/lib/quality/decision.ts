import { evaluateQuality, type QualityFailure, type QualityReport } from "@/lib/quality/gates";

/** Statuses that approve a project or hand it to publish. They do not call a platform. */
export const PUBLISH_HANDOFF_STATUSES = ["upload_pack", "uploaded"] as const;

export type PublishHandoffStatus = (typeof PUBLISH_HANDOFF_STATUSES)[number];

export type ApprovalDecision =
  | { approved: true; publishHandoff: true; revisionId: string }
  | { approved: false; publishHandoff: false; failures: QualityFailure[] };

export type ProjectStatusDecision =
  | { apply: true; approval: { revisionId: string } | null }
  | { apply: false; failures: QualityFailure[] };

function asQualityReport(value: unknown): QualityReport | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as QualityReport;
}

function revisionText(value: string | null | undefined): string {
  if (typeof value !== "string") return "";
  return value.trim();
}

export function isPublishHandoff(status: string | null | undefined): status is PublishHandoffStatus {
  return status === "upload_pack" || status === "uploaded";
}

/**
 * Approval and the publish handoff share one result.
 * evaluateQuality fail-closes, repair stays at two attempts, and the approval
 * is valid only for the revision id it names.
 */
export function decideApproval(report: QualityReport | null | undefined): ApprovalDecision {
  const result = evaluateQuality(report);
  if (!result.pass) {
    return { approved: false, publishHandoff: false, failures: result.failures };
  }

  const revisionId = revisionText(report?.revisionId);
  const approvedRevisionId = revisionText(report?.approvedRevisionId);
  if (!revisionId || revisionId !== approvedRevisionId) {
    return {
      approved: false,
      publishHandoff: false,
      failures: [
        {
          code: "approval_revision_mismatch",
          message: "Approval is bound to a different revision.",
        },
      ],
    };
  }

  return { approved: true, publishHandoff: true, revisionId };
}

export function decideProjectStatus(input: { status?: string | null; quality?: unknown }): ProjectStatusDecision {
  if (!isPublishHandoff(input.status)) {
    return { apply: true, approval: null };
  }

  const decision = decideApproval(asQualityReport(input.quality));
  if (!decision.approved) {
    return { apply: false, failures: decision.failures };
  }
  return { apply: true, approval: { revisionId: decision.revisionId } };
}
