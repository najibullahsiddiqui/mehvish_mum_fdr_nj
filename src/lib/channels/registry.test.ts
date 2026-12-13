import { expect, it } from "vitest";
import { HttpError } from "@/lib/api";
import { assertSameChannel, slugFromName } from "./registry";

it("builds a stable channel slug from the display name", () => {
  expect(slugFromName(" Mehvish  Mum ")).toBe("mehvish-mum");
  expect(slugFromName("!!!")).toBe("channel");
});

it("hides a row unless the caller names that row's channel", () => {
  expect(() => assertSameChannel("channel-a", "channel-b")).toThrow(HttpError);
  expect(() => assertSameChannel("channel-a", null)).toThrow(HttpError);
  expect(() => assertSameChannel("channel-a", "channel-a")).not.toThrow();
});
