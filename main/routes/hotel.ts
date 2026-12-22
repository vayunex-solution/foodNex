import crypto from 'node:crypto';
import { Router, Request, Response } from 'express';
import { getDatabase, getSettingValue, now } from '../db';
import { requireAnyPermission, requirePermission } from '../services/authorization';

const router = Router();

interface HotelRoomRow {
  id: string;
  room_number: string;
  floor: string | null;
  room_type: string | null;
  base_rate: number;
  hourly_rate: number;
  max_occupancy: number;
  status: 'available' | 'occupied' | 'dirty' | 'maintenance';
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface HotelStayRow {
  id: string;
  stay_number: string;
  room_id: string;
  room_number: string;
  guest_name: string;
  guest_phone: string;
  guest_email: string | null;
  id_proof_type: string | null;
  id_proof_number: string | null;
  company_gstin: string | null;
  adults: number;
  children: number;
  stay_type: 'night' | 'hourly';
  check_in_at: string;
  expected_check_out_at: string;
  actual_check_out_at: string | null;
  room_rate: number;
  nights_or_hours: number;
  gst_rate: number;
  tax_amount: number;
  discount_amount: number;
  advance_paid: number;
  payment_mode: string | null;
  status: 'reserved' | 'checked_in' | 'checked_out' | 'cancelled';
  notes: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

function getActorId(req: Request): string | null {
  return (req as { user?: { userId?: string } }).user?.userId ?? null;
}

function computeIndiaHotelGstRate(nightlyRate: number): number {
  if (!Number.isFinite(nightlyRate) || nightlyRate <= 0) return 0;
  return nightlyRate > 7500 ? 18 : 12;
}

function ensureRoomsSeeded(db: ReturnType<typeof getDatabase>): void {
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM hotel_rooms').get() as { cnt: number };
  if (existing.cnt > 0) return;

  try {
    const tableRooms = db
      .prepare(
        "SELECT id, table_number, COALESCE(capacity, 2) AS capacity FROM tables WHERE location_type = 'room' AND is_active = 1",
      )
      .all() as Array<{ id: string; table_number: string; capacity: number }>;

    if (tableRooms.length > 0) {
      const ts = now();
      const insert = db.prepare(`
        INSERT OR IGNORE INTO hotel_rooms (id, room_number, floor, room_type, base_rate, hourly_rate, max_occupancy, status, created_at, updated_at)
        VALUES (?, ?, '1st Floor', 'Deluxe', 1500, 600, ?, 'available', ?, ?)
      `);
      for (const tr of tableRooms) {
        insert.run(`hroom-${crypto.randomUUID().slice(0, 8)}`, tr.table_number, tr.capacity || 2, ts, ts);
      }
    }
  } catch {
    // tables schema may differ in isolated tests
  }
}

function computeFolioSummary(db: ReturnType<typeof getDatabase>, stay: HotelStayRow) {
  const roomSubtotal = Math.max(0, Number(stay.room_rate || 0) * Number(stay.nights_or_hours || 1));
  const gstRate = Number.isFinite(Number(stay.gst_rate))
    ? Number(stay.gst_rate)
    : computeIndiaHotelGstRate(Number(stay.room_rate || 0));
  const roomGst = Math.round(((roomSubtotal * gstRate) / 100) * 100) / 100;

  const extraCharges = db
    .prepare('SELECT * FROM hotel_folio_charges WHERE stay_id = ? ORDER BY created_at ASC')
    .all(stay.id) as Array<{
    id: string;
    stay_id: string;
    category: string;
    description: string;
    amount: number;
    gst_amount: number;
    order_id: string | null;
    created_at: string;
  }>;

  const extrasSubtotal = extraCharges.reduce((sum, c) => sum + Number(c.amount || 0), 0);
  const extrasGst = extraCharges.reduce((sum, c) => sum + Number(c.gst_amount || 0), 0);

  let posOrders: Array<{
    id: string;
    order_number: string;
    total: number;
    status: string;
    payment_status: string;
    created_at: string;
  }> = [];
  try {
    const endBound = stay.actual_check_out_at || now();
    posOrders = db
      .prepare(
        `SELECT o.id, o.order_number, o.total, o.status, COALESCE(o.payment_status, 'unpaid') AS payment_status, o.created_at
         FROM orders o
         LEFT JOIN tables t ON t.id = o.table_id
         WHERE o.status != 'cancelled'
           AND (t.table_number = ? OR o.table_id = ?)
           AND o.created_at >= ?
           AND o.created_at <= ?
         ORDER BY o.created_at ASC`,
      )
      .all(stay.room_number, stay.room_id, stay.check_in_at, endBound) as typeof posOrders;
  } catch {
    posOrders = [];
  }

  const posFoodTotal = posOrders.reduce((sum, o) => sum + Number(o.total || 0), 0);
  const posFoodUnpaid = posOrders
    .filter((o) => o.payment_status !== 'paid')
    .reduce((sum, o) => sum + Number(o.total || 0), 0);

  const discount = Number(stay.discount_amount || 0);
  const advancePaid = Number(stay.advance_paid || 0);
  const grandTotal = Math.max(
    0,
    Math.round((roomSubtotal + roomGst + extrasSubtotal + extrasGst + posFoodTotal - discount) * 100) / 100,
  );
  const paidAlready = advancePaid + (posFoodTotal - posFoodUnpaid);
  const balanceDue = Math.max(0, Math.round((grandTotal - paidAlready) * 100) / 100);

  return {
    stay,
    extra_charges: extraCharges,
    pos_orders: posOrders,
    breakdown: {
      room_subtotal: roomSubtotal,
      gst_rate: gstRate,
      room_gst: roomGst,
      extras_subtotal: extrasSubtotal,
      extras_gst: extrasGst,
      pos_food_total: posFoodTotal,
      pos_food_unpaid: posFoodUnpaid,
      discount,
      grand_total: grandTotal,
      advance_paid: advancePaid,
      balance_due: balanceDue,
    },
  };
}

router.get(
  '/rooms',
  requireAnyPermission('pos.use', 'tables.view', 'dashboard.view'),
  (_req: Request, res: Response) => {
    try {
      const db = getDatabase();
      ensureRoomsSeeded(db);

      const rooms = db
        .prepare('SELECT * FROM hotel_rooms ORDER BY floor ASC, room_number ASC')
        .all() as HotelRoomRow[];

      const activeStays = db
        .prepare("SELECT * FROM hotel_stays WHERE status IN ('checked_in', 'reserved') ORDER BY check_in_at DESC")
        .all() as HotelStayRow[];

      const stayByRoom = new Map<string, HotelStayRow>();
      for (const s of activeStays) {
        if (!stayByRoom.has(s.room_id) || s.status === 'checked_in') {
          stayByRoom.set(s.room_id, s);
        }
      }

      const todayPrefix = now().slice(0, 10);
      const todayRow = db
        .prepare(
          `SELECT COALESCE(SUM(advance_paid), 0) AS adv
           FROM hotel_stays
           WHERE substr(created_at, 1, 10) = ? AND status != 'cancelled'`,
        )
        .get(todayPrefix) as { adv?: number } | undefined;

      const enriched = rooms.map((r) => {
        const activeStay = stayByRoom.get(r.id) || null;
        return {
          ...r,
          active_stay: activeStay ? computeFolioSummary(db, activeStay) : null,
        };
      });

      const total = rooms.length;
      const occupied = rooms.filter((r) => r.status === 'occupied').length;
      const available = rooms.filter((r) => r.status === 'available').length;
      const dirty = rooms.filter((r) => r.status === 'dirty').length;
      const maintenance = rooms.filter((r) => r.status === 'maintenance').length;
      const reserved = activeStays.filter((s) => s.status === 'reserved').length;

      res.json({
        rooms: enriched,
        summary: {
          total_rooms: total,
          available,
          occupied,
          dirty,
          maintenance,
          reserved,
          occupancy_pct: total > 0 ? Math.round((occupied / total) * 100) : 0,
          today_revenue: Number(todayRow?.adv || 0),
        },
      });
    } catch (err) {
      console.error('[Hotel] GET /rooms error:', err);
      res.status(500).json({ error: 'Failed to load hotel rooms' });
    }
  },
);

router.post(
  '/rooms',
  requireAnyPermission('tables.manage', 'catalog.manage', 'settings.manage'),
  (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Partial<HotelRoomRow>;
      const roomNumber = String(body.room_number || '').trim();
      if (!roomNumber) return res.status(400).json({ error: 'Room number is required' });

      const db = getDatabase();
      const dup = db.prepare('SELECT id FROM hotel_rooms WHERE room_number = ?').get(roomNumber);
      if (dup) return res.status(409).json({ error: `Room ${roomNumber} already exists` });

      const id = `hroom-${crypto.randomUUID().slice(0, 8)}`;
      const ts = now();
      db.prepare(`
        INSERT INTO hotel_rooms (id, room_number, floor, room_type, base_rate, hourly_rate, max_occupancy, status, notes, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'available', ?, ?, ?)
      `).run(
        id,
        roomNumber,
        String(body.floor || '1st Floor').trim(),
        String(body.room_type || 'Deluxe').trim(),
        Math.max(0, Number(body.base_rate ?? 1500)),
        Math.max(0, Number(body.hourly_rate ?? 600)),
        Math.max(1, Number(body.max_occupancy ?? 2)),
        body.notes ? String(body.notes).trim() : null,
        ts,
        ts,
      );

      const room = db.prepare('SELECT * FROM hotel_rooms WHERE id = ?').get(id);
      res.status(201).json({ ok: true, room });
    } catch (err) {
      console.error('[Hotel] POST /rooms error:', err);
      res.status(500).json({ error: 'Failed to create room' });
    }
  },
);

router.patch(
  '/rooms/:id/status',
  requireAnyPermission('pos.use', 'tables.view', 'tables.manage'),
  (req: Request, res: Response) => {
    try {
      const status = String((req.body as { status?: string })?.status || '').trim();
      if (!['available', 'occupied', 'dirty', 'maintenance'].includes(status)) {
        return res.status(400).json({ error: 'Invalid room status' });
      }
      const db = getDatabase();
      const resUpdate = db
        .prepare('UPDATE hotel_rooms SET status = ?, updated_at = ? WHERE id = ?')
        .run(status, now(), req.params.id);
      if (resUpdate.changes === 0) return res.status(404).json({ error: 'Room not found' });
      res.json({ ok: true, status });
    } catch (err) {
      console.error('[Hotel] PATCH /rooms/:id/status error:', err);
      res.status(500).json({ error: 'Failed to update room status' });
    }
  },
);

router.delete(
  '/rooms/:id',
  requireAnyPermission('tables.manage', 'settings.manage'),
  (req: Request, res: Response) => {
    try {
      const db = getDatabase();
      const active = db
        .prepare("SELECT id FROM hotel_stays WHERE room_id = ? AND status = 'checked_in' LIMIT 1")
        .get(req.params.id);
      if (active) {
        return res.status(400).json({ error: 'Cannot delete a room with an active checked-in guest' });
      }
      db.prepare('DELETE FROM hotel_rooms WHERE id = ?').run(req.params.id);
      res.json({ ok: true });
    } catch (err) {
      console.error('[Hotel] DELETE /rooms/:id error:', err);
      res.status(500).json({ error: 'Failed to delete room' });
    }
  },
);

router.get(
  '/stays',
  requireAnyPermission('pos.use', 'orders.read', 'dashboard.view'),
  (req: Request, res: Response) => {
    try {
      const db = getDatabase();
      const status = String(req.query.status || 'all').trim();
      const q = String(req.query.q || '').trim().toLowerCase();

      const rows = (
        status !== 'all'
          ? db.prepare('SELECT * FROM hotel_stays WHERE status = ? ORDER BY created_at DESC LIMIT 200').all(status)
          : db.prepare('SELECT * FROM hotel_stays ORDER BY created_at DESC LIMIT 200').all()
      ) as HotelStayRow[];

      const filtered = q
        ? rows.filter(
            (r) =>
              r.guest_name.toLowerCase().includes(q) ||
              r.guest_phone.toLowerCase().includes(q) ||
              r.room_number.toLowerCase().includes(q) ||
              r.stay_number.toLowerCase().includes(q) ||
              (r.id_proof_number || '').toLowerCase().includes(q),
          )
        : rows;

      res.json({ stays: filtered.map((s) => computeFolioSummary(db, s)) });
    } catch (err) {
      console.error('[Hotel] GET /stays error:', err);
      res.status(500).json({ error: 'Failed to load stays' });
    }
  },
);

router.post(
  '/stays/check-in',
  requireAnyPermission('pos.use', 'orders.create'),
  (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const roomId = String(body.room_id || '').trim();
      const guestName = String(body.guest_name || '').trim();
      const guestPhone = String(body.guest_phone || '').trim();
      const mode = body.status === 'reserved' ? 'reserved' : 'checked_in';

      if (!roomId || !guestName || !guestPhone) {
        return res.status(400).json({ error: 'Room, guest name, and phone number are required' });
      }

      const db = getDatabase();
      const room = db.prepare('SELECT * FROM hotel_rooms WHERE id = ?').get(roomId) as HotelRoomRow | undefined;
      if (!room) return res.status(404).json({ error: 'Room not found' });

      if (mode === 'checked_in' && room.status === 'occupied') {
        return res.status(400).json({ error: `Room ${room.room_number} is already occupied` });
      }

      const stayType = body.stay_type === 'hourly' ? 'hourly' : 'night';
      const nightsOrHours = Math.max(1, Number(body.nights_or_hours ?? 1));
      const roomRate = Math.max(
        0,
        Number(body.room_rate ?? (stayType === 'hourly' ? room.hourly_rate : room.base_rate)),
      );
      const gstRate =
        body.gst_rate !== undefined && body.gst_rate !== null
          ? Math.max(0, Number(body.gst_rate))
          : computeIndiaHotelGstRate(roomRate);
      const taxAmount = Math.round(((roomRate * nightsOrHours * gstRate) / 100) * 100) / 100;
      const advancePaid = Math.max(0, Number(body.advance_paid ?? 0));

      const ts = now();
      const checkInAt = body.check_in_at ? String(body.check_in_at) : ts;
      const defaultOutMs =
        new Date(checkInAt).getTime() +
        (stayType === 'hourly' ? nightsOrHours * 3_600_000 : nightsOrHours * 86_400_000);
      const expectedCheckOutAt = body.expected_check_out_at
        ? String(body.expected_check_out_at)
        : new Date(defaultOutMs).toISOString();

      const id = `stay-${crypto.randomUUID().slice(0, 8)}`;
      const stayNumber = `HTL-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(100 + Math.random() * 900)}`;

      db.transaction(() => {
        db.prepare(`
          INSERT INTO hotel_stays (
            id, stay_number, room_id, room_number, guest_name, guest_phone, guest_email,
            id_proof_type, id_proof_number, company_gstin, adults, children, stay_type,
            check_in_at, expected_check_out_at, room_rate, nights_or_hours, gst_rate,
            tax_amount, discount_amount, advance_paid, payment_mode, status, notes,
            created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          id,
          stayNumber,
          room.id,
          room.room_number,
          guestName,
          guestPhone,
          body.guest_email ? String(body.guest_email).trim() : null,
          String(body.id_proof_type || 'Aadhaar').trim(),
          body.id_proof_number ? String(body.id_proof_number).trim() : null,
          body.company_gstin ? String(body.company_gstin).trim().toUpperCase() : null,
          Math.max(1, Number(body.adults ?? 1)),
          Math.max(0, Number(body.children ?? 0)),
          stayType,
          checkInAt,
          expectedCheckOutAt,
          roomRate,
          nightsOrHours,
          gstRate,
          taxAmount,
          advancePaid,
          String(body.payment_mode || 'cash').trim(),
          mode,
          body.notes ? String(body.notes).trim() : null,
          getActorId(req),
          ts,
          ts,
        );

        if (mode === 'checked_in') {
          db.prepare("UPDATE hotel_rooms SET status = 'occupied', updated_at = ? WHERE id = ?").run(ts, room.id);
        }
      })();

      const stay = db.prepare('SELECT * FROM hotel_stays WHERE id = ?').get(id) as HotelStayRow;
      res.status(201).json({ ok: true, folio: computeFolioSummary(db, stay) });
    } catch (err) {
      console.error('[Hotel] POST /stays/check-in error:', err);
      res.status(500).json({ error: 'Failed to create check-in / reservation' });
    }
  },
);

router.post(
  '/stays/:id/convert-checkin',
  requireAnyPermission('pos.use', 'orders.create'),
  (req: Request, res: Response) => {
    try {
      const db = getDatabase();
      const stay = db.prepare('SELECT * FROM hotel_stays WHERE id = ?').get(req.params.id) as HotelStayRow | undefined;
      if (!stay) return res.status(404).json({ error: 'Stay not found' });
      if (stay.status !== 'reserved') {
        return res.status(400).json({ error: 'Only reserved bookings can be checked in' });
      }
      const ts = now();
      db.transaction(() => {
        db.prepare("UPDATE hotel_stays SET status = 'checked_in', check_in_at = ?, updated_at = ? WHERE id = ?").run(
          ts,
          ts,
          stay.id,
        );
        db.prepare("UPDATE hotel_rooms SET status = 'occupied', updated_at = ? WHERE id = ?").run(ts, stay.room_id);
      })();
      res.json({ ok: true });
    } catch (err) {
      console.error('[Hotel] convert-checkin error:', err);
      res.status(500).json({ error: 'Failed to check in reservation' });
    }
  },
);

router.get(
  '/stays/:id/folio',
  requireAnyPermission('pos.use', 'orders.read'),
  (req: Request, res: Response) => {
    try {
      const db = getDatabase();
      const stay = db.prepare('SELECT * FROM hotel_stays WHERE id = ?').get(req.params.id) as HotelStayRow | undefined;
      if (!stay) return res.status(404).json({ error: 'Stay not found' });
      res.json(computeFolioSummary(db, stay));
    } catch (err) {
      console.error('[Hotel] GET /stays/:id/folio error:', err);
      res.status(500).json({ error: 'Failed to load room folio' });
    }
  },
);

router.post(
  '/stays/:id/charges',
  requireAnyPermission('pos.use', 'orders.create'),
  (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        category?: string;
        description?: string;
        amount?: number;
        gst_amount?: number;
      };
      const description = String(body.description || '').trim();
      const amount = Number(body.amount ?? 0);
      if (!description || !Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ error: 'Valid description and positive amount are required' });
      }
      const db = getDatabase();
      const stay = db.prepare('SELECT * FROM hotel_stays WHERE id = ?').get(req.params.id) as HotelStayRow | undefined;
      if (!stay) return res.status(404).json({ error: 'Stay not found' });

      const id = `hchg-${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(`
        INSERT INTO hotel_folio_charges (id, stay_id, category, description, amount, gst_amount, created_by, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        stay.id,
        String(body.category || 'other').trim(),
        description,
        amount,
        Math.max(0, Number(body.gst_amount ?? 0)),
        getActorId(req),
        now(),
      );

      const updated = db.prepare('SELECT * FROM hotel_stays WHERE id = ?').get(stay.id) as HotelStayRow;
      res.status(201).json({ ok: true, folio: computeFolioSummary(db, updated) });
    } catch (err) {
      console.error('[Hotel] POST /stays/:id/charges error:', err);
      res.status(500).json({ error: 'Failed to add folio charge' });
    }
  },
);

router.post(
  '/stays/:id/check-out',
  requireAnyPermission('pos.use', 'bills.generate'),
  (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        payment_mode?: string;
        discount_amount?: number;
        paid_amount?: number;
      };
      const db = getDatabase();
      const stay = db.prepare('SELECT * FROM hotel_stays WHERE id = ?').get(req.params.id) as HotelStayRow | undefined;
      if (!stay) return res.status(404).json({ error: 'Stay not found' });
      if (stay.status === 'checked_out') {
        return res.status(400).json({ error: 'Guest is already checked out' });
      }

      const ts = now();
      const discount = Math.max(0, Number(body.discount_amount ?? stay.discount_amount ?? 0));
      const paymentMode = String(body.payment_mode || stay.payment_mode || 'cash').trim();

      const preview = computeFolioSummary(db, { ...stay, discount_amount: discount });
      const finalPaid = Math.max(
        0,
        Number(body.paid_amount ?? preview.breakdown.balance_due),
      );
      const totalCollected = Number(stay.advance_paid || 0) + finalPaid;

      db.transaction(() => {
        db.prepare(`
          UPDATE hotel_stays
          SET status = 'checked_out',
              actual_check_out_at = ?,
              discount_amount = ?,
              advance_paid = ?,
              payment_mode = ?,
              updated_at = ?
          WHERE id = ?
        `).run(ts, discount, totalCollected, paymentMode, ts, stay.id);

        db.prepare("UPDATE hotel_rooms SET status = 'dirty', updated_at = ? WHERE id = ?").run(ts, stay.room_id);
      })();

      const updated = db.prepare('SELECT * FROM hotel_stays WHERE id = ?').get(stay.id) as HotelStayRow;
      const folio = computeFolioSummary(db, updated);
      const hotelName = getSettingValue('business_name') || 'HotelNex';

      const whatsappText = [
        `*${hotelName} — Hotel Check-Out Invoice*`,
        `Stay #: ${updated.stay_number}`,
        `Room: ${updated.room_number} | Guest: ${updated.guest_name}`,
        updated.company_gstin ? `Guest GSTIN: ${updated.company_gstin}` : '',
        `Room Tariff (${updated.nights_or_hours} ${updated.stay_type === 'hourly' ? 'hr' : 'night'}): ₹${folio.breakdown.room_subtotal.toFixed(2)}`,
        `Room GST (${folio.breakdown.gst_rate}%): ₹${folio.breakdown.room_gst.toFixed(2)}`,
        folio.breakdown.extras_subtotal > 0
          ? `Extra Charges: ₹${folio.breakdown.extras_subtotal.toFixed(2)}`
          : '',
        folio.breakdown.pos_food_total > 0
          ? `Room Service Food: ₹${folio.breakdown.pos_food_total.toFixed(2)}`
          : '',
        discount > 0 ? `Discount: -₹${discount.toFixed(2)}` : '',
        `*Grand Total: ₹${folio.breakdown.grand_total.toFixed(2)}*`,
        `Paid (${paymentMode.toUpperCase()}): ₹${totalCollected.toFixed(2)}`,
        `Thank you for staying with us!`,
      ]
        .filter(Boolean)
        .join('\n');

      res.json({ ok: true, folio, whatsapp_text: whatsappText });
    } catch (err) {
      console.error('[Hotel] POST /stays/:id/check-out error:', err);
      res.status(500).json({ error: 'Failed to complete check-out' });
    }
  },
);

router.get(
  '/police-register/export',
  requirePermission('reports.view'),
  (_req: Request, res: Response) => {
    try {
      const db = getDatabase();
      const rows = db
        .prepare('SELECT * FROM hotel_stays ORDER BY check_in_at DESC LIMIT 1000')
        .all() as HotelStayRow[];

      const csvEscape = (val: unknown): string => {
        const s = String(val ?? '');
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };

      const header = [
        'Stay No',
        'Room No',
        'Guest Name',
        'Mobile',
        'ID Proof Type',
        'ID Proof Number',
        'Company GSTIN',
        'Adults',
        'Children',
        'Check-In',
        'Check-Out',
        'Status',
      ].join(',');

      const lines = rows.map((r) =>
        [
          csvEscape(r.stay_number),
          csvEscape(r.room_number),
          csvEscape(r.guest_name),
          csvEscape(r.guest_phone),
          csvEscape(r.id_proof_type || ''),
          csvEscape(r.id_proof_number || ''),
          csvEscape(r.company_gstin || ''),
          r.adults,
          r.children,
          csvEscape(r.check_in_at),
          csvEscape(r.actual_check_out_at || r.expected_check_out_at),
          csvEscape(r.status),
        ].join(','),
      );

      const csv = `\uFEFF${[header, ...lines].join('\r\n')}`;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="HotelNex-Police-Guest-Register.csv"');
      res.send(csv);
    } catch (err) {
      console.error('[Hotel] police-register export error:', err);
      res.status(500).json({ error: 'Failed to export guest register' });
    }
  },
);

export const hotelRoutes = router;
