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
