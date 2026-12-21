# Albanian Medical-Terminology Review Sheet (Phase 1 launch — item 7)

**Status:** awaiting a qualified Albanian translator / medical-terminology reviewer sign-off.
**Why:** Kartela.al is Albanian-first (sq-AL is the primary launch language). These strings were flagged during the Phase 0 i18n completion as needing native-speaker / clinical confirmation before production. **None block the build** — this is a linguistic + clinical-accuracy sign-off, not a bug list.

**How to review:** for each row confirm the Albanian is (a) correct, (b) natural, (c) appropriate for the context (clinical where marked). Mark ✅ confirmed / ✏️ correction / ❌ wrong. Cross-check the live string in `frontend/public/locales/sq/common.json` for each key before signing.

---

## A. Clinical / medical-adjacent — review FIRST (patient- and clinician-facing)

| # | i18n key | Albanian (sq) | Context | Review focus |
|---|----------|---------------|---------|--------------|
| A1 | `soap.remove_medication` | Hiq medikamentin | SOAP note / prescription editor — remove a medication | Is "Hiq medikamentin" the right clinical phrasing, or e.g. "Ndalo medikamentin" / "Juaj medikamentin"? |
| A2 | `prescriptions.new_value` | E re | Prescription amendment — the new value | Reads correctly as an amendment "new" value? |
| A3 | `prescriptions.old_value` | Vjetër | Prescription amendment — the previous value | Reads correctly as an amendment "old" value? |
| A4 | `billing_desk.discount_percent` | (sq bundle) | Cash-desk / billing — discount % | Correct financial term for "discount %" |
| A5 | labs / prescriptions / patient_file **PDF-download-failure messages** | (sq bundle — genitive forms) | Error shown when a PDF fails to download | Confirm the genitive case is grammatically correct |

## B. General UI terms flagged for confirmation

| # | i18n key | Albanian (sq) | Context |
|---|----------|---------------|---------|
| B1 | `admin.help.order` / `order_index` | Rradha / Indeksi i Rradhjes | Admin help article ordering |
| B2 | `admin.blog.excerpt` / `admin.help.excerpt` | Përmbledhja | Blog / help excerpt (summary) |
| B3 | `admin.blog.featured` | I theksuar | Blog "featured" flag |
| B4 | `settings.branding` | kurtat (receipts) / vula (stamp) / Ngjyra Parësore / Dytësore (primary / secondary color) | Branding settings |
| B5 | `users.editing` | Duke ndryshuar | User-management "editing" state |
| B6 | `dashboard.no_trend_data` | (sq bundle) | Dashboard "no trend data" |
| B7 | `landing.no_credit_card` | (sq bundle) | Landing "no credit card required" |
| B8 | `common.saved` / `day` / `type` / `prev` | (sq bundle) | Common labels |

## C. Dynamic i18n fallbacks (2 — a code fix, listed for completeness)

From `audit-reports/phase0-2026-12/i18n-fallback-inventory.md`: two `t()` calls carry an inline fallback that **differs** from the bundle value (latent drift — UI could show one string while translators edit another). The keys exist in **both** bundles, so the fallback is dead code. **I can remove it (clean code fix) on your go-ahead** — no reviewer needed for these two:

| Site | Key | Inline fallback | Bundle (en / sq) |
|---|-----|-----------------|------------------|
| `patients-page.tsx:233` | `patients.add_new_for` | `Add patient "` | Add patient "{{query}}" / Shto pacientin "{{query}}" |
| `patients-page.tsx:221` | `patients.no_results_for` | `No patients found for "` | No patients found for "{{query}}" / Nuk u gjet asnjë pacient për "{{query}}" |

---

## Sign-off

- Reviewer: ______________________   Date: ________
- Scope reviewed: A1–A5 (clinical), B1–B8 (UI), C (fallbacks — lead handles)
- Corrections / notes: ______________________
- Returns to: Phase 1 launch checklist item 7 (`docs/PHASE1_LAUNCH_READINESS.md`)

---
*Source of flagged terms: Phase 0 i18n completion (cycles 3/6), recorded in `audit-reports/phase0-2026-12/00-CONSOLIDATED-PLAN.md`. "(sq bundle)" = confirm the current string in `frontend/public/locales/sq/common.json`.*
