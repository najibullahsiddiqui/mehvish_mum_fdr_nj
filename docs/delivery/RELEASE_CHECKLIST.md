# Release checklist
- [ ] Scope and requirements traced to implementation/test evidence; outstanding risks reviewed.
- [ ] Exact commit and full green CI; fresh migration and backed-up upgrade validation.
- [ ] Existing workflows regressions pass; vertical and landscape media tested.
- [ ] Auth, channel isolation, safe media, dependency and secret review; no critical/high open gates.
- [ ] Worker restart/lease/pause, budget concurrency, ambiguous external publication recovery.
- [ ] Staging isolated, provider scopes and formats checked against official requirements; actual provider tests separately authorized.
- [ ] QA, rights and exact revision approval enforced; no accidental publish/paid calls.
- [ ] Backup and restore tested for database and assets; deployment/rollback instructions verified.
- [ ] Monitoring, worker heartbeat, structured redacted logs and operational runbook.
- [ ] Owner accepts pilot metrics and long-form track; release tag and evidence recorded.
Never mark a skipped check pass. Production release requires explicit acceptance.

## CP2-D11 phase acceptance and recovery

- [ ] Checkpoint and recovery procedure recorded. Every scoped main commit maps to requirements, tests and a verified push run.
- [ ] Independent reviewer identifies exact integrated SHA and reviews any later delta. Failed or skipped gates stay open. Remediation and regression evidence attached.
- [ ] Tracker, verification register, findings and formal owner phase verdict agree. No unresolved critical/high phase blockers.
- [ ] Explicit separate authorization exists for each intended deployment, paid service, GPU run or public action. No automatic release from main.

## CP2-D12 foundation and production recovery

CP2-00 engineering validation may use the synthetic representative database path. That path does not tick the backup and restore item above. Production release still needs an authorized restore rehearsal under CP2-09 / CP2-R18. Conditional phase acceptance must name the SHA and the deferred checks.
