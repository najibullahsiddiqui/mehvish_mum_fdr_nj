import { describe, expect, it } from "vitest";
import { getSpeechCapability } from "@/lib/tts/synthesize";

describe("local speech capability", () => {
  it("reports Windows voices without treating a tone as speech", async () => {
    const capability = await getSpeechCapability();
    expect(capability.localHttpTtsEnabled).toBe(false);
    if (process.platform === "win32") {
      expect(capability.windowsSpeech).toBe(true);
      expect(capability.englishSupported).toBe(true);
      expect(capability.windowsVoices.length).toBeGreaterThan(0);
    }
  });
});
