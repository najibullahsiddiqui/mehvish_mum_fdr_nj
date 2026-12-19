export type PremiumAdapterId = "kling" | "runway" | "heygen" | "image_to_video" | "lip_sync" | "character_lora" | "dubbing";

export type PremiumAdapter = {
  id: PremiumAdapterId;
  label: string;
  enabled: boolean;
  blockedReason: string;
  ownerApproval: {
    downloadGb?: number;
    license: string;
    ramGb?: number;
    diskGb?: number;
    costNote: string;
  };
};

export function listPremiumAdapters(env: Record<string, string | undefined> = process.env): PremiumAdapter[] {
  const paid = env.ALLOW_PAID_AI === "true";
  return [
    {
      id: "image_to_video",
      label: "Selective image-to-video (Wan/LTX class)",
      enabled: false,
      blockedReason: "No discrete GPU and owner has not approved GPU rental.",
      ownerApproval: { downloadGb: 8, license: "Model-specific open license", ramGb: 12, diskGb: 10, costNote: "RunPod ~$0.69/hr estimate" },
    },
    {
      id: "lip_sync",
      label: "LatentSync lip-sync",
      enabled: env.LATENTSYNC_ENABLED === "true" && paid,
      blockedReason: "Requires ~8 GB VRAM and explicit enable flag.",
      ownerApproval: { downloadGb: 6, license: "Apache-2.0 (verify tag)", ramGb: 16, diskGb: 8, costNote: "Local only if GPU approved" },
    },
    {
      id: "kling",
      label: "Kling video API",
      enabled: paid && env.KLING_API_KEY?.trim() !== undefined,
      blockedReason: "Paid API disabled (ALLOW_PAID_AI=false).",
      ownerApproval: { license: "Vendor ToS", costNote: "~$0.11/s list estimate" },
    },
    {
      id: "runway",
      label: "Runway Gen-4 adapter",
      enabled: false,
      blockedReason: "Paid/cloud adapter disabled by default.",
      ownerApproval: { license: "Vendor ToS", costNote: "Per-second vendor billing" },
    },
    {
      id: "heygen",
      label: "HeyGen avatar/lip-sync",
      enabled: false,
      blockedReason: "Out of local-first scope unless explicitly approved.",
      ownerApproval: { license: "Vendor ToS", costNote: "Credit-based" },
    },
    {
      id: "character_lora",
      label: "Character LoRA training",
      enabled: false,
      blockedReason: "Training not attempted before reference sheets.",
      ownerApproval: { downloadGb: 4, license: "Dataset-dependent", diskGb: 6, costNote: "GPU hours" },
    },
    {
      id: "dubbing",
      label: "Multi-language dubbing",
      enabled: false,
      blockedReason: "Optional P3 feature; Hindi voice pack not installed.",
      ownerApproval: { license: "Voice model dependent", costNote: "Sidecar/API optional" },
    },
  ];
}