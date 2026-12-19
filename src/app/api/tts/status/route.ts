import { jsonOk, routeError } from "@/lib/api";
import { getLocalTtsConfig } from "@/lib/tts/config";
import { getSpeechCapability } from "@/lib/tts/synthesize";

export async function GET() {
  try {
    const config = getLocalTtsConfig();
    const speech = await getSpeechCapability();
    return jsonOk({
      enabled: speech.windowsSpeech || config.enabled,
      configured: true,
      local: true,
      provider: speech.windowsSpeech ? "windows-speech" : config.enabled ? "local-tts" : "unavailable",
      model: speech.windowsSpeech ? "windows-speech" : config.model,
      defaultVoice: speech.windowsVoices[0]?.name || config.defaultVoice,
      voices: speech.windowsVoices,
      hindiSupported: speech.hindiSupported,
      englishSupported: speech.englishSupported,
      localHttpTtsEnabled: config.enabled,
      baseUrl: config.baseUrl,
    });
  } catch (error) {
    return routeError(error);
  }
}
