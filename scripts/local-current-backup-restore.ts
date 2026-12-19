/**
 * Back up the current local creatorpilot database and outputs media.
 * Restore into disposable database cp2_local_restore and a separate media folder.
 * Never drops or overwrites creatorpilot.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { cp, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";

const TARGET_DB = "cp2_local_restore";
const FORBIDDEN = new Set(["creatorpilot", "postgres", "aiims_qb", "egms", "ssc", "sai_construction"]);
const BACKUP_ROOT = path.resolve("local-backups", "current");
const MEDIA_BACKUP = path.join(BACKUP_ROOT, "media");
const MEDIA_RESTORE = path.resolve("local-backups", "restore-media");

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const line = readFileSync(".env", "utf8").split(/\r?\n/).find((entry) => entry.startsWith("DATABASE_URL="));
  if (!line) throw new Error("DATABASE_URL is required.");
  let value = line.slice("DATABASE_URL=".length).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  return value;
}

function redact(text: string) {
  return text.replace(/postgresql:\/\/\S+/gi, "[redacted-url]").replace(/password=\S+/gi, "password=[redacted]");
}

function clientBin(name: string) {
  const candidate = `C:\\Program Files\\PostgreSQL\\18\\bin\\${name}.exe`;
  return existsSync(candidate) ? candidate : name;
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`${command} failed (${code}): ${redact(stderr.trim())}`));
    });
  });
}

async function hashTree(root: string) {
  const files: Array<{ path: string; checksum: string }> = [];
  async function walk(current: string) {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const next = path.join(current, entry.name);
      if (entry.isDirectory()) await walk(next);
      else if (entry.isFile()) {
        const bytes = readFileSync(next);
        files.push({ path: path.relative(root, next).replace(/\\/g, "/"), checksum: createHash("sha256").update(bytes).digest("hex") });
      }
    }
  }
  if (existsSync(root)) await walk(root);
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

async function main() {
  const databaseUrl = loadDatabaseUrl();
  const sourceUrl = new URL(databaseUrl);
  if (!["localhost", "127.0.0.1"].includes(sourceUrl.hostname)) throw new Error("Backup refuses a non-loopback database host.");
  const sourceDb = decodeURIComponent(sourceUrl.pathname.replace(/^\//, ""));
  if (sourceDb !== "creatorpilot") throw new Error("This backup command only dumps the local creatorpilot database.");
  if (FORBIDDEN.has(TARGET_DB)) throw new Error("Restore target is not disposable.");

  const pgEnv = { ...process.env, PGPASSWORD: decodeURIComponent(sourceUrl.password) };
  const connection = ["-h", sourceUrl.hostname, "-p", sourceUrl.port || "5432", "-U", decodeURIComponent(sourceUrl.username)];
  const psql = clientBin("psql");
  const pgDump = clientBin("pg_dump");

  await mkdir(BACKUP_ROOT, { recursive: true });
  const dumpPath = path.join(BACKUP_ROOT, "creatorpilot.sql");
  const dump = await run(pgDump, [...connection, "-d", sourceDb, "--format=plain", "--no-owner", "--no-acl"], pgEnv);
  const sanitized = dump.replace(/^SET transaction_timeout = .*;\r?\n/gm, "");
  await writeFile(dumpPath, sanitized);
  const dumpChecksum = createHash("sha256").update(sanitized).digest("hex");

  if (existsSync("outputs")) {
    await mkdir(MEDIA_BACKUP, { recursive: true });
    await cp("outputs", MEDIA_BACKUP, { recursive: true });
  }

  await run(psql, [...connection, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `DROP DATABASE IF EXISTS "${TARGET_DB}" WITH (FORCE)`], pgEnv);
  await run(psql, [...connection, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `CREATE DATABASE "${TARGET_DB}"`], pgEnv);
  await run(psql, [...connection, "-d", TARGET_DB, "-v", "ON_ERROR_STOP=1", "-f", dumpPath], pgEnv);

  const countSql = `SELECT 'projects=' || count(*)::text FROM "VideoProject" UNION ALL SELECT 'episodes=' || count(*)::text FROM "Episode" UNION ALL SELECT 'renders=' || count(*)::text FROM "ProjectRender"`;
  const sourceCounts = (await run(psql, [...connection, "-d", sourceDb, "-t", "-A", "-c", countSql], pgEnv)).trim();
  const targetCounts = (await run(psql, [...connection, "-d", TARGET_DB, "-t", "-A", "-c", countSql], pgEnv)).trim();
  if (sourceCounts !== targetCounts) throw new Error(`Restore counts differ: ${sourceCounts} != ${targetCounts}`);

  if (existsSync(MEDIA_BACKUP)) {
    await mkdir(MEDIA_RESTORE, { recursive: true });
    await cp(MEDIA_BACKUP, MEDIA_RESTORE, { recursive: true });
  }
  const backupHashes = await hashTree(MEDIA_BACKUP);
  const restoreHashes = await hashTree(MEDIA_RESTORE);
  if (JSON.stringify(backupHashes) !== JSON.stringify(restoreHashes)) throw new Error("Restored media checksums differ from the backup.");

  const restoredProjects = (await run(psql, [...connection, "-d", TARGET_DB, "-t", "-A", "-c", `SELECT count(*) FROM "VideoProject"`], pgEnv)).trim();
  const creatorpilotStillThere = (await run(psql, [...connection, "-d", "postgres", "-t", "-A", "-c", `SELECT 1 FROM pg_database WHERE datname = 'creatorpilot'`], pgEnv)).trim();
  if (creatorpilotStillThere !== "1") throw new Error("creatorpilot disappeared during backup.");

  const evidence = {
    sourceDb,
    targetDb: TARGET_DB,
    dumpPath,
    dumpBytes: (await stat(dumpPath)).size,
    dumpChecksum,
    counts: sourceCounts,
    mediaFiles: backupHashes.length,
    restoredProjects: Number(restoredProjects),
    mediaRestore: MEDIA_RESTORE,
    creatorpilotPreserved: true,
  };
  await writeFile(path.join(BACKUP_ROOT, "backup-restore.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence, null, 2));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
