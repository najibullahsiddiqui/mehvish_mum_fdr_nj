import { prisma } from "@/lib/prisma";

export async function requireAssetLicense(input: { licenseId?: string | null; rights: "original" | "licensed" }) {
  if (input.rights === "original") return { ok: true as const };
  if (!input.licenseId) {
    return { ok: false as const, message: "Licensed assets must reference an AssetLicense row." };
  }
  const license = await prisma.assetLicense.findUnique({ where: { id: input.licenseId } });
  if (!license) return { ok: false as const, message: "Asset license record not found." };
  return { ok: true as const, license };
}

export async function registerAssetLicense(input: {
  source: string;
  licenseName: string;
  url?: string | null;
  attribution?: string | null;
  note?: string | null;
}) {
  return prisma.assetLicense.create({
    data: {
      source: input.source,
      licenseName: input.licenseName,
      url: input.url,
      attribution: input.attribution,
      note: input.note,
    },
  });
}