/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio — Supabase Client
   Cloud backend for orders, tracking, and image storage
═══════════════════════════════════════════════════════════ */

const SUPABASE_URL = 'https://gurrzeskegklnkqgmwwn.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd1cnJ6ZXNrZWdrbG5rcWdtd3duIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkyOTQzODQsImV4cCI6MjA5NDg3MDM4NH0.rtVSrtHlI2-WzlLEKen5jXnd7cahEPHNv8vrYkQkr_E';

/* ── Supabase client (CDN) ────────────────────────────────── */
const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* ══════════════════════════════════════════════════════════
   STORAGE — Upload image to Supabase Storage
══════════════════════════════════════════════════════════ */

/**
 * Upload a base64 data URL or File to Supabase Storage.
 * Returns the public URL string, or null on failure.
 */
async function uploadImageToStorage(dataUrlOrFile, folder, filename) {
  try {
    let fileBlob;
    let mimeType = 'image/png';

    if (typeof dataUrlOrFile === 'string' && dataUrlOrFile.startsWith('data:')) {
      // Convert base64 data URL → Blob
      const [meta, base64] = dataUrlOrFile.split(',');
      const mime = meta.match(/:(.*?);/)?.[1] || 'image/png';
      mimeType = mime;
      const byteChars = atob(base64);
      const byteArr = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) byteArr[i] = byteChars.charCodeAt(i);
      fileBlob = new Blob([byteArr], { type: mime });
    } else if (dataUrlOrFile instanceof File || dataUrlOrFile instanceof Blob) {
      fileBlob = dataUrlOrFile;
      mimeType = dataUrlOrFile.type || 'image/png';
    } else {
      return null;
    }

    const ext = mimeType.split('/')[1]?.replace('jpeg','jpg') || 'png';
    const path = `${folder}/${filename || Date.now()}.${ext}`;

    const { error } = await db.storage
      .from('uploads')
      .upload(path, fileBlob, { contentType: mimeType, upsert: true });

    if (error) { console.error('Storage upload error:', error.message); return null; }

    const { data } = db.storage.from('uploads').getPublicUrl(path);
    return data?.publicUrl || null;
  } catch (e) {
    console.error('uploadImageToStorage error:', e);
    return null;
  }
}

/* ══════════════════════════════════════════════════════════
   ORDERS — Supabase CRUD
══════════════════════════════════════════════════════════ */

/** Map our internal order object → Supabase row */
function orderToRow(order) {
  return {
    order_id:                order.orderId,
    username:                order.username    || null,
    service:                 order.service     || null,
    quantity:                order.quantity    || 0,
    price:                   Math.round(order.amount || order.final || 0),
    status:                  order.orderStatus || 'Pending',
    screenshot:              order.profileScreenshot  || null,
    payment_ss:              order.paymentScreenshot  || null,
    post_url:                order.postUrl || null,
    profile_screenshot_url:  order.profileScreenshot  || null,
    payment_screenshot_url:  order.paymentScreenshot  || null,
    whatsapp:                order.whatsapp || null,
    admin_note:              (order.adminNotes || []).join('\n') || null,
    notes:                   JSON.stringify({
      postUrl:       order.postUrl || '',
      customerNotes: order.notes   || '',
      adminNotes:    order.adminNotes || [],
      paymentStatus: order.paymentStatus || 'Pending Verification',
      normalAmount:  order.normalAmount || order.amount || 0,
    }),
  };
}

/** Map Supabase row → internal order object */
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
    orderStatus:       row.status      || 'Pending',
    paymentStatus:     extra.paymentStatus || 'Pending Verification',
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

/* ── Insert new order ────────────────────────────────────── */
async function sbInsertOrder(order) {
  try {
    const row = orderToRow(order);
    const { error } = await db.from('orders').insert([row]);
    if (error) { console.error('sbInsertOrder error:', error.message); return false; }
    return true;
  } catch (e) { console.error('sbInsertOrder error:', e); return false; }
}

/* ── Fetch all orders ────────────────────────────────────── */
async function sbGetOrders() {
  try {
    const { data, error } = await db
      .from('orders')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) {
      console.error('sbGetOrders error:', error.message, error.hint || '', error.details || '');
      return [];
    }
    return (data || []).map(rowToOrder);
  } catch (e) { console.error('sbGetOrders exception:', e); return []; }
}

/* ── Fetch single order by order_id ──────────────────────── */
async function sbGetOrderById(orderId) {
  try {
    const { data, error } = await db
      .from('orders')
      .select('*')
      .eq('order_id', orderId)
      .maybeSingle();
    if (error) { console.error('sbGetOrderById error:', error.message); return null; }
    return data ? rowToOrder(data) : null;
  } catch (e) { console.error('sbGetOrderById error:', e); return null; }
}

/* ── Update order ────────────────────────────────────────── */
async function sbUpdateOrder(order) {
  try {
    const row = orderToRow(order);
    const { error } = await db
      .from('orders')
      .update(row)
      .eq('order_id', order.orderId);
    if (error) { console.error('sbUpdateOrder error:', error.message); return false; }
    return true;
  } catch (e) { console.error('sbUpdateOrder error:', e); return false; }
}

/* ── Delete order ────────────────────────────────────────── */
async function sbDeleteOrder(orderId) {
  try {
    const { error } = await db
      .from('orders')
      .delete()
      .eq('order_id', orderId);
    if (error) { console.error('sbDeleteOrder error:', error.message); return false; }
    return true;
  } catch (e) { console.error('sbDeleteOrder error:', e); return false; }
}

/* ── Realtime subscription ───────────────────────────────── */
function sbSubscribeOrders(onInsert, onUpdate, onDelete) {
  return db
    .channel('orders-realtime')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'orders' }, payload => {
      if (onInsert) onInsert(rowToOrder(payload.new));
    })
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'orders' }, payload => {
      if (onUpdate) onUpdate(rowToOrder(payload.new));
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'orders' }, payload => {
      if (onDelete) onDelete(payload.old?.order_id);
    })
    .subscribe();
}
