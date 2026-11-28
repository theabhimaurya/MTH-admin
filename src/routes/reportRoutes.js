import express from 'express';
import { cleanStr, todayIST, validateIsoDate } from '../utils/validation.js';

export function createReportRouter(getDb) {
  const router = express.Router();

  router.get('/summary', (req, res) => {
    const today = todayIST();
    const defaultFrom = `${today.slice(0, 7)}-01`;
    const dateFrom = cleanStr(req.query.date_from) || defaultFrom;
    const dateTo = cleanStr(req.query.date_to) || today;

    const c1 = validateIsoDate(dateFrom, 'शुरुआती तारीख');
    if (!c1.valid) return res.status(400).json({ error: c1.error });
    const c2 = validateIsoDate(dateTo, 'अंतिम तारीख');
    if (!c2.valid) return res.status(400).json({ error: c2.error });

    const db = getDb();

    const financial = db
      .prepare(
        `SELECT
          COUNT(*) AS total_invoices,
          COALESCE(SUM(subtotal), 0) AS total_subtotal,
          COALESCE(SUM(labor_charge), 0) AS total_labor,
          COALESCE(SUM(transport_charge), 0) AS total_transport,
          COALESCE(SUM(discount), 0) AS total_discount,
          COALESCE(SUM(grand_total), 0) AS total_billed,
          COALESCE(SUM(paid_amount), 0) AS total_collected,
          COALESCE(SUM(grand_total - paid_amount), 0) AS total_pending
         FROM invoices
         WHERE status != 'cancelled' AND invoice_date BETWEEN ? AND ?`
      )
      .get(dateFrom, dateTo);

    const bookingsByStatus = db
      .prepare(
        `SELECT status, COUNT(*) AS count
         FROM bookings
         WHERE event_date BETWEEN ? AND ?
         GROUP BY status`
      )
      .all(dateFrom, dateTo);

    const topItems = db
      .prepare(
        `SELECT
          il.item_name_snapshot AS item_name,
          il.unit_snapshot AS unit,
          SUM(il.quantity) AS total_qty,
          SUM(il.line_total) AS total_revenue
         FROM invoice_lines il
         JOIN invoices inv ON inv.invoice_id = il.invoice_id
         WHERE inv.status != 'cancelled' AND inv.invoice_date BETWEEN ? AND ?
         GROUP BY il.item_name_snapshot, il.unit_snapshot
         ORDER BY total_revenue DESC
         LIMIT 10`
      )
      .all(dateFrom, dateTo);

    const pendingCustomers = db
      .prepare(
        `SELECT
          invoice_id, invoice_number, customer_name_snapshot, customer_phone_snapshot,
          invoice_date, grand_total, paid_amount, (grand_total - paid_amount) AS balance_due
         FROM invoices
         WHERE status != 'cancelled' AND payment_status != 'paid' AND (grand_total - paid_amount) > 0
         ORDER BY invoice_date ASC`
      )
      .all();

    res.json({
      date_from: dateFrom,
      date_to: dateTo,
      financial,
      bookings_by_status: bookingsByStatus,
      top_items: topItems,
      pending_dues: pendingCustomers
    });
  });

  router.get('/export/csv', (req, res) => {
    const db = getDb();
    const rows = db
      .prepare(
        `SELECT invoice_number, invoice_date, event_date, customer_name_snapshot,
                customer_phone_snapshot, event_type, subtotal, labor_charge,
                transport_charge, discount, grand_total, paid_amount,
                (grand_total - paid_amount) AS balance_due, payment_status, status
         FROM invoices
         ORDER BY invoice_date DESC, invoice_id DESC`
      )
      .all();

    const headers = [
      'बिल संख्या',
      'बिल तारीख',
      'कार्यक्रम तारीख',
      'ग्राहक नाम',
      'मोबाइल',
      'कार्यक्रम',
      'सामान योग',
      'लेबर',
      'भाड़ा',
      'छूट',
      'कुल राशि',
      'प्राप्त राशि',
      'बकाया',
      'भुगतान स्थिति',
      'बिल स्थिति'
    ];

    const escapeCsv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [headers.map(escapeCsv).join(',')];
    for (const r of rows) {
      lines.push(
        [
          r.invoice_number,
          r.invoice_date,
          r.event_date,
          r.customer_name_snapshot,
          r.customer_phone_snapshot,
          r.event_type,
          r.subtotal,
          r.labor_charge,
          r.transport_charge,
          r.discount,
          r.grand_total,
          r.paid_amount,
          r.balance_due,
          r.payment_status,
          r.status
        ]
          .map(escapeCsv)
          .join(',')
      );
    }

    // UTF-8 BOM for proper Hindi rendering in Microsoft Excel
    const csvContent = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="maurya-tent-invoices.csv"');
    res.send(csvContent);
  });

  return router;
}
