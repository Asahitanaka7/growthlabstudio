const express = require('express');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const ws = require('ws');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json());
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

/* ── /config.js — injects public anon key to frontend ── */
app.get('/config.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');
  res.send(`window.SUPABASE_URL = "${process.env.SUPABASE_URL || ''}";
window.SUPABASE_ANON_KEY = "${process.env.SUPABASE_ANON_KEY || ''}";`);
});

/* ═══════════════════════════════════════════════
   ADMIN API — protected by admin password header
═══════════════════════════════════════════════ */
const ADMIN_PASS = process.env.ADMIN_PASSWORD;
/* ═══════════════════════════════════════════════
   ADMIN LOGIN API
═══════════════════════════════════════════════ */

app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;

  if (!password) {
    return res.status(400).json({
      success: false,
      error: 'Password required'
    });
  }

  if (password === ADMIN_PASS) {
    return res.json({
      success: true,
      role: 'Owner'
    });
  }

  return res.status(401).json({
    success: false,
    error: 'Invalid password'
  });
});

function requireAdmin(req, res, next) {
  const pass = req.headers['x-admin-pass'] || '';
  if (pass !== ADMIN_PASS) return res.status(401).json({ error: 'Unauthorized' });
  if (!adminDb) return res.status(503).json({ error: 'Supabase not configured on server' });
  next();
}

/* GET /api/orders — fetch all orders */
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
    .select('order_id,username,service,quantity,price,status,created_at,post_url,whatsapp,notes')
    .eq('order_id', req.params.id.toUpperCase())
    .maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Order not found' });
  res.json(data);
});

/* PATCH /api/order/:id — update order status/notes */
app.patch('/api/order/:id', requireAdmin, async (req, res) => {
  const { status, admin_note } = req.body;
  const update = {};
  if (status)     update.status     = status;
  if (admin_note !== undefined) update.admin_note = admin_note;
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
  console.log(`Supabase admin client: ${adminDb ? 'connected' : 'NOT configured'}`);
});
