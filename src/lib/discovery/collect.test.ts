import { expect, it } from "vitest";
import { parseRssItems } from "@/lib/discovery/collect";

it("parses RSS items without treating them as live trend scores", () => {
  const items = parseRssItems(`
    <rss><channel>
      <item><title>Desk note</title><link>https://example.com/a</link><description>Imported feed text</description></item>
    </channel></rss>
  `, "2026-12-18T00:00:00.000Z");
  expect(items).toHaveLength(1);
  expect(items[0]?.title).toBe("Desk note");
  expect(items[0]?.rights).toBe("unknown");
});
