/**
 * Feature Integration Test: UPI Dynamic QR, Staff Attendance, and QR Self-Ordering
 *
 * Usage: tsx --tsconfig tests/tsconfig.json -r ./tests/register-tsx.cjs tests/upi-attendance-qr-order.test.ts
 */

const Module = require('module');
const originalLoad = Module._load;
const fs = require('fs');
const os = require('os');
const path = require('path');
const testDir = fs.mkdtempSync(path.join(os.tmpdir(), 'flo-upi-att-qr-'));
Module._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === 'electron') {
    return { app: { isPackaged: true, getPath: () => testDir, getVersion: () => 'test' } };
  }
  return originalLoad.apply(this, arguments as any);
};

const express = require('express');
const request = require('supertest');
const {
  initTestDb,
  seedOwnerUser,
  seedManagerUser,
  seedCategory,
  seedProduct,
  assertOrThrow,
  assertEqualOrThrow,
  closeDatabase,
} = require('./helpers/test-setup');

const { requireAuth } = require('../main/server');
const { settingsRoutes } = require('../main/routes/settings');
const { posInfoRoutes } = require('../main/routes/pos-info');
const { customerDisplayFeedRoutes } = require('../main/routes/customer-display-feed');
const { attendanceRoutes } = require('../main/routes/attendance');
const { tableRoutes } = require('../main/routes/tables');
const { qrOrderRoutes } = require('../main/routes/qr-order');
const { appendUpiQrBeforeCut } = require('../main/printers/thermal');
const { isValidUpiVpa, buildUpiUri } = require('../shared/upi');

async function main() {
  console.log('Integration Test: UPI QR + Staff Attendance + QR Self-Ordering');
  console.log('='.repeat(64));

  const db = initTestDb();
  const owner = seedOwnerUser(db);
  const manager = seedManagerUser(db);
  seedCategory(db, 'cat-qr', 'Coffee');
  seedProduct(db, 'prod-latte', 'cat-qr', 'Iced Latte', 150, {
    track_inventory: true,
    stock_quantity: 10,
  });

  const app = express();
  app.use(express.json());
  app.use(requireAuth);
  app.use('/api/settings', settingsRoutes);
  app.use('/api/pos-info', posInfoRoutes);
  app.use('/api/customer-display', customerDisplayFeedRoutes);
  app.use('/api/attendance', attendanceRoutes);
  app.use('/api/tables', tableRoutes);
  app.use('/api/public/qr-order', qrOrderRoutes);
  app.use((err: any, _req: any, res: any, _next: any) => {
    console.error('[TestExpressError]', err);
    res.status(500).json({ error: String(err?.message || err) });
  });

  try {
    // ── 1. Shared UPI helper & Settings ───────────────────────────────────────
    assertOrThrow(isValidUpiVpa('vayunex.cafe@okicici'), 'valid UPI VPA accepted');
    assertOrThrow(!isValidUpiVpa('invalid-vpa'), 'invalid UPI VPA rejected');
    const builtUri = buildUpiUri({
      vpa: 'vayunex.cafe@okicici',
      payeeName: 'Vayunex Cafe',
      amount: 150.5,
      currency: 'INR',
      orderNumber: 'ORD-101',
    });
    assertOrThrow(
      Boolean(builtUri && builtUri.startsWith('upi://pay?') && builtUri.includes('am=150.50')),
      'buildUpiUri produces valid UPI intent URI',
    );
    assertEqualOrThrow(
      buildUpiUri({ vpa: '', payeeName: 'Store', amount: 100 }),
      null,
      'buildUpiUri returns null without VPA',
    );

    const setVpa = await request(app)
      .put('/api/settings/upi_vpa')
      .set(owner.authHeader)
      .send({ value: 'vayunex@ybl' });
    assertEqualOrThrow(setVpa.status, 200, 'save upi_vpa succeeds');

    const badVpa = await request(app)
      .put('/api/settings/upi_vpa')
      .set(owner.authHeader)
      .send({ value: 'not-a-vpa' });
    assertEqualOrThrow(badVpa.status, 400, 'invalid upi_vpa rejected with 400');

    await request(app)
      .put('/api/settings/upi_payee_name')
      .set(owner.authHeader)
      .send({ value: 'Vayunex Coffee' });

    const qrRes = await request(app)
      .get('/api/pos-info/upi-qr?amount=245&orderNumber=ORD-101')
      .set(owner.authHeader);
    assertEqualOrThrow(qrRes.status, 200, 'GET /api/pos-info/upi-qr returns 200');
    assertEqualOrThrow(qrRes.body.enabled, true, 'UPI QR enabled');
    assertOrThrow(
      typeof qrRes.body.qr_data_url === 'string' && qrRes.body.qr_data_url.startsWith('data:image/png'),
      'pos-info upi-qr returns PNG QR data URL',
    );

    // ── 2. Customer Display Active UPI + Thermal Receipt QR ──────────────────
    const tokenRes = await request(app)
      .post('/api/settings/customer-display/tokens')
      .set(owner.authHeader)
      .send({ label: 'Front Counter' });
    assertEqualOrThrow(tokenRes.status, 201, 'customer display token minted');
    const pairedToken = tokenRes.body.token;

    const pushUpi = await request(app)
      .post('/api/customer-display/active-upi')
      .set(owner.authHeader)
      .send({ amount: 245, order_number: 'ORD-101' });
    assertEqualOrThrow(pushUpi.status, 200, 'POST active-upi succeeds');

    const unauthActive = await request(app).get('/api/customer-display/active-upi');
    assertEqualOrThrow(unauthActive.status, 401, 'active-upi requires staff JWT or paired token');

    const pairedActive = await request(app)
      .get('/api/customer-display/active-upi')
      .set('Authorization', `Bearer ${pairedToken}`);
    assertEqualOrThrow(pairedActive.status, 200, 'paired token can read active-upi');
    assertEqualOrThrow(pairedActive.body.active_upi.amount, 245, 'active-upi amount matches');

    const clearUpi = await request(app)
      .delete('/api/customer-display/active-upi')
      .set(owner.authHeader);
    assertEqualOrThrow(clearUpi.status, 200, 'DELETE active-upi succeeds');

    const afterClear = await request(app)
      .get('/api/customer-display/active-upi')
      .set(owner.authHeader);
    assertEqualOrThrow(afterClear.body.active_upi, null, 'active-upi cleared cleanly');

    const sampleCut = Buffer.concat([Buffer.from('TOTAL 245.00\n'), Buffer.from([0x1d, 0x56, 0x42, 0x00])]);
    const unchangedDisabled = appendUpiQrBeforeCut(sampleCut, { order_number: 'ORD-1' }, { total: 245, status: 'pending' });
    assertEqualOrThrow(
      unchangedDisabled.equals(sampleCut),
      true,
      'receipt unchanged when upi_print_on_receipt is false',
    );

    await request(app)
      .put('/api/settings/upi_print_on_receipt')
      .set(owner.authHeader)
      .send({ value: 'true' });
    const withQr = appendUpiQrBeforeCut(sampleCut, { order_number: 'ORD-1' }, { total: 245, status: 'pending' });
    assertOrThrow(withQr.length > sampleCut.length, 'receipt appends ESC/POS UPI QR when enabled & unpaid');
    assertOrThrow(withQr.includes(Buffer.from([0x1d, 0x28, 0x6b])), 'receipt contains ESC/POS QR command bytes');
    const paidUnchanged = appendUpiQrBeforeCut(sampleCut, { order_number: 'ORD-1' }, { total: 245, status: 'paid' });
    assertEqualOrThrow(paidUnchanged.equals(sampleCut), true, 'paid receipt skips unpaid UPI QR');

    // ── 3. Staff Attendance ───────────────────────────────────────────────────
    const cin1 = await request(app)
      .post('/api/attendance/clock-in')
      .set(owner.authHeader)
      .send({ notes: 'Opening shift' });
    assertEqualOrThrow(cin1.status, 201, 'staff clock-in returns 201');
    const shiftId = cin1.body.record.id;

    const cinDup = await request(app)
      .post('/api/attendance/clock-in')
      .set(owner.authHeader)
      .send({});
    assertEqualOrThrow(cinDup.status, 409, 'duplicate clock-in returns 409');

    const cout1 = await request(app)
      .post('/api/attendance/clock-out')
      .set(owner.authHeader)
      .send({ break_minutes: 10, notes: 'Closing' });
    assertEqualOrThrow(cout1.status, 200, 'staff clock-out returns 200');
    assertEqualOrThrow(cout1.body.record.status, 'clocked_out', 'shift marked clocked_out');

    const pinIn = await request(app)
      .post('/api/attendance/pin-clock')
      .set(owner.authHeader)
      .send({ pin: '1234' });
    assertEqualOrThrow(pinIn.status, 200, 'PIN punch clock-in succeeds');
    assertEqualOrThrow(pinIn.body.action, 'clocked_in', 'PIN punch toggled clocked_in');

    const pinOut = await request(app)
      .post('/api/attendance/pin-clock')
      .set(owner.authHeader)
      .send({ pin: '1234', break_minutes: 5 });
    assertEqualOrThrow(pinOut.status, 200, 'PIN punch clock-out succeeds');
    assertEqualOrThrow(pinOut.body.action, 'clocked_out', 'PIN punch toggled clocked_out');

    const badPin = await request(app)
      .post('/api/attendance/pin-clock')
      .set(owner.authHeader)
      .send({ pin: '9999' });
    assertEqualOrThrow(badPin.status, 401, 'invalid PIN rejected with 401');

    const teamRes = await request(app)
      .get('/api/attendance')
      .set(manager.authHeader);
    assertEqualOrThrow(teamRes.status, 200, 'GET /api/attendance returns 200');
    assertOrThrow(teamRes.body.records.length >= 2, 'team attendance includes recorded shifts');

    const patchRes = await request(app)
      .patch(`/api/attendance/${shiftId}`)
      .set(manager.authHeader)
      .send({ break_minutes: 15, notes: 'Adjusted break' });
    assertEqualOrThrow(patchRes.status, 200, 'manager attendance adjustment succeeds');
    assertEqualOrThrow(patchRes.body.record.break_minutes, 15, 'updated break_minutes persisted');

    // ── 4. Table QR & Self-Ordering Portal ────────────────────────────────────
    const createTable = await request(app)
      .post('/api/tables')
      .set(owner.authHeader)
      .send({ number: 'T1', capacity: 4 });
    assertEqualOrThrow(createTable.status, 201, 'table created with 201');
    const tableId = createTable.body.table.id;
    const oldToken = createTable.body.table.qr_token;
    assertOrThrow(typeof oldToken === 'string' && oldToken.length >= 8, 'table has initial qr_token');

    const tableQr = await request(app)
      .get(`/api/tables/${tableId}/qr`)
      .set(owner.authHeader);
    assertEqualOrThrow(tableQr.status, 200, 'GET /api/tables/:id/qr succeeds');
    assertOrThrow(tableQr.body.qr_url.includes('/qr-order/?t='), 'qr_url targets static /qr-order/?t= path');

    const publicMenu = await request(app).get(`/api/public/qr-order/${oldToken}`);
    assertEqualOrThrow(publicMenu.status, 200, 'public QR menu loads without auth');
    assertEqualOrThrow(publicMenu.body.store.upi_enabled, true, 'public QR store indicates UPI enabled');
    assertEqualOrThrow(publicMenu.body.products.length, 1, 'menu returns active product');

    const idemKey = 'idem-qr-test-001';
    const placeOrder = await request(app)
      .post(`/api/public/qr-order/${oldToken}/orders`)
      .send({
        guest_name: 'Riya',
        idempotency_key: idemKey,
        items: [{ product_id: 'prod-latte', quantity: 2 }],
      });
    assertEqualOrThrow(placeOrder.status, 201, 'QR order submitted with 201');
    assertEqualOrThrow(placeOrder.body.order.order_source, 'qr_order', 'order_source tagged');
    assertEqualOrThrow(placeOrder.body.order.subtotal, 300, 'server computed authoritative subtotal');

    const replayOrder = await request(app)
      .post(`/api/public/qr-order/${oldToken}/orders`)
      .send({
        guest_name: 'Riya',
        idempotency_key: idemKey,
        items: [{ product_id: 'prod-latte', quantity: 2 }],
      });
    assertEqualOrThrow(replayOrder.status, 200, 'idempotent retry replays existing response (200)');
    assertEqualOrThrow(
      replayOrder.body.order.id,
      placeOrder.body.order.id,
      'idempotent replay returns same order ID',
    );

    const stockRow = db.prepare('SELECT stock_quantity FROM products WHERE id = ?').get('prod-latte') as {
      stock_quantity: number;
    };
    assertEqualOrThrow(stockRow.stock_quantity, 8, 'inventory deducted once (10 -> 8)');

    const statusRes = await request(app).get(`/api/public/qr-order/${oldToken}/status`);
    assertEqualOrThrow(statusRes.status, 200, 'public QR order status polls cleanly');
    assertEqualOrThrow(statusRes.body.table.status, 'occupied', 'table marked occupied after QR order');

    const rotateRes = await request(app)
      .post(`/api/tables/${tableId}/rotate-qr`)
      .set(owner.authHeader);
    assertEqualOrThrow(rotateRes.status, 200, 'rotate-qr returns 200');
    const newToken = rotateRes.body.qr_token;
    assertOrThrow(newToken && newToken !== oldToken, 'new QR token differs from old token');

    const oldTokenCheck = await request(app).get(`/api/public/qr-order/${oldToken}`);
    assertEqualOrThrow(oldTokenCheck.status, 404, 'rotated old QR token returns 404');

    const newTokenCheck = await request(app).get(`/api/public/qr-order/${newToken}`);
    assertEqualOrThrow(newTokenCheck.status, 200, 'new QR token works');

    await request(app)
      .put('/api/settings/qr_ordering_enabled')
      .set(owner.authHeader)
      .send({ value: 'false' });
    const disabledCheck = await request(app).get(`/api/public/qr-order/${newToken}`);
    assertEqualOrThrow(disabledCheck.status, 403, 'disabled QR ordering returns 403');

    console.log('\nAll UPI + Attendance + QR Order assertions passed.');
  } finally {
    closeDatabase();
    fs.rmSync(testDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('Test failed:', err);
  process.exit(1);
});
