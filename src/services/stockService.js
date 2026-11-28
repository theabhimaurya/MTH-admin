import { todayIST } from '../utils/validation.js';

/**
 * Compute stock availability for all active items (or a single item) on a given date range.
 * Overlapping bookings with status IN ('inquiry', 'confirmed') count as reserved.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ startDate?: string, endDate?: string, excludeBookingId?: number | null, categoryId?: number | null, search?: string }} opts
 */
export function getStockAvailability(db, opts = {}) {
  const startDate = opts.startDate || todayIST();
  const endDate = opts.endDate || startDate;
  const excludeBookingId = opts.excludeBookingId ? Number(opts.excludeBookingId) : 0;

  let whereClause = 'WHERE i.active = 1';
  const params = [endDate, startDate, excludeBookingId];

  if (opts.categoryId) {
    whereClause += ' AND i.category_id = ?';
    params.push(Number(opts.categoryId));
  }
  if (opts.search) {
    whereClause += ' AND (i.name_hi LIKE ? OR i.name_en LIKE ?)';
    const q = `%${opts.search.trim()}%`;
    params.push(q, q);
  }

  const rows = db
    .prepare(
      `SELECT
        i.item_id,
        i.category_id,
        c.name_hi AS category_name,
        i.name_hi,
        i.name_en,
        i.unit,
        i.rental_rate,
        i.total_quantity,
        i.damaged_quantity,
        (i.total_quantity - i.damaged_quantity) AS usable_quantity,
        COALESCE(SUM(
          CASE
            WHEN b.booking_id IS NOT NULL THEN bi.quantity
            ELSE 0
          END
        ), 0) AS reserved_quantity
      FROM rental_items i
      LEFT JOIN categories c ON c.category_id = i.category_id
      LEFT JOIN booking_items bi ON bi.item_id = i.item_id
      LEFT JOIN bookings b ON b.booking_id = bi.booking_id
        AND b.status IN ('inquiry', 'confirmed')
        AND b.event_date <= ?
        AND b.return_date >= ?
        AND b.booking_id != ?
      ${whereClause}
      GROUP BY i.item_id
      ORDER BY c.sort_order ASC, i.name_hi ASC`
    )
    .all(...params);

  return rows.map((r) => ({
    ...r,
    available_quantity: Math.max(0, r.usable_quantity - r.reserved_quantity),
    query_start_date: startDate,
    query_end_date: endDate
  }));
}
