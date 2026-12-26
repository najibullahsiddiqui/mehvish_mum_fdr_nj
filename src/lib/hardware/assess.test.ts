import { describe, expect, it } from "vitest";
import { classifyHardwareProfile, recommendInference } from "@/lib/hardware/assess";

describe("hardware profile classification", () => {
  it("classifies an integrated GPU workstation without treating RAM as VRAM", () => {
    expect(classifyHardwareProfile({
      gpus: [{ name: "Intel(R) Iris(R) Xe Graphics", adapterRamGb: 2, dedicatedVramGb: 0, integrated: true }],
      ramGb: 16,
      paidOrCloudConfigured: false,
    })).toBe("integrated_gpu");
  });

  it("classifies a discrete GPU and optional cloud separately", () => {
    const gpu = { name: "NVIDIA GeForce RTX 4060", adapterRamGb: 8, dedicatedVramGb: 8, integrated: false };
    expect(classifyHardwareProfile({ gpus: [gpu], ramGb: 32, paidOrCloudConfigured: false })).toBe("discrete_gpu");
    expect(classifyHardwareProfile({ gpus: [gpu], ramGb: 32, paidOrCloudConfigured: true })).toBe("hybrid_optional_cloud");
  });

  it("recommends CPU quantized models on integrated graphics", () => {
    const advice = recommendInference("integrated_gpu", 16, []);
    expect(advice.offload).toMatch(/not treat pagefile or SSD as VRAM/i);
  });
});
