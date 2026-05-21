const express = require('express');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const ws = require('ws');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

/* ── Supabase admin client (service_role — server-side only) ── */
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const adminDb = SUPABASE_URL && SERVICE_KEY
  ? createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false },
      realtime: { transport: ws }
    })
  : null;

/* ═══════════════════════════════════════════════
   ADMIN API — protected by admin password header
═══════════════════════════════════════════════ */
const ADMIN_PASS = process.env.ADMIN_PASSWORD;

/* ═══════════════════════════════════════════════
   ADMIN LOGIN API
═══════════════════════════════════════════════ */
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ success: false, error: 'Password required' });
  if (password === ADMIN_PASS) return res.json({ success: true, role: 'Owner' });
  return res.status(401).json({ success: false, error: 'Invalid password' });
});

function requireAdmin(req, res, next) {
  const pass = req.headers['x-admin-pass'] || '';
  if (pass !== ADMIN_PASS) return res.status(401).json({ error: 'Unauthorized' });
  if (!adminDb) return res.status(503).json({ error: 'Supabase not configured on server' });
  next();
}

/* ── Public config endpoint ── */
app.get('/api/config', (req, res) => {
  res.json({
    whatsapp: process.env.WHATSAPP || '919311723941',
    upi: process.env.UPI_ID || 'dongaming9311@gmail.com',
  });
});

/* POST /api/orders — create new order (customer-facing, no auth required) */
app.post('/api/orders', async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Supabase not configured' });
  const row = {
    order_id:               req.body.order_id,
    username:               req.body.username               || null,
    service:                req.body.service                || null,
    quantity:               req.body.quantity               || 0,
    price:                  req.body.price                  || 0,
    status:                 req.body.status                 || 'Pending',
    payment_status:         req.body.payment_status         || 'Unpaid',
    screenshot:             req.body.screenshot             || null,
    payment_ss:             req.body.payment_ss             || null,
    profile_screenshot_url: req.body.profile_screenshot_url || null,
    payment_screenshot_url: req.body.payment_screenshot_url || null,
    whatsapp:               req.body.whatsapp               || null,
    notes:                  req.body.notes                  || null,
    post_url:               req.body.post_url               || null,
  };
  const { data, error } = await adminDb.from('orders').insert(row).select().single();
  if (error) {
    console.error('[POST /api/orders] Supabase error:', error.message);
    return res.status(500).json({ error: error.message });
  }
  res.status(201).json(data);
});

/* GET /api/orders — fetch all orders (admin only) */
app.get('/api/orders', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb
    .from('orders')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

/* GET /api/order/:id — fetch single order (public, for track page) */
app.get('/api/order/:id', async (req, res) => {
  if (!adminDb) return res.status(503).json({ error: 'Supabase not configured' });
  const { data, error } = await adminDb
    .from('orders')
    .select('*')
    .eq('order_id', req.params.id.toUpperCase())
    .maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Order not found' });
  res.json(data);
});

/* GET /api/stats — computed stats */
app.get('/api/stats', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('orders').select('*');
  if (error) return res.status(500).json({ error: error.message });
  const orders = data || [];
  const totalRevenue = orders
    .filter(o => o.payment_status === 'Verified')
    .reduce((s, o) => s + (parseFloat(o.price) || 0), 0);
  res.json({
    totalOrders:      orders.length,
    pendingOrders:    orders.filter(o => o.status === 'Pending').length,
    processingOrders: orders.filter(o => o.status === 'Processing').length,
    completedOrders:  orders.filter(o => o.status === 'Completed').length,
    rejectedOrders:   orders.filter(o => o.status === 'Rejected').length,
    totalRevenue,
    totalCustomers: new Set(
      orders.map(o => (o.username || '').toLowerCase()).filter(Boolean)
    ).size,
  });
});

/* POST /api/stats — save custom display stats */
app.post('/api/stats', requireAdmin, async (req, res) => {
  res.json({ success: true });
});

/* PATCH /api/order/:id — update order */
app.patch('/api/order/:id', requireAdmin, async (req, res) => {
  const { status, admin_note, payment_status } = req.body;
  const update = {};
  if (status !== undefined)         update.status         = status;
  if (payment_status !== undefined) update.payment_status = payment_status;
  if (admin_note !== undefined)     update.admin_note     = admin_note;
  const { data, error } = await adminDb
    .from('orders')
    .update(update)
    .eq('order_id', req.params.id)
    .select()
    .single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

/* DELETE /api/order/:id — delete order */
app.delete('/api/order/:id', requireAdmin, async (req, res) => {
  const { error } = await adminDb
    .from('orders')
    .delete()
    .eq('order_id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

/* ── Catch-all — serve frontend pages ── */
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/track-order', (req, res) => res.sendFile(path.join(__dirname, 'public', 'track-order.html')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`GrowthLab Studio running on port ${PORT}`);
  console.log(`Supabase admin client: ${adminDb ? 'connected' : 'NOT configured — set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY'}`);
});
