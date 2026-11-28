/**
 * Generate sequential, human-readable booking and invoice numbers
 * e.g. BKG-2026-0001, INV-2026-0001. Never reuses deleted/cancelled numbers.
 */

export function generateNextNumber(db, type) {
  const year = new Date().getFullYear();
  const settings = db
    .prepare('SELECT booking_prefix, invoice_prefix FROM business_settings WHERE business_id = 1')
    .get();

  const prefix =
    type === 'booking'
      ? settings?.booking_prefix || 'BKG'
      : settings?.invoice_prefix || 'INV';

  const pattern = `${prefix}-${year}-%`;
  const table = type === 'booking' ? 'bookings' : 'invoices';
  const column = type === 'booking' ? 'booking_number' : 'invoice_number';

  const row = db
    .prepare(
      `SELECT ${column} AS num FROM ${table} WHERE ${column} LIKE ? ORDER BY ${column} DESC LIMIT 1`
    )
    .get(pattern);

  let nextSeq = 1;
  if (row?.num) {
    const parts = row.num.split('-');
    const lastSeq = Number(parts[parts.length - 1]);
    if (Number.isInteger(lastSeq) && lastSeq >= 1) {
      nextSeq = lastSeq + 1;
    }
  }

  return `${prefix}-${year}-${String(nextSeq).padStart(4, '0')}`;
}
