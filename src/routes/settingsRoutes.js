import express from 'express';
import { validateSettingsPayload } from '../utils/validation.js';
import { seedSampleData } from '../db/seed.js';

export function createSettingsRouter(getDb) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const db = getDb();
    const settings = db.prepare('SELECT * FROM business_settings WHERE business_id = 1').get();
    res.json({ settings });
  });

  router.put('/', (req, res) => {
    const check = validateSettingsPayload(req.body);
    if (!check.valid) return res.status(400).json({ error: check.error });

    const db = getDb();
    const d = check.data;
    db.prepare(
      `UPDATE business_settings
       SET name_hi = ?, name_en = ?, proprietor = ?, phone = ?, address = ?,
           invoice_note = ?, booking_prefix = ?, invoice_prefix = ?, default_language = ?,
           updated_at = datetime('now')
       WHERE business_id = 1`
    ).run(
      d.name_hi,
      d.name_en,
      d.proprietor,
      d.phone,
      d.address,
      d.invoice_note,
      d.booking_prefix,
      d.invoice_prefix,
      d.default_language
    );

    const settings = db.prepare('SELECT * FROM business_settings WHERE business_id = 1').get();
    res.json({ settings, message: 'दुकान की जानकारी सहेजी गई।' });
  });

  router.post('/seed-sample', (req, res) => {
    const db = getDb();
    const result = seedSampleData(db);
    res.json(result);
  });

  return router;
}
