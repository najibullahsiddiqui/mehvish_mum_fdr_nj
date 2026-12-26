/**
 * CP2-D12 synthetic representative validation.
 * Creates two disposable local databases, migrates and seeds the source,
 * writes one synthetic media file, dumps and restores onto the second database,
 * then compares counts, publication state, checksum and unique constraints.
 * This does not restore an authorized or production backup.
 */
import "../src/lib/env/load-local-env";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const SOURCE_DB = "cp2_f05_synth_src";
const TARGET_DB = "cp2_f05_synth_dst";
const ALLOWED_HOSTS = new Set(["localhost", "127.0.0.1"]);
const ALLOWED_CREDENTIAL_DBS = new Set(["cp2_sql", "cp2_f05_representative", "creatorpilot"]);
const SYNTHETIC_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...Buffer.from("CP2-F05-SYNTHETIC-MEDIA"),
]);

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required.");
const sourceUrl = new URL(databaseUrl);
const credentialDb = sourceUrl.pathname.replace(/^\//, "");
if (!ALLOWED_HOSTS.has(sourceUrl.hostname)) {
  throw new Error("Synthetic validation refuses a non-loopback database host.");
}
if (!ALLOWED_CREDENTIAL_DBS.has(credentialDb)) {
  throw new Error("Synthetic validation refuses this database name.");
}

function databaseUrlFor(name: string) {
  const url = new URL(databaseUrl!);
  url.pathname = `/${name}`;
  return url.toString();
}

function clientBin(name: string) {
  if (process.platform === "win32") {
    for (const version of ["18", "17", "16", "15", "14"]) {
      const candidate = `C:\\Program Files\\PostgreSQL\\${version}\\bin\\${name}.exe`;
      if (existsSync(candidate)) return candidate;
    }
    const candidate = `C:\\Program Files\\PostgreSQL\\18\\bin\\${name}.exe`;
    if (existsSync(candidate)) return candidate;
  }
  return name;
}

function run(command: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(command, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => {
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(`${command} failed (${code}): ${stderr.trim()}`));
    });
  });
}

const pgEnv = { ...process.env, PGPASSWORD: decodeURIComponent(sourceUrl.password) };
const psql = clientBin("psql");
const pgDump = clientBin("pg_dump");
const connection = ["-h", sourceUrl.hostname, "-p", sourceUrl.port || "5432", "-U", decodeURIComponent(sourceUrl.username)];

async function psqlAdmin(sql: string) {
  await run(psql, [...connection, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-c", sql], pgEnv);
}

async function psqlQuery(database: string, sql: string) {
  return run(psql, [...connection, "-d", database, "-v", "ON_ERROR_STOP=1", "-t", "-A", "-c", sql], pgEnv);
}

async function dropDisposable() {
  await psqlAdmin(`DROP DATABASE IF EXISTS "${SOURCE_DB}" WITH (FORCE)`);
  await psqlAdmin(`DROP DATABASE IF EXISTS "${TARGET_DB}" WITH (FORCE)`);
}

const tempRoot = await mkdtemp(join(tmpdir(), "cp2-f05-synthetic-"));
const mediaPath = join(tempRoot, "synthetic.png");
const dumpPath = join(tempRoot, "synthetic.dump");
let prisma: PrismaClient | null = null;

try {
  await dropDisposable();
  await psqlAdmin(`CREATE DATABASE "${SOURCE_DB}"`);
  await psqlAdmin(`CREATE DATABASE "${TARGET_DB}"`);
  const sourceDatabaseUrl = databaseUrlFor(SOURCE_DB);
  const toolEnv = { ...process.env, DATABASE_URL: sourceDatabaseUrl };
  await run(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], toolEnv);
  await run(process.execPath, ["--import", "tsx", "prisma/seed.ts"], toolEnv);

  prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: sourceDatabaseUrl }) });
  const series = await prisma.randomRoomsSeries.findUniqueOrThrow({ where: { id: "random-rooms-series-default" } });
  await writeFile(mediaPath, SYNTHETIC_BYTES);
  const checksum = createHash("sha256").update(SYNTHETIC_BYTES).digest("hex");
  const episode = await prisma.episode.create({
    data: {
      seriesId: series.id,
      episodeNumber: 905,
      code: "F05SYNTH",
      title: "Synthetic representative fixture",
      premise: "Disposable CP2-D12 validation episode. Not production data.",
      status: "APPROVED",
    },
  });
  const asset = await prisma.mediaAsset.create({
    data: {
      seriesId: series.id,
      episodeId: episode.id,
      assetType: "FINAL_VIDEO",
      status: "APPROVED",
      provider: "synthetic",
      localPath: mediaPath,
      mimeType: "image/png",
      checksum,
      metadata: { f05: "synthetic", bytes: SYNTHETIC_BYTES.length },
    },
  });
  await prisma.randomRoomsPublication.create({
    data: {
      seriesId: series.id,
      episodeId: episode.id,
      finalAssetId: asset.id,
      title: "Synthetic representative fixture",
      status: "DRAFT",
    },
  });
  await prisma.$disconnect();
  prisma = null;

  const dump = await run(pgDump, [...connection, "-d", SOURCE_DB, "--format=plain", "--no-owner", "--no-acl"], pgEnv);
  // PostgreSQL 17+ clients emit transaction_timeout, which PostgreSQL 16 rejects.
  const sanitized = dump.replace(/^SET transaction_timeout = .*;\r?\n/gm, "");
  await writeFile(dumpPath, sanitized);
  await run(psql, [...connection, "-d", TARGET_DB, "-v", "ON_ERROR_STOP=1", "-f", dumpPath], pgEnv);

  const summarySql = `
    SELECT string_agg(item, ',' ORDER BY item) FROM (
      SELECT 'series=' || count(*)::text AS item FROM "RandomRoomsSeries"
      UNION ALL SELECT 'episodes=' || count(*)::text FROM "Episode"
      UNION ALL SELECT 'characters=' || count(*)::text FROM "Character"
      UNION ALL SELECT 'rooms=' || count(*)::text FROM "RoomProfile"
      UNION ALL SELECT 'assets=' || count(*)::text FROM "MediaAsset"
      UNION ALL SELECT 'publications=' || count(*)::text FROM "RandomRoomsPublication"
      UNION ALL SELECT 'migrations=' || count(*)::text FROM "_prisma_migrations"
    ) counts`;
  const sourceSummary = await psqlQuery(SOURCE_DB, summarySql);
  const targetSummary = await psqlQuery(TARGET_DB, summarySql);
  if (sourceSummary !== targetSummary) {
    throw new Error(`Synthetic restore counts differ: ${sourceSummary} != ${targetSummary}`);
  }

  const linkSql = `
    SELECT p.status || '|' || a.checksum || '|' || a."localPath"
    FROM "RandomRoomsPublication" p
    JOIN "MediaAsset" a ON a.id = p."finalAssetId"
    WHERE a.metadata->>'f05' = 'synthetic'`;
  const sourceLink = await psqlQuery(SOURCE_DB, linkSql);
  const targetLink = await psqlQuery(TARGET_DB, linkSql);
  const expectedLink = `DRAFT|${checksum}|${mediaPath}`;
  if (sourceLink !== expectedLink || targetLink !== expectedLink) {
    throw new Error("Synthetic publication, checksum or media link did not survive restore.");
  }

  const constraintSql = `
    SELECT c.relname
    FROM pg_constraint con
    JOIN pg_class c ON c.oid = con.conrelid
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND con.contype IN ('u', 'p')
    ORDER BY 1`;
  const sourceConstraints = await psqlQuery(SOURCE_DB, constraintSql);
  const targetConstraints = await psqlQuery(TARGET_DB, constraintSql);
  if (sourceConstraints !== targetConstraints) {
    throw new Error("Unique and primary constraints differ after synthetic restore.");
  }
  const constraintTables = new Set(sourceConstraints.split(/\r?\n/).map((line) => line.trim()).filter(Boolean));
  for (const table of ["Episode", "RandomRoomsPublication", "GenerationJob"]) {
    if (!constraintTables.has(table)) {
      throw new Error(`Missing constraint coverage for ${table}.`);
    }
  }

  console.log("CP2-D12 synthetic representative validation passed.");
  console.log(`Counts: ${sourceSummary}`);
  console.log("Publication stayed DRAFT. Media checksum matched the synthetic file. Unique constraints matched.");
  console.log("This was a disposable synthetic dump and restore. It is not an authorized backup restore.");
} finally {
  if (prisma) await prisma.$disconnect();
  await dropDisposable().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Failed to drop disposable synthetic databases.");
  });
  await rm(tempRoot, { recursive: true, force: true });
}
