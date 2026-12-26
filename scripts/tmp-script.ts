import "../src/lib/env/load-local-env";
import { prisma } from "../src/lib/prisma";
async function main() {
  const s = await prisma.scriptVersion.findFirst({ where: { projectId: process.argv[2] }, orderBy: { createdAt: "desc" } });
  console.log(s?.contentMarkdown);
  const c = s?.critiqueSummary as { writer?: { hooks?: unknown; concepts?: Array<{ completeness: number; concept: { title: string; logline: string } }> } } | null;
  console.log(JSON.stringify(c?.writer?.hooks, null, 0));
  console.log(JSON.stringify(c?.writer?.concepts?.map((x) => [x.completeness, x.concept.title, x.concept.logline])));
}
main().finally(() => prisma.$disconnect());
