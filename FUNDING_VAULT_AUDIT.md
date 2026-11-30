# Funding Vault & Fundraise Security / Architecture Audit (`Step 0`)

> **Scope & Purpose:** Read-only repository audit completed prior to building **FounderHQ Startup League**. All findings below are traced directly to verified files and line ranges in the current codebase. No Startup League code or schema changes have been made.

---

## 0. Repository Topology & Shared Infrastructure

| Layer | Implementation & Verified Paths |
| --- | --- |
| **Auth / Core Service** | `core-service/main.py` — FastAPI (:8001) with SQLAlchemy (`Base.metadata.create_all`) on PostgreSQL and RabbitMQ publisher (`core-service/app/queue/publisher.py`, `notification.exchange`). |
| **Main Application Backend** | `backend-python/main.py` — FastAPI serving REST routers under `/api/v1` and `/server/api/v1`, mounting local static `/uploads` (`main.py:399`), proxying Huddle and Fundraise WebSockets, and scheduling session lifecycle background loops. |
| **Databases & Migrations** | `backend-python/app/database.py:95-182` — Hybrid PostgreSQL (SQLAlchemy `Base.metadata.create_all` + inline `ALTER TABLE` scripts in `init_db()`) and MongoDB (`init_beanie`). **No formal migration framework (e.g., Alembic) currently exists in the repository.** |
| **Messaging / Queues** | `backend-python/app/services/queue_publisher.py` — RabbitMQ `pika` direct exchanges (`notification.exchange`, `recommendation.exchange`). Consumer reference pattern in `notification-service/src/queue/consumer.js` uses 3-tier TTL retry (`10s`, `30s`, `60s`) + dead-letter routing (`nack(msg, false, false)`). |
| **Terminal & Funding UI** | `frontend-nextjs/app/market/page.tsx` (Markets Terminal), `frontend-nextjs/app/funding/page.tsx`, `frontend-nextjs/app/funding/[id]/page.tsx`, `frontend-nextjs/app/fundraise/page.tsx`. |
| **Pitch Griller Service** | `agentic-service/app/api/griller.py` & `agentic-service/app/models/griller.py` (proxied via `backend-python/app/api/v1/griller.py`) — 3 VC personas (`vikram`, `garry`, `aarav`) outputting `judge_scores` and `judge_verdicts[id]["final_score"]` (10–100 scale) in MongoDB `griller_sessions`. |

---

## 1. Who Can See a Raise and Who Can Invest

### 1.1 Raising Creation & Approval
* **Funding Vault Campaigns (`backend-python/app/api/v1/funding.py`):**
  * `POST /funding/campaigns` (`funding.py:467`) requires `require_roles(["founder", "admin"])` and checks `user.kyb_verified` or `user.vetting_badge`.
  * `POST /funding/campaigns/{id}/approve` (`funding.py:619`) and `/reject` (`funding.py:633`) are restricted to `require_roles(["admin"])`.
* **Live Fundraise Sessions (`backend-python/app/api/v1/fundraise.py`):**
  * `POST /fundraise/apply` (`fundraise.py:181`) accepts applications from founders whose `Subscription.plan != "free"` after a slot fee payment (`₹2,500–₹50,000`).

### 1.2 Raise Visibility
* **Funding Vault Campaigns:** `GET /funding/campaigns` (`funding.py:417`) and `GET /funding/campaigns/{campaign_id}` (`funding.py:443`) only enforce `Depends(get_current_user)` — **any authenticated user (founder, investor, admin) can list and read any `active` or `completed` campaign**.
  * `_serialize_campaign` (`funding.py:165-189`) masks `file_url` only for non-`mca` entries inside `documents` when `not user.is_accredited_investor and not is_owner and not is_admin`.
  * **Leak in `_serialize_campaign`:** `investments` (investor IDs, names, amounts, payment refs), `offline_commitments`, `shareholders`, `financials`, and `cin_or_ein` are **not stripped** from the serialized campaign payload.
* **Deal Room & AI Underwriting Report:**
  * `GET /funding/campaigns/{id}/deal-room` (`funding.py:1295`), `POST .../sign-nda` (`funding.py:1351`), `POST .../ask` (`funding.py:1377`), and `GET .../ai-report` (`funding.py:1519`) use `Depends(get_current_user)`. Any user who submits any string `>= 2` characters to `confirm_full_name` on `/sign-nda` unlocks Deal Room documents, Q&A, and full `ai-report` (including `cin_or_ein`, `financials`, `documents`, `shareholders`).
* **Live Fundraise Sessions:**
  * `GET /fundraise/sessions`, `GET /fundraise/sessions/all`, and `GET /fundraise/sessions/{id}` (`fundraise.py:953-1000`) use `Depends(get_current_user)` — **any authenticated user can view live, scheduled, and closed sessions**.
  * Frontend pages (`frontend-nextjs/app/funding/page.tsx` and `frontend-nextjs/app/funding/[id]/page.tsx:81-103`) fetch `/funding/campaigns`, `/fundraise/sessions/all`, `/funding/campaigns/{id}`, and `/fundraise/sessions/{id}` directly for any signed-in user.

### 1.3 Who Can Invest / Pledge
* **Funding Vault Allocations:** `POST /funding/campaigns/{id}/allocation` (`funding.py:830`) checks `require_roles(["investor", "admin"])` and `user.kyc_verified`.
* **Live Fundraise Pledges:** `POST /fundraise/sessions/{id}/pledge` (`fundraise.py:1059`) and `POST /fundraise/sessions/{id}/verify-razorpay` (`fundraise.py:1159`) check **only `require_roles(["investor", "admin"])` — there is NO `kyc_verified` and NO `is_accredited_investor` check**.

---

## 2. How Money Moves, Who Holds It, and How Milestones Release It

The repository implements **two separate fundraising payment rails**:

### 2.1 Rail A — Funding Vault (`RoundAllocation` in `backend-python/app/models/allocation.py` & `funding.py`)
1. **Order / Reservation:** `POST /funding/campaigns/{id}/allocation` creates a `RoundAllocation` document (`allocation.py:1-39`).
2. **Collection & Custody:**
   * **Online (Razorpay):** `POST .../razorpay-order` (`funding.py:984`) and `POST .../verify-razorpay` (`funding.py:1037`) capture funds into the **platform Razorpay account** via `razorpay_service.py` (using platform credentials).
   * **Offline Wire:** `POST .../submit-wire` (`funding.py:1148`) records investor-submitted `utr_reference` for an external bank transfer; an admin confirms via `POST .../verify-settlement` (`funding.py:1189`) or `.../update-status` (`funding.py:1233`).
   * On verified settlement, `campaign.amount_raised` and `campaign.escrow_balance` are incremented on the `Campaign` MongoDB document (`backend-python/app/models/campaign.py`). **Custody of online Razorpay payments sits in the platform's own merchant account (not an independent regulated escrow trust account).**
3. **Milestone Release:**
   * Founder calls `POST /funding/campaigns/{id}/milestone/{idx}/request-release` (`funding.py:763`) with proof.
   * Admin calls `POST /funding/campaigns/{id}/milestone/{idx}/approve` (`funding.py:792`), which computes `release_amount = min(campaign.escrow_balance, campaign.amount_raised * (pct / 100.0))`, sets `tranches[idx].status = "released"`, and decrements `campaign.escrow_balance` **in MongoDB only**. No automated bank payout, Razorpay Route transfer, or Stripe transfer executes inside `approve`.

### 2.2 Rail B — Live Pitch Sessions (`Pledge` in `backend-python/app/models/pledge.py` & `fundraise.py`)
1. **Hold / Authorization:** `POST /fundraise/sessions/{id}/pledge` (`fundraise.py:1059`) initiates either:
   * **Stripe:** Manual-capture `PaymentIntent` configured with `transfer_data.destination = founder.stripe_connect_account_id`.
   * **Razorpay:** Manual-capture Razorpay order verified by `POST /fundraise/sessions/{id}/verify-razorpay` (`fundraise.py:1159`).
2. **Capture / Refund / Settlement on Session Close (`close_session_internal` at `fundraise.py:1321`):**
   * If `total_authorized < session.funding_goal_soft_cap`: payment holds are cancelled/refunded.
   * If `total_authorized >= session.funding_goal_soft_cap`: holds are captured and disbursed to the founder via **Stripe Connect Transfer** (`stripe_service.py`) or **Razorpay Route Transfer** (`razorpay_service.py`: `create_linked_account` + `create_route_transfer` using `razorpay_linked_account_id`).
3. **Slot Application Fee Gap:** `POST /fundraise/applications/{id}/pay-with-upi` (`fundraise.py:375`) trusts a client-supplied `reference_id` without gateway verification.

---

## 3. What KYB / KYC Data Is Stored and Who Can Read It

### 3.1 PostgreSQL `users` Table (`backend-python/app/models/user.py:1-186`)
* **Verification Flags & Tiering:** `is_verified`, `vetting_badge`, `is_accredited_investor`, `kyc_verified`, `kyb_verified`, `investor_trust_score`, `investor_type`.
* **Raw PII & Compliance Artifacts:** `pan_number`, `aadhaar_number`, `net_worth_range`, `linkedin_url`, `accreditation_proof_url`, `kyc_documents`, `reg_number`, `reg_country`, `selfie_url`, `photo_id_url`.
* **Read Access:**
  * `GET /auth/me` (`auth.py:369`): returns status booleans (`vetting_badge`, `is_accredited_investor`, etc.) to the authenticated owner; omits raw `pan_number` and `aadhaar_number`.
  * `GET /auth/admin/users` (`auth.py:683`) & `GET /auth/admin/users/{user_id}` (`auth.py:730`): restricted by `check_admin`; returns `kyc_verified`, `kyb_verified`, `is_accredited_investor`, and redacts raw `pan_number`, `aadhaar_number`, `selfie_url`, `photo_id_url`.

### 3.2 MongoDB `fundraise_applications` Collection (`backend-python/app/models/fundraise_application.py:1-163`)
* **Stored Compliance Docs & Fields:** `cert_incorporation_url`, `company_pan_url`, `gst_certificate_url`, `founder_pan_url`, `founder_aadhaar_url`, `founder_selfie_url`, `bank_statements_urls`, `kyb_status`, and bank/payout identifiers.
* **Read Access:** Readable by the owning founder (`get_application` at `fundraise.py:357`) and admins (`admin_list_applications` at `fundraise.py:495`, `admin_get_application` at `fundraise.py:513`).

### 3.3 Document Storage Exposure Risks
* **Unauthenticated Static `/uploads` Mount:** `backend-python/main.py:399` exposes `uploads/` via `StaticFiles(directory="uploads")`. When S3 is unconfigured, `backend-python/app/services/s3_service.py` writes fundraise KYB/KYC files to local `/uploads/fundraise/...`, making any guessed filename publicly downloadable without authentication.
* **Unsigned S3 `public_url`:** `s3_service.py` constructs unsigned public HTTPS URLs (`public_url`) rather than short-lived signed GET URLs for sensitive compliance files.
* **Missing Ownership Check in Vault Analytics:** `vault.py:608` (`get_docsend_analytics`) checks document existence without verifying `doc.user_id == str(current_user.id)`. *(Note: encrypted files in `vault_service.py` are Fernet-encrypted under `vault_storage/{user_id}/` with `VaultAuditLog`, which IS properly owner-isolated on download.)*

---

## 4. Any Path Where Any User Can See and Invest in a Raise

There are **four distinct paths** in the current codebase allowing virtually **any user** (with zero genuine KYB/KYC/accreditation proof) to view raises and/or execute investment flows:

1. **Path 1 — Unvalidated Role Self-Selection at Signup + Dev OTP Bypass (`auth.py` & `schemas.py`):**
   * `UserRegister.role` (`backend-python/app/models/schemas.py:8-15`) has no allowlist validation.
   * `POST /auth/register` (`auth.py:141-159`) and `POST /auth/google` (`auth.py:210-296`) accept arbitrary client-supplied `body.role.lower()` (including `"investor"`, or `"admin"` into pending registration sessions). When `ENVIRONMENT != "production"`, `POST /verify-otp` (`auth.py:299`) accepts universal OTP `"123456"`.
2. **Path 2 — Zero-KYC / Zero-Accreditation Investment in Live Fundraise Sessions (`fundraise.py:1059`):**
   * Any user who registers with `role="investor"` can list all sessions via `GET /fundraise/sessions/all` (`get_current_user`) and call `POST /fundraise/sessions/{id}/pledge`, because `create_pledge` checks **only** `require_roles(["investor", "admin"])` — bypassing `kyc_verified` and `is_accredited_investor` entirely.
3. **Path 3 — Self-Approved KYB / KYC / Accreditation Endpoints Unlocking Funding Vault (`funding.py:307-410, 830`):**
   * `POST /funding/investor/verify` (`funding.py:370`): regex-validates PAN/Aadhaar/LinkedIn strings and immediately sets `user.kyc_verified = True` & `user.vetting_badge = True` in PostgreSQL with no external bureau lookup or admin approval.
   * `POST /funding/vetting` (`funding.py:307`): regex-validates CIN/EIN and non-empty `selfie_url`/`photo_id_url` and immediately sets `kyb_verified = True`, `kyc_verified = True`, `vetting_badge = True`.
   * `POST /funding/accredited-check` (`funding.py:353`): accepts self-declared `net_worth >= 20000000` or `annual_income >= 2000000` (with proof file optional) and immediately sets `is_accredited_investor = True`.
   * `POST /fundraise/applications/{id}/kyb-trigger` (`fundraise.py:448`): hardcoded auto-pass sets `kyb_status = "passed"` unconditionally.
   * Equipped with self-granted `"investor"` role + self-granted `kyc_verified=True`, any user can reserve allocations (`POST /funding/campaigns/{id}/allocation`, line 830) and initiate Razorpay or wire settlement.
4. **Path 4 — Unauthenticated / Weakly Gated Deal Room & Raise Data Exposure (`funding.py:165-189, 1295, 1351, 1519` & `main.py:399`):**
   * Any authenticated user sees `investments`, `offline_commitments`, `shareholders`, `financials`, and `cin_or_ein` via `GET /funding/campaigns` (`_serialize_campaign` does not strip them).
   * Any authenticated user can self-sign an NDA with a 2-character name at `POST /funding/campaigns/{id}/deal-room/sign-nda` (`funding.py:1351`) to read Deal Room files and `/ai-report`.
   * Local fallback KYB/KYC uploads under `/uploads/fundraise/...` are publicly served via `main.py:399`.

> **Audit Takeaway for Startup League:** Startup League MUST NOT rely on `backend-python`'s self-certifying `kyc_verified`/`kyb_verified` flags or `/uploads` static directory. Startup League must enforce independent server-side admin verification gates, owner+reviewer encrypted storage (`Fernet` / private S3 signed access, never `/uploads`), strict feature flags (`LEAGUE_ENABLED=false`, `LEAGUE_SHOW_FUNDING=false`), zero links/CTAs to `/funding` or `/fundraise`, and strict legal-terminology isolation.

---

## 5. Proposed Implementation Plan (Steps 1 to 5)

### Architectural Alignment with Repo
* **Isolation:** Create a standalone FastAPI microservice `league-service/` (matching `core-service/` layout and running alongside Postgres + RabbitMQ in `docker-compose.microservices.yml`), plus proxy/mount wiring so the Next.js frontend and gateway reach `/api/v1/league/*` seamlessly when `LEAGUE_ENABLED=true`.
* **Feature Flags (Default Closed):**
  * `LEAGUE_ENABLED=false` (returns HTTP `404` or `403 Feature disabled` on all league endpoints and hides the section/tab in the Terminal UI when `false`).
  * `LEAGUE_SHOW_FUNDING=false` (hides funding amounts, raise status, and per-factor breakdown from non-admin/public API responses and UI; returns and displays **only total score**, backer count, verified badge, and entry metadata).
* **Hard Terminology & Legal Guardrails:** Automated test assertions scan league API routes, schemas, error messages, and UI source files to verify absence of banned words (`IPO`, `stock`, `share`, `bond`, `invest`, `share price` — permitting only the literal disclaimer `"Not an investment"` pending legal review), absence of ₹ / tickers / price charts inside League views, and absence of any link/CTA to `/funding` or `/fundraise`.

### Step 1: `league-service` and PostgreSQL Schema + Reversible Migrations
* Scaffold `league-service/` (`main.py`, `app/config.py`, `app/database.py`, `app/auth.py` reusing repo `HS256` JWT validation, `app/models.py`, `app/queue.py`).
* Set up **Alembic** inside `league-service/alembic/` with an initial reversible migration (`upgrade()` / `downgrade()`) creating dedicated tables:
  1. `league_season` (`id`, `starts_on`, `ends_on`, `credits_per_user`)
  2. `league_entry` (`id`, `season_id` FK, `company_id`, `status` ENUM `draft|submitted|eligible|rejected|withdrawn`, `created_at`, `UNIQUE(season_id, company_id)`) + non-sensitive verified company metadata columns (`company_name`, `owner_user_id`, `dpiit_number`, `dpiit_recognized`, `lakh_raised`, `revenue_last3m`, `revenue_prior3m`, `milestones_json`, etc. kept clean from Funding Vault financials/credits).
  3. `verification_document` (`id`, `entry_id` FK, `type`, `file_ref`, `status`, `reviewed_by`, `rejection_reason`, `created_at`)
  4. `eligibility_check` (`id`, `entry_id` FK, `gate`, `passed`, `checked_at`)
  5. `score_snapshot` (`id`, `entry_id` FK, `formula_version`, `factor_points` JSONB, `total` NUMERIC(5,1), `created_at`)
  6. `credit_wallet` (`id` or composite PK `(user_id, season_id)`, `balance` INTEGER `CHECK (balance >= 0)`)
  7. `backing` (`id`, `user_id`, `entry_id` FK, `credits` INTEGER `CHECK (credits > 0)`, `idempotency_key`, `created_at`, `UNIQUE(user_id, idempotency_key)`)
  8. `audit_log` (`id`, `actor`, `action`, `target`, `at`)
* Add foreign keys, indexes, and outbound verified-company-only read adapter (explicitly excluding credits, backings, and payments).
* **Tests:** migration `upgrade` -> schema constraint checks (unique constraints, negative wallet check, `credits > 0` check) -> clean `downgrade`.

### Step 2: Entry, Document Encryption, Verification & Eligibility Gates
* **Config:** Externalize `REQUIRED_DOCUMENT_TYPES = ["incorporation_certificate", "funding_proof", "revenue_statement", "traction_proof", "signed_declaration"]`, max file size, and allowed MIME/extensions (`pdf`, `png`, `jpg`).
* **Encrypted Storage:** Reuse `Fernet` (`AES-128-CBC` + HMAC-SHA256) with dedicated `LEAGUE_DOC_ENCRYPTION_KEY` storing blobs under an unmounted private volume (`league_vault/`), never inside `/uploads`. Enforce strict authorization: only the `owner_user_id` of the entry and authenticated `admin`/reviewer roles may read/download a document; every review inserts an `audit_log` row.
* **Endpoints (all gated by `LEAGUE_ENABLED`):**
  * `POST /league/entries` (create/update draft or submit entry for active season; one per company per season).
  * `POST /league/entries/{id}/documents` (validate MIME + magic bytes + size, encrypt & save `verification_document`).
  * `POST /admin/league/documents/{id}/review` (admin-only approve/reject, logs to `audit_log`, evaluates all 5 eligibility gates, updates `eligibility_check`, transitions `league_entry.status` to `eligible` only if all 5 gates pass: `incorporated_company`, `kyb_passed`, `founder_kyc_passed`, `declarations_accepted`, `profile_complete`; surfaces DPIIT status as informational metadata without gating on it; publishes `document.verified` / `company.verified` to RabbitMQ when verified).
* **Tests:** every individual gate failing keeps entry non-eligible, all 5 passing transitions to `eligible`, DPIIT false still allows eligibility, file type/size rejection, encrypted byte verification on disk, owner/reviewer vs unauthorized 403 check, `audit_log` written on review.

### Step 3: Versioned Scoring Engine & RabbitMQ Consumers
* Implement pure versioned scorer `compute_league_score(inputs, formula_version=1)` (missing/self-declared inputs score `0`):
  * Funding (25 pts): `25 * min(1, log10(1 + lakh_raised) / log10(501))`
  * Revenue growth (30 pts): `30 * clamp((last3m - prior3m) / prior3m, 0, 1)` (`0` if `prior3m <= 0`)
  * Traction (20 pts): `20 * (0.25 * count_of_verified_milestones)` (`live_product`, `100_active_users`, `first_paying_customer`, `signed_pilot`)
  * Compliance (15 pts): `15 * (verified_required_docs / len(REQUIRED_DOCUMENT_TYPES))`
  * Pitch (10 pts): `10 * mean(3 VC personas normalized to 0..1)` (fetched from `griller_sessions` `judge_verdicts[id]["final_score"] / 100` or verified pitch input)
  * Round only the **total** to 1 decimal place (`round(sum_factors, 1)`).
* **Required Exact Test Check:** `50` lakh, `40%` growth (`0.4`), `3` milestones (`0.75`), `80%` docs (`0.8`), `0.6` pitch => `60.8`.
* **Events & Scheduler:**
  * RabbitMQ consumer in `league-service` handling `document.verified` and `company.verified` idempotently (deduplicated by `event_id` / message key) with 3-tier TTL retry queues matching `notification-service` pattern + DLQ.
  * Monthly background/scheduler job recomputing scores for active eligible entries.
  * On every recompute, persist `score_snapshot` and publish `score.updated`. Confirm backings have zero effect on score.
* **Tests:** `60.8` canonical case, edge cases (`prior3m=0`, missing/unverified fields=0, >500 lakh cap, negative growth clamped to 0), idempotent duplicate message handling, DLQ routing on poisoned event, monthly recompute trigger.

### Step 4: Credits Wallet, Atomic Backing & Leaderboard
* **Endpoints (all gated by `LEAGUE_ENABLED` & active season checks):**
  * `GET /league/wallet` — auto-initializes single `credit_wallet` row (`balance = 1000`, 3-month season) per `(user_id, season_id)` inside an atomic upsert.
  * `POST /league/backings` — runs inside a single DB transaction using `SELECT ... FOR UPDATE` on `credit_wallet`: checks season active, entry status `== "eligible"`, founder cannot back own company, idempotency check via `(user_id, idempotency_key)` returning original backing if replayed, checks cumulative user-to-entry credits `<= 250`, deducts wallet credits (`balance >= 0`), inserts `backing` + `audit_log`.
  * `GET /league/seasons/{id}/leaderboard` — returns only `eligible` entries ranked by `latest_score DESC, entry.created_at ASC`, showing **backer count separately from score**, and strictly redacting funding amounts, raise status, and `factor_points` whenever `LEAGUE_SHOW_FUNDING=false` (for non-admin/public callers).
* **Tests:** concurrency race test proving no double-spend, repeated `idempotency_key` idempotency, 250 credit cap per user per startup across multiple backings, founder self-backing rejection, ineligible/non-active-season rejection, tie-break by earliest `created_at`, redaction with `LEAGUE_SHOW_FUNDING=false`.

### Step 5: Startup League Section Inside the Terminal UI
* **Placement Constraint Honored:** **No new standalone page/route** is created. Instead, add a `"Startup League"` view mode / section inside the existing Markets Terminal (`frontend-nextjs/app/market/page.tsx`) visually separated from real market data (ticker tables, crypto/equities), behind `NEXT_PUBLIC_LEAGUE_ENABLED` / server config `LEAGUE_ENABLED` and `LEAGUE_SHOW_FUNDING`.
* **Screens/Views inside the Terminal League Section:**
  * Leaderboard list (rank by score, backer count separate from score, zero tickers/₹/price charts, total score only unless `LEAGUE_SHOW_FUNDING=true`).
  * Startup Profile view (`Verified` vs `Self-declared` badges, non-blocking `DPIIT` badge, Back widget with 250 cap & `"Back"` button, **no links/CTAs to Funding Vault**).
  * Join League + encrypted document upload form.
  * Credits Wallet panel (`1,000 Credits`).
  * Admin Document Review drawer/panel (role-gated).
  * Prominent legal notice on join/sign-up and every backing action (marked `// TODO: pending legal review` in code):
    > *"Not an investment. Credits are free, have no money value and cannot be transferred or redeemed."*
* **States & Design:** Loading, empty, and error states; responsive and keyboard-accessible; styled strictly per `#0B0908` / `#0E0C0A`, amber-gold `#B8892A` / `#F5C563`, zero border radius, Georgia serif headings, `DM Mono` uppercase labels.
* **Tests:** UI/DOM/copy test asserting absence of banned words (`IPO`, `stock`, `share`, `bond`, `invest`, `share price` except `"Not an investment"`), absence of `/funding` or `/fundraise` links, and behavior with both feature flags `false`.

---

## 6. Questions / Confirmations Needed Before Step 1

Before I write `league-service` in Step 1, please confirm:
1. **Shared Postgres Instance vs Separate Database:** Can `league-service` run in the existing `docker-compose.microservices.yml` PostgreSQL server using a dedicated database/schema (e.g., `league_db` or dedicated tables with Alembic `alembic_version_league`) so local dev setup needs zero extra containers, while keeping complete table/migration separation?
2. **Authoritative KYB/KYC & Incorporated Check Source:** Since our audit found `backend-python`'s `user.kyc_verified`, `user.kyb_verified`, and `fundraise/kyb-trigger` are self-certified/simulated, should Step 2 treat `league-service`'s own admin review of uploaded documents (`POST /admin/league/documents/{id}/review`) as the sole source of truth for passing the 5 Startup League eligibility gates (rather than trusting `users.kyb_verified`/`kyc_verified`)?
3. **Gateway Routing:** Should `frontend-nextjs` call `league-service` via a dedicated Next.js/API gateway proxy path (e.g., `/api/league/...` or `NEXT_PUBLIC_LEAGUE_API_URL`) or should `backend-python` proxy `/api/v1/league/*` to `league-service` (the pattern `backend-python/main.py` already uses for `HUDDLE_SERVICE_URL` and `FUNDRAISE_WS_URL`)?
