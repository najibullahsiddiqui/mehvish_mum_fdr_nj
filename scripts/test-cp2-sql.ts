import "../src/lib/env/load-local-env";
import { spawnSync } from "node:child_process";

const url = new URL(process.env.DATABASE_URL || "");
url.pathname = "/cp2_sql";
const result = spawnSync("npx", ["vitest", "run", "src/lib/workflow/store.db.test.ts", "src/lib/random-rooms/generation-race.db.test.ts", "src/lib/random-rooms/release-race.db.test.ts"], {
  env: { ...process.env, DATABASE_URL: url.toString() },
  encoding: "utf8",
  shell: true,
  stdio: "inherit",
});
process.exit(result.status ?? 1);
