import { mkdir } from "node:fs/promises";
import path from "node:path";
import { ProviderUnavailableError } from "@/lib/providers/errors";
import { LocalTtsClient } from "@/lib/tts/client";
import { getLocalTtsConfig } from "@/lib/tts/config";
import { listWindowsSpeechVoices, synthesizeWindowsSpeech } from "@/lib/tts/windows-speech";

export type VoiceProviderId = "kokoro" | "piper" | "windows-speech" | "indic-parler";

export type VoiceProfile = {
  provider?: VoiceProviderId;
  voiceId?: string | null;
  speed?: number;
  pitch?: number;
  styleNote?: string;
  language?: string;
};

export type VoiceAttempt = {
  provider: VoiceProviderId | "skipped";
  ok: boolean;
  message?: string;
};

export type RoutedSpeechResult = {
  bytes?: Buffer;
  mimeType: string;
  model: string;
  voice: string;
  provider: VoiceProviderId;
  attempts: VoiceAttempt[];
};

const PROVIDER_ORDER_EN: VoiceProviderId[] = ["kokoro", "piper", "windows-speech"];
const PROVIDER_ORDER_HI: VoiceProviderId[] = ["indic-parler", "piper", "windows-speech"];

function languageCode(profile: VoiceProfile) {
  return (profile.language || "en").toLowerCase();
}

function orderForLanguage(profile: VoiceProfile) {
  if (profile.provider) return [profile.provider, ...(languageCode(profile).startsWith("hi") ? PROVIDER_ORDER_HI : PROVIDER_ORDER_EN)];
  return languageCode(profile).startsWith("hi") ? PROVIDER_ORDER_HI : PROVIDER_ORDER_EN;
}

async function tryKokoro(text: string, profile: VoiceProfile, outputPath: string) {
  const local = getLocalTtsConfig();
  if (!local.enabled) throw new ProviderUnavailableError("Kokoro local HTTP TTS is disabled.");
  const result = await new LocalTtsClient(local).synthesize({
    text,
    voice: profile.voiceId,
    speed: profile.speed ?? 1,
    format: "wav",
  });
  const { writeFile } = await import("node:fs/promises");
  await writeFile(outputPath, result.bytes);
  return { ...result, provider: "kokoro" as const };
}

async function tryPiper(text: string, profile: VoiceProfile, outputPath: string) {
  const bin = process.env.PIPER_BIN?.trim();
  const hindi = languageCode(profile).startsWith("hi");
  const model = (hindi ? process.env.PIPER_VOICE_HI?.trim() : process.env.PIPER_VOICE?.trim()) || process.env.PIPER_VOICE?.trim();
  if (!bin || !model) throw new ProviderUnavailableError("Piper is not configured.");
  const speed = Math.min(1.6, Math.max(0.7, profile.speed ?? 1));
  const lengthScale = (1 / speed).toFixed(3);
  const { spawn } = await import("node:child_process");
  await new Promise<void>((resolve, reject) => {
    const child = spawn(bin, ["--model", model, "--output_file", outputPath, "--length_scale", lengthScale], {
      windowsHide: true,
      stdio: ["pipe", "ignore", "pipe"],
    });
    child.stdin.write(text);
    child.stdin.end();
    child.on("error", reject);
    child.on("close", (code) => (code === 0 ? resolve() : reject(new ProviderUnavailableError(`Piper exited ${code}.`))));
  });
  return {
    bytes: await import("node:fs/promises").then((fs) => fs.readFile(outputPath)),
    mimeType: "audio/wav",
    model,
    voice: profile.voiceId || model,
    provider: "piper" as const,
  };
}

async function tryIndicParler(text: string, profile: VoiceProfile) {
  const base = process.env.INDIC_PARLER_URL?.trim();
  if (!base || process.env.INDIC_PARLER_ENABLED !== "true") {
    throw new ProviderUnavailableError("Indic Parler sidecar is disabled.");
  }
  const response = await fetch(`${base.replace(/\/$/, "")}/synthesize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, description: profile.styleNote || "clear neutral narration", language: profile.language || "hi" }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!response.ok) throw new ProviderUnavailableError(`Indic Parler returned HTTP ${response.status}.`);
  const bytes = Buffer.from(await response.arrayBuffer());
  return {
    bytes,
    mimeType: "audio/wav",
    model: "indic-parler",
    voice: profile.voiceId || "indic-parler",
    provider: "indic-parler" as const,
  };
}

async function tryWindows(text: string, profile: VoiceProfile, outputPath: string) {
  const voices = await listWindowsSpeechVoices();
  if (!voices.length) throw new ProviderUnavailableError("No Windows speech voices are installed.");
  const hindiRequested = languageCode(profile).startsWith("hi");
  const hindiInstalled = voices.some((v) => v.language.toLowerCase().startsWith("hi"));
  if (hindiRequested && !hindiInstalled) {
    throw new ProviderUnavailableError("Hindi narration is not installed on this Windows voice list.");
  }
  const rate = Math.round(((profile.speed ?? 1) - 1) * 10);
  const voice = profile.voiceId || voices.find((v) => v.language.toLowerCase().startsWith(languageCode(profile)))?.name || voices[0]!.name;
  const result = await synthesizeWindowsSpeech({ text, voice, rate, outputPath });
  return { ...result, provider: "windows-speech" as const, voice };
}

export async function routeSpeech(input: {
  text: string;
  profile?: VoiceProfile;
  outputPath: string;
}): Promise<RoutedSpeechResult> {
  const text = input.text.trim();
  if (!text) throw new ProviderUnavailableError("Speech text is empty.");
  await mkdir(path.dirname(input.outputPath), { recursive: true });
  const profile = input.profile ?? {};
  const attempts: VoiceAttempt[] = [];
  const order = [...new Set(orderForLanguage(profile))];

  for (const provider of order) {
    try {
      if (provider === "kokoro") {
        const result = await tryKokoro(text, profile, input.outputPath);
        attempts.push({ provider, ok: true });
        return { ...result, provider: "kokoro", attempts };
      }
      if (provider === "piper") {
        const result = await tryPiper(text, profile, input.outputPath);
        attempts.push({ provider, ok: true });
        return { ...result, provider: "piper", attempts };
      }
      if (provider === "indic-parler") {
        const result = await tryIndicParler(text, profile);
        const { writeFile } = await import("node:fs/promises");
        await writeFile(input.outputPath, result.bytes);
        attempts.push({ provider, ok: true });
        return { ...result, attempts };
      }
      if (provider === "windows-speech") {
        const result = await tryWindows(text, profile, input.outputPath);
        attempts.push({ provider, ok: true });
        return { ...result, attempts };
      }
    } catch (error) {
      attempts.push({
        provider,
        ok: false,
        message: error instanceof Error ? error.message : "Voice provider failed.",
      });
    }
  }
  attempts.push({ provider: "skipped", ok: false, message: "No voice provider succeeded." });
  throw new ProviderUnavailableError("All voice providers failed.", { attempts });
}