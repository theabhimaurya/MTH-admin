/**
 * Resolve or create a customer record when saving a booking or invoice.
 * If customer_id is given and exists, returns it. Otherwise checks normalized_phone
 * + exact name match, or inserts a new customer record.
 */
export function resolveOrCreateCustomer(db, { customer_id, name, phone, normalized_phone, address }) {
  if (customer_id) {
    const existing = db.prepare('SELECT customer_id FROM customers WHERE customer_id = ?').get(customer_id);
    if (existing) {
      return existing.customer_id;
    }
  }

  const byPhoneAndName = db
    .prepare('SELECT customer_id FROM customers WHERE normalized_phone = ? AND LOWER(name) = LOWER(?) LIMIT 1')
    .get(normalized_phone, name);
  if (byPhoneAndName) {
    return byPhoneAndName.customer_id;
  }

  const res = db
    .prepare('INSERT INTO customers (name, phone, normalized_phone, address) VALUES (?, ?, ?, ?)')
    .run(name, phone, normalized_phone, address || '');
  return Number(res.lastInsertRowid);
}
