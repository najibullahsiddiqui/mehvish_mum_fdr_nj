# CP2-09 local backup and restore rehearsal

Date: 2026-12-18. Requirement: CP2-R18 / T18. This records a local disposable rehearsal only.

## What ran

`npx tsx scripts/local-backup-restore-rehearsal.ts` on loopback PostgreSQL 18.

- Source dump: `cp2_f05_representative`
- Restore target: disposable `cp2_local_restore`
- Dump: 80756 bytes, SHA-256 `2b9c9f8bd2c90ef8f133dfdd17caeaf1f7412796379878a7baa87529e795b2b0`
- Counts matched: `assets=0,characters=2,episodes=0,migrations=14,publications=0,series=1`
- Public tables and unique/primary constraints matched
- `outputs` media folder is absent, so no media copy was included
- Only `cp2_local_restore` was dropped after the compare
- `creatorpilot` remained present and was not the restore target
- Unrelated databases were not migrated or dropped

## What stayed unauthorized

Production deploy, a real production backup, production restore, monitoring/load/security work, the kill switch, the two-platform pilot, the long-form track, and owner acceptance were not authorized and were not run. This local rehearsal does not satisfy the CP2-09 exit gate and does not mark CP2-R18 verified.
