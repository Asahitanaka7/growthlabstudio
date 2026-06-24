const express = require('express');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');
const ws = require('ws');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(express.json({ limit: '10mb' }));

/* ── Supabase admin client (service_role) ── */
const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SERVICE_KEY  = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('[GLS] WARNING: SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set!');
} else {
  console.log('[GLS] Supabase URL:', SUPABASE_URL);
  console.log('[GLS] Service role key loaded:', SERVICE_KEY ? 'YES (length=' + SERVICE_KEY.length + ')' : 'MISSING');
}

const adminDb = SUPABASE_URL && SERVICE_KEY
  ? createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false }, realtime: { transport: ws } })
  : null;

const ADMIN_PASS = process.env.ADMIN_PASSWORD;

function requireAdmin(req, res, next) {
  const pass = req.headers['x-admin-pass'] || '';
  if (pass !== ADMIN_PASS) return res.status(401).json({ error: 'Unauthorized' });
  if (!adminDb) return res.status(503).json({ error: 'Supabase not configured on server' });
  next();
}
function requireDb(req, res, next) {
  if (!adminDb) return res.status(503).json({ error: 'Supabase not configured' });
  next();
}

function logDbError(table, operation, error) {
  console.error(`[GLS][DB ERROR] table=${table} op=${operation} msg=${error.message} code=${error.code || 'n/a'} hint=${error.hint || 'n/a'}`);
}

/* ═══════════════════════════════════════════════
   ADMIN LOGIN
═══════════════════════════════════════════════ */
app.post('/api/admin/login', (req, res) => {
  const { password } = req.body;
  if (!password) return res.status(400).json({ success: false, error: 'Password required' });
  if (password === ADMIN_PASS) return res.json({ success: true, role: 'Owner' });
  return res.status(401).json({ success: false, error: 'Invalid password' });
});

/* ═══════════════════════════════════════════════
   SITE SETTINGS / CONFIG
═══════════════════════════════════════════════ */
app.get('/api/config', async (req, res) => {
  if (!adminDb) {
    return res.json({ whatsapp: process.env.WHATSAPP || '919311723941', upi: process.env.UPI_ID || 'dongaming9311@gmail.com' });
  }
  const { data } = await adminDb.from('site_settings').select('*');
  const cfg = {};
  (data || []).forEach(row => { cfg[row.setting_key] = row.setting_value; });
  if (!cfg.whatsapp) cfg.whatsapp = process.env.WHATSAPP || '919311723941';
  if (!cfg.upi)      cfg.upi      = process.env.UPI_ID   || 'dongaming9311@gmail.com';
  res.json(cfg);
});

app.post('/api/config', requireAdmin, async (req, res) => {
  for (const [key, value] of Object.entries(req.body)) {
    await adminDb.from('site_settings')
      .upsert({ setting_key: key, setting_value: String(value || '') }, { onConflict: 'setting_key' });
  }
  res.json({ success: true });
});

app.get('/api/settings', async (req, res) => {
  if (!adminDb) return res.json({});
  const { data } = await adminDb.from('site_settings').select('*');
  const cfg = {};
  (data || []).forEach(row => { cfg[row.setting_key] = row.setting_value; });
  res.json(cfg);
});

app.post('/api/settings', requireAdmin, async (req, res) => {
  for (const [key, value] of Object.entries(req.body)) {
    await adminDb.from('site_settings')
      .upsert({ setting_key: key, setting_value: String(value || '') }, { onConflict: 'setting_key' });
  }
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   ORDERS
═══════════════════════════════════════════════ */
app.post('/api/orders', requireDb, async (req, res) => {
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
  if (error) { console.error('[POST /api/orders]', error.message); return res.status(500).json({ error: error.message }); }
  res.status(201).json(data);
});

app.get('/api/orders', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('orders').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.get('/api/order/:id', requireDb, async (req, res) => {
  const { data, error } = await adminDb.from('orders').select('*')
    .eq('order_id', req.params.id.toUpperCase()).maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Order not found' });
  res.json(data);
});

app.patch('/api/order/:id', requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.status         !== undefined) update.status         = req.body.status;
  if (req.body.payment_status !== undefined) update.payment_status = req.body.payment_status;
  if (req.body.admin_note     !== undefined) update.admin_note     = req.body.admin_note;
  const { data, error } = await adminDb.from('orders').update(update)
    .eq('order_id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/order/:id', requireAdmin, async (req, res) => {
  const { error } = await adminDb.from('orders').delete().eq('order_id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   STATS
═══════════════════════════════════════════════ */
app.get('/api/stats', requireAdmin, async (req, res) => {
  const { data } = await adminDb.from('orders').select('*');
  const orders = data || [];
  const totalRevenue = orders.filter(o => o.payment_status === 'Verified')
    .reduce((s, o) => s + (parseFloat(o.price) || 0), 0);
  res.json({
    totalOrders:      orders.length,
    pendingOrders:    orders.filter(o => o.status === 'Pending').length,
    processingOrders: orders.filter(o => o.status === 'Processing').length,
    completedOrders:  orders.filter(o => o.status === 'Completed').length,
    rejectedOrders:   orders.filter(o => o.status === 'Rejected').length,
    totalRevenue,
    totalCustomers: new Set(orders.map(o => (o.username || '').toLowerCase()).filter(Boolean)).size,
  });
});

app.post('/api/stats', requireAdmin, async (req, res) => {
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   LIVE STATS
═══════════════════════════════════════════════ */
app.get('/api/live-stats', async (req, res) => {
  if (!adminDb) return res.json([]);
  const { data, error } = await adminDb.from('live_stats').select('*');
  if (error) { logDbError('live_stats', 'SELECT', error); return res.status(500).json({ error: error.message }); }
  res.json(data || []);
});

app.post('/api/live-stats', requireAdmin, async (req, res) => {
  const entries = Array.isArray(req.body) ? req.body : [req.body];
  const results = [];
  for (const item of entries) {
    const { stat_key, stat_value } = item;
    if (!stat_key) continue;
    const { data, error } = await adminDb.from('live_stats')
      .upsert({ stat_key, stat_value: String(stat_value || ''), updated_at: new Date().toISOString() }, { onConflict: 'stat_key' })
      .select().single();
    if (!error) results.push(data);
  }
  res.json(results);
});

/* ═══════════════════════════════════════════════
   OFFERS
═══════════════════════════════════════════════ */
app.get('/api/offers', async (req, res) => {
  if (!adminDb) return res.json([]);
  const { data, error } = await adminDb.from('offers').select('*').order('created_at', { ascending: false });
  if (error) { logDbError('offers', 'SELECT', error); return res.status(500).json({ error: error.message }); }
  res.json(data || []);
});

app.post('/api/offers', requireAdmin, async (req, res) => {
  const row = {
    title:       req.body.title    || 'New Offer',
    description: JSON.stringify({
      badge:    req.body.badge    || '',
      subtitle: req.body.subtitle || '',
      desc:     req.body.desc     || '',
      btnText:  req.body.btnText  || 'Claim Offer Now',
      btnLink:  req.body.btnLink  || '#order',
      hours:    req.body.hours    || 24,
      glow:     req.body.glow     || '#7c3aed',
      display:  req.body.display  || 'hero',
    }),
    discount: req.body.discount || 50,
    active:   req.body.active !== false,
  };
  const { data, error } = await adminDb.from('offers').insert(row).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

app.patch('/api/offers/:id', requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.title    !== undefined) update.title    = req.body.title;
  if (req.body.active   !== undefined) update.active   = req.body.active;
  if (req.body.discount !== undefined) update.discount = req.body.discount;
  const extraKeys = ['badge','subtitle','desc','btnText','btnLink','hours','glow','display'];
  if (extraKeys.some(k => req.body[k] !== undefined)) {
    const { data: ex } = await adminDb.from('offers').select('description').eq('id', req.params.id).single();
    let cur = {};
    try { cur = JSON.parse(ex?.description || '{}'); } catch {}
    extraKeys.forEach(k => { if (req.body[k] !== undefined) cur[k] = req.body[k]; });
    update.description = JSON.stringify(cur);
  }
  const { data, error } = await adminDb.from('offers').update(update).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/offers/:id', requireAdmin, async (req, res) => {
  const { error } = await adminDb.from('offers').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   ANNOUNCEMENTS
═══════════════════════════════════════════════ */
/* Public single active announcement for homepage */
app.get('/api/announcement', async (req, res) => {
  if (!adminDb) return res.json(null);
  const { data } = await adminDb.from('announcements').select('*')
    .eq('active', true).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!data) return res.json(null);
  let msg = {};
  try { msg = JSON.parse(data.message || '{}'); } catch {}
  res.json({ id: data.id, enabled: data.active, text: msg.text || '', color: msg.color || 'purple', link: msg.link || '', linkText: msg.linkText || '' });
});

/* Admin: save/overwrite single announcement */
app.post('/api/announcement', requireAdmin, async (req, res) => {
  await adminDb.from('announcements').delete().gt('id', 0);
  const row = {
    message: JSON.stringify({ text: req.body.text || '', color: req.body.color || 'purple', link: req.body.link || '', linkText: req.body.linkText || '' }),
    active:  req.body.enabled !== false,
  };
  const { data, error } = await adminDb.from('announcements').insert(row).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.get('/api/announcements', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('announcements').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/announcements', requireAdmin, async (req, res) => {
  const row = {
    message: JSON.stringify({ text: req.body.text || '', color: req.body.color || 'purple', link: req.body.link || '', linkText: req.body.linkText || '' }),
    active:  req.body.enabled !== false,
  };
  const { data, error } = await adminDb.from('announcements').insert(row).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

app.patch('/api/announcements/:id', requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.active  !== undefined) update.active = req.body.active;
  if (req.body.enabled !== undefined) update.active = req.body.enabled;
  const msgKeys = ['text','color','link','linkText'];
  if (msgKeys.some(k => req.body[k] !== undefined)) {
    const { data: ex } = await adminDb.from('announcements').select('message').eq('id', req.params.id).single();
    let cur = {};
    try { cur = JSON.parse(ex?.message || '{}'); } catch {}
    msgKeys.forEach(k => { if (req.body[k] !== undefined) cur[k] = req.body[k]; });
    update.message = JSON.stringify(cur);
  }
  const { data, error } = await adminDb.from('announcements').update(update).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/announcements/:id', requireAdmin, async (req, res) => {
  const { error } = await adminDb.from('announcements').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   SERVICES
═══════════════════════════════════════════════ */
app.get('/api/services', async (req, res) => {
  if (!adminDb) return res.json([]);
  const { data, error } = await adminDb.from('services').select('*').order('created_at', { ascending: false });
  if (error) { logDbError('services', 'SELECT', error); return res.status(500).json({ error: error.message }); }
  res.json(data || []);
});

app.post('/api/services', requireAdmin, async (req, res) => {
  const row = {
    name:        req.body.name  || 'New Service',
    price:       req.body.price || 50,
    description: JSON.stringify({ minQty: req.body.minQty || 10, discount: req.body.discount || 50, desc: req.body.desc || '' }),
    active:      req.body.active !== false,
  };
  const { data, error } = await adminDb.from('services').insert(row).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

app.patch('/api/services/:id', requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.name   !== undefined) update.name   = req.body.name;
  if (req.body.price  !== undefined) update.price  = req.body.price;
  if (req.body.active !== undefined) update.active = req.body.active;
  const extraKeys = ['minQty','discount','desc'];
  if (extraKeys.some(k => req.body[k] !== undefined)) {
    const { data: ex } = await adminDb.from('services').select('description').eq('id', req.params.id).single();
    let cur = {};
    try { cur = JSON.parse(ex?.description || '{}'); } catch {}
    extraKeys.forEach(k => { if (req.body[k] !== undefined) cur[k] = req.body[k]; });
    update.description = JSON.stringify(cur);
  }
  const { data, error } = await adminDb.from('services').update(update).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/services/:id', requireAdmin, async (req, res) => {
  const { error } = await adminDb.from('services').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   FAQ
═══════════════════════════════════════════════ */
app.get('/api/faq', async (req, res) => {
  if (!adminDb) return res.json([]);
  const { data, error } = await adminDb.from('faq').select('*').order('created_at', { ascending: true });
  if (error) { logDbError('faq', 'SELECT', error); return res.status(500).json({ error: error.message }); }
  res.json(data || []);
});

app.post('/api/faq', requireAdmin, async (req, res) => {
  const row = {
    question: req.body.q || req.body.question || '',
    answer:   req.body.a || req.body.answer   || '',
  };
  const { data, error } = await adminDb.from('faq').insert(row).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

app.patch('/api/faq/:id', requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.q        !== undefined) update.question = req.body.q;
  if (req.body.question !== undefined) update.question = req.body.question;
  if (req.body.a        !== undefined) update.answer   = req.body.a;
  if (req.body.answer   !== undefined) update.answer   = req.body.answer;
  const { data, error } = await adminDb.from('faq').update(update).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/faq/:id', requireAdmin, async (req, res) => {
  const { error } = await adminDb.from('faq').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   TESTIMONIALS
═══════════════════════════════════════════════ */
app.get('/api/testimonials', async (req, res) => {
  if (!adminDb) return res.json([]);
  const { data, error } = await adminDb.from('testimonials').select('*').order('created_at', { ascending: false });
  if (error) { logDbError('testimonials', 'SELECT', error); return res.status(500).json({ error: error.message }); }
  res.json(data || []);
});

app.post('/api/testimonials', requireAdmin, async (req, res) => {
  const name   = req.body.name   || req.body.username || 'Anonymous';
  const handle = req.body.handle || '';
  const row = {
    username: name + (handle ? ' ' + handle : ''),
    review:   req.body.text   || req.body.review  || '',
    rating:   req.body.stars  || req.body.rating  || 5,
    active:   req.body.active !== false,
  };
  const { data, error } = await adminDb.from('testimonials').insert(row).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

app.patch('/api/testimonials/:id', requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.active   !== undefined) update.active   = req.body.active;
  if (req.body.review   !== undefined) update.review   = req.body.review;
  if (req.body.rating   !== undefined) update.rating   = req.body.rating;
  if (req.body.username !== undefined) update.username = req.body.username;
  const { data, error } = await adminDb.from('testimonials').update(update).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/testimonials/:id', requireAdmin, async (req, res) => {
  const { error } = await adminDb.from('testimonials').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   POLLS
═══════════════════════════════════════════════ */
app.get('/api/polls', async (req, res) => {
  if (!adminDb) return res.json([]);
  const { data, error } = await adminDb.from('polls').select('*').order('created_at', { ascending: false });
  if (error) { logDbError('polls', 'SELECT', error); return res.status(500).json({ error: error.message }); }
  res.json(data || []);
});

app.post('/api/polls', requireAdmin, async (req, res) => {
  const row = {
    question: req.body.question || '',
    options:  JSON.stringify(req.body.options || []),
    votes:    JSON.stringify({}),
    active:   req.body.active !== false,
  };
  const { data, error } = await adminDb.from('polls').insert(row).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

app.patch('/api/polls/:id', requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.active   !== undefined) update.active   = req.body.active;
  if (req.body.question !== undefined) update.question = req.body.question;
  if (req.body.options  !== undefined) update.options  = JSON.stringify(req.body.options);
  if (req.body.votes    !== undefined) update.votes    = JSON.stringify(req.body.votes);
  const { data, error } = await adminDb.from('polls').update(update).eq('id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/polls/:id', requireAdmin, async (req, res) => {
  const { error } = await adminDb.from('polls').delete().eq('id', req.params.id);
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   NOTIFICATIONS (stored as JSON in site_settings)
═══════════════════════════════════════════════ */
async function getNotifList() {
  const { data } = await adminDb.from('site_settings').select('setting_value')
    .eq('setting_key', 'notifications').maybeSingle();
  try { return JSON.parse(data?.setting_value || '[]'); } catch { return []; }
}
async function saveNotifList(list) {
  await adminDb.from('site_settings')
    .upsert({ setting_key: 'notifications', setting_value: JSON.stringify(list) }, { onConflict: 'setting_key' });
}

app.get('/api/notifications', requireAdmin, async (req, res) => {
  res.json(await getNotifList());
});

app.post('/api/notifications', requireAdmin, async (req, res) => {
  const list = await getNotifList();
  const item = { id: 'notif_' + Date.now(), ...req.body, createdAt: new Date().toISOString() };
  list.unshift(item);
  await saveNotifList(list);
  res.status(201).json(item);
});

app.patch('/api/notifications/:id', requireAdmin, async (req, res) => {
  const list = await getNotifList();
  const idx  = list.findIndex(n => n.id === req.params.id);
  if (idx >= 0) list[idx] = { ...list[idx], ...req.body };
  await saveNotifList(list);
  res.json(list[idx] || {});
});

app.delete('/api/notifications/:id', requireAdmin, async (req, res) => {
  const list = (await getNotifList()).filter(n => n.id !== req.params.id);
  await saveNotifList(list);
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   PAYMENT SETTINGS
═══════════════════════════════════════════════ */
app.get('/api/payment', async (req, res) => {
  if (!adminDb) return res.json({});
  const { data } = await adminDb.from('payment_settings').select('*');
  const cfg = {};
  (data || []).forEach(row => { cfg[row.payment_key] = row.payment_value; });
  res.json(cfg);
});

app.post('/api/payment', requireAdmin, async (req, res) => {
  for (const [key, value] of Object.entries(req.body)) {
    await adminDb.from('payment_settings')
      .upsert({ payment_key: key, payment_value: String(value || '') }, { onConflict: 'payment_key' });
  }
  res.json({ success: true });
});

app.patch('/api/payment/:key', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('payment_settings')
    .upsert({ payment_key: req.params.key, payment_value: String(req.body.value || '') }, { onConflict: 'payment_key' })
    .select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.get('/api/payment-settings', async (req, res) => {
  if (!adminDb) return res.json({});
  const { data } = await adminDb.from('payment_settings').select('*');
  const cfg = {};
  (data || []).forEach(row => { cfg[row.payment_key] = row.payment_value; });
  res.json(cfg);
});

app.post('/api/payment-settings', requireAdmin, async (req, res) => {
  for (const [key, value] of Object.entries(req.body)) {
    await adminDb.from('payment_settings')
      .upsert({ payment_key: key, payment_value: String(value || '') }, { onConflict: 'payment_key' });
  }
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   ACTIVITY LOGS
═══════════════════════════════════════════════ */
app.get('/api/activity-logs', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('activity_logs').select('*')
    .order('created_at', { ascending: false }).limit(200);
  if (error) { logDbError('activity_logs', 'SELECT', error); return res.status(500).json({ error: error.message }); }
  res.json(data || []);
});

app.post('/api/activity-logs', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('activity_logs')
    .insert({ action: req.body.action || '' }).select().single();
  if (error) { logDbError('activity_logs', 'INSERT', error); return res.status(500).json({ error: error.message }); }
  res.status(201).json(data);
});

app.delete('/api/activity-logs', requireAdmin, async (req, res) => {
  const { error } = await adminDb.from('activity_logs').delete().gt('id', 0);
  if (error) { logDbError('activity_logs', 'DELETE', error); return res.status(500).json({ error: error.message }); }
  res.json({ success: true });
});

/* ═══════════════════════════════════════════════
   BACKUPS
═══════════════════════════════════════════════ */
app.get('/api/backups', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('backups')
    .select('id, backup_name, created_at').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/backups', requireAdmin, async (req, res) => {
  const row = {
    backup_name: req.body.backup_name || ('backup-' + new Date().toISOString().slice(0, 19)),
    backup_data: req.body.backup_data || {},
  };
  const { data, error } = await adminDb.from('backups').insert(row).select('id, backup_name, created_at').single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

app.get('/api/backups/:id', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('backups').select('*').eq('id', req.params.id).single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

/* ═══════════════════════════════════════════════
   EARN PLATFORM — AUTH MIDDLEWARE
═══════════════════════════════════════════════ */
async function requireEarnAuth(req, res, next) {
  if (!adminDb) return res.status(503).json({ error: 'Database not configured' });
  const token = (req.headers.authorization || '').replace('Bearer ', '').trim();
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const { data: { user }, error } = await adminDb.auth.getUser(token);
    if (error || !user) return res.status(401).json({ error: 'Invalid or expired session' });
    req.earnUser = user;
    next();
  } catch (e) {
    return res.status(401).json({ error: 'Session validation failed' });
  }
}

/* ── Public earn config (Supabase URL + anon key for frontend auth) ── */
app.get('/api/earn/config', (req, res) => {
  res.json({
    supabaseUrl: process.env.SUPABASE_URL || '',
    supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  });
});

/* ── Init user after Google login (called from auth.html) ── */
app.post('/api/earn/init-user', requireEarnAuth, async (req, res) => {
  const user = req.earnUser;
  const now  = new Date().toISOString();

  const { data: existing } = await adminDb
    .from('earn_users').select('*').eq('id', user.id).maybeSingle();

  if (existing) {
    await adminDb.from('earn_users').update({ last_login: now }).eq('id', user.id);
    const { count: refCount } = await adminDb.from('referrals')
      .select('*', { count: 'exact', head: true }).eq('referrer_id', user.id);
    return res.json({ user: { ...existing, referral_count: refCount || 0 }, isNew: false });
  }

  /* ── Brand-new user ── */
  const referralCode   = 'GLS-' + Math.random().toString(36).slice(2, 8).toUpperCase();
  const referredByCode = req.body.referred_by || null;

  const newUser = {
    id:                   user.id,
    email:                user.email,
    name:                 user.user_metadata?.full_name || user.email.split('@')[0],
    avatar_url:           user.user_metadata?.avatar_url || null,
    coins:                30,
    lifetime_earned:      30,
    referral_code:        referralCode,
    referred_by:          referredByCode,
    signup_bonus_claimed: true,   /* ← prevents duplicate bonus */
    created_at:           now,
    last_login:           now,
  };

  const { data: created, error: insertErr } = await adminDb
    .from('earn_users').insert(newUser).select().single();
  if (insertErr) {
    console.error('[earn/init-user]', insertErr.message);
    return res.status(500).json({ error: insertErr.message });
  }

  /* ── Log signup bonus transaction ── */
  await adminDb.from('wallet_transactions').insert({
    user_id:  user.id,
    amount:   30,
    source:   'signup_bonus',
    provider: 'system',
    status:   'completed',
    created_at: now,
  });

  /* ── Handle referral ── */
  if (referredByCode) {
    const { data: referrer } = await adminDb.from('earn_users')
      .select('id, coins, lifetime_earned').eq('referral_code', referredByCode).maybeSingle();
    if (referrer) {
      await adminDb.from('earn_users').update({
        coins:           (referrer.coins || 0) + 200,
        lifetime_earned: (referrer.lifetime_earned || 0) + 200,
      }).eq('id', referrer.id);

      await adminDb.from('wallet_transactions').insert({
        user_id:  referrer.id,
        amount:   200,
        source:   'referral_bonus',
        provider: 'system',
        status:   'completed',
        created_at: now,
      });

      await adminDb.from('referrals').insert({
        referrer_id: referrer.id,
        referred_id: user.id,
        bonus:       200,
        created_at:  now,
      });
    }
  }

  res.json({ user: { ...created, referral_count: 0 }, isNew: true });
});

/* ── Get current earn user ── */
app.get('/api/earn/me', requireEarnAuth, async (req, res) => {
  const { data, error } = await adminDb.from('earn_users')
    .select('*').eq('id', req.earnUser.id).maybeSingle();
  if (error || !data) return res.status(404).json({ error: 'User not found' });
  const { count: refCount } = await adminDb.from('referrals')
    .select('*', { count: 'exact', head: true }).eq('referrer_id', data.id);
  res.json({ ...data, referral_count: refCount || 0 });
});

/* ── Wallet transactions ── */
app.get('/api/earn/wallet', requireEarnAuth, async (req, res) => {
  const { data, error } = await adminDb.from('wallet_transactions')
    .select('*').eq('user_id', req.earnUser.id)
    .order('created_at', { ascending: false }).limit(50);
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

/* ── Referrals list ── */
app.get('/api/earn/referrals', requireEarnAuth, async (req, res) => {
  const { data, error } = await adminDb.from('referrals')
    .select('id, bonus, created_at, referred_id')
    .eq('referrer_id', req.earnUser.id)
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

/* ── Redeem coins → create coin order ── */
app.post('/api/earn/redeem', requireEarnAuth, async (req, res) => {
  const { service, quantity, coins_spent, instagram_username } = req.body;
  const username = instagram_username || req.body.username;
  if (!service || !coins_spent || !username)
    return res.status(400).json({ error: 'service, coins_spent and instagram_username are required' });
  if (coins_spent < 1) return res.status(400).json({ error: 'Invalid coins amount' });

  const { data: user, error: ue } = await adminDb.from('earn_users')
    .select('coins').eq('id', req.earnUser.id).single();
  if (ue || !user) return res.status(404).json({ error: 'User not found' });
  if ((user.coins || 0) < coins_spent)
    return res.status(400).json({ error: 'Insufficient coins' });

  const now = new Date().toISOString();
  const orderId = 'COIN-' + Math.floor(100000 + Math.random() * 900000);
  const { data: order, error: oe } = await adminDb.from('coin_orders').insert({
    order_id:          orderId,
    user_id:           req.earnUser.id,
    service,
    quantity:          quantity || 0,
    coins_spent,
    instagram_username: username,
    status:            'Pending',
    created_at:        now,
  }).select().single();
  if (oe) { console.error('[earn/redeem]', oe.message); return res.status(500).json({ error: oe.message }); }

  await adminDb.from('earn_users')
    .update({ coins: (user.coins || 0) - coins_spent }).eq('id', req.earnUser.id);
  await adminDb.from('wallet_transactions').insert({
    user_id:  req.earnUser.id,
    amount:   -coins_spent,
    source:   'redeem_' + service.replace(/\s+/g, '_').toLowerCase(),
    provider: 'system',
    status:   'completed',
    created_at: now,
  });

  res.json({ order, orderId });
});

/* ── Promo code redemption ── */
app.post('/api/earn/promo', requireEarnAuth, async (req, res) => {
  const code = (req.body.code || '').toUpperCase().trim();
  if (!code) return res.status(400).json({ error: 'Code is required' });

  const { data: promo } = await adminDb.from('promo_codes')
    .select('*').eq('code', code).eq('active', true).maybeSingle();
  if (!promo) return res.status(404).json({ error: 'Invalid or expired promo code' });

  if (promo.expiry_date && new Date(promo.expiry_date) < new Date())
    return res.status(400).json({ error: 'This promo code has expired' });

  const { data: used } = await adminDb.from('promo_redemptions')
    .select('id').eq('user_id', req.earnUser.id).eq('code', code).maybeSingle();
  if (used) return res.status(400).json({ error: 'You have already used this code' });

  const { data: user } = await adminDb.from('earn_users')
    .select('coins, lifetime_earned').eq('id', req.earnUser.id).single();

  const now = new Date().toISOString();
  await adminDb.from('earn_users').update({
    coins:           (user.coins || 0) + (promo.reward || 0),
    lifetime_earned: (user.lifetime_earned || 0) + (promo.reward || 0),
  }).eq('id', req.earnUser.id);

  await adminDb.from('promo_redemptions').insert({
    user_id: req.earnUser.id, code, reward: promo.reward, created_at: now,
  });
  await adminDb.from('wallet_transactions').insert({
    user_id:  req.earnUser.id,
    amount:   promo.reward,
    source:   'promo_' + code,
    provider: 'promo',
    status:   'completed',
    created_at: now,
  });

  res.json({ reward: promo.reward, message: `+${promo.reward} coins added to your wallet!` });
});

/* ── Activity feed ── */
app.get('/api/earn/activity', requireEarnAuth, async (req, res) => {
  const { data, error } = await adminDb.from('wallet_transactions')
    .select('*').eq('user_id', req.earnUser.id)
    .order('created_at', { ascending: false }).limit(25);
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

/* ── Coin orders list for user ── */
app.get('/api/earn/orders', requireEarnAuth, async (req, res) => {
  const { data, error } = await adminDb.from('coin_orders')
    .select('*').eq('user_id', req.earnUser.id)
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

/* ── Offerwall webhook (provider → server → coins) ── */
const crypto = require('crypto');

/* ═══════════════════════════════════════════════════════════
   OFFERWALL WEBHOOK HELPERS
═══════════════════════════════════════════════════════════ */

/* Extract normalised params from request (GET or POST) */
function webhookParams(provider, req) {
  const q = req.query;
  const b = req.body || {};

  switch (provider) {
    case 'cpx':
      /* CPX sends GET with {secure_hash} placeholder (not {hash}):
         ?user_id=&trans_id=&amount_local=&status=1&hash={secure_hash} */
      return {
        user_id:  q.user_id  || b.user_id,
        offer_id: q.trans_id || b.trans_id || null,
        amount:   q.amount_local || b.amount_local || q.amount || b.amount,
        status:   q.status   || b.status,
        /* accept both param names — {secure_hash} is the correct CPX placeholder */
        hash:     q.hash || q.secure_hash || b.hash || b.secure_hash,
      };
    default:
      return {
        user_id:  b.user_id  || q.user_id,
        offer_id: b.offer_id || q.offer_id || null,
        amount:   b.amount   || q.amount,
        status:   b.status   || q.status,
        hash:     b.hash     || q.hash,
      };
  }
}

/* Per-provider signature verification */
function verifyWebhookSignature(provider, req, params) {
  try {
    switch (provider) {
      case 'cpx': {
        /* CPX Research: hash = MD5(trans_id + "-" + secure_hash)
           The hyphen is required — see CPX dashboard: md5({trans_id}-yourappsecurehash)
           Set CPX_WEBHOOK_SECRET to the "secure_hash" value from your CPX app settings */
        const secret = process.env.CPX_WEBHOOK_SECRET;
        if (!secret) return true; // secret not set → allow (set to enforce)
        const { hash, offer_id } = params; // offer_id = trans_id
        if (!hash || !offer_id) return false;
        const expected = crypto.createHash('md5')
          .update(String(offer_id) + '-' + secret).digest('hex');
        return hash === expected;
      }
      case 'torox': {
        /* Torox: secret key in query param ?secret= */
        const secret = process.env.TOROX_WEBHOOK_SECRET;
        if (!secret) return true;
        return req.query.secret === secret;
      }
      case 'adgate': {
        /* AdGate: HMAC-SHA1 signature */
        const secret = process.env.ADGATE_WEBHOOK_SECRET;
        if (!secret) return true;
        const sig = req.query.signature || (req.body || {}).signature;
        if (!sig) return false;
        const payload = JSON.stringify(req.body);
        const expected = crypto.createHmac('sha1', secret).update(payload).digest('hex');
        return sig === expected;
      }
      case 'lootably': {
        /* Lootably: API key in header or query */
        const secret = process.env.LOOTABLY_WEBHOOK_SECRET;
        if (!secret) return true;
        const key = req.headers['x-lootably-secret'] || req.query.apiKey;
        return key === secret;
      }
      default:
        return true;
    }
  } catch (e) {
    console.error('[webhook/verify] error:', e.message);
    return false;
  }
}

/* Shared handler used by both GET and POST routes */
async function handleWebhook(req, res) {
  if (!adminDb) return res.status(503).send('1');
  const { provider } = req.params;
  const params = webhookParams(provider, req);

  const { user_id, offer_id, amount, status } = params;
  const statusStr = String(status || '');

  /* ── CPX status=2 → reversed transaction (claw back coins) ── */
  if (provider === 'cpx' && statusStr === '2') {
    console.log(`[webhook/cpx] reversal for trans_id=${offer_id} user=${user_id}`);
    if (offer_id) {
      /* Find the original reward transaction */
      const { data: orig } = await adminDb.from('wallet_transactions')
        .select('id, amount, user_id')
        .eq('provider_offer_id', String(offer_id))
        .eq('provider', 'cpx')
        .eq('status', 'completed')
        .maybeSingle();

      if (orig) {
        const { data: user } = await adminDb.from('earn_users')
          .select('coins, lifetime_earned').eq('id', orig.user_id).maybeSingle();
        if (user) {
          await adminDb.from('earn_users').update({
            coins:           Math.max(0, (user.coins || 0) - orig.amount),
            lifetime_earned: Math.max(0, (user.lifetime_earned || 0) - orig.amount),
          }).eq('id', orig.user_id);

          const now = new Date().toISOString();
          await adminDb.from('wallet_transactions').insert({
            user_id:           orig.user_id,
            amount:            -orig.amount,
            source:            'reversal_cpx',
            provider:          'cpx',
            provider_offer_id: offer_id + '_reversed',
            status:            'reversed',
            created_at:        now,
          });
          /* Mark original as reversed */
          await adminDb.from('wallet_transactions').update({ status: 'reversed' }).eq('id', orig.id);
          console.log(`[webhook/cpx] reversed ${orig.amount} coins from user ${orig.user_id}`);
        }
      }
    }
    return res.send('1'); // always return 1 so CPX doesn't retry
  }

  /* ── CPX: only reward on status=1 (completed) ── */
  if (provider === 'cpx' && statusStr !== '1') {
    console.log(`[webhook/cpx] status=${statusStr} — ignoring`);
    return res.send('1');
  }

  /* Signature check */
  if (!verifyWebhookSignature(provider, req, params)) {
    console.warn(`[webhook/${provider}] SIGNATURE MISMATCH — rejected`);
    return res.status(403).send('0');
  }

  if (!user_id) {
    console.warn(`[webhook/${provider}] missing user_id`);
    return res.status(400).send('0');
  }
  /* amount=0 is a valid test ping from CPX — acknowledge but don't reward */
  if (!amount || Number(amount) <= 0) {
    console.log(`[webhook/${provider}] amount=${amount} (test ping or zero) — acknowledged`);
    return res.send('1');
  }

  /* Idempotency: block duplicate trans_id */
  if (offer_id) {
    const { data: dup } = await adminDb.from('wallet_transactions')
      .select('id').eq('provider_offer_id', String(offer_id)).eq('provider', provider)
      .eq('status', 'completed').maybeSingle();
    if (dup) {
      console.log(`[webhook/${provider}] duplicate offer_id ${offer_id} — skipped`);
      return res.send('1');
    }
  }

  const coins = Math.round(Number(amount));
  const now   = new Date().toISOString();

  const { data: user } = await adminDb.from('earn_users')
    .select('coins, lifetime_earned').eq('id', user_id).maybeSingle();
  if (!user) {
    console.warn(`[webhook/${provider}] user not found: ${user_id}`);
    return res.status(404).send('0');
  }

  const { error: updateErr } = await adminDb.from('earn_users').update({
    coins:           (user.coins || 0) + coins,
    lifetime_earned: (user.lifetime_earned || 0) + coins,
  }).eq('id', user_id);

  if (updateErr) {
    console.error(`[webhook/${provider}] DB update error:`, updateErr.message);
    return res.status(500).send('0');
  }

  await adminDb.from('wallet_transactions').insert({
    user_id,
    amount:            coins,
    source:            'offerwall_' + provider,
    provider,
    provider_offer_id: offer_id ? String(offer_id) : null,
    status:            'completed',
    created_at:        now,
  });

  console.log(`[webhook/${provider}] ✓ +${coins} coins → user ${user_id} (offer ${offer_id})`);
  res.send('1');
}

/* CPX sends GET; Torox/AdGate/Lootably typically send POST — support both */
app.get('/api/earn/webhook/:provider',  handleWebhook);
app.post('/api/earn/webhook/:provider', handleWebhook);

/* ── Admin: promo code management ── */
app.get('/api/earn/promo-codes', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('promo_codes').select('*')
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.post('/api/earn/promo-codes', requireAdmin, async (req, res) => {
  const row = {
    code: (req.body.code || '').toUpperCase(),
    reward: Number(req.body.reward) || 50,
    active: req.body.active !== false,
    expiry_date: req.body.expiry_date || null,
  };
  if (!row.code) return res.status(400).json({ error: 'Code is required' });
  const { data, error } = await adminDb.from('promo_codes').insert(row).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json(data);
});

app.patch('/api/earn/promo-codes/:code', requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.active      !== undefined) update.active      = req.body.active;
  if (req.body.reward      !== undefined) update.reward      = Number(req.body.reward);
  if (req.body.expiry_date !== undefined) update.expiry_date = req.body.expiry_date;
  const { data, error } = await adminDb.from('promo_codes').update(update)
    .eq('code', req.params.code.toUpperCase()).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/earn/promo-codes/:code', requireAdmin, async (req, res) => {
  const { error } = await adminDb.from('promo_codes').delete()
    .eq('code', req.params.code.toUpperCase());
  if (error) return res.status(500).json({ error: error.message });
  res.json({ success: true });
});

/* ── Admin: earn users list ── */
app.get('/api/earn/users', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('earn_users').select('*')
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

/* ── Admin: coin orders list ── */
app.get('/api/earn/coin-orders', requireAdmin, async (req, res) => {
  const { data, error } = await adminDb.from('coin_orders').select('*')
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data || []);
});

app.patch('/api/earn/coin-orders/:id', requireAdmin, async (req, res) => {
  const update = {};
  if (req.body.status !== undefined) update.status = req.body.status;
  const { data, error } = await adminDb.from('coin_orders').update(update)
    .eq('order_id', req.params.id).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

/* ── Static files AFTER all API routes ── */
app.use(express.static(path.join(__dirname, 'public')));

/* ── Catch-all ── */
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));
app.get('/track-order', (req, res) => res.sendFile(path.join(__dirname, 'public', 'track-order.html')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`GrowthLab Studio running on port ${PORT}`);
  console.log(`Supabase: ${adminDb ? 'connected' : 'NOT configured — set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY'}`);
});
