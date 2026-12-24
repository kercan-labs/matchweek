# Security

Living document. A security flaw is a release blocker. Every control below is checked off only when implemented **and** verified; verification evidence goes in the "Verification log" at the bottom.

## 1. Threat model

### Assets
| # | Asset | Why it matters |
|---|---|---|
| A1 | Users' Hevy OAuth access/refresh tokens | Grant read (and possibly write) access to a user's training account |
| A2 | Users' workout data (workouts, routines, measurements, notes) | Personal, partly health-related data |
| A3 | App secrets: OAuth client secret, token-encryption key, session-signing key, any LLM API key | Compromise = impersonation of the app or decryption of A1 |
| A4 | The host (shared VPS) and the unrelated service already running on it | Must not be degraded or exposed by this project |
| A5 | The GitHub account/repo and CI | Supply-chain path into production |
| A6 | Share links / share images | Must expose only what the user chose |

### Attackers and entry points
| Attacker | Entry points | Main risks |
|---|---|---|
| Anonymous internet user | Public HTTP endpoints, OAuth callback, share links | Auth bypass, CSRF on callback (`state`), open redirect, enumeration of share IDs, DoS |
| Malicious authenticated user | Every authenticated route | IDOR / tenant-isolation break, abusing write-to-Hevy features, quota exhaustion |
| Malicious input via Hevy data | Workout titles, notes, custom exercise names, usernames | Stored XSS in UI and share cards, SVG/image injection, prompt injection (if an LLM is used) |
| Compromised dependency / build | npm packages, GitHub Actions, base images | Secret exfiltration, backdoor |
| Network attacker | Transport | Token interception → TLS only, HSTS |
| Host-level neighbour | Shared VPS | Lateral movement between this app and the other service |
| Operator error | Logs, screenshots, commits, promo material | Secret or private-data leak |

### Trust boundaries
Browser ⇄ app server ⇄ Hevy API; app server ⇄ database; app server ⇄ LLM provider (only if used); CI ⇄ production host. Everything arriving across any boundary — including Hevy API responses — is untrusted and schema-validated.

## 2. Controls checklist

### Secrets
- [x] `.env*` git-ignored before first commit (only `.env.example` tracked)
- [ ] `.env` is `chmod 600`; production secrets only in the server's env file (root/600) — never in the image or repo
- [x] gitleaks pre-commit hook
- [ ] gitleaks in CI
- [ ] Full-history secret scan before the repo is made public
- [ ] Logger redacts tokens, cookies, `Authorization` headers, query strings on the callback route

### OAuth & tokens
- [x] Authorization-code flow, PKCE (S256) if the provider supports it, single-use `state` bound to the browser session
- [x] Exact-match redirect URI; no open redirects (post-login destination is an allow-list)
- [ ] Least scopes requested; write scope requested only if a write feature ships
- [x] Tokens encrypted at rest with AES-256-GCM (random 96-bit nonce per record, key from env, key never in DB)
- [x] Refresh is serialized per user (no double-refresh race), failures → user asked to reconnect
- [ ] Disconnect = revoke at Hevy (if a revoke endpoint exists) + delete tokens and all cached data
- [ ] Inactive users' tokens/data purged after a documented period

### Sessions & request integrity
- [x] Opaque random session IDs, stored hashed server-side; rotated at login; server-side invalidation at logout
- [x] Cookies: `HttpOnly; Secure; SameSite=Lax; Path=/`, `__Host-` prefix
- [x] CSRF protection on every state-changing request (Origin check on every non-GET request; SameSite=Lax cookies)

### Web hardening
- [x] HTTPS only, HSTS
- [x] Strict CSP (nonce-based scripts, no `unsafe-inline`), `frame-ancestors 'none'`
- [x] `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`
- [ ] Output encoding everywhere; user-controlled strings never reach HTML/SVG unescaped (incl. generated share images)
- [ ] Schema validation of all inbound requests and all Hevy API responses
- [x] Parameterized DB queries only
- [ ] No server-side fetch of user-supplied URLs (SSRF); no user-controlled file paths
- [ ] Rate limits: auth routes, API routes, share routes, LLM routes (if any)
- [ ] Generic error pages; detailed logs are PII-free

### Multi-tenant isolation & sharing
- [x] Every data access is scoped by the session's user id at the data layer (not only in route handlers)
- [ ] Automated tests: user A cannot read/modify/delete user B's data or shares
- [ ] Share IDs ≥ 128 bits of randomness, revocable, expose only explicitly chosen fields
- [ ] Share pages are `noindex` unless the user opts in

### Writing to Hevy (only if shipped)
- [ ] Preview/diff + explicit confirmation before any write
- [ ] No delete operations against a user's Hevy account, ever

### LLM (only if shipped)
- [ ] Provider disclosed in privacy page; minimum data sent; no training use; no retention beyond need
- [ ] Workout text treated as untrusted; model has no tool that mutates anything without user confirmation
- [ ] Hard monthly spend cap, per-user rate limit, caching, graceful degradation

### Infrastructure
- [ ] Container runs as non-root, read-only root filesystem, dropped capabilities, `no-new-privileges`
- [ ] Own Docker network and own system user; no shared volumes/ports with the other service on the host
- [ ] Container ports published on `127.0.0.1` only — never `0.0.0.0` (Docker bypasses ufw for published ports)
- [x] Only ingress is Tailscale Funnel on port 8443 and, since 24 December, an outbound Cloudflare Tunnel; no firewall rule added, public SSH stays closed
- [ ] External port scan after every deploy shows no newly open port (result recorded in the verification log and reported to the owner)
- [ ] Existing Tailscale Serve entry on :443 (other service) unchanged before/after deploy
- [ ] Automatic TLS; database not reachable from the network
- [ ] Encrypted backups (if a DB exists); no debug mode in production
- [ ] Health check + external uptime monitor + error alerts

### GitHub / supply chain
- [x] Lockfile committed, versions pinned, each dependency vetted (name, maintainer, downloads, activity)
- [ ] Workflow permissions read-only by default; actions pinned to commit SHAs; no secrets echoed
- [ ] Dependabot + `npm audit` in CI
- [ ] Branch protection on `main`
- [ ] Account 2FA (owner action)

## 3. Host audit (2026-12-19)

Read-only checks by the project; privileged readings (`ufw status verbose`, `sshd -T`) supplied by the host owner.

| Item | Finding | Status |
|---|---|---|
| OS | Ubuntu 24.04 LTS, 4 vCPU, 8 GB RAM; system updates applied by the owner | OK |
| SSH auth | Effective config: `permitrootlogin no`, `passwordauthentication no`; key-only | OK |
| Firewall | ufw active: default deny incoming, allow outgoing, deny routed; inbound allowed only on the `tailscale0` interface (v4 + v6) | OK |
| SSH exposure | sshd binds all interfaces, but the firewall admits it only over the tailnet | OK |
| Automatic security updates | unattended-upgrades active | OK |
| fail2ban | Not running; SSH is not reachable from the internet, so not required | Accepted |
| Docker | 29.10.2 with Compose plugin; deploy user is in the `docker` group (root-equivalent, accepted by the owner because SSH is tailnet-only) | OK |
| Existing service | One service on `127.0.0.1:8501`, tailnet-only via Tailscale Serve on :443 | Must stay untouched |
| Public web ports | None open | OK |

Baseline of listening sockets before any deploy: `:22` (firewalled to tailnet), tailnet `:443` (existing service), `127.0.0.1:8501` (existing service), local DNS stub. Post-deploy scans are compared against this.

## 4. Verification log

| Date | Gate | Check | Result |
|---|---|---|---|
| 2026-12-19 | Phase 0 | Host audit | Passed; privileged readings supplied by the owner (section 3) |

## Independent review, 19 December 2026 (before first deploy)

An independent reviewer read the code and tested a production build as two users against a local stand-in for Hevy. Findings and what was done:

| # | Severity | Finding | Status |
| --- | --- | --- | --- |
| 1 | High | User row ids were reused after deletion, so a request still running for a deleted account could read or write as the next account to sign up | Fixed: ids are random and never reused; a late request finds no row and cannot write cache. Regression test added |
| 2 | Medium | One account could spend the Hevy request allowance all users share | Fixed: per-account allowance (150 per 5 min) inside the shared one; folder list cached |
| 3 | Medium | Any 4xx from the token endpoint during refresh deleted the user's data | Fixed: only an explicit `invalid_grant` ends a connection; a late refresh cannot delete or overwrite a newer connection |
| 4 | Low | A concurrent double submit created duplicate routines | Fixed: one send at a time per account |
| 5 | Low | What was created was recomputed at submit, not bound to the preview | Fixed: the confirmation carries a fingerprint of the previewed content; a mismatch creates nothing |
| 6 | Low | Rate limiter: per-address only, costly sweep | Fixed: IPv6 limited per /64, sweep throttled, map capped. Still per address; no alert if the proxy stops sending the client address |
| 7 | Low | Deleted rows lingered in the write-ahead log; a custom exercise without its flag could reach the shared cache | Fixed: `secure_delete`, checkpoint after delete, unknown counts as custom, files created owner-only |
| 8 | Info | Stale wording in this file, lazy config validation, base image pinned by tag | Fixed: wording, validation at start-up, image pinned by digest |

Known and accepted: Hevy documents no token revocation endpoint, so disconnecting here cannot revoke at Hevy (the app tells the user where to do that). A crash between Hevy consuming a refresh token and the new one being stored forces that user to reconnect.

Not yet verified (needs the live deployment): how the reverse proxy sets `X-Forwarded-For`, real Hevy OAuth behaviour, external port scan.

## First deploy, 19 December 2026

- Container started with `deploy/compose.yml`: unprivileged user, read-only filesystem, port bound to `127.0.0.1:3000`.
- Only public ingress is the reverse proxy on port 8443. Through it: `/healthz` 200, HSTS, CSP and frame headers present, `/auth/login` redirects to Hevy with `state` and an S256 challenge.
- External scan of the host's public address, all 65,535 TCP ports, two passes, scanner verified against a known-open port: no open ports.
- The other service on the host is still reachable only inside the private network.
- Nightly encrypted backup scheduled; one backup taken and a test decrypt read back a valid SQLite header.
- Still to verify: real Hevy OAuth round trip, and that rate limits key on the visitor's address behind the proxy.

## Changes after the first deploy (19 December 2026)

Product rewrite: the plan is made automatically from routine content; the separate "Review and send" page is gone.

- **Confirmation before writing** is now one button on the plan screen. The plan lists every change with its reason; the form carries a fingerprint of each routine body, the server recomputes the plan and refuses to create anything whose fingerprint differs (unchanged mechanism, `PreviewStale`). Covered by the end-to-end test.
- **New stored field:** `lightUntil` (a timestamp) in the saved week. **New input fields:** per-event length and, for "Other sport", four levels 0–3. All validated by the same schema (integers, bounded).
- **Data sent to the browser:** past workouts are still reduced to times and set counts. Weights and reps are now read on the server to notice lifts that keep dropping; the per-exercise values and the routine a workout came from are removed before the page data is built.
- **No risk scores:** a unit test fails if any plan text contains an injury-risk statement, a percentage chance or a load ratio.
- **Second rewrite (same day):** setup in three steps, saved in one request when the user asks for the plan. New stored fields, all validated: a place per lifting day (`gym`/`home`/`outdoor`), per-routine equipment corrections, a `ready` flag. Send failures are now logged on the server as one line with the failure kind and Hevy's status and error code; tokens, user ids and routine content are never logged. A plan that fails its own consistency check cannot be sent.
- **Whole-week send with in-place updates (20 Dec):** the app now also issues `PUT /v1/routines/{id}`, the first call that changes an existing routine. Ownership is never inferred from names. The server keeps a ledger (tables `outputs`, `copies`) of the folder and the routine ids Hevy returned when this app created them. A routine may be updated only if its id is in that ledger AND it is still in that folder (`mayOverwrite`); `Hevy.updateRoutine` reads the routine from Hevy again immediately before writing and refuses (`WriteOutsideFolder`) unless that still holds; the update body never carries a folder id. Before a send the folder list is read live: the folder must be the recorded one and still titled "Matchweek", otherwise a new folder is started and nothing existing is written to. A folder the user made with the same title is never adopted. `createRoutine` takes the folder id as a required argument and the result is checked. Independent review of this path (20 Dec): one High (name-based ownership) and three Medium findings, all fixed by the ledger and the live folder check; Low: the send lock is per process (single-process deployment). Residual: a copy the user edits by hand in the Matchweek folder is overwritten on the next send (said in the UI). Tests: `send.test.ts` (originals unchanged across weeks and resends; user routines named exactly like copies inside the folder are untouched; a user's own "Matchweek" folder is not adopted; renamed folder), `copies.test.ts`, `client.test.ts` (no PUT is issued for a routine outside the folder), end-to-end (resend issues only PUTs to the copies). Verified on the owner's account read-only after the first live send: no original routine had been modified.
- **Free-plan fallback and one-off events (20 Dec, evening):** Hevy's refusal `routine-limit-exceeded` is treated as a normal outcome: the account is remembered as limited (one boolean per user), and from then on only what fits is written, changed sessions first. New stored fields, validated: an event's `date` (YYYY-MM-DD) and `key`. A health check runs from the host's cron every five minutes and writes failures to a local log; it sends nothing anywhere.
- Checks rerun: unit tests, type check, end-to-end tests, `npm audit --omit=dev`, gitleaks. The independent security review is to be repeated before launch because the send flow changed.

## Second public address, 24 December 2026

https://mymatchweek.com leads to the same app through a Cloudflare Tunnel. The first address stays as it was.

- **No port is opened.** The connector (`cloudflared`, pinned by digest) dials out from its own container: unprivileged, read-only, no capabilities. It shares one internal network with the app and has a separate one for the internet. Where it leads is a read-only file on the host; the certificate that can change DNS is not on the host.
- **Public pages only.** Requests from the connector's fixed address belong to the second address: nobody is signed in there, only reads are answered, and sign-in, plan, account and team pages lead to the address registered with Hevy.
- **Cloudflare sees what passes through it**, including the address of a team link before it leads on. Nothing rendered may be kept by a shared cache. Named in the privacy page.
- **Independent review before opening:** no Critical or High. Two Medium, fixed: path checks read the address as typed, so an encoded spelling (`/%61uth/login`) skipped the redirect, the sign-in rate limit and the no-store headers (now decided by the route, with tests); and closing the tunnel in the wrong order would have served the whole app there (order written in `deploy/README.md`).
- **Found after opening, fixed the same evening:** Cloudflare added its own visitor-measuring script to the pages, with the page's nonce, so the content policy let it load. Pages on the second address now say `no-transform`, which forbids changing them. Plain http there now leads to https.
- **Independent check after opening (live, 45 ordinary requests):** one Medium, there since the language link was added and on both addresses: `//other.example?lang=es` answered with a redirect to that other site. Fixed, with tests. Cloudflare asks browsers to report failed loads to it (`NEL`); said in the privacy page.
