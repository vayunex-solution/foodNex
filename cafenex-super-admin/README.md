# FoodNex Super Admin Panel (cPanel Node.js + MySQL)

Manage all FoodNex client outlets, license keys, expiration dates, and live sales telemetry.

## cPanel Deployment

1. Create a MySQL database & user in **cPanel -> MySQL Databases**.
2. Upload `cafenex-super-admin/` to `/home/youruser/cafenex-super-admin/`.
3. In **cPanel -> Setup Node.js App -> Create Application**:
   - **Node.js version:** 22.x
   - **Application root:** `cafenex-super-admin`
   - **Application startup file:** `server.cjs`
4. Add Environment Variables:
   - `MYSQL_HOST=localhost`
   - `MYSQL_DATABASE=your_cpanel_db`
   - `MYSQL_USER=your_cpanel_user`
   - `MYSQL_PASSWORD=your_cpanel_pass`
   - `ADMIN_EMAIL=admin@vayunexsolution.com`
   - `ADMIN_PASSWORD=your-strong-password`
   - `JWT_SECRET=your-random-jwt-secret`
5. Click **Run NPM Install** and **Start App**.
