# FoodNex — Enterprise Delivery Fleet, Rider PWA & Hisaab/Khata System (Architecture & Security Blueprint)

> **Goal:** Build two production-grade, deeply integrated, tamper-proof modules for **FoodNex**:
> 1. **Enterprise Delivery & Rider Portal** (`foodnex-delivery.vayunexsolution.com` PWA + POS `/delivery` + KDS `Preparing` Auto-Dispatch + Super Admin Link)
> 2. **Hisaab / Khata (Customer Credit Ledger)** (Sidebar `/khata` + POS Checkout `Pay Later` + Rider `Khata` sync + WhatsApp Reminders)

---

## 1. Pre-Start Checklist: Domains & What Is Needed From You

You do **NOT** need to buy any new domain or third-party paid service. You only need **1 new subdomain** on your existing cPanel hosting:

| Item | Value / Action Needed | Why It Is Needed |
| --- | --- | --- |
| **1. New Subdomain (Required)** | **`foodnex-delivery.vayunexsolution.com`** (with **AutoSSL / HTTPS** enabled) | Installable Rider Mobile PWA, **Web Push Notifications**, and **Phone Camera** (for Photo Proof of Delivery & KYC upload) strictly require `HTTPS`. |
| **2. cPanel Node.js App** | Create 1 Node.js App (Node 20/22) pointing to **`cpanel-delivery-relay/`** (`server.cjs`) | Hosts the Rider Portal, SSE/Push order alerts, KYC private storage, and POS bidirectional sync. |
| **3. Existing Domains (Already Live)** | `foodnex-menu.vayunexsolution.com` (QR Menu) & `foodnex-adminx.vayunexsolution.com` (Super Admin) | Stay untouched; `cafenex-super-admin` will receive a clean Delivery/Khata summary link. |
| **4. VAPID Keys (Auto-Generated)** | Generated automatically by our setup script in `.env` | Required for free browser **Web Push Notifications** when rider's phone screen is locked (no Firebase paid plan needed). |
| **5. Store Sync Credentials** | Existing `store_id` + `sync_secret` from FoodNex Settings | Links each POS counter securely to its own isolated riders on the Delivery domain. |

---

## 2. Security & Zero-Data-Leak ("Unhackable") Architecture

Every endpoint, file upload, and sync call follows strict defense-in-depth rules:

1. **Multi-Tenant Store Isolation:**
   - Every relay request is scoped by `store_id` and verified with **HMAC-SHA256 / timing-safe `sync_secret`** (`crypto.timingSafeEqual`).
   - Store A's riders, orders, customers, and KYC documents can **never** be read or mutated by Store B.
2. **Hardened Rider Authentication:**
   - Rider PINs/passwords are hashed with **`crypto.scryptSync` + per-rider random salt** (never stored in plaintext).
   - Login issues a signed short-lived **JWT** (`role: 'rider'`, `store_id`, `rider_id`, `token_version`).
   - **Brute-Force Lockout:** 5 wrong PIN attempts lock login for 15 minutes.
   - **Instant Kill Switch:** Suspending a rider in POS increments `token_version` and revokes their live session immediately.
3. **Private KYC Document Vault (Zero Public URLs):**
   - Uploaded Aadhaar, PAN, Driving License, Vehicle RC, and Selfie files are stored **outside `public/`** in `private_kyc/<store_id>/<rider_id>/` (not directly reachable via browser URL).
   - Strict **MIME + magic-byte validation** (`.jpg`, `.png`, `.webp`, `.pdf` only, max 5 MB) + path-containment (`path.resolve` prefix check) to block path-traversal attacks.
   - Documents are viewable **only** by authenticated Owner/Manager/Admin via signed/authorized endpoints.
4. **Broadcast Privacy Masking:**
   - When an order is broadcast to the available rider pool, riders only see **Order #, Locality/Area, Payable Amount, and Payment Mode**. Full customer phone number and exact flat/house address are revealed **only to the single rider who wins the lock**.
5. **Zero-Duplicacy Atomic Order Lock:**
   - Both POS SQLite (`UPDATE orders SET delivery_rider_id = ?, delivery_status = 'assigned' WHERE id = ? AND delivery_rider_id IS NULL`) and Cloud Relay use **atomic single-winner locking**.
   - If 2 riders tap **Accept** at the exact same millisecond, only 1 succeeds; the other receives `409 Conflict ("Already accepted by another rider")` and the order vanishes from their pool immediately.
6. **Tamper-Proof Audit Trail (Khata & COD):**
   - `khata_transactions` and `rider_cod_settlements` are **append-only ledgers** — cashiers and riders cannot delete or silently edit past entries.
   - Every Udhaar, Jama (payment), and COD settlement logs `actor_id`, `actor_role`, `source` (`pos` | `rider`), `created_at`, and optional 4-digit OTP verification.

---

## 3. Phased Execution Plan

### Phase 1 — Core Schema, Security & Hisaab / Khata (Credit Ledger)
- **Database (`main/db.ts`):** Add non-destructive forward migrations for:
  - `riders` (profile, scrypt PIN hash, duty status, KYC status, token_version, vehicle info, bank/UPI)
  - `rider_documents` (doc_type, private file path, status `pending|approved|rejected`, reviewer notes)
  - `rider_cod_settlements` (rider_id, amount, collected_orders_json, settled_by, created_at)
  - `khata_accounts` (customer_id, credit_limit, total_udhaar, total_paid, current_balance, is_blocked)
  - `khata_transactions` (customer_id, order_id, type `udhaar|jama|adjustment`, amount, payment_mode, source `pos|rider`, note, actor_id, created_at)
  - `orders` delivery columns (`delivery_status`, `delivery_rider_id`, `delivery_otp`, `pod_photo_path`, `delivery_accepted_at`, `picked_up_at`, `delivered_at`, `delivery_payment_mode`)
- **Backend (`main/routes/khata.ts` & `main/routes/orders.ts`):**
  - Full Khata CRUD, Udhaar/Jama entries, Credit Limit guard, CSV export, and WhatsApp reminder payload (with Dynamic UPI QR link).
  - Support `payment_method = 'khata'` at POS Checkout so any Dine-In, Takeaway, or Delivery bill can go directly to Customer's Khata!
- **Frontend (`frontend/src/app/(dashboard)/khata/` + `Sidebar.tsx` + POS Checkout):**
  - Add **Hisaab / Khata** in Sidebar with clean FoodNex UI: Summary cards (`Total Receivable`, `Collected Today`, `Over-Limit Accounts`), customer search, 1-click **Collect Payment (Jama)**, **1-Click WhatsApp Reminder**, and printable/exportable statement.

### Phase 2 — POS Delivery Fleet Admin & KDS `Preparing` Auto-Dispatch
- **Backend (`main/routes/delivery.ts`, `main/services/kds.ts`):**
  - Rider CRUD, PIN set/reset, KYC Document upload/view/approve/reject, atomic order assignment/accept, COD cash-in-hand calculation, and shift settlement.
  - **KDS `Preparing` Hook:** Whenever a `delivery` order moves to `preparing` (or `ready`) on KDS, automatically mark `delivery_status = 'broadcasting'` and push it to all On-Duty + KYC-Approved riders (via local LAN + Cloud Relay).
- **Frontend (`frontend/src/app/(dashboard)/delivery/` + `Sidebar.tsx`):**
  - Add **Delivery & Riders** in Sidebar with 4 clean tabs:
    1. **Live Dispatch Board** (Broadcasting, Assigned, Out for Delivery, Delivered + Manual Assign fallback)
    2. **Riders & KYC Verification** (Approve/Reject uploaded Aadhaar, PAN, DL, RC, Selfie)
    3. **COD Cash Settlement** (See cash held by each rider & 1-click Settle to Drawer)
    4. **Domain & Sync Settings** (Delivery Domain URL, Toggle Auto-Broadcast on KDS `Preparing`, POD OTP / Photo requirement)

### Phase 3 — Enterprise Rider Mobile PWA Portal (`cpanel-delivery-relay/`)
- Standalone cPanel-ready Node.js app (`server.cjs` + `public/`) designed for **`https://foodnex-delivery.vayunexsolution.com`** (and local testing on `:3004`).
- **Installable PWA:** `manifest.json` + `sw.js` + Web Push (`web-push` VAPID) + Web Audio loud ring + `navigator.vibrate`.
- **Rider Screens (Same FoodNex Clean UI):**
  1. **Login:** Store ID + Phone + PIN (with brute-force protection).
  2. **KYC Document Portal:** Upload Aadhaar, PAN, DL, RC, Selfie, Bank/UPI; live status badge (`Pending Review` / `Verified` / `Action Needed`).
  3. **Live Orders & Broadcast Pool:** Real-time alerts on KDS `Preparing`; atomic 1-tap `Accept Order` with zero duplicacy.
  4. **Active Delivery Flow:** Customer call/map buttons → `Picked Up` → `Out for Delivery` → Complete via **Cash**, **Dynamic Store UPI QR**, or **Khata (Baad Mein Denge)** + **4-Digit OTP / Camera Photo POD**.
  5. **My Cash & Earnings Summary:** Today's deliveries, Cash-in-Hand to deposit at counter, UPI collected, Khata billed.

### Phase 4 — Owner / Super Admin Link, Real E2E Tests & Build
- Link store delivery & khata summary metrics into `cafenex-super-admin/` (`main/services/cloud-sync.ts` + `cafenex-super-admin/server.cjs`).
- Automated E2E tests covering: atomic dual-rider accept race (zero duplicacy), private KYC vault security, KDS `Preparing` broadcast trigger, Khata Udhaar/Jama balance math, and COD settlement.
- Run `npm run lint`, `npm run build`, `npm run build:frontend`, and rebuild `.exe`.
