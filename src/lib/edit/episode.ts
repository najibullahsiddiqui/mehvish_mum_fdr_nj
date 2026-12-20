import { clipStartsSec, validateEdl, type EditDecisionList } from "@/lib/edit/edl";
import type { CaptionCue } from "@/lib/render/plan";

/**
 * Editing decisions for a Random Rooms episode: shots inside a scene cut hard, scenes join with a
 * short dissolve, the original procedural bed sits ducked under the dialogue, and each line lands at
 * its planned offset inside its shot on the edited timeline. Caption timing from plan estimates stays
 * labeled approximate.
 */
export const EPISODE_EDIT = { sceneDissolveSec: 0.3, musicGainDb: -22, musicDuckDb: 12 } as const;

export type EpisodeEditScene = {
  id: string;
  durationSec: number;
  shots: Array<{ id: string; durationSec: number; localVideoPath: string }>;
  dialogue: Array<{
    shotId: string | null;
    captionText: string;
    startOffsetMs: number | null;
    durationEstimateMs: number | null;
    localVoicePath: string | null;
  }>;
};

export function buildEpisodeEdl(input: {
  templateId: string;
  width: number;
  height: number;
  fps: number;
  scenes: EpisodeEditScene[];
  srtPath: string;
}): { edl: EditDecisionList; captions: CaptionCue[] } {
  const video: EditDecisionList["video"] = [];
  const transitions: Array<{ atClipIndex: number; kind: "cut" | "crossfade"; durationSec: number; style?: "dissolve" }> = [];
  const shotClipIndex = new Map<string, number>();
  for (const [sceneIndex, scene] of input.scenes.entries()) {
    const shotTotal = scene.shots.reduce((total, shot) => total + Math.max(1, shot.durationSec), 0);
    // A scene planned longer than its shots holds on its last shot, as the earlier renderer did.
    const hold = Math.max(0, Math.max(1, scene.durationSec) - shotTotal);
    for (const [shotIndex, shot] of scene.shots.entries()) {
      const last = shotIndex === scene.shots.length - 1;
      shotClipIndex.set(shot.id, video.length);
      if (video.length > 0) {
        transitions.push(
          shotIndex === 0 && sceneIndex > 0
            ? { atClipIndex: video.length, kind: "crossfade", durationSec: EPISODE_EDIT.sceneDissolveSec, style: "dissolve" }
            : { atClipIndex: video.length, kind: "cut", durationSec: 0 },
        );
      }
      video.push({
        id: shot.id,
        assetPath: shot.localVideoPath,
        kind: "video",
        inSec: 0,
        durationSec: Math.max(1, shot.durationSec) + (last ? hold : 0),
        rights: "original",
      });
    }
  }
  const starts = clipStartsSec({ video, transitions: transitions.map((t) => ({ ...t })) });
  const sceneFirstClip = new Map<string, number>();
  for (const scene of input.scenes) {
    const first = scene.shots[0];
    if (first) sceneFirstClip.set(scene.id, shotClipIndex.get(first.id)!);
  }
  const voices: EditDecisionList["voices"] = [];
  const captions: CaptionCue[] = [];
  for (const scene of input.scenes) {
    for (const line of scene.dialogue) {
      const clipIndex = (line.shotId ? shotClipIndex.get(line.shotId) : undefined) ?? sceneFirstClip.get(scene.id);
      if (clipIndex === undefined) continue;
      const startMs = Math.round((starts[clipIndex]! * 1000) + Math.max(0, line.startOffsetMs ?? 0));
      const durationMs = Math.max(700, line.durationEstimateMs ?? Math.min(4500, Math.max(1200, line.captionText.length * 55)));
      captions.push({ text: line.captionText, startMs, endMs: startMs + durationMs });
      if (line.localVoicePath) voices.push({ path: line.localVoicePath, startSec: startMs / 1000 });
    }
  }
  const edl = validateEdl({
    version: 1,
    templateId: input.templateId,
    width: input.width,
    height: input.height,
    fps: input.fps,
    platform: input.height > input.width ? "shorts" : "long",
    video,
    voices,
    music: { source: "procedural", gainDb: EPISODE_EDIT.musicGainDb, duckUnderVoiceDb: EPISODE_EDIT.musicDuckDb },
    sfx: [],
    progressBar: false,
    captions: { srtPath: captions.length ? input.srtPath : undefined, timing: "approximate", safeZone: { marginBottomPercent: 20, marginRightPercent: 12 } },
    transitions,
    loudness: { targetLUFS: -14, truePeakDb: -1.5 },
  });
  return { edl, captions };
}
