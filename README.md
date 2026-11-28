# मौर्य टेंट हाउस — हिंदी एडमिन पैनल (Maurya Tent House Admin Panel)

Node.js, Express और SQLite (SQL डेटाबेस) पर आधारित आधुनिक, हिंदी-प्रमुख (Hindi-first) टेंट हाउस प्रबंधन और बिलिंग एडमिन पैनल। यह डेस्कटॉप और टैबलेट दोनों पर आसान उपयोग के लिए बनाया गया है।

## मुख्य विशेषताएँ (Features)
- **सुरक्षित एडमिन लॉगिन**: `scrypt` पासवर्ड हैशिंग, HTTP-only सेशन कुकी, SQLite में सेशन स्टोरेज और लॉगिन रेट-लिमिटिंग।
- **मुख्य पन्ना (Dashboard)**: आगामी बुकिंग, हाल के बिल, मासिक बिलिंग, कुल बकाया और आज कम उपलब्धता वाले सामान का सारांश।
- **बुकिंग प्रबंधन (Bookings)**: खोज, स्थिति फ़िल्टर (`पूछताछ`, `पक्की बुकिंग`, `पूर्ण`, `रद्द`), ग्राहक ऑटो-फ़िल, तारीख के अनुसार लाइव स्टॉक जाँच और एक क्लिक में **बुकिंग से बिल** बनाना।
- **बिल / रसीद (Invoices)**: स्वतः गणना (`सामान योग + लेबर + भाड़ा - छूट`), आंशिक/पूर्ण भुगतान ट्रैकिंग और प्रिंट/PDF के लिए हिंदी बिल प्रीव्यू।
- **सामान, श्रेणियाँ व स्टॉक उपलब्धता**: कुल स्टॉक, खराब स्टॉक और किसी भी तारीख पर आरक्षित व उपलब्ध स्टॉक की लाइव गणना।
- **ग्राहक प्रबंधन**: ग्राहक सूची, मोबाइल नंबर सत्यापन (+91 / 10 अंक) और प्रत्येक ग्राहक की पिछली बुकिंग व बिल का इतिहास।
- **रिपोर्ट व एक्सपोर्ट**: तारीख के अनुसार आय, शीर्ष सामान, बकाया सूची और Excel के लिए UTF-8 BOM सहित CSV डाउनलोड।
- **दुकान की जानकारी**: दुकान का नाम, मालिक, मोबाइल, पता, बिल के नियम-शर्तें और पासवर्ड बदलने की सुविधा।

## आवश्यकताएँ (Prerequisites)
- **Node.js v22+** (इस प्रोजेक्ट में Node.js v24 के अंतर्निर्मित `node:sqlite` का उपयोग किया गया है, इसलिए अलग से C++ बिल्ड टूल्स की आवश्यकता नहीं है।)
- **npm**

## सेटअप और चलाने के निर्देश (Setup Instructions)

1. **डिपेंडेंसी इंस्टॉल करें:**
   ```bash
   npm install
   ```

2. **पर्यावरण चर (Environment Variables) — वैकल्पिक:**
   `.env.example` की तरह आप `PORT`, `DB_PATH`, `DEFAULT_ADMIN_USER`, `DEFAULT_ADMIN_PASS` सेट कर सकते हैं।
   डिफ़ॉल्ट रूप से डेटाबेस `./data/maurya_tent_house.db` में अपने-आप बन जाता है।

3. **सैंपल डेटा जोड़ें (वैकल्पिक — सर्वर पहली बार चलने पर भी ऑटो-सीड होता है):**
   ```bash
   npm run seed
   ```

4. **सर्वर शुरू करें:**
   ```bash
   npm start
   ```
   ब्राउज़र में खोलें: `http://localhost:3000`

   - **डिफ़ॉल्ट यूज़रनेम:** `admin`
   - **डिफ़ॉल्ट पासवर्ड:** `maurya1234`  
   *(सुरक्षा के लिए पहली बार लॉगिन करने के बाद `दुकान की जानकारी` टैब से पासवर्ड अवश्य बदलें।)*

5. **टेस्ट चलाएँ:**
   ```bash
   npm test
   ```

## डेटाबेस स्कीमा (Database Schema)
पूरा SQL स्कीमा [`db/schema.sql`](db/schema.sql) में परिभाषित है:
- `admins`, `sessions` — एडमिन उपयोगकर्ता और लॉगिन सत्र
- `business_settings` — दुकान का नाम, पता, मालिक, बिल प्रीफिक्स और शर्तें
- `categories`, `rental_items` — सामान श्रेणियाँ, किराया दर, कुल व खराब स्टॉक
- `customers` — ग्राहक विवरण और सामान्यीकृत मोबाइल नंबर
- `bookings`, `booking_items` — बुकिंग रिकॉर्ड और सामान स्नैपशॉट
- `invoices`, `invoice_lines` — बिल रिकॉर्ड, शुल्क, छूट, भुगतान स्थिति और लाइन स्नैपशॉट

## प्रमुख API एंडपॉइंट्स
- `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password`
- `GET /api/dashboard`
- `GET/POST/PUT/DELETE /api/categories`
- `GET/POST/PUT/DELETE /api/items`, `GET /api/items/availability?date=YYYY-MM-DD`
- `GET/POST/PUT/DELETE /api/customers`, `GET /api/customers/:id`
- `GET/POST/PUT/DELETE /api/bookings`, `PATCH /api/bookings/:id/status`
- `GET/POST/PUT/DELETE /api/invoices`, `PATCH /api/invoices/:id/payment`
- `GET /api/reports/summary`, `GET /api/reports/export/csv`
- `GET/PUT /api/settings`
