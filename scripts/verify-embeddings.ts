import "../src/lib/env/load-local-env";
import { checkTopicOriginality } from "../src/lib/brain/originality";
import { cosineEmbedding, embedText } from "../src/lib/brain/embeddings";
import { prisma } from "../src/lib/prisma";

async function main() {
  const a = await embedText("store leftover rice safely overnight");
  const b = await embedText("how to keep cooked rice safe in the fridge");
  const c = await embedText("history of the cricket world cup");
  const first = await checkTopicOriginality({
    channelId: "sample-channel-ai-hinglish",
    topic: "store leftover rice safely overnight",
  });
  const second = await checkTopicOriginality({
    channelId: "sample-channel-ai-hinglish",
    topic: "how to keep cooked rice safe in the fridge",
  });
  console.log(
    JSON.stringify(
      {
        dim: a.length,
        related: cosineEmbedding(a, b),
        unrelated: cosineEmbedding(a, c),
        first,
        second,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
