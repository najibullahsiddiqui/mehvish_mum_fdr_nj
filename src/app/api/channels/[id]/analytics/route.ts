import { HttpError, jsonOk, parseBody, routeError } from "@/lib/api";
import {
  approveChannelProposal,
  commitApprovedPolicyUpdate,
  peekApprovedPolicyUpdate,
  readChannelAnalytics,
  syncChannelAnalytics,
} from "@/lib/analytics/learning";
import { policyFieldsFromChannel } from "@/lib/channels/policy";
import { appendPolicyVersion } from "@/lib/channels/policy-store";
import { prisma } from "@/lib/prisma";
import { z } from "zod";

const metricSchema = z.union([
  z.number().finite(),
  z.null(),
  z.object({
    status: z.enum(["available", "unavailable"]),
    value: z.number().finite().nullable(),
  }).strict(),
]);

const snapshotSchema = z.object({
  id: z.string().trim().min(1).max(200),
  fetchedAt: z.string().trim().min(1).max(40),
  platform: z.string().trim().min(1).max(40),
  windowStart: z.string().trim().min(1).max(40),
  windowEnd: z.string().trim().min(1).max(40),
  metrics: z.object({
    views: metricSchema.optional(),
    likes: metricSchema.optional(),
    comments: metricSchema.optional(),
    estimatedMinutesWatched: metricSchema.optional(),
    averageViewDurationSec: metricSchema.optional(),
    averageViewPercentage: metricSchema.optional(),
    subscribersGained: metricSchema.optional(),
    impressions: metricSchema.optional(),
    impressionsCtr: metricSchema.optional(),
  }).strict().optional(),
}).strict();

const commandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sync"), snapshot: snapshotSchema }).strict(),
  z.object({
    action: z.literal("approve"),
    proposalId: z.string().trim().min(1).max(80),
    actor: z.string().trim().min(1).max(80),
  }).strict(),
  z.object({
    action: z.literal("apply"),
    proposalId: z.string().trim().min(1).max(80),
  }).strict(),
]);

type RouteContext = { params: Promise<{ id: string }> };

async function requireChannel(channelId: string) {
  const channel = await prisma.channelProfile.findUnique({ where: { id: channelId } });
  if (!channel) throw new HttpError("Channel not found.", 404);
  return channel;
}

function approvalLine(guidelines: string, proposalId: string, summary: string) {
  const line = `Approved analytics ${proposalId.slice(0, 12)}: ${summary}`.slice(0, 1000);
  const base = guidelines.trim();
  return base ? `${base}\n${line}` : line;
}

export async function GET(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    await requireChannel(id);
    return jsonOk(await readChannelAnalytics(id));
  } catch (error) {
    return routeError(error);
  }
}

export async function POST(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    const data = await parseBody(request, commandSchema);
    const channel = await requireChannel(id);
    if (data.action === "sync") {
      return jsonOk(await syncChannelAnalytics(id, data.snapshot), "Analytics snapshot stored.");
    }
    if (data.action === "approve") {
      return jsonOk(await approveChannelProposal(id, data.proposalId, data.actor), "Approval recorded.");
    }

    const decision = await peekApprovedPolicyUpdate(id, data.proposalId);
    if (!decision.applied) return jsonOk(await readChannelAnalytics(id), "Policy was not changed.");

    const latest = await prisma.channelPolicyVersion.findFirst({
      where: { channelId: id },
      orderBy: { versionNumber: "desc" },
    });
    const source = latest ?? { ...channel, guidelines: "", examples: [] as string[] };
    const fields = policyFieldsFromChannel({
      ...source,
      guidelines: approvalLine(source.guidelines ?? "", decision.proposalId, decision.summary),
    });
    await appendPolicyVersion(id, fields, `Human approved analytics proposal ${decision.proposalId}.`);
    if (!(await commitApprovedPolicyUpdate(id, data.proposalId))) {
      throw new HttpError("Policy was not changed.", 409);
    }
    return jsonOk(await readChannelAnalytics(id), "Policy updated.");
  } catch (error) {
    return routeError(error);
  }
}
