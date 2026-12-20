import "../src/lib/env/load-local-env";
import { prisma } from "../src/lib/prisma";

async function main() {
  const ids = [
    "cmxvd7uk70000wcyz1xxb625s",
    "cmxvdsrh00008wcyzrcnbvdmb",
    "cmxvdsrmq000gwcyziufnkata",
  ];
  const projects = await prisma.videoProject.findMany({
    where: { id: { in: ids } },
    include: {
      scripts: { orderBy: { createdAt: "desc" }, take: 1 },
      renders: { orderBy: { createdAt: "desc" }, take: 1 },
      generationLogs: { orderBy: { createdAt: "desc" }, take: 8 },
    },
  });
  for (const project of projects) {
    const script = project.scripts[0];
    const body = script?.contentMarkdown || script?.body || "";
    console.log(
      JSON.stringify({
        id: project.id,
        topic: project.topic,
        status: project.status,
        videoType: project.videoType,
        scriptLen: body.length,
        mock: /MOCK OUTPUT/i.test(body),
        scriptHead: body.slice(0, 220).replace(/\s+/g, " "),
        renderVoice: project.renders[0]?.voiceSource ?? null,
        renderPath: project.renders[0]?.outputPath ?? null,
        logs: project.generationLogs.map((log) => ({
          featureName: log.featureName,
          provider: log.provider,
          model: log.model,
          status: log.status,
        })),
      }),
    );
  }
  const workflows = await prisma.workflowRun.findMany({
    where: { projectId: { in: ids } },
    select: { id: true, projectId: true, status: true, kind: true },
  });
  console.log("WORKFLOWS", JSON.stringify(workflows));
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
