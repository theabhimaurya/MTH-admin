import express from 'express';
import { withTransaction } from '../db/database.js';
import { generateNextNumber } from '../services/numberService.js';
import { resolveOrCreateCustomer } from '../services/customerUpsert.js';
import { getStockAvailability } from '../services/stockService.js';
import { BOOKING_STATUSES, cleanStr, validateBookingPayload } from '../utils/validation.js';

export function createBookingRouter(getDb) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const db = getDb();
    const search = cleanStr(req.query.search);
    const status = cleanStr(req.query.status);
    const dateFrom = cleanStr(req.query.date_from);
    const dateTo = cleanStr(req.query.date_to);

    let where = 'WHERE 1=1';
    const params = [];

    if (status && status !== 'all') {
      if (status === 'upcoming') {
        where += " AND b.status IN ('inquiry', 'confirmed')";
      } else if (BOOKING_STATUSES.includes(status)) {
        where += ' AND b.status = ?';
        params.push(status);
      }
    }
    if (dateFrom) {
      where += ' AND b.event_date >= ?';
      params.push(dateFrom);
    }
    if (dateTo) {
      where += ' AND b.event_date <= ?';
      params.push(dateTo);
    }
    if (search) {
      where += ' AND (b.booking_number LIKE ? OR b.customer_name_snapshot LIKE ? OR b.customer_phone_snapshot LIKE ? OR b.event_type LIKE ?)';
      const q = `%${search}%`;
      params.push(q, q, q, q);
    }

    const bookings = db
      .prepare(
        `SELECT b.*,
          (SELECT COUNT(*) FROM booking_items bi WHERE bi.booking_id = b.booking_id) AS item_count,
          (SELECT COALESCE(SUM(bi.quantity * bi.rate_snapshot), 0) FROM booking_items bi WHERE bi.booking_id = b.booking_id) AS estimated_total
         FROM bookings b
         ${where}
         ORDER BY b.event_date DESC, b.booking_id DESC`
      )
      .all(...params);

    res.json({ bookings });
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const booking = db.prepare('SELECT * FROM bookings WHERE booking_id = ?').get(id);
    if (!booking) return res.status(404).json({ error: 'बुकिंग नहीं मिली।' });

    const items = db
      .prepare('SELECT * FROM booking_items WHERE booking_id = ? ORDER BY booking_item_id ASC')
      .all(id);
    const linkedInvoice = db
      .prepare('SELECT invoice_id, invoice_number FROM invoices WHERE booking_id = ? LIMIT 1')
      .get(id);

    res.json({ booking, items, linked_invoice: linkedInvoice || null });
  });

  router.post('/', (req, res) => {
    const check = validateBookingPayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const db = getDb();
    const d = check.data;
    const stockWarnings = [];

    // Check stock availability if active booking
    if (d.status === 'inquiry' || d.status === 'confirmed') {
      const availList = getStockAvailability(db, {
        startDate: d.event_date,
        endDate: d.return_date
      });
      const availMap = new Map(availList.map((a) => [a.item_id, a]));
      for (const line of d.items) {
        if (line.item_id && availMap.has(line.item_id)) {
          const itemStock = availMap.get(line.item_id);
          if (!line.item_name_snapshot) line.item_name_snapshot = itemStock.name_hi;
          if (!line.unit_snapshot) line.unit_snapshot = itemStock.unit;
          if (line.quantity > itemStock.available_quantity) {
            stockWarnings.push(
              `${itemStock.name_hi}: उपलब्ध ${itemStock.available_quantity} ${itemStock.unit}, माँगा गया ${line.quantity}`
            );
          }
        }
      }
      // Stock availability blocking validation commented out per owner request
      // if (stockWarnings.length > 0 && !req.body.allow_overbook) {
      //   return res.status(409).json({
      //     error: `पर्याप्त स्टॉक उपलब्ध नहीं है: ${stockWarnings.join('; ')}`,
      //     stock_warnings: stockWarnings
      //   });
      // }
    }

    const created = withTransaction(db, () => {
      const customerId = resolveOrCreateCustomer(db, {
        customer_id: d.customer_id,
        name: d.customer_name_snapshot,
        phone: d.customer_phone_snapshot,
        normalized_phone: d.normalized_phone,
        address: d.address_snapshot
      });
      const bookingNumber = generateNextNumber(db, 'booking');

      const resBooking = db
        .prepare(
          `INSERT INTO bookings (
            booking_number, customer_id, customer_name_snapshot, customer_phone_snapshot,
            address_snapshot, event_date, return_date, setup_time, event_type,
            status, advance_amount, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          bookingNumber,
          customerId,
          d.customer_name_snapshot,
          d.customer_phone_snapshot,
          d.address_snapshot,
          d.event_date,
          d.return_date,
          d.setup_time,
          d.event_type,
          d.status,
          d.advance_amount,
          d.notes
        );

      const bookingId = Number(resBooking.lastInsertRowid);
      const insertLine = db.prepare(
        `INSERT INTO booking_items (booking_id, item_id, item_name_snapshot, unit_snapshot, quantity, rate_snapshot)
         VALUES (?, ?, ?, ?, ?, ?)`
      );

      for (const line of d.items) {
        let nameSnap = line.item_name_snapshot;
        let unitSnap = line.unit_snapshot;
        if (line.item_id && !nameSnap) {
          const itemRow = db.prepare('SELECT name_hi, unit FROM rental_items WHERE item_id = ?').get(line.item_id);
          nameSnap = itemRow?.name_hi || 'सामान';
          unitSnap = itemRow?.unit || unitSnap;
        }
        insertLine.run(bookingId, line.item_id, nameSnap, unitSnap, line.quantity, line.rate_snapshot);
      }

      return db.prepare('SELECT * FROM bookings WHERE booking_id = ?').get(bookingId);
    });

    res.status(201).json({
      booking: created,
      stock_warnings: stockWarnings,
      message: `बुकिंग ${created.booking_number} सहेजी गई।`
    });
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM bookings WHERE booking_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'बुकिंग नहीं मिली।' });

    const check = validateBookingPayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });
    const d = check.data;

    const stockWarnings = [];
    if (d.status === 'inquiry' || d.status === 'confirmed') {
      const availList = getStockAvailability(db, {
        startDate: d.event_date,
        endDate: d.return_date,
        excludeBookingId: id
      });
      const availMap = new Map(availList.map((a) => [a.item_id, a]));
      for (const line of d.items) {
        if (line.item_id && availMap.has(line.item_id)) {
          const itemStock = availMap.get(line.item_id);
          if (line.quantity > itemStock.available_quantity) {
            stockWarnings.push(
              `${itemStock.name_hi}: उपलब्ध ${itemStock.available_quantity} ${itemStock.unit}, माँगा गया ${line.quantity}`
            );
          }
        }
      }
      // Stock availability blocking validation commented out per owner request
      // if (stockWarnings.length > 0 && !req.body.allow_overbook) {
      //   return res.status(409).json({
      //     error: `पर्याप्त स्टॉक उपलब्ध नहीं है: ${stockWarnings.join('; ')}`,
      //     stock_warnings: stockWarnings
      //   });
      // }
    }

    const updated = withTransaction(db, () => {
      const customerId = resolveOrCreateCustomer(db, {
        customer_id: d.customer_id || existing.customer_id,
        name: d.customer_name_snapshot,
        phone: d.customer_phone_snapshot,
        normalized_phone: d.normalized_phone,
        address: d.address_snapshot
      });

      db.prepare(
        `UPDATE bookings
         SET customer_id = ?, customer_name_snapshot = ?, customer_phone_snapshot = ?,
             address_snapshot = ?, event_date = ?, return_date = ?, setup_time = ?,
             event_type = ?, status = ?, advance_amount = ?, notes = ?, updated_at = datetime('now')
         WHERE booking_id = ?`
      ).run(
        customerId,
        d.customer_name_snapshot,
        d.customer_phone_snapshot,
        d.address_snapshot,
        d.event_date,
        d.return_date,
        d.setup_time,
        d.event_type,
        d.status,
        d.advance_amount,
        d.notes,
        id
      );

      db.prepare('DELETE FROM booking_items WHERE booking_id = ?').run(id);
      const insertLine = db.prepare(
        `INSERT INTO booking_items (booking_id, item_id, item_name_snapshot, unit_snapshot, quantity, rate_snapshot)
         VALUES (?, ?, ?, ?, ?, ?)`
      );
      for (const line of d.items) {
        let nameSnap = line.item_name_snapshot;
        let unitSnap = line.unit_snapshot;
        if (line.item_id && !nameSnap) {
          const itemRow = db.prepare('SELECT name_hi, unit FROM rental_items WHERE item_id = ?').get(line.item_id);
          nameSnap = itemRow?.name_hi || 'सामान';
          unitSnap = itemRow?.unit || unitSnap;
        }
        insertLine.run(id, line.item_id, nameSnap, unitSnap, line.quantity, line.rate_snapshot);
      }

      return db.prepare('SELECT * FROM bookings WHERE booking_id = ?').get(id);
    });

    res.json({ booking: updated, stock_warnings: stockWarnings, message: 'बुकिंग अपडेट की गई।' });
  });

  router.patch('/:id/status', (req, res) => {
    const id = Number(req.params.id);
    const status = cleanStr(req.body?.status);
    if (!BOOKING_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'अमान्य बुकिंग स्थिति।' });
    }
    const db = getDb();
    const existing = db.prepare('SELECT booking_id FROM bookings WHERE booking_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'बुकिंग नहीं मिली।' });

    db.prepare("UPDATE bookings SET status = ?, updated_at = datetime('now') WHERE booking_id = ?").run(status, id);
    res.json({ message: 'बुकिंग स्थिति बदली गई।' });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT booking_id FROM bookings WHERE booking_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'बुकिंग नहीं मिली।' });

    db.prepare('DELETE FROM bookings WHERE booking_id = ?').run(id);
    res.json({ message: 'बुकिंग हटाई गई।' });
  });

  return router;
}
