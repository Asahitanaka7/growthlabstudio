/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio — Backend API Client
   Single source of truth: https://growthlabstudio.onrender.com
   Supabase direct access removed — all calls go through Render API
═══════════════════════════════════════════════════════════ */

const API_BASE_CLIENT = "https://growthlabstudio.onrender.com";

/* ── Auth header helper (reads sessionStorage set by admin.js) ── */
function _clientAdminHeaders() {
  return {
    'Content-Type': 'application/json',
    'x-admin-pass': sessionStorage.getItem('admin_pass') || ''
  };
}

/* ══════════════════════════════════════════════════════════
   ROW MAPPING — kept to stay compatible with admin.js
══════════════════════════════════════════════════════════ */

function orderToRow(order) {
  const price = Math.round(order.amount || order.final || 0);
  const profileImg = order.profileScreenshot || null;
  const paymentImg = order.paymentScreenshot || null;
  return {
    order_id:               order.orderId                   || null,
    username:               order.username                  || null,
    service:                order.service                   || null,
    quantity:               order.quantity                  || 0,
    price:                  price,
    status:                 order.orderStatus               || 'Pending',
    payment_status:         order.paymentStatus             || 'Unpaid',
    screenshot:             profileImg,
    payment_ss:             paymentImg,
    profile_screenshot_url: profileImg,
    payment_screenshot_url: paymentImg,
    post_url:               order.postUrl                   || null,
    whatsapp:               order.whatsapp                  || null,
    admin_note:             (order.adminNotes || []).join('\n') || null,
    notes:                  JSON.stringify({
      postUrl:       order.postUrl      || '',
      customerNotes: order.notes        || '',
      adminNotes:    order.adminNotes   || [],
      normalAmount:  order.normalAmount || order.amount || 0,
    }),
  };
}

function rowToOrder(row) {
  let extra = {};
  try { extra = JSON.parse(row.notes || '{}'); } catch {}
  return {
    orderId:           row.order_id,
    username:          row.username    || '',
    service:           row.service     || '',
    quantity:          row.quantity    || 0,
    amount:            row.price       || 0,
    normalAmount:      extra.normalAmount || row.price || 0,
    orderStatus:       row.status          || 'Pending',
    paymentStatus:     row.payment_status  || extra.paymentStatus || 'Unpaid',
    profileScreenshot: row.profile_screenshot_url || row.screenshot || null,
    paymentScreenshot: row.payment_screenshot_url || row.payment_ss || null,
    postUrl:           row.post_url || extra.postUrl || '',
    notes:             extra.customerNotes || '',
    whatsapp:          row.whatsapp || null,
    adminNotes:        extra.adminNotes || (row.admin_note ? [row.admin_note] : []),
    createdAt:         row.created_at  || new Date().toISOString(),
  };
}

/* ── Generate Order ID ───────────────────────────────────── */
function generateOrderId() {
  return 'GLS-' + Math.floor(100000 + Math.random() * 900000);
}

/* ══════════════════════════════════════════════════════════
   ORDERS — Render API CRUD
   All calls route through https://growthlabstudio.onrender.com
══════════════════════════════════════════════════════════ */

/* ── Insert new order (customer-facing, no auth needed) ── */
async function sbInsertOrder(order) {
  try {
    const r = await fetch(`${API_BASE_CLIENT}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(orderToRow(order))
    });
    if (!r.ok) { console.error('sbInsertOrder HTTP', r.status); return false; }
    return true;
  } catch (e) { console.error('sbInsertOrder error:', e); return false; }
}

/* ── Fetch single order by order_id (public, for track page) ── */
async function sbGetOrderById(orderId) {
  try {
    const r = await fetch(`${API_BASE_CLIENT}/api/order/${encodeURIComponent(orderId)}`);
    if (!r.ok) return null;
    return rowToOrder(await r.json());
  } catch (e) { console.error('sbGetOrderById error:', e); return null; }
}

/* ── Fetch all orders (admin only) ── */
async function sbGetOrders() {
  try {
    const r = await fetch(`${API_BASE_CLIENT}/api/orders`, { headers: _clientAdminHeaders() });
    if (!r.ok) { console.error('sbGetOrders HTTP', r.status); return []; }
    return (await r.json()).map(rowToOrder);
  } catch (e) { console.error('sbGetOrders error:', e); return []; }
}

/* ── Update order (admin only) ── */
async function sbUpdateOrder(order) {
  try {
    const r = await fetch(`${API_BASE_CLIENT}/api/order/${order.orderId}`, {
      method: 'PATCH',
      headers: _clientAdminHeaders(),
      body: JSON.stringify({
        status: order.orderStatus,
        admin_note: (order.adminNotes || []).join('\n') || order.adminNote || ''
      })
    });
    return r.ok;
  } catch (e) { console.error('sbUpdateOrder error:', e); return false; }
}

/* ── Delete order (admin only) ── */
async function sbDeleteOrder(orderId) {
  try {
    const r = await fetch(`${API_BASE_CLIENT}/api/order/${orderId}`, {
      method: 'DELETE',
      headers: _clientAdminHeaders()
    });
    return r.ok;
  } catch (e) { console.error('sbDeleteOrder error:', e); return false; }
}

/* ── Realtime subscription removed — admin.js uses polling ── */
function sbSubscribeOrders(onInsert, onUpdate, onDelete) {
  console.log('[GLS] Realtime subscription removed — using backend polling');
  return null;
}

/* ── Image upload stub — Supabase Storage removed ── */
async function uploadImageToStorage(dataUrlOrFile, folder, filename) {
  console.warn('[GLS] uploadImageToStorage: Supabase Storage removed. Images stored as inline data.');
  return null;
}
