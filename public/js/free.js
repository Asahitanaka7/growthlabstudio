/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio — Earn Platform (free.js)
   Production-ready. All coin operations via server API.
   Mobile-optimised: passive listeners, debounce, rAF,
   cached DOM refs, lazy tab loads.
═══════════════════════════════════════════════════════════ */

/* ── State ── */
let glsSupabase = null;
let glsSession  = null;
let glsUser     = null;   // earn_users row
let glsRefCode  = null;   // referral code from URL (?ref=)
let glsRedeemSelected = null;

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

const GLS_OFFERWALLS = {
  cpx: {
    name: 'CPX Research',
    newTab: true, /* CPX blocks iframes — always open in new tab */
    buildUrl: (user) => {
      const appId    = _offerCfg.cpx.app_id || '33931';
      const uid      = encodeURIComponent(user.id);
      const username = encodeURIComponent(user.name  || user.email || 'user');
      const email    = encodeURIComponent(user.email || '');
      /* output_method=desktop forces desktop layout on mobile too */
      return `https://offers.cpx-research.com/index.php?app_id=${appId}&ext_user_id=${uid}&username=${username}&email=${email}&output_method=desktop`;
    },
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

  // Load Supabase config AND offerwall IDs from server in parallel
  let cfg = { supabaseUrl: '', supabaseAnonKey: '' };
  try {
    const [cfgRes, owRes] = await Promise.all([
      fetch('/api/earn/config'),
      fetch('/api/earn/offerwall-config'),
    ]);
    if (cfgRes.ok) cfg = await cfgRes.json();
    if (owRes.ok)  _offerCfg = await owRes.json();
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
    const statEl = document.getElementById('stat-orders');
    if (statEl) statEl.textContent = data.length;
    if (!data.length) {
      list.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📋</div>No orders yet. Redeem coins for Instagram growth below!</div>';
      return;
    }
    list.innerHTML = '<div class="orders-list">' + data.map(o => {
      const st = (o.status || 'pending').toLowerCase();
      return `<div class="order-item">
        <div>
          <div class="order-id">${o.order_id}</div>
          <div class="order-service">${o.service} × ${o.quantity} → @${o.username}</div>
        </div>
        <div class="order-cost">${o.coins_spent} 🪙</div>
        <div class="order-status-badge status-${st}">${o.status}</div>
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
  glsRedeemSelected = GLS_REDEEM_CATALOG.find(i => i.id === id);
  if (!glsRedeemSelected) return;

  document.querySelectorAll('.redeem-card').forEach(c => c.classList.remove('selected'));
  const el = document.getElementById('rc-' + id);
  if (el) el.classList.add('selected');

  document.getElementById('redeem-form-icon').textContent = glsRedeemSelected.icon;
  document.getElementById('redeem-form-title').textContent = 'Redeem: ' + glsRedeemSelected.name;
  document.getElementById('redeem-cost-display').textContent = glsRedeemSelected.coins + ' coins';
  document.getElementById('redeem-username').value = '';

  const form = document.getElementById('redeem-form');
  form.classList.add('visible');
  setTimeout(() => form.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
}

function glsCloseRedeem() {
  glsRedeemSelected = null;
  const form = document.getElementById('redeem-form');
  if (form) form.classList.remove('visible');
  document.querySelectorAll('.redeem-card').forEach(c => c.classList.remove('selected'));
}

async function glsConfirmRedeem() {
  if (!glsRedeemSelected) return;
  const username = (document.getElementById('redeem-username').value || '').trim().replace(/^@/, '');
  if (!username) { glsToast('Please enter your Instagram username', 'error'); return; }

  const coins = glsUser ? (glsUser.coins || 0) : 0;
  if (coins < glsRedeemSelected.coins) {
    glsToast(`Need ${glsRedeemSelected.coins} coins — you have ${coins}.`, 'error');
    return;
  }

  const btn = document.getElementById('btn-confirm-redeem');
  btn.disabled = true; btn.textContent = 'Processing…';

  try {
    const data = await glsApiJson('/api/earn/redeem', 'POST', {
      service:     glsRedeemSelected.service,
      quantity:    glsRedeemSelected.qty,
      coins_spent: glsRedeemSelected.coins,
      username,
    });

    glsToast(`✅ Order ${data.orderId} placed! Processed within 24h.`, 'success');
    glsCloseRedeem();
    await Promise.all([glsLoadUser(), glsLoadOrders(), glsLoadActivity()]);
  } catch (e) {
    glsToast(e.message || 'Redemption failed', 'error');
  } finally {
    btn.disabled = false; btn.textContent = 'Confirm Redemption';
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

function glsOpenOfferwall(provider) {
  if (!glsUser)    { glsToast('Please log in first', 'error'); return; }
  if (!glsSession) { glsToast('Session expired — please log in again', 'error'); glsShowOverlay(); return; }

  const cfg = GLS_OFFERWALLS[provider];
  if (!cfg) return;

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

  /* ── Server-side click tracking ── */
  /* Log before opening so we always capture the click even if the tab is closed */
  glsApiFetch('/api/earn/offerwall-click', 'POST', {
    provider,
    url,
    device: navigator.userAgent,
  }).catch(() => { /* non-blocking — never fail the open */ });

  console.log(`[GLS] Opening ${provider} offerwall — user=${glsUser.id} url=${url}`);

  /* ── CPX and any newTab provider opens in new tab (iframes blocked) ── */
  if (cfg.newTab) {
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      /* Pop-up blocked — tell user to allow */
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
