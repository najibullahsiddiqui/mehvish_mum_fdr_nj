import { Buffer } from "node:buffer";
import process from "node:process";
import console from "node:console";
// Run with playwright-core on NODE_PATH and Chromium installed.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { build } from "esbuild";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const bundle = await build({
  stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import { ReferenceManager } from "./src/components/random-rooms/ReferenceManager";
    const root = createRoot(document.body);
    globalThis.show = id => root.render(id ? <ReferenceManager ownerType="room" ownerId={id} label={id}/> : null);
    globalThis.requests = [];
    globalThis.fetch = (url, options) => new Promise(resolve => {
      requests.push({method: options?.method || "GET", reply(id) {
        resolve({ok:!!id, json:async()=>id ? {ok:true,data:[{id}]} : {ok:false,error:"late failure"}});
      }});
    });
  ` },
  jsx: "automatic", bundle: true, write: false,
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || chromium.executablePath() });
try {
  for (const action of ["Remove", "Make primary", "Upload"]) {
    const page = await browser.newPage();
    page.setDefaultTimeout(4000);
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    const show = async (id, count) => {
      await page.evaluate(id => globalThis.show(id), id);
      await page.waitForFunction(n => globalThis.requests.length === n, count);
    };
    const reply = (index, id) => page.evaluate(([i, id]) => globalThis.requests[i].reply(id), [index, id]);
    await show("A", 1);
    await show("B", 2);
    await show("A", 3);
    await reply(2, "current");
    await page.locator('img[src="/api/media/current"]').waitFor({state:"attached"});
    await reply(0, "old");
    await reply(1, null);
    if (action === "Upload") {
      await page.locator("input").setInputFiles({name:"a.png",mimeType:"image/png",buffer:Buffer.from("fixture")});
    } else await page.getByTitle(action).click();
    await page.waitForFunction(() => globalThis.requests.length === 4);
    assert.equal(await page.evaluate(() => globalThis.requests[3].method),
      { Remove:"DELETE", "Make primary":"PATCH", Upload:"POST" }[action]);
    await show("B", 5);
    assert.equal(await page.locator("img").count(), 0);
    await reply(4, "new");
    await reply(3, action === "Remove" ? null : "old");
    await page.locator('img[src="/api/media/new"]').waitFor({state:"attached"});
    assert.doesNotMatch(await page.locator("body").innerText(), /late failure/);
    assert.equal(await page.evaluate(() => globalThis.requests.length), 5);
    await page.getByTitle("Remove").click();
    await page.waitForFunction(() => globalThis.requests.length === 6);
    await show("C", 7);
    await page.evaluate(() => globalThis.show("B"));
    await page.getByText("B references").waitFor();
    assert.equal(await page.locator("img").count(), 0);
    assert.equal(await page.evaluate(() => globalThis.requests.length), 7);
    await reply(5, "deleted");
    await page.waitForFunction(() => globalThis.requests.length === 8);
    await reply(7, "fresh");
    await page.locator('img[src="/api/media/fresh"]').waitFor({state:"attached"});
    await show("C", 9);
    await page.evaluate(() => globalThis.show(null));
    await page.locator("section").waitFor({state:"detached"});
    await reply(8, "unmounted");
    assert.equal(await page.locator("img").count(), 0);
    console.log(action, "passed");
    await page.close();
  }
} finally {
  await browser.close();
}
