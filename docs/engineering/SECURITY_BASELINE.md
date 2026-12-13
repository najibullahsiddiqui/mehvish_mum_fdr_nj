# Security baseline
Audit R02/R04/R05/R06 are gating. Current private app is not assumed safe for public exposure. 
Owner authentication (secure sessions), deny-by-default API authorization and explicit channel scope; test direct ID guessing and cross-channel access. Cookie mutations require CSRF/origin protections. Separate secrets from normal DB/API payloads; use encrypted credential store, least scopes, rotation/revocation and redaction. TLS, private network initially, restricted provider egress. Validate remote URLs, redirects/IPs and content types; streaming byte/time limits and atomic files; prevent path traversal and restrict media access. Untrusted source content cannot execute instructions. Audit log for mutations, costs, approvals and publications; sanitize errors; dependency scans and patch review. Rate limits, resource bounds, encrypted backups and restore test. Paid/publication default OFF, owner authorization, exact revision approval, budget hard caps and pause. Threat-model each phase; no deployment until auth, secrets, egress, publication, budget and recovery gates pass. No production credentials or live operation in CP2-00. CP2-D12 synthetic database validation does not satisfy the encrypted backup and restore test.


## CP2-00 response-header baseline · 13 December 2026

Implemented in `next.config.ts`: Content-Security-Policy with self-origin defaults, no objects or framing, same-origin form/connect, local/data/blob media support; X-Frame-Options DENY; X-Content-Type-Options nosniff; strict-origin referrer policy; DNS prefetch off; and Permissions-Policy disabling camera/microphone/geolocation. Chromium smoke asserts the actual response headers and full CI passes with CSP enforced (exact main SHA 57a1e3072e817f763a3344692d44b5e254f23ffc, CI 49081094608). HSTS is intentionally absent from the local HTTP test server.

These headers do not close the security gate. App remains private/local-only until owner auth, deny-by-default scoped API authorization, CSRF/origin protections, secret storage/rotation/redaction, provider egress/IP validation, rate/resource controls, audit and restore requirements are implemented and independently reviewed.


## CP2-00 mutation origin boundary · 13 December 2026

`src/proxy.ts` rejects mutating `/api` requests whose `Origin` does not match the request `Host` and `http`/`https` protocol, and whose `Sec-Fetch-Site` is `cross-site` or `same-site`. Chromium smoke on [9c68fc2412e3440bb3da33c2990cfbd46aa2e9de](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/commit/9c68fc2412e3440bb3da33c2990cfbd46aa2e9de) ([CI 49091492887](https://github.com/najibullahsiddiqui/mehvish_mum_fdr_nj/actions/runs/49091492887)) checks both rejections and a same-origin request that still reaches validation. Clients that omit `Origin`, including local CI scripts, are not blocked. This does not authenticate the owner, authorize a record, encrypt secrets, or restrict provider egress.
