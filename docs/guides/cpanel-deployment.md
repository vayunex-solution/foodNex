# cPanel & Node.js Web Hosting Deployment Guide

CafeNex can run as a standalone Node.js web application on cPanel hosting (or any Linux VPS) without Electron. The Express backend serves both the API and the pre-built static frontend on a single HTTP port (`PORT`, defaulting to `3001`).

## Prerequisites

- **Node.js 22 or later** enabled in cPanel (**Setup Node.js App** / CloudLinux Node.js Selector)
- **cPanel File Manager** or **SSH / Git** access
- Sufficient disk space (at least 500 MB free for dependencies and SQLite database backups)

> **SQLite vs MySQL:** CafeNex uses embedded SQLite (`better-sqlite3`) stored in `FLO_DEV_USER_DATA/flo.db`. No external MySQL server configuration is required on cPanel, and all backups/restores work identically to the desktop app.

## Step 1: Build Locally (Recommended)

Shared cPanel accounts often have limited RAM for Next.js static builds. Build the backend and frontend on your local machine first:

```sh
npm run build
npm run build:frontend
```

This generates `dist/` (compiled backend) and `frontend/out/` (static web UI).

## Step 2: Upload to cPanel

Upload the project (or deploy via Git) into a directory outside `public_html`, such as `/home/youruser/cafenex`:

Required folders and files:

- `dist/`
- `frontend/out/`
- `assets/`
- `package.json` and `package-lock.json`
- `start-server.cjs`
- `.env` (copied from `.env.example`)

## Step 3: Install Production Dependencies

In cPanel Terminal or SSH inside `/home/youruser/cafenex`:

```sh
npm ci --omit=dev
```

## Step 4: Configure Environment Variables

Copy `.env.example` to `.env` and adjust the values:

```sh
NODE_ENV=production
PORT=3001
FLO_DEV_USER_DATA=/home/youruser/cafenex-data
```

## Step 5: Set Up Node.js App in cPanel

1. Open **cPanel -> Setup Node.js App -> Create Application**.
2. **Node.js version:** Select **22.x** (or latest 22+ available).
3. **Application mode:** `Production`.
4. **Application root:** `cafenex` (or your folder path).
5. **Application URL:** Choose your domain or subdomain (for example, `pos.vayunexsolution.com`).
6. **Application startup file:** `start-server.cjs`.
7. Add any custom environment variables (such as `FLO_DEV_USER_DATA`) in the cPanel UI if not using `.env`.
8. Click **Create** and then **Start App**.

## Step 6: First Run & Domain Access

Open your configured domain (for example, `https://pos.vayunexsolution.com`) in a browser:

- Complete the 6-step Setup Wizard (Store Info, Regional Settings, Owner Account).
- Guest QR ordering (`/qr-order/`), Staff Attendance (`/attendance/`), Customer Display (`/customer-display/`), and Legal Pages (`/about/`, `/privacy-policy/`, `/terms/`) are all served from the same domain.

## Keeping the App Running & Backups

- cPanel's Phusion Passenger automatically manages and restarts `start-server.cjs`.
- SQLite data is stored in `FLO_DEV_USER_DATA`. Back up that folder regularly or download backups from **Settings -> Database**.
