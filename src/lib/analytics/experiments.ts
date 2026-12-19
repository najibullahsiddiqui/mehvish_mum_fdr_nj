import { prisma } from "@/lib/prisma";

export async function createExperiment(input: {
  channelId: string;
  name: string;
  variable: string;
  hypothesis: string;
}) {
  return prisma.contentExperiment.create({
    data: {
      channelId: input.channelId,
      name: input.name,
      variable: input.variable,
      hypothesis: input.hypothesis,
      status: "draft",
    },
  });
}

export async function recordExperimentResult(id: string, result: { outcome: string; interval?: [number, number] | null }) {
  return prisma.contentExperiment.update({
    where: { id },
    data: {
      status: "completed",
      result,
    },
  });
}