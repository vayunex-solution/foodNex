# FoodNex — Delivery Fleet, Rider PWA & Hisaab / Khata Setup Guide

> Complete step-by-step setup and operations manual for **FoodNex Delivery & Riders**, **Rider Mobile PWA (`foodnex-delivery.vayunexsolution.com`)**, **Hisaab / Khata (Customer Credit Ledger)**, and **Super Admin Sync**.

---

## 1. Domain & cPanel Setup (1-Time Server Setup)

1. **Create Subdomain in cPanel:**
   - Subdomain: `foodnex-delivery.vayunexsolution.com`
   - Document Root: `/home/vayunexs/foodnex-delivery.vayunexsolution.com`
   - Enable **AutoSSL (HTTPS)** — required for Rider PWA install, Voice Alerts, and Phone Camera.
2. **Create cPanel Node.js App:**
   - **Node.js Version:** `20.x` or `22.x` (`Production`)
   - **Application Root:** `foodnex-delivery.vayunexsolution.com`
   - **Startup File:** `server.cjs`
   - Click **Run NPM Install** and **Start / Restart**.
3. **Create `.env` in `/home/vayunexs/foodnex-delivery.vayunexsolution.com/.env`:**
   ```env
   PORT=3004
   QR_CLOUD_SYNC_SECRET=YOUR_EXACT_POS_CLOUD_SYNC_SECRET
   DELIVERY_JWT_SECRET=YOUR_64_CHAR_RANDOM_SECRET
   ```
   - Verify health: `https://foodnex-delivery.vayunexsolution.com/api/health` → `{"ok":true,"service":"foodnex-delivery-relay"}`

---

## 2. FoodNex Desktop POS Configuration

1. Open **Settings → Payment Methods & QR Ordering**:
   - Set a unique **Cloud Store ID** (e.g., `royal-food`).
   - Set the exact **Cloud Sync Secret** matching your cPanel `.env`.
   - Set **UPI VPA** (e.g., `theroyalfood@upi`) so riders can show Dynamic UPI QRs at the doorstep.
   - Click **Save**.
2. Open **Delivery & Riders → Portal & Rules**:
   - Confirm **Rider Mobile PWA Portal Domain** is `https://foodnex-delivery.vayunexsolution.com`.
   - Keep **Auto-broadcast on KDS "Preparing"**, **Require 4-Digit Delivery OTP**, and **Allow Riders to mark Khata** enabled as needed.

---

## 3. Adding Riders & Verifying KYC Documents

1. Go to **Delivery & Riders → `+ Add Rider`**:
   - Enter Rider Name, 10-digit Mobile Number, 4–6 digit Login PIN, Vehicle Type/Number, and optional UPI ID.
2. **KYC Verification (2 Ways):**
   - **From Rider Phone:** Rider logs in at `https://foodnex-delivery.vayunexsolution.com` → opens **KYC Docs** tab → uploads Aadhaar, PAN, Driving License, Vehicle RC, or Selfie (stored privately in `private_kyc/`, never public).
   - **From POS:** Open **Riders & KYC Vault** → click **`KYC Docs`** → **`View`** → **`Approve`** or **`Reject`** (or click **`Approve`** directly on trusted in-house riders).
3. Click **`Sync Rider Portal`** (auto-sync also runs every 15 seconds).

---

## 4. Installing Rider PWA on Phone & Voice Alerts

1. Open `https://foodnex-delivery.vayunexsolution.com` in Chrome (Android) or Safari (iPhone).
2. Tap **Install** on the blue banner (or browser menu → **Add to Home Screen**).
3. Log in with:
   - **Store ID:** Your POS Cloud Store ID (e.g. `royal-food`)
   - **Mobile:** Rider's registered 10-digit number
   - **PIN:** Rider's 4–6 digit PIN
4. Toggle **`ON DUTY`** (green badge at top-right).
5. When a new order arrives, the app speaks **"New pickup order! Please accept."** aloud + vibrates + shows a push notification.

---

## 5. End-to-End Live Order Flow (Zero Duplicacy)

1. **POS Counter:** Create a **`Delivery`** order → send to kitchen (KOT).
2. **Kitchen Display (`:3002`):** Chef taps **`Preparing`** → order automatically enters **`broadcasting`** pool with a **4-digit Delivery OTP**.
3. **Rider Phone:** All On-Duty approved riders receive the alert. First rider to tap **`Accept Order`** wins the atomic lock (any second rider tapping simultaneously sees *"Already accepted by another rider"*).
4. **Doorstep Completion:**
   - Rider taps **Mark Picked Up** → **Out for Delivery** → **Complete**.
   - Enters the **4-digit OTP** shown on POS.
   - Chooses payment collected:
     - **Cash:** Adds to Rider's **Unsettled COD Cash-in-Hand** (settle in **Delivery & Riders → COD Cash Settlement** at shift end).
     - **UPI QR:** Shows Dynamic Store UPI QR for exact bill amount.
     - **Khata:** Automatically adds an **Udhaar** entry to the customer's **Hisaab / Khata** ledger!

---

## 6. Hisaab / Khata (Customer Credit Ledger)

1. Open **Hisaab / Khata** from the POS sidebar.
2. Click **`+ Add / View All Customers`** to set a **Credit Limit** or block/unblock credit for any customer.
3. Use **`+ Jama`** to collect partial/full payments (Cash / UPI / Card), **`+ Udhaar`** for manual credit, **WhatsApp Icon** for 1-click payment reminders with your UPI ID, and **Ledger → Export CSV** for statements.

---

## 7. Super Admin Monitoring (`foodnex-adminx.vayunexsolution.com`)

- Every sync reports outlet **On-Duty Riders, Pending KYC, Active/Delivered Orders, Unsettled COD Cash, and Total Khata Udhaar** to the **Delivery & Khata** tab in Super Admin.
