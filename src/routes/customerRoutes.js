import express from 'express';
import { cleanStr, validateCustomerPayload } from '../utils/validation.js';

export function createCustomerRouter(getDb) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const db = getDb();
    const search = cleanStr(req.query.search);
    let where = '';
    const params = [];
    if (search) {
      where = 'WHERE c.name LIKE ? OR c.phone LIKE ? OR c.normalized_phone LIKE ? OR c.address LIKE ?';
      const q = `%${search}%`;
      params.push(q, q, q, q);
    }

    const customers = db
      .prepare(
        `SELECT c.*,
          (SELECT COUNT(*) FROM bookings b WHERE b.customer_id = c.customer_id) AS booking_count,
          (SELECT COUNT(*) FROM invoices inv WHERE inv.customer_id = c.customer_id AND inv.status != 'cancelled') AS invoice_count,
          (SELECT COALESCE(SUM(inv.grand_total - inv.paid_amount), 0)
           FROM invoices inv WHERE inv.customer_id = c.customer_id AND inv.status != 'cancelled') AS pending_due
         FROM customers c
         ${where}
         ORDER BY c.customer_id DESC`
      )
      .all(...params);

    res.json({ customers });
  });

  router.get('/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const customer = db.prepare('SELECT * FROM customers WHERE customer_id = ?').get(id);
    if (!customer) return res.status(404).json({ error: 'ग्राहक नहीं मिला।' });

    const bookings = db
      .prepare('SELECT * FROM bookings WHERE customer_id = ? ORDER BY event_date DESC, booking_id DESC')
      .all(id);
    const invoices = db
      .prepare('SELECT * FROM invoices WHERE customer_id = ? ORDER BY invoice_date DESC, invoice_id DESC')
      .all(id);

    res.json({ customer, bookings, invoices });
  });

  router.post('/', (req, res) => {
    const check = validateCustomerPayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const db = getDb();
    const d = check.data;
    const result = db
      .prepare('INSERT INTO customers (name, phone, normalized_phone, address, notes) VALUES (?, ?, ?, ?, ?)')
      .run(d.name, d.phone, d.normalized_phone, d.address, d.notes);

    const customer = db
      .prepare('SELECT * FROM customers WHERE customer_id = ?')
      .get(result.lastInsertRowid);
    res.status(201).json({ customer, message: 'ग्राहक सहेजा गया।' });
  });

  router.put('/:id', (req, res) => {
    const id = Number(req.params.id);
    const check = validateCustomerPayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const db = getDb();
    const existing = db.prepare('SELECT customer_id FROM customers WHERE customer_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'ग्राहक नहीं मिला।' });

    const d = check.data;
    db.prepare(
      `UPDATE customers
       SET name = ?, phone = ?, normalized_phone = ?, address = ?, notes = ?, updated_at = datetime('now')
       WHERE customer_id = ?`
    ).run(d.name, d.phone, d.normalized_phone, d.address, d.notes, id);

    const customer = db.prepare('SELECT * FROM customers WHERE customer_id = ?').get(id);
    res.json({ customer, message: 'ग्राहक विवरण अपडेट किया गया।' });
  });

  router.delete('/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT customer_id FROM customers WHERE customer_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'ग्राहक नहीं मिला।' });

    db.prepare('DELETE FROM customers WHERE customer_id = ?').run(id);
    res.json({ message: 'ग्राहक हटाया गया।' });
  });

  return router;
}
