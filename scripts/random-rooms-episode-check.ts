import "../src/lib/env/load-local-env";
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { prisma } from "../src/lib/prisma";
import { synthesizeDialogueVoice } from "../src/lib/random-rooms/production-service";
import { reviewFinalVideo } from "../src/lib/random-rooms/pipeline-service";
import { renderEpisode } from "../src/lib/render/service";
import { resolveFfmpegBinary } from "../src/lib/render/ffmpeg-bin";
import { probePlayableVideo } from "../src/lib/render/probe";
import { episodeMediaDirectory } from "../src/lib/media/storage";
import { buildStoredZip } from "../src/lib/export/zip";
import { sha256File } from "../src/lib/render/encode";

const execFileAsync = promisify(execFile);
process.env.RENDER_ENABLED = "true";

async function makeClip(ffmpegPath: string, outputPath: string, text: string, durationSec: number) {
  const font = "C\\\\:/Windows/Fonts/arial.ttf";
  const safe = text.replace(/['"\\:]/g, "").slice(0, 42);
  await execFileAsync(ffmpegPath, [
    "-y", "-f", "lavfi", "-i", `color=c=0x1f2937:s=720x1280:d=${durationSec}:r=30`,
    "-vf", `drawtext=fontfile=${font}:text='${safe}':fontcolor=white:fontsize=34:x=(w-text_w)/2:y=(h-text_h)/2`,
    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-an", outputPath,
  ], { timeout: 60_000, windowsHide: true });
}

async function main() {
  const series = await prisma.randomRoomsSeries.findFirst({
    include: { characters: { take: 4 }, rooms: { take: 4 }, episodes: { orderBy: { episodeNumber: "desc" }, take: 1 } },
  });
  if (!series || series.characters.length < 2 || series.rooms.length < 1) {
    throw new Error("Random Rooms needs existing characters and rooms.");
  }
  const ffmpegPath = await resolveFfmpegBinary("ffmpeg");
  if (!ffmpegPath) throw new Error("FFmpeg was not found.");

  const episodeNumber = (series.episodes[0]?.episodeNumber || 0) + 1;
  const code = `RR-LOCAL-${episodeNumber}`;
  const episode = await prisma.episode.create({
    data: {
      seriesId: series.id,
      episodeNumber,
      code,
      title: "The misplaced remote",
      premise: "Two roommates search the same room for a remote that never left the table.",
      hook: "The remote is missing, and both of them are sure the other one moved it.",
      comedyAngle: "They keep searching past the obvious answer.",
      targetDurationSec: 45,
      targetAspectRatio: "9:16",
      language: "en",
      status: "PLANNED",
      characterAssignments: {
        create: series.characters.slice(0, 2).map((character, index) => ({
          characterId: character.id,
          roleInEpisode: index === 0 ? "lead" : "foil",
          priority: index + 1,
        })),
      },
    },
  });

  const rooms = series.rooms;
  const characters = series.characters;
  const beats = [
    { title: "The empty cushion", line: `${characters[0].name} checks the sofa and says the remote has vanished again.`, room: rooms[0] },
    { title: "The wrong drawer", line: `${characters[1].name} opens the kitchen drawer and insists it was never in the living room.`, room: rooms[1] || rooms[0] },
    { title: "The table", line: `${characters[0].name} finally sees the remote on the table and both of them start laughing.`, room: rooms[0] },
  ];

  for (const [index, beat] of beats.entries()) {
    const scene = await prisma.scene.create({
      data: {
        episodeId: episode.id,
        sceneNumber: index + 1,
        roomId: beat.room.id,
        title: beat.title,
        summary: beat.line,
        purpose: "Advance the search",
        beat: beat.title,
        durationSec: 8,
        status: "PLANNED",
      },
    });
    for (const shotNumber of [1, 2]) {
      const shot = await prisma.shot.create({
        data: {
          sceneId: scene.id,
          shotNumber,
          shotType: shotNumber === 1 ? "wide" : "close",
          cameraFraming: shotNumber === 1 ? "room" : "character",
          cameraMovement: "static",
          actionDescription: beat.line,
          visualDescription: `${characters[shotNumber - 1]?.name || characters[0].name} in ${beat.room.name}`,
          imagePrompt: `${beat.room.name} original local plate`,
          videoPrompt: `${beat.title} shot ${shotNumber}`,
          durationSec: 4,
          emotion: "comic",
          status: "READY",
        },
      });
      const directory = episodeMediaDirectory(series.slug, episode.code, "video");
      await mkdir(directory, { recursive: true });
      const clip = path.join(directory, `scene-${index + 1}-shot-${shotNumber}.mp4`);
      await makeClip(ffmpegPath, clip, `${beat.room.name}`, 4);
      await prisma.mediaAsset.create({
        data: {
          seriesId: series.id,
          episodeId: episode.id,
          sceneId: scene.id,
          shotId: shot.id,
          roomId: beat.room.id,
          characterId: characters[0].id,
          assetType: "VIDEO_CLIP",
          status: "READY",
          provider: "local-ffmpeg",
          model: "original-plate",
          localPath: clip,
          mimeType: "video/mp4",
          durationSec: 4,
          checksum: await sha256File(clip),
        },
      });
    }
    const speaker = characters[index % 2];
    const line = await prisma.dialogueLine.create({
      data: {
        sceneId: scene.id,
        characterId: speaker.id,
        lineNumber: 1,
        text: beat.line,
        captionText: beat.line,
        emotion: "comic",
      },
    });
    await synthesizeDialogueVoice(line.id);
  }

  const rendered = await renderEpisode(episode.id);
  const probe = await probePlayableVideo(rendered.outputPath, ffmpegPath);
  const reviewed = await reviewFinalVideo(rendered.asset.id, "approve");
  const exportDir = episodeMediaDirectory(series.slug, episode.code, "export");
  await mkdir(exportDir, { recursive: true });
  const zipPath = path.join(exportDir, "package.zip");
  const zip = buildStoredZip([
    { name: "final.mp4", data: await readFile(rendered.outputPath) },
    { name: "manifest.json", data: await readFile(rendered.manifestPath) },
  ]);
  await writeFile(zipPath, zip);

  const evidence = {
    episodeId: episode.id,
    code,
    characters: characters.slice(0, 2).map((character) => character.name),
    rooms: rooms.slice(0, 2).map((room) => room.name),
    scenes: beats.length,
    outputPath: rendered.outputPath,
    probe,
    review: reviewed?.status,
    zipPath,
    published: false,
  };
  const outDir = path.resolve("outputs", "verification");
  await mkdir(outDir, { recursive: true });
  await writeFile(path.join(outDir, "random-rooms-episode.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
}).finally(async () => {
  await prisma.$disconnect();
});
