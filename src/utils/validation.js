/**
 * Centralized validation and formatting utilities (Hindi-first error messages).
 */

export const BOOKING_STATUSES = ['inquiry', 'confirmed', 'completed', 'cancelled'];
export const INVOICE_STATUSES = ['draft', 'finalized', 'cancelled'];
export const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'];
export const EVENT_TYPES = ['शादी', 'सगाई', 'गृह प्रवेश', 'दुकान उद्घाटन', 'जन्मदिन', 'अन्य'];

/**
 * Return today's date in YYYY-MM-DD for Asia/Kolkata timezone.
 * @returns {string}
 */
export function todayIST() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

/**
 * Trim string safely.
 * @param {unknown} val
 * @returns {string}
 */
export function cleanStr(val) {
  return typeof val === 'string' ? val.trim() : '';
}

/**
 * Round currency to 2 decimal places.
 * @param {number} n
 * @returns {number}
 */
export function roundCurrency(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * Normalize and validate an Indian mobile number (10 digits starting 6-9, optional +91/0).
 * @param {unknown} rawPhone
 */
export function validateIndianPhone(rawPhone) {
  const raw = cleanStr(rawPhone);
  if (!raw) {
    return { valid: false, error: 'मोबाइल नंबर आवश्यक है।' };
  }
  const digits = raw.replace(/[\s\-()]/g, '');
  let tenDigits = digits;
  if (tenDigits.startsWith('+91')) {
    tenDigits = tenDigits.slice(3);
  } else if (tenDigits.startsWith('91') && tenDigits.length === 12) {
    tenDigits = tenDigits.slice(2);
  } else if (tenDigits.startsWith('0') && tenDigits.length === 11) {
    tenDigits = tenDigits.slice(1);
  }

  if (!/^[6-9]\d{9}$/.test(tenDigits)) {
    return { valid: false, error: 'कृपया सही 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।' };
  }

  return {
    valid: true,
    normalized: tenDigits,
    display: raw
  };
}

/**
 * Validate ISO YYYY-MM-DD date string.
 * @param {unknown} rawDate
 * @param {string} fieldLabel
 */
export function validateIsoDate(rawDate, fieldLabel = 'तारीख') {
  const s = cleanStr(rawDate);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return { valid: false, error: `${fieldLabel} सही प्रारूप (YYYY-MM-DD) में होना चाहिए।` };
  }
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return { valid: false, error: `${fieldLabel} अमान्य है।` };
  }
  return { valid: true, value: s };
}

export function validatePositiveInt(val, fieldLabel = 'मात्रा') {
  const num = Number(val);
  if (!Number.isInteger(num) || num <= 0) {
    return { valid: false, error: `${fieldLabel} शून्य से बड़ी पूर्ण संख्या होनी चाहिए।` };
  }
  return { valid: true, value: num };
}

export function validateNonNegativeInt(val, fieldLabel = 'संख्या') {
  const num = Number(val);
  if (!Number.isInteger(num) || num < 0) {
    return { valid: false, error: `${fieldLabel} शून्य या उससे बड़ी पूर्ण संख्या होनी चाहिए।` };
  }
  return { valid: true, value: num };
}

export function validateNonNegativeAmount(val, fieldLabel = 'राशि') {
  if (val === undefined || val === null || val === '') {
    return { valid: true, value: 0 };
  }
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) {
    return { valid: false, error: `${fieldLabel} शून्य या उससे अधिक होनी चाहिए।` };
  }
  return { valid: true, value: roundCurrency(num) };
}

export function validateCustomerPayload(body) {
  const name = cleanStr(body?.name);
  const address = cleanStr(body?.address);
  const notes = cleanStr(body?.notes);
  if (!name) return { valid: false, error: 'ग्राहक का नाम आवश्यक है।' };

  const phoneCheck = validateIndianPhone(body?.phone);
  if (!phoneCheck.valid) return { valid: false, error: phoneCheck.error };

  return {
    valid: true,
    data: {
      name,
      phone: phoneCheck.display,
      normalized_phone: phoneCheck.normalized,
      address,
      notes
    }
  };
}

export function validateCategoryPayload(body) {
  const name_hi = cleanStr(body?.name_hi);
  const name_en = cleanStr(body?.name_en);
  const description = cleanStr(body?.description);
  const sortCheck = validateNonNegativeInt(body?.sort_order ?? 0, 'क्रम संख्या');
  if (!name_hi) return { valid: false, error: 'श्रेणी का हिंदी नाम आवश्यक है।' };
  if (!sortCheck.valid) return { valid: false, error: sortCheck.error };

  return {
    valid: true,
    data: {
      name_hi,
      name_en,
      description,
      sort_order: sortCheck.value,
      active: body?.active === 0 || body?.active === false ? 0 : 1
    }
  };
}

export function validateItemPayload(body) {
  const name_hi = cleanStr(body?.name_hi);
  const name_en = cleanStr(body?.name_en);
  const unit = cleanStr(body?.unit) || 'नग';
  const notes = cleanStr(body?.notes);
  const category_id = body?.category_id ? Number(body.category_id) : null;

  if (!name_hi) return { valid: false, error: 'सामान का हिंदी नाम आवश्यक है।' };

  const rateCheck = validateNonNegativeAmount(body?.rental_rate, 'किराया दर');
  if (!rateCheck.valid) return { valid: false, error: rateCheck.error };

  const totalCheck = validateNonNegativeInt(body?.total_quantity ?? 0, 'कुल स्टॉक');
  if (!totalCheck.valid) return { valid: false, error: totalCheck.error };

  const damagedCheck = validateNonNegativeInt(body?.damaged_quantity ?? 0, 'खराब/टूटा स्टॉक');
  if (!damagedCheck.valid) return { valid: false, error: damagedCheck.error };

  if (damagedCheck.value > totalCheck.value) {
    return { valid: false, error: 'खराब स्टॉक कुल स्टॉक से अधिक नहीं हो सकता।' };
  }

  return {
    valid: true,
    data: {
      category_id: Number.isInteger(category_id) && category_id > 0 ? category_id : null,
      name_hi,
      name_en,
      unit,
      rental_rate: rateCheck.value,
      total_quantity: totalCheck.value,
      damaged_quantity: damagedCheck.value,
      notes,
      active: body?.active === 0 || body?.active === false ? 0 : 1
    }
  };
}

export function validateBookingPayload(body) {
  const customerName = cleanStr(body?.customer_name);
  const address = cleanStr(body?.address);
  const eventType = cleanStr(body?.event_type);
  const setupTime = cleanStr(body?.setup_time);
  const notes = cleanStr(body?.notes);
  const status = cleanStr(body?.status) || 'confirmed';

  if (!customerName) return { valid: false, error: 'ग्राहक का नाम आवश्यक है।' };
  const phoneCheck = validateIndianPhone(body?.customer_phone);
  if (!phoneCheck.valid) return { valid: false, error: phoneCheck.error };
  if (!address) return { valid: false, error: 'पता / स्थान आवश्यक है।' };
  if (!eventType) return { valid: false, error: 'कार्यक्रम का प्रकार आवश्यक है।' };
  if (!BOOKING_STATUSES.includes(status)) {
    return { valid: false, error: 'अमान्य बुकिंग स्थिति।' };
  }

  const eventDateCheck = validateIsoDate(body?.event_date, 'कार्यक्रम की तारीख');
  if (!eventDateCheck.valid) return { valid: false, error: eventDateCheck.error };

  const returnDateRaw = cleanStr(body?.return_date) || eventDateCheck.value;
  const returnDateCheck = validateIsoDate(returnDateRaw, 'वापसी की तारीख');
  if (!returnDateCheck.valid) return { valid: false, error: returnDateCheck.error };
  if (returnDateCheck.value < eventDateCheck.value) {
    return { valid: false, error: 'वापसी की तारीख कार्यक्रम की तारीख से पहले नहीं हो सकती।' };
  }

  const advanceCheck = validateNonNegativeAmount(body?.advance_amount ?? 0, 'एडवांस राशि');
  if (!advanceCheck.valid) return { valid: false, error: advanceCheck.error };

  if (!Array.isArray(body?.items) || body.items.length === 0) {
    return { valid: false, error: 'कम से कम एक सामान जोड़ना आवश्यक है।' };
  }

  const normalizedItems = [];
  const seenItemIds = new Set();

  for (let i = 0; i < body.items.length; i++) {
    const line = body.items[i];
    const itemId = line?.item_id ? Number(line.item_id) : null;
    const itemName = cleanStr(line?.item_name);
    const unit = cleanStr(line?.unit) || 'नग';

    if (itemId) {
      if (seenItemIds.has(itemId)) {
        return { valid: false, error: 'एक ही सामान दो बार नहीं जोड़ा जा सकता। कृपया मात्रा बढ़ाएँ।' };
      }
      seenItemIds.add(itemId);
    } else if (!itemName) {
      return { valid: false, error: `पंक्ति ${i + 1}: सामान का नाम आवश्यक है।` };
    }

    const qtyCheck = validatePositiveInt(line?.quantity, `पंक्ति ${i + 1} की मात्रा`);
    if (!qtyCheck.valid) return { valid: false, error: qtyCheck.error };

    const rateCheck = validateNonNegativeAmount(line?.rate ?? 0, `पंक्ति ${i + 1} की दर`);
    if (!rateCheck.valid) return { valid: false, error: rateCheck.error };

    normalizedItems.push({
      item_id: itemId,
      item_name_snapshot: itemName,
      unit_snapshot: unit,
      quantity: qtyCheck.value,
      rate_snapshot: rateCheck.value
    });
  }

  return {
    valid: true,
    data: {
      customer_id: body?.customer_id ? Number(body.customer_id) : null,
      customer_name_snapshot: customerName,
      customer_phone_snapshot: phoneCheck.display,
      normalized_phone: phoneCheck.normalized,
      address_snapshot: address,
      event_date: eventDateCheck.value,
      return_date: returnDateCheck.value,
      setup_time: setupTime,
      event_type: eventType,
      status,
      advance_amount: advanceCheck.value,
      notes,
      items: normalizedItems
    }
  };
}

export function validateInvoicePayload(body) {
  const customerName = cleanStr(body?.customer_name);
  const address = cleanStr(body?.address);
  const eventType = cleanStr(body?.event_type);
  const notes = cleanStr(body?.notes);
  const status = cleanStr(body?.status) || 'finalized';

  if (!customerName) return { valid: false, error: 'ग्राहक का नाम आवश्यक है।' };
  const phoneCheck = validateIndianPhone(body?.customer_phone);
  if (!phoneCheck.valid) return { valid: false, error: phoneCheck.error };
  if (!address) return { valid: false, error: 'पता आवश्यक है।' };
  if (!eventType) return { valid: false, error: 'कार्यक्रम का प्रकार आवश्यक है।' };
  if (!INVOICE_STATUSES.includes(status)) {
    return { valid: false, error: 'अमान्य बिल स्थिति।' };
  }

  const invoiceDateCheck = validateIsoDate(body?.invoice_date || todayIST(), 'बिल की तारीख');
  if (!invoiceDateCheck.valid) return { valid: false, error: invoiceDateCheck.error };

  const eventDateCheck = validateIsoDate(body?.event_date, 'कार्यक्रम की तारीख');
  if (!eventDateCheck.valid) return { valid: false, error: eventDateCheck.error };

  const laborCheck = validateNonNegativeAmount(body?.labor_charge ?? 0, 'लेबर / मजदूरी');
  if (!laborCheck.valid) return { valid: false, error: laborCheck.error };

  const transportCheck = validateNonNegativeAmount(body?.transport_charge ?? 0, 'भाड़ा / ट्रांसपोर्ट');
  if (!transportCheck.valid) return { valid: false, error: transportCheck.error };

  const discountCheck = validateNonNegativeAmount(body?.discount ?? 0, 'छूट');
  if (!discountCheck.valid) return { valid: false, error: discountCheck.error };

  if (!Array.isArray(body?.items) || body.items.length === 0) {
    return { valid: false, error: 'बिल में कम से कम एक सामान होना आवश्यक है।' };
  }

  const lines = [];
  let subtotal = 0;

  for (let i = 0; i < body.items.length; i++) {
    const line = body.items[i];
    const itemId = line?.item_id ? Number(line.item_id) : null;
    const itemName = cleanStr(line?.item_name);
    const unit = cleanStr(line?.unit) || 'नग';

    if (!itemId && !itemName) {
      return { valid: false, error: `पंक्ति ${i + 1}: सामान का नाम आवश्यक है।` };
    }

    const qtyCheck = validatePositiveInt(line?.quantity, `पंक्ति ${i + 1} की मात्रा`);
    if (!qtyCheck.valid) return { valid: false, error: qtyCheck.error };

    const rateCheck = validateNonNegativeAmount(line?.rate, `पंक्ति ${i + 1} की दर`);
    if (!rateCheck.valid) return { valid: false, error: rateCheck.error };

    const lineTotal = roundCurrency(qtyCheck.value * rateCheck.value);
    subtotal = roundCurrency(subtotal + lineTotal);

    lines.push({
      item_id: itemId,
      item_name_snapshot: itemName,
      unit_snapshot: unit,
      quantity: qtyCheck.value,
      rate: rateCheck.value,
      line_total: lineTotal
    });
  }

  const totalBeforeDiscount = roundCurrency(subtotal + laborCheck.value + transportCheck.value);
  if (discountCheck.value > totalBeforeDiscount) {
    return { valid: false, error: 'छूट की राशि कुल बिल राशि से अधिक नहीं हो सकती।' };
  }

  const grandTotal = roundCurrency(totalBeforeDiscount - discountCheck.value);
  const paidCheck = validateNonNegativeAmount(body?.paid_amount ?? 0, 'प्राप्त राशि');
  if (!paidCheck.valid) return { valid: false, error: paidCheck.error };

  if (paidCheck.value > grandTotal) {
    return { valid: false, error: 'प्राप्त राशि कुल बिल राशि से अधिक नहीं हो सकती।' };
  }

  let paymentStatus = 'unpaid';
  if (grandTotal === 0 || paidCheck.value >= grandTotal) {
    paymentStatus = 'paid';
  } else if (paidCheck.value > 0) {
    paymentStatus = 'partial';
  }

  return {
    valid: true,
    data: {
      booking_id: body?.booking_id ? Number(body.booking_id) : null,
      customer_id: body?.customer_id ? Number(body.customer_id) : null,
      customer_name_snapshot: customerName,
      customer_phone_snapshot: phoneCheck.display,
      normalized_phone: phoneCheck.normalized,
      address_snapshot: address,
      invoice_date: invoiceDateCheck.value,
      event_date: eventDateCheck.value,
      event_type: eventType,
      subtotal,
      labor_charge: laborCheck.value,
      transport_charge: transportCheck.value,
      discount: discountCheck.value,
      grand_total: grandTotal,
      paid_amount: paidCheck.value,
      payment_status: paymentStatus,
      status,
      notes,
      lines
    }
  };
}

export function validateSettingsPayload(body) {
  const name_hi = cleanStr(body?.name_hi);
  const name_en = cleanStr(body?.name_en) || 'Maurya Tent House';
  const proprietor = cleanStr(body?.proprietor);
  const address = cleanStr(body?.address);
  const invoice_note = cleanStr(body?.invoice_note);
  const booking_prefix = cleanStr(body?.booking_prefix).toUpperCase() || 'BKG';
  const invoice_prefix = cleanStr(body?.invoice_prefix).toUpperCase() || 'INV';
  const default_language = body?.default_language === 'en' ? 'en' : 'hi';

  if (!name_hi) return { valid: false, error: 'दुकान का हिंदी नाम आवश्यक है।' };
  if (!proprietor) return { valid: false, error: 'प्रोपराइटर / मालिक का नाम आवश्यक है।' };
  const phoneCheck = validateIndianPhone(body?.phone);
  if (!phoneCheck.valid) return { valid: false, error: phoneCheck.error };
  if (!address) return { valid: false, error: 'दुकान का पता आवश्यक है।' };

  return {
    valid: true,
    data: {
      name_hi,
      name_en,
      proprietor,
      phone: phoneCheck.display,
      address,
      invoice_note,
      booking_prefix,
      invoice_prefix,
      default_language
    }
  };
}
