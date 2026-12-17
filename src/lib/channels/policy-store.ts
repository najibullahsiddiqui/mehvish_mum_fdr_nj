import { HttpError } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import {
  policyFieldsFromChannel,
  renderPolicyContext,
  samePolicyFields,
  type PolicyFields,
} from "@/lib/channels/policy";

function fieldsOf(version: PolicyFields): PolicyFields {
  return policyFieldsFromChannel(version);
}

export async function listChannelPolicy(channelId: string) {
  const channel = await prisma.channelProfile.findUnique({ where: { id: channelId }, select: { id: true } });
  if (!channel) throw new HttpError("Channel not found.", 404);
  const [versions, memories] = await Promise.all([
    prisma.channelPolicyVersion.findMany({
      where: { channelId },
      orderBy: { versionNumber: "desc" },
    }),
    prisma.channelMemoryEntry.findMany({
      where: { channelId, active: true },
      orderBy: { id: "asc" },
    }),
  ]);
  return {
    active: versions[0] ?? null,
    history: versions.map((version) => ({
      id: version.id,
      versionNumber: version.versionNumber,
      note: version.note,
      niche: version.niche,
      language: version.language,
      createdAt: version.createdAt.toISOString(),
    })),
    memories: memories.map((memory) => ({
      id: memory.id,
      channelId: memory.channelId,
      kind: memory.kind,
      body: memory.body,
      active: memory.active,
    })),
  };
}

export async function appendPolicyVersion(channelId: string, fields: PolicyFields, note: string, force = false) {
  const channel = await prisma.channelProfile.findUnique({ where: { id: channelId }, select: { id: true, name: true } });
  if (!channel) throw new HttpError("Channel not found.", 404);
  return prisma.$transaction(async (tx) => {
    const latest = await tx.channelPolicyVersion.findFirst({
      where: { channelId },
      orderBy: { versionNumber: "desc" },
    });
    if (latest && !force && samePolicyFields(fieldsOf(latest), fields)) return latest;
    const created = await tx.channelPolicyVersion.create({
      data: {
        channelId,
        versionNumber: (latest?.versionNumber ?? 0) + 1,
        ...fields,
        note,
      },
    });
    await tx.channelProfile.update({
      where: { id: channelId },
      data: {
        niche: fields.niche,
        language: fields.language,
        audience: fields.audience,
        tone: fields.tone,
        videoStyle: fields.videoStyle,
        contentPillars: fields.contentPillars,
        ctaStyle: fields.ctaStyle,
        doNotSay: fields.doNotSay,
        competitorChannels: fields.competitorChannels,
        monetizationGoal: fields.monetizationGoal,
      },
    });
    return created;
  });
}

export async function rollbackChannelPolicy(channelId: string, versionId: string) {
  const version = await prisma.channelPolicyVersion.findUnique({ where: { id: versionId } });
  if (!version || version.channelId !== channelId) throw new HttpError("Not found.", 404);
  return appendPolicyVersion(channelId, fieldsOf(version), `Rollback to version ${version.versionNumber}`, true);
}

export async function addChannelMemory(channelId: string, kind: string, body: string) {
  const channel = await prisma.channelProfile.findUnique({ where: { id: channelId }, select: { id: true } });
  if (!channel) throw new HttpError("Channel not found.", 404);
  return prisma.channelMemoryEntry.create({
    data: { channelId, kind, body, active: true },
  });
}

export async function removeChannelMemory(channelId: string, memoryId: string) {
  const memory = await prisma.channelMemoryEntry.findFirst({
    where: { id: memoryId, channelId },
    select: { id: true },
  });
  if (!memory) throw new HttpError("Not found.", 404);
  await prisma.channelMemoryEntry.update({ where: { id: memoryId }, data: { active: false } });
  return { id: memoryId };
}

export async function loadChannelPromptContext(channelId: string) {
  const channel = await prisma.channelProfile.findUnique({ where: { id: channelId } });
  if (!channel) throw new HttpError("Channel not found.", 404);
  const [latest, memories] = await Promise.all([
    prisma.channelPolicyVersion.findFirst({ where: { channelId }, orderBy: { versionNumber: "desc" } }),
    prisma.channelMemoryEntry.findMany({ where: { channelId, active: true }, orderBy: { id: "asc" } }),
  ]);
  const fields = latest ? fieldsOf(latest) : policyFieldsFromChannel(channel);
  return renderPolicyContext(channelId, { ...fields, versionNumber: latest?.versionNumber ?? 0 }, memories);
}
