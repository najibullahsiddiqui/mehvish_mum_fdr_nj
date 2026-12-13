import { expect, it } from "vitest";
import { HttpError } from "@/lib/api";
import { assertSameChannel, slugFromName } from "./registry";

it("builds a stable channel slug from the display name", () => {
  expect(slugFromName(" Mehvish  Mum ")).toBe("mehvish-mum");
  expect(slugFromName("!!!")).toBe("channel");
});

it("hides a row when the caller names a different channel", () => {
  expect(() => assertSameChannel("channel-a", "channel-b")).toThrow(HttpError);
  expect(() => assertSameChannel("channel-a", null)).not.toThrow();
  expect(() => assertSameChannel("channel-a", "channel-a")).not.toThrow();
});
