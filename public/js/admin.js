/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio — admin.js  |  Full Backend-Driven Admin
═══════════════════════════════════════════════════════════ */

/* ── localStorage cache keys (used as local cache only) ── */
const PASS_KEY            = 'gls_admin_pass';
const TESTI_KEY           = 'gls_testimonials';
const OFFERS_KEY          = 'gls_offers';
const FAQ_KEY             = 'gls_faq';
const POLLS_KEY           = 'gls_polls';
const NOTIFS_KEY          = 'gls_notif_feed';
const NOTIF_SETTINGS_KEY  = 'gls_notif_settings';
const ANN_KEY             = 'gls_announcement';
const STATS_KEY           = 'gls_live_stats';
const LOGS_KEY            = 'gls_activity_logs';
const CONFIG_KEY          = 'gls_site_config';
const SERVICES_KEY        = 'gls_services';
const PAYMENT_KEY         = 'gls_payment_cfg';

/* Use relative URL so it works on any host (local dev or Render) */
const API_BASE = '';
console.log('[GLS Admin] API_BASE: (relative)');

/* ── localStorage helpers ── */
function getData(key, def = []) { try { return JSON.parse(localStorage.getItem(key)) ?? def; } catch { return def; } }
function setData(key, val)      { localStorage.setItem(key, JSON.stringify(val)); }
function getConfig()            { return getData(CONFIG_KEY, { whatsapp: '919311723941', upi: 'dongaming9311@gmail.com', email: 'dongaming9311@gmail.com', telegram: '@growthlab', instagram: '@growthlabstudio', minOrder: 50 }); }

/* ── Admin auth headers ── */
function _adminHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-admin-pass': sessionStorage.getItem('admin_pass') || ''
  };
}
function getAdminHeaders() { return _adminHeaders(); }

/* ── Generic API helper ── */
async function apiFetch(method, path, body) {
  const opts = { method, headers: _adminHeaders() };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const r = await fetch(API_BASE + path, opts);
  if (!r.ok) { const err = await r.json().catch(() => ({})); throw new Error(err.error || r.status); }
  return r.json();
}

/* ═══════════════════════════════════════════════════════════
   ORDERS — already working via backend
═══════════════════════════════════════════════════════════ */
let _ordersCache    = [];
let _realtimeChannel = null;

async function refreshOrdersCache() {
  try {
    const rows = await apiFetch('GET', '/api/orders');
    _ordersCache = rows.map(rowToOrder);
    console.log('[GLS] Orders loaded from backend:', _ordersCache.length);
    return _ordersCache;
  } catch (e) {
    console.error('[GLS] refreshOrdersCache failed:', e);
    adminToast('Could not connect to backend — check console', 'error');
    return _ordersCache;
  }
}

function getOrders()    { return _ordersCache; }
function getOrder(id)   { return _ordersCache.find(o => o.orderId === id) || null; }

async function updateOrder(u) {
  const i = _ordersCache.findIndex(o => o.orderId === u.orderId);
  if (i >= 0) _ordersCache[i] = u; else _ordersCache.push(u);
  await apiFetch('PATCH', '/api/order/' + u.orderId, {
    status:         u.orderStatus,
    payment_status: u.paymentStatus || 'Unpaid',
    admin_note:     (u.adminNotes || []).join('\n') || u.adminNote || ''
  }).catch(e => console.error('updateOrder error:', e));
}

async function deleteOrderById(id) {
  _ordersCache = _ordersCache.filter(o => o.orderId !== id);
  await apiFetch('DELETE', '/api/order/' + id).catch(e => console.error('deleteOrder error:', e));
}

function initRealtimeOrders() {
  if (_realtimeChannel) return;
  _realtimeChannel = true;
  setInterval(async () => {
    const prev = _ordersCache.length;
    await refreshOrdersCache();
    renderDashboard(); renderOrdersTable(); renderAnalytics();
    if (_ordersCache.length > prev) {
      const newest = _ordersCache[0];
      if (newest) { adminToast('New order: ' + newest.orderId, 'info'); addLog('Polled: new order ' + newest.orderId); }
    }
  }, 30000);
}

/* ── State ── */
let currentFilter = 'All', currentSearch = '', activeOrderId = null;
let editingOfferId = null, editingServiceId = null;

/* ── DOM refs ── */
const loginView  = document.getElementById('admin-login');
const adminApp   = document.getElementById('admin-app');
const loginErr   = document.getElementById('admin-login-err');
const passInput  = document.getElementById('admin-pass-input');

/* ═══════════════════════════════════════════════════════════
   TOAST
═══════════════════════════════════════════════════════════ */
function adminToast(msg, type = 'success') {
  const c = document.getElementById('admin-toast-container'); if (!c) return;
  const t = document.createElement('div');
  t.style.cssText = `background:${type === 'success' ? 'rgba(5,150,105,.95)' : type === 'error' ? 'rgba(239,68,68,.95)' : 'rgba(124,58,237,.95)'};color:#fff;padding:.875rem 1.25rem;border-radius:.875rem;font-size:.875rem;font-weight:600;pointer-events:auto;box-shadow:0 8px 32px rgba(0,0,0,.4);backdrop-filter:blur(10px);animation:slideUp .3s ease;max-width:320px`;
  t.textContent = msg;
  c.appendChild(t);
  setTimeout(() => { t.style.opacity = '0'; t.style.transform = 'translateY(10px)'; t.style.transition = 'all .3s ease'; setTimeout(() => t.remove(), 300); }, 3000);
}

/* ═══════════════════════════════════════════════════════════
   ACTIVITY LOGS — persisted to Supabase via backend
═══════════════════════════════════════════════════════════ */
function addLog(action) {
  const logs = getData(LOGS_KEY, []);
  logs.unshift({ action, at: new Date().toISOString() });
  if (logs.length > 200) logs.splice(200);
  setData(LOGS_KEY, logs);
  /* Also persist to backend (fire-and-forget) */
  apiFetch('POST', '/api/activity-logs', { action }).catch(() => {});
}

/* ═══════════════════════════════════════════════════════════
   LOGIN
═══════════════════════════════════════════════════════════ */
async function tryLogin() {
  const val = (passInput.value || '').trim();
  try {
    const data = await apiFetch('POST', '/api/admin/login', { password: val });
    if (!data.success) throw new Error(data.error || 'Invalid');

    const loginBtn = document.getElementById('btn-admin-login');
    if (loginBtn) { loginBtn.disabled = true; loginBtn.textContent = 'Connecting...'; }

    loginView.style.display = 'none';
    adminApp.classList.add('show');
    sessionStorage.setItem('gls_admin', '1');
    sessionStorage.setItem('gls_role', data.role || 'Admin');
    sessionStorage.setItem('admin_pass', val);

    await refreshOrdersCache();
    initAllPanels();
    addLog('Login: ' + (data.role || 'Admin'));

    if (loginBtn) { loginBtn.disabled = false; loginBtn.textContent = 'Login'; }
  } catch {
    loginErr.classList.add('show');
    passInput.value = '';
    setTimeout(() => loginErr.classList.remove('show'), 3000);
  }
}

document.getElementById('btn-admin-login').addEventListener('click', tryLogin);
passInput.addEventListener('keydown', e => { if (e.key === 'Enter') tryLogin(); });

/* ── Logout ── */
document.getElementById('btn-admin-logout').addEventListener('click', () => {
  addLog('Logout');
  sessionStorage.removeItem('gls_admin');
  sessionStorage.removeItem('gls_role');
  sessionStorage.removeItem('admin_pass');
  location.reload();
});

/* ── Restore session ── */
if (sessionStorage.getItem('gls_admin') === '1') {
  loginView.style.display = 'none';
  adminApp.classList.add('show');
  (async () => {
    await refreshOrdersCache();
    initAllPanels();
    addLog('Session restored');
  })();
}

/* ═══════════════════════════════════════════════════════════
   NAV
═══════════════════════════════════════════════════════════ */
function switchPanel(name) {
  document.querySelectorAll('.admin-nav-item[data-panel]').forEach(i => i.classList.remove('active'));
  const navItem = document.querySelector(`.admin-nav-item[data-panel="${name}"]`);
  if (navItem) navItem.classList.add('active');
  document.querySelectorAll('.admin-panel').forEach(p => p.classList.remove('active'));
  const panel = document.getElementById('panel-' + name);
  if (panel) panel.classList.add('active');
  document.getElementById('admin-sidebar').classList.remove('open');
}

document.querySelectorAll('.admin-nav-item[data-panel]').forEach(item => {
  item.addEventListener('click', () => { switchPanel(item.dataset.panel); refreshPanel(item.dataset.panel); });
});

async function refreshPanel(name) {
  const orderPanels = ['dashboard', 'orders', 'analytics', 'customers'];
  if (orderPanels.includes(name)) await refreshOrdersCache();
  if (name === 'dashboard')      { renderDashboard(); renderOrdersTable(); }
  else if (name === 'orders')    { renderOrdersTable(); }
  else if (name === 'analytics') { renderAnalytics(); }
  else if (name === 'offers')    { await loadOffersFromBackend(); renderOffersList(); }
  else if (name === 'testimonials') { await loadTestimonialsFromBackend(); renderTestimonialsAdmin(); }
  else if (name === 'faq')       { await loadFAQFromBackend(); renderFAQAdmin(); }
  else if (name === 'polls')     { await loadPollsFromBackend(); renderPolls(); }
  else if (name === 'notifications') { await loadNotifsFromBackend(); renderNotifList(); }
  else if (name === 'services')  { await loadServicesFromBackend(); renderServicesList(); }
  else if (name === 'customers') { renderCustomers(); }
  else if (name === 'logs')      { await loadLogsFromBackend(); renderLogs(); }
  else if (name === 'stats')     { loadStatsForm(); }
  else if (name === 'settings')  { loadSettingsForm(); }
  else if (name === 'payment')   { loadPaymentForm(); }
  else if (name === 'follower-pricing') { loadFollowerPricingForm(); }
  else if (name === 'announcements') { loadAnnouncementForm(); }
  else if (name === 'content') { loadContentForm(); }
}

window.refreshFullDashboard = async function (btn) {
  const orig = btn ? btn.innerHTML : null;
  if (btn) { btn.disabled = true; btn.innerHTML = '<svg viewBox="0 0 24 24" style="width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2;animation:spin .7s linear infinite"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3"/></svg> Refreshing...'; }
  await refreshOrdersCache();
  renderDashboard(); renderOrdersTable(); renderAnalytics(); renderCustomers();
  await loadNotifsFromBackend(); renderNotifList();
  await loadLogsFromBackend(); renderLogs();
  adminToast('Dashboard refreshed!');
  addLog('Dashboard manually refreshed');
  if (btn) { btn.disabled = false; btn.innerHTML = orig; }
};

/* Mobile sidebar toggle */
const sidebarToggle = document.getElementById('btn-sidebar-toggle');
sidebarToggle && sidebarToggle.addEventListener('click', () => {
  document.getElementById('admin-sidebar').classList.toggle('open');
});

/* ═══════════════════════════════════════════════════════════
   INIT ALL PANELS
═══════════════════════════════════════════════════════════ */
function initAllPanels() {
  renderDashboard();
  renderOrdersTable();
  /* Load all dynamic data from backend then render */
  Promise.all([
    loadTestimonialsFromBackend(),
    loadFAQFromBackend(),
    loadOffersFromBackend(),
    loadPollsFromBackend(),
    loadNotifsFromBackend(),
    loadServicesFromBackend(),
    loadLogsFromBackend(),
  ]).then(() => {
    renderTestimonialsAdmin();
    renderFAQAdmin();
    renderOffersList();
    renderPolls();
    renderNotifList();
    renderServicesList();
    renderLogs();
  });
  renderCustomers();
  loadStatsForm();
  loadSettingsForm();
  loadAnnouncementForm();
  loadPaymentForm();
  loadFollowerPricingForm();
  initOfferForm();
  initPollForm();
  initServiceForm();
  initOrderFilters();
  initOrderModal();
  initBackup();
  initAnnouncementPanel();
  initNotifPanel();
  initStatsPanel();
  initSettingsPanel();
  initLogsPanel();
  initCustomerSearch();
  initPaymentPanel();
  initFollowerPricingPanel();
  initRealtimeOrders();
  loadContentForm();
  initContentPanel();
}

/* ═══════════════════════════════════════════════════════════
   DASHBOARD
═══════════════════════════════════════════════════════════ */
function renderDashboard() {
  const orders = getOrders();
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('dash-total',      orders.length);
  set('dash-pending',    orders.filter(o => o.orderStatus === 'Pending').length);
  set('dash-completed',  orders.filter(o => o.orderStatus === 'Completed').length);
  set('dash-processing', orders.filter(o => o.orderStatus === 'Processing').length);
  set('dash-rejected',   orders.filter(o => o.orderStatus === 'Rejected').length);
  set('dash-customers',  new Set(orders.map(o => (o.username || '').toLowerCase()).filter(Boolean)).size);
  const rev = orders.filter(o => o.paymentStatus === 'Verified').reduce((s, o) => s + (parseFloat(o.amount) || 0), 0);
  set('dash-revenue', 'Rs. ' + rev.toLocaleString());

  const recent = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 5);
  const body = document.getElementById('dash-recent-body'); if (!body) return;
  if (!recent.length) { body.innerHTML = '<div class="empty-state" style="padding:2rem"><div>No orders yet.</div></div>'; return; }
  body.innerHTML = `<table class="orders-table" style="display:table"><thead><tr><th>Order ID</th><th>Username</th><th>Service</th><th>Payment</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>${
    recent.map(o => `<tr><td><span class="order-id-cell">${o.orderId}</span></td><td>@${o.username || '—'}</td><td>${o.service || '—'}</td><td>${paymentMethodBadge(o.paymentMethod)}</td><td>${o.paymentMethod === 'coins' ? o.coinsSpent + ' 🪙' : 'Rs.' + (o.amount || 0)}</td><td>${statusBadge(o.orderStatus)}</td><td><button class="btn-view-order" onclick="openOrderModal('${o.orderId}')">View</button></td></tr>`).join('')
  }</tbody></table>`;
}

/* ═══════════════════════════════════════════════════════════
   STATUS BADGES
═══════════════════════════════════════════════════════════ */
function statusBadge(status) {
  const map = { 'Pending': 'status-pending', 'Payment Verified': 'status-verified', 'Processing': 'status-processing', 'Completed': 'status-completed', 'Rejected': 'status-rejected' };
  return `<span class="status-badge ${map[status] || 'status-pending'}" style="font-size:.7rem;padding:.25rem .625rem">${status || 'Pending'}</span>`;
}
function paymentStatusBadge(status) {
  const map    = { 'Verified': 'status-completed', 'Unpaid': 'status-pending', 'Paid': 'status-completed', 'Failed': 'status-rejected' };
  const labels = { 'Verified': '💳 Verified', 'Unpaid': '🔴 Unpaid', 'Paid': '✅ Paid', 'Failed': '❌ Failed' };
  const s = status || 'Unpaid';
  return `<span class="status-badge ${map[s] || 'status-pending'}" style="font-size:.7rem;padding:.25rem .625rem">${labels[s] || '🔴 Unpaid'}</span>`;
}
function paymentMethodBadge(method) {
  if (method === 'coins') {
    return `<span class="status-badge" style="background:rgba(251,191,36,0.15);color:#fbbf24;border:1px solid rgba(251,191,36,0.3);font-size:.7rem;padding:.25rem .625rem;border-radius:.375rem">🪙 COINS</span>`;
  }
  return `<span class="status-badge" style="background:rgba(74,222,128,0.1);color:#4ade80;border:1px solid rgba(74,222,128,0.25);font-size:.7rem;padding:.25rem .625rem;border-radius:.375rem">💳 CASH</span>`;
}

/* ═══════════════════════════════════════════════════════════
   ORDERS TABLE
═══════════════════════════════════════════════════════════ */
function renderOrdersTable() {
  const tbody = document.getElementById('orders-tbody'); if (!tbody) return;
  let orders = getOrders();
  if (currentFilter !== 'All') orders = orders.filter(o => o.orderStatus === currentFilter);
  const pmFilter = (document.getElementById('orders-pm-filter') || {}).value || 'All';
  if (pmFilter === 'cash')  orders = orders.filter(o => o.paymentMethod !== 'coins');
  if (pmFilter === 'coins') orders = orders.filter(o => o.paymentMethod === 'coins');
  if (currentSearch) { const q = currentSearch.toLowerCase(); orders = orders.filter(o => (o.orderId || '').toLowerCase().includes(q) || (o.username || '').toLowerCase().includes(q) || (o.service || '').toLowerCase().includes(q)); }
  orders = [...orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  if (!orders.length) { tbody.innerHTML = `<tr><td colspan="9"><div class="empty-state"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 9h6M9 12h6M9 15h4"/></svg><div>No orders found</div></div></td></tr>`; return; }
  tbody.innerHTML = orders.map(o => `<tr>
    <td><span class="order-id-cell">${o.orderId}</span></td>
    <td>@${o.username || '—'}</td>
    <td>${o.service || '—'}</td>
    <td>${(o.quantity || 0).toLocaleString()}</td>
    <td>${paymentMethodBadge(o.paymentMethod)}</td>
    <td>${o.paymentMethod === 'coins' ? `<span style="color:#fbbf24;font-weight:700">${o.coinsSpent} 🪙</span>` : `Rs.${o.amount || 0}`}</td>
    <td>${statusBadge(o.orderStatus)}</td>
    <td style="font-size:.75rem;color:rgba(240,240,248,.4)">${o.createdAt ? new Date(o.createdAt).toLocaleDateString('en-IN') : '-'}</td>
    <td><button class="btn-view-order" onclick="openOrderModal('${o.orderId}')">View</button></td>
  </tr>`).join('');
}

function initOrderFilters() {
  const f = document.getElementById('orders-filter'), s = document.getElementById('orders-search');
  f && f.addEventListener('change', e => { currentFilter = e.target.value; renderOrdersTable(); });
  s && s.addEventListener('input', e => { currentSearch = e.target.value.trim(); renderOrdersTable(); });
}

/* ═══════════════════════════════════════════════════════════
   ORDER MODAL
═══════════════════════════════════════════════════════════ */
function initOrderModal() {
  const modal = document.getElementById('admin-order-modal');
  document.getElementById('btn-close-modal').addEventListener('click', closeOrderModal);
  modal.addEventListener('click', e => { if (e.target === modal) closeOrderModal(); });

  document.querySelectorAll('.btn-status').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!activeOrderId) return;
      const o = getOrder(activeOrderId); if (!o) return;
      o.orderStatus = btn.dataset.status;
      document.querySelectorAll('.btn-status').forEach(b => b.classList.toggle('active-status', b.dataset.status === o.orderStatus));
      renderOrdersTable(); renderDashboard();
      addLog('Status changed: ' + o.orderId + ' → ' + o.orderStatus);
      adminToast('Status updated to ' + o.orderStatus);
      await updateOrder(o);
    });
  });

  document.getElementById('btn-pay-verified').addEventListener('click', async () => {
    if (!activeOrderId) return;
    const o = getOrder(activeOrderId); if (!o) return;
    o.paymentStatus = 'Verified';
    const pse = document.getElementById('modal-payment-status');
    if (pse) pse.innerHTML = paymentStatusBadge('Verified');
    renderDashboard(); renderAnalytics();
    addLog('Payment verified: ' + o.orderId);
    adminToast('Payment marked as Verified');
    await updateOrder(o);
  });

  document.getElementById('btn-pay-unpaid').addEventListener('click', async () => {
    if (!activeOrderId) return;
    const o = getOrder(activeOrderId); if (!o) return;
    o.paymentStatus = 'Unpaid';
    const pse = document.getElementById('modal-payment-status');
    if (pse) pse.innerHTML = paymentStatusBadge('Unpaid');
    renderDashboard(); renderAnalytics();
    addLog('Payment marked unpaid: ' + o.orderId);
    adminToast('Payment marked as Unpaid', 'error');
    await updateOrder(o);
  });

  document.getElementById('btn-add-note').addEventListener('click', async () => {
    if (!activeOrderId) return;
    const input = document.getElementById('admin-note-input');
    const text = (input.value || '').trim(); if (!text) return;
    const o = getOrder(activeOrderId); if (!o) return;
    if (!o.adminNotes) o.adminNotes = [];
    o.adminNotes.push({ text, at: new Date().toISOString() });
    renderNotes(o.adminNotes); input.value = '';
    addLog('Note added to order ' + o.orderId);
    adminToast('Note added');
    await updateOrder(o);
  });

  document.getElementById('btn-delete-order').addEventListener('click', async () => {
    if (!activeOrderId) return;
    if (!confirm('Delete order ' + activeOrderId + '? This cannot be undone.')) return;
    addLog('Order deleted: ' + activeOrderId);
    await deleteOrderById(activeOrderId);
    closeOrderModal(); renderOrdersTable(); renderDashboard();
    adminToast('Order deleted', 'error');
  });

  document.getElementById('btn-gen-invoice').addEventListener('click', () => {
    if (!activeOrderId) return;
    generateInvoice(activeOrderId);
  });
}

window.openOrderModal = function (id) {
  activeOrderId = id;
  const o = getOrder(id); if (!o) return;
  const modal = document.getElementById('admin-order-modal');
  modal.classList.add('open');
  const set = (el, v) => { const e = document.getElementById(el); if (e) e.textContent = v || '—'; };
  set('modal-order-id', o.orderId); set('modal-username', '@' + (o.username || ''));
  set('modal-service', o.service); set('modal-quantity', (o.quantity || 0).toLocaleString());
  const isCoin = o.paymentMethod === 'coins';
  const amountEl = document.getElementById('modal-amount');
  if (amountEl) amountEl.innerHTML = isCoin ? `<span style="color:#fbbf24;font-weight:700">${o.coinsSpent} 🪙</span>` : 'Rs.' + (o.amount || 0);
  set('modal-normal-amount', isCoin ? '—' : 'Rs.' + (o.normalAmount || o.amount || 0));
  set('modal-post-url', o.postUrl || 'N/A'); set('modal-notes-field', o.notes || '—');
  const pse = document.getElementById('modal-payment-status'); if (pse) pse.innerHTML = paymentStatusBadge(o.paymentStatus);
  const pme = document.getElementById('modal-payment-method'); if (pme) pme.innerHTML = paymentMethodBadge(o.paymentMethod);
  set('modal-created', new Date(o.createdAt).toLocaleString('en-IN'));
  document.querySelectorAll('.btn-status').forEach(b => b.classList.toggle('active-status', b.dataset.status === o.orderStatus));
  renderScreenshot('modal-profile-screenshot', o.profileScreenshot, 'Profile');
  renderScreenshot('modal-payment-screenshot', o.paymentScreenshot, 'Payment');
  renderNotes(o.adminNotes || []);
  const ni = document.getElementById('admin-note-input'); if (ni) ni.value = '';
};

function renderScreenshot(containerId, dataUrl, label) {
  const box = document.getElementById(containerId); if (!box) return;
  box.innerHTML = dataUrl
    ? `<img src="${dataUrl}" alt="${label}" style="width:100%;max-height:200px;object-fit:contain;display:block;border-radius:.5rem;cursor:pointer" onclick="window.open('${dataUrl}','_blank')" />`
    : `<div class="admin-screenshot-empty">No screenshot uploaded</div>`;
}

function renderNotes(notes) {
  const list = document.getElementById('notes-history'); if (!list) return;
  list.innerHTML = notes.length
    ? notes.map((n, i) => `<div class="admin-note-item"><strong>#${i + 1}</strong> — ${n.text}<div style="font-size:.7rem;color:rgba(240,240,248,.25);margin-top:.25rem">${new Date(n.at).toLocaleString('en-IN')}</div></div>`).join('')
    : '<div style="font-size:.8rem;color:rgba(240,240,248,.25);padding:.5rem">No notes yet.</div>';
}

function closeOrderModal() { document.getElementById('admin-order-modal').classList.remove('open'); activeOrderId = null; }

/* ── Invoice ── */
function generateInvoice(id) {
  const o = getOrder(id); if (!o) return;
  const cfg = getConfig();

  function run() { buildInvoicePDF(o, cfg); }

  if (window.jspdf && window.jspdf.jsPDF) { run(); return; }

  adminToast('Preparing PDF engine…', 'info');
  const s1 = document.createElement('script');
  s1.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
  s1.onload = () => {
    const s2 = document.createElement('script');
    s2.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js';
    s2.onload = run;
    document.head.appendChild(s2);
  };
  document.head.appendChild(s1);
}

function buildInvoicePDF(o, cfg) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 16;

  /* ── Color palette ── */
  const C = {
    purple:     [124,  58, 237],
    purpleDark: [ 79,  46, 205],
    purplePale: [245, 240, 255],
    purpleMid:  [167, 139, 250],
    white:      [255, 255, 255],
    dark:       [ 15,  15,  30],
    gray:       [105, 105, 125],
    grayLight:  [230, 225, 245],
    green:      [ 22, 163,  74],
    red:        [220,  38,  38],
    yellow:     [180, 100,   0],
    blue:       [ 37,  99, 235],
  };

  const isCoin = (o.paymentMethod || '').toLowerCase() === 'coins';
  const coinsSpent = o.coinsSpent || 0;
  const amountDisplay = isCoin ? coinsSpent + ' Coins' : 'Rs. ' + (o.amount || 0);
  const methodDisplay  = isCoin ? 'Coins'  : 'UPI / Cash';
  const normalPrice    = 'Rs. ' + (o.normalAmount || o.amount || 0);

  const statusColorMap = {
    'Pending':          C.yellow,
    'Payment Verified': C.blue,
    'Processing':       C.purple,
    'Completed':        C.green,
    'Rejected':         C.red,
  };
  const statusColor = statusColorMap[o.orderStatus] || C.gray;

  /* ═══════════ HEADER BAND ═══════════ */
  doc.setFillColor(...C.purple);
  doc.rect(0, 0, W, 46, 'F');
  /* darker right panel */
  doc.setFillColor(...C.purpleDark);
  doc.rect(W - 70, 0, 70, 46, 'F');
  /* thin accent stripe at bottom of header */
  doc.setFillColor(...C.purpleMid);
  doc.rect(0, 43, W, 3, 'F');

  /* Logo circle */
  doc.setFillColor(255, 255, 255, 0.15);
  doc.setDrawColor(...C.purpleMid);
  doc.setLineWidth(0.5);
  doc.circle(M + 6, 18, 7, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...C.purpleDark);
  doc.text('GLS', M + 6, 20.5, { align: 'center' });

  /* Company name */
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(...C.white);
  doc.text('GrowthLab Studio', M + 17, 16);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.purpleMid);
  doc.text('Premium Social Media Growth Services', M + 17, 22);

  /* "ORDER INVOICE" label */
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.white);
  doc.text('ORDER INVOICE', M + 17, 35);

  /* Invoice number + date (right) */
  const invDate = new Date(o.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(...C.white);
  doc.text('#' + o.orderId, W - M, 19, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(...C.purpleMid);
  doc.text(invDate, W - M, 26, { align: 'right' });
  doc.text('Generated: ' + new Date().toLocaleDateString('en-IN'), W - M, 32, { align: 'right' });

  /* ═══════════ STATUS BADGE ═══════════ */
  const badgeX = W - M - 44;
  doc.setFillColor(...statusColor);
  doc.roundedRect(badgeX, 50, 46, 8, 2, 2, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.white);
  doc.text((o.orderStatus || 'Pending').toUpperCase(), badgeX + 23, 55.4, { align: 'center' });

  /* Payment method badge */
  const pmBadgeX = badgeX - 32;
  doc.setFillColor(...(isCoin ? [180, 130, 0] : [22, 120, 60]));
  doc.roundedRect(pmBadgeX, 50, 30, 8, 2, 2, 'F');
  doc.setFontSize(7.5);
  doc.text(isCoin ? 'COINS' : 'CASH', pmBadgeX + 15, 55.4, { align: 'center' });

  /* ═══════════ FROM / BILLED TO COLUMNS ═══════════ */
  const colW = (W - 2 * M - 8) / 2;
  let leftY = 70, rightY = 70;

  /* Section label helper */
  const sectionLabel = (text, x, y) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...C.purple);
    doc.text(text, x, y);
  };
  const bodyLine = (text, x, y, bold = false) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...(bold ? C.dark : C.gray));
    doc.text(text, x, y);
  };

  /* FROM box */
  doc.setFillColor(...C.purplePale);
  doc.roundedRect(M, 63, colW, 32, 2, 2, 'F');
  doc.setDrawColor(...C.grayLight);
  doc.setLineWidth(0.25);
  doc.roundedRect(M, 63, colW, 32, 2, 2, 'S');
  sectionLabel('FROM', M + 4, leftY);
  leftY += 5;
  bodyLine('GrowthLab Studio', M + 4, leftY, true);
  leftY += 5;
  bodyLine('growthlabstudio.qzz.io', M + 4, leftY);
  leftY += 4.5;
  bodyLine('WA: ' + (cfg.whatsapp || '919311723941'), M + 4, leftY);
  leftY += 4.5;
  bodyLine(cfg.email || 'dongaming9311@gmail.com', M + 4, leftY);

  /* BILLED TO box */
  const rx = M + colW + 8;
  doc.setFillColor(...C.purplePale);
  doc.roundedRect(rx, 63, colW, 32, 2, 2, 'F');
  doc.roundedRect(rx, 63, colW, 32, 2, 2, 'S');
  sectionLabel('BILLED TO', rx + 4, rightY);
  rightY += 5;
  bodyLine('@' + (o.username || '—'), rx + 4, rightY, true);
  rightY += 5;
  bodyLine('Order ID:  ' + o.orderId, rx + 4, rightY);
  rightY += 4.5;
  const orderDate = new Date(o.createdAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  bodyLine('Date:  ' + orderDate, rx + 4, rightY);
  rightY += 4.5;
  bodyLine('Source:  ' + (isCoin ? 'Coin Redemption' : 'Paid Order'), rx + 4, rightY);

  /* ═══════════ ORDER DETAILS TABLE ═══════════ */
  const tableStartY = 102;
  sectionLabel('ORDER DETAILS', M, tableStartY - 2);

  doc.autoTable({
    startY: tableStartY + 1,
    margin: { left: M, right: M },
    head: [['Service', 'Qty', 'Normal Price', 'Payment Method', 'Amount Paid']],
    body: [[
      o.service || '—',
      (o.quantity || 0).toLocaleString(),
      normalPrice,
      methodDisplay,
      amountDisplay,
    ]],
    headStyles: {
      fillColor: C.purple,
      textColor: C.white,
      fontStyle: 'bold',
      fontSize: 8.5,
      cellPadding: { top: 4, bottom: 4, left: 4, right: 4 },
    },
    bodyStyles: {
      fontSize: 9,
      cellPadding: { top: 5, bottom: 5, left: 4, right: 4 },
      textColor: C.dark,
    },
    alternateRowStyles: { fillColor: [248, 244, 255] },
    columnStyles: {
      0: { cellWidth: 52 },
      1: { cellWidth: 22, halign: 'center' },
      2: { cellWidth: 32, halign: 'right' },
      3: { cellWidth: 38, halign: 'center' },
      4: { halign: 'right', fontStyle: 'bold', textColor: C.purple },
    },
  });

  /* ═══════════ PAYMENT SUMMARY BOX (right-aligned) ═══════════ */
  const tY = doc.lastAutoTable.finalY + 8;
  const boxW = 82;
  const boxX = W - M - boxW;

  doc.setFillColor(...C.purplePale);
  doc.roundedRect(boxX, tY, boxW, 42, 2, 2, 'F');
  doc.setDrawColor(...C.grayLight);
  doc.setLineWidth(0.25);
  doc.roundedRect(boxX, tY, boxW, 42, 2, 2, 'S');

  const sumRow = (label, val, y, highlight = false) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(...C.gray);
    doc.text(label, boxX + 5, y);
    doc.setFont('helvetica', highlight ? 'bold' : 'normal');
    doc.setFontSize(highlight ? 10 : 8.5);
    doc.setTextColor(...(highlight ? C.purple : C.dark));
    doc.text(val, boxX + boxW - 5, y, { align: 'right' });
  };

  sumRow('Normal Price:',    normalPrice,    tY + 9);
  sumRow('Payment Method:', methodDisplay,  tY + 18);
  doc.setDrawColor(...C.grayLight);
  doc.line(boxX + 5, tY + 22, boxX + boxW - 5, tY + 22);
  sumRow('Amount Paid:',     amountDisplay,  tY + 31, true);

  /* ═══════════ STATUS ROW (left of summary box) ═══════════ */
  const stY = tY + 5;
  sectionLabel('PAYMENT STATUS', M, stY);
  doc.setFillColor(...(o.paymentStatus === 'Verified' || o.paymentStatus === 'Paid' ? C.green : C.yellow));
  doc.roundedRect(M, stY + 3, 40, 7, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.white);
  doc.text((o.paymentStatus || 'Pending').toUpperCase(), M + 20, stY + 7.8, { align: 'center' });

  sectionLabel('ORDER STATUS', M, stY + 18);
  doc.setFillColor(...statusColor);
  doc.roundedRect(M, stY + 21, 40, 7, 1.5, 1.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.white);
  doc.text((o.orderStatus || 'Pending').toUpperCase(), M + 20, stY + 25.8, { align: 'center' });

  /* ═══════════ CUSTOMER NOTES ═══════════ */
  if (o.customerNotes) {
    const nY = tY + 52;
    doc.setFillColor(...C.purplePale);
    doc.roundedRect(M, nY, W - 2 * M, 16, 2, 2, 'F');
    sectionLabel('CUSTOMER NOTES', M + 4, nY + 5);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...C.gray);
    doc.text(o.customerNotes.substring(0, 180), M + 4, nY + 11, { maxWidth: W - 2 * M - 8 });
  }

  /* ═══════════ DIVIDER BEFORE FOOTER ═══════════ */
  doc.setDrawColor(...C.grayLight);
  doc.setLineWidth(0.4);
  doc.line(M, 266, W - M, 266);

  /* ═══════════ FOOTER BAND ═══════════ */
  doc.setFillColor(...C.purple);
  doc.rect(0, 270, W, 27, 'F');
  doc.setFillColor(...C.purpleDark);
  doc.rect(0, 270, W, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(...C.white);
  doc.text('Thank you for choosing GrowthLab Studio!', W / 2, 279, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...C.purpleMid);
  doc.text('This invoice was generated automatically.', W / 2, 285, { align: 'center' });
  doc.text(
    'growthlabstudio.qzz.io   |   WhatsApp: ' + (cfg.whatsapp || '919311723941') + '   |   ' + (cfg.email || 'dongaming9311@gmail.com'),
    W / 2, 291, { align: 'center' }
  );

  doc.save('GrowthLab-Invoice-' + o.orderId + '.pdf');
  addLog('Invoice generated: ' + id);
}

/* ═══════════════════════════════════════════════════════════
   ANALYTICS
═══════════════════════════════════════════════════════════ */
function renderAnalytics() {
  const orders = getOrders();
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('an-total', orders.length);
  const cashOrds = orders.filter(o => o.paymentMethod !== 'coins');
  const coinOrds = orders.filter(o => o.paymentMethod === 'coins');
  const rev = cashOrds.filter(o => o.paymentStatus === 'Verified' || o.paymentStatus === 'Paid').reduce((s, o) => s + (o.amount || 0), 0);
  set('an-revenue', 'Rs. ' + rev.toLocaleString());
  set('an-pending',    orders.filter(o => o.orderStatus === 'Pending').length);
  set('an-completed',  orders.filter(o => o.orderStatus === 'Completed').length);
  set('an-processing', orders.filter(o => o.orderStatus === 'Processing').length);
  set('an-rejected',   orders.filter(o => o.orderStatus === 'Rejected').length);
  set('an-customers',  new Set(orders.map(o => (o.username || '').toLowerCase()).filter(Boolean)).size);
  set('an-cash-orders', cashOrds.length);
  set('an-coin-orders', coinOrds.length);

  const sc = document.getElementById('status-chart');
  if (sc) {
    const statuses = ['Pending', 'Payment Verified', 'Processing', 'Completed', 'Rejected'];
    const colors   = ['#facc15', '#22d3ee', '#a855f7', '#4ade80', '#f87171'];
    const total = orders.length || 1;
    sc.innerHTML = statuses.map((s, i) => {
      const count = orders.filter(o => o.orderStatus === s).length;
      const pct = Math.round(count / total * 100);
      return `<div style="margin-bottom:.75rem"><div style="display:flex;justify-content:space-between;margin-bottom:.25rem"><span style="font-size:.8rem;color:rgba(240,240,248,.6)">${s}</span><span style="font-size:.8rem;font-weight:600;color:${colors[i]}">${count} (${pct}%)</span></div><div style="background:rgba(255,255,255,.06);border-radius:99px;height:8px"><div style="background:${colors[i]};border-radius:99px;height:8px;width:${pct}%;transition:width .6s ease"></div></div></div>`;
    }).join('');
  }

  const svc = document.getElementById('service-chart');
  if (svc) {
    const services  = ['Followers', 'Likes', 'Comments', 'Saves', 'Reposts'];
    const svcColors = ['#7c3aed', '#db2777', '#2563eb', '#d97706', '#059669'];
    const total = orders.length || 1;
    svc.innerHTML = services.map((s, i) => {
      const count = orders.filter(o => o.service === s).length;
      const pct = Math.round(count / total * 100);
      return `<div style="margin-bottom:.75rem"><div style="display:flex;justify-content:space-between;margin-bottom:.25rem"><span style="font-size:.8rem;color:rgba(240,240,248,.6)">${s}</span><span style="font-size:.8rem;font-weight:600;color:${svcColors[i]}">${count} (${pct}%)</span></div><div style="background:rgba(255,255,255,.06);border-radius:99px;height:8px"><div style="background:${svcColors[i]};border-radius:99px;height:8px;width:${pct}%;transition:width .6s ease"></div></div></div>`;
    }).join('');
  }
}

/* ═══════════════════════════════════════════════════════════
   OFFERS — fully backend-driven
═══════════════════════════════════════════════════════════ */
function parseOffer(row) {
  let extra = {};
  try { extra = JSON.parse(row.description || '{}'); } catch {}
  return {
    id:       String(row.id),
    title:    row.title    || '',
    badge:    extra.badge  || '',
    subtitle: extra.subtitle || '',
    desc:     extra.desc   || '',
    btnText:  extra.btnText || 'Claim Offer Now',
    btnLink:  extra.btnLink || '#order',
    hours:    extra.hours  || 24,
    glow:     extra.glow   || '#7c3aed',
    display:  extra.display || 'hero',
    discount: row.discount || 50,
    active:   row.active !== false,
    createdAt: row.created_at || new Date().toISOString(),
  };
}

async function loadOffersFromBackend() {
  try {
    const rows = await apiFetch('GET', '/api/offers');
    const offers = rows.map(parseOffer);
    setData(OFFERS_KEY, offers);
    return offers;
  } catch (e) { console.warn('[GLS] loadOffersFromBackend failed:', e); return getData(OFFERS_KEY, []); }
}

function getOffers()       { return getData(OFFERS_KEY, []); }
function saveOffersCache(o) { setData(OFFERS_KEY, o); }

function initOfferForm() {
  const btn       = document.getElementById('btn-new-offer');
  const form      = document.getElementById('offer-form-wrap');
  const saveBtn   = document.getElementById('btn-save-offer');
  const cancelBtn = document.getElementById('btn-cancel-offer');

  btn && btn.addEventListener('click', () => {
    editingOfferId = null;
    clearOfferForm();
    document.getElementById('offer-form-title').textContent = 'Create New Offer';
    form.style.display = 'block';
    form.scrollIntoView({ behavior: 'smooth' });
  });

  cancelBtn && cancelBtn.addEventListener('click', () => { form.style.display = 'none'; clearOfferForm(); editingOfferId = null; });

  saveBtn && saveBtn.addEventListener('click', async () => {
    const title = (document.getElementById('of-title').value || '').trim();
    if (!title) { adminToast('Please enter an offer title', 'error'); return; }
    const payload = {
      title,
      badge:    (document.getElementById('of-badge').value    || '').trim(),
      subtitle: (document.getElementById('of-subtitle').value || '').trim(),
      discount: parseInt(document.getElementById('of-discount').value) || 50,
      desc:     (document.getElementById('of-desc').value     || '').trim(),
      btnText:  (document.getElementById('of-btn-text').value || 'Claim Offer Now').trim(),
      btnLink:  (document.getElementById('of-btn-link').value || '#order').trim(),
      hours:    parseInt(document.getElementById('of-hours').value) || 24,
      glow:     document.getElementById('of-glow').value    || '#7c3aed',
      display:  document.getElementById('of-display').value || 'hero',
      active:   document.getElementById('of-active').checked,
    };
    try {
      if (editingOfferId) {
        await apiFetch('PATCH', '/api/offers/' + editingOfferId, payload);
        adminToast('Offer updated!');
        addLog('Offer edited: ' + title);
      } else {
        await apiFetch('POST', '/api/offers', payload);
        adminToast('Offer created!');
        addLog('New offer created: ' + title);
      }
      await loadOffersFromBackend();
      form.style.display = 'none'; clearOfferForm(); editingOfferId = null;
      renderOffersList();
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });
}

function clearOfferForm() {
  ['of-title', 'of-badge', 'of-subtitle', 'of-desc', 'of-btn-text', 'of-btn-link'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
  const disc = document.getElementById('of-discount'); if (disc) disc.value = '50';
  const hrs  = document.getElementById('of-hours');    if (hrs) hrs.value = '24';
  const glow = document.getElementById('of-glow');     if (glow) glow.value = '#7c3aed';
  const disp = document.getElementById('of-display');  if (disp) disp.value = 'hero';
  const act  = document.getElementById('of-active');   if (act) act.checked = true;
}

function renderOffersList() {
  const list = document.getElementById('offers-list'); if (!list) return;
  const offers = getOffers();
  if (!offers.length) { list.innerHTML = '<div class="empty-state glass-card" style="padding:3rem;border-radius:1rem"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg><div>No offers yet. Click "+ New Offer" to create one.</div></div>'; return; }
  list.innerHTML = offers.map(o => `
  <div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem;display:flex;align-items:center;gap:1rem;flex-wrap:wrap">
    <div style="flex:1;min-width:200px">
      <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.25rem">
        <span style="font-weight:700;color:#fff">${o.title}</span>
        <span class="status-badge ${o.active ? 'status-completed' : 'status-rejected'}" style="font-size:.65rem">${o.active ? 'Active' : 'Inactive'}</span>
        <span style="font-size:.7rem;padding:.15rem .5rem;border-radius:.375rem;background:rgba(255,255,255,.07);color:rgba(240,240,248,.5)">${o.display}</span>
      </div>
      <div style="font-size:.8rem;color:rgba(240,240,248,.5)">${o.desc || 'No description'}</div>
      <div style="font-size:.75rem;color:#a855f7;margin-top:.25rem">${o.discount}% OFF · ${o.hours}h duration</div>
    </div>
    <div style="display:flex;gap:.5rem;flex-shrink:0">
      <button onclick="toggleOffer('${o.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(37,211,102,.3);color:${o.active ? '#f87171' : '#25d366'};background:rgba(255,255,255,.04);cursor:pointer;font-family:var(--font)">${o.active ? 'Disable' : 'Enable'}</button>
      <button onclick="editOffer('${o.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(124,58,237,.35);color:#a855f7;background:rgba(124,58,237,.1);cursor:pointer;font-family:var(--font)">Edit</button>
      <button onclick="deleteOffer('${o.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(239,68,68,.25);color:#f87171;background:rgba(239,68,68,.08);cursor:pointer;font-family:var(--font)">Delete</button>
    </div>
  </div>`).join('');
}

window.toggleOffer = async function (id) {
  const o = getOffers().find(x => x.id === id); if (!o) return;
  try {
    await apiFetch('PATCH', '/api/offers/' + id, { active: !o.active });
    await loadOffersFromBackend(); renderOffersList();
    addLog('Offer ' + (!o.active ? 'enabled' : 'disabled') + ': ' + o.title);
    adminToast('Offer ' + (!o.active ? 'enabled' : 'disabled'));
  } catch (e) { adminToast('Failed: ' + e.message, 'error'); }
};

window.editOffer = function (id) {
  const o = getOffers().find(x => x.id === id); if (!o) return;
  editingOfferId = id;
  document.getElementById('of-title').value    = o.title    || '';
  document.getElementById('of-badge').value    = o.badge    || '';
  document.getElementById('of-subtitle').value = o.subtitle || '';
  document.getElementById('of-discount').value = o.discount || 50;
  document.getElementById('of-desc').value     = o.desc     || '';
  document.getElementById('of-btn-text').value = o.btnText  || '';
  document.getElementById('of-btn-link').value = o.btnLink  || '';
  document.getElementById('of-hours').value    = o.hours    || 24;
  document.getElementById('of-glow').value     = o.glow     || '#7c3aed';
  document.getElementById('of-display').value  = o.display  || 'hero';
  document.getElementById('of-active').checked = o.active !== false;
  document.getElementById('offer-form-title').textContent = 'Edit Offer';
  const form = document.getElementById('offer-form-wrap');
  form.style.display = 'block';
  form.scrollIntoView({ behavior: 'smooth' });
};

window.deleteOffer = async function (id) {
  if (!confirm('Delete this offer?')) return;
  try {
    await apiFetch('DELETE', '/api/offers/' + id);
    await loadOffersFromBackend(); renderOffersList();
    addLog('Offer deleted: ' + id);
    adminToast('Offer deleted', 'error');
  } catch (e) { adminToast('Delete failed: ' + e.message, 'error'); }
};

/* ═══════════════════════════════════════════════════════════
   ANNOUNCEMENTS — fully backend-driven
═══════════════════════════════════════════════════════════ */
async function loadAnnouncementForm() {
  /* Load from backend first */
  try {
    const ann = await apiFetch('GET', '/api/announcement');
    const data = ann || { enabled: false, text: '', color: 'purple', link: '', linkText: '' };
    setData(ANN_KEY, data);
    _fillAnnouncementForm(data);
    return;
  } catch {}
  /* Fallback to cache */
  _fillAnnouncementForm(getData(ANN_KEY, { enabled: false, text: '', color: 'purple', link: '', linkText: '' }));
}

function _fillAnnouncementForm(ann) {
  const te  = document.getElementById('ann-text');      if (te)  te.value   = ann.text      || '';
  const ce  = document.getElementById('ann-color');     if (ce)  ce.value   = ann.color     || 'purple';
  const en  = document.getElementById('ann-enabled');   if (en)  en.checked = ann.enabled   || false;
  const le  = document.getElementById('ann-link');      if (le)  le.value   = ann.link      || '';
  const lte = document.getElementById('ann-link-text'); if (lte) lte.value  = ann.linkText  || '';
}

function initAnnouncementPanel() {
  const saveBtn = document.getElementById('btn-save-announcement');
  saveBtn && saveBtn.addEventListener('click', async () => {
    const ann = {
      enabled:  document.getElementById('ann-enabled').checked,
      text:     (document.getElementById('ann-text').value    || '').trim(),
      color:    document.getElementById('ann-color').value    || 'purple',
      link:     (document.getElementById('ann-link').value    || '').trim(),
      linkText: (document.getElementById('ann-link-text').value || '').trim(),
    };
    try {
      await apiFetch('POST', '/api/announcement', ann);
      setData(ANN_KEY, ann);
      addLog('Announcement ' + (ann.enabled ? 'enabled' : 'updated') + ': ' + ann.text);
      adminToast('Announcement saved!');
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });

  document.querySelectorAll('.quick-ann-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const t = document.getElementById('ann-text');
      const c = document.getElementById('ann-color');
      if (t) t.value = btn.dataset.text  || '';
      if (c) c.value = btn.dataset.color || 'purple';
      const en = document.getElementById('ann-enabled');
      if (en) en.checked = true;
    });
  });
}

/* ═══════════════════════════════════════════════════════════
   TESTIMONIALS — fully backend-driven
═══════════════════════════════════════════════════════════ */
function parseTestimonial(row) {
  const parts  = (row.username || '').split(' ');
  const handle = parts.length > 1 ? parts[parts.length - 1] : '';
  const name   = handle.startsWith('@') ? parts.slice(0, -1).join(' ') : row.username;
  return {
    id:     String(row.id),
    name:   name   || row.username || 'Anonymous',
    handle: handle || '',
    text:   row.review || '',
    stars:  row.rating || 5,
    active: row.active !== false,
  };
}

async function loadTestimonialsFromBackend() {
  try {
    const rows = await apiFetch('GET', '/api/testimonials');
    const list = rows.map(parseTestimonial);
    if (list.length) setData(TESTI_KEY, list);
    return list.length ? list : getTestimonials();
  } catch (e) { console.warn('[GLS] loadTestimonialsFromBackend failed:', e); return getTestimonials(); }
}

function getTestimonials() {
  const cached = getData(TESTI_KEY, null);
  if (cached && cached.length) return cached;
  return [
    { id: 't1', name: 'Priya Sharma',  handle: '@priya.creates',     text: 'Ordered 500 followers for Rs.250 and got them in under an hour!', stars: 5 },
    { id: 't2', name: 'Rahul Mehta',   handle: '@rahulm_official',   text: '200 followers for Rs.100 is insane value. Will order again.',      stars: 5 },
    { id: 't3', name: 'Ananya Singh',  handle: '@ananyabeauty',      text: 'WhatsApp support is incredibly responsive. 10/10!',                stars: 5 },
  ];
}

function renderTestimonialsAdmin() {
  const list = document.getElementById('testimonials-list'); if (!list) return;
  const testimonials = getTestimonials();
  if (!testimonials.length) { list.innerHTML = '<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><div>No testimonials</div></div>'; return; }
  list.innerHTML = testimonials.map(t => `
  <div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem;display:flex;gap:1rem;align-items:flex-start">
    <div style="flex:1">
      <div style="font-weight:700;color:#fff;font-size:.9rem">${t.name} <span style="color:var(--muted2);font-weight:400">${t.handle}</span></div>
      <div style="font-size:.85rem;color:rgba(240,240,248,.6);margin-top:.375rem;font-style:italic">"${t.text}"</div>
      <div style="margin-top:.375rem;color:#facc15">${'★'.repeat(t.stars || 5)}${'☆'.repeat(5 - (t.stars || 5))}</div>
    </div>
    <button onclick="deleteTestimonial('${t.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.75rem;font-weight:600;background:rgba(239,68,68,.12);color:#f87171;border:1px solid rgba(239,68,68,.25);cursor:pointer;font-family:var(--font);flex-shrink:0">Remove</button>
  </div>`).join('');
}

window.deleteTestimonial = async function (id) {
  try {
    await apiFetch('DELETE', '/api/testimonials/' + id);
    await loadTestimonialsFromBackend(); renderTestimonialsAdmin();
    addLog('Testimonial deleted: ' + id);
    adminToast('Testimonial removed');
  } catch (e) { adminToast('Delete failed: ' + e.message, 'error'); }
};

document.getElementById('btn-add-testimonial').addEventListener('click', async () => {
  const name   = (document.getElementById('testi-name').value   || '').trim();
  const handle = (document.getElementById('testi-handle').value || '').trim();
  const text   = (document.getElementById('testi-text').value   || '').trim();
  const rating = parseInt(document.getElementById('testi-rating').value) || 5;
  if (!name || !text) { adminToast('Name and review are required', 'error'); return; }
  try {
    await apiFetch('POST', '/api/testimonials', { name, handle, text, stars: rating });
    await loadTestimonialsFromBackend(); renderTestimonialsAdmin();
    ['testi-name', 'testi-handle', 'testi-text'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
    addLog('Testimonial added: ' + name);
    adminToast('Testimonial added!');
  } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
});

/* ═══════════════════════════════════════════════════════════
   FAQ MANAGER — fully backend-driven
═══════════════════════════════════════════════════════════ */
async function loadFAQFromBackend() {
  try {
    const rows = await apiFetch('GET', '/api/faq');
    const list = rows.map(r => ({ id: String(r.id), q: r.question || '', a: r.answer || '' }));
    if (list.length) setData(FAQ_KEY, list);
    return list.length ? list : getAdminFAQ();
  } catch (e) { console.warn('[GLS] loadFAQFromBackend failed:', e); return getAdminFAQ(); }
}

function getAdminFAQ() {
  const cached = getData(FAQ_KEY, null);
  if (cached && cached.length) return cached;
  return [
    { id: 'faq1', q: 'How long does delivery take?',          a: 'Orders typically start within 5–30 minutes after payment is confirmed. Full delivery can take up to 24 hours.' },
    { id: 'faq2', q: 'Why must my account be public?',        a: 'Your Instagram account must be Public so followers can follow you. Private accounts cannot receive delivery.' },
    { id: 'faq3', q: 'Do you need my Instagram password?',    a: 'Absolutely NOT. We only need your public username. Never share your password with anyone.' },
    { id: 'faq4', q: 'What if followers drop after delivery?', a: 'We offer a refill guarantee. Contact us on WhatsApp with your Order ID within 30 days.' },
    { id: 'faq5', q: 'How do I track my order?',              a: 'Visit the Track Order page and enter your Order ID (e.g., GLS-231866) to see live status.' },
  ];
}

function renderFAQAdmin() {
  const list = document.getElementById('faq-list'); if (!list) return;
  const faqs = getAdminFAQ();
  if (!faqs.length) { list.innerHTML = '<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><div>No FAQ items.</div></div>'; return; }
  list.innerHTML = faqs.map((f, i) => `
  <div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem">
    <div style="display:flex;align-items:flex-start;gap:1rem">
      <div style="flex:1">
        <div style="font-weight:700;color:#fff;margin-bottom:.375rem">${i + 1}. ${f.q}</div>
        <div style="font-size:.85rem;color:rgba(240,240,248,.55)">${f.a}</div>
      </div>
      <button onclick="deleteFAQItem('${f.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.75rem;font-weight:600;background:rgba(239,68,68,.12);color:#f87171;border:1px solid rgba(239,68,68,.25);cursor:pointer;font-family:var(--font);flex-shrink:0">Remove</button>
    </div>
  </div>`).join('');
}

window.deleteFAQItem = async function (id) {
  try {
    await apiFetch('DELETE', '/api/faq/' + id);
    await loadFAQFromBackend(); renderFAQAdmin();
    adminToast('FAQ item removed');
  } catch (e) { adminToast('Delete failed: ' + e.message, 'error'); }
};

document.getElementById('btn-add-faq').addEventListener('click', async () => {
  const q = (document.getElementById('faq-q-input').value || '').trim();
  const a = (document.getElementById('faq-a-input').value || '').trim();
  if (!q || !a) { adminToast('Question and answer are required', 'error'); return; }
  try {
    await apiFetch('POST', '/api/faq', { q, a });
    await loadFAQFromBackend(); renderFAQAdmin();
    document.getElementById('faq-q-input').value = '';
    document.getElementById('faq-a-input').value = '';
    addLog('FAQ added: ' + q);
    adminToast('FAQ item added!');
  } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
});

/* ═══════════════════════════════════════════════════════════
   POLLS — fully backend-driven
═══════════════════════════════════════════════════════════ */
function parsePoll(row) {
  let options = [];
  try { options = JSON.parse(row.options || '[]'); } catch {}
  let votes = {};
  try { votes = JSON.parse(row.votes || '{}'); } catch {}
  if (!Array.isArray(options)) options = [];
  /* Merge votes into options for display */
  const opts = options.map((o, i) => {
    const text  = typeof o === 'string' ? o : (o.text || '');
    const count = typeof o === 'object' ? (o.votes || 0) : (votes[String(i)] || 0);
    return { text, votes: count };
  });
  return { id: String(row.id), question: row.question || '', options: opts, active: row.active !== false, createdAt: row.created_at || new Date().toISOString() };
}

async function loadPollsFromBackend() {
  try {
    const rows = await apiFetch('GET', '/api/polls');
    const list = rows.map(parsePoll);
    setData(POLLS_KEY, list);
    return list;
  } catch (e) { console.warn('[GLS] loadPollsFromBackend failed:', e); return getPolls(); }
}

function getPolls() { return getData(POLLS_KEY, []); }

function initPollForm() {
  const btn       = document.getElementById('btn-new-poll');
  const form      = document.getElementById('poll-form-wrap');
  const saveBtn   = document.getElementById('btn-save-poll');
  const cancelBtn = document.getElementById('btn-cancel-poll');
  const addOptBtn = document.getElementById('btn-add-poll-opt');

  btn && btn.addEventListener('click', () => { form.style.display = 'block'; form.scrollIntoView({ behavior: 'smooth' }); });
  cancelBtn && cancelBtn.addEventListener('click', () => { form.style.display = 'none'; resetPollForm(); });

  addOptBtn && addOptBtn.addEventListener('click', () => {
    const wrap  = document.getElementById('poll-options-wrap');
    const count = wrap.querySelectorAll('.poll-opt').length + 1;
    const div   = document.createElement('div'); div.className = 'form-group';
    div.innerHTML = `<label class="form-label">Option ${count}</label><input type="text" class="input-base poll-opt" placeholder="Option ${count}" />`;
    wrap.appendChild(div);
  });

  saveBtn && saveBtn.addEventListener('click', async () => {
    const q = (document.getElementById('poll-q').value || '').trim();
    if (!q) { adminToast('Please enter a question', 'error'); return; }
    const opts = [...document.querySelectorAll('.poll-opt')].map(i => i.value.trim()).filter(Boolean);
    if (opts.length < 2) { adminToast('Need at least 2 options', 'error'); return; }
    try {
      await apiFetch('POST', '/api/polls', { question: q, options: opts.map(o => ({ text: o, votes: 0 })), active: true });
      await loadPollsFromBackend();
      form.style.display = 'none'; resetPollForm(); renderPolls();
      addLog('Poll created: ' + q);
      adminToast('Poll created!');
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });
}

function resetPollForm() {
  const qEl = document.getElementById('poll-q'); if (qEl) qEl.value = '';
  const wrap = document.getElementById('poll-options-wrap'); if (!wrap) return;
  wrap.querySelectorAll('.poll-opt').forEach(o => o.value = '');
  const groups = wrap.querySelectorAll('.form-group');
  groups.forEach((g, i) => { if (i >= 2) g.remove(); });
}

function renderPolls() {
  const list = document.getElementById('polls-list'); if (!list) return;
  const polls = getPolls();
  if (!polls.length) { list.innerHTML = '<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><div>No polls yet.</div></div>'; return; }
  list.innerHTML = polls.map(p => {
    const totalVotes = p.options.reduce((s, o) => s + (o.votes || 0), 0) || 1;
    return `<div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.75rem">
        <div style="font-weight:700;color:#fff">${p.question}</div>
        <div style="display:flex;gap:.5rem">
          <span class="status-badge ${p.active ? 'status-completed' : 'status-rejected'}" style="font-size:.65rem">${p.active ? 'Active' : 'Paused'}</span>
          <button onclick="togglePoll('${p.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.7rem;font-weight:600;border:1px solid rgba(124,58,237,.35);color:#a855f7;background:rgba(124,58,237,.1);cursor:pointer;font-family:var(--font)">${p.active ? 'Pause' : 'Resume'}</button>
          <button onclick="deletePoll('${p.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.7rem;font-weight:600;border:1px solid rgba(239,68,68,.25);color:#f87171;background:rgba(239,68,68,.08);cursor:pointer;font-family:var(--font)">Delete</button>
        </div>
      </div>
      ${p.options.map(o => {
        const pct = Math.round((o.votes || 0) / totalVotes * 100);
        return `<div style="margin-bottom:.625rem">
          <div style="display:flex;justify-content:space-between;margin-bottom:.25rem">
            <span style="font-size:.8rem;color:rgba(240,240,248,.7)">${o.text}</span>
            <span style="font-size:.8rem;font-weight:600;color:#a855f7">${o.votes || 0} (${pct}%)</span>
          </div>
          <div style="background:rgba(255,255,255,.06);border-radius:99px;height:6px">
            <div style="background:linear-gradient(90deg,#7c3aed,#4f46e5);border-radius:99px;height:6px;width:${pct}%;transition:width .6s ease"></div>
          </div>
        </div>`;
      }).join('')}
    </div>`;
  }).join('');
}

window.togglePoll = async function (id) {
  const p = getPolls().find(x => x.id === id); if (!p) return;
  try {
    await apiFetch('PATCH', '/api/polls/' + id, { active: !p.active });
    await loadPollsFromBackend(); renderPolls();
    adminToast('Poll ' + (!p.active ? 'resumed' : 'paused'));
  } catch (e) { adminToast('Failed: ' + e.message, 'error'); }
};

window.deletePoll = async function (id) {
  if (!confirm('Delete this poll?')) return;
  try {
    await apiFetch('DELETE', '/api/polls/' + id);
    await loadPollsFromBackend(); renderPolls();
    addLog('Poll deleted: ' + id);
    adminToast('Poll deleted', 'error');
  } catch (e) { adminToast('Delete failed: ' + e.message, 'error'); }
};

/* ═══════════════════════════════════════════════════════════
   NOTIFICATIONS — fully backend-driven
═══════════════════════════════════════════════════════════ */
async function loadNotifsFromBackend() {
  try {
    const list = await apiFetch('GET', '/api/notifications');
    setData(NOTIFS_KEY, list);
    return list;
  } catch (e) { console.warn('[GLS] loadNotifsFromBackend failed:', e); return getNotifFeed(); }
}

function getNotifFeed()        { return getData(NOTIFS_KEY, []); }
function getNotifSettings()    { return getData(NOTIF_SETTINGS_KEY, { sound: true, badge: true, popup: true }); }

function renderNotifList() {
  const list = document.getElementById('notif-list'); if (!list) return;
  const notifs = getNotifFeed();
  if (!notifs.length) { list.innerHTML = '<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><div>No notifications yet.</div></div>'; return; }
  list.innerHTML = notifs.map(n => `
  <div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem;display:flex;align-items:center;gap:1rem">
    <div style="flex:1">
      <div style="font-weight:600;color:#fff">${n.title || n.message || 'Notification'}</div>
      <div style="font-size:.8rem;color:rgba(240,240,248,.5);margin-top:.25rem">${n.body || n.desc || ''}</div>
      <div style="font-size:.7rem;color:rgba(240,240,248,.3);margin-top:.25rem">${n.createdAt ? new Date(n.createdAt).toLocaleString('en-IN') : ''}</div>
    </div>
    <button onclick="deleteNotif('${n.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.75rem;font-weight:600;background:rgba(239,68,68,.12);color:#f87171;border:1px solid rgba(239,68,68,.25);cursor:pointer;font-family:var(--font);flex-shrink:0">Remove</button>
  </div>`).join('');
}

window.deleteNotif = async function (id) {
  try {
    await apiFetch('DELETE', '/api/notifications/' + id);
    await loadNotifsFromBackend(); renderNotifList();
    adminToast('Notification removed');
  } catch (e) { adminToast('Delete failed: ' + e.message, 'error'); }
};

function initNotifPanel() {
  const saveBtn = document.getElementById('btn-save-notif');
  saveBtn && saveBtn.addEventListener('click', async () => {
    const title = (document.getElementById('notif-title')?.value || '').trim();
    const body  = (document.getElementById('notif-body')?.value  || '').trim();
    if (!title) { adminToast('Title is required', 'error'); return; }
    try {
      await apiFetch('POST', '/api/notifications', { title, body });
      await loadNotifsFromBackend(); renderNotifList();
      const t = document.getElementById('notif-title'); if (t) t.value = '';
      const b = document.getElementById('notif-body');  if (b) b.value = '';
      addLog('Notification sent: ' + title);
      adminToast('Notification saved!');
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });

  const settingsBtn = document.getElementById('btn-save-notif-settings');
  settingsBtn && settingsBtn.addEventListener('click', () => {
    const s = {
      sound:   document.getElementById('notif-sound')?.checked   !== false,
      badge:   document.getElementById('notif-badge')?.checked   !== false,
      popup:   document.getElementById('notif-popup')?.checked   !== false,
    };
    setData(NOTIF_SETTINGS_KEY, s);
    adminToast('Notification settings saved!');
  });
}

/* ═══════════════════════════════════════════════════════════
   SERVICES — fully backend-driven
═══════════════════════════════════════════════════════════ */
function parseService(row) {
  let extra = {};
  try { extra = JSON.parse(row.description || '{}'); } catch {}
  return {
    id:       String(row.id),
    name:     row.name   || '',
    price:    row.price  || 50,
    minQty:   extra.minQty   || 10,
    discount: extra.discount || 50,
    desc:     extra.desc     || '',
    active:   row.active !== false,
  };
}

async function loadServicesFromBackend() {
  try {
    const rows = await apiFetch('GET', '/api/services');
    const list = rows.map(parseService);
    setData(SERVICES_KEY, list);
    return list;
  } catch (e) { console.warn('[GLS] loadServicesFromBackend failed:', e); return getServices(); }
}

function getServices() { return getData(SERVICES_KEY, []); }

function initServiceForm() {
  const btn       = document.getElementById('btn-new-service');
  const form      = document.getElementById('service-form-wrap');
  const cancelBtn = document.getElementById('btn-cancel-service');

  btn && btn.addEventListener('click', () => {
    editingServiceId = null; clearServiceForm();
    document.getElementById('service-form-title').textContent = 'Add New Service';
    form.style.display = 'block';
    form.scrollIntoView({ behavior: 'smooth' });
  });
  cancelBtn && cancelBtn.addEventListener('click', () => { form.style.display = 'none'; clearServiceForm(); editingServiceId = null; });

  document.getElementById('btn-save-service') && document.getElementById('btn-save-service').addEventListener('click', async () => {
    const name = (document.getElementById('svc-name').value || '').trim();
    if (!name) { adminToast('Service name required', 'error'); return; }
    const payload = {
      name,
      price:    parseInt(document.getElementById('svc-price').value)   || 50,
      minQty:   parseInt(document.getElementById('svc-min-qty').value)  || 10,
      discount: parseInt(document.getElementById('svc-discount').value) || 50,
      desc:     (document.getElementById('svc-desc').value || '').trim(),
      active:   document.getElementById('svc-active').checked,
    };
    try {
      if (editingServiceId) {
        await apiFetch('PATCH', '/api/services/' + editingServiceId, payload);
        adminToast('Service updated!');
        addLog('Service edited: ' + name);
      } else {
        await apiFetch('POST', '/api/services', payload);
        adminToast('Service added!');
        addLog('Service added: ' + name);
      }
      await loadServicesFromBackend();
      form.style.display = 'none'; clearServiceForm(); editingServiceId = null;
      renderServicesList();
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });
}

function clearServiceForm() {
  ['svc-name', 'svc-price', 'svc-min-qty', 'svc-discount', 'svc-desc'].forEach(id => { const e = document.getElementById(id); if (e) e.value = ''; });
  const a = document.getElementById('svc-active'); if (a) a.checked = true;
}

function renderServicesList() {
  const list = document.getElementById('services-list'); if (!list) return;
  const svcs = getServices();
  if (!svcs.length) { list.innerHTML = '<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><div>No services yet.</div></div>'; return; }
  list.innerHTML = svcs.map(s => `
  <div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem;display:flex;align-items:center;gap:1rem;flex-wrap:wrap">
    <div style="flex:1;min-width:160px">
      <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.25rem">
        <span style="font-weight:700;color:#fff">${s.name}</span>
        <span class="status-badge ${s.active ? 'status-completed' : 'status-rejected'}" style="font-size:.65rem">${s.active ? 'Active' : 'Off'}</span>
      </div>
      <div style="font-size:.8rem;color:rgba(240,240,248,.5)">Rs.${s.price} starting · Min ${s.minQty} · ${s.discount}% off</div>
      <div style="font-size:.75rem;color:rgba(240,240,248,.4);margin-top:.1rem">${s.desc}</div>
    </div>
    <div style="display:flex;gap:.5rem;flex-shrink:0">
      <button onclick="editService('${s.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(124,58,237,.35);color:#a855f7;background:rgba(124,58,237,.1);cursor:pointer;font-family:var(--font)">Edit</button>
      <button onclick="toggleService('${s.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(37,211,102,.3);color:${s.active ? '#f87171' : '#25d366'};background:rgba(255,255,255,.04);cursor:pointer;font-family:var(--font)">${s.active ? 'Disable' : 'Enable'}</button>
      <button onclick="deleteService('${s.id}','${s.name}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(239,68,68,.35);color:#f87171;background:rgba(239,68,68,.08);cursor:pointer;font-family:var(--font)">Delete</button>
    </div>
  </div>`).join('');
}

window.editService = function (id) {
  const s = getServices().find(x => x.id === id); if (!s) return;
  editingServiceId = id;
  document.getElementById('svc-name').value     = s.name     || '';
  document.getElementById('svc-price').value    = s.price    || 50;
  document.getElementById('svc-min-qty').value  = s.minQty   || 10;
  document.getElementById('svc-discount').value = s.discount || 50;
  document.getElementById('svc-desc').value     = s.desc     || '';
  document.getElementById('svc-active').checked = s.active !== false;
  document.getElementById('service-form-title').textContent = 'Edit Service';
  document.getElementById('service-form-wrap').style.display = 'block';
};

window.toggleService = async function (id) {
  const s = getServices().find(x => x.id === id); if (!s) return;
  try {
    await apiFetch('PATCH', '/api/services/' + id, { active: !s.active });
    await loadServicesFromBackend(); renderServicesList();
    adminToast('Service ' + (!s.active ? 'enabled' : 'disabled'));
  } catch (e) { adminToast('Failed: ' + e.message, 'error'); }
};

window.deleteService = async function (id, name) {
  if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
  try {
    await apiFetch('DELETE', '/api/services/' + id);
    await loadServicesFromBackend(); renderServicesList();
    adminToast('Service deleted');
  } catch (e) { adminToast('Delete failed: ' + e.message, 'error'); }
};

/* ═══════════════════════════════════════════════════════════
   LIVE STATS
═══════════════════════════════════════════════════════════ */
function loadStatsForm() {
  const stats = getData(STATS_KEY, { orders: 12847, customers: 5231, discount: 50, satisfaction: 99 });
  const fields = ['stat-orders', 'stat-customers', 'stat-discount', 'stat-satisfaction'];
  const keys   = ['orders', 'customers', 'discount', 'satisfaction'];
  fields.forEach((id, i) => { const e = document.getElementById(id); if (e) e.value = stats[keys[i]] || ''; });
  /* Load live from backend */
  apiFetch('GET', '/api/live-stats')
    .then(data => {
      if (!Array.isArray(data)) return;
      const map = {};
      data.forEach(row => { map[row.stat_key] = row.stat_value; });
      const merged = Object.assign({}, stats, map);
      setData(STATS_KEY, merged);
      fields.forEach((id, i) => { const e = document.getElementById(id); if (e && merged[keys[i]] !== undefined) e.value = merged[keys[i]]; });
    })
    .catch(() => {});
}

function initStatsPanel() {
  document.getElementById('btn-save-stats') && document.getElementById('btn-save-stats').addEventListener('click', async () => {
    const stats = {
      orders:       parseInt(document.getElementById('stat-orders').value)       || 12847,
      customers:    parseInt(document.getElementById('stat-customers').value)    || 5231,
      discount:     parseInt(document.getElementById('stat-discount').value)     || 50,
      satisfaction: parseInt(document.getElementById('stat-satisfaction').value) || 99,
    };
    setData(STATS_KEY, stats);
    try {
      await apiFetch('POST', '/api/live-stats', Object.entries(stats).map(([k, v]) => ({ stat_key: k, stat_value: String(v) })));
      const msg = document.getElementById('stats-saved-msg');
      if (msg) { msg.style.display = 'block'; setTimeout(() => msg.style.display = 'none', 3000); }
      addLog('Live stats updated');
      adminToast('Stats saved! Reload homepage to see changes.');
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });
}

/* ═══════════════════════════════════════════════════════════
   CUSTOMERS
═══════════════════════════════════════════════════════════ */
function renderCustomers(search = '') {
  const list = document.getElementById('customers-list'); if (!list) return;
  const orders = getOrders();
  const map = new Map();
  orders.forEach(o => {
    if (!o.username) return;
    const key = o.username.toLowerCase();
    if (!map.has(key)) map.set(key, { username: o.username, orders: [], totalSpent: 0 });
    const c = map.get(key);
    c.orders.push(o);
    if (o.paymentStatus === 'Verified') c.totalSpent += (o.amount || 0);
  });
  let customers = [...map.values()];
  if (search) { const q = search.toLowerCase(); customers = customers.filter(c => c.username.toLowerCase().includes(q)); }
  if (!customers.length) { list.innerHTML = '<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><div>No customers found.</div></div>'; return; }
  list.innerHTML = `<div class="orders-table-wrap"><table class="orders-table"><thead><tr><th>Username</th><th>Total Orders</th><th>Total Spent</th><th>Latest Status</th></tr></thead><tbody>${
    customers.map(c => {
      const latest = [...c.orders].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
      return `<tr><td><strong style="color:#a855f7">@${c.username}</strong></td><td>${c.orders.length}</td><td style="color:#4ade80">Rs.${c.totalSpent.toLocaleString()}</td><td>${statusBadge(latest?.orderStatus || 'Pending')}</td></tr>`;
    }).join('')
  }</tbody></table></div>`;
}

function initCustomerSearch() {
  const s = document.getElementById('customer-search');
  s && s.addEventListener('input', e => renderCustomers(e.target.value.trim()));
}

/* ═══════════════════════════════════════════════════════════
   PAYMENT SETTINGS — backend-driven
═══════════════════════════════════════════════════════════ */
function loadPaymentForm() {
  const cfg = getData(PAYMENT_KEY, { upi: 'dongaming9311@gmail.com', instructions: '', qrEnabled: true, qrImage: '' });
  _fillPaymentForm(cfg);
  apiFetch('GET', '/api/payment')
    .then(data => {
      if (!data) return;
      const merged = {
        upi:          data.upi          || cfg.upi,
        instructions: data.instructions || cfg.instructions,
        qrEnabled:    data.qrEnabled !== undefined ? data.qrEnabled === 'true' : cfg.qrEnabled,
        qrImage:      data.qrImage   || cfg.qrImage,
      };
      setData(PAYMENT_KEY, merged);
      _fillPaymentForm(merged);
    })
    .catch(() => {});
}

function _fillPaymentForm(cfg) {
  const upiEl          = document.getElementById('pay-upi-id');
  const instrEl        = document.getElementById('pay-instructions');
  const qrEnabledEl    = document.getElementById('pay-qr-enabled');
  const qrPreviewWrap  = document.getElementById('qr-preview-wrap');
  const qrPreviewImg   = document.getElementById('qr-preview-img');
  if (upiEl)       upiEl.value       = cfg.upi          || '';
  if (instrEl)     instrEl.value     = cfg.instructions  || '';
  if (qrEnabledEl) qrEnabledEl.checked = cfg.qrEnabled !== false;
  if (cfg.qrImage && qrPreviewWrap && qrPreviewImg) {
    qrPreviewImg.src = cfg.qrImage;
    qrPreviewWrap.style.display = 'block';
  }
}

function initPaymentPanel() {
  let qrImageData = getData(PAYMENT_KEY, {}).qrImage || '';

  const fileInput   = document.getElementById('qr-file-input');
  const zone        = document.getElementById('qr-upload-zone');
  const previewWrap = document.getElementById('qr-preview-wrap');
  const previewImg  = document.getElementById('qr-preview-img');
  const removeBtn   = document.getElementById('qr-preview-remove');

  fileInput && fileInput.addEventListener('change', e => {
    const file = e.target.files[0];
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = ev => {
      qrImageData = ev.target.result;
      if (previewImg) previewImg.src = qrImageData;
      if (previewWrap) previewWrap.style.display = 'block';
    };
    reader.readAsDataURL(file);
  });

  zone && zone.addEventListener('dragover',  e => { e.preventDefault(); zone.classList.add('drag-over'); });
  zone && zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
  zone && zone.addEventListener('drop', e => {
    e.preventDefault(); zone.classList.remove('drag-over');
    const file = e.dataTransfer.files[0];
    if (file && fileInput) { const dt = new DataTransfer(); dt.items.add(file); fileInput.files = dt.files; fileInput.dispatchEvent(new Event('change')); }
  });

  removeBtn && removeBtn.addEventListener('click', () => {
    qrImageData = '';
    if (previewImg)  previewImg.src = '';
    if (previewWrap) previewWrap.style.display = 'none';
    if (fileInput)   fileInput.value = '';
  });

  document.getElementById('btn-save-payment') && document.getElementById('btn-save-payment').addEventListener('click', async () => {
    const upi          = (document.getElementById('pay-upi-id').value      || '').trim();
    const instructions = (document.getElementById('pay-instructions').value || '').trim();
    const qrEnabled    = document.getElementById('pay-qr-enabled').checked;

    const siteCfg = getConfig();
    siteCfg.upi = upi || siteCfg.upi;
    setData(CONFIG_KEY, siteCfg);

    const paymentCfg = { upi, instructions, qrEnabled, qrImage: qrImageData };
    setData(PAYMENT_KEY, paymentCfg);

    try {
      await apiFetch('POST', '/api/payment', { upi, instructions, qrEnabled: String(qrEnabled), qrImage: qrImageData });
      const msg = document.getElementById('payment-saved-msg');
      if (msg) { msg.style.display = 'block'; setTimeout(() => msg.style.display = 'none', 3500); }
      addLog('Payment settings updated. UPI: ' + upi);
      adminToast('Payment settings saved!');
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });
}

/* ═══════════════════════════════════════════════════════════
   FOLLOWER PRICING — backend-driven via site_settings
═══════════════════════════════════════════════════════════ */
function _fpCalcPreview() {
  const baseRate = parseFloat(document.getElementById('fp-per-rupee')?.value) || 1;
  const disc     = parseFloat(document.getElementById('fp-discount')?.value)  || 0;
  const effective = disc < 100 ? baseRate / (1 - disc / 100) : baseRate;
  const rateStr   = Number.isInteger(Math.round(effective * 100) / 100)
    ? effective.toFixed(0)
    : effective.toFixed(2).replace(/\.?0+$/, '');
  const set = (id, v) => { const e = document.getElementById(id); if (e) e.textContent = v; };
  set('fp-preview-rate', rateStr);
  set('fp-preview-50',   Math.floor(50  * effective).toLocaleString());
  set('fp-preview-100',  Math.floor(100 * effective).toLocaleString());
  set('fp-preview-500',  Math.floor(500 * effective).toLocaleString());
  const msgEl = document.getElementById('fp-preview-msg');
  if (msgEl) {
    msgEl.textContent = disc > 0
      ? `With ${disc}% OFF: ₹1 = ${rateStr} followers (customer pays only ₹${(1 - disc / 100).toFixed(2)} per follower at base rate)`
      : `No discount active — ₹1 = ${rateStr} followers at full price.`;
  }
}

function loadFollowerPricingForm() {
  apiFetch('GET', '/api/config')
    .then(cfg => {
      if (!cfg) return;
      const prEl = document.getElementById('fp-per-rupee');
      const diEl = document.getElementById('fp-discount');
      if (prEl) prEl.value = cfg.followers_per_rupee !== undefined ? cfg.followers_per_rupee : '1';
      if (diEl) diEl.value = cfg.followers_discount  !== undefined ? cfg.followers_discount  : '50';
      _fpCalcPreview();
    })
    .catch(() => { _fpCalcPreview(); });
}

function initFollowerPricingPanel() {
  const prEl = document.getElementById('fp-per-rupee');
  const diEl = document.getElementById('fp-discount');
  prEl && prEl.addEventListener('input', _fpCalcPreview);
  diEl && diEl.addEventListener('input', _fpCalcPreview);

  const saveBtn = document.getElementById('btn-save-follower-pricing');
  saveBtn && saveBtn.addEventListener('click', async () => {
    const perRupee = parseFloat(document.getElementById('fp-per-rupee')?.value);
    const discount = parseFloat(document.getElementById('fp-discount')?.value);
    if (isNaN(perRupee) || perRupee <= 0) { adminToast('Base rate must be a positive number', 'error'); return; }
    if (isNaN(discount) || discount < 0 || discount >= 100) { adminToast('Discount must be between 0 and 99', 'error'); return; }
    try {
      await apiFetch('POST', '/api/config', {
        followers_per_rupee: String(perRupee),
        followers_discount:  String(discount),
      });
      const msg = document.getElementById('fp-saved-msg');
      if (msg) { msg.style.display = 'block'; setTimeout(() => msg.style.display = 'none', 3500); }
      addLog('Follower pricing updated: ' + perRupee + '/₹1, ' + discount + '% off');
      adminToast('Follower pricing saved! Website updated live.');
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });

  _fpCalcPreview();
}

/* ═══════════════════════════════════════════════════════════
   SETTINGS — backend-driven
═══════════════════════════════════════════════════════════ */
function loadSettingsForm() {
  const cfg    = getConfig();
  const fields = { whatsapp: 'cfg-whatsapp', upi: 'cfg-upi', email: 'cfg-email', telegram: 'cfg-telegram', instagram: 'cfg-instagram', minOrder: 'cfg-min-order' };
  Object.entries(fields).forEach(([k, id]) => { const e = document.getElementById(id); if (e) e.value = cfg[k] || ''; });
  apiFetch('GET', '/api/config')
    .then(data => {
      if (!data) return;
      const merged = Object.assign({}, cfg, data);
      setData(CONFIG_KEY, merged);
      Object.entries(fields).forEach(([k, id]) => { const e = document.getElementById(id); if (e && merged[k] !== undefined) e.value = merged[k]; });
    })
    .catch(() => {});
}

function initSettingsPanel() {
  document.getElementById('btn-save-settings') && document.getElementById('btn-save-settings').addEventListener('click', async () => {
    const cfg = {
      whatsapp:  (document.getElementById('cfg-whatsapp').value   || '').trim(),
      upi:       (document.getElementById('cfg-upi').value        || '').trim(),
      email:     (document.getElementById('cfg-email').value      || '').trim(),
      telegram:  (document.getElementById('cfg-telegram').value   || '').trim(),
      instagram: (document.getElementById('cfg-instagram').value  || '').trim(),
      minOrder:  parseInt(document.getElementById('cfg-min-order').value) || 50,
    };
    setData(CONFIG_KEY, cfg);
    try {
      await apiFetch('POST', '/api/config', cfg);
      const msg = document.getElementById('settings-saved-msg');
      if (msg) { msg.style.display = 'block'; setTimeout(() => msg.style.display = 'none', 3000); }
      addLog('Settings updated');
      adminToast('Settings saved!');
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });

  document.getElementById('btn-change-pass') && document.getElementById('btn-change-pass').addEventListener('click', () => {
    const cur = (document.getElementById('cfg-cur-pass').value || '').trim();
    const nw  = (document.getElementById('cfg-new-pass').value || '').trim();
    const msg = document.getElementById('pass-change-msg');
    if (cur !== sessionStorage.getItem('admin_pass')) {
      if (msg) { msg.textContent = 'Current password is incorrect.'; msg.style.color = '#f87171'; msg.style.display = 'block'; }
      return;
    }
    if (nw.length < 6) { if (msg) { msg.textContent = 'New password must be at least 6 characters.'; msg.style.color = '#f87171'; msg.style.display = 'block'; } return; }
    sessionStorage.setItem('admin_pass', nw);
    document.getElementById('cfg-cur-pass').value = '';
    document.getElementById('cfg-new-pass').value = '';
    if (msg) { msg.textContent = 'Password changed successfully!'; msg.style.color = '#4ade80'; msg.style.display = 'block'; setTimeout(() => msg.style.display = 'none', 3000); }
    addLog('Admin password changed');
    adminToast('Password changed!');
  });
}

/* ═══════════════════════════════════════════════════════════
   ACTIVITY LOGS — loaded from backend
═══════════════════════════════════════════════════════════ */
async function loadLogsFromBackend() {
  try {
    const rows = await apiFetch('GET', '/api/activity-logs');
    const list = rows.map(r => ({ action: r.action, at: r.created_at }));
    setData(LOGS_KEY, list);
    return list;
  } catch (e) { console.warn('[GLS] loadLogsFromBackend failed:', e); return getData(LOGS_KEY, []); }
}

function renderLogs() {
  const list = document.getElementById('logs-list'); if (!list) return;
  const logs = getData(LOGS_KEY, []);
  if (!logs.length) { list.innerHTML = '<div class="empty-state" style="padding:3rem"><div>No activity logs yet.</div></div>'; return; }
  list.innerHTML = logs.map((l, i) => `
  <div style="padding:.875rem 1.25rem;border-bottom:1px solid rgba(255,255,255,.05);display:flex;align-items:center;justify-content:space-between;${i === 0 ? 'border-top-left-radius:1rem;border-top-right-radius:1rem' : ''}">
    <span style="font-size:.85rem;color:rgba(240,240,248,.8)">${l.action}</span>
    <span style="font-size:.75rem;color:rgba(240,240,248,.3);flex-shrink:0;margin-left:1rem">${new Date(l.at).toLocaleString('en-IN')}</span>
  </div>`).join('');
}

function initLogsPanel() {
  document.getElementById('btn-clear-logs') && document.getElementById('btn-clear-logs').addEventListener('click', async () => {
    if (!confirm('Clear all activity logs?')) return;
    try {
      await apiFetch('DELETE', '/api/activity-logs');
      setData(LOGS_KEY, []); renderLogs();
      adminToast('Logs cleared');
    } catch (e) { adminToast('Clear failed: ' + e.message, 'error'); }
  });
}

/* ═══════════════════════════════════════════════════════════
   BACKUP & EXPORT
═══════════════════════════════════════════════════════════ */
function exportCSV() {
  const orders = getOrders();
  if (!orders.length) { adminToast('No orders to export', 'error'); return; }
  const header = ['Order ID', 'Username', 'Service', 'Quantity', 'Payment Method', 'Amount (Rs)', 'Coins Spent', 'Status', 'Payment Status', 'Date'];
  const rows   = orders.map(o => [
    o.orderId, o.username, o.service, o.quantity,
    o.paymentMethod || 'cash',
    o.paymentMethod === 'coins' ? 0 : (o.amount || 0),
    o.paymentMethod === 'coins' ? (o.coinsSpent || 0) : 0,
    o.orderStatus, o.paymentStatus, new Date(o.createdAt).toLocaleDateString('en-IN'),
  ]);
  const csv    = [header, ...rows].map(r => r.map(v => `"${(v || '').toString().replace(/"/g, '""')}"`).join(',')).join('\n');
  downloadFile(csv, 'growthlab-orders.csv', 'text/csv');
  addLog('CSV exported');
  adminToast('CSV exported!');
}

function initBackup() {
  document.getElementById('btn-export-json') && document.getElementById('btn-export-json').addEventListener('click', async () => {
    const backup = {
      exportedAt:    new Date().toISOString(),
      orders:        getOrders(),
      testimonials:  getTestimonials(),
      offers:        getOffers(),
      faq:           getAdminFAQ(),
      polls:         getPolls(),
      notifications: getNotifFeed(),
      services:      getServices(),
      announcement:  getData(ANN_KEY, {}),
      stats:         getData(STATS_KEY, {}),
      config:        getConfig(),
    };
    downloadFile(JSON.stringify(backup, null, 2), 'growthlab-backup-' + Date.now() + '.json', 'application/json');
    /* Also save to Supabase backups table */
    try {
      await apiFetch('POST', '/api/backups', { backup_name: 'backup-' + new Date().toISOString().slice(0, 19), backup_data: backup });
    } catch {}
    addLog('Full backup exported');
    adminToast('Backup exported!');
  });

  document.getElementById('btn-restore') && document.getElementById('btn-restore').addEventListener('click', () => {
    const file = document.getElementById('restore-file').files[0];
    if (!file) { adminToast('Please choose a backup file', 'error'); return; }
    const reader = new FileReader();
    reader.onload = async e => {
      try {
        const data = JSON.parse(e.target.result);
        if (data.testimonials)  setData(TESTI_KEY,    data.testimonials);
        if (data.offers)        setData(OFFERS_KEY,   data.offers);
        if (data.faq)           setData(FAQ_KEY,       data.faq);
        if (data.polls)         setData(POLLS_KEY,     data.polls);
        if (data.notifications) setData(NOTIFS_KEY,    data.notifications);
        if (data.services)      setData(SERVICES_KEY,  data.services);
        if (data.announcement)  setData(ANN_KEY,       data.announcement);
        if (data.stats)         setData(STATS_KEY,     data.stats);
        if (data.config)        setData(CONFIG_KEY,    data.config);
        const msg = document.getElementById('restore-msg');
        if (msg) { msg.textContent = 'Backup restored! Refreshing...'; msg.style.color = '#4ade80'; msg.style.display = 'block'; }
        addLog('Backup restored from file');
        adminToast('Backup restored!');
        setTimeout(() => location.reload(), 2000);
      } catch {
        const msg = document.getElementById('restore-msg');
        if (msg) { msg.textContent = 'Invalid backup file.'; msg.style.color = '#f87171'; msg.style.display = 'block'; }
        adminToast('Invalid backup file', 'error');
      }
    };
    reader.readAsText(file);
  });
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}

/* ═══════════════════════════════════════════════════════════
   CONTENT EDITOR — About & Trust sections
═══════════════════════════════════════════════════════════ */
async function loadContentForm() {
  try {
    const cfg = await apiFetch('GET', '/api/config');
    const setVal = (id, val) => { const e = document.getElementById(id); if (e && val !== undefined && val !== null) e.value = val; };
    setVal('about-desc-1',  cfg.about_desc1    || '');
    setVal('about-desc-2',  cfg.about_desc2    || '');
    setVal('about-founded', cfg.about_founded  || '2026');
    setVal('about-location',cfg.about_location || 'Based in India');
    setVal('about-tagline', cfg.about_tagline  || 'New service, built to last');
    setVal('trust-item-1-title', cfg.trust1_title || '');
    setVal('trust-item-1-desc',  cfg.trust1_desc  || '');
    setVal('trust-item-2-title', cfg.trust2_title || '');
    setVal('trust-item-2-desc',  cfg.trust2_desc  || '');
    setVal('trust-item-3-title', cfg.trust3_title || '');
    setVal('trust-item-3-desc',  cfg.trust3_desc  || '');
    setVal('trust-item-4-title', cfg.trust4_title || '');
    setVal('trust-item-4-desc',  cfg.trust4_desc  || '');
  } catch (e) { console.warn('[GLS] loadContentForm failed:', e); }
}

function initContentPanel() {
  const saveBtn = document.getElementById('btn-save-content');
  saveBtn && saveBtn.addEventListener('click', async () => {
    const getVal = (id) => (document.getElementById(id)?.value || '').trim();
    const payload = {
      about_desc1:    getVal('about-desc-1'),
      about_desc2:    getVal('about-desc-2'),
      about_founded:  getVal('about-founded'),
      about_location: getVal('about-location'),
      about_tagline:  getVal('about-tagline'),
      trust1_title:   getVal('trust-item-1-title'),
      trust1_desc:    getVal('trust-item-1-desc'),
      trust2_title:   getVal('trust-item-2-title'),
      trust2_desc:    getVal('trust-item-2-desc'),
      trust3_title:   getVal('trust-item-3-title'),
      trust3_desc:    getVal('trust-item-3-desc'),
      trust4_title:   getVal('trust-item-4-title'),
      trust4_desc:    getVal('trust-item-4-desc'),
    };
    try {
      await apiFetch('POST', '/api/config', payload);
      const msg = document.getElementById('content-saved-msg');
      if (msg) { msg.style.display = 'block'; setTimeout(() => msg.style.display = 'none', 3500); }
      addLog('About & Trust content updated');
      adminToast('Content saved! Reload website to see changes.');
    } catch (e) { adminToast('Save failed: ' + e.message, 'error'); }
  });
}
