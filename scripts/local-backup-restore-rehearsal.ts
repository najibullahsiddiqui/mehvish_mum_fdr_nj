/**
 * CP2-09 local backup and restore rehearsal.
 * Dumps the allowed local database `cp2_f05_representative` and restores
 * that dump onto the disposable copy `cp2_local_restore`.
 * Never restores onto `creatorpilot`. Never drops unrelated databases.
 * This is not a production backup, production restore, or deployment.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { cp, mkdir, mkdtemp, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const SOURCE_DB: string = "cp2_f05_representative";
const TARGET_DB: string = "cp2_local_restore";
const FORBIDDEN_RESTORE_DBS = new Set([
  "creatorpilot",
  "postgres",
  "aiims_qb",
  "egms",
  "ssc",
  "sai_construction",
]);
const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1"]);
const MEDIA_ROOT = "outputs";

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!existsSync(".env")) throw new Error("DATABASE_URL is required.");
  const line = readFileSync(".env", "utf8")
    .split(/\r?\n/)
    .find((entry) => entry.startsWith("DATABASE_URL="));
  if (!line) throw new Error("DATABASE_URL is required.");
  let value = line.slice("DATABASE_URL=".length).trim();
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    value = value.slice(1, -1);
  }
  return value;
}

function redact(text: string) {
  return text.replace(/postgresql:\/\/\S+/gi, "[redacted-url]").replace(/password=\S+/gi, "password=[redacted]");
}

const databaseUrl = loadDatabaseUrl();
const sourceUrl = new URL(databaseUrl);
if (!ALLOWED_HOSTS.has(sourceUrl.hostname)) {
  throw new Error("Local backup rehearsal refuses a non-loopback database host.");
}
if (TARGET_DB === "creatorpilot" || FORBIDDEN_RESTORE_DBS.has(TARGET_DB)) {
  throw new Error("Local backup rehearsal refuses this restore target.");
}
if (SOURCE_DB === TARGET_DB) {
  throw new Error("Restore target must be a disposable copy, not the source database.");
}

function clientBin(name: string) {
  if (process.platform === "win32") {
    for (const version of ["18", "17", "16", "15", "14"]) {
      const candidate = `C:\\Program Files\\PostgreSQL\\${version}\\bin\\${name}.exe`;
      if (existsSync(candidate)) return candidate;
    }
  }
  return name;
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("close", (code) => {
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`${command} failed (${code}): ${redact(stderr.trim())}`));
    });
  });
}

const pgEnv = { ...process.env, PGPASSWORD: decodeURIComponent(sourceUrl.password) };
const psql = clientBin("psql");
const pgDump = clientBin("pg_dump");
const connection = [
  "-h",
  sourceUrl.hostname,
  "-p",
  sourceUrl.port || "5432",
  "-U",
  decodeURIComponent(sourceUrl.username),
];

async function psqlAdmin(sql: string) {
  await run(psql, [...connection, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql], pgEnv);
}

async function psqlQuery(database: string, sql: string) {
  return run(psql, [...connection, "-d", database, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-c", sql], pgEnv);
}

async function databaseExists(name: string) {
  const found = await psqlQuery("postgres", `SELECT 1 FROM pg_database WHERE datname = '${name.replace(/'/g, "''")}'`);
  return found === "1";
}

async function dropRestoreTarget() {
  if (TARGET_DB === "creatorpilot" || FORBIDDEN_RESTORE_DBS.has(TARGET_DB) || TARGET_DB === SOURCE_DB) {
    throw new Error("Refusing to drop a protected database.");
  }
  await psqlAdmin(`DROP DATABASE IF EXISTS "${TARGET_DB}" WITH (FORCE)`);
}

const countSql = `
  SELECT string_agg(item, ',' ORDER BY item) FROM (
    SELECT 'series=' || count(*)::text AS item FROM "RandomRoomsSeries"
    UNION ALL SELECT 'episodes=' || count(*)::text FROM "Episode"
    UNION ALL SELECT 'characters=' || count(*)::text FROM "Character"
    UNION ALL SELECT 'assets=' || count(*)::text FROM "MediaAsset"
    UNION ALL SELECT 'publications=' || count(*)::text FROM "RandomRoomsPublication"
    UNION ALL SELECT 'migrations=' || count(*)::text FROM "_prisma_migrations"
  ) counts`;

const tableSql = `
  SELECT string_agg(tablename, ',' ORDER BY tablename)
  FROM pg_tables
  WHERE schemaname = 'public'`;

const constraintSql = `
  SELECT c.relname
  FROM pg_constraint con
  JOIN pg_class c ON c.oid = con.conrelid
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'public' AND con.contype IN ('u', 'p')
  ORDER BY 1`;

const tempRoot = await mkdtemp(join(tmpdir(), "cp2-09-local-backup-"));
const dumpPath = join(tempRoot, "cp2_f05_representative.sql");
const mediaBackupPath = join(tempRoot, "outputs-backup");
const mediaRestorePath = join(tempRoot, "outputs-restore");

try {
  if (!(await databaseExists(SOURCE_DB))) {
    throw new Error(`Source database ${SOURCE_DB} is missing.`);
  }
  const creatorpilotPresentBefore = await databaseExists("creatorpilot");

  await dropRestoreTarget();
  await psqlAdmin(`CREATE DATABASE "${TARGET_DB}"`);

  const dump = await run(pgDump, [...connection, "-d", SOURCE_DB, "--format=plain", "--no-owner", "--no-acl"], pgEnv);
  const sanitized = dump.replace(/^SET transaction_timeout = .*;\r?\n/gm, "");
  await writeFile(dumpPath, sanitized);
  const dumpBytes = (await stat(dumpPath)).size;
  const dumpChecksum = createHash("sha256").update(sanitized).digest("hex");

  let mediaNote = "outputs media folder is absent; media copy skipped.";
  if (existsSync(MEDIA_ROOT)) {
    await mkdir(mediaBackupPath, { recursive: true });
    await cp(MEDIA_ROOT, mediaBackupPath, { recursive: true });
    await mkdir(mediaRestorePath, { recursive: true });
    await cp(mediaBackupPath, mediaRestorePath, { recursive: true });
    mediaNote = "outputs media folder was copied into the backup and restored beside the dump.";
  }

  await run(psql, [...connection, "-d", TARGET_DB, "-v", "ON_ERROR_STOP=1", "-f", dumpPath], pgEnv);

  const sourceCounts = await psqlQuery(SOURCE_DB, countSql);
  const targetCounts = await psqlQuery(TARGET_DB, countSql);
  if (sourceCounts !== targetCounts) {
    throw new Error(`Restore counts differ: ${sourceCounts} != ${targetCounts}`);
  }

  const sourceTables = await psqlQuery(SOURCE_DB, tableSql);
  const targetTables = await psqlQuery(TARGET_DB, tableSql);
  if (sourceTables !== targetTables) {
    throw new Error("Public table list differs after restore.");
  }

  const sourceConstraints = await psqlQuery(SOURCE_DB, constraintSql);
  const targetConstraints = await psqlQuery(TARGET_DB, constraintSql);
  if (sourceConstraints !== targetConstraints) {
    throw new Error("Unique and primary constraints differ after restore.");
  }

  await dropRestoreTarget();
  const restoreDropped = !(await databaseExists(TARGET_DB));
  const sourceStillPresent = await databaseExists(SOURCE_DB);
  const creatorpilotPresentAfter = await databaseExists("creatorpilot");
  if (!restoreDropped) throw new Error("Disposable restore database was not dropped.");
  if (!sourceStillPresent) throw new Error("Source database disappeared during rehearsal.");
  if (creatorpilotPresentBefore && !creatorpilotPresentAfter) {
    throw new Error("creatorpilot was missing after rehearsal.");
  }

  console.log("CP2-09 local backup and restore rehearsal passed.");
  console.log(`Source: ${SOURCE_DB}`);
  console.log(`Restore target: ${TARGET_DB} (disposable copy; dropped after compare)`);
  console.log(`Dump bytes: ${dumpBytes}`);
  console.log(`Dump SHA-256: ${dumpChecksum}`);
  console.log(`Counts: ${sourceCounts}`);
  console.log("Public tables and unique/primary constraints matched.");
  console.log(mediaNote);
  console.log(`creatorpilot present before=${creatorpilotPresentBefore} after=${creatorpilotPresentAfter}`);
  console.log("This is a local disposable rehearsal. It is not a production backup or production restore.");
} finally {
  await dropRestoreTarget().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Failed to drop disposable restore database.");
  });
  await rm(tempRoot, { recursive: true, force: true });
}
