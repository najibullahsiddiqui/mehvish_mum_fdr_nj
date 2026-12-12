import { afterEach, expect, it, vi } from "vitest";
import { ComfyUiClient } from "@/lib/comfyui/client";
import { getComfyUiConfig } from "@/lib/comfyui/config";
import { RunPodClient } from "@/lib/runpod/client";
import { getRunPodConfig } from "@/lib/runpod/config";
import { ProviderCostGuardError } from "@/lib/providers/errors";

afterEach(() => { vi.unstubAllGlobals(); });

it.each([undefined, "false"])("blocks GPU uploads and submissions before fetch (enabled=%s)", async (flag) => {
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  const comfy = new ComfyUiClient(getComfyUiConfig({ COMFYUI_ENABLED: flag }));
  const pod = new RunPodClient(getRunPodConfig({ RUNPOD_ENABLED: flag, RUNPOD_API_KEY: "fixture" }));
  await expect(comfy.uploadImage({ bytes: new Uint8Array(1), filename: "test.png" }))
    .rejects.toBeInstanceOf(ProviderCostGuardError);
  await expect(comfy.submitPrompt({})).rejects.toBeInstanceOf(ProviderCostGuardError);
  await expect(pod.submit({ endpointId: "fixture", input: {} })).rejects.toBeInstanceOf(ProviderCostGuardError);
  expect(network).not.toHaveBeenCalled();
});
