# Kartela.al Albanian Localization Audit

Date: 2026-06-21
Scope: frontend `src`, frontend locale bundles, backend `src` user-facing messages.

## Executive Summary

- Current i18n foundation exists via `react-i18next` and two complete locale JSON files (`en` and `sq`) with 905 matching keys each.
- Albanian coverage is not production-complete because many UI calls reference missing keys and silently fall back to English literals.
- Backend/API validation and exception messages are almost entirely English, so toasts and form errors can surface English to Albanian users.
- Static marketing/legal pages and newer clinical modules contain hardcoded English/Albanian JSX instead of translation keys, making language switching inconsistent.

## Metrics

| Area | Count | Impact |
| --- | ---: | --- |
| `sq` locale keys | 1284 | Locale bundle exists |
| `en` locale keys | 1284 | Key parity with Albanian bundle |
| Missing keys between locale files | 0 | Good: no structural JSON drift |
| Frontend `t()` calls scanned | 1233 | Broad i18n usage exists |
| Used `t()` keys missing from locale JSON | 0 | High: runtime fallback English appears |
| `t(key, 'English fallback')` calls | 400 | High: English fallback masks missing Albanian |
| Unused locale keys | 199 | Medium: stale translation debt |
| Hardcoded visible JSX strings | 132 | High: bypasses language switch |
| Hardcoded visible attributes | 33 | Medium: placeholders/ARIA/alt bypass i18n |
| Backend user-facing messages | 277 | High: API errors remain English |

## Highest Priority Findings

- **P0 - Missing translation keys in active modules:** 251 referenced keys are absent from both locale bundles; because many calls include English fallback text, users see English while no build/test fails.
- **P0 - Backend errors are not localized:** 277 backend validation/exception/email-like messages are English and can be displayed directly by frontend error handlers.
- **P1 - Static pages bypass i18n:** Privacy, GDPR, contact, about, help, blog, and landing content are largely hardcoded; they cannot reliably switch between Albanian and English.
- **P1 - Newer dashboard modules are partially translated only:** Imaging/PACS, audit trail, labs detail, reports, users, and patient detail pages contain missing keys and hardcoded strings.
- **P2 - Locale quality issues remain:** 32 Albanian values are identical to English and 10 values look English-like; some are product/technical terms, but several should be reviewed.

## Top Files To Fix

### Hardcoded frontend text

| File | Hits |
| --- | ---: |
| `frontend/src/app/privacy/page.tsx` | 38 |
| `frontend/src/app/page.tsx` | 16 |
| `frontend/src/app/gdpr/page.tsx` | 16 |
| `frontend/src/components/dashboard/audit-page.tsx` | 15 |
| `frontend/src/components/dashboard/imaging-page.tsx` | 13 |
| `frontend/src/components/dashboard/patient-detail-page.tsx` | 13 |
| `frontend/src/app/dashboard/labs/[id]/page.tsx` | 13 |
| `frontend/src/app/contact/page.tsx` | 12 |
| `frontend/src/app/dashboard/reports/page.tsx` | 9 |
| `frontend/src/app/dashboard/users/new/page.tsx` | 8 |
| `frontend/src/app/(auth)/register/page.tsx` | 7 |
| `frontend/src/app/about/page.tsx` | 7 |

### Hardcoded placeholders / labels / ARIA

| File | Hits |
| --- | ---: |
| `frontend/src/components/dashboard/patients-page.tsx` | 5 |
| `frontend/src/app/contact/page.tsx` | 5 |
| `frontend/src/app/dashboard/labs/[id]/page.tsx` | 5 |
| `frontend/src/components/dashboard/layout.tsx` | 4 |
| `frontend/src/components/dashboard/patient-context-header.tsx` | 3 |
| `frontend/src/app/(auth)/register/page.tsx` | 3 |
| `frontend/src/app/dashboard/patients/new/page.tsx` | 3 |
| `frontend/src/components/dashboard/patient-detail-page.tsx` | 2 |
| `frontend/src/app/blog/page.tsx` | 2 |
| `frontend/src/components/ui/breadcrumbs.tsx` | 1 |

### Backend English messages

| File | Hits |
| --- | ---: |
| `backend/src/modules/auth/auth.service.ts` | 38 |
| `backend/src/modules/admin/admin.service.ts` | 12 |
| `backend/src/modules/telemedicine/telemedicine.service.ts` | 11 |
| `backend/src/modules/admin/dto/create-user-admin.dto.ts` | 11 |
| `backend/src/modules/appointment/dto/create-appointment.dto.ts` | 10 |
| `backend/src/modules/subscription/subscription.service.ts` | 10 |
| `backend/src/main.ts` | 9 |
| `backend/src/modules/auth/dto/register.dto.ts` | 9 |
| `backend/src/modules/user/dto/create-user.dto.ts` | 9 |
| `backend/src/modules/document/document.service.ts` | 9 |
| `backend/src/modules/appointment/dto/update-appointment.dto.ts` | 8 |
| `backend/src/modules/auth/google-auth.service.ts` | 7 |

## Representative Evidence

### Missing keys currently used by UI

- `common.confirm` at `frontend/src/app/admin/subscriptions/page.tsx:70`
- `patients.register_subtitle` at `frontend/src/app/dashboard/patients/new/page.tsx:83`
- `prescriptions.duration_required_error` at `frontend/src/app/dashboard/prescriptions/new/page.tsx:64`
- `prescriptions.duration_required_error` at `frontend/src/app/dashboard/prescriptions/page.tsx:113`
- `settings.workspace_controls` at `frontend/src/app/dashboard/settings/page.tsx:105`
- `users.add_user` at `frontend/src/app/dashboard/users/new/page.tsx:55`
- `users.add_user_subtitle` at `frontend/src/app/dashboard/users/new/page.tsx:58`
- `common.export` at `frontend/src/components/dashboard/audit-page.tsx:163`
- `audit.filter_action` at `frontend/src/components/dashboard/audit-page.tsx:179`
- `audit.filter_table` at `frontend/src/components/dashboard/audit-page.tsx:190`
- `audit.filter_from` at `frontend/src/components/dashboard/audit-page.tsx:201`
- `audit.filter_to` at `frontend/src/components/dashboard/audit-page.tsx:210`
- `common.filter` at `frontend/src/components/dashboard/audit-page.tsx:223`
- `common.reset` at `frontend/src/components/dashboard/audit-page.tsx:229`
- `common.previous` at `frontend/src/components/dashboard/audit-page.tsx:386`
- `common.next` at `frontend/src/components/dashboard/audit-page.tsx:393`
- `billing_desk.void_confirm` at `frontend/src/components/dashboard/billing-page.tsx:220`
- `billing_desk.filter_all` at `frontend/src/components/dashboard/billing-page.tsx:500`
- `billing_desk.filter_paid` at `frontend/src/components/dashboard/billing-page.tsx:501`
- `billing_desk.filter_voided` at `frontend/src/components/dashboard/billing-page.tsx:502`
- `billing_desk.filter_draft` at `frontend/src/components/dashboard/billing-page.tsx:503`
- `calendar.status_updated` at `frontend/src/components/dashboard/calendar-page.tsx:170`
- `calendar.booked` at `frontend/src/components/dashboard/calendar-page.tsx:181`
- `calendar.workflow_title` at `frontend/src/components/dashboard/calendar-page.tsx:373`
- `calendar.workflow_desc` at `frontend/src/components/dashboard/calendar-page.tsx:376`
- `imaging.load_error` at `frontend/src/components/dashboard/imaging-page.tsx:121`
- `imaging.fill_required` at `frontend/src/components/dashboard/imaging-page.tsx:158`
- `imaging.create_success` at `frontend/src/components/dashboard/imaging-page.tsx:170`
- `imaging.create_error` at `frontend/src/components/dashboard/imaging-page.tsx:182`
- `imaging.delete_success` at `frontend/src/components/dashboard/imaging-page.tsx:194`
- `imaging.delete_error` at `frontend/src/components/dashboard/imaging-page.tsx:197`
- `imaging.cancel_success` at `frontend/src/components/dashboard/imaging-page.tsx:204`
- `imaging.cancel_error` at `frontend/src/components/dashboard/imaging-page.tsx:208`
- `imaging.pacs_required` at `frontend/src/components/dashboard/imaging-page.tsx:216`
- `imaging.complete_success` at `frontend/src/components/dashboard/imaging-page.tsx:226`

### English fallback strings masking missing translations

- `users.delete_user` -> "Delete User" at `frontend/src/components/dashboard/users-page.tsx:86`
- `users.delete_confirm` -> "Are you sure you want to delete this user?" at `frontend/src/components/dashboard/users-page.tsx:87`
- `users.title` -> "Users" at `frontend/src/components/dashboard/users-page.tsx:102`
- `users.title` -> "Staff Management" at `frontend/src/components/dashboard/users-page.tsx:108`
- `users.subtitle` -> "Manage clinic staff and their roles" at `frontend/src/components/dashboard/users-page.tsx:111`
- `common.quick_access` -> "Quick Access" at `frontend/src/components/dashboard/layout.tsx:346`
- `patients.new_patient` -> "New Patient" at `frontend/src/components/dashboard/layout.tsx:359`
- `calendar.new_appointment` -> "New Appointment" at `frontend/src/components/dashboard/layout.tsx:371`
- `common.logout` -> "Logout" at `frontend/src/components/dashboard/layout.tsx:403`
- `common.logout` -> "Logout" at `frontend/src/components/dashboard/layout.tsx:404`
- `common.back` -> "Back" at `frontend/src/components/dashboard/layout.tsx:462`
- `common.toggle_language` -> "Toggle language" at `frontend/src/components/dashboard/layout.tsx:494`
- `imaging.load_error` -> "Failed to load imaging orders" at `frontend/src/components/dashboard/imaging-page.tsx:121`
- `imaging.fill_required` -> "Please fill all required fields" at `frontend/src/components/dashboard/imaging-page.tsx:158`
- `imaging.create_success` -> "Imaging order created successfully" at `frontend/src/components/dashboard/imaging-page.tsx:170`
- `imaging.create_error` -> "Failed to create imaging order" at `frontend/src/components/dashboard/imaging-page.tsx:182`
- `imaging.delete_success` -> "Imaging order deleted" at `frontend/src/components/dashboard/imaging-page.tsx:194`
- `imaging.delete_error` -> "Failed to delete order" at `frontend/src/components/dashboard/imaging-page.tsx:197`
- `imaging.cancel_success` -> "Imaging order cancelled" at `frontend/src/components/dashboard/imaging-page.tsx:204`
- `imaging.cancel_error` -> "Failed to cancel order" at `frontend/src/components/dashboard/imaging-page.tsx:208`
- `imaging.pacs_required` -> "PACS Study UID and URL are required" at `frontend/src/components/dashboard/imaging-page.tsx:216`
- `imaging.complete_success` -> "Imaging order completed" at `frontend/src/components/dashboard/imaging-page.tsx:226`
- `imaging.complete_error` -> "Failed to complete order" at `frontend/src/components/dashboard/imaging-page.tsx:233`
- `imaging.load_error` -> "Failed to load order" at `frontend/src/components/dashboard/imaging-page.tsx:246`
- `imaging.title` -> "Imaging / PACS" at `frontend/src/components/dashboard/imaging-page.tsx:259`
- `imaging.subtitle` -> "Manage imaging orders and PACS studies" at `frontend/src/components/dashboard/imaging-page.tsx:262`
- `imaging.new_order` -> "New Imaging Order" at `frontend/src/components/dashboard/imaging-page.tsx:270`
- `imaging.search_placeholder` -> "Search by patient name..." at `frontend/src/components/dashboard/imaging-page.tsx:290`
- `imaging.all_modalities` -> "All Modalities" at `frontend/src/components/dashboard/imaging-page.tsx:299`
- `imaging.all_statuses` -> "All Statuses" at `frontend/src/components/dashboard/imaging-page.tsx:309`
- `status.ORDERED` -> "Ordered" at `frontend/src/components/dashboard/imaging-page.tsx:310`
- `status.SCHEDULED` -> "Scheduled" at `frontend/src/components/dashboard/imaging-page.tsx:311`
- `status.IN_PROGRESS` -> "In Progress" at `frontend/src/components/dashboard/imaging-page.tsx:312`
- `status.COMPLETED` -> "Completed" at `frontend/src/components/dashboard/imaging-page.tsx:313`
- `status.CANCELLED` -> "Cancelled" at `frontend/src/components/dashboard/imaging-page.tsx:314`

### Backend messages likely shown to users

- "Too many requests from this IP, please try again later" at `backend/src/main.ts:109`
- "Too many verification attempts, please try again after 15 minutes" at `backend/src/main.ts:123`
- "Too many registration attempts from this IP, please try again later" at `backend/src/main.ts:138`
- "Too many password reset requests, please try again later" at `backend/src/main.ts:152`
- "Too many contact form submissions, please try again later" at `backend/src/main.ts:165`
- "Too many verification emails sent, please try again later" at `backend/src/main.ts:179`
- "Too many token refresh attempts, please try again later" at `backend/src/main.ts:193`
- "Too many admin login attempts, please try again later" at `backend/src/main.ts:208`
- "Too many admin operations, please try again later" at `backend/src/main.ts:222`
- "Thank you for contacting us. We will get back to you soon." at `backend/src/modules/email/contact.controller.ts:61`
- "Webhook not configured" at `backend/src/modules/webhook/webhook.controller.ts:31`
- "Missing signature" at `backend/src/modules/webhook/webhook.controller.ts:36`
- "Invalid signature" at `backend/src/modules/webhook/webhook.controller.ts:50`
- "Service temporarily unavailable — please retry" at `backend/src/modules/webhook/webhook.controller.ts:76`
- "Idempotency check failed — please retry" at `backend/src/modules/webhook/webhook.controller.ts:83`
- "Imaging order is already completed" at `backend/src/modules/imaging/imaging.service.ts:143`
- "Cannot complete a cancelled imaging order" at `backend/src/modules/imaging/imaging.service.ts:147`
- "Cannot cancel a completed imaging order" at `backend/src/modules/imaging/imaging.service.ts:167`
- "Imaging order is already cancelled" at `backend/src/modules/imaging/imaging.service.ts:171`
- "Only orders with ORDERED status can be deleted" at `backend/src/modules/imaging/imaging.service.ts:189`
- "Invalid imaging status" at `backend/src/modules/imaging/dto/update-imaging-order.dto.ts:6`
- "FATAL: pokpay.baseUrl must be set in production environment" at `backend/src/modules/pokpay/pokpay.service.ts:51`
- "Selected doctor is not active in this clinic" at `backend/src/modules/appointment/appointment.service.ts:179`
- "Patient ID is required" at `backend/src/modules/appointment/dto/create-appointment.dto.ts:4`
- "Doctor ID is required" at `backend/src/modules/appointment/dto/create-appointment.dto.ts:8`
- "Scheduled date and time is required" at `backend/src/modules/appointment/dto/create-appointment.dto.ts:12`
- "Invalid scheduled date format" at `backend/src/modules/appointment/dto/create-appointment.dto.ts:13`
- "Duration must be an integer" at `backend/src/modules/appointment/dto/create-appointment.dto.ts:17`
- "Duration must be at least 1 minute" at `backend/src/modules/appointment/dto/create-appointment.dto.ts:18`
- "Reason must be a string" at `backend/src/modules/appointment/dto/create-appointment.dto.ts:22`
- "Notes must be a string" at `backend/src/modules/appointment/dto/create-appointment.dto.ts:26`
- "Invalid scheduled date format" at `backend/src/modules/appointment/dto/update-appointment.dto.ts:14`
- "Duration must be an integer" at `backend/src/modules/appointment/dto/update-appointment.dto.ts:18`
- "Duration must be at least 1 minute" at `backend/src/modules/appointment/dto/update-appointment.dto.ts:19`
- "Reason must be a string" at `backend/src/modules/appointment/dto/update-appointment.dto.ts:23`
- "Notes must be a string" at `backend/src/modules/appointment/dto/update-appointment.dto.ts:27`
- "Invalid appointment status" at `backend/src/modules/appointment/dto/update-appointment.dto.ts:31`
- "Text is required and must be 5000 characters or fewer" at `backend/src/modules/ai/ai.controller.ts:24`
- "Bullet points are required and must be 5000 characters or fewer" at `backend/src/modules/ai/ai.controller.ts:43`
- "Medications array is required" at `backend/src/modules/ai/ai.controller.ts:53`
- "Failed to create notification" at `backend/src/modules/notification/notification.service.ts:30`

## Remediation Plan

1. Add all 251 missing frontend keys to `frontend/public/locales/sq/common.json` and `frontend/public/locales/en/common.json`; remove English fallback literals where possible so missing keys are visible during QA.
2. Convert top hardcoded clinical/dashboard files first: `imaging-page.tsx`, `audit-page.tsx`, `patient-detail-page.tsx`, `labs/[id]/page.tsx`, `reports/page.tsx`, and user forms.
3. Convert public/legal pages after clinical workflows: `privacy`, `gdpr`, `contact`, `about`, `help`, `blog`, and testimonials/client logos on landing page.
4. Add a localization CI script that checks: locale key parity, missing used `t()` keys, no `t(key, "English fallback")` in production UI, and no visible JSX literals outside allowlisted constants.
5. Introduce backend error codes or localized message maps. Preferred: backend returns stable `code` + optional details; frontend translates via `t("errors.<code>")`.
6. Albanian copy QA pass by a native speaker/medical reviewer for clinical terms, legal pages, GDPR wording, fiscalization, prescriptions, lab/imaging terminology, and plan/billing language.

## Acceptance Criteria

- Albanian (`sq`) is the default public and authenticated experience for Albania users.
- Switching language changes visible page text, empty states, toasts, dialogs, placeholders, ARIA labels, and API validation errors.
- `localization-audit` script reports 0 missing used keys, 0 non-allowlisted hardcoded visible strings in frontend, and 0 untranslated backend error codes.
- Critical workflows verified manually in Albanian: login/register, admin login, dashboard, patients, appointments, prescriptions, billing, labs, imaging/PACS, reports, users, settings, subscription, legal pages.
