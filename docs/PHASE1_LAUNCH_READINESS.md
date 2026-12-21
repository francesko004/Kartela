# Kartela.al — Phase 1 Launch Readiness Assessment

**Date:** 2026-12-21 · **Scope:** transition from Phase 0 (audit + remediation) to Phase 1 (production launch) · **Status:** **CODE-READY.** The launch critical path is gated on production access (yours) + two human reviews — not on further code.

> **⚠️ CRITICAL UPDATE (cycle 18, after this assessment was written):** the **entire CI pipeline is currently DOWN** — every GitHub Actions job fails at job-init (repo/environment-level, not workflow content; proven with a minimal `echo` job that also failed at 0 steps). The "CI job" evidence below for the cross-tenant, immutability, perf, and E2E gates is therefore **not currently executing in CI** — those suites pass **locally**, but CI enforcement is suspended. **Fixing the CI is now a launch prerequisite** (checklist item 0). Local verification results are unaffected; what is lost is the automated safety net a production deploy should have.

This assessment maps each release criterion to its current state, summarises what is verified-ready, and gives an ordered launch checklist. It is the companion to `audit-reports/phase0-2026-12/00-CONSOLIDATED-PLAN.md` (the full Phase 0 history, cycles 1–14).

---

## 1. Release-criteria status

The plan's release criteria: *no open critical/high; cross-tenant tests pass; signed-record lifecycle tests pass; audit operational; backup restore tested; both languages complete for released scope; monitoring live; rollback documented.*

| # | Criterion | Status | Evidence / remaining gap |
|---|-----------|--------|--------------------------|
| 1 | No open critical/high findings | ✅ code-complete | All critical/high Phase 0 findings remediated across cycles 1–14 (RLS, guard-chain lockout, booking tenant validation, cron secrets, CSP nonce, refund caps, lab delete lock, SOAP audit dedup, etc.). **Caveat:** credential rotation in *production* is still pending (§3.2) — do not launch on compromised creds. |
| 2 | Cross-tenant tests pass | ✅ | RLS isolation suite **12/12** + a CI job; RLS ENABLE+FORCE on every tenant table; composite-FK/trigger coverage. |
| 3 | Signed-record lifecycle tests pass | ✅ | Immutability trigger suite **7/7** (SOAP DRAFT→SIGNED + FINALIZED prescription freeze); amendment sub-resource audited. |
| 4 | Audit operational | ✅ | AuditService (fail-visible in services, swallow-safe in interceptors), audit-retention job, per-write actions across clinical/billing/FHIR. |
| 5 | Backup restore **tested** | ⚠️ tooling ready, **run gated** | `scripts/backup.sh` (pg_dump + uploads, retention) + `verify-backup.sh` + `restore-drill.sh` (safety-guarded throwaway-DB drill) are in place and sound. The drill must be **run against a production backup** to satisfy "tested" — needs production access. |
| 6 | Both languages complete (released scope) | ⚠️ parity ✅, **review gated** | i18n **--strict** parity clean (sq/en, ~1,809 keys, zero fallback-masked). **Gap:** ~12 Albanian medical-terminology terms + 2 dynamic `t()` fallbacks need a native-speaker/clinical review (human). |
| 7 | Monitoring **live** | 🔒 **gated (production)** | `scripts/monitor.sh` + `healthcheck.sh` exist; they must be deployed and wired to a real alerting channel (PagerDuty/Slack/email) in production. |
| 8 | Rollback documented | ✅ | `deploy.sh` + git-SHA image versioning (cycle 4) + `docs/vps_deployment.md`; pre-deploy backup + `migrate deploy` in the deploy job. |

**Score: 5 ready, 2 tooling-ready-but-run-gated, 1 gated.** Nothing here blocks on *code*; the two ⚠️ and the 🔒 all need production access or a human.

---

## 2. Verified current state (as of cycle 14)

- **Tests:** backend **833/833** unit (64 suites); frontend build clean; **i18n --strict** parity clean; E2E journeys pass live (and are gated in CI).
- **Schema:** fresh-DB **22-migration chain, zero drift**; Prisma is the single source of truth (legacy `database/` tree retired).
- **Security:** RLS isolation **12/12** + immutability **7/7**; RLS enabled+forced on all tenant tables; guard-chain, CSP nonce, cron/secret hardening, tenant-scoping refactor done.
- **Interoperability:** FHIR R4 — 12 read resources + Observation write (Condition/AllergyIntolerance writes are the next incremental item, not launch-blocking).
- **Clinical workflows:** duplicate→merge (API + UI), medication catalog + dispensing + history, dentistry odontogram (chart + append-only history + UI), SOAP sign + amendment, lab validation, booking + telemedicine.
- **Performance:** measured baseline + k6 release gate (local **and** CI).

---

## 3. What's gated on you — the launch critical path

These are the only things standing between the current code and a defensible production launch. **Order matters** (the dependency map forbids activating RLS on compromised credentials).

1. **Make the repo private.** It is currently **public** and its git history contains a Redis password. One-click: GitHub → Settings → Danger Zone → Change visibility. (If history must stay clean, a history rewrite is optional but breaks clones — coordinate.)
2. **Rotate production credentials** — `docs/CREDENTIAL_ROTATION.md`. Rotate Redis / JWT / cron / SMTP secrets; remove or rotate seeded demo accounts in prod; stop echoing credentials in deploy output.
3. **Staged RLS rollout** — `docs/RLS_ROLLOUT.md` + `scripts/rls-rollout.sh`. Wrap background jobs (billing offline invoices, recall sweep, monitoring), create the `kartela_app` role, apply RLS in stages, verify with `scripts/test-rls.sh`. **Do not activate RLS before step 2.**
4. **Run the backup restore drill** — `scripts/restore-drill.sh` against a real production backup. This is what turns criterion #5 from "tooling ready" into "tested." Schedule it monthly.
5. **Stand up offsite encrypted backups** — run `scripts/backup.sh` on a schedule + `verify-backup.sh`; ship to offsite storage; define RTO/RPO.
6. **Deploy monitoring** — `scripts/monitor.sh` + `healthcheck.sh` wired to a real alerting channel (criterion #7).
7. **Human review — Albanian medical terminology** — ~12 flagged clinical terms + 2 dynamic i18n fallbacks (see `audit-reports/phase0-2026-12/i18n-fallback-inventory.md`). A native-speaker/clinical sign-off completes criterion #6.

---

## 4. Launch checklist (ordered)

- [ ] 0. **Fix the CI pipeline — PREREQUISITE (cycle 18 finding).** Every Actions job fails at job-init (environment-level, not workflow content). Diagnose via the GitHub Actions UI (the job-init error message) + repo/org **Settings → Actions → General** + **billing/quota**; get a green run before deploying. Until CI is back, run the test / build / RLS / dependency+secret-scan gates **manually**.
- [ ] 1. Repo set to **private**.
- [ ] 2. **Credential rotation** complete (CREDENTIAL_ROTATION.md); demo accounts removed/rotated in prod.
- [ ] 3. Background jobs wrapped; **staged RLS rollout** applied + verified (RLS_ROLLOUT.md, test-rls.sh).
- [ ] 4. **Restore drill** run against a prod backup (restore-drill.sh) — DR proven.
- [ ] 5. **Offsite encrypted backups** scheduled + verified (backup.sh / verify-backup.sh); RTO/RPO defined.
- [ ] 6. **Monitoring live** + alerting wired (monitor.sh / healthcheck.sh).
- [ ] 7. **Albanian medical-terminology review** signed off.
- [ ] 8. Final cross-tenant pen-test checklist pass + dependency/secret scanning (npm audit, gitleaks) in CI.
- [ ] 9. **Go-live**, then watch monitoring + the CI perf/E2E gates.

---

## 5. Non-gated code items (incremental, NOT launch-blocking)

Tracked in the consolidated plan §20 for whenever you want them: broader FHIR write support (Condition/AllergyIntolerance, then PUT/DELETE/versioning + OperationOutcome), CSP `localhost:4000` flexibility, and confirming the e2e-gate's first CI run via `workflow_dispatch`.

---

## 6. References

- `docs/RLS_ROLLOUT.md`, `docs/CREDENTIAL_ROTATION.md`, `docs/OPERATIONS.md`, `docs/vps_deployment.md`, `docs/deployment_and_scaling.md`
- `audit-reports/phase0-2026-12/00-CONSOLIDATED-PLAN.md` (full Phase 0 history + cycle statuses)
- `audit-reports/phase0-2026-12/IMPROVEMENT_ROADMAP.md` (original June 2026 roadmap)
