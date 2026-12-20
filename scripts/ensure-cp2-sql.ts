import "../src/lib/env/load-local-env";
import { spawnSync } from "node:child_process";
import { resolvePgBin } from "./pg-bin";

const url = new URL(process.env.DATABASE_URL || "");
const env = { ...process.env, PGPASSWORD: decodeURIComponent(url.password) };
const psql = resolvePgBin("psql");
const base = ["-h", url.hostname, "-p", url.port || "5432", "-U", decodeURIComponent(url.username), "-d", "postgres"];
const found = spawnSync(psql, [...base, "-t", "-A", "-c", "SELECT 1 FROM pg_database WHERE datname = 'cp2_sql'"], { env, encoding: "utf8" });
if ((found.stdout || "").trim() !== "1") {
  const created = spawnSync(psql, [...base, "-c", "CREATE DATABASE cp2_sql"], { env, encoding: "utf8" });
  if (created.status !== 0) {
    console.error(created.stderr);
    process.exit(1);
  }
  console.log("created cp2_sql");
} else {
  console.log("cp2_sql exists");
}
