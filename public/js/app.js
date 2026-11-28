import { api, setUnauthorizedHandler } from './api.js';

const EVENT_TYPES = ['शादी', 'सगाई', 'गृह प्रवेश', 'दुकान उद्घाटन', 'जन्मदिन', 'अन्य'];
const BOOKING_STATUS_LABELS = {
  inquiry: 'पूछताछ',
  confirmed: 'पक्की बुकिंग',
  completed: 'पूर्ण',
  cancelled: 'रद्द'
};
const PAYMENT_STATUS_LABELS = {
  unpaid: 'बकाया',
  partial: 'आंशिक भुगतान',
  paid: 'पूर्ण भुगतान'
};

const state = {
  admin: null,
  currentView: 'dashboard',
  settings: null,
  categories: [],
  eventTypes: [],
  items: [],
  customers: []
};

function renderEventTypeOptions(selectedValue) {
  const list = state.eventTypes || [];
  if (list.length === 0) {
    return EVENT_TYPES.map(
      (t) => `<option value="${t}" ${selectedValue === t ? 'selected' : ''}>${t}</option>`
    ).join('');
  }

  const groups = new Map();
  let matched = false;
  for (const et of list) {
    if (!groups.has(et.group_name)) groups.set(et.group_name, []);
    groups.get(et.group_name).push(et);
  }

  let html = '';
  for (const [grpName, items] of groups.entries()) {
    html += `<optgroup label="${esc(grpName)}">`;
    for (const et of items) {
      const val = `${et.name_en} / ${et.name_hi}`;
      const isSel = selectedValue === val || selectedValue === et.name_hi || selectedValue === et.name_en;
      if (isSel) matched = true;
      html += `<option value="${esc(val)}" ${isSel ? 'selected' : ''}>${esc(val)}</option>`;
    }
    html += '</optgroup>';
  }

  if (selectedValue && !matched) {
    html = `<option value="${esc(selectedValue)}" selected>${esc(selectedValue)}</option>` + html;
  }
  return html;
}

const $ = (sel) => document.querySelector(sel);
const viewContainer = $('#view-container');

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtCurrency(val) {
  const num = Number(val || 0);
  return '₹' + num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

function todayIST() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function showToast(msg, type = 'success') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  $('#toast-container').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

let activeRecognition = null;

function attachHindiVoiceTyping(rootEl) {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const targets = rootEl.querySelectorAll(
    '.field input[type="text"], .field input:not([type]), .field textarea'
  );

  targets.forEach((el) => {
    if (el.readOnly || el.disabled || el.dataset.noVoice === '1') return;
    if (el.parentElement?.classList.contains('voice-input-wrap')) return;
    if (el.parentElement?.classList.contains('password-wrap')) return;

    const wrap = document.createElement('div');
    wrap.className = 'voice-input-wrap';
    el.parentNode.insertBefore(wrap, el);
    wrap.appendChild(el);

    const micBtn = document.createElement('button');
    micBtn.type = 'button';
    micBtn.className = 'voice-btn';
    micBtn.title = 'बोलकर हिंदी में लिखें (Speak in Hindi)';
    micBtn.setAttribute('aria-label', 'बोलकर हिंदी में लिखें');
    micBtn.textContent = '🎤';
    wrap.appendChild(micBtn);

    micBtn.addEventListener('click', async () => {
      if (!window.isSecureContext) {
        showToast('वॉइस टाइपिंग केवल localhost या HTTPS पर काम करती है।', 'error');
        return;
      }
      if (!SpeechRec) {
        showToast('इस ब्राउज़र में बोलकर लिखने की सुविधा उपलब्ध नहीं है। कृपया Google Chrome या Edge उपयोग करें।', 'error');
        return;
      }

      if (micBtn.classList.contains('listening') && activeRecognition) {
        try {
          activeRecognition.stop();
        } catch {
          // ignore
        }
        return;
      }

      if (activeRecognition) {
        try {
          activeRecognition.abort();
        } catch {
          // ignore
        }
        activeRecognition = null;
      }

      const rec = new SpeechRec();
      rec.lang = 'hi-IN';
      rec.interimResults = true;
      rec.continuous = true;
      rec.maxAlternatives = 1;
      activeRecognition = rec;

      const baseValue = el.value.trim();
      let finalTranscript = '';
      let heardSound = false;
      let gotResult = false;
      el.focus();

      rec.onstart = () => {
        micBtn.classList.add('listening');
        micBtn.textContent = '⏹️';
        showToast('सुन रहा हूँ... हिंदी में बोलें (रोकने के लिए ⏹️ दबाएँ)', 'success');
      };

      rec.onsoundstart = () => {
        heardSound = true;
      };

      rec.onspeechstart = () => {
        heardSound = true;
      };

      rec.onresult = (event) => {
        gotResult = true;
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const text = event.results[i][0].transcript;
          if (event.results[i].isFinal) {
            finalTranscript += (finalTranscript ? ' ' : '') + text.trim();
          } else {
            interim += text;
          }
        }
        const combined = [baseValue, finalTranscript, interim.trim()].filter(Boolean).join(' ');
        el.value = combined;
        el.dispatchEvent(new Event('input', { bubbles: true }));
      };

      rec.onerror = (event) => {
        const code = event.error || 'unknown';
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          showToast('माइक्रोफ़ोन की अनुमति नहीं मिली। Chrome में 🔒 आइकन से माइक Allow करें।', 'error');
        } else if (code === 'audio-capture') {
          showToast('माइक्रोफ़ोन नहीं मिला या बंद है। कृपया माइक कनेक्ट/ऑन करें।', 'error');
        } else if (code === 'network') {
          showToast('नेटवर्क त्रुटि: Chrome वॉइस टाइपिंग के लिए इंटरनेट कनेक्शन आवश्यक है।', 'error');
        } else if (code === 'no-speech') {
          showToast('माइक से कोई आवाज़ नहीं सुनाई दी। कृपया Chrome/Windows में सही माइक चुनें।', 'error');
        } else if (code !== 'aborted') {
          showToast(`आवाज़ पहचानने में त्रुटि (${code})। कृपया पुनः प्रयास करें।`, 'error');
        }
      };

      rec.onend = () => {
        micBtn.classList.remove('listening');
        micBtn.textContent = '🎤';
        if (activeRecognition === rec) activeRecognition = null;
        if (!gotResult && !heardSound) {
          showToast('माइक से आवाज़ नहीं आ रही है — Chrome में सही माइक्रोफ़ोन इनपुट चेक करें।', 'error');
        }
      };

      try {
        rec.start();
      } catch (err) {
        micBtn.classList.remove('listening');
        micBtn.textContent = '🎤';
        activeRecognition = null;
        showToast(`माइक शुरू नहीं हो सका: ${err.message}`, 'error');
      }
    });
  });
}

function openModal(title, html) {
  $('#modal-title').textContent = title;
  $('#modal-body').innerHTML = html;
  $('#modal-backdrop').classList.remove('hidden');
  attachHindiVoiceTyping($('#modal-body'));
}

function closeModal() {
  if (activeRecognition) {
    try {
      activeRecognition.stop();
    } catch {
      // ignore
    }
  }
  $('#modal-backdrop').classList.add('hidden');
  $('#modal-body').innerHTML = '';
}

function openConfirmModal(title, message, confirmLabel, onConfirm) {
  openModal(
    title,
    `
    <div class="form-stack">
      <p style="margin:0; font-size:15.5px;">${esc(message)}</p>
      <div style="display:flex; gap:10px; justify-content:flex-end; margin-top:8px;">
        <button type="button" class="btn btn-outline" id="confirm-no-btn">रद्द करें</button>
        <button type="button" class="btn btn-danger" id="confirm-yes-btn">${esc(confirmLabel)}</button>
      </div>
    </div>
  `
  );
  $('#confirm-no-btn').addEventListener('click', closeModal);
  $('#confirm-yes-btn').addEventListener('click', async () => {
    const yesBtn = $('#confirm-yes-btn');
    yesBtn.disabled = true;
    try {
      await onConfirm();
      closeModal();
    } catch (err) {
      yesBtn.disabled = false;
      showToast(err.message || 'त्रुटि हुई।', 'error');
    }
  });
}

function showLogin() {
  state.admin = null;
  $('#app-shell').classList.add('hidden');
  $('#login-screen').classList.remove('hidden');
}

function showApp() {
  $('#login-screen').classList.add('hidden');
  $('#app-shell').classList.remove('hidden');
  $('#admin-name-label').textContent = state.admin?.full_name || 'एडमिन';
  $('#topbar-date').textContent = new Date().toLocaleDateString('hi-IN', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  });
}

async function loadReferenceData() {
  const [catRes, evRes, itemRes, custRes, setRes] = await Promise.all([
    api('/api/categories'),
    api('/api/event-types'),
    api('/api/items'),
    api('/api/customers'),
    api('/api/settings')
  ]);
  state.categories = catRes.categories;
  state.eventTypes = evRes.event_types || [];
  state.items = itemRes.items;
  state.customers = custRes.customers;
  state.settings = setRes.settings;
  if (state.settings?.name_hi) {
    $('#sidebar-shop-name').textContent = state.settings.name_hi;
  }
}

const VIEW_TITLES = {
  dashboard: 'मुख्य पन्ना (डैशबोर्ड)',
  bookings: 'बुकिंग प्रबंधन',
  invoices: 'बिल एवं रसीद',
  items: 'सामान व स्टॉक उपलब्धता',
  categories: 'सामान श्रेणियाँ',
  'event-types': 'कार्यक्रम के प्रकार (Event Types)',
  customers: 'ग्राहक सूची',
  reports: 'व्यापार रिपोर्ट',
  settings: 'दुकान की जानकारी व सेटिंग्स'
};

async function navigate(view) {
  state.currentView = view;
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === view);
  });
  $('#page-title').textContent = VIEW_TITLES[view] || 'एडमिन पैनल';
  closeSidebar();
  viewContainer.innerHTML = '<div class="card">लोड हो रहा है...</div>';

  try {
    if (view === 'dashboard') await renderDashboard();
    else if (view === 'bookings') await renderBookings();
    else if (view === 'invoices') await renderInvoices();
    else if (view === 'items') await renderItems();
    else if (view === 'categories') await renderCategories();
    else if (view === 'event-types') await renderEventTypes();
    else if (view === 'customers') await renderCustomers();
    else if (view === 'reports') await renderReports();
    else if (view === 'settings') await renderSettings();
  } catch (err) {
    viewContainer.innerHTML = `<div class="alert alert-error">${esc(err.message)}</div>`;
  }
}

function closeSidebar() {
  $('#sidebar').classList.remove('open');
  $('#sidebar-backdrop').classList.add('hidden');
}

// ==================== DASHBOARD ====================
async function renderDashboard() {
  const data = await api('/api/dashboard');
  const s = data.summary;

  viewContainer.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">आगामी बुकिंग</div>
        <div class="stat-value">${s.upcoming_count}</div>
        <div class="stat-sub">आज के कार्यक्रम: ${s.today_count}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">इस माह के बिल</div>
        <div class="stat-value">${s.monthly_invoices}</div>
        <div class="stat-sub">कुल बिलिंग: ${fmtCurrency(s.monthly_billed)}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">कुल बकाया राशि</div>
        <div class="stat-value" style="color:var(--danger)">${fmtCurrency(s.total_pending_due)}</div>
        <div class="stat-sub">ग्राहकों से लेना शेष</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">कुल ग्राहक व सामान</div>
        <div class="stat-value">${s.total_customers} / ${s.total_items}</div>
        <div class="stat-sub">पंजीकृत ग्राहक / सक्रिय सामान</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">📅 आगामी बुकिंग</h3>
          <button class="btn btn-sm btn-outline" id="dash-view-bookings">सभी देखें</button>
        </div>
        ${data.upcoming_bookings.length === 0
      ? '<div class="empty-state">अभी कोई आगामी बुकिंग नहीं है।</div>'
      : `<div class="table-wrap"><table>
                <thead><tr><th>बुकिंग नं.</th><th>ग्राहक</th><th>तारीख</th><th>स्थिति</th></tr></thead>
                <tbody>
                  ${data.upcoming_bookings
        .map(
          (b) => `<tr>
                        <td><strong>${esc(b.booking_number)}</strong></td>
                        <td>${esc(b.customer_name_snapshot)}<br><small>${esc(b.event_type)}</small></td>
                        <td>${esc(b.event_date)}</td>
                        <td><span class="badge badge-${b.status}">${BOOKING_STATUS_LABELS[b.status] || b.status}</span></td>
                      </tr>`
        )
        .join('')}
                </tbody>
              </table></div>`
    }
      </div>

      <div class="card">
        <div class="card-header">
          <h3 class="card-title">🧾 हाल के बिल</h3>
          <button class="btn btn-sm btn-outline" id="dash-view-invoices">सभी देखें</button>
        </div>
        ${data.recent_invoices.length === 0
      ? '<div class="empty-state">अभी कोई बिल नहीं बना है।</div>'
      : `<div class="table-wrap"><table>
                <thead><tr><th>बिल नं.</th><th>ग्राहक</th><th class="text-right">राशि</th><th>भुगतान</th></tr></thead>
                <tbody>
                  ${data.recent_invoices
        .map(
          (inv) => `<tr>
                        <td><strong>${esc(inv.invoice_number)}</strong><br><small>${esc(inv.invoice_date)}</small></td>
                        <td>${esc(inv.customer_name_snapshot)}</td>
                        <td class="text-right"><strong>${fmtCurrency(inv.grand_total)}</strong></td>
                        <td><span class="badge badge-${inv.payment_status}">${PAYMENT_STATUS_LABELS[inv.payment_status] || inv.payment_status}</span></td>
                      </tr>`
        )
        .join('')}
                </tbody>
              </table></div>`
    }
      </div>
    </div>

    ${data.low_stock_today.length > 0
      ? `<div class="card">
            <div class="card-header"><h3 class="card-title">⚠️ आज कम उपलब्धता वाले सामान</h3></div>
            <div class="table-wrap"><table>
              <thead><tr><th>सामान</th><th>कुल सही स्टॉक</th><th>आज आरक्षित</th><th>आज उपलब्ध</th></tr></thead>
              <tbody>
                ${data.low_stock_today
        .map(
          (i) => `<tr>
                      <td>${esc(i.name_hi)}</td>
                      <td>${i.usable_quantity} ${esc(i.unit)}</td>
                      <td>${i.reserved_quantity} ${esc(i.unit)}</td>
                      <td><strong style="color:var(--danger)">${i.available_quantity} ${esc(i.unit)}</strong></td>
                    </tr>`
        )
        .join('')}
              </tbody>
            </table></div>
          </div>`
      : ''
    }
  `;

  $('#dash-view-bookings')?.addEventListener('click', () => navigate('bookings'));
  $('#dash-view-invoices')?.addEventListener('click', () => navigate('invoices'));
}

// ==================== BOOKINGS ====================
async function renderBookings() {
  viewContainer.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="bkg-search" class="search-input" type="search" placeholder="बुकिंग नं., ग्राहक नाम या मोबाइल से खोजें..." />
          <select id="bkg-status-filter">
            <option value="all">सभी स्थिति</option>
            <option value="upcoming">आगामी (पूछताछ/पक्की)</option>
            <option value="confirmed">पक्की बुकिंग</option>
            <option value="inquiry">पूछताछ</option>
            <option value="completed">पूर्ण</option>
            <option value="cancelled">रद्द</option>
          </select>
        </div>
        <button id="btn-add-booking" class="btn btn-primary">➕ नई बुकिंग बनाएँ</button>
      </div>
      <div id="bookings-table-wrap"></div>
    </div>
  `;

  const loadList = async () => {
    const search = $('#bkg-search').value.trim();
    const status = $('#bkg-status-filter').value;
    const qs = new URLSearchParams({ search, status }).toString();
    const { bookings } = await api(`/api/bookings?${qs}`);

    if (bookings.length === 0) {
      $('#bookings-table-wrap').innerHTML = '<div class="empty-state">कोई बुकिंग नहीं मिली।</div>';
      return;
    }

    $('#bookings-table-wrap').innerHTML = `
      <div class="table-wrap"><table>
        <thead>
          <tr>
            <th>बुकिंग नं.</th><th>ग्राहक व मोबाइल</th><th>कार्यक्रम तारीख</th>
            <th>कार्यक्रम</th><th>अनुमानित राशि</th><th>स्थिति</th><th>कार्रवाई</th>
          </tr>
        </thead>
        <tbody>
          ${bookings
        .map(
          (b) => `<tr>
                <td><strong>${esc(b.booking_number)}</strong></td>
                <td>${esc(b.customer_name_snapshot)}<br><small>${esc(b.customer_phone_snapshot)}</small></td>
                <td>${esc(b.event_date)}</td>
                <td>${esc(b.event_type)}<br><small>${b.item_count} सामान</small></td>
                <td>${fmtCurrency(b.estimated_total)}<br><small>एडवांस: ${fmtCurrency(b.advance_amount)}</small></td>
                <td><span class="badge badge-${b.status}">${BOOKING_STATUS_LABELS[b.status] || b.status}</span></td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-outline" data-edit-bkg="${b.booking_id}">✏️ बदलें</button>
                  <button class="btn btn-sm btn-secondary" data-bill-bkg="${b.booking_id}">🧾 बिल बनाएँ</button>
                  <button class="btn btn-sm btn-outline" data-staff-bkg="${b.booking_id}">👷 स्टाफ पर्ची</button>
                  ${b.status !== 'cancelled'
              ? `<button class="btn btn-sm btn-outline" data-cancel-bkg="${b.booking_id}">रद्द</button>`
              : ''
            }
                  <button class="btn btn-sm btn-danger" data-del-bkg="${b.booking_id}">🗑️ हटाएँ</button>
                </td>
              </tr>`
        )
        .join('')}
        </tbody>
      </table></div>
    `;

    document.querySelectorAll('[data-edit-bkg]').forEach((btn) =>
      btn.addEventListener('click', () => openBookingModal(Number(btn.dataset.editBkg)))
    );
    document.querySelectorAll('[data-bill-bkg]').forEach((btn) =>
      btn.addEventListener('click', () => convertBookingToInvoice(Number(btn.dataset.billBkg)))
    );
    document.querySelectorAll('[data-staff-bkg]').forEach((btn) =>
      btn.addEventListener('click', () => openStaffBookingPreview(Number(btn.dataset.staffBkg)))
    );
    document.querySelectorAll('[data-cancel-bkg]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const id = btn.dataset.cancelBkg;
        openConfirmModal(
          'बुकिंग रद्द करें',
          'क्या आप वाकई इस बुकिंग को रद्द (Cancel) करना चाहते हैं?',
          'हाँ, रद्द करें',
          async () => {
            await api(`/api/bookings/${id}/status`, {
              method: 'PATCH',
              body: { status: 'cancelled' }
            });
            showToast('बुकिंग रद्द कर दी गई।');
            await loadList();
          }
        );
      })
    );
    document.querySelectorAll('[data-del-bkg]').forEach((btn) =>
      btn.addEventListener('click', () => {
        const id = btn.dataset.delBkg;
        openConfirmModal(
          'बुकिंग हटाएँ',
          'क्या आप वाकई इस बुकिंग को स्थायी रूप से हटाना (Delete) चाहते हैं?',
          '🗑️ हाँ, हटाएँ',
          async () => {
            const res = await api(`/api/bookings/${id}`, { method: 'DELETE' });
            showToast(res.message || 'बुकिंग हटा दी गई।');
            await loadList();
          }
        );
      })
    );
  };

  $('#bkg-search').addEventListener('input', loadList);
  $('#bkg-status-filter').addEventListener('change', loadList);
  $('#btn-add-booking').addEventListener('click', () => openBookingModal());
  await loadList();
}

const ITEM_ICON_MAP = {
  'चारपाई': 'चारपाई.png',
  'कुर्सी फाइबर': 'फाइबर कुर्सी.png',
  'फाइबर कुर्सी': 'फाइबर कुर्सी.png',
  'वि०आई०पि० कुर्सी': 'VIP कुर्सी.png',
  'VIP कुर्सी': 'VIP कुर्सी.png',
  'सोफा': 'सोफा.png',
  'सेन्टर टेबल': 'सेंटर टेबल.png',
  'सेंटर टेबल': 'सेंटर टेबल.png',
  'मेज': 'मेज.png',
  'गोल मेज': 'गोल मेज.png',
  'मैट': 'मैट.png',
  'स्टेज मेज': 'स्टेज मेज.png',
  'मेन गेट': 'मेन गेट.png',
  'ट्रस्ट': 'ट्रस्ट.png',
  '36 फीटा राउंड': '36 फीट राउंड.png',
  '36 फीट राउंड': '36 फीट राउंड.png',
  '18 फीटा राउंड': '18 फीट राउंड.png',
  '18 फीट राउंड': '18 फीट राउंड.png',
  'प्लेन टेन्ट': 'प्लेन टेंट.png',
  'प्लेन टेंट': 'प्लेन टेंट.png',
  'कगेपी': 'कनोपी.png',
  'कनोपी': 'कनोपी.png',
  'कगेपी ट्रस्ट': 'कनोपी ट्रस्ट.png',
  'कनोपी ट्रस्ट': 'कनोपी ट्रस्ट.png',
  'जनवाश टेन्ट': 'जनवाश टेंट.png',
  'जनवाश टेंट': 'जनवाश टेंट.png',
  'बाउन्ड्री टेन्ट': 'बाउंड्री टेंट.png',
  'बाउंड्री टेंट': 'बाउंड्री टेंट.png',
  'हलवाई टेन्ट': 'हलवाई टेंट.png',
  'हलवाई टेंट': 'हलवाई टेंट.png',
  'गैलरी': 'गैलरी.png',
  'गद्दा': 'गद्दा.png',
  'फोम गद्दा': 'फोम गद्दा.png',
  'रजाई': 'रजाई.png',
  'कम्बल': 'कंबल.png',
  'कंबल': 'कंबल.png',
  'पंखा': 'पंखा.png',
  'बड़ा कुलर': 'बड़ा कुलर.png',
  'छोटा कुलर': 'छोटा कुलर.png',
  'काफी मशीन': 'कॉफी मशीन.png',
  'कॉफी मशीन': 'कॉफी मशीन.png',
  'भगोला': 'भगोना.png',
  'भगोना': 'भगोना.png',
  'कराही': 'कराही.png',
  'नइया': 'नइया.png',
  'डस्टवीन': 'डस्टबिन.png',
  'डस्टबिन': 'डस्टबिन.png',
  'थार': 'थार.png',
  'सर्विस ट्रे': 'सर्विस ट्रे.png',
  'बाल्टी': 'बाल्टी.png',
  'कल्छुल': 'कलछुल.png',
  'कलछुल': 'कलछुल.png',
  'ट्रे': 'ट्रे.png',
  'बफर सेट': 'बफर सेट.png',
  'ड्रम': 'ड्रम.png',
  'जग': 'जग.png',
  'गैस चुल्हा': 'गैस चूल्हा.png',
  'गैस चूल्हा': 'गैस चूल्हा.png',
  'भठी': 'भट्टी.png',
  'भट्टी': 'भट्टी.png',
  'पेपर सेल साइडर': 'पेपर सेल साइडर.png',
  'एल०इ०डी० काउन्टर': 'LED काउंटर.png',
  'LED काउंटर': 'LED काउंटर.png',
  'जयमाल सेट': 'जयमाल सेट.png',
  'मण्डप हल्दी सेट': 'मंडप हल्दी सेट.png',
  'मंडप हल्दी सेट': 'मंडप हल्दी सेट.png',
  'लाइट': 'लाइट.png',
  'भाड़ा मजदूरी': 'अन्य.png',
  'वेटर': 'वेटर.png'
};

function getItemIconUrl(nameHi) {
  const file = ITEM_ICON_MAP[String(nameHi || '').trim()] || 'अन्य.png';
  return `/icons/${encodeURIComponent(file)}`;
}

function openVisualItemPicker(availItems, currentLines, onConfirm) {
  const overlay = $('#item-picker-overlay');
  const cartMap = new Map();
  for (const l of currentLines) {
    if (l.item_id && Number(l.quantity) > 0) {
      cartMap.set(Number(l.item_id), {
        item_id: Number(l.item_id),
        item_name: l.item_name,
        unit: l.unit || 'पीस',
        quantity: Number(l.quantity),
        rate: Number(l.rate || 0)
      });
    }
  }

  let searchQuery = '';

  const renderPicker = () => {
    const prevCatalogScroll = overlay.querySelector('.picker-catalog')?.scrollTop || 0;
    const prevCartScroll = overlay.querySelector('.picker-cart-list')?.scrollTop || 0;
    const prevBodyScroll = overlay.querySelector('.picker-body')?.scrollTop || 0;

    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? availItems.filter(
        (i) =>
          i.name_hi.toLowerCase().includes(q) ||
          (i.name_en && i.name_en.toLowerCase().includes(q))
      )
      : availItems;

    // Group by category_name
    const groups = new Map();
    for (const item of filtered) {
      const cat = item.category_name || 'अन्य सामान';
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(item);
    }

    let catalogHtml = '';
    for (const [catName, catItems] of groups.entries()) {
      catalogHtml += `
        <div class="picker-cat-title">${esc(catName)}</div>
        <div class="picker-grid">
          ${catItems
          .map((it) => {
            const inCart = cartMap.get(it.item_id);
            const qty = inCart ? inCart.quantity : 0;
            return `
              <div class="picker-card ${qty > 0 ? 'selected' : ''}">
                ${qty > 0 ? '<span class="picker-check">✓</span>' : ''}
                <div class="picker-icon-box">
                  <img src="${getItemIconUrl(it.name_hi)}" alt="${esc(it.name_hi)}" loading="lazy" />
                </div>
                <div class="picker-item-name">${esc(it.name_hi)}</div>
                <div class="picker-item-meta">उपलब्ध: ${it.available_quantity} | ₹${it.rental_rate}</div>
                <div class="picker-stepper">
                  <button type="button" class="picker-step-btn minus" data-pk-minus="${it.item_id}">−</button>
                  <input type="number" min="0" class="picker-qty-input" data-pk-input="${it.item_id}" value="${qty}" />
                  <button type="button" class="picker-step-btn" data-pk-plus="${it.item_id}">+</button>
                </div>
              </div>`;
          })
          .join('')}
        </div>`;
    }

    const cartEntries = Array.from(cartMap.values());
    const totalQty = cartEntries.reduce((s, x) => s + x.quantity, 0);
    const totalAmt = cartEntries.reduce((s, x) => s + x.quantity * x.rate, 0);

    overlay.innerHTML = `
      <div class="picker-window">
      <div class="picker-topbar">
        <button type="button" id="picker-back-btn" class="picker-back-btn">
          <span class="picker-back-icon">‹</span>
          <span>नई बुकिंग</span>
        </button>
        <div class="picker-shop-badge">🏠 ${esc(state.settings?.name_hi || 'मौर्य टेंट हाउस')}</div>
      </div>
      <div class="picker-body">
        <div class="picker-catalog">
          <div class="picker-catalog-header">
            <h2>सामान चुनें</h2>
            <input id="picker-search-input" class="picker-search" type="search" placeholder="सामान खोजें..." value="${esc(searchQuery)}" />
            <span style="color:#6b7280; font-weight:600;">${availItems.length} सामान</span>
          </div>
          ${catalogHtml || '<div class="empty-state">कोई सामान नहीं मिला।</div>'}
        </div>

        <aside class="picker-cart">
          <div class="picker-cart-header">
            <div class="picker-cart-icon">🛒</div>
            <div>
              <div style="font-weight:700; font-size:16px;">आपका कार्ट</div>
              <div style="font-size:12.5px; color:#6b7280;">${cartEntries.length} तरह के सामान</div>
            </div>
          </div>
          <div class="picker-cart-list">
            ${cartEntries.length === 0
        ? '<div class="empty-state" style="padding:24px 8px;">अभी कोई सामान नहीं चुना गया। बाएँ से + दबाकर सामान जोड़ें।</div>'
        : cartEntries
          .map(
            (c) => `
                  <div class="picker-cart-row">
                    <div class="picker-cart-row-top">
                      <img src="${getItemIconUrl(c.item_name)}" alt="" />
                      <div style="flex:1; font-weight:700; font-size:14px;">${esc(c.item_name)}<br><small style="font-weight:500; color:#6b7280;">₹${c.rate} / ${esc(c.unit)}</small></div>
                      <button type="button" class="btn-icon" style="min-width:34px; min-height:34px; border:none;" data-pk-del="${c.item_id}">🗑️</button>
                    </div>
                    <div class="picker-stepper" style="padding-top:0;">
                      <button type="button" class="picker-step-btn minus" data-pk-minus="${c.item_id}">−</button>
                      <input type="number" min="0" class="picker-qty-input" data-pk-input="${c.item_id}" value="${c.quantity}" />
                      <button type="button" class="picker-step-btn" data-pk-plus="${c.item_id}">+</button>
                    </div>
                  </div>`
          )
          .join('')
      }
          </div>
          <div class="picker-cart-footer">
            <div style="display:flex; justify-content:space-between; font-size:14px; margin-bottom:4px;">
              <span>कुल मात्रा</span><strong>${totalQty}</strong>
            </div>
            <div style="display:flex; justify-content:space-between; font-size:15px;">
              <span>अनुमानित किराया</span><strong style="color:#144534;">${fmtCurrency(totalAmt)}</strong>
            </div>
            <button type="button" id="picker-continue-btn" class="picker-continue-btn">बुकिंग जारी रखें →</button>
          </div>
        </aside>
      </div>
      </div>
    `;

    const setQty = (itemId, newQty) => {
      const qty = Math.max(0, Math.floor(Number(newQty) || 0));
      if (qty === 0) {
        cartMap.delete(itemId);
      } else {
        const it = availItems.find((x) => x.item_id === itemId);
        if (it) {
          const prev = cartMap.get(itemId);
          cartMap.set(itemId, {
            item_id: it.item_id,
            item_name: it.name_hi,
            unit: it.unit,
            quantity: qty,
            rate: prev ? prev.rate : it.rental_rate
          });
        }
      }
      renderPicker();
    };

    $('#picker-search-input').addEventListener('input', (e) => {
      searchQuery = e.target.value;
      const pos = e.target.selectionStart;
      renderPicker();
      const inp = $('#picker-search-input');
      inp.focus();
      inp.setSelectionRange(pos, pos);
    });

    overlay.querySelectorAll('[data-pk-plus]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = Number(b.dataset.pkPlus);
        setQty(id, (cartMap.get(id)?.quantity || 0) + 1);
      })
    );
    overlay.querySelectorAll('[data-pk-minus]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = Number(b.dataset.pkMinus);
        setQty(id, (cartMap.get(id)?.quantity || 0) - 1);
      })
    );
    overlay.querySelectorAll('[data-pk-input]').forEach((inp) =>
      inp.addEventListener('change', () => {
        setQty(Number(inp.dataset.pkInput), inp.value);
      })
    );
    overlay.querySelectorAll('[data-pk-del]').forEach((b) =>
      b.addEventListener('click', () => setQty(Number(b.dataset.pkDel), 0))
    );

    const finish = () => {
      overlay.classList.add('hidden');
      overlay.innerHTML = '';
      onConfirm(Array.from(cartMap.values()));
    };

    $('#picker-back-btn').addEventListener('click', finish);
    $('#picker-continue-btn').addEventListener('click', finish);

    const catEl = overlay.querySelector('.picker-catalog');
    const cartEl = overlay.querySelector('.picker-cart-list');
    const bodyEl = overlay.querySelector('.picker-body');
    if (catEl) catEl.scrollTop = prevCatalogScroll;
    if (cartEl) cartEl.scrollTop = prevCartScroll;
    if (bodyEl) bodyEl.scrollTop = prevBodyScroll;
  };

  overlay.classList.remove('hidden');
  renderPicker();
}

async function openBookingModal(bookingId = null) {
  await loadReferenceData();
  let existing = null;
  let existingItems = [];
  if (bookingId) {
    const res = await api(`/api/bookings/${bookingId}`);
    existing = res.booking;
    existingItems = res.items;
  }

  const today = todayIST();
  const initialDate = existing?.event_date || today;
  const availRes = await api(
    `/api/items/availability?date=${initialDate}&exclude_booking_id=${bookingId || ''}`
  );
  let availItems = availRes.items;

  let lines = existingItems.length
    ? existingItems.map((l) => ({
      item_id: l.item_id || '',
      item_name: l.item_name_snapshot,
      unit: l.unit_snapshot,
      quantity: l.quantity,
      rate: l.rate_snapshot
    }))
    : [];

  openModal(
    bookingId ? `बुकिंग बदलें (${existing.booking_number})` : 'नई बुकिंग बनाएँ',
    `
    <form id="booking-form" class="form-stack">
      <div id="bkg-form-err" class="alert alert-error hidden"></div>
      <div class="field">
        <label>पुराना ग्राहक चुनें (वैकल्पिक — विवरण अपने-आप भर जाएगा)</label>
        <select id="bkg-cust-select">
          <option value="">-- नया ग्राहक / स्वयं लिखें --</option>
          ${state.customers
      .map(
        (c) => `<option value="${c.customer_id}" ${existing?.customer_id === c.customer_id ? 'selected' : ''
          }>${esc(c.name)} (${esc(c.phone)})</option>`
      )
      .join('')}
        </select>
      </div>

      <div class="form-grid">
        <div class="field">
          <label>ग्राहक का नाम *</label>
          <input id="bkg-cust-name" required value="${esc(existing?.customer_name_snapshot || '')}" />
        </div>
        <div class="field">
          <label>मोबाइल नंबर *</label>
          <input id="bkg-cust-phone" required placeholder="10 अंकों का नंबर" value="${esc(existing?.customer_phone_snapshot || '')}" />
        </div>
        <div class="field">
          <label>कार्यक्रम की तारीख *</label>
          <input id="bkg-event-date" type="date" required value="${esc(initialDate)}" />
        </div>
        <div class="field">
          <label>वापसी की तारीख *</label>
          <input id="bkg-return-date" type="date" required value="${esc(existing?.return_date || initialDate)}" />
        </div>
        <div class="field">
          <label>कार्यक्रम का प्रकार *</label>
          <select id="bkg-event-type">
            ${renderEventTypeOptions(existing?.event_type)}
          </select>
        </div>
        <div class="field">
          <label>स्थिति</label>
          <select id="bkg-status">
            <option value="confirmed" ${existing?.status === 'confirmed' ? 'selected' : ''}>पक्की बुकिंग</option>
            <option value="inquiry" ${existing?.status === 'inquiry' ? 'selected' : ''}>पूछताछ</option>
            <option value="completed" ${existing?.status === 'completed' ? 'selected' : ''}>पूर्ण</option>
            <option value="cancelled" ${existing?.status === 'cancelled' ? 'selected' : ''}>रद्द</option>
          </select>
        </div>
        <div class="field">
          <label>एडवांस राशि (₹)</label>
          <input id="bkg-advance" type="number" min="0" step="1" value="${existing?.advance_amount ?? 0}" />
        </div>
        <div class="field">
          <label>सजावट / डिलीवरी समय</label>
          <input id="bkg-setup-time" placeholder="जैसे: सुबह 9 बजे" value="${esc(existing?.setup_time || '')}" />
        </div>
      </div>

      <div class="field">
        <label>कार्यक्रम स्थल / पूरा पता *</label>
        <input id="bkg-address" required value="${esc(existing?.address_snapshot || '')}" />
      </div>

      <div class="line-items-box">
        <div class="card-header" style="margin-bottom:0;">
          <strong>सामान सूची (उस तारीख पर उपलब्ध स्टॉक के साथ)</strong>
          <button type="button" id="bkg-add-line" class="btn btn-sm btn-primary">➕ सामान जोड़ें</button>
        </div>
        <div id="bkg-lines"></div>
      </div>

      <div class="field">
        <label>विशेष टिप्पणी / नोट</label>
        <textarea id="bkg-notes">${esc(existing?.notes || '')}</textarea>
      </div>

      <div style="display:flex; gap:10px; justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="bkg-cancel-btn">बंद करें</button>
        <button type="submit" class="btn btn-primary">💾 बुकिंग सहेजें</button>
      </div>
    </form>
  `
  );

  const renderLines = () => {
    if (lines.length === 0) {
      $('#bkg-lines').innerHTML = '';
      return;
    }

    const totalAmt = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.rate || 0), 0);
    $('#bkg-lines').innerHTML = `
      <div class="table-wrap" style="margin-top:10px;">
        <table>
          <thead><tr><th>सामान</th><th class="text-right">मात्रा</th><th class="text-right">दर (₹)</th><th class="text-right">योग</th><th></th></tr></thead>
          <tbody>
            ${lines
        .map(
          (l, idx) => `<tr>
                  <td><strong>${esc(l.item_name)}</strong></td>
                  <td class="text-right">${l.quantity} ${esc(l.unit)}</td>
                  <td class="text-right"><input type="number" min="0" style="width:82px; padding:4px 6px; border:1px solid var(--border); border-radius:6px; text-align:right;" data-bkg-rate="${idx}" value="${l.rate}" /></td>
                  <td class="text-right"><strong data-bkg-row-total="${idx}">${fmtCurrency(l.quantity * l.rate)}</strong></td>
                  <td class="text-right"><button type="button" class="btn btn-sm btn-danger" data-bkg-del="${idx}">🗑️</button></td>
                </tr>`
        )
        .join('')}
            <tr>
              <td colspan="3" class="text-right"><strong>कुल अनुमानित किराया:</strong></td>
              <td class="text-right"><strong id="bkg-lines-grand">${fmtCurrency(totalAmt)}</strong></td>
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;

    document.querySelectorAll('[data-bkg-rate]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.bkgRate);
        lines[idx].rate = Number(e.target.value || 0);
        const rowTot = document.querySelector(`[data-bkg-row-total="${idx}"]`);
        if (rowTot) rowTot.textContent = fmtCurrency(lines[idx].quantity * lines[idx].rate);
        const g = lines.reduce((s, l) => s + Number(l.quantity || 0) * Number(l.rate || 0), 0);
        const gEl = $('#bkg-lines-grand');
        if (gEl) gEl.textContent = fmtCurrency(g);
      });
    });
    document.querySelectorAll('[data-bkg-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        lines.splice(Number(btn.dataset.bkgDel), 1);
        renderLines();
      });
    });
  };

  renderLines();

  $('#bkg-cust-select').addEventListener('change', (e) => {
    const cust = state.customers.find((c) => c.customer_id === Number(e.target.value));
    if (cust) {
      $('#bkg-cust-name').value = cust.name;
      $('#bkg-cust-phone').value = cust.phone;
      $('#bkg-address').value = cust.address;
    }
  });

  const refreshAvail = async () => {
    const d1 = $('#bkg-event-date').value;
    const d2 = $('#bkg-return-date').value || d1;
    if (!d1) return;
    const res = await api(
      `/api/items/availability?date=${d1}&end_date=${d2}&exclude_booking_id=${bookingId || ''}`
    );
    availItems = res.items;
  };
  $('#bkg-event-date').addEventListener('change', refreshAvail);
  $('#bkg-return-date').addEventListener('change', refreshAvail);

  $('#bkg-add-line').addEventListener('click', () => {
    openVisualItemPicker(availItems, lines, (picked) => {
      lines = picked;
      renderLines();
    });
  });
  $('#bkg-cancel-btn').addEventListener('click', closeModal);

  $('#booking-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('#bkg-form-err');
    errBox.classList.add('hidden');

    const payload = {
      customer_id: $('#bkg-cust-select').value ? Number($('#bkg-cust-select').value) : null,
      customer_name: $('#bkg-cust-name').value,
      customer_phone: $('#bkg-cust-phone').value,
      address: $('#bkg-address').value,
      event_date: $('#bkg-event-date').value,
      return_date: $('#bkg-return-date').value,
      setup_time: $('#bkg-setup-time').value,
      event_type: $('#bkg-event-type').value,
      status: $('#bkg-status').value,
      advance_amount: Number($('#bkg-advance').value || 0),
      notes: $('#bkg-notes').value,
      items: lines.filter((l) => l.item_id || l.item_name)
    };

    try {
      const res = bookingId
        ? await api(`/api/bookings/${bookingId}`, { method: 'PUT', body: payload })
        : await api('/api/bookings', { method: 'POST', body: payload });
      showToast(res.message || 'सहेजा गया');
      closeModal();
      if (state.currentView === 'bookings') renderBookings();
      else if (state.currentView === 'dashboard') renderDashboard();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });
}

async function openStaffBookingPreview(bookingId) {
  const { booking, items } = await api(`/api/bookings/${bookingId}`);
  const business = state.settings;

  const itemRowsHtml = items
    .map(
      (it, idx) => `
      <tr>
        <td class="mth-col-sno">${String(idx + 1).padStart(2, '0')}</td>
        <td class="mth-col-item">${esc(it.item_name_snapshot)}</td>
        <td class="mth-col-qty">${it.quantity} ${esc(it.unit_snapshot || '')}</td>
        <td style="width:76px; text-align:center;">☐</td>
      </tr>`
    )
    .join('');

  const totalQty = items.reduce((s, it) => s + Number(it.quantity || 0), 0);

  openModal(
    `स्टाफ सामान पर्ची — ${booking.booking_number}`,
    `
    <div class="no-print" style="display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap; margin-bottom:12px;">
      <button class="btn btn-secondary" id="staff-prev-whatsapp">💬 WhatsApp पर भेजें</button>
      <button class="btn btn-primary" id="staff-prev-print">🖨️ प्रिंट / PDF सहेजें</button>
    </div>
    <div class="mth-bill-sheet">
      <h1 class="mth-bill-title">${esc(business?.name_hi || 'मौर्या टैन्ट & लाइट हाउस')}</h1>
      <div class="mth-bill-address">${esc(business?.address || '')}</div>
      <div class="mth-bill-prop-row">
        <span>प्रो० ${esc(business?.proprietor || '')}</span>
        <span>मो० ${esc(business?.phone || '')}</span>
      </div>
      <div class="mth-bill-divider"></div>
      <div class="mth-bill-tagline">कर्मचारी / स्टाफ सामान पैकिंग एवं डिलीवरी पर्ची</div>

      <div class="mth-bill-meta">
        <div class="mth-meta-line">
          <div class="mth-meta-field" style="max-width:190px;"><span>बुकिंग नं.</span><span class="mth-meta-val">${esc(booking.booking_number)}</span></div>
          <div class="mth-meta-field"><span>ग्राहक</span><span class="mth-meta-val">${esc(booking.customer_name_snapshot)}</span></div>
          <div class="mth-meta-field" style="max-width:185px;"><span>मो०</span><span class="mth-meta-val">${esc(booking.customer_phone_snapshot)}</span></div>
        </div>
        <div class="mth-meta-line">
          <div class="mth-meta-field"><span>पता</span><span class="mth-meta-val">${esc(booking.address_snapshot)}</span></div>
          <div class="mth-meta-field" style="max-width:240px;"><span>प्रोग्राम</span><span class="mth-meta-val">${esc(booking.event_type)}</span></div>
        </div>
        <div class="mth-meta-line">
          <div class="mth-meta-field"><span>कार्यक्रम तारीख</span><span class="mth-meta-val">${esc(booking.event_date)}</span></div>
          <div class="mth-meta-field"><span>वापसी तारीख</span><span class="mth-meta-val">${esc(booking.return_date)}</span></div>
          <div class="mth-meta-field"><span>समय</span><span class="mth-meta-val">${esc(booking.setup_time || '-')}</span></div>
        </div>
      </div>

      <table class="mth-bill-table">
        <thead>
          <tr>
            <th>क्र०स०</th><th>सामान का नाम</th><th>मात्रा (पीस)</th><th>पैक / चेक</th>
          </tr>
        </thead>
        <tbody>
          ${itemRowsHtml}
          <tr class="mth-row-grand">
            <td colspan="2" style="text-align:right; padding-right:12px;">कुल सामान (${items.length} प्रकार)</td>
            <td class="mth-col-qty">${totalQty}</td>
            <td></td>
          </tr>
        </tbody>
      </table>

      ${booking.notes ? `<div class="mth-bill-terms" style="margin-top:10px;"><strong>विशेष निर्देश:</strong> ${esc(booking.notes)}</div>` : ''}
      <div class="mth-bill-footer">
        <div class="mth-bill-thanks">सामान जाँच कर लोड करें</div>
        <div class="mth-bill-sign">स्टाफ हस्ताक्षर</div>
      </div>
    </div>
  `
  );

  $('#staff-prev-print').addEventListener('click', () => window.print());
  $('#staff-prev-whatsapp').addEventListener('click', () => {
    const shopName = business?.name_hi || 'मौर्या टैन्ट & लाइट हाउस';
    const itemsText = items
      .map((it, idx) => `${idx + 1}. ${it.item_name_snapshot} — *${it.quantity} ${it.unit_snapshot || ''}*`)
      .join('\n');

    const msg = [
      `*${shopName}* — *स्टाफ डिलीवरी पर्ची*`,
      '------------------------',
      `*बुकिंग नं.:* ${booking.booking_number}`,
      `*ग्राहक:* ${booking.customer_name_snapshot}`,
      `*मो०:* ${booking.customer_phone_snapshot}`,
      `*पता:* ${booking.address_snapshot}`,
      `*प्रोग्राम:* ${booking.event_type}`,
      `*कार्यक्रम तारीख:* ${booking.event_date}`,
      `*वापसी तारीख:* ${booking.return_date}`,
      booking.setup_time ? `*डिलीवरी समय:* ${booking.setup_time}` : '',
      '------------------------',
      '*सामान सूची (बिना मूल्य):*',
      itemsText,
      booking.notes ? `\n*निर्देश:* ${booking.notes}` : ''
    ]
      .filter(Boolean)
      .join('\n');

    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  });
}

async function convertBookingToInvoice(bookingId) {
  const { booking, items } = await api(`/api/bookings/${bookingId}`);
  openInvoiceModal(null, {
    booking_id: booking.booking_id,
    customer_id: booking.customer_id,
    customer_name_snapshot: booking.customer_name_snapshot,
    customer_phone_snapshot: booking.customer_phone_snapshot,
    address_snapshot: booking.address_snapshot,
    event_date: booking.event_date,
    event_type: booking.event_type,
    paid_amount: booking.advance_amount || 0,
    lines: items.map((i) => ({
      item_id: i.item_id,
      item_name_snapshot: i.item_name_snapshot,
      unit_snapshot: i.unit_snapshot,
      quantity: i.quantity,
      rate: i.rate_snapshot
    }))
  });
}

// ==================== INVOICES ====================
async function renderInvoices() {
  viewContainer.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="inv-search" class="search-input" type="search" placeholder="बिल नं., ग्राहक नाम या मोबाइल से खोजें..." />
          <select id="inv-pay-filter">
            <option value="all">सभी भुगतान स्थिति</option>
            <option value="unpaid">बकाया</option>
            <option value="partial">आंशिक भुगतान</option>
            <option value="paid">पूर्ण भुगतान</option>
          </select>
        </div>
        <button id="btn-add-invoice" class="btn btn-primary">🧾 नया बिल बनाएँ</button>
      </div>
      <div id="invoices-table-wrap"></div>
    </div>
  `;

  const loadList = async () => {
    const search = $('#inv-search').value.trim();
    const payment_status = $('#inv-pay-filter').value;
    const qs = new URLSearchParams({ search, payment_status }).toString();
    const { invoices } = await api(`/api/invoices?${qs}`);

    if (invoices.length === 0) {
      $('#invoices-table-wrap').innerHTML = '<div class="empty-state">कोई बिल नहीं मिला।</div>';
      return;
    }

    $('#invoices-table-wrap').innerHTML = `
      <div class="table-wrap"><table>
        <thead>
          <tr>
            <th>बिल नं.</th><th>ग्राहक</th><th>तारीख</th>
            <th class="text-right">कुल राशि</th><th class="text-right">प्राप्त</th>
            <th>भुगतान स्थिति</th><th>कार्रवाई</th>
          </tr>
        </thead>
        <tbody>
          ${invoices
        .map(
          (inv) => `<tr>
                <td><strong>${esc(inv.invoice_number)}</strong></td>
                <td>${esc(inv.customer_name_snapshot)}<br><small>${esc(inv.customer_phone_snapshot)}</small></td>
                <td>${esc(inv.invoice_date)}<br><small>कार्यक्रम: ${esc(inv.event_date)}</small></td>
                <td class="text-right"><strong>${fmtCurrency(inv.grand_total)}</strong></td>
                <td class="text-right">${fmtCurrency(inv.paid_amount)}</td>
                <td><span class="badge badge-${inv.payment_status}">${PAYMENT_STATUS_LABELS[inv.payment_status] || inv.payment_status}</span></td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-secondary" data-view-inv="${inv.invoice_id}">🖨️ देखें / प्रिंट</button>
                  <button class="btn btn-sm btn-outline" data-edit-inv="${inv.invoice_id}">✏️ बदलें</button>
                  <button class="btn btn-sm btn-outline" data-pay-inv="${inv.invoice_id}">💰 भुगतान</button>
                  <button class="btn btn-sm btn-danger" data-del-inv="${inv.invoice_id}">🗑️ हटाएँ</button>
                </td>
              </tr>`
        )
        .join('')}
        </tbody>
      </table></div>
    `;

    document.querySelectorAll('[data-view-inv]').forEach((b) =>
      b.addEventListener('click', () => openInvoicePreview(Number(b.dataset.viewInv)))
    );
    document.querySelectorAll('[data-edit-inv]').forEach((b) =>
      b.addEventListener('click', () => openInvoiceModal(Number(b.dataset.editInv)))
    );
    document.querySelectorAll('[data-pay-inv]').forEach((b) =>
      b.addEventListener('click', () => openPaymentModal(Number(b.dataset.payInv)))
    );
    document.querySelectorAll('[data-del-inv]').forEach((b) =>
      b.addEventListener('click', () => {
        const id = b.dataset.delInv;
        openConfirmModal(
          'बिल हटाएँ',
          'क्या आप वाकई इस बिल को स्थायी रूप से हटाना (Delete) चाहते हैं?',
          '🗑️ हाँ, हटाएँ',
          async () => {
            const res = await api(`/api/invoices/${id}`, { method: 'DELETE' });
            showToast(res.message || 'बिल हटाया गया।');
            await loadList();
          }
        );
      })
    );
  };

  $('#inv-search').addEventListener('input', loadList);
  $('#inv-pay-filter').addEventListener('change', loadList);
  $('#btn-add-invoice').addEventListener('click', () => openInvoiceModal());
  await loadList();
}

async function openInvoiceModal(invoiceId = null, prefill = null) {
  await loadReferenceData();
  let existing = prefill || null;
  let lines = prefill?.lines ? [...prefill.lines] : [];

  if (invoiceId) {
    const res = await api(`/api/invoices/${invoiceId}`);
    existing = res.invoice;
    lines = res.lines.map((l) => ({
      item_id: l.item_id || '',
      item_name: l.item_name_snapshot,
      unit: l.unit_snapshot,
      quantity: l.quantity,
      rate: l.rate
    }));
  } else if (lines.length === 0) {
    lines = [{ item_id: '', item_name: '', unit: 'नग', quantity: 1, rate: 0 }];
  } else {
    lines = lines.map((l) => ({
      item_id: l.item_id || '',
      item_name: l.item_name_snapshot || l.item_name || '',
      unit: l.unit_snapshot || l.unit || 'नग',
      quantity: l.quantity,
      rate: l.rate
    }));
  }

  const today = todayIST();

  openModal(
    invoiceId ? `बिल बदलें (${existing.invoice_number})` : 'नया बिल बनाएँ',
    `
    <form id="invoice-form" class="form-stack">
      <div id="inv-form-err" class="alert alert-error hidden"></div>
      <div class="field">
        <label>पुराना ग्राहक चुनें (वैकल्पिक)</label>
        <select id="inv-cust-select">
          <option value="">-- नया ग्राहक / स्वयं लिखें --</option>
          ${state.customers
      .map(
        (c) => `<option value="${c.customer_id}" ${existing?.customer_id === c.customer_id ? 'selected' : ''
          }>${esc(c.name)} (${esc(c.phone)})</option>`
      )
      .join('')}
        </select>
      </div>

      <div class="form-grid">
        <div class="field">
          <label>ग्राहक का नाम *</label>
          <input id="inv-cust-name" required value="${esc(existing?.customer_name_snapshot || '')}" />
        </div>
        <div class="field">
          <label>मोबाइल नंबर *</label>
          <input id="inv-cust-phone" required value="${esc(existing?.customer_phone_snapshot || '')}" />
        </div>
        <div class="field">
          <label>बिल की तारीख *</label>
          <input id="inv-date" type="date" required value="${esc(existing?.invoice_date || today)}" />
        </div>
        <div class="field">
          <label>कार्यक्रम की तारीख *</label>
          <input id="inv-event-date" type="date" required value="${esc(existing?.event_date || today)}" />
        </div>
        <div class="field">
          <label>कार्यक्रम का प्रकार *</label>
          <select id="inv-event-type">
            ${renderEventTypeOptions(existing?.event_type)}
          </select>
        </div>
        <div class="field">
          <label>पता *</label>
          <input id="inv-address" required value="${esc(existing?.address_snapshot || '')}" />
        </div>
      </div>

      <div class="line-items-box">
        <div class="card-header" style="margin-bottom:8px;">
          <strong>सामान विवरण</strong>
          <button type="button" id="inv-add-line" class="btn btn-sm btn-outline">➕ सामान जोड़ें</button>
        </div>
        <div id="inv-lines"></div>
      </div>

      <div class="form-grid">
        <div class="field">
          <label>लेबर / मजदूरी (₹)</label>
          <input id="inv-labor" type="number" min="0" value="${existing?.labor_charge ?? 0}" />
        </div>
        <div class="field">
          <label>भाड़ा / ट्रांसपोर्ट (₹)</label>
          <input id="inv-transport" type="number" min="0" value="${existing?.transport_charge ?? 0}" />
        </div>
        <div class="field">
          <label>छूट / डिस्काउंट (₹)</label>
          <input id="inv-discount" type="number" min="0" value="${existing?.discount ?? 0}" />
        </div>
        <div class="field">
          <label>प्राप्त राशि / जमा (₹)</label>
          <input id="inv-paid" type="number" min="0" value="${existing?.paid_amount ?? 0}" />
        </div>
      </div>

      <div class="totals-box">
        <div class="totals-row"><span>सामान योग:</span><strong id="calc-subtotal">₹0</strong></div>
        <div class="totals-row"><span>लेबर + भाड़ा:</span><strong id="calc-extra">₹0</strong></div>
        <div class="totals-row"><span>छूट:</span><strong id="calc-discount">- ₹0</strong></div>
        <div class="totals-row totals-grand"><span>कुल देय राशि (Grand Total):</span><span id="calc-grand">₹0</span></div>
        <div class="totals-row"><span>बकाया शेष:</span><strong id="calc-balance" style="color:var(--danger)">₹0</strong></div>
      </div>

      <div class="field">
        <label>बिल नोट</label>
        <textarea id="inv-notes">${esc(existing?.notes || '')}</textarea>
      </div>

      <div style="display:flex; gap:10px; justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="inv-cancel-btn">बंद करें</button>
        <button type="submit" class="btn btn-primary">💾 बिल सहेजें व देखें</button>
      </div>
    </form>
  `
  );

  const recalc = () => {
    const subtotal = lines.reduce((acc, l) => acc + Number(l.quantity || 0) * Number(l.rate || 0), 0);
    const labor = Number($('#inv-labor').value || 0);
    const transport = Number($('#inv-transport').value || 0);
    const discount = Number($('#inv-discount').value || 0);
    const paid = Number($('#inv-paid').value || 0);
    const grand = Math.max(0, subtotal + labor + transport - discount);
    const balance = Math.max(0, grand - paid);

    $('#calc-subtotal').textContent = fmtCurrency(subtotal);
    $('#calc-extra').textContent = fmtCurrency(labor + transport);
    $('#calc-discount').textContent = '- ' + fmtCurrency(discount);
    $('#calc-grand').textContent = fmtCurrency(grand);
    $('#calc-balance').textContent = fmtCurrency(balance);
  };

  const renderLines = () => {
    $('#inv-lines').innerHTML = lines
      .map(
        (l, idx) => `
      <div class="line-row">
        <div class="field">
          <label>सामान</label>
          <select data-inv-item="${idx}">
            <option value="">-- सामान चुनें --</option>
            ${state.items
            .map(
              (it) => `<option value="${it.item_id}" ${Number(l.item_id) === it.item_id ? 'selected' : ''}>
                  ${esc(it.name_hi)} (₹${it.rental_rate}/${esc(it.unit)})
                </option>`
            )
            .join('')}
          </select>
        </div>
        <div class="field">
          <label>मात्रा</label>
          <input type="number" min="1" data-inv-qty="${idx}" value="${l.quantity}" />
        </div>
        <div class="field">
          <label>दर (₹)</label>
          <input type="number" min="0" data-inv-rate="${idx}" value="${l.rate}" />
        </div>
        <div class="field">
          <label>योग</label>
          <input type="text" readonly data-inv-total="${idx}" value="${fmtCurrency(l.quantity * l.rate)}" />
        </div>
        <button type="button" class="btn btn-sm btn-danger" data-inv-del="${idx}">🗑️</button>
      </div>`
      )
      .join('');

    document.querySelectorAll('[data-inv-item]').forEach((sel) => {
      sel.addEventListener('change', (e) => {
        const idx = Number(e.target.dataset.invItem);
        const item = state.items.find((x) => x.item_id === Number(e.target.value));
        if (item) {
          lines[idx].item_id = item.item_id;
          lines[idx].item_name = item.name_hi;
          lines[idx].unit = item.unit;
          lines[idx].rate = item.rental_rate;
        }
        renderLines();
        recalc();
      });
    });
    document.querySelectorAll('[data-inv-qty]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.invQty);
        lines[idx].quantity = Number(e.target.value || 0);
        const totEl = document.querySelector(`[data-inv-total="${idx}"]`);
        if (totEl) totEl.value = fmtCurrency(lines[idx].quantity * lines[idx].rate);
        recalc();
      });
    });
    document.querySelectorAll('[data-inv-rate]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = Number(e.target.dataset.invRate);
        lines[idx].rate = Number(e.target.value || 0);
        const totEl = document.querySelector(`[data-inv-total="${idx}"]`);
        if (totEl) totEl.value = fmtCurrency(lines[idx].quantity * lines[idx].rate);
        recalc();
      });
    });
    document.querySelectorAll('[data-inv-del]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (lines.length > 1) {
          lines.splice(Number(btn.dataset.invDel), 1);
          renderLines();
          recalc();
        }
      });
    });
  };

  renderLines();
  recalc();

  $('#inv-cust-select').addEventListener('change', (e) => {
    const cust = state.customers.find((c) => c.customer_id === Number(e.target.value));
    if (cust) {
      $('#inv-cust-name').value = cust.name;
      $('#inv-cust-phone').value = cust.phone;
      $('#inv-address').value = cust.address;
    }
  });
  ['#inv-labor', '#inv-transport', '#inv-discount', '#inv-paid'].forEach((id) => {
    $(id).addEventListener('input', recalc);
  });
  $('#inv-add-line').addEventListener('click', () => {
    lines.push({ item_id: '', item_name: '', unit: 'नग', quantity: 1, rate: 0 });
    renderLines();
  });
  $('#inv-cancel-btn').addEventListener('click', closeModal);

  $('#invoice-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = $('#inv-form-err');
    errBox.classList.add('hidden');

    const payload = {
      booking_id: existing?.booking_id || null,
      customer_id: $('#inv-cust-select').value ? Number($('#inv-cust-select').value) : existing?.customer_id || null,
      customer_name: $('#inv-cust-name').value,
      customer_phone: $('#inv-cust-phone').value,
      address: $('#inv-address').value,
      invoice_date: $('#inv-date').value,
      event_date: $('#inv-event-date').value,
      event_type: $('#inv-event-type').value,
      labor_charge: Number($('#inv-labor').value || 0),
      transport_charge: Number($('#inv-transport').value || 0),
      discount: Number($('#inv-discount').value || 0),
      paid_amount: Number($('#inv-paid').value || 0),
      notes: $('#inv-notes').value,
      items: lines.filter((l) => l.item_id || l.item_name)
    };

    try {
      const res = invoiceId
        ? await api(`/api/invoices/${invoiceId}`, { method: 'PUT', body: payload })
        : await api('/api/invoices', { method: 'POST', body: payload });
      showToast(res.message || 'बिल सहेजा गया');
      await openInvoicePreview(res.invoice.invoice_id);
      if (state.currentView === 'invoices') renderInvoices();
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });
}

function fmtSheetAmount(val) {
  const num = Number(val || 0);
  if (!num) return '';
  return num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
}

async function openInvoicePreview(invoiceId) {
  const { invoice, lines, business } = await api(`/api/invoices/${invoiceId}`);
  const balance = Math.max(0, invoice.grand_total - invoice.paid_amount);

  const extraCharge = Number(invoice.labor_charge || 0) + Number(invoice.transport_charge || 0);
  const goodsAndLaborTotal = Number(invoice.subtotal || 0) + extraCharge;

  // Show only items actually added to this invoice (+ भाड़ा मजदूरी if labor/transport > 0)
  const displayRows = lines.map((l) => ({
    name: l.item_name_snapshot,
    qty: `${l.quantity} ${l.unit_snapshot || ''}`.trim(),
    amt: fmtSheetAmount(l.line_total) || '0'
  }));

  if (extraCharge > 0) {
    displayRows.push({
      name: 'भाड़ा मजदूरी',
      qty: '-',
      amt: fmtSheetAmount(extraCharge)
    });
  }

  const itemRowsHtml = displayRows
    .map(
      (row, idx) => `
      <tr>
        <td class="mth-col-sno">${String(idx + 1).padStart(2, '0')}</td>
        <td class="mth-col-item">${esc(row.name)}</td>
        <td class="mth-col-qty">${esc(row.qty)}</td>
        <td class="mth-col-amt">${esc(row.amt)}</td>
      </tr>`
    )
    .join('');

  const summaryRowsHtml = `
    <tr class="mth-row-subtotal">
      <td colspan="3" style="text-align:right; padding-right:12px;">सामान का कुल रु०</td>
      <td class="mth-col-amt">${fmtSheetAmount(goodsAndLaborTotal) || '0'}</td>
    </tr>
    <tr class="mth-row-discount">
      <td colspan="3" style="text-align:right; padding-right:12px;">छुट का रु०</td>
      <td class="mth-col-amt">${fmtSheetAmount(invoice.discount) || '0'}</td>
    </tr>
    <tr class="mth-row-grand">
      <td colspan="3" style="text-align:right; padding-right:12px;">कुल रु०</td>
      <td class="mth-col-amt">${fmtSheetAmount(invoice.grand_total) || '0'}</td>
    </tr>
    <tr>
      <td colspan="4" style="font-size:12px; background:#f8fafc;">
        <strong>बिल नं.:</strong> ${esc(invoice.invoice_number)} &nbsp;|&nbsp;
        <strong>जमा:</strong> ${fmtCurrency(invoice.paid_amount)} &nbsp;|&nbsp;
        <strong>बकाया:</strong> ${fmtCurrency(balance)}
      </td>
    </tr>
  `;

  openModal(
    `बिल प्रीव्यू — ${invoice.invoice_number}`,
    `
    <div class="no-print" style="display:flex; gap:10px; justify-content:flex-end; flex-wrap:wrap; margin-bottom:12px;">
      <button class="btn btn-outline" id="inv-prev-edit">✏️ सुधारें</button>
      <button class="btn btn-secondary" id="inv-prev-whatsapp">💬 WhatsApp पर भेजें</button>
      <button class="btn btn-primary" id="inv-prev-print">🖨️ प्रिंट / PDF सहेजें</button>
    </div>
    <div class="mth-bill-sheet">
      <h1 class="mth-bill-title">${esc(business?.name_hi || 'मौर्या टैन्ट & लाइट हाउस')}</h1>
      <div class="mth-bill-address">${esc(business?.address || 'लोहिन्दा चौराहा, तेजीबाजार रोड, महराजगंज, जौनपुर, उ०प्र०')}</div>
      <div class="mth-bill-prop-row">
        <span>प्रो० ${esc(business?.proprietor || 'अमर बहादुर मौर्य')}</span>
        <span>मो० ${esc(business?.phone || '9415807288')}</span>
      </div>
      <div class="mth-bill-divider"></div>
      <div class="mth-bill-tagline">नोट- हमारे यहाँ शादी विवाह व किसी भी शुभ अवसर पर टैन्ट सम्बन्धित ऑर्डर लिया जाता है |</div>

      <div class="mth-bill-meta">
        <div class="mth-meta-line">
          <div class="mth-meta-field" style="max-width:170px;"><span>दिनांक</span><span class="mth-meta-val">${esc(invoice.invoice_date)}</span></div>
          <div class="mth-meta-field"><span>नाम श्री</span><span class="mth-meta-val">${esc(invoice.customer_name_snapshot)}</span></div>
          <div class="mth-meta-field" style="max-width:190px;"><span>मो०</span><span class="mth-meta-val">${esc(invoice.customer_phone_snapshot)}</span></div>
        </div>
        <div class="mth-meta-line">
          <div class="mth-meta-field"><span>पता</span><span class="mth-meta-val">${esc(invoice.address_snapshot)}</span></div>
          <div class="mth-meta-field" style="max-width:240px;"><span>प्रोग्राम का नाम</span><span class="mth-meta-val">${esc(invoice.event_type)}</span></div>
        </div>
      </div>

      <table class="mth-bill-table">
        <thead>
          <tr>
            <th>क्र०स०</th><th>सामान</th><th>पीस</th><th>रु०</th>
          </tr>
        </thead>
        <tbody>${itemRowsHtml}${summaryRowsHtml}</tbody>
      </table>

      <div class="mth-bill-footer">
        <div>
          <div class="mth-bill-terms"><strong>नोट-</strong> ${esc(business?.invoice_note || '')}</div>
          <div class="mth-bill-thanks">धन्यवाद</div>
        </div>
        <div class="mth-bill-sign">हस्ताक्षर व मोहर</div>
      </div>
    </div>
  `
  );

  $('#inv-prev-print').addEventListener('click', () => window.print());
  $('#inv-prev-edit').addEventListener('click', () => openInvoiceModal(invoiceId));
  $('#inv-prev-whatsapp').addEventListener('click', () => {
    const shopName = business?.name_hi || 'मौर्या टैन्ट & लाइट हाउस';
    const itemText = displayRows
      .map((r, i) => `${i + 1}. ${r.name} (${r.qty}) = ₹${r.amt}`)
      .join('\n');

    const msgLines = [
      `*${shopName}*`,
      business?.address || '',
      `प्रो० ${business?.proprietor || ''} | मो० ${business?.phone || ''}`,
      '------------------------',
      `*बिल नं.:* ${invoice.invoice_number}`,
      `*दिनांक:* ${invoice.invoice_date}`,
      `*नाम श्री:* ${invoice.customer_name_snapshot}`,
      `*मो०:* ${invoice.customer_phone_snapshot}`,
      `*पता:* ${invoice.address_snapshot}`,
      `*प्रोग्राम:* ${invoice.event_type}`,
      '------------------------',
      '*सामान विवरण:*',
      itemText,
      '------------------------',
      `*सामान का कुल:* ₹${fmtSheetAmount(goodsAndLaborTotal) || '0'}`,
      `*छुट:* ₹${fmtSheetAmount(invoice.discount) || '0'}`,
      `*कुल देय राशि:* ₹${fmtSheetAmount(invoice.grand_total) || '0'}`,
      `*प्राप्त राशि:* ${fmtCurrency(invoice.paid_amount)}`,
      `*बकाया राशि:* ${fmtCurrency(balance)}`,
      '',
      'धन्यवाद!'
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    const digits = String(invoice.customer_phone_snapshot || '').replace(/\D/g, '');
    let waPhone = '';
    if (digits.length === 10) waPhone = `91${digits}`;
    else if (digits.length === 12 && digits.startsWith('91')) waPhone = digits;
    else if (digits.length === 11 && digits.startsWith('0')) waPhone = `91${digits.slice(1)}`;

    const waUrl = `https://wa.me/${waPhone}?text=${encodeURIComponent(msgLines)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  });
}

async function openPaymentModal(invoiceId) {
  const { invoice } = await api(`/api/invoices/${invoiceId}`);
  openModal(
    `भुगतान अपडेट — ${invoice.invoice_number}`,
    `
    <form id="pay-form" class="form-stack">
      <div class="alert alert-info">
        कुल बिल राशि: <strong>${fmtCurrency(invoice.grand_total)}</strong> |
        अभी तक प्राप्त: <strong>${fmtCurrency(invoice.paid_amount)}</strong>
      </div>
      <div class="field">
        <label>कुल प्राप्त राशि दर्ज करें (₹)</label>
        <input id="pay-amount" type="number" min="0" max="${invoice.grand_total}" value="${invoice.paid_amount}" required />
      </div>
      <div style="display:flex; gap:10px; justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="pay-full-btn">पूरा भुगतान (${fmtCurrency(invoice.grand_total)})</button>
        <button type="submit" class="btn btn-primary">💾 सहेजें</button>
      </div>
    </form>
  `
  );
  $('#pay-full-btn').addEventListener('click', () => {
    $('#pay-amount').value = invoice.grand_total;
  });
  $('#pay-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api(`/api/invoices/${invoiceId}/payment`, {
        method: 'PATCH',
        body: { paid_amount: Number($('#pay-amount').value || 0) }
      });
      showToast(res.message);
      closeModal();
      if (state.currentView === 'invoices') renderInvoices();
      else if (state.currentView === 'reports') renderReports();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ==================== ITEMS & STOCK AVAILABILITY ====================
async function renderItems() {
  const today = todayIST();
  viewContainer.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="item-search" class="search-input" type="search" placeholder="सामान खोजें..." />
          <select id="item-cat-filter">
            <option value="">सभी श्रेणियाँ</option>
            ${state.categories.map((c) => `<option value="${c.category_id}">${esc(c.name_hi)}</option>`).join('')}
          </select>
          <input id="item-avail-date" type="date" value="${today}" title="इस तारीख की उपलब्धता देखें" />
        </div>
        <button id="btn-add-item" class="btn btn-primary">➕ नया सामान जोड़ें</button>
      </div>
      <div id="items-table-wrap"></div>
    </div>
  `;

  const loadList = async () => {
    const search = $('#item-search').value.trim();
    const category_id = $('#item-cat-filter').value;
    const date = $('#item-avail-date').value || today;
    const qs = new URLSearchParams({ search, category_id, date }).toString();
    const { items } = await api(`/api/items/availability?${qs}`);

    if (items.length === 0) {
      $('#items-table-wrap').innerHTML = '<div class="empty-state">कोई सामान नहीं मिला।</div>';
      return;
    }

    $('#items-table-wrap').innerHTML = `
      <div class="table-wrap"><table>
        <thead>
          <tr>
            <th>सामान</th><th>श्रेणी</th><th class="text-right">किराया दर</th>
            <th class="text-right">कुल स्टॉक</th><th class="text-right">खराब</th>
            <th class="text-right">आरक्षित (${esc(date)})</th><th class="text-right">उपलब्ध</th><th>कार्रवाई</th>
          </tr>
        </thead>
        <tbody>
          ${items
        .map(
          (i) => `<tr>
                <td><strong>${esc(i.name_hi)}</strong>${i.name_en ? `<br><small>${esc(i.name_en)}</small>` : ''}</td>
                <td>${esc(i.category_name || '-')}</td>
                <td class="text-right">${fmtCurrency(i.rental_rate)} / ${esc(i.unit)}</td>
                <td class="text-right">${i.total_quantity}</td>
                <td class="text-right">${i.damaged_quantity}</td>
                <td class="text-right">${i.reserved_quantity}</td>
                <td class="text-right"><strong style="color:${i.available_quantity === 0 ? 'var(--danger)' : 'var(--success)'
            }">${i.available_quantity} ${esc(i.unit)}</strong></td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-outline" data-edit-item="${i.item_id}">✏️ बदलें</button>
                </td>
              </tr>`
        )
        .join('')}
        </tbody>
      </table></div>
    `;

    document.querySelectorAll('[data-edit-item]').forEach((b) =>
      b.addEventListener('click', () => {
        const item = items.find((x) => x.item_id === Number(b.dataset.editItem));
        openItemModal(item);
      })
    );
  };

  $('#item-search').addEventListener('input', loadList);
  $('#item-cat-filter').addEventListener('change', loadList);
  $('#item-avail-date').addEventListener('change', loadList);
  $('#btn-add-item').addEventListener('click', () => openItemModal());
  await loadList();
}

function openItemModal(item = null) {
  openModal(
    item ? 'सामान विवरण बदलें' : 'नया सामान जोड़ें',
    `
    <form id="item-form" class="form-stack">
      <div id="item-form-err" class="alert alert-error hidden"></div>
      <div class="form-grid">
        <div class="field">
          <label>सामान का हिंदी नाम *</label>
          <input id="it-name-hi" required value="${esc(item?.name_hi || '')}" />
        </div>
        <div class="field">
          <label>अंग्रेजी नाम (वैकल्पिक)</label>
          <input id="it-name-en" value="${esc(item?.name_en || '')}" />
        </div>
        <div class="field">
          <label>श्रेणी</label>
          <select id="it-cat">
            <option value="">-- श्रेणी चुनें --</option>
            ${state.categories
      .map(
        (c) => `<option value="${c.category_id}" ${item?.category_id === c.category_id ? 'selected' : ''
          }>${esc(c.name_hi)}</option>`
      )
      .join('')}
          </select>
        </div>
        <div class="field">
          <label>इकाई (Unit) *</label>
          <input id="it-unit" required value="${esc(item?.unit || 'नग')}" placeholder="नग / सेट / पीस / दिन" />
        </div>
        <div class="field">
          <label>किराया दर (₹) *</label>
          <input id="it-rate" type="number" min="0" required value="${item?.rental_rate ?? 0}" />
        </div>
        <div class="field">
          <label>कुल स्टॉक मात्रा *</label>
          <input id="it-total" type="number" min="0" required value="${item?.total_quantity ?? 0}" />
        </div>
        <div class="field">
          <label>खराब / टूटा स्टॉक</label>
          <input id="it-damaged" type="number" min="0" value="${item?.damaged_quantity ?? 0}" />
        </div>
      </div>
      <div style="display:flex; gap:10px; justify-content:flex-end;">
        <button type="button" class="btn btn-outline" id="it-cancel">बंद करें</button>
        <button type="submit" class="btn btn-primary">💾 सहेजें</button>
      </div>
    </form>
  `
  );

  $('#it-cancel').addEventListener('click', closeModal);
  $('#item-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      name_hi: $('#it-name-hi').value,
      name_en: $('#it-name-en').value,
      category_id: $('#it-cat').value ? Number($('#it-cat').value) : null,
      unit: $('#it-unit').value,
      rental_rate: Number($('#it-rate').value || 0),
      total_quantity: Number($('#it-total').value || 0),
      damaged_quantity: Number($('#it-damaged').value || 0)
    };
    try {
      const res = item
        ? await api(`/api/items/${item.item_id}`, { method: 'PUT', body: payload })
        : await api('/api/items', { method: 'POST', body: payload });
      showToast(res.message);
      closeModal();
      await loadReferenceData();
      renderItems();
    } catch (err) {
      $('#item-form-err').textContent = err.message;
      $('#item-form-err').classList.remove('hidden');
    }
  });
}

// ==================== CATEGORIES ====================
async function renderCategories() {
  const { categories } = await api('/api/categories');
  state.categories = categories;

  viewContainer.innerHTML = `
    <div class="card">
      <div class="card-header">
        <h3 class="card-title">सामान श्रेणियाँ</h3>
        <button id="btn-add-cat" class="btn btn-primary">➕ नई श्रेणी</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>क्रम</th><th>हिंदी नाम</th><th>अंग्रेजी नाम</th><th>सामान संख्या</th><th>कार्रवाई</th></tr></thead>
        <tbody>
          ${categories
      .map(
        (c) => `<tr>
                <td>${c.sort_order}</td>
                <td><strong>${esc(c.name_hi)}</strong><br><small>${esc(c.description || '')}</small></td>
                <td>${esc(c.name_en || '-')}</td>
                <td>${c.item_count}</td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-outline" data-edit-cat="${c.category_id}">✏️ बदलें</button>
                  <button class="btn btn-sm btn-danger" data-del-cat="${c.category_id}">हटाएँ</button>
                </td>
              </tr>`
      )
      .join('')}
        </tbody>
      </table></div>
    </div>
  `;

  $('#btn-add-cat').addEventListener('click', () => openCategoryModal());
  document.querySelectorAll('[data-edit-cat]').forEach((b) =>
    b.addEventListener('click', () =>
      openCategoryModal(categories.find((c) => c.category_id === Number(b.dataset.editCat)))
    )
  );
  document.querySelectorAll('[data-del-cat]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!confirm('क्या आप इस श्रेणी को हटाना चाहते हैं?')) return;
      await api(`/api/categories/${b.dataset.delCat}`, { method: 'DELETE' });
      showToast('श्रेणी हटाई गई।');
      renderCategories();
    })
  );
}

function openCategoryModal(cat = null) {
  openModal(
    cat ? 'श्रेणी बदलें' : 'नई श्रेणी जोड़ें',
    `
    <form id="cat-form" class="form-stack">
      <div class="field"><label>हिंदी नाम *</label><input id="c-hi" required value="${esc(cat?.name_hi || '')}" /></div>
      <div class="field"><label>अंग्रेजी नाम</label><input id="c-en" value="${esc(cat?.name_en || '')}" /></div>
      <div class="field"><label>विवरण</label><input id="c-desc" value="${esc(cat?.description || '')}" /></div>
      <div class="field"><label>क्रम संख्या</label><input id="c-order" type="number" min="0" value="${cat?.sort_order ?? 0}" /></div>
      <div style="display:flex; gap:10px; justify-content:flex-end;">
        <button type="submit" class="btn btn-primary">💾 सहेजें</button>
      </div>
    </form>
  `
  );
  $('#cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name_hi: $('#c-hi').value,
        name_en: $('#c-en').value,
        description: $('#c-desc').value,
        sort_order: Number($('#c-order').value || 0)
      };
      const res = cat
        ? await api(`/api/categories/${cat.category_id}`, { method: 'PUT', body: payload })
        : await api('/api/categories', { method: 'POST', body: payload });
      showToast(res.message);
      closeModal();
      renderCategories();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ==================== EVENT TYPES (कार्यक्रम के प्रकार) ====================
async function renderEventTypes() {
  const { event_types } = await api('/api/event-types');
  state.eventTypes = event_types || [];

  const groups = new Map();
  for (const et of state.eventTypes) {
    if (!groups.has(et.group_name)) groups.set(et.group_name, []);
    groups.get(et.group_name).push(et);
  }

  let sectionsHtml = '';
  for (const [grpName, items] of groups.entries()) {
    sectionsHtml += `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${esc(grpName)}</h3>
          <span class="badge badge-completed">${items.length} प्रकार</span>
        </div>
        <div class="table-wrap"><table>
          <thead><tr><th>क्रम</th><th>English Name</th><th>हिंदी नाम</th><th>कार्रवाई</th></tr></thead>
          <tbody>
            ${items
        .map(
          (et) => `<tr>
                  <td>${et.sort_order}</td>
                  <td><strong>${esc(et.name_en)}</strong></td>
                  <td><strong>${esc(et.name_hi)}</strong></td>
                  <td class="actions-cell">
                    <button class="btn btn-sm btn-outline" data-edit-ev="${et.event_type_id}">✏️ बदलें</button>
                    <button class="btn btn-sm btn-danger" data-del-ev="${et.event_type_id}">🗑️ हटाएँ</button>
                  </td>
                </tr>`
        )
        .join('')}
          </tbody>
        </table></div>
      </div>
    `;
  }

  viewContainer.innerHTML = `
    <div class="card">
      <div class="card-header" style="margin-bottom:0;">
        <div>
          <h3 class="card-title">कार्यक्रम के प्रकार (English & Hindi)</h3>
          <small style="color:var(--muted);">सभी बुकिंग व बिल में यही सूची दिखाई देगी</small>
        </div>
        <button id="btn-add-ev" class="btn btn-primary">➕ नया कार्यक्रम प्रकार</button>
      </div>
    </div>
    ${sectionsHtml || '<div class="card empty-state">कोई कार्यक्रम प्रकार नहीं मिला।</div>'}
  `;

  $('#btn-add-ev').addEventListener('click', () => openEventTypeModal());
  document.querySelectorAll('[data-edit-ev]').forEach((b) =>
    b.addEventListener('click', () =>
      openEventTypeModal(state.eventTypes.find((x) => x.event_type_id === Number(b.dataset.editEv)))
    )
  );
  document.querySelectorAll('[data-del-ev]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.delEv;
      openConfirmModal(
        'कार्यक्रम प्रकार हटाएँ',
        'क्या आप वाकई इस कार्यक्रम प्रकार को हटाना चाहते हैं?',
        '🗑️ हाँ, हटाएँ',
        async () => {
          const res = await api(`/api/event-types/${id}`, { method: 'DELETE' });
          showToast(res.message || 'हटाया गया');
          await renderEventTypes();
        }
      );
    })
  );
}

function openEventTypeModal(ev = null) {
  const existingGroups = Array.from(new Set(state.eventTypes.map((e) => e.group_name)));
  openModal(
    ev ? 'कार्यक्रम प्रकार बदलें' : 'नया कार्यक्रम प्रकार जोड़ें',
    `
    <form id="ev-form" class="form-stack">
      <div class="field">
        <label>श्रेणी / समूह (Section) *</label>
        <input id="ev-group" list="ev-group-list" required value="${esc(ev?.group_name || existingGroups[0] || '')}" placeholder="जैसे: Wedding Programs / शादी कार्यक्रम" />
        <datalist id="ev-group-list">
          ${existingGroups.map((g) => `<option value="${esc(g)}"></option>`).join('')}
        </datalist>
      </div>
      <div class="form-grid">
        <div class="field"><label>English Name *</label><input id="ev-en" required value="${esc(ev?.name_en || '')}" placeholder="e.g. Engagement" /></div>
        <div class="field"><label>हिंदी नाम *</label><input id="ev-hi" required value="${esc(ev?.name_hi || '')}" placeholder="जैसे: सगाई" /></div>
      </div>
      <div class="field"><label>क्रम संख्या</label><input id="ev-order" type="number" min="0" value="${ev?.sort_order ?? state.eventTypes.length + 1}" /></div>
      <div style="display:flex; justify-content:flex-end;">
        <button type="submit" class="btn btn-primary">💾 सहेजें</button>
      </div>
    </form>
  `
  );
  $('#ev-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const payload = {
        group_name: $('#ev-group').value,
        name_en: $('#ev-en').value,
        name_hi: $('#ev-hi').value,
        sort_order: Number($('#ev-order').value || 0)
      };
      const res = ev
        ? await api(`/api/event-types/${ev.event_type_id}`, { method: 'PUT', body: payload })
        : await api('/api/event-types', { method: 'POST', body: payload });
      showToast(res.message);
      closeModal();
      await renderEventTypes();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ==================== CUSTOMERS ====================
async function renderCustomers() {
  viewContainer.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <input id="cust-search" class="search-input" type="search" placeholder="ग्राहक का नाम, मोबाइल या पता खोजें..." />
        </div>
        <button id="btn-add-cust" class="btn btn-primary">➕ नया ग्राहक</button>
      </div>
      <div id="cust-table-wrap"></div>
    </div>
  `;

  const loadList = async () => {
    const search = $('#cust-search').value.trim();
    const { customers } = await api(`/api/customers?search=${encodeURIComponent(search)}`);
    state.customers = customers;

    if (customers.length === 0) {
      $('#cust-table-wrap').innerHTML = '<div class="empty-state">कोई ग्राहक नहीं मिला।</div>';
      return;
    }

    $('#cust-table-wrap').innerHTML = `
      <div class="table-wrap"><table>
        <thead><tr><th>नाम</th><th>मोबाइल</th><th>पता</th><th>बुकिंग / बिल</th><th class="text-right">बकाया</th><th>कार्रवाई</th></tr></thead>
        <tbody>
          ${customers
        .map(
          (c) => `<tr>
                <td><strong>${esc(c.name)}</strong></td>
                <td>${esc(c.phone)}</td>
                <td>${esc(c.address || '-')}</td>
                <td>${c.booking_count} / ${c.invoice_count}</td>
                <td class="text-right"><strong style="color:${c.pending_due > 0 ? 'var(--danger)' : 'var(--success)'
            }">${fmtCurrency(c.pending_due)}</strong></td>
                <td class="actions-cell">
                  <button class="btn btn-sm btn-outline" data-hist-cust="${c.customer_id}">📜 इतिहास</button>
                  <button class="btn btn-sm btn-outline" data-edit-cust="${c.customer_id}">✏️ बदलें</button>
                </td>
              </tr>`
        )
        .join('')}
        </tbody>
      </table></div>
    `;

    document.querySelectorAll('[data-edit-cust]').forEach((b) =>
      b.addEventListener('click', () =>
        openCustomerModal(customers.find((c) => c.customer_id === Number(b.dataset.editCust)))
      )
    );
    document.querySelectorAll('[data-hist-cust]').forEach((b) =>
      b.addEventListener('click', () => openCustomerHistory(Number(b.dataset.histCust)))
    );
  };

  $('#cust-search').addEventListener('input', loadList);
  $('#btn-add-cust').addEventListener('click', () => openCustomerModal());
  await loadList();
}

function openCustomerModal(cust = null) {
  openModal(
    cust ? 'ग्राहक विवरण बदलें' : 'नया ग्राहक जोड़ें',
    `
    <form id="cust-form" class="form-stack">
      <div class="field"><label>नाम *</label><input id="cu-name" required value="${esc(cust?.name || '')}" /></div>
      <div class="field"><label>मोबाइल नंबर *</label><input id="cu-phone" required value="${esc(cust?.phone || '')}" /></div>
      <div class="field"><label>पता</label><input id="cu-addr" value="${esc(cust?.address || '')}" /></div>
      <div class="field"><label>नोट</label><textarea id="cu-notes">${esc(cust?.notes || '')}</textarea></div>
      <div style="display:flex; justify-content:flex-end;"><button type="submit" class="btn btn-primary">💾 सहेजें</button></div>
    </form>
  `
  );
  $('#cust-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const payload = {
        name: $('#cu-name').value,
        phone: $('#cu-phone').value,
        address: $('#cu-addr').value,
        notes: $('#cu-notes').value
      };
      const res = cust
        ? await api(`/api/customers/${cust.customer_id}`, { method: 'PUT', body: payload })
        : await api('/api/customers', { method: 'POST', body: payload });
      showToast(res.message);
      closeModal();
      renderCustomers();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

async function openCustomerHistory(customerId) {
  const { customer, bookings, invoices } = await api(`/api/customers/${customerId}`);
  openModal(
    `ग्राहक इतिहास — ${customer.name}`,
    `
    <p><strong>मोबाइल:</strong> ${esc(customer.phone)} | <strong>पता:</strong> ${esc(customer.address)}</p>
    <h4>बुकिंग (${bookings.length})</h4>
    ${bookings.length === 0
      ? '<p>कोई बुकिंग नहीं</p>'
      : `<ul>${bookings
        .map((b) => `<li><strong>${esc(b.booking_number)}</strong> — ${esc(b.event_date)} (${esc(b.event_type)})</li>`)
        .join('')}</ul>`
    }
    <h4>बिल (${invoices.length})</h4>
    ${invoices.length === 0
      ? '<p>कोई बिल नहीं</p>'
      : `<ul>${invoices
        .map(
          (i) => `<li><strong>${esc(i.invoice_number)}</strong> — ${esc(i.invoice_date)} | कुल: ${fmtCurrency(
            i.grand_total
          )} | प्राप्त: ${fmtCurrency(i.paid_amount)}</li>`
        )
        .join('')}</ul>`
    }
  `
  );
}

// ==================== REPORTS ====================
async function renderReports() {
  const today = todayIST();
  const monthStart = `${today.slice(0, 7)}-01`;

  viewContainer.innerHTML = `
    <div class="card">
      <div class="toolbar">
        <div class="toolbar-filters">
          <label style="display:flex; align-items:center; gap:6px;">से: <input id="rep-from" type="date" value="${monthStart}" /></label>
          <label style="display:flex; align-items:center; gap:6px;">तक: <input id="rep-to" type="date" value="${today}" /></label>
          <button id="rep-run" class="btn btn-secondary">रिपोर्ट देखें</button>
        </div>
        <a href="/api/reports/export/csv" class="btn btn-outline">⬇️ CSV डाउनलोड (Excel)</a>
      </div>
      <div id="rep-content"></div>
    </div>
  `;

  const loadReport = async () => {
    const qs = new URLSearchParams({
      date_from: $('#rep-from').value,
      date_to: $('#rep-to').value
    }).toString();
    const data = await api(`/api/reports/summary?${qs}`);
    const f = data.financial;

    $('#rep-content').innerHTML = `
      <div class="stats-grid">
        <div class="stat-card"><div class="stat-label">कुल बिल संख्या</div><div class="stat-value">${f.total_invoices}</div></div>
        <div class="stat-card"><div class="stat-label">कुल बिलिंग राशि</div><div class="stat-value">${fmtCurrency(f.total_billed)}</div></div>
        <div class="stat-card"><div class="stat-label">कुल प्राप्त राशि</div><div class="stat-value" style="color:var(--success)">${fmtCurrency(f.total_collected)}</div></div>
        <div class="stat-card"><div class="stat-label">कुल बकाया</div><div class="stat-value" style="color:var(--danger)">${fmtCurrency(f.total_pending)}</div></div>
      </div>

      <div class="grid-2">
        <div>
          <h4>शीर्ष किराए के सामान</h4>
          ${data.top_items.length === 0
        ? '<p class="empty-state">इस अवधि में कोई डेटा नहीं।</p>'
        : `<table><thead><tr><th>सामान</th><th class="text-right">मात्रा</th><th class="text-right">कुल आय</th></tr></thead>
                 <tbody>${data.top_items
          .map(
            (t) => `<tr><td>${esc(t.item_name)}</td><td class="text-right">${t.total_qty} ${esc(t.unit)}</td><td class="text-right">${fmtCurrency(t.total_revenue)}</td></tr>`
          )
          .join('')}</tbody></table>`
      }
        </div>

        <div>
          <h4>बकाया भुगतान सूची</h4>
          ${data.pending_dues.length === 0
        ? '<p class="empty-state">कोई बकाया बिल नहीं है।</p>'
        : `<table><thead><tr><th>बिल नं.</th><th>ग्राहक</th><th class="text-right">बकाया</th><th>कार्रवाई</th></tr></thead>
                 <tbody>${data.pending_dues
          .map(
            (p) => `<tr>
                       <td>${esc(p.invoice_number)}</td>
                       <td>${esc(p.customer_name_snapshot)}<br><small>${esc(p.customer_phone_snapshot)}</small></td>
                       <td class="text-right"><strong style="color:var(--danger)">${fmtCurrency(p.balance_due)}</strong></td>
                       <td><button class="btn btn-sm btn-outline" data-rep-pay="${p.invoice_id}">💰 जमा करें</button></td>
                     </tr>`
          )
          .join('')}</tbody></table>`
      }
        </div>
      </div>
    `;

    document.querySelectorAll('[data-rep-pay]').forEach((b) =>
      b.addEventListener('click', () => openPaymentModal(Number(b.dataset.repPay)))
    );
  };

  $('#rep-run').addEventListener('click', loadReport);
  await loadReport();
}

// ==================== SETTINGS ====================
async function renderSettings() {
  const { settings } = await api('/api/settings');
  state.settings = settings;

  viewContainer.innerHTML = `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><h3 class="card-title">दुकान की जानकारी</h3></div>
        <form id="settings-form" class="form-stack">
          <div class="field"><label>दुकान का नाम (हिंदी) *</label><input id="set-name-hi" required value="${esc(settings.name_hi)}" /></div>
          <div class="field"><label>दुकान का नाम (अंग्रेजी)</label><input id="set-name-en" value="${esc(settings.name_en)}" /></div>
          <div class="field"><label>प्रोपराइटर / मालिक का नाम *</label><input id="set-prop" required value="${esc(settings.proprietor)}" /></div>
          <div class="field"><label>मोबाइल नंबर *</label><input id="set-phone" required value="${esc(settings.phone)}" /></div>
          <div class="field"><label>दुकान का पता *</label><input id="set-addr" required value="${esc(settings.address)}" /></div>
          <div class="form-grid">
            <div class="field"><label>बुकिंग प्रीफिक्स</label><input id="set-bkg-pref" value="${esc(settings.booking_prefix)}" /></div>
            <div class="field"><label>बिल प्रीफिक्स</label><input id="set-inv-pref" value="${esc(settings.invoice_prefix)}" /></div>
          </div>
          <div class="field"><label>बिल के नियम व शर्तें (प्रिंट पर दिखेंगी)</label><textarea id="set-note">${esc(settings.invoice_note)}</textarea></div>
          <button type="submit" class="btn btn-primary">💾 सेटिंग्स सहेजें</button>
        </form>
      </div>

      <div class="card">
        <div class="card-header"><h3 class="card-title">एडमिन पासवर्ड बदलें</h3></div>
        <form id="pass-form" class="form-stack">
          <div class="field"><label>वर्तमान पासवर्ड *</label><input id="p-cur" type="password" required /></div>
          <div class="field"><label>नया पासवर्ड (कम से कम 6 अक्षर) *</label><input id="p-new" type="password" required minlength="6" /></div>
          <button type="submit" class="btn btn-secondary">🔑 पासवर्ड अपडेट करें</button>
        </form>
      </div>
    </div>
  `;

  attachHindiVoiceTyping(viewContainer);

  $('#settings-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/settings', {
        method: 'PUT',
        body: {
          name_hi: $('#set-name-hi').value,
          name_en: $('#set-name-en').value,
          proprietor: $('#set-prop').value,
          phone: $('#set-phone').value,
          address: $('#set-addr').value,
          booking_prefix: $('#set-bkg-pref').value,
          invoice_prefix: $('#set-inv-pref').value,
          invoice_note: $('#set-note').value
        }
      });
      state.settings = res.settings;
      $('#sidebar-shop-name').textContent = res.settings.name_hi;
      showToast(res.message);
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  $('#pass-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/auth/change-password', {
        method: 'POST',
        body: { current_password: $('#p-cur').value, new_password: $('#p-new').value }
      });
      showToast(res.message);
      $('#pass-form').reset();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

// ==================== BOOTSTRAP & EVENTS ====================
setUnauthorizedHandler(showLogin);

$('#toggle-login-pass').addEventListener('click', () => {
  const inp = $('#login-password');
  inp.type = inp.type === 'password' ? 'text' : 'password';
});

$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#login-error');
  errEl.classList.add('hidden');
  try {
    const res = await api('/api/auth/login', {
      method: 'POST',
      body: {
        username: $('#login-username').value,
        password: $('#login-password').value
      }
    });
    state.admin = res.admin;
    showApp();
    await loadReferenceData();
    await navigate('dashboard');
  } catch (err) {
    errEl.textContent = err.message;
    errEl.classList.remove('hidden');
  }
});

$('#logout-btn').addEventListener('click', async () => {
  await api('/api/auth/logout', { method: 'POST' });
  showLogin();
});

document.querySelectorAll('.nav-item').forEach((btn) => {
  btn.addEventListener('click', () => navigate(btn.dataset.view));
});

$('#menu-toggle-btn').addEventListener('click', () => {
  $('#sidebar').classList.add('open');
  $('#sidebar-backdrop').classList.remove('hidden');
});
$('#sidebar-backdrop').addEventListener('click', closeSidebar);
$('#modal-close-btn').addEventListener('click', closeModal);
$('#quick-new-booking').addEventListener('click', () => openBookingModal());
$('#quick-new-invoice').addEventListener('click', () => openInvoiceModal());

(async function init() {
  try {
    const res = await api('/api/auth/me');
    state.admin = res.admin;
    showApp();
    await loadReferenceData();
    await navigate('dashboard');
  } catch {
    showLogin();
  }
})();
