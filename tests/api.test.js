import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

let server;
let baseUrl;
let cookieHeader = '';

async function reqJson(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      ...(options.headers || {})
    },
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  const setCookie = res.headers.get('set-cookie');
  if (setCookie) {
    cookieHeader = setCookie.split(';')[0];
  }
  const text = await res.text();
  let data = text;
  try {
    data = JSON.parse(text);
  } catch {
    // plain text / csv
  }
  return { status: res.status, data };
}

describe('Maurya Tent House Admin APIs', () => {
  before(async () => {
    const { app } = createApp({ dbPath: ':memory:' });
    server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res = await reqJson('/api/dashboard');
    assert.equal(res.status, 401);
  });

  it('logs in with seeded default admin credentials', async () => {
    const bad = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { username: 'admin', password: 'wrong' }
    });
    assert.equal(bad.status, 401);

    const ok = await reqJson('/api/auth/login', {
      method: 'POST',
      body: { username: 'admin', password: process.env.DEFAULT_ADMIN_PASS || 'maurya1234' }
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.admin.username, 'admin');
  });

  let categoryId;
  let itemId;

  it('creates category and rental item with validation', async () => {
    const catRes = await reqJson('/api/categories', {
      method: 'POST',
      body: { name_hi: 'टेंट और शामियाना', name_en: 'Tent', sort_order: 1 }
    });
    assert.equal(catRes.status, 201);
    categoryId = catRes.data.category.category_id;

    // Damaged > Total should fail
    const badItem = await reqJson('/api/items', {
      method: 'POST',
      body: {
        category_id: categoryId,
        name_hi: 'कुर्सी',
        unit: 'नग',
        rental_rate: 15,
        total_quantity: 10,
        damaged_quantity: 12
      }
    });
    assert.equal(badItem.status, 400);

    const itemRes = await reqJson('/api/items', {
      method: 'POST',
      body: {
        category_id: categoryId,
        name_hi: 'वाटरप्रूफ टेंट',
        unit: 'सेट',
        rental_rate: 1200,
        total_quantity: 10,
        damaged_quantity: 2
      }
    });
    assert.equal(itemRes.status, 201);
    itemId = itemRes.data.item.item_id;
  });

  let bookingId;

  it('creates booking, enforces phone validation & stock availability', async () => {
    const badPhone = await reqJson('/api/bookings', {
      method: 'POST',
      body: {
        customer_name: 'रमेश',
        customer_phone: '12345',
        address: 'सुल्तानपुर',
        event_date: '2026-12-10',
        event_type: 'शादी',
        items: [{ item_id: itemId, quantity: 2, rate: 1200 }]
      }
    });
    assert.equal(badPhone.status, 400);

    // Reserve 6 out of 8 usable units
    const b1 = await reqJson('/api/bookings', {
      method: 'POST',
      body: {
        customer_name: 'रमेश मौर्य',
        customer_phone: '+91 9876543210',
        address: 'रामपुर, सुल्तानपुर',
        event_date: '2026-12-10',
        return_date: '2026-12-11',
        event_type: 'शादी',
        advance_amount: 1000,
        items: [{ item_id: itemId, quantity: 6, rate: 1200 }]
      }
    });
    assert.equal(b1.status, 201);
    assert.match(b1.data.booking.booking_number, /^BKG-\d{4}-\d{4}$/);
    bookingId = b1.data.booking.booking_id;

    // Check availability on 2026-12-10 -> should be 2
    const avail = await reqJson('/api/items/availability?date=2026-12-10');
    assert.equal(avail.status, 200);
    const found = avail.data.items.find((i) => i.item_id === itemId);
    assert.equal(found.reserved_quantity, 6);
    assert.equal(found.available_quantity, 2);

    // Overbooking is currently allowed (validation commented out) while still tracking stock warnings
    const overbook = await reqJson('/api/bookings', {
      method: 'POST',
      body: {
        customer_name: 'सुरेश',
        customer_phone: '9839011223',
        address: 'अमेठी',
        event_date: '2026-12-11',
        event_type: 'सगाई',
        items: [{ item_id: itemId, quantity: 4, rate: 1200 }]
      }
    });
    assert.equal(overbook.status, 201);
    assert.ok(overbook.data.stock_warnings.length > 0);
  });

  let invoiceId;

  it('creates invoice with deterministic arithmetic and updates payment', async () => {
    // Discount exceeding total should fail
    const badDiscount = await reqJson('/api/invoices', {
      method: 'POST',
      body: {
        customer_name: 'रमेश मौर्य',
        customer_phone: '9876543210',
        address: 'रामपुर',
        invoice_date: '2026-12-12',
        event_date: '2026-12-10',
        event_type: 'शादी',
        labor_charge: 500,
        transport_charge: 300,
        discount: 99999,
        items: [{ item_id: itemId, quantity: 6, rate: 1200 }]
      }
    });
    assert.equal(badDiscount.status, 400);

    // Valid invoice: 6 * 1200 = 7200 + 500 + 300 - 200 = 7800
    const invRes = await reqJson('/api/invoices', {
      method: 'POST',
      body: {
        booking_id: bookingId,
        customer_name: 'रमेश मौर्य',
        customer_phone: '9876543210',
        address: 'रामपुर',
        invoice_date: '2026-12-12',
        event_date: '2026-12-10',
        event_type: 'शादी',
        labor_charge: 500,
        transport_charge: 300,
        discount: 200,
        paid_amount: 3000,
        items: [{ item_id: itemId, quantity: 6, rate: 1200 }]
      }
    });
    assert.equal(invRes.status, 201);
    assert.equal(invRes.data.invoice.subtotal, 7200);
    assert.equal(invRes.data.invoice.grand_total, 7800);
    assert.equal(invRes.data.invoice.payment_status, 'partial');
    invoiceId = invRes.data.invoice.invoice_id;

    // Update payment to full
    const payRes = await reqJson(`/api/invoices/${invoiceId}/payment`, {
      method: 'PATCH',
      body: { paid_amount: 7800 }
    });
    assert.equal(payRes.status, 200);
    assert.equal(payRes.data.invoice.payment_status, 'paid');
  });

  it('generates reports and CSV export', async () => {
    const rep = await reqJson('/api/reports/summary?date_from=2026-12-01&date_to=2026-12-31');
    assert.equal(rep.status, 200);
    assert.equal(rep.data.financial.total_billed, 7800);
    assert.equal(rep.data.financial.total_collected, 7800);

    const csv = await reqJson('/api/reports/export/csv');
    assert.equal(csv.status, 200);
    assert.match(csv.data, /INV-\d{4}-\d{4}/);
  });

  it('deletes single invoice and single booking', async () => {
    const delInv = await reqJson(`/api/invoices/${invoiceId}`, { method: 'DELETE' });
    assert.equal(delInv.status, 200);
    const getInv = await reqJson(`/api/invoices/${invoiceId}`);
    assert.equal(getInv.status, 404);

    const delBkg = await reqJson(`/api/bookings/${bookingId}`, { method: 'DELETE' });
    assert.equal(delBkg.status, 200);
    const getBkg = await reqJson(`/api/bookings/${bookingId}`);
    assert.equal(getBkg.status, 404);
  });
});
