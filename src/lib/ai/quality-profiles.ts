import { ProviderConfigurationError } from "@/lib/providers/errors";

export const QUALITY_PROFILE_IDS = ["lightweight_local", "high_quality_story", "cinematic_random_rooms"] as const;
export type QualityProfileId = (typeof QUALITY_PROFILE_IDS)[number];

export type QualityProfile = {
  id: QualityProfileId;
  label: string;
  summary: string;
  requiresRealLlm: boolean;
  requiresImageModel: boolean;
  requiresVideoModel: boolean;
  allowsMockText: boolean;
  allowsLocalPlates: boolean;
};

export const QUALITY_PROFILES: Record<QualityProfileId, QualityProfile> = {
  lightweight_local: {
    id: "lightweight_local",
    label: "Lightweight local content",
    summary: "Windows speech, original local plates, and captions. Mock text stays labeled mock.",
    requiresRealLlm: false,
    requiresImageModel: false,
    requiresVideoModel: false,
    allowsMockText: true,
    allowsLocalPlates: true,
  },
  high_quality_story: {
    id: "high_quality_story",
    label: "High-quality AI storytelling",
    summary: "A real language model writes the script and a real image model creates the pictures.",
    requiresRealLlm: true,
    requiresImageModel: true,
    requiresVideoModel: false,
    allowsMockText: false,
    allowsLocalPlates: false,
  },
  cinematic_random_rooms: {
    id: "cinematic_random_rooms",
    label: "Cinematic Random Rooms",
    summary: "Real script, consistent character images, and image-to-video. Local plates are not a substitute.",
    requiresRealLlm: true,
    requiresImageModel: true,
    requiresVideoModel: true,
    allowsMockText: false,
    allowsLocalPlates: false,
  },
};

const PROFILE_ALIASES: Record<string, QualityProfileId> = {
  a: "lightweight_local",
  profile_a: "lightweight_local",
  lightweight: "lightweight_local",
  b: "high_quality_story",
  profile_b: "high_quality_story",
  advanced_local: "high_quality_story",
  c: "cinematic_random_rooms",
  profile_c: "cinematic_random_rooms",
  cinematic: "cinematic_random_rooms",
};

export function resolveQualityProfile(value: string | undefined): QualityProfile {
  const raw = value?.trim() || "lightweight_local";
  const id = (PROFILE_ALIASES[raw.toLowerCase()] || raw) as QualityProfileId;
  const profile = QUALITY_PROFILES[id];
  if (!profile) {
    throw new ProviderConfigurationError(`Unknown content quality profile "${value}".`);
  }
  return profile;
}

export function resolveChannelQualityProfile(channelDefault: string | null | undefined, envValue = process.env.CONTENT_QUALITY_PROFILE) {
  return resolveQualityProfile(channelDefault?.trim() || envValue);
}

export function assertGenuineTextGeneration(input: { providerId: string; profile?: QualityProfile }) {
  const profile = input.profile ?? resolveQualityProfile(process.env.CONTENT_QUALITY_PROFILE);
  if (profile.requiresRealLlm && input.providerId === "mock") {
    throw new ProviderConfigurationError(
      `${profile.label} needs a real language model. Mock text is installed and labeled, but it is not genuine AI generation. Choose an installed Ollama model or approve a paid provider.`,
    );
  }
}
