export type PublishingEnv = Record<string, string | undefined>;

export type PublishingPlatform = "instagram" | "youtube";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

export function readPublishingBaseUrl(platform: PublishingPlatform, env: PublishingEnv = process.env) {
  const key = platform === "instagram" ? "INSTAGRAM_PUBLISH_BASE_URL" : "YOUTUBE_PUBLISH_BASE_URL";
  return env[key]?.trim() || "";
}

export function isLocalhostUrl(value: string) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && LOCAL_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Live platform hosts stay unused. Fixture adapters run until the owner sets a localhost URL.
 * A non-local URL is ignored so this phase cannot call Instagram or YouTube.
 */
export function publishingAdapterMode(platform: PublishingPlatform, env: PublishingEnv = process.env) {
  const baseUrl = readPublishingBaseUrl(platform, env);
  if (isLocalhostUrl(baseUrl)) return { mode: "localhost-fixture" as const, baseUrl };
  return { mode: "local-fixture" as const, baseUrl: "" };
}

export function publicPublishAllowed() {
  return false;
}
