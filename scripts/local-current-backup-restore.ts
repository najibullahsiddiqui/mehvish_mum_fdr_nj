/**
 * Local backup and restore for the creatorpilot database and outputs media.
 * backup: dump creatorpilot and copy outputs. Does not restore.
 * restore: restore the current dump into disposable cp2_local_restore.
 * Never drops or overwrites creatorpilot.
 */
import "../src/lib/env/load-local-env";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { cp, mkdir, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { resolvePgBin } from "./pg-bin";

const TARGET_DB = "cp2_local_restore";
const FORBIDDEN = new Set(["creatorpilot", "postgres", "aiims_qb", "egms", "ssc", "sai_construction"]);
const BACKUP_ROOT = path.resolve(process.env.BACKUP_ROOT?.trim() || path.join("local-backups", "current"));
const MEDIA_BACKUP = path.join(BACKUP_ROOT, "media");
const MEDIA_RESTORE = path.resolve("local-backups", "restore-media");
const DUMP_PATH = path.join(BACKUP_ROOT, "creatorpilot.sql");
// Current media lives under MEDIA_ROOT (external storage on this workstation). The legacy repo
// "outputs" folder is used only when MEDIA_ROOT is unset.
const MEDIA_SOURCE = path.resolve(process.env.MEDIA_ROOT?.trim() || "outputs");

function driveOf(target: string) {
  return path.parse(path.resolve(target)).root.toLowerCase();
}

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  throw new Error("DATABASE_URL is required.");
}

function redact(text: string) {
  return text.replace(/postgresql:\/\/\S+/gi, "[redacted-url]").replace(/password=\S+/gi, "password=[redacted]");
}

function clientBin(name: string) {
  return resolvePgBin(name);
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

function connectionFromUrl(databaseUrl: string) {
  const sourceUrl = new URL(databaseUrl);
  if (!["localhost", "127.0.0.1"].includes(sourceUrl.hostname)) throw new Error("Backup refuses a non-loopback database host.");
  const sourceDb = decodeURIComponent(sourceUrl.pathname.replace(/^\//, ""));
  if (sourceDb !== "creatorpilot") throw new Error("This backup command only uses the local creatorpilot database.");
  if (FORBIDDEN.has(TARGET_DB)) throw new Error("Restore target is not disposable.");
  const pgEnv = { ...process.env, PGPASSWORD: decodeURIComponent(sourceUrl.password) };
  const connection = ["-h", sourceUrl.hostname, "-p", sourceUrl.port || "5432", "-U", decodeURIComponent(sourceUrl.username)];
  return { sourceDb, pgEnv, connection, psql: clientBin("psql"), pgDump: clientBin("pg_dump") };
}

async function assertCreatorpilotPresent(psql: string, connection: string[], pgEnv: NodeJS.ProcessEnv) {
  const creatorpilotStillThere = (await run(psql, [...connection, "-d", "postgres", "-t", "-A", "-c", `SELECT 1 FROM pg_database WHERE datname = 'creatorpilot'`], pgEnv)).trim();
  if (creatorpilotStillThere !== "1") throw new Error("creatorpilot disappeared during backup or restore.");
}

async function backup() {
  const { sourceDb, pgEnv, connection, psql, pgDump } = connectionFromUrl(loadDatabaseUrl());
  await mkdir(BACKUP_ROOT, { recursive: true });
  const dump = await run(pgDump, [...connection, "-d", sourceDb, "--format=plain", "--no-owner", "--no-acl"], pgEnv);
  const sanitized = dump.replace(/^SET transaction_timeout = .*;\r?\n/gm, "");
  await writeFile(DUMP_PATH, sanitized);
  const dumpChecksum = createHash("sha256").update(sanitized).digest("hex");

  let sourceHashes: Array<{ path: string; checksum: string }> = [];
  if (existsSync(MEDIA_SOURCE)) {
    await mkdir(MEDIA_BACKUP, { recursive: true });
    await cp(MEDIA_SOURCE, MEDIA_BACKUP, { recursive: true });
    sourceHashes = await hashTree(MEDIA_SOURCE);
  }
  const backupHashes = existsSync(MEDIA_BACKUP) ? await hashTree(MEDIA_BACKUP) : [];
  const backupByPath = new Map(backupHashes.map((file) => [file.path, file.checksum]));
  const mismatched = sourceHashes.filter((file) => backupByPath.get(file.path) !== file.checksum).map((file) => file.path);
  if (mismatched.length) throw new Error(`Media backup checksum mismatch for ${mismatched.length} file(s), first: ${mismatched[0]}`);

  await assertCreatorpilotPresent(psql, connection, pgEnv);
  const evidence = {
    action: "backup",
    sourceDb,
    dumpPath: DUMP_PATH,
    dumpBytes: (await stat(DUMP_PATH)).size,
    dumpChecksum,
    mediaSource: MEDIA_SOURCE,
    mediaFiles: backupHashes.length,
    mediaVerifiedAgainstSource: sourceHashes.length,
    mediaChecksumsPath: path.join(BACKUP_ROOT, "media-checksums.json"),
    // A backup on the same drive as the media does not protect against that drive failing.
    sameDriveAsMedia: driveOf(BACKUP_ROOT) === driveOf(MEDIA_SOURCE),
    creatorpilotPreserved: true,
  };
  await writeFile(path.join(BACKUP_ROOT, "media-checksums.json"), `${JSON.stringify(sourceHashes, null, 2)}\n`);
  await writeFile(path.join(BACKUP_ROOT, "backup.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence, null, 2));
}

async function restore() {
  const { sourceDb, pgEnv, connection, psql } = connectionFromUrl(loadDatabaseUrl());
  if (!existsSync(DUMP_PATH)) throw new Error("No current backup dump exists. Run npm run local:backup first.");

  await run(psql, [...connection, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `DROP DATABASE IF EXISTS "${TARGET_DB}" WITH (FORCE)`], pgEnv);
  await run(psql, [...connection, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", `CREATE DATABASE "${TARGET_DB}"`], pgEnv);
  await run(psql, [...connection, "-d", TARGET_DB, "-v", "ON_ERROR_STOP=1", "-f", DUMP_PATH], pgEnv);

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

  await assertCreatorpilotPresent(psql, connection, pgEnv);
  const restoredProjects = (await run(psql, [...connection, "-d", TARGET_DB, "-t", "-A", "-c", `SELECT count(*) FROM "VideoProject"`], pgEnv)).trim();
  const evidence = {
    action: "restore",
    sourceDb,
    targetDb: TARGET_DB,
    dumpPath: DUMP_PATH,
    counts: sourceCounts,
    mediaFiles: backupHashes.length,
    restoredProjects: Number(restoredProjects),
    mediaRestore: MEDIA_RESTORE,
    creatorpilotPreserved: true,
  };
  await writeFile(path.join(BACKUP_ROOT, "backup-restore.json"), `${JSON.stringify(evidence, null, 2)}\n`);
  console.log(JSON.stringify(evidence, null, 2));
}

async function main() {
  const mode = (process.argv[2] || "").trim();
  if (mode === "backup") return backup();
  if (mode === "restore") return restore();
  throw new Error("Usage: local-current-backup-restore.ts backup|restore");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
