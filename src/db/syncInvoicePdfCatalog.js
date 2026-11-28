import { initDatabase, withTransaction } from './database.js';

export const INVOICE_PDF_CATEGORIES = [
  ['टेंट और शामियाना', 'Tent & Pandal', 'टेन्ट, कगेपी, ट्रस्ट, राउंड, मैट और गैलरी', 1],
  ['बिस्तर और फर्नीचर', 'Furniture & Bedding', 'चारपाई, कुर्सी, सोफा, मेज, गद्दा, रजाई व कम्बल', 2],
  ['बर्तन और कैटरिंग', 'Utensils & Catering', 'भगोला, कराही, थार, ट्रे, बफर सेट, गैस चुल्हा व भठी', 3],
  ['लाइट, कूलर व पंखा', 'Light, Cooler & Fan', 'पंखा, बड़ा/छोटा कुलर, एल०इ०डी० काउन्टर व लाइट', 4],
  ['सजावट, गेट व सेवाएँ', 'Decoration & Services', 'मेन गेट, जयमाल सेट, मण्डप हल्दी सेट, भाड़ा मजदूरी व वेटर', 5]
];

export const INVOICE_PDF_ITEMS = [
  ['बिस्तर और फर्नीचर', 'चारपाई', 'Charpai', 'पीस', 50, 80, 0],
  ['बिस्तर और फर्नीचर', 'कुर्सी फाइबर', 'Fiber Chair', 'पीस', 10, 500, 0],
  ['बिस्तर और फर्नीचर', 'वि०आई०पि० कुर्सी', 'VIP Chair', 'पीस', 25, 200, 0],
  ['बिस्तर और फर्नीचर', 'सोफा', 'Sofa', 'पीस', 450, 15, 0],
  ['बिस्तर और फर्नीचर', 'सेन्टर टेबल', 'Center Table', 'पीस', 120, 20, 0],
  ['बिस्तर और फर्नीचर', 'मेज', 'Table', 'पीस', 80, 60, 0],
  ['बिस्तर और फर्नीचर', 'गोल मेज', 'Round Table', 'पीस', 150, 30, 0],
  ['टेंट और शामियाना', 'मैट', 'Mat', 'पीस', 250, 40, 0],
  ['बिस्तर और फर्नीचर', 'स्टेज मेज', 'Stage Table', 'पीस', 200, 10, 0],
  ['सजावट, गेट व सेवाएँ', 'मेन गेट', 'Main Gate', 'पीस', 2500, 5, 0],
  ['टेंट और शामियाना', 'ट्रस्ट', 'Truss', 'पीस', 500, 20, 0],
  ['टेंट और शामियाना', '36 फीटा राउंड', '36ft Round', 'पीस', 2000, 6, 0],
  ['टेंट और शामियाना', '18 फीटा राउंड', '18ft Round', 'पीस', 1200, 10, 0],
  ['टेंट और शामियाना', 'प्लेन टेन्ट', 'Plain Tent', 'पीस', 1000, 20, 0],
  ['टेंट और शामियाना', 'कगेपी', 'Kagepi', 'पीस', 1200, 15, 0],
  ['टेंट और शामियाना', 'कगेपी ट्रस्ट', 'Kagepi Truss', 'पीस', 1800, 10, 0],
  ['टेंट और शामियाना', 'जनवाश टेन्ट', 'Janwash Tent', 'पीस', 2500, 8, 0],
  ['टेंट और शामियाना', 'बाउन्ड्री टेन्ट', 'Boundary Tent', 'पीस', 200, 50, 0],
  ['टेंट और शामियाना', 'हलवाई टेन्ट', 'Halwai Tent', 'पीस', 800, 10, 0],
  ['टेंट और शामियाना', 'गैलरी', 'Gallery', 'पीस', 600, 15, 0],
  ['बिस्तर और फर्नीचर', 'गद्दा', 'Gadda', 'पीस', 60, 100, 0],
  ['बिस्तर और फर्नीचर', 'फोम गद्दा', 'Foam Gadda', 'पीस', 100, 60, 0],
  ['बिस्तर और फर्नीचर', 'रजाई', 'Rajai', 'पीस', 80, 100, 0],
  ['बिस्तर और फर्नीचर', 'कम्बल', 'Kambal', 'पीस', 50, 120, 0],
  ['लाइट, कूलर व पंखा', 'पंखा', 'Fan', 'पीस', 150, 30, 0],
  ['लाइट, कूलर व पंखा', 'बड़ा कुलर', 'Big Cooler', 'पीस', 600, 12, 0],
  ['लाइट, कूलर व पंखा', 'छोटा कुलर', 'Small Cooler', 'पीस', 400, 15, 0],
  ['बर्तन और कैटरिंग', 'काफी मशीन', 'Coffee Machine', 'पीस', 1200, 4, 0],
  ['बर्तन और कैटरिंग', 'भगोला', 'Bhagola', 'पीस', 150, 30, 0],
  ['बर्तन और कैटरिंग', 'कराही', 'Karahi', 'पीस', 150, 20, 0],
  ['बर्तन और कैटरिंग', 'नइया', 'Naiya', 'पीस', 120, 15, 0],
  ['बर्तन और कैटरिंग', 'डस्टवीन', 'Dustbin', 'पीस', 50, 25, 0],
  ['बर्तन और कैटरिंग', 'थार', 'Thar', 'पीस', 40, 40, 0],
  ['बर्तन और कैटरिंग', 'सर्विस ट्रे', 'Service Tray', 'पीस', 30, 50, 0],
  ['बर्तन और कैटरिंग', 'बाल्टी', 'Bucket', 'पीस', 30, 40, 0],
  ['बर्तन और कैटरिंग', 'कल्छुल', 'Kalchhul', 'पीस', 20, 40, 0],
  ['बर्तन और कैटरिंग', 'ट्रे', 'Tray', 'पीस', 25, 50, 0],
  ['बर्तन और कैटरिंग', 'बफर सेट', 'Buffer Set', 'पीस', 1500, 10, 0],
  ['बर्तन और कैटरिंग', 'ड्रम', 'Drum', 'पीस', 100, 20, 0],
  ['बर्तन और कैटरिंग', 'जग', 'Jug', 'पीस', 20, 60, 0],
  ['बर्तन और कैटरिंग', 'गैस चुल्हा', 'Gas Chulha', 'पीस', 350, 12, 0],
  ['बर्तन और कैटरिंग', 'भठी', 'Bhatthi', 'पीस', 250, 10, 0],
  ['सजावट, गेट व सेवाएँ', 'पेपर सेल साइडर', 'Paper Cell Cider', 'पीस', 500, 10, 0],
  ['लाइट, कूलर व पंखा', 'एल०इ०डी० काउन्टर', 'LED Counter', 'पीस', 2500, 4, 0],
  ['सजावट, गेट व सेवाएँ', 'जयमाल सेट', 'Jaymal Set', 'पीस', 4500, 4, 0],
  ['सजावट, गेट व सेवाएँ', 'मण्डप हल्दी सेट', 'Mandap Haldi Set', 'पीस', 3000, 5, 0],
  ['लाइट, कूलर व पंखा', 'लाइट', 'Light', 'पीस', 1500, 15, 0],
  ['सजावट, गेट व सेवाएँ', 'भाड़ा मजदूरी', 'Bhada Majdoori', 'सेवा', 500, 99, 0],
  ['सजावट, गेट व सेवाएँ', 'वेटर', 'Waiter', 'पीस', 600, 20, 0]
];

export function syncCatalogFromInvoicePdf(db) {
  withTransaction(db, () => {
    // 1. Update business_settings to match invoice.pdf
    db.prepare(
      `UPDATE business_settings
       SET name_hi = ?, name_en = ?, proprietor = ?, phone = ?, address = ?, invoice_note = ?, updated_at = datetime('now')
       WHERE business_id = 1`
    ).run(
      'मौर्या टैन्ट & लाइट हाउस',
      'Maurya Tent & Light House',
      'अमर बहादुर मौर्य',
      '9415807288',
      'लोहिन्दा चौराहा, तेजीबाजार रोड, महराजगंज, जौनपुर, उ०प्र०',
      '1. टेन्ट के किसी भी सामग्री में तोड़-फोड़ व खो जाने पर इसका जिम्मेदार स्वयं होंगे।\n2. सामग्री नुकसान होने व खो जाने पर इसका बिल भी स्वयं भुगतान करेंगे।\n3. कृपा पर्चे में दिये गये सभी सामान व सामग्री को जाँच व चेक जरुर कर लें अन्यथा आप स्वयं जिम्मेदार होगें।\n4. कृपा प्रोग्राम में आपके अनुसार जो सामग्री पर्चे में नोट है वही उपलब्ध कराया गया है।'
    );

    // 2. Clear old sample categories/items cleanly (unlink any historical refs safely first)
    db.prepare('UPDATE booking_items SET item_id = NULL').run();
    db.prepare('UPDATE invoice_lines SET item_id = NULL').run();
    db.prepare('DELETE FROM rental_items').run();
    db.prepare('DELETE FROM categories').run();

    // 3. Insert the 5 categories
    const insertCat = db.prepare(
      'INSERT INTO categories (name_hi, name_en, description, sort_order, active) VALUES (?, ?, ?, ?, 1)'
    );
    const catIds = {};
    for (const [hi, en, desc, order] of INVOICE_PDF_CATEGORIES) {
      const res = insertCat.run(hi, en, desc, order);
      catIds[hi] = Number(res.lastInsertRowid);
    }

    // 4. Insert all 49 items from invoice.pdf
    const insertItem = db.prepare(
      'INSERT INTO rental_items (category_id, name_hi, name_en, unit, rental_rate, total_quantity, damaged_quantity, active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
    );
    for (const [catName, hi, en, unit, rate, total, damaged] of INVOICE_PDF_ITEMS) {
      insertItem.run(catIds[catName], hi, en, unit, rate, total, damaged);
    }
  });
}

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  const db = initDatabase();
  syncCatalogFromInvoicePdf(db);
  console.log('Synced 5 categories and 49 items from invoice.pdf into database.');
}
