/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio — admin.js  |  Complete Admin Dashboard
═══════════════════════════════════════════════════════════ */

/* ── Default credentials ─────────────────────────────────── */
const PASS_KEY = 'gls_admin_pass';
const TESTI_KEY = 'gls_testimonials';
const OFFERS_KEY = 'gls_offers';
const FAQ_KEY = 'gls_faq';
const POLLS_KEY = 'gls_polls';
const NOTIFS_KEY = 'gls_notif_feed';
const NOTIF_SETTINGS_KEY = 'gls_notif_settings';
const ANN_KEY = 'gls_announcement';
const STATS_KEY = 'gls_live_stats';
const LOGS_KEY = 'gls_activity_logs';
const CONFIG_KEY = 'gls_site_config';
const SERVICES_KEY = 'gls_services';

const API_BASE = "https://growthlabstudio.onrender.com";
console.log("[API BASE]", API_BASE);

/* ── localStorage helpers (non-order data) ───────────────── */
function getData(key, def=[]){ try{ return JSON.parse(localStorage.getItem(key)) ?? def; }catch{ return def; } }
function setData(key, val){ localStorage.setItem(key, JSON.stringify(val)); }
function getConfig(){ return getData(CONFIG_KEY, { whatsapp:'919311723941', upi:'dongaming9311@gmail.com', email:'dongaming9311@gmail.com', telegram:'@growthlab', instagram:'@growthlabstudio', minOrder:50 }); }

/* ── Orders — Supabase cache ─────────────────────────────── */
let _ordersCache = [];           // in-memory cache populated from Supabase
let _realtimeChannel = null;

async function refreshOrdersCache(){
  try {
    const orders = await adminGetOrders();
    if(orders === null || orders === undefined){
      console.warn('[GLS] adminGetOrders returned null/undefined — keeping existing cache');
      return _ordersCache;
    }
    _ordersCache = orders;
    console.log('[GLS] Orders loaded from backend:', orders.length);
    return _ordersCache;
  } catch(e) {
    console.error('[GLS] refreshOrdersCache failed:', e);
    adminToast('Could not connect to Supabase — check console', 'error');
    return _ordersCache;
  }
}

function getOrders(){ return _ordersCache; }

function getOrder(id){ return _ordersCache.find(o=>o.orderId===id)||null; }

async function updateOrder(u){
  // Update cache immediately for instant UI
  const i=_ordersCache.findIndex(o=>o.orderId===u.orderId);
  if(i>=0)_ordersCache[i]=u; else _ordersCache.push(u);
  // Persist to Supabase using admin client
  await adminUpdateOrder(u);
}

async function deleteOrderById(id){
  _ordersCache=_ordersCache.filter(o=>o.orderId!==id);
  await adminDeleteOrder(id);
}

function initRealtimeOrders(){
  if(_realtimeChannel) return;
  _realtimeChannel = true;
  // Poll backend every 30s for order updates
  setInterval(async () => {
    const prevCount = _ordersCache.length;
    await refreshOrdersCache();
    renderDashboard(); renderOrdersTable(); renderAnalytics();
    if(_ordersCache.length > prevCount){
      const newest = _ordersCache[0];
      if(newest){ adminToast('New order: '+newest.orderId,'info'); addLog('Polled: new order '+newest.orderId); }
    }
  }, 30000);
}

 /* ── State ───────────────────────────────────────────────── */
let currentFilter = 'All', currentSearch = '', activeOrderId = null;
let editingOfferId = null, editingServiceId = null;

/* ── DOM refs ────────────────────────────────────────────── */
const loginView=document.getElementById('admin-login');
const adminApp=document.getElementById('admin-app');
const loginErr=document.getElementById('admin-login-err');
const passInput=document.getElementById('admin-pass-input');

/* ── Admin wrappers — use secure server-side API ── */
function _adminHeaders(){
  console.log("[ADMIN PASS]", sessionStorage.getItem("admin_pass"));
  return {
    'Content-Type': 'application/json',
    'x-admin-pass': sessionStorage.getItem('admin_pass') || ''
  };
}

function getAdminHeaders(){ return _adminHeaders(); }

async function adminGetOrders(){
  try {
    const r = await fetch(`${API_BASE}/api/orders`, { headers: _adminHeaders() });
    if(!r.ok){ console.error('adminGetOrders HTTP', r.status); return []; }
    const rows = await r.json();
    return rows.map(rowToOrder);
  } catch(e){ console.error('adminGetOrders error:', e); return []; }
}

async function adminUpdateOrder(order){
  try {
    const r = await fetch(`${API_BASE}/api/order/`+order.orderId, {
      method: 'PATCH',
      headers: _adminHeaders(),
      body: JSON.stringify({
        status:         order.orderStatus,
        payment_status: order.paymentStatus || 'Unpaid',
        admin_note:     (order.adminNotes||[]).join('\n') || order.adminNote || ''
      })
    });
    return r.ok;
  } catch(e){ console.error('adminUpdateOrder error:', e); return false; }
}

async function adminDeleteOrder(orderId){
  try {
    const r = await fetch(`${API_BASE}/api/order/`+orderId, {
      method: 'DELETE', headers: _adminHeaders()
    });
    return r.ok;
  } catch(e){ console.error('adminDeleteOrder error:', e); return false; }
}

/* ══════════════════════════════════════════════════════════
   ADMIN TOAST
══════════════════════════════════════════════════════════ */
function adminToast(msg, type='success'){
  const c=document.getElementById('admin-toast-container'); if(!c)return;
  const t=document.createElement('div');
  t.style.cssText=`background:${type==='success'?'rgba(5,150,105,.95)':type==='error'?'rgba(239,68,68,.95)':'rgba(124,58,237,.95)'};color:#fff;padding:.875rem 1.25rem;border-radius:.875rem;font-size:.875rem;font-weight:600;pointer-events:auto;box-shadow:0 8px 32px rgba(0,0,0,.4);backdrop-filter:blur(10px);animation:slideUp .3s ease;max-width:320px`;
  t.textContent=msg;
  c.appendChild(t);
  setTimeout(()=>{ t.style.opacity='0'; t.style.transform='translateY(10px)'; t.style.transition='all .3s ease'; setTimeout(()=>t.remove(),300); },3000);
}

/* ══════════════════════════════════════════════════════════
   ACTIVITY LOGS
══════════════════════════════════════════════════════════ */
function addLog(action){
  const logs=getData(LOGS_KEY, []);
  logs.unshift({ action, at: new Date().toISOString() });
  if(logs.length>200) logs.splice(200);
  setData(LOGS_KEY, logs);
}

/* ══════════════════════════════════════════════════════════
   LOGIN
══════════════════════════════════════════════════════════ */
async function tryLogin(){
  const val = (passInput.value || '').trim();

  const res = await fetch(`${API_BASE}/api/admin/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: val })
  });

  const data = await res.json();

  if(!data.success){
    loginErr.classList.add('show');
    passInput.value = '';
    setTimeout(()=>loginErr.classList.remove('show'), 3000);
    return;
  }

  const loginBtn = document.getElementById('btn-admin-login');
  if(loginBtn){
    loginBtn.disabled = true;
    loginBtn.textContent = 'Connecting...';
  }

  loginView.style.display = 'none';
  adminApp.classList.add('show');

sessionStorage.setItem('gls_admin','1');
sessionStorage.setItem('gls_role', data.role || 'Admin');

// ✅ ADD THIS LINE (IMPORTANT)
sessionStorage.setItem('admin_pass', val);

  await refreshOrdersCache();

  initAllPanels();
  addLog('Login: ' + (data.role || 'Admin'));

  if(loginBtn){
    loginBtn.disabled = false;
    loginBtn.textContent = 'Login';
  }
}

document.getElementById('btn-admin-login').addEventListener('click', tryLogin);
passInput.addEventListener('keydown', e => {
  if(e.key === 'Enter') tryLogin();
});

// Security: no auto-login on refresh — session clears on page reload

/* ── Logout ──────────────────────────────────────────────── */
document.getElementById('btn-admin-logout').addEventListener('click',()=>{
  addLog('Logout');
  sessionStorage.removeItem('gls_admin');
  sessionStorage.removeItem('gls_role');
  sessionStorage.removeItem('admin_pass');
  location.reload();
});

// Restore admin session if still active in this browser tab
if(sessionStorage.getItem('gls_admin') === '1'){
  console.log("[ADMIN PASS]", sessionStorage.getItem("admin_pass"));
  loginView.style.display = 'none';
  adminApp.classList.add('show');
  (async () => {
    await refreshOrdersCache();
    initAllPanels();
    addLog('Session restored');
  })();
}

/* ══════════════════════════════════════════════════════════
   NAV
══════════════════════════════════════════════════════════ */
function switchPanel(name){
  document.querySelectorAll('.admin-nav-item[data-panel]').forEach(i=>i.classList.remove('active'));
  const navItem=document.querySelector(`.admin-nav-item[data-panel="${name}"]`);
  if(navItem)navItem.classList.add('active');
  document.querySelectorAll('.admin-panel').forEach(p=>p.classList.remove('active'));
  const panel=document.getElementById('panel-'+name);
  if(panel)panel.classList.add('active');
  // Close sidebar on mobile
  document.getElementById('admin-sidebar').classList.remove('open');
}

document.querySelectorAll('.admin-nav-item[data-panel]').forEach(item=>{
  item.addEventListener('click',()=>{
    switchPanel(item.dataset.panel);
    refreshPanel(item.dataset.panel);
  });
});

async function refreshPanel(name){
  const orderPanels=['dashboard','orders','analytics','customers'];
  if(orderPanels.includes(name)){
    await refreshOrdersCache();
  }
  if(name==='dashboard'){ renderDashboard(); renderOrdersTable(); }
  else if(name==='orders'){ renderOrdersTable(); }
  else if(name==='analytics'){ renderAnalytics(); }
  else if(name==='offers'){ renderOffersList(); }
  else if(name==='testimonials'){ renderTestimonialsAdmin(); }
  else if(name==='faq'){ renderFAQAdmin(); }
  else if(name==='polls'){ renderPolls(); }
  else if(name==='notifications'){ renderNotifList(); }
  else if(name==='services'){ renderServicesList(); }
  else if(name==='customers'){ renderCustomers(); }
  else if(name==='logs'){ renderLogs(); }
  else if(name==='stats'){ loadStatsForm(); }
  else if(name==='settings'){ loadSettingsForm(); }
  else if(name==='payment'){ loadPaymentForm(); }
}

window.refreshFullDashboard=async function(btn){
  const orig=btn?btn.innerHTML:null;
  if(btn){
    btn.disabled=true;
    btn.innerHTML='<svg viewBox="0 0 24 24" style="width:15px;height:15px;fill:none;stroke:currentColor;stroke-width:2;animation:spin .7s linear infinite"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3"/></svg> Refreshing...';
  }
  await refreshOrdersCache();
  renderDashboard();
  renderOrdersTable();
  renderAnalytics();
  renderCustomers();
  renderNotifList();
  renderLogs();
  adminToast('Dashboard refreshed!');
  addLog('Dashboard manually refreshed');
  if(btn){btn.disabled=false;btn.innerHTML=orig;}
};

/* Mobile sidebar toggle */
const sidebarToggle=document.getElementById('btn-sidebar-toggle');
sidebarToggle&&sidebarToggle.addEventListener('click',()=>{
  document.getElementById('admin-sidebar').classList.toggle('open');
});

/* ══════════════════════════════════════════════════════════
   INIT ALL PANELS
══════════════════════════════════════════════════════════ */
function initAllPanels(){
  renderDashboard();
  renderOrdersTable();
  renderTestimonialsAdmin();
  renderFAQAdmin();
  renderOffersList();
  renderPolls();
  renderNotifList();
  renderServicesList();
  renderCustomers();
  renderLogs();
  loadStatsForm();
  loadSettingsForm();
  loadAnnouncementForm();
  loadPaymentForm();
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
  // Start Supabase realtime for live order updates
  initRealtimeOrders();
}

/* ══════════════════════════════════════════════════════════
   DASHBOARD
══════════════════════════════════════════════════════════ */
function renderDashboard(){
  const orders=getOrders();
  const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;};
  set('dash-total', orders.length);
  set('dash-pending', orders.filter(o=>o.orderStatus==='Pending').length);
  set('dash-completed', orders.filter(o=>o.orderStatus==='Completed').length);
  set('dash-processing', orders.filter(o=>o.orderStatus==='Processing').length);
  set('dash-rejected', orders.filter(o=>o.orderStatus==='Rejected').length);
  set('dash-customers', new Set(orders.map(o=>(o.username||'').toLowerCase()).filter(Boolean)).size);
  const rev=orders.filter(o=>o.paymentStatus==='Verified').reduce((s,o)=>s+(parseFloat(o.amount)||0),0);
  set('dash-revenue','Rs. '+rev.toLocaleString());

  // Recent 5 orders
  const recent=[...orders].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).slice(0,5);
  const body=document.getElementById('dash-recent-body');
  if(!body)return;
  if(!recent.length){ body.innerHTML='<div class="empty-state" style="padding:2rem"><div>No orders yet.</div></div>'; return; }
  body.innerHTML=`<table class="orders-table" style="display:table"><thead><tr><th>Order ID</th><th>Username</th><th>Service</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>${
    recent.map(o=>`<tr><td><span class="order-id-cell">${o.orderId}</span></td><td>@${o.username||'—'}</td><td>${o.service||'—'}</td><td>Rs.${o.amount||0}</td><td>${statusBadge(o.orderStatus)}</td><td><button class="btn-view-order" onclick="openOrderModal('${o.orderId}')">View</button></td></tr>`).join('')
  }</tbody></table>`;
}

/* ══════════════════════════════════════════════════════════
   STATUS BADGE
══════════════════════════════════════════════════════════ */
function statusBadge(status){
  const map={'Pending':'status-pending','Payment Verified':'status-verified','Processing':'status-processing','Completed':'status-completed','Rejected':'status-rejected'};
  return`<span class="status-badge ${map[status]||'status-pending'}" style="font-size:.7rem;padding:.25rem .625rem">${status||'Pending'}</span>`;
}

function paymentStatusBadge(status){
  const map={'Verified':'status-completed','Unpaid':'status-pending','Failed':'status-rejected'};
  const labels={'Verified':'💳 Verified','Unpaid':'🔴 Unpaid','Failed':'❌ Failed'};
  const s=status||'Unpaid';
  return`<span class="status-badge ${map[s]||'status-pending'}" style="font-size:.7rem;padding:.25rem .625rem">${labels[s]||'🔴 Unpaid'}</span>`;
}

/* ══════════════════════════════════════════════════════════
   ORDERS TABLE
══════════════════════════════════════════════════════════ */
function renderOrdersTable(){
  const tbody=document.getElementById('orders-tbody'); if(!tbody)return;
  let orders=getOrders();
  if(currentFilter!=='All') orders=orders.filter(o=>o.orderStatus===currentFilter);
  if(currentSearch){ const q=currentSearch.toLowerCase(); orders=orders.filter(o=>(o.orderId||'').toLowerCase().includes(q)||(o.username||'').toLowerCase().includes(q)||(o.service||'').toLowerCase().includes(q)); }
  orders=[...orders].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt));
  if(!orders.length){ tbody.innerHTML=`<tr><td colspan="8"><div class="empty-state"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 9h6M9 12h6M9 15h4"/></svg><div>No orders found</div></div></td></tr>`; return; }
  tbody.innerHTML=orders.map(o=>`<tr>
    <td><span class="order-id-cell">${o.orderId}</span></td>
    <td>@${o.username||'—'}</td>
    <td>${o.service||'—'}</td>
    <td>${(o.quantity||0).toLocaleString()}</td>
    <td>Rs.${o.amount||0}</td>
    <td>${statusBadge(o.orderStatus)}</td>
    <td style="font-size:.75rem;color:rgba(240,240,248,.4)">${o.createdAt?new Date(o.createdAt).toLocaleDateString('en-IN'):'-'}</td>
    <td><button class="btn-view-order" onclick="openOrderModal('${o.orderId}')">View</button></td>
  </tr>`).join('');
}

function initOrderFilters(){
  const f=document.getElementById('orders-filter'), s=document.getElementById('orders-search');
  f&&f.addEventListener('change',e=>{currentFilter=e.target.value;renderOrdersTable();});
  s&&s.addEventListener('input',e=>{currentSearch=e.target.value.trim();renderOrdersTable();});
}

/* ══════════════════════════════════════════════════════════
   ORDER MODAL
══════════════════════════════════════════════════════════ */
function initOrderModal(){
  const modal=document.getElementById('admin-order-modal');
  document.getElementById('btn-close-modal').addEventListener('click',closeOrderModal);
  modal.addEventListener('click',e=>{if(e.target===modal)closeOrderModal();});

  document.querySelectorAll('.btn-status').forEach(btn=>{
    btn.addEventListener('click',async()=>{
      if(!activeOrderId)return;
      const o=getOrder(activeOrderId); if(!o)return;
      o.orderStatus=btn.dataset.status;
      document.querySelectorAll('.btn-status').forEach(b=>b.classList.toggle('active-status',b.dataset.status===o.orderStatus));
      renderOrdersTable(); renderDashboard();
      addLog('Status changed: '+o.orderId+' → '+o.orderStatus);
      adminToast('Status updated to '+o.orderStatus);
      await updateOrder(o);
    });
  });

  document.getElementById('btn-pay-verified').addEventListener('click',async()=>{
    if(!activeOrderId)return;
    const o=getOrder(activeOrderId); if(!o)return;
    o.paymentStatus='Verified';
    const pse=document.getElementById('modal-payment-status');
    if(pse) pse.innerHTML=paymentStatusBadge('Verified');
    renderDashboard(); renderAnalytics();
    addLog('Payment verified: '+o.orderId);
    adminToast('Payment marked as Verified');
    await updateOrder(o);
  });

  document.getElementById('btn-pay-unpaid').addEventListener('click',async()=>{
    if(!activeOrderId)return;
    const o=getOrder(activeOrderId); if(!o)return;
    o.paymentStatus='Unpaid';
    const pse=document.getElementById('modal-payment-status');
    if(pse) pse.innerHTML=paymentStatusBadge('Unpaid');
    renderDashboard(); renderAnalytics();
    addLog('Payment marked unpaid: '+o.orderId);
    adminToast('Payment marked as Unpaid','error');
    await updateOrder(o);
  });

  document.getElementById('btn-add-note').addEventListener('click',async()=>{
    if(!activeOrderId)return;
    const input=document.getElementById('admin-note-input');
    const text=(input.value||'').trim(); if(!text)return;
    const o=getOrder(activeOrderId); if(!o)return;
    if(!o.adminNotes)o.adminNotes=[];
    o.adminNotes.push({text,at:new Date().toISOString()});
    renderNotes(o.adminNotes); input.value='';
    addLog('Note added to order '+o.orderId);
    adminToast('Note added');
    await updateOrder(o); // persist to Supabase
  });

  document.getElementById('btn-delete-order').addEventListener('click',async()=>{
    if(!activeOrderId)return;
    if(!confirm('Delete order '+activeOrderId+'? This cannot be undone.'))return;
    addLog('Order deleted: '+activeOrderId);
    await deleteOrderById(activeOrderId);
    closeOrderModal(); renderOrdersTable(); renderDashboard();
    adminToast('Order deleted','error');
  });

  document.getElementById('btn-gen-invoice').addEventListener('click',()=>{
    if(!activeOrderId)return;
    generateInvoice(activeOrderId);
  });
}

window.openOrderModal=function(id){
  activeOrderId=id;
  const o=getOrder(id); if(!o)return;
  const modal=document.getElementById('admin-order-modal');
  modal.classList.add('open');
  const set=(el,v)=>{const e=document.getElementById(el);if(e)e.textContent=v||'—';};
  set('modal-order-id',o.orderId); set('modal-username','@'+(o.username||''));
  set('modal-service',o.service); set('modal-quantity',(o.quantity||0).toLocaleString());
  set('modal-amount','Rs.'+(o.amount||0)); set('modal-normal-amount','Rs.'+(o.normalAmount||o.amount||0));
  set('modal-post-url',o.postUrl||'N/A'); set('modal-notes-field',o.notes||'—');
  const pse=document.getElementById('modal-payment-status'); if(pse) pse.innerHTML=paymentStatusBadge(o.paymentStatus);
  set('modal-created',new Date(o.createdAt).toLocaleString('en-IN'));
  document.querySelectorAll('.btn-status').forEach(b=>b.classList.toggle('active-status',b.dataset.status===o.orderStatus));
  renderScreenshot('modal-profile-screenshot',o.profileScreenshot,'Profile');
  renderScreenshot('modal-payment-screenshot',o.paymentScreenshot,'Payment');
  renderNotes(o.adminNotes||[]);
  const ni=document.getElementById('admin-note-input'); if(ni)ni.value='';
};

function renderScreenshot(containerId,dataUrl,label){
  const box=document.getElementById(containerId); if(!box)return;
  box.innerHTML=dataUrl
    ?`<img src="${dataUrl}" alt="${label}" style="width:100%;max-height:200px;object-fit:contain;display:block;border-radius:.5rem;cursor:pointer" onclick="window.open('${dataUrl}','_blank')" />`
    :`<div class="admin-screenshot-empty">No screenshot uploaded</div>`;
}

function renderNotes(notes){
  const list=document.getElementById('notes-history'); if(!list)return;
  list.innerHTML=notes.length
    ?notes.map((n,i)=>`<div class="admin-note-item"><strong>#${i+1}</strong> — ${n.text}<div style="font-size:.7rem;color:rgba(240,240,248,.25);margin-top:.25rem">${new Date(n.at).toLocaleString('en-IN')}</div></div>`).join('')
    :'<div style="font-size:.8rem;color:rgba(240,240,248,.25);padding:.5rem">No notes yet.</div>';
}

function closeOrderModal(){ document.getElementById('admin-order-modal').classList.remove('open'); activeOrderId=null; }

/* ── Invoice generator ───────────────────────────────────── */
function generateInvoice(id){
  const o=getOrder(id); if(!o)return;
  const cfg=getConfig();
  const html=`<!DOCTYPE html><html><head><title>Invoice ${o.orderId}</title><style>body{font-family:Arial,sans-serif;max-width:600px;margin:40px auto;padding:20px;color:#111}h1{color:#7c3aed}table{width:100%;border-collapse:collapse;margin:20px 0}td,th{padding:10px;border:1px solid #ddd;text-align:left}.total{font-weight:bold;font-size:1.1em;color:#7c3aed}.footer{margin-top:30px;font-size:.8em;color:#666}</style></head><body>
  <h1>GrowthLab Studio</h1><p>Invoice #${o.orderId}</p><hr/>
  <table><tr><th>Field</th><th>Details</th></tr>
  <tr><td>Order ID</td><td>${o.orderId}</td></tr>
  <tr><td>Customer</td><td>@${o.username}</td></tr>
  <tr><td>Service</td><td>${o.service}</td></tr>
  <tr><td>Quantity</td><td>${(o.quantity||0).toLocaleString()}</td></tr>
  <tr><td>Normal Price</td><td>Rs. ${o.normalAmount||o.amount||0}</td></tr>
  <tr><td class="total">Amount Paid</td><td class="total">Rs. ${o.amount||0}</td></tr>
  <tr><td>Payment Status</td><td>${o.paymentStatus||'Pending'}</td></tr>
  <tr><td>Order Status</td><td>${o.orderStatus||'Pending'}</td></tr>
  <tr><td>Date</td><td>${new Date(o.createdAt).toLocaleString('en-IN')}</td></tr>
  </table>
  <p class="footer">WhatsApp: ${cfg.whatsapp} | UPI: ${cfg.upi} | Email: ${cfg.email}</p>
  <p class="footer">Thank you for your order! — GrowthLab Studio</p>
  <script>window.onload=()=>window.print();<\/script>
  </body></html>`;
  const w=window.open('','_blank'); w.document.write(html); w.document.close();
  addLog('Invoice generated: '+id);
}

/* ══════════════════════════════════════════════════════════
   ANALYTICS
══════════════════════════════════════════════════════════ */
function renderAnalytics(){
  const orders=getOrders();
  const set=(id,v)=>{const e=document.getElementById(id);if(e)e.textContent=v;};
  set('an-total',orders.length);
  const rev=orders.filter(o=>o.paymentStatus==='Verified').reduce((s,o)=>s+(o.amount||0),0);
  set('an-revenue','Rs. '+rev.toLocaleString());
  set('an-pending',orders.filter(o=>o.orderStatus==='Pending').length);
  set('an-completed',orders.filter(o=>o.orderStatus==='Completed').length);
  set('an-processing',orders.filter(o=>o.orderStatus==='Processing').length);
  set('an-rejected',orders.filter(o=>o.orderStatus==='Rejected').length);
  const uniqueUsers=new Set(orders.map(o=>(o.username||'').toLowerCase()).filter(Boolean)).size;
  set('an-customers',uniqueUsers);

  // Status chart
  const sc=document.getElementById('status-chart'); if(sc){
    const statuses=['Pending','Payment Verified','Processing','Completed','Rejected'];
    const colors=['#facc15','#22d3ee','#a855f7','#4ade80','#f87171'];
    const total=orders.length||1;
    sc.innerHTML=statuses.map((s,i)=>{
      const count=orders.filter(o=>o.orderStatus===s).length;
      const pct=Math.round(count/total*100);
      return`<div style="margin-bottom:.75rem"><div style="display:flex;justify-content:space-between;margin-bottom:.25rem"><span style="font-size:.8rem;color:rgba(240,240,248,.6)">${s}</span><span style="font-size:.8rem;font-weight:600;color:${colors[i]}">${count} (${pct}%)</span></div><div style="background:rgba(255,255,255,.06);border-radius:99px;height:8px"><div style="background:${colors[i]};border-radius:99px;height:8px;width:${pct}%;transition:width .6s ease"></div></div></div>`;
    }).join('');
  }

  // Service chart
  const svc=document.getElementById('service-chart'); if(svc){
    const services=['Followers','Likes','Comments','Saves','Reposts'];
    const svcColors=['#7c3aed','#db2777','#2563eb','#d97706','#059669'];
    const total=orders.length||1;
    svc.innerHTML=services.map((s,i)=>{
      const count=orders.filter(o=>o.service===s).length;
      const pct=Math.round(count/total*100);
      return`<div style="margin-bottom:.75rem"><div style="display:flex;justify-content:space-between;margin-bottom:.25rem"><span style="font-size:.8rem;color:rgba(240,240,248,.6)">${s}</span><span style="font-size:.8rem;font-weight:600;color:${svcColors[i]}">${count} (${pct}%)</span></div><div style="background:rgba(255,255,255,.06);border-radius:99px;height:8px"><div style="background:${svcColors[i]};border-radius:99px;height:8px;width:${pct}%;transition:width .6s ease"></div></div></div>`;
    }).join('');
  }
}

/* ══════════════════════════════════════════════════════════
   OFFERS
══════════════════════════════════════════════════════════ */
function getOffers(){ return getData(OFFERS_KEY, []); }
function saveOffers(o){ setData(OFFERS_KEY, o); }

function initOfferForm(){
  const btn=document.getElementById('btn-new-offer');
  const form=document.getElementById('offer-form-wrap');
  const saveBtn=document.getElementById('btn-save-offer');
  const cancelBtn=document.getElementById('btn-cancel-offer');

  btn&&btn.addEventListener('click',()=>{
    editingOfferId=null;
    clearOfferForm();
    document.getElementById('offer-form-title').textContent='Create New Offer';
    form.style.display='block';
    form.scrollIntoView({behavior:'smooth'});
  });

  cancelBtn&&cancelBtn.addEventListener('click',()=>{ form.style.display='none'; clearOfferForm(); editingOfferId=null; });

  saveBtn&&saveBtn.addEventListener('click',()=>{
    const title=(document.getElementById('of-title').value||'').trim();
    if(!title){ adminToast('Please enter an offer title','error'); return; }
    const offer={
      id: editingOfferId || 'offer_'+Date.now(),
      title: title,
      badge: (document.getElementById('of-badge').value||'').trim(),
      subtitle: (document.getElementById('of-subtitle').value||'').trim(),
      discount: parseInt(document.getElementById('of-discount').value)||50,
      desc: (document.getElementById('of-desc').value||'').trim(),
      btnText: (document.getElementById('of-btn-text').value||'Claim Offer Now').trim(),
      btnLink: (document.getElementById('of-btn-link').value||'#order').trim(),
      hours: parseInt(document.getElementById('of-hours').value)||24,
      glow: document.getElementById('of-glow').value||'#7c3aed',
      display: document.getElementById('of-display').value||'hero',
      active: document.getElementById('of-active').checked,
      createdAt: editingOfferId ? undefined : new Date().toISOString(),
    };
    const offers=getOffers();
    if(editingOfferId){
      const idx=offers.findIndex(o=>o.id===editingOfferId);
      if(idx>=0){ offer.createdAt=offers[idx].createdAt; offers[idx]=offer; }
    } else {
      // Reset countdown for this offer
      localStorage.removeItem('gls_offer_end_'+offer.id);
      offers.push(offer);
    }
    saveOffers(offers);
    form.style.display='none'; clearOfferForm(); editingOfferId=null;
    renderOffersList();
    addLog((editingOfferId?'Offer edited':'New offer created')+': '+offer.title);
    adminToast('Offer saved successfully!');
  });
}

function clearOfferForm(){
  ['of-title','of-badge','of-subtitle','of-desc','of-btn-text','of-btn-link'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
  const disc=document.getElementById('of-discount'); if(disc)disc.value='50';
  const hrs=document.getElementById('of-hours'); if(hrs)hrs.value='24';
  const glow=document.getElementById('of-glow'); if(glow)glow.value='#7c3aed';
  const disp=document.getElementById('of-display'); if(disp)disp.value='hero';
  const active=document.getElementById('of-active'); if(active)active.checked=true;
}

function renderOffersList(){
  const list=document.getElementById('offers-list'); if(!list)return;
  const offers=getOffers();
  if(!offers.length){ list.innerHTML='<div class="empty-state glass-card" style="padding:3rem;border-radius:1rem"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg><div>No offers yet. Click "+ New Offer" to create one.</div></div>'; return; }
  list.innerHTML=offers.map(o=>`
  <div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem;display:flex;align-items:center;gap:1rem;flex-wrap:wrap">
    <div style="flex:1;min-width:200px">
      <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.25rem">
        <span style="font-weight:700;color:#fff">${o.title}</span>
        <span class="status-badge ${o.active?'status-completed':'status-rejected'}" style="font-size:.65rem">${o.active?'Active':'Inactive'}</span>
        <span style="font-size:.7rem;padding:.15rem .5rem;border-radius:.375rem;background:rgba(255,255,255,.07);color:rgba(240,240,248,.5)">${o.display}</span>
      </div>
      <div style="font-size:.8rem;color:rgba(240,240,248,.5)">${o.desc||'No description'}</div>
      <div style="font-size:.75rem;color:#a855f7;margin-top:.25rem">${o.discount}% OFF · ${o.hours}h duration · Glow: <span style="color:${o.glow}">${o.glow}</span></div>
    </div>
    <div style="display:flex;gap:.5rem;flex-shrink:0">
      <button onclick="toggleOffer('${o.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(37,211,102,.3);color:${o.active?'#f87171':'#25d366'};background:rgba(255,255,255,.04);cursor:pointer;font-family:var(--font)">${o.active?'Disable':'Enable'}</button>
      <button onclick="editOffer('${o.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(124,58,237,.35);color:#a855f7;background:rgba(124,58,237,.1);cursor:pointer;font-family:var(--font)">Edit</button>
      <button onclick="deleteOffer('${o.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(239,68,68,.25);color:#f87171;background:rgba(239,68,68,.08);cursor:pointer;font-family:var(--font)">Delete</button>
    </div>
  </div>`).join('');
}

window.toggleOffer=function(id){
  const offers=getOffers();
  const o=offers.find(x=>x.id===id); if(!o)return;
  o.active=!o.active;
  saveOffers(offers); renderOffersList();
  addLog('Offer '+(o.active?'enabled':'disabled')+': '+o.title);
  adminToast('Offer '+(o.active?'enabled':'disabled'));
};

window.editOffer=function(id){
  const o=getOffers().find(x=>x.id===id); if(!o)return;
  editingOfferId=id;
  document.getElementById('of-title').value=o.title||'';
  document.getElementById('of-badge').value=o.badge||'';
  document.getElementById('of-subtitle').value=o.subtitle||'';
  document.getElementById('of-discount').value=o.discount||50;
  document.getElementById('of-desc').value=o.desc||'';
  document.getElementById('of-btn-text').value=o.btnText||'';
  document.getElementById('of-btn-link').value=o.btnLink||'';
  document.getElementById('of-hours').value=o.hours||24;
  document.getElementById('of-glow').value=o.glow||'#7c3aed';
  document.getElementById('of-display').value=o.display||'hero';
  document.getElementById('of-active').checked=o.active!==false;
  document.getElementById('offer-form-title').textContent='Edit Offer';
  const form=document.getElementById('offer-form-wrap');
  form.style.display='block';
  form.scrollIntoView({behavior:'smooth'});
};

window.deleteOffer=function(id){
  if(!confirm('Delete this offer?'))return;
  const offers=getOffers().filter(o=>o.id!==id);
  saveOffers(offers); renderOffersList();
  addLog('Offer deleted: '+id);
  adminToast('Offer deleted','error');
};

/* ══════════════════════════════════════════════════════════
   ANNOUNCEMENTS
══════════════════════════════════════════════════════════ */
function loadAnnouncementForm(){
  const ann=getData(ANN_KEY,{enabled:false,text:'',color:'purple',link:'',linkText:''});
  const te=document.getElementById('ann-text'); if(te)te.value=ann.text||'';
  const ce=document.getElementById('ann-color'); if(ce)ce.value=ann.color||'purple';
  const en=document.getElementById('ann-enabled'); if(en)en.checked=ann.enabled||false;
  const le=document.getElementById('ann-link'); if(le)le.value=ann.link||'';
  const lte=document.getElementById('ann-link-text'); if(lte)lte.value=ann.linkText||'';
}

function initAnnouncementPanel(){
  const saveBtn=document.getElementById('btn-save-announcement');
  saveBtn&&saveBtn.addEventListener('click',()=>{
    const ann={
      enabled:document.getElementById('ann-enabled').checked,
      text:(document.getElementById('ann-text').value||'').trim(),
      color:document.getElementById('ann-color').value||'purple',
      link:(document.getElementById('ann-link').value||'').trim(),
      linkText:(document.getElementById('ann-link-text').value||'').trim(),
    };
    setData(ANN_KEY,ann);
    addLog('Announcement '+(ann.enabled?'enabled':'updated')+': '+ann.text);
    adminToast('Announcement saved!');
  });

  document.querySelectorAll('.quick-ann-btn').forEach(btn=>{
    btn.addEventListener('click',()=>{
      const t=document.getElementById('ann-text');
      const c=document.getElementById('ann-color');
      if(t)t.value=btn.dataset.text||'';
      if(c)c.value=btn.dataset.color||'purple';
      const en=document.getElementById('ann-enabled');
      if(en)en.checked=true;
    });
  });
}

/* ══════════════════════════════════════════════════════════
   TESTIMONIALS
══════════════════════════════════════════════════════════ */
function getTestimonials(){
  const def=[
    {id:'t1',name:'Priya Sharma',handle:'@priya.creates',text:'Ordered 500 followers for Rs.250 and got them in under an hour!',stars:5},
    {id:'t2',name:'Rahul Mehta',handle:'@rahulm_official',text:'200 followers for Rs.100 is insane value. Will order again.',stars:5},
    {id:'t3',name:'Ananya Singh',handle:'@ananyabeauty',text:'WhatsApp support is incredibly responsive. 10/10!',stars:5},
  ];
  return getData(TESTI_KEY, def);
}
function saveTestimonials(t){ setData(TESTI_KEY,t); }

function renderTestimonialsAdmin(){
  const list=document.getElementById('testimonials-list'); if(!list)return;
  const testimonials=getTestimonials();
  if(!testimonials.length){ list.innerHTML='<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><div>No testimonials</div></div>'; return; }
  list.innerHTML=testimonials.map(t=>`
  <div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem;display:flex;gap:1rem;align-items:flex-start">
    <div style="flex:1">
      <div style="font-weight:700;color:#fff;font-size:.9rem">${t.name} <span style="color:var(--muted2);font-weight:400">${t.handle}</span></div>
      <div style="font-size:.85rem;color:rgba(240,240,248,.6);margin-top:.375rem;font-style:italic">"${t.text}"</div>
      <div style="margin-top:.375rem;color:#facc15">${'★'.repeat(t.stars||5)}${'☆'.repeat(5-(t.stars||5))}</div>
    </div>
    <button onclick="deleteTestimonial('${t.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.75rem;font-weight:600;background:rgba(239,68,68,.12);color:#f87171;border:1px solid rgba(239,68,68,.25);cursor:pointer;font-family:var(--font);flex-shrink:0">Remove</button>
  </div>`).join('');
}

window.deleteTestimonial=function(id){
  const t=getTestimonials().filter(x=>x.id!==id);
  saveTestimonials(t); renderTestimonialsAdmin();
  addLog('Testimonial deleted: '+id);
  adminToast('Testimonial removed');
};

document.getElementById('btn-add-testimonial').addEventListener('click',()=>{
  const name=(document.getElementById('testi-name').value||'').trim();
  const handle=(document.getElementById('testi-handle').value||'').trim();
  const text=(document.getElementById('testi-text').value||'').trim();
  const rating=parseInt(document.getElementById('testi-rating').value)||5;
  if(!name||!text){ adminToast('Name and review are required','error'); return; }
  const t=getTestimonials();
  t.push({id:'t'+Date.now(),name,handle,text,stars:rating});
  saveTestimonials(t); renderTestimonialsAdmin();
  ['testi-name','testi-handle','testi-text'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
  addLog('Testimonial added: '+name);
  adminToast('Testimonial added!');
});

/* ══════════════════════════════════════════════════════════
   FAQ MANAGER
══════════════════════════════════════════════════════════ */
function getAdminFAQ(){
  const def=[
    {id:'faq1',q:'How long does delivery take?',a:'Orders typically start within 5–30 minutes after payment is confirmed. Full delivery can take up to 24 hours.'},
    {id:'faq2',q:'Why must my account be public?',a:'Your Instagram account must be Public so followers can follow you. Private accounts cannot receive delivery.'},
    {id:'faq3',q:'Do you need my Instagram password?',a:'Absolutely NOT. We only need your public username. Never share your password with anyone.'},
    {id:'faq4',q:'What if followers drop after delivery?',a:'We offer a refill guarantee. Contact us on WhatsApp with your Order ID within 30 days.'},
    {id:'faq5',q:'How do I track my order?',a:'Visit the Track Order page and enter your Order ID (e.g., GLS-231866) to see live status.'},
  ];
  return getData(FAQ_KEY, def);
}
function saveFAQ(f){ setData(FAQ_KEY,f); }

function renderFAQAdmin(){
  const list=document.getElementById('faq-list'); if(!list)return;
  const faqs=getAdminFAQ();
  if(!faqs.length){ list.innerHTML='<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><div>No FAQ items.</div></div>'; return; }
  list.innerHTML=faqs.map((f,i)=>`
  <div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem">
    <div style="display:flex;align-items:flex-start;gap:1rem">
      <div style="flex:1">
        <div style="font-weight:700;color:#fff;margin-bottom:.375rem">${i+1}. ${f.q}</div>
        <div style="font-size:.85rem;color:rgba(240,240,248,.55)">${f.a}</div>
      </div>
      <button onclick="deleteFAQItem('${f.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.75rem;font-weight:600;background:rgba(239,68,68,.12);color:#f87171;border:1px solid rgba(239,68,68,.25);cursor:pointer;font-family:var(--font);flex-shrink:0">Remove</button>
    </div>
  </div>`).join('');
}

window.deleteFAQItem=function(id){
  const f=getAdminFAQ().filter(x=>x.id!==id);
  saveFAQ(f); renderFAQAdmin();
  adminToast('FAQ item removed');
};

document.getElementById('btn-add-faq').addEventListener('click',()=>{
  const q=(document.getElementById('faq-q-input').value||'').trim();
  const a=(document.getElementById('faq-a-input').value||'').trim();
  if(!q||!a){ adminToast('Question and answer are required','error'); return; }
  const f=getAdminFAQ();
  f.push({id:'faq'+Date.now(),q,a});
  saveFAQ(f); renderFAQAdmin();
  document.getElementById('faq-q-input').value=''; document.getElementById('faq-a-input').value='';
  addLog('FAQ added: '+q);
  adminToast('FAQ item added!');
});

/* ══════════════════════════════════════════════════════════
   POLLS
══════════════════════════════════════════════════════════ */
function getPolls(){ return getData(POLLS_KEY, []); }
function savePolls(p){ setData(POLLS_KEY,p); }

function initPollForm(){
  const btn=document.getElementById('btn-new-poll');
  const form=document.getElementById('poll-form-wrap');
  const saveBtn=document.getElementById('btn-save-poll');
  const cancelBtn=document.getElementById('btn-cancel-poll');
  const addOptBtn=document.getElementById('btn-add-poll-opt');

  btn&&btn.addEventListener('click',()=>{ form.style.display='block'; form.scrollIntoView({behavior:'smooth'}); });
  cancelBtn&&cancelBtn.addEventListener('click',()=>{ form.style.display='none'; resetPollForm(); });

  addOptBtn&&addOptBtn.addEventListener('click',()=>{
    const wrap=document.getElementById('poll-options-wrap');
    const count=wrap.querySelectorAll('.poll-opt').length+1;
    const div=document.createElement('div'); div.className='form-group';
    div.innerHTML=`<label class="form-label">Option ${count}</label><input type="text" class="input-base poll-opt" placeholder="Option ${count}" />`;
    wrap.appendChild(div);
  });

  saveBtn&&saveBtn.addEventListener('click',()=>{
    const q=(document.getElementById('poll-q').value||'').trim();
    if(!q){ adminToast('Please enter a question','error'); return; }
    const opts=[...document.querySelectorAll('.poll-opt')].map(i=>i.value.trim()).filter(Boolean);
    if(opts.length<2){ adminToast('Need at least 2 options','error'); return; }
    const polls=getPolls();
    polls.push({ id:'poll_'+Date.now(), question:q, options:opts.map(o=>({text:o,votes:0})), active:true, createdAt:new Date().toISOString() });
    savePolls(polls); form.style.display='none'; resetPollForm(); renderPolls();
    addLog('Poll created: '+q);
    adminToast('Poll created!');
  });
}

function resetPollForm(){
  const qEl=document.getElementById('poll-q'); if(qEl)qEl.value='';
  const wrap=document.getElementById('poll-options-wrap'); if(!wrap)return;
  const opts=wrap.querySelectorAll('.poll-opt');
  opts.forEach(o=>o.value='');
  // Remove extra options beyond 2
  const groups=wrap.querySelectorAll('.form-group');
  groups.forEach((g,i)=>{ if(i>=2)g.remove(); });
}

function renderPolls(){
  const list=document.getElementById('polls-list'); if(!list)return;
  const polls=getPolls();
  if(!polls.length){ list.innerHTML='<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><div>No polls yet.</div></div>'; return; }
  list.innerHTML=polls.map(p=>{
    const totalVotes=p.options.reduce((s,o)=>s+o.votes,0)||1;
    return`<div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:.75rem">
        <div style="font-weight:700;color:#fff">${p.question}</div>
        <div style="display:flex;gap:.5rem">
          <span class="status-badge ${p.active?'status-completed':'status-rejected'}" style="font-size:.65rem">${p.active?'Active':'Paused'}</span>
          <button onclick="togglePoll('${p.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.7rem;font-weight:600;border:1px solid rgba(124,58,237,.35);color:#a855f7;background:rgba(124,58,237,.1);cursor:pointer;font-family:var(--font)">${p.active?'Pause':'Resume'}</button>
          <button onclick="deletePoll('${p.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.7rem;font-weight:600;border:1px solid rgba(239,68,68,.25);color:#f87171;background:rgba(239,68,68,.08);cursor:pointer;font-family:var(--font)">Delete</button>
        </div>
      </div>
      ${p.options.map(o=>{
        const pct=Math.round(o.votes/totalVotes*100);
        return`<div style="margin-bottom:.625rem">
          <div style="display:flex;justify-content:space-between;margin-bottom:.25rem;font-size:.8rem"><span style="color:rgba(240,240,248,.7)">${o.text}</span><span style="color:#a855f7;font-weight:600">${o.votes} votes (${pct}%)</span></div>
          <div style="background:rgba(255,255,255,.06);border-radius:99px;height:8px"><div style="background:linear-gradient(135deg,#7c3aed,#4f46e5);border-radius:99px;height:8px;width:${pct}%;transition:width .6s ease"></div></div>
        </div>`;
      }).join('')}
    </div>`;
  }).join('');
}

window.togglePoll=function(id){
  const polls=getPolls(); const p=polls.find(x=>x.id===id); if(!p)return;
  p.active=!p.active; savePolls(polls); renderPolls();
  adminToast('Poll '+(p.active?'resumed':'paused'));
};
window.deletePoll=function(id){
  if(!confirm('Delete this poll?'))return;
  savePolls(getPolls().filter(x=>x.id!==id)); renderPolls();
  adminToast('Poll deleted','error');
};

/* ══════════════════════════════════════════════════════════
   NOTIFICATIONS
══════════════════════════════════════════════════════════ */
function getNotifFeed(){ 
  const def=[
    {id:'n1',name:'Rahul K.',city:'Delhi',service:'500 Followers',badge:'New Order'},
    {id:'n2',name:'Anjali M.',city:'Mumbai',service:'200 Likes',badge:'Completed'},
    {id:'n3',name:'Vikram N.',city:'Pune',service:'1000 Followers',badge:'New Order'},
    {id:'n4',name:'Sneha P.',city:'Chennai',service:'300 Saves',badge:'Processing'},
    {id:'n5',name:'Arjun S.',city:'Bangalore',service:'500 Likes',badge:'Completed'},
  ];
  return getData(NOTIFS_KEY, def);
}
function saveNotifFeed(n){ setData(NOTIFS_KEY,n); }

function initNotifPanel(){
  document.getElementById('btn-add-notif')&&document.getElementById('btn-add-notif').addEventListener('click',()=>{
    const name=(document.getElementById('notif-name').value||'').trim();
    const city=(document.getElementById('notif-city').value||'').trim();
    const service=(document.getElementById('notif-service').value||'').trim();
    const badge=document.getElementById('notif-badge').value||'New Order';
    if(!name||!service){ adminToast('Name and service required','error'); return; }
    const feed=getNotifFeed();
    feed.push({id:'n'+Date.now(),name,city,service,badge});
    saveNotifFeed(feed); renderNotifList();
    ['notif-name','notif-city','notif-service'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
    adminToast('Notification added!');
  });

  document.getElementById('btn-save-notif-settings')&&document.getElementById('btn-save-notif-settings').addEventListener('click',()=>{
    const enabled=document.getElementById('notif-enabled').checked;
    setData(NOTIF_SETTINGS_KEY,{enabled});
    adminToast('Notification settings saved!');
  });
}

function renderNotifList(){
  const list=document.getElementById('notif-list'); if(!list)return;
  const settings=getData(NOTIF_SETTINGS_KEY,{enabled:true});
  const en=document.getElementById('notif-enabled'); if(en)en.checked=settings.enabled!==false;
  const feed=getNotifFeed();
  if(!feed.length){ list.innerHTML='<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><div>No notifications.</div></div>'; return; }
  list.innerHTML=feed.map(n=>`
  <div class="glass-card" style="padding:1rem 1.25rem;border-radius:1rem;margin-bottom:.625rem;display:flex;align-items:center;gap:1rem">
    <div style="flex:1;font-size:.875rem;color:rgba(240,240,248,.8)"><strong style="color:#fff">${n.name}</strong> from ${n.city} purchased <strong>${n.service}</strong></div>
    <span class="status-badge ${n.badge==='Completed'?'status-completed':n.badge==='Processing'?'status-processing':'status-pending'}" style="font-size:.65rem">${n.badge}</span>
    <button onclick="deleteNotif('${n.id}')" style="padding:.375rem .75rem;border-radius:.5rem;font-size:.7rem;font-weight:600;background:rgba(239,68,68,.12);color:#f87171;border:1px solid rgba(239,68,68,.25);cursor:pointer;font-family:var(--font);flex-shrink:0">Remove</button>
  </div>`).join('');
}

window.deleteNotif=function(id){
  saveNotifFeed(getNotifFeed().filter(x=>x.id!==id)); renderNotifList();
  adminToast('Notification removed');
};

/* ══════════════════════════════════════════════════════════
   SERVICES
══════════════════════════════════════════════════════════ */
function getServices(){
  const def=[
    {id:'svc1',name:'Followers',price:50,minQty:10,discount:50,desc:'Real, high-quality Instagram followers.',active:true},
    {id:'svc2',name:'Likes',price:50,minQty:10,discount:50,desc:'Instant likes on your posts.',active:true},
    {id:'svc3',name:'Comments',price:100,minQty:5,discount:50,desc:'Genuine-looking comments.',active:true},
    {id:'svc4',name:'Saves',price:75,minQty:10,discount:50,desc:'Post saves for algorithm boost.',active:true},
    {id:'svc5',name:'Reposts',price:100,minQty:10,discount:50,desc:'Reposts to expand reach.',active:true},
  ];
  return getData(SERVICES_KEY, def);
}
function saveServices(s){ setData(SERVICES_KEY,s); }

function initServiceForm(){
  document.getElementById('btn-new-service')&&document.getElementById('btn-new-service').addEventListener('click',()=>{
    editingServiceId=null;
    clearServiceForm();
    document.getElementById('service-form-title').textContent='Add New Service';
    document.getElementById('service-form-wrap').style.display='block';
  });
  document.getElementById('btn-cancel-service')&&document.getElementById('btn-cancel-service').addEventListener('click',()=>{
    document.getElementById('service-form-wrap').style.display='none'; editingServiceId=null;
  });
  document.getElementById('btn-save-service')&&document.getElementById('btn-save-service').addEventListener('click',()=>{
    const name=(document.getElementById('svc-name').value||'').trim();
    if(!name){ adminToast('Service name required','error'); return; }
    const svc={
      id: editingServiceId || 'svc_'+Date.now(),
      name, price:parseInt(document.getElementById('svc-price').value)||50,
      minQty:parseInt(document.getElementById('svc-min-qty').value)||10,
      discount:parseInt(document.getElementById('svc-discount').value)||50,
      desc:(document.getElementById('svc-desc').value||'').trim(),
      active:document.getElementById('svc-active').checked,
    };
    const svcs=getServices();
    if(editingServiceId){ const i=svcs.findIndex(x=>x.id===editingServiceId); if(i>=0)svcs[i]=svc; }
    else svcs.push(svc);
    saveServices(svcs); document.getElementById('service-form-wrap').style.display='none';
    editingServiceId=null; renderServicesList();
    addLog((editingServiceId?'Service edited':'Service added')+': '+name);
    adminToast('Service saved!');
  });
}

function clearServiceForm(){
  ['svc-name','svc-price','svc-min-qty','svc-discount','svc-desc'].forEach(id=>{const e=document.getElementById(id);if(e)e.value='';});
  const a=document.getElementById('svc-active'); if(a)a.checked=true;
}

function renderServicesList(){
  const list=document.getElementById('services-list'); if(!list)return;
  const svcs=getServices();
  list.innerHTML=svcs.map(s=>`
  <div class="glass-card" style="padding:1.25rem;border-radius:1rem;margin-bottom:.75rem;display:flex;align-items:center;gap:1rem;flex-wrap:wrap">
    <div style="flex:1;min-width:160px">
      <div style="display:flex;align-items:center;gap:.5rem;margin-bottom:.25rem">
        <span style="font-weight:700;color:#fff">${s.name}</span>
        <span class="status-badge ${s.active?'status-completed':'status-rejected'}" style="font-size:.65rem">${s.active?'Active':'Off'}</span>
      </div>
      <div style="font-size:.8rem;color:rgba(240,240,248,.5)">Rs.${s.price} starting · Min ${s.minQty} · ${s.discount}% off</div>
      <div style="font-size:.75rem;color:rgba(240,240,248,.4);margin-top:.1rem">${s.desc}</div>
    </div>
    <div style="display:flex;gap:.5rem;flex-shrink:0">
      <button onclick="editService('${s.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(124,58,237,.35);color:#a855f7;background:rgba(124,58,237,.1);cursor:pointer;font-family:var(--font)">Edit</button>
      <button onclick="toggleService('${s.id}')" style="padding:.5rem .875rem;border-radius:.625rem;font-size:.75rem;font-weight:600;border:1px solid rgba(37,211,102,.3);color:${s.active?'#f87171':'#25d366'};background:rgba(255,255,255,.04);cursor:pointer;font-family:var(--font)">${s.active?'Disable':'Enable'}</button>
    </div>
  </div>`).join('');
}

window.editService=function(id){
  const s=getServices().find(x=>x.id===id); if(!s)return;
  editingServiceId=id;
  document.getElementById('svc-name').value=s.name||'';
  document.getElementById('svc-price').value=s.price||50;
  document.getElementById('svc-min-qty').value=s.minQty||10;
  document.getElementById('svc-discount').value=s.discount||50;
  document.getElementById('svc-desc').value=s.desc||'';
  document.getElementById('svc-active').checked=s.active!==false;
  document.getElementById('service-form-title').textContent='Edit Service';
  document.getElementById('service-form-wrap').style.display='block';
};

window.toggleService=function(id){
  const svcs=getServices(); const s=svcs.find(x=>x.id===id); if(!s)return;
  s.active=!s.active; saveServices(svcs); renderServicesList();
  adminToast('Service '+(s.active?'enabled':'disabled'));
};

/* ══════════════════════════════════════════════════════════
   LIVE STATS
══════════════════════════════════════════════════════════ */
function loadStatsForm(){
  const stats=getData(STATS_KEY, {orders:12847, customers:5231, discount:50, satisfaction:99});
  const f=['stat-orders','stat-customers','stat-discount','stat-satisfaction'];
  const k=['orders','customers','discount','satisfaction'];
  f.forEach((id,i)=>{ const e=document.getElementById(id); if(e)e.value=stats[k[i]]||''; });
  // Load latest from backend
  fetch(`${API_BASE}/api/stats`, { headers: _adminHeaders() })
    .then(r => r.ok ? r.json() : null)
    .then(data => {
      if(!data) return;
      const merged = Object.assign({}, stats, data);
      setData(STATS_KEY, merged);
      f.forEach((id,i)=>{ const e=document.getElementById(id); if(e&&merged[k[i]]!==undefined)e.value=merged[k[i]]; });
    })
    .catch(()=>{});
}

function initStatsPanel(){
  document.getElementById('btn-save-stats')&&document.getElementById('btn-save-stats').addEventListener('click',()=>{
    const stats={
      orders:parseInt(document.getElementById('stat-orders').value)||12847,
      customers:parseInt(document.getElementById('stat-customers').value)||5231,
      discount:parseInt(document.getElementById('stat-discount').value)||50,
      satisfaction:parseInt(document.getElementById('stat-satisfaction').value)||99,
    };
    setData(STATS_KEY,stats);
    // Persist to backend
    fetch(`${API_BASE}/api/stats`, {
      method: 'POST',
      headers: _adminHeaders(),
      body: JSON.stringify(stats)
    }).catch(()=>{});
    const msg=document.getElementById('stats-saved-msg');
    if(msg){ msg.style.display='block'; setTimeout(()=>msg.style.display='none',3000); }
    addLog('Live stats updated');
    adminToast('Stats saved! Reload homepage to see changes.');
  });
}

/* ══════════════════════════════════════════════════════════
   CUSTOMERS
══════════════════════════════════════════════════════════ */
function renderCustomers(search=''){
  const list=document.getElementById('customers-list'); if(!list)return;
  const orders=getOrders();
  const map=new Map();
  orders.forEach(o=>{
    if(!o.username)return;
    const key=o.username.toLowerCase();
    if(!map.has(key)) map.set(key,{username:o.username,orders:[],totalSpent:0,status:'Regular'});
    const c=map.get(key);
    c.orders.push(o);
    if(o.paymentStatus==='Verified') c.totalSpent+=(o.amount||0);
  });
  let customers=[...map.values()];
  if(search){ const q=search.toLowerCase(); customers=customers.filter(c=>c.username.toLowerCase().includes(q)); }
  if(!customers.length){ list.innerHTML='<div class="empty-state glass-card" style="padding:2rem;border-radius:1rem"><div>No customers found.</div></div>'; return; }
  list.innerHTML=`<div class="orders-table-wrap"><table class="orders-table"><thead><tr><th>Username</th><th>Total Orders</th><th>Total Spent</th><th>Latest Status</th></tr></thead><tbody>${
    customers.map(c=>{
      const latest=[...c.orders].sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt))[0];
      return`<tr><td><strong style="color:#a855f7">@${c.username}</strong></td><td>${c.orders.length}</td><td style="color:#4ade80">Rs.${c.totalSpent.toLocaleString()}</td><td>${statusBadge(latest?.orderStatus||'Pending')}</td></tr>`;
    }).join('')
  }</tbody></table></div>`;
}

function initCustomerSearch(){
  const s=document.getElementById('customer-search');
  s&&s.addEventListener('input',e=>renderCustomers(e.target.value.trim()));
}

/* ══════════════════════════════════════════════════════════
   PAYMENT SETTINGS
══════════════════════════════════════════════════════════ */
const PAYMENT_KEY='gls_payment_cfg';

function getPaymentCfg(){
  return getData(PAYMENT_KEY,{upi:'dongaming9311@gmail.com',instructions:'',qrEnabled:true,qrImage:''});
}

function loadPaymentForm(){
  const cfg=getPaymentCfg();
  const upiEl=document.getElementById('pay-upi-id');
  const instrEl=document.getElementById('pay-instructions');
  const qrEnabledEl=document.getElementById('pay-qr-enabled');
  const qrPreviewWrap=document.getElementById('qr-preview-wrap');
  const qrPreviewImg=document.getElementById('qr-preview-img');
  if(upiEl)upiEl.value=cfg.upi||'';
  if(instrEl)instrEl.value=cfg.instructions||'';
  if(qrEnabledEl)qrEnabledEl.checked=cfg.qrEnabled!==false;
  if(cfg.qrImage&&qrPreviewWrap&&qrPreviewImg){
    qrPreviewImg.src=cfg.qrImage;
    qrPreviewWrap.style.display='block';
  }
  // Load latest from backend
  fetch(`${API_BASE}/api/payment`, { headers: _adminHeaders() })
    .then(r => r.ok ? r.json() : null)
    .then(data => {
      if(!data) return;
      const merged = Object.assign({}, cfg, data);
      setData(PAYMENT_KEY, merged);
      if(upiEl&&merged.upi)upiEl.value=merged.upi;
      if(instrEl&&merged.instructions)instrEl.value=merged.instructions;
      if(qrEnabledEl)qrEnabledEl.checked=merged.qrEnabled!==false;
      if(merged.qrImage&&qrPreviewWrap&&qrPreviewImg){
        qrPreviewImg.src=merged.qrImage;
        qrPreviewWrap.style.display='block';
      }
    })
    .catch(()=>{});
}

function initPaymentPanel(){
  let qrImageData='';
  const cfg=getPaymentCfg();
  if(cfg.qrImage)qrImageData=cfg.qrImage;

  const fileInput=document.getElementById('qr-file-input');
  const zone=document.getElementById('qr-upload-zone');
  const previewWrap=document.getElementById('qr-preview-wrap');
  const previewImg=document.getElementById('qr-preview-img');
  const removeBtn=document.getElementById('qr-preview-remove');

  fileInput&&fileInput.addEventListener('change',e=>{
    const file=e.target.files[0];
    if(!file||!file.type.startsWith('image/'))return;
    const reader=new FileReader();
    reader.onload=ev=>{
      qrImageData=ev.target.result;
      if(previewImg)previewImg.src=qrImageData;
      if(previewWrap)previewWrap.style.display='block';
    };
    reader.readAsDataURL(file);
  });

  zone&&zone.addEventListener('dragover',e=>{e.preventDefault();zone.classList.add('drag-over');});
  zone&&zone.addEventListener('dragleave',()=>zone.classList.remove('drag-over'));
  zone&&zone.addEventListener('drop',e=>{
    e.preventDefault();zone.classList.remove('drag-over');
    const file=e.dataTransfer.files[0];
    if(file&&fileInput){
      const dt=new DataTransfer();dt.items.add(file);fileInput.files=dt.files;
      fileInput.dispatchEvent(new Event('change'));
    }
  });

  removeBtn&&removeBtn.addEventListener('click',()=>{
    qrImageData='';
    if(previewImg)previewImg.src='';
    if(previewWrap)previewWrap.style.display='none';
    if(fileInput)fileInput.value='';
  });

  document.getElementById('btn-save-payment')&&document.getElementById('btn-save-payment').addEventListener('click',()=>{
    const upi=(document.getElementById('pay-upi-id').value||'').trim();
    const instructions=(document.getElementById('pay-instructions').value||'').trim();
    const qrEnabled=document.getElementById('pay-qr-enabled').checked;

    // Merge into site config so script.js can read it
    const siteCfg=getConfig();
    siteCfg.upi=upi||siteCfg.upi;
    setData(CONFIG_KEY,siteCfg);

    // Also save to dedicated payment key
    const paymentCfg={upi,instructions,qrEnabled,qrImage:qrImageData};
    setData(PAYMENT_KEY,paymentCfg);
    // Persist to backend
    fetch(`${API_BASE}/api/payment`, {
      method: 'POST',
      headers: _adminHeaders(),
      body: JSON.stringify(paymentCfg)
    }).catch(()=>{});

    const msg=document.getElementById('payment-saved-msg');
    if(msg){msg.style.display='block';setTimeout(()=>msg.style.display='none',3500);}
    addLog('Payment settings updated. UPI: '+upi);
    adminToast('Payment settings saved!');
  });
}

/* ══════════════════════════════════════════════════════════
   SETTINGS
══════════════════════════════════════════════════════════ */
function loadSettingsForm(){
  const cfg=getConfig();
  const fields={whatsapp:'cfg-whatsapp',upi:'cfg-upi',email:'cfg-email',telegram:'cfg-telegram',instagram:'cfg-instagram',minOrder:'cfg-min-order'};
  Object.entries(fields).forEach(([k,id])=>{ const e=document.getElementById(id); if(e)e.value=cfg[k]||''; });
  // Also load latest from backend and override form
  fetch(`${API_BASE}/api/config`, { headers: _adminHeaders() })
    .then(r => r.ok ? r.json() : null)
    .then(data => {
      if(!data) return;
      const merged = Object.assign({}, cfg, data);
      setData(CONFIG_KEY, merged);
      Object.entries(fields).forEach(([k,id])=>{ const e=document.getElementById(id); if(e&&merged[k]!==undefined)e.value=merged[k]; });
    })
    .catch(()=>{});
}

function initSettingsPanel(){
  document.getElementById('btn-save-settings')&&document.getElementById('btn-save-settings').addEventListener('click',()=>{
    const cfg={
      whatsapp:(document.getElementById('cfg-whatsapp').value||'').trim(),
      upi:(document.getElementById('cfg-upi').value||'').trim(),
      email:(document.getElementById('cfg-email').value||'').trim(),
      telegram:(document.getElementById('cfg-telegram').value||'').trim(),
      instagram:(document.getElementById('cfg-instagram').value||'').trim(),
      minOrder:parseInt(document.getElementById('cfg-min-order').value)||50,
    };
    setData(CONFIG_KEY,cfg);
    // Persist to backend
    fetch(`${API_BASE}/api/config`, {
      method: 'POST',
      headers: _adminHeaders(),
      body: JSON.stringify(cfg)
    }).catch(()=>{});
    const msg=document.getElementById('settings-saved-msg');
    if(msg){ msg.style.display='block'; setTimeout(()=>msg.style.display='none',3000); }
    addLog('Settings updated');
    adminToast('Settings saved!');
  });

  document.getElementById('btn-change-pass')&&document.getElementById('btn-change-pass').addEventListener('click',()=>{
    const cur=(document.getElementById('cfg-cur-pass').value||'').trim();
    const nw=(document.getElementById('cfg-new-pass').value||'').trim();
    const msg=document.getElementById('pass-change-msg');
   if (cur !== sessionStorage.getItem('admin_pass')) {
  if (msg) {
    msg.textContent = '❌ Current password is incorrect.';
    msg.style.color = '#f87171';
    msg.style.display = 'block';
  }
  return;
}
    if(nw.length<6){ if(msg){msg.textContent='❌ New password must be at least 6 characters.';msg.style.color='#f87171';msg.style.display='block';} return; }
    sessionStorage.setItem('admin_pass', nw);
    document.getElementById('cfg-cur-pass').value=''; document.getElementById('cfg-new-pass').value='';
    if(msg){msg.textContent='✓ Password changed successfully!';msg.style.color='#4ade80';msg.style.display='block';setTimeout(()=>msg.style.display='none',3000);}
    addLog('Admin password changed');
    adminToast('Password changed!');
  });
}

/* ══════════════════════════════════════════════════════════
   ACTIVITY LOGS
══════════════════════════════════════════════════════════ */
function renderLogs(){
  const list=document.getElementById('logs-list'); if(!list)return;
  const logs=getData(LOGS_KEY,[]);
  if(!logs.length){ list.innerHTML='<div class="empty-state" style="padding:3rem"><div>No activity logs yet.</div></div>'; return; }
  list.innerHTML=logs.map((l,i)=>`
  <div style="padding:.875rem 1.25rem;border-bottom:1px solid rgba(255,255,255,.05);display:flex;align-items:center;justify-content:space-between;${i===0?'border-top-left-radius:1rem;border-top-right-radius:1rem':''}">
    <span style="font-size:.85rem;color:rgba(240,240,248,.8)">${l.action}</span>
    <span style="font-size:.75rem;color:rgba(240,240,248,.3);flex-shrink:0;margin-left:1rem">${new Date(l.at).toLocaleString('en-IN')}</span>
  </div>`).join('');
}

function initLogsPanel(){
  document.getElementById('btn-clear-logs')&&document.getElementById('btn-clear-logs').addEventListener('click',()=>{
    if(!confirm('Clear all activity logs?'))return;
    setData(LOGS_KEY,[]); renderLogs();
    adminToast('Logs cleared');
  });
}

/* ══════════════════════════════════════════════════════════
   BACKUP & EXPORT
══════════════════════════════════════════════════════════ */
function exportCSV(){
  const orders=getOrders();
  if(!orders.length){ adminToast('No orders to export','error'); return; }
  const header=['Order ID','Username','Service','Quantity','Amount','Status','Payment Status','Date'];
  const rows=orders.map(o=>[o.orderId,o.username,o.service,o.quantity,o.amount,o.orderStatus,o.paymentStatus,new Date(o.createdAt).toLocaleDateString('en-IN')]);
  const csv=[header,...rows].map(r=>r.map(v=>`"${(v||'').toString().replace(/"/g,'""')}"`).join(',')).join('\n');
  downloadFile(csv,'growthlab-orders.csv','text/csv');
  addLog('CSV exported');
  adminToast('CSV exported!');
}

function initBackup(){
  document.getElementById('btn-export-json')&&document.getElementById('btn-export-json').addEventListener('click',()=>{
    const backup={
      exportedAt:new Date().toISOString(),
      orders:getOrders(),
      testimonials:getTestimonials(),
      offers:getOffers(),
      faq:getAdminFAQ(),
      polls:getPolls(),
      notifications:getNotifFeed(),
      services:getServices(),
      announcement:getData(ANN_KEY,{}),
      stats:getData(STATS_KEY,{}),
      config:getConfig(),
    };
    downloadFile(JSON.stringify(backup,null,2),'growthlab-backup-'+Date.now()+'.json','application/json');
    addLog('Full backup exported');
    adminToast('Backup exported!');
  });

  document.getElementById('btn-restore')&&document.getElementById('btn-restore').addEventListener('click',()=>{
    const file=document.getElementById('restore-file').files[0];
    if(!file){ adminToast('Please choose a backup file','error'); return; }
    const reader=new FileReader();
    reader.onload=e=>{
      try{
        const data=JSON.parse(e.target.result);
        // Orders are in Supabase — skip restoring to localStorage
        if(data.testimonials) setData(TESTI_KEY,data.testimonials);
        if(data.offers) setData(OFFERS_KEY,data.offers);
        if(data.faq) setData(FAQ_KEY,data.faq);
        if(data.polls) setData(POLLS_KEY,data.polls);
        if(data.notifications) setData(NOTIFS_KEY,data.notifications);
        if(data.services) setData(SERVICES_KEY,data.services);
        if(data.announcement) setData(ANN_KEY,data.announcement);
        if(data.stats) setData(STATS_KEY,data.stats);
        if(data.config) setData(CONFIG_KEY,data.config);
        const msg=document.getElementById('restore-msg');
        if(msg){msg.textContent='✓ Backup restored! Refreshing...';msg.style.color='#4ade80';msg.style.display='block';}
        addLog('Backup restored from file');
        adminToast('Backup restored! (Orders remain in Supabase cloud)');
        setTimeout(()=>location.reload(),2000);
      }catch(err){
        const msg=document.getElementById('restore-msg');
        if(msg){msg.textContent='❌ Invalid backup file.';msg.style.color='#f87171';msg.style.display='block';}
        adminToast('Invalid backup file','error');
      }
    };
    reader.readAsText(file);
  });
}

function downloadFile(content,filename,type){
  const blob=new Blob([content],{type});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url; a.download=filename;
  document.body.appendChild(a); a.click();
  document.body.removeChild(a); URL.revokeObjectURL(url);
}
