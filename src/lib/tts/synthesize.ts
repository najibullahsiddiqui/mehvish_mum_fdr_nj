import { mkdir } from "node:fs/promises";
import path from "node:path";
import { ProviderUnavailableError } from "@/lib/providers/errors";
import { getLocalTtsConfig } from "@/lib/tts/config";
import { listWindowsSpeechVoices } from "@/lib/tts/windows-speech";
import { routeSpeech } from "@/lib/voice/router";

export type SpeechResult = {
  bytes: Buffer;
  mimeType: string;
  model: string;
  voice: string;
  provider: "windows-speech" | "local-tts" | "piper" | "indic-parler";
};

function mapVoice(
  requested: string | null | undefined,
  voices: Array<{ name: string; language: string }>,
) {
  if (
    requested &&
    voices.some(
      (voice) => voice.name === requested || voice.name.includes(requested),
    )
  )
    return requested;
  const hindi = voices.find((voice) =>
    voice.language.toLowerCase().startsWith("hi"),
  );
  const indian = voices.find((voice) =>
    voice.language.toLowerCase().startsWith("en-in"),
  );
  return hindi?.name || indian?.name || voices[0]?.name || requested || null;
}

export async function getSpeechCapability() {
  const windowsVoices = await listWindowsSpeechVoices();
  const local = getLocalTtsConfig();
  return {
    windowsSpeech: windowsVoices.length > 0,
    windowsVoices,
    hindiSupported:
      windowsVoices.some((voice) =>
        voice.language.toLowerCase().startsWith("hi"),
      ) || Boolean(process.env.PIPER_VOICE_HI?.trim()),
    englishSupported: windowsVoices.some((voice) =>
      voice.language.toLowerCase().startsWith("en"),
    ),
    localHttpTtsEnabled: local.enabled,
    localHttpTtsModel: local.model,
  };
}

export async function synthesizeLocalSpeech(input: {
  text: string;
  voice?: string | null;
  speed?: number;
  language?: string;
  outputPath: string;
}): Promise<SpeechResult> {
  const text = input.text.trim();
  if (!text) throw new ProviderUnavailableError("Speech text is empty.");
  await mkdir(path.dirname(input.outputPath), { recursive: true });

  const routed = await routeSpeech({
    text,
    outputPath: input.outputPath,
    profile: {
      voiceId: input.voice,
      speed: input.speed ?? 1,
      language: input.language,
    },
  });
  const provider =
    routed.provider === "kokoro"
      ? "local-tts"
      : routed.provider === "piper"
        ? "piper"
        : routed.provider === "indic-parler"
          ? "indic-parler"
          : "windows-speech";
  return {
    bytes: routed.bytes || Buffer.alloc(0),
    mimeType: routed.mimeType,
    model: routed.model,
    voice: routed.voice,
    provider:
      routed.provider === "kokoro"
        ? "local-tts"
        : routed.provider === "piper"
          ? "piper"
          : routed.provider === "indic-parler"
            ? "indic-parler"
            : "windows-speech",
  };
}
