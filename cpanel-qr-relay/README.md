# FoodNex Live Cloud QR Relay (cPanel)

This lightweight Node.js app lets restaurant guests scan table QR codes using **4G/5G mobile data** (no cafe Wi-Fi needed) and sends orders back to the cafe's local FoodNex POS.

## Setup on cPanel

1. Create a subdomain in cPanel (e.g. `menu.vayunexsolution.com`).
2. Upload the contents of `cpanel-qr-relay/` into `/home/youruser/cafenex-qr-relay/`.
3. Copy your built `frontend/out/` folder into `/home/youruser/cafenex-qr-relay/public/` so `/qr-order/` is served directly.
4. In **cPanel -> Setup Node.js App**:
   - **Node.js version:** 22.x
   - **Application root:** `cafenex-qr-relay`
   - **Application startup file:** `server.cjs`
   - **Environment variable (optional):** `QR_CLOUD_SYNC_SECRET=your-secret`
5. Click **Run NPM Install** and **Start App**.
6. In the FoodNex POS desktop app -> **Settings -> Payments -> Live Cloud QR Menu**:
   - **Public Cloud QR URL:** `https://menu.vayunexsolution.com`
   - **Restaurant / Store ID:** `cafe-1` (unique per restaurant)
   - **Cloud Sync Secret:** same secret as above
   - Click **Save** and **Sync Live Menu to Cloud Now**!
