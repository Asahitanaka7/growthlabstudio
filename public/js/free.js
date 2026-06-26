/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio — Earn Platform (free.js)
   Production-ready. All coin operations via server API.
   Mobile-optimised: passive listeners, debounce, rAF,
   cached DOM refs, lazy tab loads.
═══════════════════════════════════════════════════════════ */

/* ── State ── */
let glsSupabase = null;
let glsSession  = null;
let glsUser     = null;         // earn_users row
let glsRefCode  = null;         // referral code from URL (?ref=)
let glsRedeemSelected  = null;
let glsTermsAccepted   = false; // terms accepted this session
let glsRedeemInFlight  = false; // anti-double-submit guard
let glsWaNumber        = '919311723941'; // fetched from /api/config
let _glsLastOrder      = null;  // populated after successful redemption

/* ── Cached DOM references (filled after DOMContentLoaded) ── */
const $ = id => document.getElementById(id);
let _dom = {};  // populated in glsInit to avoid repeated getElementById calls

/* ── Debounce helper (prevents rapid button taps on mobile) ── */
function debounce(fn, ms) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/* ── Lazy tab load tracker — don't re-fetch if already loaded ── */
const _tabLoaded = {};

/* ── Redeem catalog ── */
const GLS_REDEEM_CATALOG = [
  { id: 'followers_100',  icon: '👥', name: '100 Followers',  qty: 100,  coins: 100,  service: 'Instagram Followers' },
  { id: 'followers_250',  icon: '👥', name: '250 Followers',  qty: 250,  coins: 220,  service: 'Instagram Followers' },
  { id: 'followers_500',  icon: '👥', name: '500 Followers',  qty: 500,  coins: 400,  service: 'Instagram Followers' },
  { id: 'likes_100',      icon: '❤️', name: '100 Likes',      qty: 100,  coins: 80,   service: 'Instagram Likes'     },
  { id: 'likes_250',      icon: '❤️', name: '250 Likes',      qty: 250,  coins: 170,  service: 'Instagram Likes'     },
  { id: 'views_1000',     icon: '👁️', name: '1000 Views',     qty: 1000, coins: 120,  service: 'Instagram Views'     },
  { id: 'comments_10',    icon: '💬', name: '10 Comments',    qty: 10,   coins: 150,  service: 'Instagram Comments'  },
  { id: 'saves_100',      icon: '🔖', name: '100 Saves',      qty: 100,  coins: 130,  service: 'Instagram Saves'     },
];

/* ── Offerwall config — populated from server on init ── */
let _offerCfg = { cpx: {}, torox: {}, adgate: {}, lootably: {} };

/*
 * CPX URL is generated entirely on the backend (GET /api/earn/providers/cpx).
 * This ensures:
 *   - secure_hash is computed server-side (never exposed to frontend)
 *   - ext_user_id is consistent and logged server-side
 *   - Every launch is recorded in the DB before the tab opens
 *
 * Other offerwalls continue to use client-side URL building since they
 * don't require hash signing and render inside an iframe.
 */
const GLS_OFFERWALLS = {
  cpx: {
    name:   'CPX Research',
    newTab: true,
    /* URL is fetched from backend — buildUrl is intentionally absent */
    backendUrl: '/api/earn/providers/cpx',
  },
  torox: {
    name: 'Torox',
    buildUrl: (user) => {
      const unitId = _offerCfg.torox.unit_id;
      if (!unitId) return null;
      return `https://torox.io/ifr/show?unit_id=${encodeURIComponent(unitId)}&user_id=${encodeURIComponent(user.id)}&output_method=iframe`;
    },
  },
  adgate: {
    name: 'AdGate Media',
    buildUrl: (user) => {
      const wallId = _offerCfg.adgate.wall_id;
      if (!wallId) return null;
      return `https://wall.adgaterewards.com/${encodeURIComponent(wallId)}?uid=${encodeURIComponent(user.id)}`;
    },
  },
  lootably: {
    name: 'Lootably',
    buildUrl: (user) => {
      const placementId = _offerCfg.lootably.placement_id;
      if (!placementId) return null;
      return `https://lootably.com/offers?placementID=${encodeURIComponent(placementId)}&uid=${encodeURIComponent(user.id)}`;
    },
  },
};

/* ════════════════════════════════════════════════
   BOOT
════════════════════════════════════════════════ */
async function glsInit() {
  /* Cache DOM refs once — avoids repeated getElementById on every update */
  _dom = {
    walletBalance:  $('wallet-balance'),
    walletLifetime: $('wallet-lifetime'),
    navCoins:       $('nav-coins'),
    statLifetime:   $('stat-lifetime'),
    redeemAvail:    $('redeem-avail'),
    walletProgress: $('wallet-progress'),
    walletPct:      $('wallet-pct'),
    authOverlay:    $('auth-overlay'),
    dashboard:      $('dashboard'),
  };

  // Capture ?ref= before anything
  const urlParams = new URLSearchParams(location.search);
  const refFromUrl = urlParams.get('ref');
  if (refFromUrl) sessionStorage.setItem('gls_ref', refFromUrl);
  glsRefCode = refFromUrl || sessionStorage.getItem('gls_ref') || null;

  // Load Supabase config, offerwall IDs, and site config in parallel
  let cfg = { supabaseUrl: '', supabaseAnonKey: '' };
  try {
    const [cfgRes, owRes, siteCfgRes] = await Promise.all([
      fetch('/api/earn/config'),
      fetch('/api/earn/offerwall-config'),
      fetch('/api/config'),
    ]);
    if (cfgRes.ok)    cfg = await cfgRes.json();
    if (owRes.ok)     _offerCfg = await owRes.json();
    if (siteCfgRes.ok) {
      const siteCfg = await siteCfgRes.json();
      if (siteCfg.whatsapp) glsWaNumber = siteCfg.whatsapp;
    }
  } catch (e) {
    console.error('[GLS] Failed to load earn config:', e);
  }

  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
    glsShowOverlay();
    glsShowConfigWarning();
    return;
  }

  // Init Supabase client
  glsSupabase = supabase.createClient(cfg.supabaseUrl, cfg.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  // Listen for auth state changes (handles OAuth redirects)
  glsSupabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' && session) {
      glsSession = session;
      await glsOnSignedIn(session);
    } else if (event === 'SIGNED_OUT') {
      glsSession = null;
      glsUser = null;
      glsShowOverlay();
    }
  });

  // Check existing session
  const { data: { session } } = await glsSupabase.auth.getSession();
  if (session) {
    glsSession = session;
    await glsOnSignedIn(session);
  } else {
    glsShowOverlay();
  }
}

async function glsOnSignedIn(session) {
  // auth.html already called init-user during the OAuth callback.
  // Here we just load the dashboard from the existing user record.
  glsHideOverlay();
  glsInitTabs();
  glsRenderRedeemOptions();
  await glsLoadAll();
}

/* ════════════════════════════════════════════════
   AUTH
════════════════════════════════════════════════ */
async function glsLoginWithGoogle() {
  if (!glsSupabase) { glsToast('Configuration not loaded. Try again.', 'error'); return; }
  const btn = document.getElementById('btn-google-login');
  if (btn) { btn.disabled = true; btn.textContent = 'Redirecting to Google…'; }
  const { error } = await glsSupabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + '/auth.html' },
  });
  if (error) {
    glsToast('Login failed: ' + error.message, 'error');
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `<svg viewBox="0 0 48 48" style="width:20px;height:20px;flex-shrink:0"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.29-8.16 2.29-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg> Continue with Google`;
    }
  }
}

async function glsLogout() {
  if (!glsSupabase) return;
  await glsSupabase.auth.signOut();
}

/* ════════════════════════════════════════════════
   API HELPERS
════════════════════════════════════════════════ */
async function glsApiFetch(url, method = 'GET', body = null) {
  const headers = { 'Content-Type': 'application/json' };
  if (glsSession) headers['Authorization'] = 'Bearer ' + glsSession.access_token;
  const opts = { method, headers };
  if (body && method !== 'GET') opts.body = JSON.stringify(body);
  return fetch(url, opts);
}

async function glsApiJson(url, method = 'GET', body = null) {
  const r = await glsApiFetch(url, method, body);
  if (!r.ok) {
    const err = await r.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(err.error || 'API error ' + r.status);
  }
  return r.json();
}

/* ════════════════════════════════════════════════
   DASHBOARD RENDER
════════════════════════════════════════════════ */
function glsRenderDashboard() {
  if (!glsUser) return;
  const u = glsUser;

  // Navbar
  document.getElementById('nav-coins').textContent = u.coins || 0;
  const navAvatar = document.getElementById('nav-avatar');
  if (u.avatar_url) {
    navAvatar.innerHTML = `<img src="${u.avatar_url}" alt="avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
  } else {
    navAvatar.textContent = (u.name || '?')[0].toUpperCase();
  }

  // Profile card
  const profAvatar = document.getElementById('profile-avatar');
  if (u.avatar_url) {
    profAvatar.innerHTML = `<img src="${u.avatar_url}" alt="avatar" style="width:100%;height:100%;object-fit:cover;border-radius:50%">`;
  } else {
    profAvatar.textContent = (u.name || '?')[0].toUpperCase();
  }
  document.getElementById('profile-name').textContent = u.name || 'User';
  document.getElementById('profile-email').textContent = u.email || '';

  // Referral
  const refCode = u.referral_code || '—';
  const refLink = location.origin + '/free.html?ref=' + refCode;
  document.getElementById('ref-code').textContent = refCode;
  document.getElementById('ref-link-display').textContent = refLink;
  document.getElementById('ref-link-full').textContent = refLink;

  // Referral stats
  document.getElementById('ref-count').textContent = u.referral_count || 0;
  document.getElementById('ref-earned').textContent = (u.referral_count || 0) * 200;
  document.getElementById('stat-refs').textContent = u.referral_count || 0;

  glsUpdateWallet(u.coins || 0, u.lifetime_earned || 0);
}

function glsUpdateWallet(coins, lifetime) {
  /* Batch all DOM writes inside rAF — avoids layout thrashing */
  requestAnimationFrame(() => {
    _dom.walletBalance.textContent  = coins;
    _dom.walletLifetime.textContent = lifetime;
    _dom.navCoins.textContent       = coins;
    _dom.statLifetime.textContent   = lifetime;
    _dom.redeemAvail.textContent    = coins + ' coins available';

    /* Use scaleX transform instead of width — GPU-composited, no reflow */
    const pct = Math.min(100, Math.round((coins / 500) * 100));
    _dom.walletProgress.style.transform = `scaleX(${pct / 100})`;
    _dom.walletPct.textContent = pct + '%';
  });
}

/* ════════════════════════════════════════════════
   LOAD ALL DATA
════════════════════════════════════════════════ */
async function glsLoadAll() {
  await Promise.all([
    glsLoadUser(),
    glsLoadActivity(),
    glsLoadReferrals(),
    glsLoadOrders(),
  ]);
}

async function glsLoadUser() {
  try {
    const data = await glsApiJson('/api/earn/me');
    glsUser = data;
    glsRenderDashboard();
  } catch (e) {
    console.error('[GLS] loadUser:', e.message);
  }
}

const glsRefreshCoins = debounce(async function _refreshCoins() {
  try {
    const data = await glsApiJson('/api/earn/me');
    const prev = glsUser ? (glsUser.coins || 0) : 0;
    glsUser = data;
    glsUpdateWallet(data.coins || 0, data.lifetime_earned || 0);
    if (data.coins > prev) {
      const diff = data.coins - prev;
      glsToast('+' + diff + ' coins added!', 'success');
      requestAnimationFrame(() => {
        _dom.walletBalance.classList.add('coin-pop');
        setTimeout(() => _dom.walletBalance.classList.remove('coin-pop'), 400);
      });
    } else {
      glsToast('Balance refreshed ✓', 'info');
    }
  } catch (e) {
    glsToast('Failed to refresh balance', 'error');
  }
}, 800);

async function glsLoadActivity() {
  const feed = document.getElementById('activity-feed');
  try {
    const data = await glsApiJson('/api/earn/activity');
    if (!data.length) {
      feed.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📊</div>No transactions yet. Start earning!</div>';
      return;
    }
    feed.innerHTML = '<div class="activity-feed">' +
      data.map(tx => {
        const isPos = tx.amount > 0;
        const label = glsFormatSource(tx.source);
        const timeAgo = glsTimeAgo(tx.created_at);
        return `<div class="activity-item">
          <div class="activity-icon ${isPos ? 'earn' : 'spend'}">${isPos ? '🟢' : '🔴'}</div>
          <div class="activity-text">
            <div class="activity-source">${label}</div>
            <div class="activity-time">${timeAgo}</div>
          </div>
          <div class="activity-amount ${isPos ? 'pos' : 'neg'}">${isPos ? '+' : ''}${tx.amount} 🪙</div>
        </div>`;
      }).join('') +
    '</div>';
  } catch (e) {
    feed.innerHTML = '<div class="empty-state"><div class="empty-state-icon">⚠️</div>Failed to load activity.</div>';
  }
}

async function glsLoadReferrals() {
  const list = document.getElementById('referrals-list');
  if (!list) return;
  try {
    const data = await glsApiJson('/api/earn/referrals');
    if (!data.length) {
      list.innerHTML = '<div class="empty-state"><div class="empty-state-icon">👥</div>No referrals yet. Share your link to earn 200 coins per friend!</div>';
      return;
    }
    list.innerHTML = '<div class="activity-feed">' + data.map(r => `
      <div class="activity-item">
        <div class="activity-icon earn">👤</div>
        <div class="activity-text">
          <div class="activity-source">Friend joined</div>
          <div class="activity-time">${glsTimeAgo(r.created_at)}</div>
        </div>
        <div class="activity-amount pos">+${r.bonus} 🪙</div>
      </div>
    `).join('') + '</div>';
  } catch (e) {
    list.innerHTML = '<div class="empty-state"><div class="empty-state-icon">⚠️</div>Failed to load referrals.</div>';
  }
}

async function glsLoadOrders() {
  const list = document.getElementById('orders-list');
  if (!list) return;
  try {
    const data = await glsApiJson('/api/earn/orders');
    _glsOrders = data; // keep in sync for active-order guard
    const statEl = document.getElementById('stat-orders');
    if (statEl) statEl.textContent = data.length;
    if (!data.length) {
      list.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📋</div>No orders yet. Redeem coins for Instagram growth below!</div>';
      return;
    }
    list.innerHTML = '<div class="orders-list">' + data.map(o => {
      const st = (o.status || 'pending').toLowerCase().replace(/\s+/g, '-');
      const statusLabel = o.status || 'Pending';
      return `<div class="order-item">
        <div style="flex:1;min-width:0">
          <div class="order-id">${o.order_id}</div>
          <div class="order-service">${o.service} × ${(o.quantity || 0).toLocaleString()} → @${o.instagram_username || o.username || '—'}</div>
        </div>
        <div class="order-cost">${o.coins_spent} 🪙</div>
        <div class="order-status-badge status-${st}">${statusLabel}</div>
      </div>`;
    }).join('') + '</div>';
  } catch (e) {
    list.innerHTML = '<div class="empty-state"><div class="empty-state-icon">⚠️</div>Failed to load orders.</div>';
  }
}

/* ════════════════════════════════════════════════
   REDEEM SYSTEM
════════════════════════════════════════════════ */
function glsRenderRedeemOptions() {
  const grid = document.getElementById('redeem-options');
  if (!grid) return;
  grid.innerHTML = GLS_REDEEM_CATALOG.map(item => `
    <div class="redeem-card" onclick="glsSelectRedeem('${item.id}')" id="rc-${item.id}">
      <div class="redeem-card-icon">${item.icon}</div>
      <div class="redeem-card-name">${item.name}</div>
      <div class="redeem-card-qty">${item.service}</div>
      <div class="redeem-card-cost">🪙 ${item.coins}</div>
    </div>
  `).join('');
}

function glsSelectRedeem(id) {
  if (!glsUser) { glsToast('Please sign in first', 'error'); return; }

  glsRedeemSelected = GLS_REDEEM_CATALOG.find(i => i.id === id);
  if (!glsRedeemSelected) return;

  document.querySelectorAll('.redeem-card').forEach(c => c.classList.remove('selected'));
  const el = document.getElementById('rc-' + id);
  if (el) el.classList.add('selected');

  /* Show terms modal first if not yet accepted this session */
  if (!glsTermsAccepted) {
    glsShowTermsModal();
    return;
  }

  glsOpenRedeemForm();
}

function glsOpenRedeemForm() {
  if (!glsRedeemSelected) return;
  document.getElementById('redeem-form-icon').textContent = glsRedeemSelected.icon;
  document.getElementById('redeem-form-title').textContent = 'Redeem: ' + glsRedeemSelected.name;
  document.getElementById('redeem-cost-display').textContent = glsRedeemSelected.coins + ' coins';
  document.getElementById('redeem-username').value = '';

  const form = document.getElementById('redeem-form');
  form.classList.add('visible');
  setTimeout(() => form.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  setTimeout(() => document.getElementById('redeem-username').focus(), 150);
}

function glsCloseRedeem() {
  glsRedeemSelected = null;
  const form = document.getElementById('redeem-form');
  if (form) form.classList.remove('visible');
  document.querySelectorAll('.redeem-card').forEach(c => c.classList.remove('selected'));
}

/* ── Terms Modal ── */
function glsShowTermsModal() {
  const m = document.getElementById('gls-terms-modal');
  if (!m) return;
  const cb = document.getElementById('gls-terms-check');
  if (cb) cb.checked = false;
  m.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function glsCloseTermsModal() {
  const m = document.getElementById('gls-terms-modal');
  if (m) m.style.display = 'none';
  document.body.style.overflow = '';
  /* Deselect card if terms are cancelled */
  glsRedeemSelected = null;
  document.querySelectorAll('.redeem-card').forEach(c => c.classList.remove('selected'));
}

function glsTermsProceed() {
  const cb = document.getElementById('gls-terms-check');
  if (!cb || !cb.checked) {
    glsToast('Please check the box to accept the terms', 'error');
    return;
  }
  glsTermsAccepted = true;
  const m = document.getElementById('gls-terms-modal');
  if (m) m.style.display = 'none';
  document.body.style.overflow = '';
  /* Reopen the form (the card was already selected) */
  glsOpenRedeemForm();
}

/* ── Active order guard ── */
let _glsOrders = []; // kept in sync by glsLoadOrders

function glsHasActiveOrder() {
  /* Check in-memory list first (fastest, no DOM parsing needed) */
  if (_glsOrders.length) {
    const ACTIVE = ['pending', 'processing', 'payment verified', 'verified'];
    return _glsOrders.some(o => ACTIVE.includes((o.status || '').toLowerCase()));
  }
  /* Fallback: scan rendered badge text */
  try {
    const list = document.getElementById('orders-list');
    if (!list) return false;
    const ACTIVE = ['pending', 'processing', 'payment verified'];
    return Array.from(list.querySelectorAll('.order-status-badge'))
      .some(b => ACTIVE.includes((b.textContent || '').toLowerCase().trim()));
  } catch { return false; }
}

async function glsConfirmRedeem() {
  if (!glsRedeemSelected) return;
  if (glsRedeemInFlight)  { glsToast('Already processing…', 'info'); return; }

  /* Username validation */
  const rawUsername = (document.getElementById('redeem-username').value || '').trim();
  if (!rawUsername) { glsToast('Please enter your Instagram username', 'error'); return; }
  const username = rawUsername.replace(/^@/, '');
  if (username.length < 1 || username.length > 30) {
    glsToast('Invalid Instagram username', 'error'); return;
  }

  /* Balance check */
  const coins = glsUser ? (glsUser.coins || 0) : 0;
  if (coins < glsRedeemSelected.coins) {
    glsToast(`Need ${glsRedeemSelected.coins} coins — you have ${coins}.`, 'error');
    return;
  }

  /* Lock button */
  glsRedeemInFlight = true;
  const btn = document.getElementById('btn-confirm-redeem');
  if (btn) { btn.disabled = true; btn.textContent = 'Processing…'; }

  try {
    const data = await glsApiJson('/api/earn/redeem', 'POST', {
      service:            glsRedeemSelected.service,
      quantity:           glsRedeemSelected.qty,
      coins_spent:        glsRedeemSelected.coins,
      instagram_username: username,
      username,
    });

    /* Store for WhatsApp button */
    _glsLastOrder = {
      orderId:  data.orderId,
      service:  glsRedeemSelected.service,
      qty:      glsRedeemSelected.qty,
      coins:    glsRedeemSelected.coins,
      username,
    };

    glsCloseRedeem();
    glsShowSuccessModal(_glsLastOrder);
    _tabLoaded.orders = false; // force reload
    await Promise.all([glsLoadUser(), glsLoadOrders(), glsLoadActivity()]);

  } catch (e) {
    glsToast(e.message || 'Redemption failed', 'error');
  } finally {
    glsRedeemInFlight = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Confirm Redemption'; }
  }
}

/* ── Success Modal ── */
function glsShowSuccessModal(order) {
  const m = document.getElementById('gls-success-modal');
  if (!m) return;

  const details = document.getElementById('gls-success-details');
  if (details) {
    const row = (label, value) =>
      `<div style="display:flex;justify-content:space-between;align-items:center;font-size:0.8125rem">
        <span style="color:rgba(240,240,248,0.45);font-weight:500">${label}</span>
        <span style="color:#fff;font-weight:700">${value}</span>
      </div>`;
    details.innerHTML = [
      row('Order ID',       `<span style="color:#a855f7;font-family:monospace">${order.orderId}</span>`),
      row('Service',        order.service),
      row('Quantity',       order.qty.toLocaleString()),
      row('Amount Paid',    `<span style="color:#fbbf24">${order.coins} 🪙</span>`),
      row('Payment Method', '<span style="color:#fbbf24">🪙 Coins</span>'),
      row('Username',       `<span style="color:#4ade80">@${order.username}</span>`),
      row('Status',         '<span style="color:#fbbf24">Pending</span>'),
    ].join('<hr style="border:none;border-top:1px solid rgba(255,255,255,0.06);margin:0.375rem 0">');
  }

  m.style.display = 'flex';
  document.body.style.overflow = 'hidden';
}

function glsCloseSuccessModal() {
  const m = document.getElementById('gls-success-modal');
  if (m) m.style.display = 'none';
  document.body.style.overflow = '';
  /* Switch to orders tab */
  const ordersTab = document.querySelector('[data-tab="orders"]');
  if (ordersTab) ordersTab.click();
}

function glsOpenOrderWhatsApp() {
  if (!_glsLastOrder) return;
  const o = _glsLastOrder;
  const userId = glsUser ? (glsUser.id || 'N/A') : 'N/A';
  const msg = encodeURIComponent(
`🚀 GrowthLab Studio — Coin Order Request

Hello GrowthLab Studio Team,

I would like to place an order using my earned coins.

Order Details:

Username: @${o.username}

Service:
${o.service}

Quantity:
${o.qty}

Amount Paid:
${o.coins} Coins

Order ID:
${o.orderId}

Payment Method:
Coins

Customer ID:
${userId}

Please confirm my order and let me know the expected delivery time.

Thank you.`
  );
  window.open(`https://wa.me/${glsWaNumber}?text=${msg}`, '_blank', 'noopener,noreferrer');
}

/* ════════════════════════════════════════════════
   ORDER TRACKER
════════════════════════════════════════════════ */
async function glsTrackOrder() {
  const input  = document.getElementById('track-order-input');
  const result = document.getElementById('track-result');
  const btn    = document.getElementById('btn-track-order');
  if (!input || !result) return;

  const orderId = (input.value || '').trim().toUpperCase();
  if (!orderId) { glsToast('Please enter an Order ID', 'error'); return; }

  /* Loading state */
  btn.disabled   = true;
  btn.textContent = '⏳ Checking…';
  result.style.display = 'none';

  try {
    const data = await glsApiJson('/api/order/' + encodeURIComponent(orderId));

    /* Parse payment_method from notes JSON */
    let extra = {};
    try { extra = JSON.parse(data.notes || '{}'); } catch {}
    const isCoin  = extra.payment_method === 'coins';
    const coinsSpent = extra.coins_spent || 0;

    /* Status colour map */
    const statusColors = {
      'Pending':          { bg: 'rgba(251,191,36,0.1)',   border: 'rgba(251,191,36,0.25)',  text: '#fbbf24' },
      'Payment Verified': { bg: 'rgba(34,211,238,0.08)',  border: 'rgba(34,211,238,0.2)',   text: '#22d3ee' },
      'Processing':       { bg: 'rgba(168,85,247,0.1)',   border: 'rgba(168,85,247,0.25)',  text: '#c084fc' },
      'Completed':        { bg: 'rgba(74,222,128,0.08)',  border: 'rgba(74,222,128,0.2)',   text: '#4ade80' },
      'Rejected':         { bg: 'rgba(248,113,113,0.08)', border: 'rgba(248,113,113,0.2)',  text: '#f87171' },
    };
    const sc = statusColors[data.status] || statusColors['Pending'];

    const statusIcons = { 'Pending': '🕐', 'Payment Verified': '💳', 'Processing': '⚙️', 'Completed': '✅', 'Rejected': '❌' };
    const icon = statusIcons[data.status] || '📦';

    const row = (label, value, valueStyle = '') =>
      `<div style="display:flex;justify-content:space-between;align-items:center;padding:0.625rem 0;border-bottom:1px solid rgba(255,255,255,0.05)">
        <span style="font-size:0.8125rem;color:rgba(240,240,248,0.45);font-weight:500">${label}</span>
        <span style="font-size:0.875rem;color:#fff;font-weight:700;text-align:right;max-width:60%;word-break:break-all${valueStyle ? ';' + valueStyle : ''}">${value}</span>
      </div>`;

    const createdDate = data.created_at
      ? new Date(data.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '—';

    result.innerHTML = `
      <div class="glass-card" style="padding:1.5rem;border:1px solid ${sc.border};background:linear-gradient(145deg,rgba(10,10,20,0.8),rgba(5,5,15,0.9))">
        <!-- Status banner -->
        <div style="display:flex;align-items:center;gap:0.875rem;margin-bottom:1.5rem;padding:1rem 1.25rem;background:${sc.bg};border:1px solid ${sc.border};border-radius:1rem">
          <span style="font-size:2rem;line-height:1">${icon}</span>
          <div>
            <div style="font-size:0.75rem;color:rgba(240,240,248,0.45);font-weight:600;text-transform:uppercase;letter-spacing:0.08em;margin-bottom:0.25rem">Order Status</div>
            <div style="font-size:1.125rem;font-weight:800;color:${sc.text}">${data.status || 'Pending'}</div>
          </div>
          ${isCoin ? `<div style="margin-left:auto"><span style="background:rgba(251,191,36,0.15);color:#fbbf24;border:1px solid rgba(251,191,36,0.3);border-radius:0.5rem;padding:0.25rem 0.625rem;font-size:0.7rem;font-weight:800">🪙 COINS</span></div>` : ''}
        </div>
        <!-- Details -->
        <div>
          ${row('Order ID',   `<span style="font-family:monospace;color:#a855f7">${data.order_id}</span>`)}
          ${row('Username',   `<span style="color:#4ade80">@${data.username || '—'}</span>`)}
          ${row('Service',    data.service || '—')}
          ${row('Quantity',   (data.quantity || 0).toLocaleString())}
          ${row('Payment',    isCoin
            ? `<span style="color:#fbbf24">${coinsSpent} 🪙 Coins</span>`
            : `<span style="color:#4ade80">Rs.${data.price || 0} (Cash)</span>`)}
          ${row('Ordered On', createdDate)}
        </div>
        <!-- Status timeline hint -->
        <div style="margin-top:1.25rem;padding:0.875rem 1rem;background:rgba(255,255,255,0.03);border-radius:0.875rem;font-size:0.7875rem;color:rgba(240,240,248,0.4);line-height:1.7">
          ${data.status === 'Pending'    ? '⏳ Your order is queued and will be picked up by our team shortly.' : ''}
          ${data.status === 'Payment Verified' ? '💳 Payment confirmed! Our team will begin processing soon.' : ''}
          ${data.status === 'Processing' ? '⚙️ Delivery is in progress. Check your Instagram in 1–24 hours.' : ''}
          ${data.status === 'Completed'  ? '🎉 Your order has been delivered! Check your Instagram profile.' : ''}
          ${data.status === 'Rejected'   ? '❌ This order was rejected. Contact support for assistance.' : ''}
        </div>
      </div>`;
    result.style.display = 'block';

  } catch (e) {
    const notFound = e.message && e.message.toLowerCase().includes('not found');
    result.innerHTML = `
      <div class="glass-card" style="padding:1.5rem;border:1px solid rgba(248,113,113,0.2);text-align:center">
        <div style="font-size:2rem;margin-bottom:0.75rem">${notFound ? '🔍' : '⚠️'}</div>
        <div style="font-weight:700;color:#f87171;margin-bottom:0.375rem">${notFound ? 'Order Not Found' : 'Lookup Failed'}</div>
        <div style="font-size:0.8125rem;color:rgba(240,240,248,0.45)">${notFound ? 'No order found with ID <strong style="color:#fff;font-family:monospace">' + orderId + '</strong>. Check the ID and try again.' : e.message}</div>
      </div>`;
    result.style.display = 'block';
  } finally {
    btn.disabled    = false;
    btn.textContent = '🔍 Track';
  }
}

/* ════════════════════════════════════════════════
   PROMO CODES
════════════════════════════════════════════════ */
async function glsRedeemPromo() {
  const input = document.getElementById('promo-input');
  const code = (input.value || '').trim().toUpperCase();
  const result = document.getElementById('promo-result');

  if (!code) { glsToast('Enter a promo code', 'error'); return; }
  result.style.display = 'none';

  try {
    const data = await glsApiJson('/api/earn/promo', 'POST', { code });
    result.textContent = '🎉 ' + data.message;
    result.className = 'promo-result success';
    result.style.display = 'block';
    input.value = '';
    glsToast('+' + data.reward + ' coins added!', 'success');
    await Promise.all([glsLoadUser(), glsLoadActivity()]);
    glsLoadPromoHistory();
  } catch (e) {
    result.textContent = '❌ ' + e.message;
    result.className = 'promo-result error';
    result.style.display = 'block';
  }
}

async function glsLoadPromoHistory() {
  const hist = document.getElementById('promo-history');
  if (!hist) return;
  try {
    const wallet = await glsApiJson('/api/earn/wallet');
    const promos = (wallet || []).filter(t => t.source && t.source.startsWith('promo_'));
    if (!promos.length) {
      hist.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🏷️</div>No promo codes redeemed yet.</div>';
      return;
    }
    hist.innerHTML = '<div class="activity-feed">' + promos.map(t => `
      <div class="activity-item">
        <div class="activity-icon earn">🏷️</div>
        <div class="activity-text">
          <div class="activity-source">Code: ${(t.source || '').replace('promo_', '')}</div>
          <div class="activity-time">${glsTimeAgo(t.created_at)}</div>
        </div>
        <div class="activity-amount pos">+${t.amount} 🪙</div>
      </div>
    `).join('') + '</div>';
  } catch (e) {
    hist.innerHTML = '<div class="empty-state"><div class="empty-state-icon">⚠️</div>Failed to load history.</div>';
  }
}

/* ════════════════════════════════════════════════
   OFFERWALL
════════════════════════════════════════════════ */

/*
 * glsOpenOfferwall — async.
 *
 * CPX flow:
 *   1. Call GET /api/earn/providers/cpx (authenticated)
 *   2. Backend generates signed URL, logs launch to DB, returns URL
 *   3. Open URL in new tab
 *
 * All other providers:
 *   1. Build URL client-side (no secrets involved)
 *   2. Log click to server (non-blocking)
 *   3. Open in iframe modal or new tab
 */
async function glsOpenOfferwall(provider) {
  if (!glsUser)    { glsToast('Please log in first', 'error'); return; }
  if (!glsSession) { glsToast('Session expired — please log in again', 'error'); glsShowOverlay(); return; }

  const cfg = GLS_OFFERWALLS[provider];
  if (!cfg) return;

  /* ── CPX: backend generates the signed URL ── */
  if (cfg.backendUrl) {
    /* Open blank tab SYNCHRONOUSLY inside the user gesture so browsers
       do not block the popup. We set the real URL after the fetch. */
    const win = window.open('', '_blank', 'noopener,noreferrer');
    if (!win) {
      glsToast('⚠️ Pop-up was blocked. Allow pop-ups for this site and try again.', 'error');
      return;
    }

    glsToast('⏳ Loading surveys…', 'info');

    let cpxData;
    try {
      cpxData = await glsApiJson(cfg.backendUrl);
    } catch (e) {
      console.error('[GLS] CPX provider fetch failed:', e.message);
      win.close();
      glsToast('Failed to load CPX surveys: ' + (e.message || 'try again'), 'error');
      return;
    }

    const url = cpxData && cpxData.url;
    if (!url) {
      win.close();
      glsToast('CPX is not configured yet. Check back soon!', 'info');
      return;
    }

    console.log(
      `[GLS] Opening CPX offerwall` +
      ` user=${glsUser.id} app_id=${cpxData.app_id}` +
      ` hash_signed=${cpxData.hash_signed} req=${cpxData.request_id}`
    );

    win.location.href = url;
    glsToast('✅ Surveys opened — come back here and tap Refresh Coins when done!', 'info');
    return;
  }

  /* ── Other providers: build URL client-side ── */
  let url;
  try {
    url = cfg.buildUrl(glsUser);
  } catch (e) {
    glsToast('Failed to build offerwall URL', 'error');
    return;
  }

  if (!url) {
    glsToast('This offerwall is not configured yet. Check back soon!', 'info');
    return;
  }

  /* Log click to server (non-blocking — never fail the open on log failure) */
  glsApiFetch('/api/earn/offerwall-click', 'POST', {
    provider,
    url,
    device: navigator.userAgent,
  }).catch(() => {});

  console.log(`[GLS] Opening ${provider} offerwall — user=${glsUser.id} url=${url}`);

  /* ── newTab providers open in a new tab (iframes blocked) ── */
  if (cfg.newTab) {
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      glsToast('⚠️ Pop-up was blocked. Allow pop-ups for this site and try again.', 'error');
      return;
    }
    glsToast('✅ Surveys opened — come back here and tap Refresh Coins when done!', 'info');
    return;
  }

  /* ── Other providers load inside modal iframe ── */
  const modal   = document.getElementById('offerwall-modal');
  const iframe  = document.getElementById('offerwall-iframe');
  const spinner = document.getElementById('offerwall-loading');

  document.getElementById('offerwall-modal-title').textContent = '🎯 ' + cfg.name;

  if (spinner) spinner.style.display = 'flex';
  iframe.style.opacity = '0';
  iframe.src = 'about:blank';

  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';

  iframe.onload = function () {
    if (iframe.src === 'about:blank') return;
    if (spinner) spinner.style.display = 'none';
    iframe.style.opacity = '1';
    iframe.style.transition = 'opacity 0.3s ease';
  };
  iframe.onerror = function () {
    if (spinner) spinner.style.display = 'none';
    iframe.style.opacity = '1';
  };

  setTimeout(() => { iframe.src = url; }, 50);
}

function glsCloseOfferwallBtn() {
  const modal  = document.getElementById('offerwall-modal');
  const iframe = document.getElementById('offerwall-iframe');
  const spinner = document.getElementById('offerwall-loading');

  modal.style.display = 'none';
  iframe.src = 'about:blank';
  iframe.style.opacity = '0';
  if (spinner) spinner.style.display = 'none';
  document.body.style.overflow = '';

  glsRefreshCoins();
}

function glsCloseOfferwall(e) {
  if (e.target === document.getElementById('offerwall-modal')) {
    glsCloseOfferwallBtn();
  }
}

/* ════════════════════════════════════════════════
   REFERRAL HELPERS
════════════════════════════════════════════════ */
function glsCopyRef() {
  if (!glsUser || !glsUser.referral_code) { glsToast('Sign in to get your referral link', 'error'); return; }
  const link = location.origin + '/free.html?ref=' + glsUser.referral_code;
  navigator.clipboard.writeText(link).then(() => {
    glsToast('✅ Referral link copied!', 'success');
  }).catch(() => {
    glsToast(link, 'info');
  });
}

function glsShareRef(platform) {
  if (!glsUser || !glsUser.referral_code) return;
  const link = location.origin + '/free.html?ref=' + glsUser.referral_code;
  const msg = encodeURIComponent('🚀 Join GrowthLab Studio and earn free Instagram followers!\n' + link);
  const urls = {
    whatsapp: 'https://wa.me/?text=' + msg,
    telegram: 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('🚀 Earn free Instagram followers on GrowthLab Studio!'),
  };
  if (urls[platform]) window.open(urls[platform], '_blank', 'noopener');
}

/* ════════════════════════════════════════════════
   UI HELPERS
════════════════════════════════════════════════ */
function glsShowOverlay() {
  _dom.authOverlay.style.display = 'flex';
  _dom.dashboard.style.display   = 'none';
}

function glsHideOverlay() {
  _dom.authOverlay.style.display = 'none';
  _dom.dashboard.style.display   = 'block';
}

function glsShowConfigWarning() {
  const card = document.querySelector('.login-card');
  if (!card) return;
  const warn = document.createElement('div');
  warn.style.cssText = 'margin-top:1rem;padding:0.875rem 1rem;background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.2);border-radius:0.75rem;font-size:0.8125rem;color:#f87171;line-height:1.6';
  warn.innerHTML = '⚠️ <strong>Setup required:</strong> Add <code style="background:rgba(255,255,255,0.1);padding:0.1em 0.3em;border-radius:3px">SUPABASE_ANON_KEY</code> to environment variables and enable Google OAuth in Supabase to activate login.';
  card.appendChild(warn);
}

function glsScrollTo(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function glsToast(msg, type = 'info') {
  const t = document.getElementById('earn-toast');
  if (!t) return;
  t.textContent = msg;
  t.className = 'earn-toast ' + type + ' show';
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 3500);
}

function glsInitTabs() {
  const btns     = document.querySelectorAll('.earn-tab-btn');
  const contents = document.querySelectorAll('.earn-tab-content');

  btns.forEach(btn => {
    /* passive:true — tells browser this listener won't call preventDefault,
       so it can start scrolling immediately without waiting for JS */
    btn.addEventListener('click', () => {
      const tab = btn.dataset.tab;
      btns.forEach(b => b.classList.remove('active'));
      contents.forEach(c => c.classList.remove('active'));
      btn.classList.add('active');
      const content = $('tab-' + tab);
      if (content) content.classList.add('active');

      /* Lazy load: only fetch data the first time a tab is opened */
      if (tab === 'activity' && !_tabLoaded.activity) {
        _tabLoaded.activity = true;
        glsLoadActivity();
      }
      if (tab === 'referral' && !_tabLoaded.referral) {
        _tabLoaded.referral = true;
        glsLoadReferrals();
      }
      if (tab === 'orders' && !_tabLoaded.orders) {
        _tabLoaded.orders = true;
        glsLoadOrders();
      }
      if (tab === 'promo' && !_tabLoaded.promo) {
        _tabLoaded.promo = true;
        glsLoadPromoHistory();
      }
    }, { passive: true });
  });
}

function glsFormatSource(source) {
  if (!source) return 'Transaction';
  const map = {
    'signup_bonus':   '🎉 Signup Bonus',
    'referral_bonus': '👥 Referral Bonus',
  };
  if (map[source]) return map[source];
  if (source.startsWith('offerwall_')) return '🎯 Offer: ' + source.replace('offerwall_', '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  if (source.startsWith('promo_'))    return '🏷️ Promo: ' + source.replace('promo_', '');
  if (source.startsWith('redeem_'))   return '🎁 Redeemed: ' + source.replace('redeem_', '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  return source.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function glsTimeAgo(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1)   return 'just now';
  if (mins < 60)  return mins + 'm ago';
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)   return hrs + 'h ago';
  const days = Math.floor(hrs / 24);
  if (days < 30)  return days + 'd ago';
  return new Date(iso).toLocaleDateString();
}

/* ── Boot ── */
document.addEventListener('DOMContentLoaded', glsInit);
