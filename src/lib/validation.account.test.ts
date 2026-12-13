import { expect, it } from "vitest";
import { accountConnectSchema } from "@/lib/validation";

it("accepts an Instagram or YouTube label and stores no secret", () => {
  expect(accountConnectSchema.parse({ platform: "youtube", label: " Mehvish ", externalAccountId: " UC123 " })).toEqual({
    platform: "youtube",
    label: "Mehvish",
    externalAccountId: "UC123",
  });
  expect(accountConnectSchema.parse({ platform: "instagram", label: "Reels" }).externalAccountId).toBeNull();
});

it("rejects a token or password on an account connection", () => {
  expect(() =>
    accountConnectSchema.parse({
      platform: "youtube",
      label: "Mehvish",
      accessToken: "secret-token",
    }),
  ).toThrow();
  expect(() =>
    accountConnectSchema.parse({
      platform: "instagram",
      label: "Reels",
      password: "secret",
    }),
  ).toThrow();
});
