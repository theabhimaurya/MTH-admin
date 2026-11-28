import express from 'express';
import { todayIST } from '../utils/validation.js';
import { getStockAvailability } from '../services/stockService.js';

export function createDashboardRouter(getDb) {
  const router = express.Router();

  router.get('/', (req, res) => {
    const db = getDb();
    const today = todayIST();
    const monthPrefix = `${today.slice(0, 7)}%`;

    const bookingStats = db
      .prepare(
        `SELECT
          COUNT(CASE WHEN status IN ('inquiry', 'confirmed') AND event_date >= ? THEN 1 END) AS upcoming_count,
          COUNT(CASE WHEN status IN ('inquiry', 'confirmed') AND event_date = ? THEN 1 END) AS today_count,
          COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed_count
         FROM bookings`
      )
      .get(today, today);

    const invoiceStats = db
      .prepare(
        `SELECT
          COUNT(CASE WHEN status != 'cancelled' AND invoice_date LIKE ? THEN 1 END) AS monthly_invoices,
          COALESCE(SUM(CASE WHEN status != 'cancelled' AND invoice_date LIKE ? THEN grand_total ELSE 0 END), 0) AS monthly_billed,
          COALESCE(SUM(CASE WHEN status != 'cancelled' THEN grand_total - paid_amount ELSE 0 END), 0) AS total_pending_due
         FROM invoices`
      )
      .get(monthPrefix, monthPrefix);

    const counts = db
      .prepare(
        `SELECT
          (SELECT COUNT(*) FROM customers) AS total_customers,
          (SELECT COUNT(*) FROM rental_items WHERE active = 1) AS total_items`
      )
      .get();

    const upcomingBookings = db
      .prepare(
        `SELECT b.*,
          (SELECT COUNT(*) FROM booking_items bi WHERE bi.booking_id = b.booking_id) AS item_count
         FROM bookings b
         WHERE b.status IN ('inquiry', 'confirmed') AND b.event_date >= ?
         ORDER BY b.event_date ASC, b.booking_id DESC
         LIMIT 8`
      )
      .all(today);

    const recentInvoices = db
      .prepare(
        `SELECT invoice_id, invoice_number, customer_name_snapshot, customer_phone_snapshot,
                event_date, invoice_date, grand_total, paid_amount, payment_status, status
         FROM invoices
         ORDER BY invoice_id DESC
         LIMIT 6`
      )
      .all();

    const todayStock = getStockAvailability(db, { startDate: today, endDate: today });
    const lowAvailable = todayStock
      .filter((i) => i.usable_quantity > 0 && i.available_quantity / i.usable_quantity <= 0.3)
      .slice(0, 5);

    res.json({
      today,
      summary: {
        ...bookingStats,
        ...invoiceStats,
        ...counts
      },
      upcoming_bookings: upcomingBookings,
      recent_invoices: recentInvoices,
      low_stock_today: lowAvailable
    });
  });

  return router;
}
