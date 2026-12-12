import process from "node:process";
import console from "node:console";
// Only against the isolated, seeded mock server. Creates a disposable project.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright-core");
const base = "http://127.0.0.1:3131";
assert.equal(process.env.DATABASE_URL,"postgresql://postgres@127.0.0.1:55432/cp2_sql");
assert.equal(process.env.LLM_PROVIDER, "mock");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(base);
  await page.getByText("Open studio →", {exact:true}).click();
  await page.getByText("Characters", {exact:true}).first().waitFor();
  const request = (path, body) => page.evaluate(async ([path, body]) => {
    const response = await globalThis.fetch("/api/"+path, body ? {
      method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body),
    } : {});
    const json = await response.json();
    if (!response.ok || !json.ok) throw Error(path+" failed "+response.status);
    return json.data;
  }, [path,body]);
  const dashboard = await request("dashboard");
  assert.ok(dashboard.dbAvailable && dashboard.randomRooms.series.length);
  assert.equal(dashboard.providerStatus.llmProvider.providerId, "mock");
  const topic = "Foundation smoke "+Date.now();
  const project = await request("projects", {topic});
  await request("generate/research", {projectId:project.id});
  await page.reload();
  const saved = (await request("projects")).find(row => row.id === project.id);
  assert.equal(saved.topic, topic);
  assert.ok(saved.researchBriefs.length);
  const file = await page.request.get(base+"/api/projects/"+project.id+"/export");
  assert.ok(file.ok() && (await file.text()).includes(topic));
  assert.equal((await page.request.get(base+"/api/random-rooms/episodes?status=invalid")).status(),422);
  assert.deepEqual(errors, []);
  console.log("Dashboard, studio, mock research, reload, export and invalid status passed");
} finally {
  await browser.close();
}
