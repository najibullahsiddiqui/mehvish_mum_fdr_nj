/**
 * Generates new reference sheet candidates for Random Rooms characters with the current sheet prompt
 * and scores each against its brief with CLIP (stored in the asset's metadata as lookMatch).
 * Candidates stay READY and non-primary: choosing the look is the owner's decision.
 *
 *   npx tsx scripts/generate-character-looks.ts Rex Glitch [count]
 */
import "../src/lib/env/load-local-env";
import { prisma } from "../src/lib/prisma";
import { generateCharacterReferenceCandidates } from "../src/lib/random-rooms/local-references";
import { unloadLocalImageModel } from "../src/lib/image/local-image";

async function main() {
  const args = process.argv.slice(2);
  const count = Number(args[args.length - 1]);
  const names = Number.isFinite(count) ? args.slice(0, -1) : args;
  for (const name of names.length ? names : ["Rex", "Glitch"]) {
    const character = await prisma.character.findFirst({ where: { name } });
    if (!character) throw new Error(`Character ${name} not found.`);
    const created = await generateCharacterReferenceCandidates(character.id, Number.isFinite(count) ? count : 4);
    for (const asset of created) {
      const metadata = asset.metadata as { lookMatch?: { margin?: number; briefSimilarity?: number; driftSimilarity?: number } | null; prompt?: string };
      console.log(JSON.stringify({ character: name, assetId: asset.id, path: asset.localPath, lookMatch: metadata.lookMatch ?? null }));
    }
  }
  await unloadLocalImageModel();
}

main()
  .catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
