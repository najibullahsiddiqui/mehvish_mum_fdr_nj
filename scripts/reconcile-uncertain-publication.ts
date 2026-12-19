import "../src/lib/env/load-local-env";
import { prisma } from "../src/lib/prisma";
import {
  CONFIRM_UPLOAD_NOT_ACCEPTED,
  reconcileUncertainPublication,
} from "../src/lib/random-rooms/publication-reconciliation";

const [episodeId, action, value] = process.argv.slice(2);
if (!episodeId || (action !== "attach" && action !== "confirm-not-uploaded")) {
  console.error(
    "Usage: npm run release:reconcile-uncertain -- <episode-id> attach <youtube-video-id>\n" +
    "   or: npm run release:reconcile-uncertain -- <episode-id> confirm-not-uploaded " +
    CONFIRM_UPLOAD_NOT_ACCEPTED,
  );
  process.exitCode = 2;
} else {
  try {
    const result = await reconcileUncertainPublication(
      episodeId,
      action === "attach"
        ? { action: "attach-video-id", youtubeVideoId: value || "" }
        : { action: "confirm-not-uploaded", confirmation: value || "" },
    );
    console.log(`Reconciled publication ${result.id}: status=${result.status}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Publication reconciliation failed.");
    process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}
