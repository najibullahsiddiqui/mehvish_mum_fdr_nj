import { expect, it } from "vitest";
import { buildStoredZip } from "@/lib/export/zip";

it("builds a zip that starts with a local file header and ends with the central directory marker", () => {
  const zip = buildStoredZip([{ name: "metadata.json", data: Buffer.from("{\"published\":false}\n") }]);
  expect(zip.subarray(0, 4).toString("hex")).toBe("504b0304");
  expect(zip.includes(Buffer.from("metadata.json"))).toBe(true);
  expect(zip.subarray(zip.length - 22, zip.length - 18).toString("hex")).toBe("504b0506");
});
