// Disposable SQL check. All fixture changes roll back, including on failure.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { Client } from "pg";
const db = new Client({ connectionString: "postgresql://postgres:postgres@127.0.0.1:55432/cp2_sql" });
await db.connect();
async function rejectDuplicate(sql, params, constraint) {
  await db.query(sql, [randomUUID(), ...params]);
  await db.query("SAVEPOINT candidate");
  await assert.rejects(db.query(sql, [randomUUID(), ...params]), { code:"23505", constraint });
  await db.query("ROLLBACK TO SAVEPOINT candidate");
}
try {
  await db.query("BEGIN");
  const {rows:[room]} = await db.query('SELECT id,"seriesId" FROM "RoomProfile" LIMIT 1');
  assert.ok(room);
  await rejectDuplicate(`INSERT INTO "MediaAsset"
    (id,"roomId","seriesId","assetType","isPrimary","updatedAt")
    VALUES ($1,$2,$3,'ROOM_REFERENCE',true,now())`,
    [room.id, room.seriesId], "MediaAsset_primary_room_reference_key");
  const episode = randomUUID();
  await db.query(`INSERT INTO "Episode" (id,"seriesId","episodeNumber",code,title,premise,"updatedAt")
    VALUES ($1,$2,-1,$1,'test','test',now())`, [episode, room.seriesId]);
  await rejectDuplicate(`INSERT INTO "GenerationJob"
    (id,"seriesId","episodeId","jobType",provider,status,"errorCode",input,"updatedAt")
    VALUES ($1,$2,$3,'RENDER','fixture','SUBMITTING','SUBMISSION_UNCERTAIN','{}',now())`,
    [room.seriesId, episode], "GenerationJob_active_episode_job_key");
} finally {
  await db.query("ROLLBACK");
  await db.end();
}
