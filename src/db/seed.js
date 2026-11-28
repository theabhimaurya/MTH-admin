import { hashPassword } from '../utils/auth.js';
import { initDatabase, withTransaction } from './database.js';
import { todayIST } from '../utils/validation.js';
import { INVOICE_PDF_CATEGORIES, INVOICE_PDF_ITEMS } from './syncInvoicePdfCatalog.js';

export const DEFAULT_EVENT_TYPES = [
  ['Wedding Programs / शादी कार्यक्रम', 'Engagement', 'सगाई', 1],
  ['Wedding Programs / शादी कार्यक्रम', 'Tilak', 'तिलक', 2],
  ['Wedding Programs / शादी कार्यक्रम', 'Haldi', 'हल्दी', 3],
  ['Wedding Programs / शादी कार्यक्रम', 'Mehndi', 'मेहंदी', 4],
  ['Wedding Programs / शादी कार्यक्रम', 'Sangeet', 'संगीत', 5],
  ['Wedding Programs / शादी कार्यक्रम', 'Baraat', 'बारात', 6],
  ['Wedding Programs / शादी कार्यक्रम', 'Jaimala', 'जयमाल', 7],
  ['Wedding Programs / शादी कार्यक्रम', 'Marriage', 'विवाह', 8],
  ['Wedding Programs / शादी कार्यक्रम', 'Reception', 'रिसेप्शन', 9],
  ['Wedding Programs / शादी कार्यक्रम', 'Vidaai', 'विदाई', 10],

  ['Religious Programs / धार्मिक कार्यक्रम', 'Satyanarayan Katha', 'सत्यनारायण कथा', 11],
  ['Religious Programs / धार्मिक कार्यक्रम', 'Havan Yagya', 'हवन / यज्ञ', 12],
  ['Religious Programs / धार्मिक कार्यक्रम', 'Bhagwat Katha', 'भागवत कथा', 13],
  ['Religious Programs / धार्मिक कार्यक्रम', 'Ram Katha', 'राम कथा', 14],
  ['Religious Programs / धार्मिक कार्यक्रम', 'Kirtan', 'कीर्तन', 15],
  ['Religious Programs / धार्मिक कार्यक्रम', 'Jagran', 'जागरण', 16],
  ['Religious Programs / धार्मिक कार्यक्रम', 'Puja Path', 'पूजा पाठ', 17],

  ['Condolence Programs / शोक कार्यक्रम', 'Shok Sabha', 'शोक सभा', 18],
  ['Condolence Programs / शोक कार्यक्रम', 'Terahvi', 'तेरहवीं', 19],
  ['Condolence Programs / शोक कार्यक्रम', 'Brahmbhoj', 'ब्रह्मभोज', 20],
  ['Condolence Programs / शोक कार्यक्रम', 'Barsi', 'बरसी', 21],
  ['Condolence Programs / शोक कार्यक्रम', 'Shradhanjali Sabha', 'श्रद्धांजलि सभा', 22],

  ['Social Programs / सामाजिक कार्यक्रम', 'Birthday', 'जन्मदिन', 23],
  ['Social Programs / सामाजिक कार्यक्रम', 'Naamkaran', 'नामकरण', 24],
  ['Social Programs / सामाजिक कार्यक्रम', 'Mundan', 'मुंडन', 25],
  ['Social Programs / सामाजिक कार्यक्रम', 'Chhath Puja', 'छठ पूजा', 26],
  ['Social Programs / सामाजिक कार्यक्रम', 'Durga Puja', 'दुर्गा पूजा', 27],
  ['Social Programs / सामाजिक कार्यक्रम', 'Ganesh Puja', 'गणेश पूजा', 28],

  ['Business Programs / व्यावसायिक कार्यक्रम', 'Shop Opening', 'दुकान उद्घाटन', 29],
  ['Business Programs / व्यावसायिक कार्यक्रम', 'Foundation Ceremony', 'शिलान्यास', 30],
  ['Business Programs / व्यावसायिक कार्यक्रम', 'Meeting', 'मीटिंग', 31],
  ['Business Programs / व्यावसायिक कार्यक्रम', 'Seminar', 'सेमिनार', 32],
  ['Business Programs / व्यावसायिक कार्यक्रम', 'Conference', 'कॉन्फ्रेंस', 33],
  ['Business Programs / व्यावसायिक कार्यक्रम', 'Product Launch', 'प्रोडक्ट लॉन्च', 34]
];

/**
 * Ensure at least one admin user and business_settings row exist.
 * Safe to call on every server startup.
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function ensureBootstrapData(db) {
  const adminCount = db.prepare('SELECT COUNT(*) AS cnt FROM admins').get().cnt;
  if (adminCount === 0) {
    const defaultUser = process.env.DEFAULT_ADMIN_USER || 'admin';
    const defaultPass = process.env.DEFAULT_ADMIN_PASS || 'maurya1234';
    db.prepare(
      'INSERT INTO admins (username, full_name, password_hash, role) VALUES (?, ?, ?, ?)'
    ).run(defaultUser, 'मौर्य टेंट हाउस एडमिन', hashPassword(defaultPass), 'owner');
  }

  const settings = db.prepare('SELECT business_id FROM business_settings WHERE business_id = 1').get();
  if (!settings) {
    db.prepare(
      `INSERT INTO business_settings (
        business_id, name_hi, name_en, proprietor, phone, address,
        invoice_note, currency_symbol, booking_prefix, invoice_prefix, default_language
      ) VALUES (1, ?, ?, ?, ?, ?, ?, '₹', 'BKG', 'INV', 'hi')`
    ).run(
      'मौर्या टैन्ट & लाइट हाउस',
      'Maurya Tent & Light House',
      'अमर बहादुर मौर्य',
      '9415807288',
      'लोहिन्दा चौराहा, तेजीबाजार रोड, महराजगंज, जौनपुर, उ०प्र०',
      '1. टेन्ट के किसी भी सामग्री में तोड़-फोड़ व खो जाने पर इसका जिम्मेदार स्वयं होंगे।\n2. सामग्री नुकसान होने व खो जाने पर इसका बिल भी स्वयं भुगतान करेंगे।\n3. कृपा पर्चे में दिये गये सभी सामान व सामग्री को जाँच व चेक जरुर कर लें अन्यथा आप स्वयं जिम्मेदार होगें।\n4. कृपा प्रोग्राम में आपके अनुसार जो सामग्री पर्चे में नोट है वही उपलब्ध कराया गया है।'
    );
  }

  const eventCount = db.prepare('SELECT COUNT(*) AS cnt FROM event_types').get().cnt;
  if (eventCount === 0) {
    const insertEvent = db.prepare(
      'INSERT INTO event_types (group_name, name_en, name_hi, sort_order) VALUES (?, ?, ?, ?)'
    );
    for (const [grp, en, hi, order] of DEFAULT_EVENT_TYPES) {
      insertEvent.run(grp, en, hi, order);
    }
  }
}

/**
 * Seed realistic Hindi sample data if the catalog/customers are empty.
 * @param {import('node:sqlite').DatabaseSync} db
 */
export function seedSampleData(db) {
  ensureBootstrapData(db);

  const catCount = db.prepare('SELECT COUNT(*) AS cnt FROM categories').get().cnt;
  if (catCount > 0) {
    return { seeded: false, message: 'डेटाबेस में पहले से डेटा मौजूद है।' };
  }

  withTransaction(db, () => {
    const insertCat = db.prepare(
      'INSERT INTO categories (name_hi, name_en, description, sort_order) VALUES (?, ?, ?, ?)'
    );
    const catIds = {};
    for (const [hi, en, desc, order] of INVOICE_PDF_CATEGORIES) {
      const res = insertCat.run(hi, en, desc, order);
      catIds[hi] = Number(res.lastInsertRowid);
    }

    const insertItem = db.prepare(
      'INSERT INTO rental_items (category_id, name_hi, name_en, unit, rental_rate, total_quantity, damaged_quantity) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    const itemIds = {};
    for (const [catName, hi, en, unit, rate, total, damaged] of INVOICE_PDF_ITEMS) {
      const res = insertItem.run(catIds[catName], hi, en, unit, rate, total, damaged);
      itemIds[hi] = Number(res.lastInsertRowid);
    }

    const customers = [
      ['राजेश कुमार वर्मा', '9839011223', '9839011223', 'ग्राम रामपुर कलां, सुल्तानपुर', 'नियमित ग्राहक'],
      ['सुनीता देवी यादव', '9415022334', '9415022334', 'शिव नगर कॉलोनी, सुल्तानपुर', ''],
      ['अमित सिंह', '9919033445', '9919033445', 'बाजार चौक, अमेठी रोड', '']
    ];
    const insertCust = db.prepare(
      'INSERT INTO customers (name, phone, normalized_phone, address, notes) VALUES (?, ?, ?, ?, ?)'
    );
    const custIds = customers.map((c) => Number(insertCust.run(...c).lastInsertRowid));

    const today = todayIST();
    const d1 = addDays(today, 2);
    const d2 = addDays(today, 5);
    const past = addDays(today, -3);

    // Sample Bookings
    const b1 = db
      .prepare(
        `INSERT INTO bookings (
          booking_number, customer_id, customer_name_snapshot, customer_phone_snapshot,
          address_snapshot, event_date, return_date, setup_time, event_type, status, advance_amount, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'BKG-2026-0001',
        custIds[0],
        'राजेश कुमार वर्मा',
        '9839011223',
        'ग्राम रामपुर कलां, सुल्तानपुर',
        d1,
        d1,
        'सुबह 09:00 बजे',
        'शादी',
        'confirmed',
        2000,
        'शामियाना मुख्य द्वार के पास लगाना है'
      ).lastInsertRowid;

    db.prepare(
      'INSERT INTO booking_items (booking_id, item_id, item_name_snapshot, unit_snapshot, quantity, rate_snapshot) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(b1, itemIds['प्लेन टेन्ट'], 'प्लेन टेन्ट', 'पीस', 4, 1000);
    db.prepare(
      'INSERT INTO booking_items (booking_id, item_id, item_name_snapshot, unit_snapshot, quantity, rate_snapshot) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(b1, itemIds['वि०आई०पि० कुर्सी'], 'वि०आई०पि० कुर्सी', 'नग', 100, 25);

    const b2 = db
      .prepare(
        `INSERT INTO bookings (
          booking_number, customer_id, customer_name_snapshot, customer_phone_snapshot,
          address_snapshot, event_date, return_date, setup_time, event_type, status, advance_amount, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'BKG-2026-0002',
        custIds[1],
        'सुनीता देवी यादव',
        '9415022334',
        'शिव नगर कॉलोनी, जौनपुर',
        d2,
        d2,
        'दोपहर 02:00 बजे',
        'गृह प्रवेश',
        'inquiry',
        500,
        ''
      ).lastInsertRowid;

    db.prepare(
      'INSERT INTO booking_items (booking_id, item_id, item_name_snapshot, unit_snapshot, quantity, rate_snapshot) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(b2, itemIds['कुर्सी फाइबर'], 'कुर्सी फाइबर', 'नग', 60, 10);

    // Sample Invoice
    const inv1 = db
      .prepare(
        `INSERT INTO invoices (
          invoice_number, booking_id, customer_id, customer_name_snapshot, customer_phone_snapshot,
          address_snapshot, invoice_date, event_date, event_type, subtotal, labor_charge,
          transport_charge, discount, grand_total, paid_amount, payment_status, status, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'INV-2026-0001',
        null,
        custIds[2],
        'अमित सिंह',
        '9919033445',
        'बाजार चौक, महराजगंज',
        past,
        past,
        'दुकान उद्घाटन',
        2200,
        300,
        200,
        100,
        2600,
        2600,
        'paid',
        'finalized',
        'समय पर भुगतान प्राप्त'
      ).lastInsertRowid;

    db.prepare(
      'INSERT INTO invoice_lines (invoice_id, item_id, item_name_snapshot, unit_snapshot, quantity, rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(inv1, itemIds['प्लेन टेन्ट'], 'प्लेन टेन्ट', 'पीस', 2, 1000, 2000);
    db.prepare(
      'INSERT INTO invoice_lines (invoice_id, item_id, item_name_snapshot, unit_snapshot, quantity, rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(inv1, itemIds['कुर्सी फाइबर'], 'कुर्सी फाइबर', 'नग', 20, 10, 200);
  });

  return { seeded: true, message: 'सैंपल डेटा सफलतापूर्वक जोड़ दिया गया।' };
}

function addDays(isoDate, delta) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  return dt.toISOString().slice(0, 10);
}

// Run directly via `npm run seed`
if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const db = initDatabase();
  const res = seedSampleData(db);
  console.log(res.message);
}
