# FoodNex — Complete Setup Guide & Feature Manual

> **FoodNex by Vayunex Solution** — Offline-first Desktop POS for Cafes, Restaurants, Hotels (Room Service), and Office/Cabin Pantries.

---

## Table of Contents

1. [All Key Features Overview](#1-all-key-features-overview)
2. [New PC Installation & First-Run Setup](#2-new-pc-installation--first-run-setup)
3. [Core Store Settings (GST, UPI, Printer, Backup)](#3-core-store-settings-gst-upi-printer-backup)
4. [Cloud Ordering / Tables, Rooms & Offices Setup](#4-cloud-ordering--tables-rooms--offices-setup)
5. [QR Self-Ordering & 4G/5G Cloud Relay Setup](#5-qr-self-ordering--4g5g-cloud-relay-setup)
6. [Anti-Fake QR Security & PIN System](#6-anti-fake-qr-security--pin-system)
7. [Kitchen Display System (KDS) & Customer Display](#7-kitchen-display-system-kds--customer-display)
8. [WhatsApp Integration & Human-Like Safe Campaigns](#8-whatsapp-integration--human-like-safe-campaigns)
9. [Troubleshooting Quick Reference](#9-troubleshooting-quick-reference)

---

## 1. All Key Features Overview

| Module | What It Does |
| --- | --- |
| **Offline-First POS Billing** | Works without internet. Supports Dine-In, Takeaway, Delivery, Online, Split Checks, Custom Payment Methods, Discounts, and Void/Cancel Audit Logs. |
| **GST Billing & CA Export** | Enable/Disable GST toggle (for non-GST vs GST-registered outlets), 5% CGST/SGST split, and 1-Click Monthly CA Report (CSV/Excel). |
| **Dynamic UPI QR Payments** | Generates bill-specific UPI QR codes on POS, Customer Display, Printed Receipts, and Customer QR Order screens. |
| **QR Self-Ordering (Table / Room / Office)** | Works on both Local Wi-Fi and 4G/5G Cloud (`cpanel-qr-relay`). Supports **Dine-In Tables**, **Hotel Rooms** (with optional room price markup), and **Offices / Cabins**. |
| **No-Login Guest Checkout** | Guests scan QR → pick items → enter Name + 10-digit mobile number (no Google login barrier) → order placed. |
| **Multi-User Same QR (Device Isolated)** | Multiple people in the same Office/Cabin or Table can order simultaneously from the same QR. Each phone (`device_id`) gets its **own separate order, timer, status banner, and history** — orders never merge or leak between phones. |
| **Anti-Fake QR Security** | Location-type wise PIN toggles (**Dine-In**, **Rooms**, **Offices**), **Fixed / Monthly Standee PIN** mode, per-card **Fixed / Auto** quick toggle, custom 4–8 digit PIN edit, **1-click Device Block**, and **3-minute auto-cancel** for unaccepted orders. |
| **Waiter Call Button** | Guests can call a waiter/attendant directly from the QR menu screen. |
| **Real-Time KDS (`:3002`)** | Standalone Kitchen Display over local Wi-Fi WebSocket (works offline). Shows **`QR • Dine-In`**, **`QR • Room`**, **`QR • Office`** tags, floor labels, prep time (`15m`), guest notes, KOT reprint, and 1-click **`Clear Old`** for paid/stale orders. |
| **Customer Display (`:3001/customer-display/`)** | Live order status board (`PREPARING` / `READY FOR PICKUP`) supporting both **Takeaway** and **Dine-In / QR** orders by default, plus active UPI payment QR. |
| **WhatsApp Bills & Owner Summary** | Link WhatsApp via QR scan for direct 1-to-1 digital bills and automated **Day-End Owner Summary** (Sales, Cash, UPI, Card, Discounts, Cancelled Bills). |
| **Human-Like Safe Campaigns** | Background WhatsApp campaigns for opted-in guests with **18–42s random delays**, **60–90s break every 10 messages**, **50-contact batch cap**, `{{name}}` personalization, auto-pause on disconnect, and **live progress bar**. |
| **Inventory, Expenses & Staff** | Stock deduction, low-stock alerts, expense tracking, staff roles & permissions, PIN quick-switch, and PIN-based clock-in/clock-out attendance. |
| **Auto Cloud Backup & Restore** | Protects SQLite store data with automatic backups and 1-click restore. |
| **Trial & Licensing** | 7-day trial activation and license key management. |

---

## 2. New PC Installation & First-Run Setup

1. **System Requirement:** Windows 10/11 (64-bit).
2. **Install FoodNex:** Run the latest installer (`release/foodnex-3.14.13-win-x64.exe`).
3. **Windows Defender SmartScreen (if shown):** Click **More info → Run anyway**.
4. **Windows Firewall Prompt:** Check **Private Networks** and click **Allow access** so these local Wi-Fi ports work:
   - `:3001` — POS API & Customer Display (`/customer-display/`)
   - `:3002` — Standalone Kitchen Display (KDS)
   - `:3003` — Server / Waiter App
5. **First-Run Setup Wizard:**
   - Enter **Business Name** (e.g., `Chatka Chai`).
   - Select **Country** (`India`) and **Currency** (`INR / ₹`).
   - Create the **Owner Account** (Name, Email, Password, and 4-digit Quick Switch PIN).
   - Select Business Type: **Restaurant / Cafe**.
   - Activate your **7-Day Trial** or **License Key**.

> **Important:** If **Cloud Ordering (`/tables`)** does not appear in the sidebar after setup, go to **Settings → General**, set **Tables Required** to **`Yes`**, and click **Save**.

---

## 3. Core Store Settings (GST, UPI, Printer, Backup)

1. **Settings → General:**
   - Confirm Business Name, Address, Phone, Timezone (`Asia/Kolkata`).
   - Set **Service Model** (`Fine Dine` or `Hybrid`) and **Tables Required** = **`Yes`**.
   - Enable **GST** only if the outlet is GST-registered (otherwise keep disabled).
2. **Settings → Payment Methods & QR Ordering:**
   - Enter **UPI VPA** (e.g., `shop@upi`) and **Payee Name**.
   - Optionally enable **Print UPI QR on Unpaid Receipts**.
   - Click **Save**.
3. **Settings → Printers:**
   - Connect your USB/LAN/Bluetooth thermal printer (58mm or 80mm).
   - Run **Test Print** for both Receipt and KOT.
4. **Backups & Diagnostics:**
   - Enable Google Drive / Auto Backup so data is safe if Windows crashes.

---

## 4. Cloud Ordering / Tables, Rooms & Offices Setup

1. Open **Cloud Ordering** (`/tables`) from the sidebar.
2. Add your **Floors / Zones** (e.g., `Ground`, `1st Floor`, `6th`, `10th`).
3. Click **Add Table / Room / Office**:
   - Choose location type: **`Table`**, **`Room`**, or **`Office`**.
   - Enter name/number (e.g., `T1`, `1009`, `Cabin 38`) and capacity.
4. For Hotel Rooms, optionally use **Room Menu Pricing (+₹)** to apply a room-service markup per category.
5. Click **Save All QRs (PDF)** to download printable QR standees for every location.

---

## 5. QR Self-Ordering & 4G/5G Cloud Relay Setup

### A. In FoodNex Desktop (`Settings → Payment Methods & QR Ordering`)

1. **Enable QR Ordering:** `ON`
2. **Auto Send to KDS:**
   - `ON`: QR orders appear on KDS immediately after being placed.
   - `OFF`: QR orders wait for POS Accept Popup (`5m`–`30m` prep time) before entering KDS.
3. **Public QR Base URL (for 4G/5G mobile data):**
   `https://foodnex-menu.vayunexsolution.com`
4. **Cloud Store ID:** Enter a **unique slug per outlet** (e.g., `chatka-chai`, `royal-food`). Never reuse the same ID across two different outlets.
5. **Cloud Sync Secret:** Enter the exact shared secret configured on your cPanel relay server.
6. Click **Save** and press **Sync Cloud**.

### B. On cPanel (`cpanel-qr-relay/`)

- Deploy the `cpanel-qr-relay/` folder (`server.cjs` + `public/`).
- After any backend/frontend update, re-upload `server.cjs` and `public/` and **Restart** the Node.js application in cPanel.
- Verify Node syntax anytime before deploying:
  ```sh
  node -c cpanel-qr-relay/server.cjs
  ```

---

## 6. Anti-Fake QR Security & PIN System

Configure in **Settings → Payment Methods & QR Ordering** OR **Cloud Ordering (`/tables`) → QR Security**:

1. **Location-Type Wise PIN Toggles:**
   - **Dine-In Tables:** ON/OFF + rotation schedule (`Manual`, `After Every Order`, `Daily`, `Weekly`, `Monthly`).
   - **Hotel Rooms:** Independent ON/OFF toggle.
   - **Offices / Cabins:** Independent ON/OFF toggle.
2. **Room & Office Standee PIN Mode:**
   - **Fixed Standee PIN (Recommended):** PIN stays fixed to match printed QR standees (never rotates per order). Use the 1-click rotate icon (`🔄`) if misused.
   - **Monthly:** Auto-rotates every 30 days.
3. **Per-Card Quick Controls (`/tables`):**
   - Click **`PIN: xxxx`** on any card to enter a custom **4–8 digit Fixed PIN**.
   - Click **`Fixed` / `Auto`** pill to lock/unlock auto-rotation for that specific location.
   - Click **`🔄`** to generate a random new PIN immediately.
4. **Device Blocking & 3-Min Auto-Cancel:**
   - Suspicious devices can be blocked (`Unblock` list lives in QR Security & Settings).
   - Unaccepted pending QR orders auto-cancel after **3 minutes** with reason: `Auto-cancelled: 3-minute acceptance time limit exceeded`.

---

## 7. Kitchen Display System (KDS) & Customer Display

### Kitchen Display (`:3002`)

1. Connect the **Kitchen Tablet / TV** to the **same Wi-Fi** as the POS PC.
2. Open **KDS** inside FoodNex and click **`KDS URL (:3002)`** to copy the LAN URL (e.g., `http://192.168.1.5:3002`).
3. Open that URL in the Kitchen Tablet browser and sign in with a Chef / Manager / Owner account.
4. **Offline-First & Real-Time:** Uses local WebSocket (`ws://<POS-IP>:3002`) so it works with **0ms delay even without internet**.
5. **QR Tags on Cards:** Displays **`QR • Dine-In`**, **`QR • Room`**, or **`QR • Office`**, floor name, prep time (`15m`), and guest notes (`QR Guest: Name | notes`).
6. **Status Updates Sync to Customer:** Tapping **`Preparing` → `Ready` → `Served`** on KDS immediately pushes updates to local LAN and cPanel Cloud QR phones.
7. **`Clear Old` Button:** Click **`Clear Old`** in the KDS header to clear already-paid and stale (`>24h`, or `>2h` served) orders from the board in one click.

> **Why LAN (`:3002`) instead of a public domain for KDS?** Kitchen screens stay inside the building on the same Wi-Fi. Running KDS locally guarantees instant updates, zero internet dependency, and keeps kitchen controls private.

### Customer Display (`:3001/customer-display/`)

- Open `http://<POS-PC-IP>:3001/customer-display/` on your counter TV/tablet.
- Shows **`PREPARING`** and **`READY FOR PICKUP`** orders for both **Takeaway** and **Dine-In / QR** orders by default, plus the live **UPI Payment QR** when checking out.

---

## 8. WhatsApp Integration & Human-Like Safe Campaigns

1. Open **WhatsApp** in the sidebar and link your business number by scanning the QR code.
2. **Direct 1-to-1 Bills & Day-End Owner Summary** work immediately.
3. **Human-Like Safe Background Campaigns (`Marketing`):**
   - Click **Select Opted-In** → **WhatsApp Safe Campaign**.
   - Use **`{{name}}`** to personalize every message (templates included).
   - Built-in anti-ban safety:
     - **18–42s random delay** between each message.
     - **60–90s break every 10 messages**.
     - **Max 50 opted-in guests** per batch.
     - Runs in the **background** (switch tabs freely) with a **live progress bar**, countdown, counters (**Sent / Failed / Skipped / Remaining**), and **Stop Campaign** button.
     - Auto-pauses if WhatsApp disconnects.

---

## 9. Troubleshooting Quick Reference

| Issue | Fix |
| --- | --- |
| **Cloud Ordering missing from sidebar** | Go to **Settings → General → Tables Required → `Yes` → Save**. |
| **QR scan says "Table Ordering Unavailable"** | On cPanel, ensure `cpanel-qr-relay/server.cjs` and `public/` are updated, Node app is restarted, and `qr_cloud_store_id` matches the synced store. |
| **KDS / Customer Display not opening on tablet/TV** | Confirm both devices are on the **same Wi-Fi** and Windows Firewall allows ports `3001` & `3002` on **Private Networks**. |
| **Old/paid orders stuck on KDS** | Click **`Clear Old`** in the KDS header (clears both order and pending item statuses for paid/stale orders). |
| **Port already in use (`EADDRINUSE`)** | Close duplicate FoodNex instances or run `npm run clean` (in dev mode). |
| **Same Office QR shows someone else's order** | Ensure you are on the latest build (`f4f6e0f7+`) and cPanel `server.cjs` is updated — orders, timers, and history are strictly isolated per `device_id`. |
| **Local PC smoke test after setup** | Place 1 test QR order over **4G/5G** → verify POS Accept popup → verify KDS `QR • Dine-In` tag → mark `Preparing` → verify Customer Display & customer phone update live. |
