import express from 'express';
import {
  cleanStr,
  validateCategoryPayload,
  validateIsoDate,
  validateItemPayload,
  todayIST
} from '../utils/validation.js';
import { getStockAvailability } from '../services/stockService.js';

export function createCatalogRouter(getDb) {
  const router = express.Router();

  // --- Categories ---
  router.get('/categories', (req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT c.*,
          (SELECT COUNT(*) FROM rental_items i WHERE i.category_id = c.category_id AND i.active = 1) AS item_count
         FROM categories c
         ORDER BY c.sort_order ASC, c.name_hi ASC`
      )
      .all();
    res.json({ categories: rows });
  });

  router.post('/categories', (req, res) => {
    const check = validateCategoryPayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const db = getDb();
    const d = check.data;
    const dup = db.prepare('SELECT category_id FROM categories WHERE name_hi = ?').get(d.name_hi);
    if (dup) {
      return res.status(409).json({ error: 'यह श्रेणी पहले से मौजूद है।' });
    }

    const result = db
      .prepare(
        'INSERT INTO categories (name_hi, name_en, description, sort_order, active) VALUES (?, ?, ?, ?, ?)'
      )
      .run(d.name_hi, d.name_en, d.description, d.sort_order, d.active);

    const category = db
      .prepare('SELECT * FROM categories WHERE category_id = ?')
      .get(result.lastInsertRowid);
    res.status(201).json({ category, message: 'श्रेणी सहेजी गई।' });
  });

  router.put('/categories/:id', (req, res) => {
    const id = Number(req.params.id);
    const check = validateCategoryPayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const db = getDb();
    const existing = db.prepare('SELECT category_id FROM categories WHERE category_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'श्रेणी नहीं मिली।' });

    const d = check.data;
    const dup = db
      .prepare('SELECT category_id FROM categories WHERE name_hi = ? AND category_id != ?')
      .get(d.name_hi, id);
    if (dup) {
      return res.status(409).json({ error: 'इस नाम की दूसरी श्रेणी पहले से मौजूद है।' });
    }

    db.prepare(
      `UPDATE categories
       SET name_hi = ?, name_en = ?, description = ?, sort_order = ?, active = ?, updated_at = datetime('now')
       WHERE category_id = ?`
    ).run(d.name_hi, d.name_en, d.description, d.sort_order, d.active, id);

    const category = db.prepare('SELECT * FROM categories WHERE category_id = ?').get(id);
    res.json({ category, message: 'श्रेणी अपडेट की गई।' });
  });

  router.delete('/categories/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT category_id FROM categories WHERE category_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'श्रेणी नहीं मिली।' });

    db.prepare('DELETE FROM categories WHERE category_id = ?').run(id);
    res.json({ message: 'श्रेणी हटाई गई।' });
  });

  // --- Rental Items & Stock Availability ---
  router.get('/items/availability', (req, res) => {
    const startRaw = cleanStr(req.query.date || req.query.start_date) || todayIST();
    const endRaw = cleanStr(req.query.end_date) || startRaw;

    const startCheck = validateIsoDate(startRaw, 'शुरुआती तारीख');
    if (!startCheck.valid) return res.status(400).json({ error: startCheck.error });

    const endCheck = validateIsoDate(endRaw, 'अंतिम तारीख');
    if (!endCheck.valid) return res.status(400).json({ error: endCheck.error });

    const db = getDb();
    const items = getStockAvailability(db, {
      startDate: startCheck.value,
      endDate: endCheck.value,
      excludeBookingId: req.query.exclude_booking_id ? Number(req.query.exclude_booking_id) : null,
      categoryId: req.query.category_id ? Number(req.query.category_id) : null,
      search: cleanStr(req.query.search)
    });

    res.json({
      start_date: startCheck.value,
      end_date: endCheck.value,
      items
    });
  });

  router.get('/items', (req, res) => {
    const db = getDb();
    const search = cleanStr(req.query.search);
    const categoryId = req.query.category_id ? Number(req.query.category_id) : null;
    const includeInactive = req.query.include_inactive === '1';

    let where = includeInactive ? 'WHERE 1=1' : 'WHERE i.active = 1';
    const params = [];

    if (categoryId) {
      where += ' AND i.category_id = ?';
      params.push(categoryId);
    }
    if (search) {
      where += ' AND (i.name_hi LIKE ? OR i.name_en LIKE ?)';
      params.push(`%${search}%`, `%${search}%`);
    }

    const items = db
      .prepare(
        `SELECT i.*, c.name_hi AS category_name,
          (i.total_quantity - i.damaged_quantity) AS usable_quantity
         FROM rental_items i
         LEFT JOIN categories c ON c.category_id = i.category_id
         ${where}
         ORDER BY c.sort_order ASC, i.name_hi ASC`
      )
      .all(...params);

    res.json({ items });
  });

  router.post('/items', (req, res) => {
    const check = validateItemPayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const db = getDb();
    const d = check.data;
    if (d.category_id) {
      const cat = db.prepare('SELECT category_id FROM categories WHERE category_id = ?').get(d.category_id);
      if (!cat) return res.status(400).json({ error: 'चुनी गई श्रेणी अमान्य है।' });
    }

    const result = db
      .prepare(
        `INSERT INTO rental_items
          (category_id, name_hi, name_en, unit, rental_rate, total_quantity, damaged_quantity, notes, active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        d.category_id,
        d.name_hi,
        d.name_en,
        d.unit,
        d.rental_rate,
        d.total_quantity,
        d.damaged_quantity,
        d.notes,
        d.active
      );

    const item = db
      .prepare(
        `SELECT i.*, c.name_hi AS category_name
         FROM rental_items i LEFT JOIN categories c ON c.category_id = i.category_id
         WHERE i.item_id = ?`
      )
      .get(result.lastInsertRowid);
    res.status(201).json({ item, message: 'सामान सहेजा गया।' });
  });

  router.put('/items/:id', (req, res) => {
    const id = Number(req.params.id);
    const check = validateItemPayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const db = getDb();
    const existing = db.prepare('SELECT item_id FROM rental_items WHERE item_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'सामान नहीं मिला।' });

    const d = check.data;
    db.prepare(
      `UPDATE rental_items
       SET category_id = ?, name_hi = ?, name_en = ?, unit = ?, rental_rate = ?,
           total_quantity = ?, damaged_quantity = ?, notes = ?, active = ?, updated_at = datetime('now')
       WHERE item_id = ?`
    ).run(
      d.category_id,
      d.name_hi,
      d.name_en,
      d.unit,
      d.rental_rate,
      d.total_quantity,
      d.damaged_quantity,
      d.notes,
      d.active,
      id
    );

    const item = db
      .prepare(
        `SELECT i.*, c.name_hi AS category_name
         FROM rental_items i LEFT JOIN categories c ON c.category_id = i.category_id
         WHERE i.item_id = ?`
      )
      .get(id);
    res.json({ item, message: 'सामान अपडेट किया गया।' });
  });

  router.delete('/items/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT item_id FROM rental_items WHERE item_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'सामान नहीं मिला।' });

    // Soft-deactivate so historical bookings/invoices remain intact
    db.prepare("UPDATE rental_items SET active = 0, updated_at = datetime('now') WHERE item_id = ?").run(id);
    res.json({ message: 'सामान निष्क्रिय (हटाया) कर दिया गया।' });
  });

  // --- Event Types (कार्यक्रम के प्रकार) ---
  router.get('/event-types', (req, res) => {
    const db = getDb();
    const rows = db
      .prepare('SELECT * FROM event_types WHERE active = 1 ORDER BY sort_order ASC, event_type_id ASC')
      .all();
    res.json({ event_types: rows });
  });

  router.post('/event-types', (req, res) => {
    const group_name = cleanStr(req.body?.group_name);
    const name_en = cleanStr(req.body?.name_en);
    const name_hi = cleanStr(req.body?.name_hi);
    const sort_order = Number.isInteger(Number(req.body?.sort_order)) ? Number(req.body.sort_order) : 0;

    if (!group_name || !name_en || !name_hi) {
      return res.status(400).json({ error: 'समूह, अंग्रेजी नाम और हिंदी नाम सभी आवश्यक हैं।' });
    }

    const db = getDb();
    const result = db
      .prepare('INSERT INTO event_types (group_name, name_en, name_hi, sort_order) VALUES (?, ?, ?, ?)')
      .run(group_name, name_en, name_hi, sort_order);

    const event_type = db
      .prepare('SELECT * FROM event_types WHERE event_type_id = ?')
      .get(result.lastInsertRowid);
    res.status(201).json({ event_type, message: 'कार्यक्रम प्रकार सहेजा गया।' });
  });

  router.put('/event-types/:id', (req, res) => {
    const id = Number(req.params.id);
    const group_name = cleanStr(req.body?.group_name);
    const name_en = cleanStr(req.body?.name_en);
    const name_hi = cleanStr(req.body?.name_hi);
    const sort_order = Number.isInteger(Number(req.body?.sort_order)) ? Number(req.body.sort_order) : 0;

    if (!group_name || !name_en || !name_hi) {
      return res.status(400).json({ error: 'समूह, अंग्रेजी नाम और हिंदी नाम सभी आवश्यक हैं।' });
    }

    const db = getDb();
    const existing = db.prepare('SELECT event_type_id FROM event_types WHERE event_type_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'कार्यक्रम प्रकार नहीं मिला।' });

    db.prepare(
      'UPDATE event_types SET group_name = ?, name_en = ?, name_hi = ?, sort_order = ? WHERE event_type_id = ?'
    ).run(group_name, name_en, name_hi, sort_order, id);

    const event_type = db.prepare('SELECT * FROM event_types WHERE event_type_id = ?').get(id);
    res.json({ event_type, message: 'कार्यक्रम प्रकार अपडेट किया गया।' });
  });

  router.delete('/event-types/:id', (req, res) => {
    const id = Number(req.params.id);
    const db = getDb();
    const existing = db.prepare('SELECT event_type_id FROM event_types WHERE event_type_id = ?').get(id);
    if (!existing) return res.status(404).json({ error: 'कार्यक्रम प्रकार नहीं मिला।' });

    db.prepare('DELETE FROM event_types WHERE event_type_id = ?').run(id);
    res.json({ message: 'कार्यक्रम प्रकार हटाया गया।' });
  });

  return router;
}
