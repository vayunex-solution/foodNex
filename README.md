# FoodNex — Offline-First Restaurant, Cafe & Hotel POS Ecosystem

> **Built by Vayunex Solution** · **Version:** `3.14.12` · **Runtime:** Node.js `>=22`, Electron, Next.js 16, React 19, Express 5, SQLite (`better-sqlite3`)

FoodNex is an **offline-first Electron desktop Point-of-Sale (POS)** and **multi-surface SaaS ecosystem** for cafes, restaurants, cloud kitchens, and hotels. Core billing, KOT/KDS, ESC/POS thermal printing, inventory, and SQLite persistence work 100% offline on the local machine, while optional cloud services handle SaaS licensing, 4G/5G QR table/room ordering, lead capture, and WhatsApp/Google Drive integrations.

This `README.md` is the **single onboarding reference** for any new developer or AI agent joining the repository.

---

## 1. Ecosystem Architecture (4 Interconnected Apps)

| Component | Folder | Live / Local Endpoint | Purpose |
| --- | --- | --- | --- |
| **Desktop POS** | `main/` + `frontend/` + `shared/` | Express `:3001`, KDS `:3002`, Server App `:3003` | Electron desktop app, SQLite DB, billing, thermal printing, KDS, inventory, WhatsApp, licensing client |
| **Super Admin & License Server** | `cafenex-super-admin/` | `https://foodnex-adminx.vayunexsolution.com` | B2B SaaS console: outlet licenses, 7-day trial provisioning, plan/feature matrix, leads, downloads, invoices, broadcasts |
| **Marketing & Download Website** | `cafenex-website/` | `https://foodnex.vayunexsolution.com` (dev `:3010`) | Public landing page, pricing/plan matrix, Google Sign-In / form-gated installer download, SEO (`sitemap.xml`, `robots.txt`) |
| **Cloud QR Ordering Relay** | `cpanel-qr-relay/` | cPanel Node.js + `public/` static export | 4G/5G customer QR menu & table/room ordering relay synced with local POS (`main/services/qr-cloud-sync.ts`) |

### End-to-End SaaS & Licensing Flow

```text
[cafenex-website (/download)]
   │  Lead form / Google Sign-In
   ▼
[cafenex-super-admin] ──► POST /api/public/download-track (captures lead + IP + email)
   │
   │  User installs release/foodnex-3.14.12-win-x64.exe & completes /setup
   ▼
[Desktop POS (main/services/license-sync.ts)]
   │  POST /api/public/trial/start ──► Issues CNX-XXXX-XXXX-XXXX + 7-day trial + machine_id bind
   │  Polls every 30s: GET /api/license/status?live=1 ──► POST /api/license/verify
   ▼
[frontend AuthGuard.tsx + Sidebar.tsx]
   ├─ Status active/trial ──► Shows live plan badge (TRIAL · Xd / STARTER / PRO / ENTERPRISE)
   ├─ Plan feature toggles ──► Gates WhatsApp, Marketing, Inventory, KDS, QR Ordering, Rooms, AI Menu
   └─ Status suspended / expired / device_mismatch ──► Full-screen lock (z-[9999]) until key/status restored
```

---

## 2. Git Remotes, Branches & Deployment

| Remote | URL | Purpose |
| --- | --- | --- |
| **`foodnex`** (Primary) | `https://github.com/vayunex-solution/foodNex.git` | **Active FoodNex / Vayunex Solution repository** (`main` branch) |
| **`origin`** (Upstream) | `https://github.com/FreeOpenSourcePOS/FloCafe` | Original upstream reference |

### Git Rules

- Always push FoodNex changes to **`foodnex main`**:

  ```sh
  git push foodnex main
  ```

- Use **Conventional Commits** (`feat:`, `fix:`, `refactor:`, `test:`, `docs:`, `ci:`, `chore:`).
- Never commit `.env` files, OAuth `client_secret*.json`, API keys, customer SQLite databases, backups, or private tokens.
- When `frontend/` changes affect static assets served by `cpanel-qr-relay/`, sync `frontend/out` -> `cpanel-qr-relay/public` before committing.
- When `cafenex-website/` changes, rebuild `cafenex-website/out/` (`cd cafenex-website && npx next build --webpack`) so cPanel static hosting serves the updated build.

---

## 3. Repository Layout

```text
cafe-crm/
├── AGENTS.md                 # Mandatory agent rules, invariants & verification table
├── DOCUMENTATION.md          # Canonical docs policy
├── package.json              # Root scripts, Electron Builder config, publisher metadata
├── dev-server.js             # Starts backend-only servers (:3001, :3002, :3003)
├── kill-ports.js             # Frees ports 3001, 3002, 3003
├── main/                     # Electron main process + Express backend (TypeScript -> dist/)
│   ├── index.ts              # Electron lifecycle, window management, IPC handlers
│   ├── server.ts             # Primary Express API (:3001)
│   ├── kds-server.ts         # Standalone Kitchen Display server (:3002)
│   ├── server-app.ts         # LAN Waiter / Server companion app (:3003)
│   ├── db.ts                 # SQLite (better-sqlite3) connection & schema migrations
│   ├── routes/               # REST API route modules (orders, products, license, staff, etc.)
│   └── services/             # Business logic (license-sync, qr-cloud-sync, receipt, tax, whatsapp, etc.)
├── frontend/                 # Next.js 16 + React 19 + Zustand + Tailwind UI
│   ├── src/app/              # App Router pages (/pos, /orders, /dashboard, /kds, /setup, etc.)
│   ├── src/components/       # UI components (AuthGuard.tsx, Sidebar.tsx, StatusBar.tsx, etc.)
│   └── playwright.config.ts  # Browser E2E test config (must run from frontend/ or via root script)
├── shared/                   # Shared TypeScript types, permissions & constants
├── cafenex-super-admin/      # Super Admin Panel + License Server (Express 5 + MySQL / JSON fallback)
│   ├── server.cjs            # All /api/license/*, /api/public/*, /api/admin/* endpoints
│   └── public/index.html     # Single-page Admin Console (KPIs, Licenses, Plans, Leads, Invoices)
├── cafenex-website/          # Public Marketing & Download Portal (Next.js static export -> out/)
│   ├── src/app/              # /, /download, /privacy-policy, /terms, sitemap.ts, robots.ts
│   └── public/               # Static assets, llms.txt, Google verification HTML, icons
├── cpanel-qr-relay/          # cPanel Node.js Cloud QR Menu & Ordering Relay + synced frontend/out
├── tests/                    # Unit, integration, contract & release test suites
├── scripts/                  # Build, i18n, audit, docs-check & packaging helper scripts
├── docs/                     # Canonical architecture & reference documentation
└── release/                  # Packaged installers (e.g. foodnex-3.14.12-win-x64.exe)
```

---

## 4. Core Architectural Invariants (Read Before Coding)

Full details live in [AGENTS.md](AGENTS.md) and [docs/reference/product-invariants.md](docs/reference/product-invariants.md):

1. **Offline-First POS:** Core POS (orders, billing, KDS, thermal printing) must work with zero internet. Optional cloud features must degrade gracefully offline.
2. **Desktop Static Export Boundary:** With `NEXT_BUILD_MODE=desktop`, `frontend/` exports static HTML/CSS/JS (`output: 'export'`). Never add Next.js API routes or server-side runtime dependencies for desktop features — put all backend logic in `main/` (`:3001`) or Electron IPC.
3. **Backend Authority:** Payment totals, taxes, discounts, and license enforcement are backend-authoritative.
4. **Orders Are Never Ownership-Gated:** Any staff role with order access can view/act on any order regardless of `order.user_id`. Accountability uses audit logs, never hiding orders from staff.
5. **Data Safety & Recovery:** Never drop/truncate customer SQLite DBs in migrations. Backup restore prioritizes restoring valid store state with forward migrations and session invalidation.
6. **Tests Must Fail Loudly:** Use `assert*OrThrow` helpers from `tests/helpers/test-setup.ts` and register every new test in `package.json` (`npm run test:script-coverage`).

---

## 5. Ports & Local Servers

| Port | Service | Started By |
| --- | --- | --- |
| `3000` | Next.js Frontend Dev Server | `npm run dev:frontend` |
| `3001` | Primary POS Express API | `node dev-server.js` / Electron |
| `3002` | Standalone KDS Server | `node dev-server.js` / Electron |
| `3003` | Companion Server App (LAN) | `node dev-server.js` / Electron |
| `3010` | Marketing Website (`cafenex-website`) | `npm --prefix cafenex-website run dev` |
| `3020` / env `PORT` | Super Admin Server (`cafenex-super-admin`) | `npm --prefix cafenex-super-admin start` |

If ports `3001`, `3002`, or `3003` are stuck (`EADDRINUSE`), run:

```sh
npm run clean
```

---

## 6. Essential Commands

**Prerequisite:** **Node.js 22 or later** (`node -v`).

### Development

```sh
npm run clean                 # Kill processes on ports 3001, 3002, 3003
npm run dev                   # Full Electron desktop app (cleans ports, builds frontend & backend)
node dev-server.js            # Backend servers only (:3001, :3002, :3003)
npm run dev:frontend          # Frontend Next.js dev server (:3000)
```

### Linting, Audits & Verification

```sh
npm run lint                  # Lint backend (main/, shared/) + frontend (oxlint)
npm run build                 # Compile TypeScript backend -> dist/
npm run build:frontend        # Build & static-export Next.js frontend -> frontend/out/
npm test                      # Full backend/integration/release test suite
npm run test:e2e:browser      # Playwright E2E tests (runs from frontend/)
npm run i18n:check            # Validate translation keys
npm run docs:check            # Markdown lint, relative links & doc policy check
npm run audit:db              # Database schema/migration audit
```

### Packaging Windows Installer (`.exe`)

```sh
npm run build
npm run build:frontend
npx electron-builder --win --config.npmRebuild=false
# Output: release/foodnex-3.14.12-win-x64.exe
```

> **Publisher metadata** in `package.json`: `author.name`, `build.appx.publisherDisplayName`, and `build.copyright` are set to `Vayunex Solution`. Note: Windows SmartScreen still displays "Unknown publisher" unless a paid Authenticode code-signing certificate is configured.

### Website (`cafenex-website/`)

```sh
cd cafenex-website
npm run dev                   # Local dev on :3010
npx next build --webpack      # Production static export -> cafenex-website/out/
```

### Super Admin (`cafenex-super-admin/`)

```sh
npm --prefix cafenex-super-admin start
```

Key Super Admin capabilities in `cafenex-super-admin/server.cjs` & `public/index.html`:

- **Licenses Table:** Search/filter outlets, inline **Plan dropdown** (`TRIAL`, `STARTER`, `PRO`, `ENTERPRISE`), 1-click **`Make Pro`** (upgrades Trial -> Pro + Active + `+30d`), `Activate` / `Suspend`, `+30d`, `Reset PC` (clears `machine_id`).
- **Dynamic Plans & Feature Matrix:** Configure monthly price, `max_terminals`, and module toggles (`qr_ordering`, `rooms`, `whatsapp`, `marketing`, `ai_menu`, `kds`, `inventory`).
- **Leads & Downloads:** Captures `/download` form & Google Sign-In leads, tracks IP/email/platform, and supports 1-click trial provisioning.

---

## 7. Environment Variables (Reference Only)

Never commit actual values or `.env` files.

### Desktop POS (`main/`)

- `LICENSE_SERVER_URL` — Overrides `DEFAULT_LICENSE_SERVER_URL` (`https://foodnex-adminx.vayunexsolution.com`)
- `NEXT_BUILD_MODE` — Set to `desktop` for static Electron export
- `KDS_PORT` — Optional override for KDS port (default `3002`)

### Super Admin (`cafenex-super-admin/`)

- `PORT` — Server port
- `ADMIN_JWT_SECRET` — Secret for Super Admin JWT sessions
- `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` — Enables MySQL persistence on cPanel (falls back to local JSON file in `cafenex-super-admin/data/` when unset)
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` — Optional email delivery via `nodemailer`

### Website (`cafenex-website/`)

- `NEXT_PUBLIC_GOOGLE_CLIENT_ID` — Google OAuth Web Client ID for "Continue with Google" on `/download`
- `NEXT_PUBLIC_SUPER_ADMIN_URL` — Super Admin API base URL for lead/download tracking

---

## 8. Quick Onboarding Checklist for New AI Agents & Developers

1. Read [AGENTS.md](AGENTS.md) and [docs/README.md](docs/README.md) first.
2. Check which app your task touches: Desktop POS (`main/` + `frontend/`), Super Admin (`cafenex-super-admin/`), Website (`cafenex-website/`), or QR Relay (`cpanel-qr-relay/`).
3. Run `npm run lint` and the relevant build/test command from [AGENTS.md](AGENTS.md) before reporting completion.
4. Never commit secrets, never bypass security/licensing checks, and only push to `foodnex main` when explicitly authorized.
