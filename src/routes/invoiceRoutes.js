import express from 'express';
import { withTransaction } from '../db/database.js';
import { generateNextNumber } from '../services/numberService.js';
import { resolveOrCreateCustomer } from '../services/customerUpsert.js';
import {
  INVOICE_STATUSES,
  cleanStr,
  roundCurrency,
  validateInvoicePayload,
  validateNonNegativeAmount
} from '../utils/validation.js';

export function createInvoiceRouter(getDb) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const db = getDb();
    const search = cleanStr(req.query.search);
    const paymentStatus = cleanStr(req.query.payment_status);
    const status = cleanStr(req.query.status);
    const dateFrom = cleanStr(req.query.date_from);
    const dateTo = cleanStr(req.query.date_to);

    let where = 'WHERE 1=1';
    const params = [];

    if (paymentStatus && paymentStatus !== 'all') {
      where += ' AND payment_status = ?';
      params.push(paymentStatus);
    }
    if (status && status !== 'all' && INVOICE_STATUSES.includes(status)) {
      where += ' AND status = ?';
      params.push(status);
    }
    if (dateFrom) {
      where += ' AND invoice_date >= ?';
      params.push(dateFrom);
    }
    if (dateTo) {
      where += ' AND invoice_date <= ?';
      params.push(dateTo);
    }
    if (search) {
      where += ' AND (invoice_number LIKE ? OR customer_name_snapshot LIKE ? OR customer_phone_snapshot LIKE ?)';
      const q = `%${search}%`;
      params.push(q, q, q);
    }

    const invoices = db
      .prepare(
        `SELECT * FROM invoices
         ${where}
         ORDER BY invoice_date DESC, invoice_id DESC`
      )
      .all(...params);

    res.json({ invoices });
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const invoice = db.prepare('SELECT * FROM invoices WHERE invoice_id = ?').get(id);
    if (!invoice) return res.status(404).json({ error: 'बिल नहीं मिला।' });

    const lines = db
      .prepare('SELECT * FROM invoice_lines WHERE invoice_id = ? ORDER BY line_id ASC')
      .all(id);
    const settings = db.prepare('SELECT * FROM business_settings WHERE business_id = 1').get();

    res.json({ invoice, lines, business: settings });
  });

  router.post('/', (req, res) => {
    const check = validateInvoicePayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const db = getDb();
    const d = check.data;

    const created = withTransaction(db, () => {
      const customerId = resolveOrCreateCustomer(db, {
        customer_id: d.customer_id,
        name: d.customer_name_snapshot,
        phone: d.customer_phone_snapshot,
        normalized_phone: d.normalized_phone,
        address: d.address_snapshot
      });
      const invoiceNumber = generateNextNumber(db, 'invoice');

      const resInv = db
        .prepare(
          `INSERT INTO invoices (
            invoice_number, booking_id, customer_id, customer_name_snapshot, customer_phone_snapshot,
            address_snapshot, invoice_date, event_date, event_type, subtotal, labor_charge,
            transport_charge, discount, grand_total, paid_amount, payment_status, status, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          invoiceNumber,
          d.booking_id,
          customerId,
          d.customer_name_snapshot,
          d.customer_phone_snapshot,
          d.address_snapshot,
          d.invoice_date,
          d.event_date,
          d.event_type,
          d.subtotal,
          d.labor_charge,
          d.transport_charge,
          d.discount,
          d.grand_total,
          d.paid_amount,
          d.payment_status,
          d.status,
          d.notes
        );

      const invoiceId = Number(resInv.lastInsertRowid);
      const insertLine = db.prepare(
        `INSERT INTO invoice_lines (invoice_id, item_id, item_name_snapshot, unit_snapshot, quantity, rate, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );

      for (const line of d.lines) {
        let nameSnap = line.item_name_snapshot;
        let unitSnap = line.unit_snapshot;
        if (line.item_id && !nameSnap) {
          const itemRow = db.prepare('SELECT name_hi, unit FROM rental_items WHERE item_id = ?').get(line.item_id);
          nameSnap = itemRow?.name_hi || 'सामान';
          unitSnap = itemRow?.unit || unitSnap;
        }
        insertLine.run(invoiceId, line.item_id, nameSnap, unitSnap, line.quantity, line.rate, line.line_total);
      }

      if (d.booking_id) {
        db.prepare("UPDATE bookings SET status = 'completed', updated_at = datetime('now') WHERE booking_id = ?").run(
          d.booking_id
        );
      }

      return db.prepare('SELECT * FROM invoices WHERE invoice_id = ?').get(invoiceId);
    });

    res.status(201).json({ invoice: created, message: `बिल ${created.invoice_number} सहेजा गया।` });
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT * FROM invoices WHERE invoice_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'बिल नहीं मिला।' });

    const check = validateInvoicePayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });
    const d = check.data;

    const updated = withTransaction(db, () => {
      db.prepare(
        `UPDATE invoices
         SET customer_name_snapshot = ?, customer_phone_snapshot = ?, address_snapshot = ?,
             invoice_date = ?, event_date = ?, event_type = ?, subtotal = ?, labor_charge = ?,
             transport_charge = ?, discount = ?, grand_total = ?, paid_amount = ?,
             payment_status = ?, status = ?, notes = ?, updated_at = datetime('now')
         WHERE invoice_id = ?`
      ).run(
        d.customer_name_snapshot,
        d.customer_phone_snapshot,
        d.address_snapshot,
        d.invoice_date,
        d.event_date,
        d.event_type,
        d.subtotal,
        d.labor_charge,
        d.transport_charge,
        d.discount,
        d.grand_total,
        d.paid_amount,
        d.payment_status,
        d.status,
        d.notes,
        id
      );

      db.prepare('DELETE FROM invoice_lines WHERE invoice_id = ?').run(id);
      const insertLine = db.prepare(
        `INSERT INTO invoice_lines (invoice_id, item_id, item_name_snapshot, unit_snapshot, quantity, rate, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const line of d.lines) {
        let nameSnap = line.item_name_snapshot;
        let unitSnap = line.unit_snapshot;
        if (line.item_id && !nameSnap) {
          const itemRow = db.prepare('SELECT name_hi, unit FROM rental_items WHERE item_id = ?').get(line.item_id);
          nameSnap = itemRow?.name_hi || 'सामान';
          unitSnap = itemRow?.unit || unitSnap;
        }
        insertLine.run(id, line.item_id, nameSnap, unitSnap, line.quantity, line.rate, line.line_total);
      }

      return db.prepare('SELECT * FROM invoices WHERE invoice_id = ?').get(id);
    });

    res.json({ invoice: updated, message: 'बिल अपडेट किया गया।' });
  });

  router.patch('/:id/payment', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const inv = db.prepare('SELECT * FROM invoices WHERE invoice_id = ?').get(id);
    if (!inv) return res.status(404).json({ error: 'बिल नहीं मिला।' });

    const paidCheck = validateNonNegativeAmount(req.body?.paid_amount, 'प्राप्त राशि');
    if (!paidCheck.valid) return res.status(400).json({ error: paidCheck.error });
    if (paidCheck.value > inv.grand_total) {
      return res.status(400).json({ error: 'प्राप्त राशि कुल बिल राशि से अधिक नहीं हो सकती।' });
    }

    const paid = roundCurrency(paidCheck.value);
    const paymentStatus = inv.grand_total === 0 || paid >= inv.grand_total ? 'paid' : paid > 0 ? 'partial' : 'unpaid';

    db.prepare(
      "UPDATE invoices SET paid_amount = ?, payment_status = ?, updated_at = datetime('now') WHERE invoice_id = ?"
    ).run(paid, paymentStatus, id);

    const updated = db.prepare('SELECT * FROM invoices WHERE invoice_id = ?').get(id);
    res.json({ invoice: updated, message: 'भुगतान विवरण अपडेट किया गया।' });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT invoice_id FROM invoices WHERE invoice_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'बिल नहीं मिला।' });

    db.prepare('DELETE FROM invoices WHERE invoice_id = ?').run(id);
    res.json({ message: 'बिल हटाया गया।' });
  });

  return router;
}
