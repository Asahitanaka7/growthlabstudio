/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio X — Free Coins System (free.js) v2
   Task/Coin/Earn frontend logic — enhanced with gamification
═══════════════════════════════════════════════════════════ */

'use strict';

/* ── State ─────────────────────────────────────────────── */
const FREE = {
  coins: 0,
  streak: 0,
  lastStreak: null,
  refCount: 0,
  refCode: '',
  completedTasks: new Set(),
  promoHistory: [],
  adCount: 0,
  adCoinsToday: 0,
  redeemTarget: null,
  activityLog: [],
  totalEarned: 0,
};

/* ── Active promo codes ─────────────────────────────────── */
const PROMO_CODES = {
  'LAUNCH2025':  { coins: 100, desc: 'New Launch Bonus',     uses: 1, max: 1 },
  'WELCOME50':   { coins: 50,  desc: 'Welcome Bonus',        uses: 1, max: 1 },
  'FREEGROWTH':  { coins: 75,  desc: 'Free Growth Promo',    uses: 1, max: 1 },
  'GROWTHLABX':  { coins: 150, desc: 'GrowthLab X Special',  uses: 1, max: 1 },
  'INSTAGRAM25': { coins: 25,  desc: 'Instagram Task Bonus', uses: 1, max: 1 },
  'EARNER100':   { coins: 100, desc: 'Power Earner Bonus',   uses: 1, max: 1 },
};

/* ── Daily tasks config ─────────────────────────────────── */
const DAILY_TASKS = [
  { id: 'daily_visit',  icon: '📅', title: 'Daily Check-in',    sub: 'Visit the site every day',            coins: 10,  action: 'Claim',     type: 'instant' },
  { id: 'daily_share',  icon: '📤', title: 'Share the Page',    sub: 'Share our page anywhere',             coins: 25,  action: 'Done',      type: 'trust'   },
  { id: 'daily_track',  icon: '🔍', title: 'Track an Order',    sub: 'Visit the Track Order page',          coins: 15,  action: 'Visit',     type: 'link',   href: 'track-order.html' },
  { id: 'daily_calc',   icon: '🧮', title: 'Use Calculator',    sub: 'Try the pricing calculator',          coins: 10,  action: 'Calculate', type: 'link',   href: 'index.html#calculator' },
  { id: 'daily_review', icon: '⭐', title: 'Leave a Review',    sub: 'Rate us on Google or Instagram',      coins: 50,  action: 'Review',    type: 'trust'   },
  { id: 'daily_free',   icon: '🎯', title: 'Explore Earn Page', sub: 'Browse all earn sections once',       coins: 5,   action: 'Done',      type: 'instant' },
];

const SOCIAL_TASKS = [
  { id: 'social_follow_ig',  icon: '📸', title: 'Follow on Instagram',   sub: 'Follow @growthlabstudio on Instagram',   coins: 75,  action: 'Follow', href: 'https://instagram.com/growthlabstudio' },
  { id: 'social_follow_tg',  icon: '✈️', title: 'Join Telegram Channel', sub: 'Join our official Telegram channel',     coins: 50,  action: 'Join',   href: 'https://t.me/growthlabstudio' },
  { id: 'social_story',      icon: '📖', title: 'Post an IG Story',      sub: 'Mention @growthlabstudio in your story', coins: 100, action: 'Done',   type: 'trust' },
  { id: 'social_post',       icon: '🖼️', title: 'Tag in a Post',         sub: 'Tag us in a public Instagram post',     coins: 150, action: 'Done',   type: 'trust' },
  { id: 'social_wa_status',  icon: '💬', title: 'WhatsApp Status',       sub: 'Share our link as your WhatsApp status', coins: 40,  action: 'Done',   type: 'trust' },
  { id: 'social_tweet',      icon: '🐦', title: 'Tweet About Us',        sub: 'Post a tweet mentioning GrowthLab',     coins: 60,  action: 'Done',   type: 'trust' },
];

const UPLOAD_TASKS = [
  { id: 'upload_screenshot', icon: '📸', title: 'Share Screenshot Proof',    sub: 'Upload screenshot of your Instagram growth',   coins: 200, action: 'Upload', type: 'upload' },
  { id: 'upload_review_ss',  icon: '🌟', title: 'Google Review Screenshot',  sub: 'Screenshot of your 5-star Google review',     coins: 150, action: 'Upload', type: 'upload' },
];

const VIDEO_TASKS = [
  { id: 'video_intro',  emoji: '📱', title: 'How Instagram Algorithm Works', sub: '5 min read', duration: '5 min',  coins: 20 },
  { id: 'video_tips',   emoji: '💡', title: 'Top 10 Growth Tips for 2025',  sub: '8 min read', duration: '8 min',  coins: 30 },
  { id: 'video_reels',  emoji: '🎬', title: 'Reels Strategy That Works',    sub: '6 min read', duration: '6 min',  coins: 25 },
  { id: 'video_engage', emoji: '🔥', title: 'Boost Engagement Rate Fast',   sub: '4 min read', duration: '4 min',  coins: 15 },
  { id: 'video_bio',    emoji: '✍️', title: 'Write the Perfect Bio',        sub: '3 min read', duration: '3 min',  coins: 10 },
];

const OFFER_WALL = [
  { id: 'offer_order_followers', icon: '👥', name: 'Buy Followers',    cat: 'Order',  desc: 'Place an order for 100+ followers',       coins: 500, href: 'index.html#order' },
  { id: 'offer_order_likes',     icon: '❤️', name: 'Buy Likes',       cat: 'Order',  desc: 'Place a likes order and earn big coins',   coins: 300, href: 'index.html#order' },
  { id: 'offer_order_comments',  icon: '💬', name: 'Buy Comments',    cat: 'Order',  desc: 'Order comments and get bonus coins',        coins: 350, href: 'index.html#order' },
  { id: 'offer_survey',          icon: '📋', name: 'Take a Survey',   cat: 'Survey', desc: 'Complete a 2-min survey for bonus coins',  coins: 50,  href: '#', type: 'trust' },
  { id: 'offer_feedback',        icon: '✍️', name: 'Send Feedback',   cat: 'Task',   desc: 'Send us feedback via WhatsApp',            coins: 75,  href: 'https://wa.me/919311723941' },
  { id: 'offer_bookmark',        icon: '🔖', name: 'Bookmark Site',   cat: 'Task',   desc: 'Bookmark GrowthLab Studio in your browser', coins: 20, href: '#', type: 'trust' },
];

const REDEEM_OPTIONS = [
  { id: 'redeem_100_followers',  icon: '👥', title: '100 Followers',   cost: 500,   value: 'Followers 100'  },
  { id: 'redeem_50_likes',       icon: '❤️', title: '50 Likes',       cost: 250,   value: 'Likes 50'       },
  { id: 'redeem_50_followers',   icon: '👤', title: '50 Followers',   cost: 275,   value: 'Followers 50'   },
  { id: 'redeem_100_likes',      icon: '💖', title: '100 Likes',      cost: 475,   value: 'Likes 100'      },
  { id: 'redeem_200_followers',  icon: '🚀', title: '200 Followers',  cost: 950,   value: 'Followers 200'  },
  { id: 'redeem_25_comments',    icon: '💬', title: '25 Comments',    cost: 300,   value: 'Comments 25'    },
];

/* ── Storage helpers ────────────────────────────────────── */
const STORAGE_KEY = 'glsx_free_v2';

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    FREE.coins          = saved.coins          || 0;
    FREE.streak         = saved.streak         || 0;
    FREE.lastStreak     = saved.lastStreak      || null;
    FREE.refCount       = saved.refCount        || 0;
    FREE.refCode        = saved.refCode         || generateRefCode();
    FREE.completedTasks = new Set(saved.completedTasks || []);
    FREE.promoHistory   = saved.promoHistory    || [];
    FREE.adCount        = saved.adCount         || 0;
    FREE.adCoinsToday   = saved.adCoinsToday    || 0;
    FREE.activityLog    = saved.activityLog     || [];
    FREE.totalEarned    = saved.totalEarned     || FREE.coins;
    const today = new Date().toDateString();
    if (saved.adDate !== today) { FREE.adCount = 0; FREE.adCoinsToday = 0; }
  } catch(e) {
    FREE.refCode = generateRefCode();
  }
}

function saveState() {
  try {
    const today = new Date().toDateString();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      coins:          FREE.coins,
      streak:         FREE.streak,
      lastStreak:     FREE.lastStreak,
      refCount:       FREE.refCount,
      refCode:        FREE.refCode,
      completedTasks: [...FREE.completedTasks],
      promoHistory:   FREE.promoHistory,
      adCount:        FREE.adCount,
      adCoinsToday:   FREE.adCoinsToday,
      adDate:         today,
      activityLog:    FREE.activityLog.slice(0, 50),
      totalEarned:    FREE.totalEarned,
    }));
  } catch(e) {}
}

function generateRefCode() {
  const code = 'GLS' + Math.random().toString(36).substr(2,6).toUpperCase();
  FREE.refCode = code;
  return code;
}

/* ── Coin helpers ───────────────────────────────────────── */
function addCoins(amount, reason) {
  FREE.coins += amount;
  FREE.totalEarned += amount;
  addActivity(`+${amount} coins — ${reason}`);
  updateWalletUI();
  showCoinToast(amount, reason);
  saveState();
}

function updateWalletUI() {
  const bal      = document.getElementById('wallet-balance');
  const navCoins = document.getElementById('nav-coins');
  const rupees   = document.getElementById('wallet-rupees');
  const fill     = document.getElementById('progress-fill');
  const pct      = document.getElementById('progress-pct');
  const msg      = document.getElementById('progress-msg');
  const badge    = document.getElementById('redeem-balance-badge');
  const streakBadge = document.getElementById('streak-badge');
  const streakSub   = document.getElementById('streak-sub');

  if (bal)      bal.textContent      = FREE.coins.toLocaleString('en-IN');
  if (navCoins) navCoins.textContent  = FREE.coins.toLocaleString('en-IN');
  if (rupees)   rupees.textContent    = 'Rs.' + Math.floor(FREE.coins / 10);
  if (badge)    badge.textContent     = FREE.coins.toLocaleString('en-IN') + ' coins available';

  const nextMilestone = Math.ceil((FREE.coins + 1) / 500) * 500;
  const prevMilestone = nextMilestone - 500;
  const progress = Math.min(100, Math.round(((FREE.coins - prevMilestone) / 500) * 100));
  if (fill) fill.style.width  = progress + '%';
  if (pct)  pct.textContent   = progress + '%';
  if (msg)  msg.textContent   = (nextMilestone - FREE.coins) + ' more coins to unlock next reward!';

  if (streakBadge) streakBadge.textContent = '🔥 ' + FREE.streak + '-Day Streak';
  if (streakSub) {
    const bonus = FREE.streak >= 7 ? ' +50% bonus active!' : (FREE.streak >= 3 ? ' Keep it up!' : '');
    streakSub.textContent = 'Complete tasks daily to keep your streak!' + bonus;
  }
}

/* ── Streak check ───────────────────────────────────────── */
function checkStreak() {
  const today     = new Date().toDateString();
  const yesterday = new Date(Date.now() - 86400000).toDateString();
  if (FREE.lastStreak === today) return;
  if (FREE.lastStreak === yesterday) {
    FREE.streak++;
    const bonus = FREE.streak >= 7 ? 50 : FREE.streak >= 3 ? 20 : 5;
    addCoins(bonus, `Streak bonus day ${FREE.streak} 🔥`);
  } else if (!FREE.lastStreak) {
    FREE.streak = 1;
    addCoins(5, 'First day streak! 🎉');
  } else {
    FREE.streak = 1;
    showToast('Streak reset!', 'Your daily streak was reset. Start fresh today!', 'orange');
  }
  FREE.lastStreak = today;
  saveState();
}

/* ── Referral check ─────────────────────────────────────── */
function checkReferral() {
  const params = new URLSearchParams(window.location.search);
  const ref    = params.get('ref');
  if (!ref || ref === FREE.refCode) return;
  if (!FREE.completedTasks.has('ref_signup_bonus')) {
    FREE.completedTasks.add('ref_signup_bonus');
    addCoins(25, 'Joined via referral 🎉');
  }
}

/* ── Task rendering ─────────────────────────────────────── */
function renderTaskCards(tasks, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';
  tasks.forEach(task => {
    const done = FREE.completedTasks.has(task.id);
    const card = document.createElement('div');
    card.className = 'task-card glass-card' + (done ? ' done' : '');
    if (done) {
      card.style.cssText = 'opacity:.55;cursor:default;border-color:rgba(5,150,105,.2);background:rgba(5,150,105,.03)';
    }
    card.innerHTML = `
      <div class="task-card-icon">${task.icon}</div>
      <div class="task-card-body">
        <div class="task-card-title">${task.title}</div>
        <div class="task-card-sub">${task.sub}</div>
      </div>
      <div class="task-card-reward">
        <div class="task-card-coins">🪙 ${task.coins}</div>
        <div class="task-card-action">${done ? '✅ Done' : task.action}</div>
      </div>
    `;
    if (!done) {
      card.style.cursor = 'pointer';
      card.addEventListener('click', () => handleTask(task, card));
    }
    container.appendChild(card);
  });
}

function renderUploadTasks(tasks, containerId) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';
  tasks.forEach(task => {
    const done = FREE.completedTasks.has(task.id);
    const card = document.createElement('div');
    card.className = 'task-card glass-card' + (done ? ' done' : '');
    if (done) card.style.cssText = 'opacity:.55;cursor:default';
    card.innerHTML = `
      <div class="task-card-icon">${task.icon}</div>
      <div class="task-card-body">
        <div class="task-card-title">${task.title}</div>
        <div class="task-card-sub">${task.sub}</div>
      </div>
      <div class="task-card-reward">
        <div class="task-card-coins">🪙 ${task.coins}</div>
        <div class="task-card-action">${done ? '✅ Verified' : '📎 Upload'}</div>
      </div>
    `;
    if (!done) {
      card.style.cursor = 'pointer';
      card.addEventListener('click', () => {
        showToast('📸 Upload', 'Send your screenshot to us on WhatsApp for manual verification!', 'purple');
        setTimeout(() => {
          window.open('https://wa.me/919311723941?text=' + encodeURIComponent('Hi! I want to submit a screenshot for task: ' + task.title + ' to earn coins on GrowthLab Studio.'), '_blank');
        }, 500);
      });
    }
    container.appendChild(card);
  });
}

function renderVideoTasks() {
  const container = document.getElementById('video-tasks-container');
  if (!container) return;
  container.innerHTML = '';
  VIDEO_TASKS.forEach(task => {
    const done = FREE.completedTasks.has(task.id);
    const card = document.createElement('div');
    card.className = 'video-card glass-card';
    if (done) card.style.cssText = 'opacity:.55;cursor:default';
    card.innerHTML = `
      <div class="video-card-thumb">${task.emoji}</div>
      <div class="video-card-body">
        <div class="video-card-title">${task.title}</div>
        <div class="video-card-meta"><span>${task.duration}</span> • <span>${done ? 'Completed ✅' : 'Read to earn'}</span></div>
        <div class="video-card-progress"><div class="video-card-progress-fill" style="width:${done ? '100' : '0'}%"></div></div>
      </div>
      <div class="task-card-reward">
        <div class="task-card-coins">🪙 ${task.coins}</div>
        <div class="task-card-action">${done ? '✅ Done' : '▶ Read'}</div>
      </div>
    `;
    if (!done) {
      card.style.cursor = 'pointer';
      card.addEventListener('click', () => {
        const fill      = card.querySelector('.video-card-progress-fill');
        const actionEl  = card.querySelector('.task-card-action');
        const metaEl    = card.querySelector('.video-card-meta span:last-child');
        let w = 0;
        actionEl.textContent = '⏳ Reading...';
        if (metaEl) metaEl.textContent = 'Loading...';
        card.style.cursor = 'default';
        const iv = setInterval(() => {
          w += 1.2;
          if (fill) fill.style.width = Math.min(w, 100) + '%';
          if (metaEl) metaEl.textContent = Math.round(Math.min(w, 100)) + '% read';
          if (w >= 100) {
            clearInterval(iv);
            FREE.completedTasks.add(task.id);
            addCoins(task.coins, 'Read: ' + task.title);
            card.style.opacity = '.55';
            actionEl.textContent = '✅ Done';
            if (metaEl) metaEl.textContent = 'Completed ✅';
            saveState();
          }
        }, 80);
      });
    }
    container.appendChild(card);
  });
}

function renderOfferWall() {
  const container = document.getElementById('offerwall-container');
  if (!container) return;
  container.innerHTML = '';
  OFFER_WALL.forEach(offer => {
    const done = FREE.completedTasks.has(offer.id);
    const card = document.createElement('div');
    card.className = 'offerwall-card glass-card';
    card.innerHTML = `
      <div class="offerwall-card-header">
        <div class="offerwall-card-icon">${offer.icon}</div>
        <div><div class="offerwall-card-name">${offer.name}</div><div class="offerwall-card-cat">${offer.cat}</div></div>
      </div>
      <div class="offerwall-card-reward">🪙 ${offer.coins.toLocaleString()} coins</div>
      <div class="offerwall-card-desc">${offer.desc}</div>
      <button class="offerwall-card-btn" ${done ? 'disabled' : ''}>${done ? '✅ Completed' : 'Complete Offer →'}</button>
    `;
    if (!done) {
      card.querySelector('button').addEventListener('click', () => {
        if (offer.type === 'trust') {
          FREE.completedTasks.add(offer.id);
          addCoins(offer.coins, 'Offer: ' + offer.name);
          showToast('🎁 Offer Complete!', 'You earned ' + offer.coins + ' coins!', 'green');
          renderOfferWall();
          saveState();
        } else {
          window.open(offer.href, '_blank');
          setTimeout(() => {
            FREE.completedTasks.add(offer.id);
            addCoins(offer.coins, 'Offer: ' + offer.name);
            renderOfferWall();
            saveState();
          }, 2000);
        }
      });
    }
    container.appendChild(card);
  });
}

function renderRedeemOptions() {
  const container = document.getElementById('redeem-options');
  if (!container) return;
  container.innerHTML = '';
  REDEEM_OPTIONS.forEach(opt => {
    const canAfford = FREE.coins >= opt.cost;
    const div = document.createElement('div');
    div.style.cssText = `padding:1.375rem;border-radius:1.125rem;border:1.5px solid ${canAfford ? 'rgba(124,58,237,.35)' : 'rgba(255,255,255,.07)'};background:${canAfford ? 'rgba(124,58,237,.08)' : 'rgba(255,255,255,.02)'};cursor:${canAfford ? 'pointer' : 'not-allowed'};transition:all .25s;text-align:center;position:relative;overflow:hidden`;
    if (canAfford) {
      div.innerHTML += `<div style="position:absolute;top:0;left:0;right:0;height:2px;background:linear-gradient(90deg,transparent,rgba(124,58,237,.6),transparent)"></div>`;
    }
    div.innerHTML += `
      <div style="font-size:2.25rem;margin-bottom:.625rem">${opt.icon}</div>
      <div style="font-size:.9375rem;font-weight:800;margin-bottom:.375rem;letter-spacing:-.02em">${opt.title}</div>
      <div style="font-size:.8125rem;color:rgba(224,220,255,.5);margin-bottom:1rem">🪙 ${opt.cost.toLocaleString()} coins</div>
      <div style="padding:.5rem .875rem;border-radius:.625rem;font-size:.8125rem;font-weight:700;${canAfford ? 'background:rgba(124,58,237,.2);color:#a78bfa;border:1px solid rgba(124,58,237,.35)' : 'background:rgba(255,255,255,.04);color:rgba(255,255,255,.25);border:1px solid rgba(255,255,255,.07)'}">
        ${canAfford ? '✨ Redeem Now' : 'Need ' + (opt.cost - FREE.coins).toLocaleString() + ' more'}
      </div>
    `;
    if (canAfford) {
      div.addEventListener('mouseenter', () => { div.style.transform = 'translateY(-4px)'; div.style.boxShadow = '0 12px 32px rgba(124,58,237,.25)'; });
      div.addEventListener('mouseleave', () => { div.style.transform = ''; div.style.boxShadow = ''; });
      div.addEventListener('click', () => openRedeemForm(opt));
    }
    container.appendChild(div);
  });
}

function renderPromoList() {
  const container = document.getElementById('promo-list');
  if (!container) return;
  const used = new Set(FREE.promoHistory.map(h => h.code));
  container.innerHTML = '';
  Object.entries(PROMO_CODES).forEach(([code, info]) => {
    const isUsed = used.has(code);
    const div = document.createElement('div');
    div.style.cssText = `display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:1rem 1.125rem;background:rgba(255,255,255,.025);border:1px solid rgba(255,255,255,.06);border-radius:.875rem;${isUsed ? 'opacity:.45' : ''}`;
    div.innerHTML = `
      <div>
        <div style="font-family:monospace;font-size:.9375rem;font-weight:800;color:#a78bfa;letter-spacing:.08em">${code}</div>
        <div style="font-size:.75rem;color:rgba(224,220,255,.45);margin-top:.15rem">${info.desc}</div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font-size:.9375rem;font-weight:800;color:#fbbf24">🪙 ${info.coins}</div>
        <div style="font-size:.7rem;margin-top:.125rem;color:${isUsed ? '#34d399' : 'rgba(224,220,255,.3)'};font-weight:700">${isUsed ? '✅ Used' : 'Available'}</div>
      </div>
    `;
    container.appendChild(div);
  });
}

function renderPromoHistory() {
  const container = document.getElementById('promo-history');
  if (!container) return;
  if (!FREE.promoHistory.length) {
    container.innerHTML = '<div style="font-size:.8125rem;color:rgba(224,220,255,.45);text-align:center;padding:1.5rem">No codes redeemed yet.</div>';
    return;
  }
  container.innerHTML = '';
  FREE.promoHistory.slice().reverse().forEach(h => {
    const div = document.createElement('div');
    div.style.cssText = 'display:flex;align-items:center;justify-content:space-between;padding:.625rem .875rem;background:rgba(255,255,255,.02);border:1px solid rgba(255,255,255,.05);border-radius:.625rem;margin-bottom:.375rem;font-size:.8125rem';
    div.innerHTML = `
      <span style="font-family:monospace;color:#a78bfa;font-weight:700">${h.code}</span>
      <span style="color:#34d399;font-weight:800">+${h.coins} coins</span>
    `;
    container.appendChild(div);
  });
}

function renderActivityLog() {
  const container = document.getElementById('activity-log');
  if (!container) return;
  if (!FREE.activityLog.length) {
    container.innerHTML = '<div style="font-size:.8125rem;color:rgba(224,220,255,.4);text-align:center;padding:2rem">No activity yet. Complete your first task!</div>';
    return;
  }
  container.innerHTML = '';
  FREE.activityLog.slice().reverse().forEach(item => {
    const div = document.createElement('div');
    div.style.cssText = 'display:flex;align-items:center;gap:.875rem;padding:.625rem .875rem;background:rgba(255,255,255,.02);border:1px solid rgba(255,255,255,.05);border-radius:.625rem;font-size:.8125rem;transition:all .2s';
    div.innerHTML = `
      <span style="color:#34d399;font-weight:800;flex-shrink:0;min-width:4.5rem">${item.coins > 0 ? '+' + item.coins : item.coins} 🪙</span>
      <span style="flex:1;color:rgba(224,220,255,.7)">${item.reason}</span>
      <span style="color:rgba(224,220,255,.3);flex-shrink:0;font-size:.7rem">${item.time}</span>
    `;
    container.appendChild(div);
  });
}

function renderReferralUI() {
  const refLink   = document.getElementById('ref-link');
  const refCount  = document.getElementById('ref-count');
  const refEarned = document.getElementById('ref-earned');
  const baseUrl   = window.location.origin + '/free.html';
  if (!FREE.refCode) FREE.refCode = generateRefCode();
  if (refLink)   refLink.textContent   = `${baseUrl}?ref=${FREE.refCode}`;
  if (refCount)  refCount.textContent  = FREE.refCount;
  if (refEarned) refEarned.textContent = (FREE.refCount * 200).toLocaleString('en-IN');
}

/* ── Task handlers ──────────────────────────────────────── */
function handleTask(task, card) {
  if (FREE.completedTasks.has(task.id)) return;
  if (task.type === 'link' && task.href) {
    window.open(task.href, '_blank');
    setTimeout(() => completeTask(task, card), 1500);
  } else {
    completeTask(task, card);
  }
}

function completeTask(task, card) {
  FREE.completedTasks.add(task.id);
  addCoins(task.coins, task.title);
  if (card) {
    card.style.opacity = '.55';
    card.style.cursor  = 'default';
    card.style.borderColor = 'rgba(5,150,105,.2)';
    card.style.background  = 'rgba(5,150,105,.03)';
    const action = card.querySelector('.task-card-action');
    if (action) action.textContent = '✅ Done';
  }
  saveState();
}

/* ── Activity log helper ─────────────────────────────────── */
function addActivity(text) {
  const now  = new Date();
  const time = now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  const match = text.match(/\+(\d+) coins — (.+)/);
  FREE.activityLog.push({
    coins:  match ? parseInt(match[1]) : 0,
    reason: match ? match[2] : text,
    time,
  });
  renderActivityLog();
}

/* ── Ad watching ────────────────────────────────────────── */
function watchAd() {
  if (FREE.adCount >= 20) {
    showToast('Limit reached', 'You\'ve reached the daily ad limit (20 ads). Come back tomorrow!', 'orange');
    return;
  }
  const btn         = document.getElementById('btn-watch-ad');
  const adContainer = document.getElementById('ad-container');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ Loading ad...'; }
  if (adContainer) {
    adContainer.innerHTML = '<div style="font-size:2rem;margin-bottom:.5rem">⏳</div><div style="font-weight:600">Loading your rewarded ad...</div>';
  }
  setTimeout(() => {
    if (adContainer) {
      adContainer.innerHTML = `
        <div style="font-size:2rem;margin-bottom:.875rem">🎬</div>
        <div style="font-size:.9375rem;font-weight:700;margin-bottom:.375rem">GrowthLab Studio X</div>
        <div style="font-size:.8125rem;color:rgba(224,220,255,.5);margin-bottom:1rem">Buy Instagram Followers at lowest price!</div>
        <div id="ad-countdown" style="font-size:2rem;font-weight:900;color:#a78bfa;font-variant-numeric:tabular-nums">5</div>
      `;
    }
    let count = 5;
    const timer = setInterval(() => {
      count--;
      const cd = document.getElementById('ad-countdown');
      if (cd) cd.textContent = count;
      if (count <= 0) {
        clearInterval(timer);
        FREE.adCount++;
        const earned = 15;
        FREE.adCoinsToday += earned;
        addCoins(earned, 'Rewarded ad watched 🎬');
        if (btn) { btn.disabled = false; btn.innerHTML = '<svg viewBox="0 0 24 24" style="width:16px;height:16px;stroke:#fff"><polygon points="5 3 19 12 5 21 5 3"/></svg>Watch Ad — Earn 15 Coins'; }
        if (adContainer) {
          adContainer.innerHTML = '<div style="font-size:2rem;margin-bottom:.5rem">✅</div><div style="font-weight:700;color:#34d399">+15 coins earned!</div>';
        }
        const adToday = document.getElementById('ad-coins-today');
        if (adToday) adToday.textContent = `Today: ${FREE.adCoinsToday}/${20 * 15} coins earned`;
        saveState();
      }
    }, 1000);
  }, 1500);
}

/* ── Promo code ─────────────────────────────────────────── */
function redeemPromoCode() {
  const input  = document.getElementById('promo-input');
  const result = document.getElementById('promo-result');
  if (!input || !result) return;
  const code = (input.value || '').trim().toUpperCase();
  if (!code) {
    result.style.display = 'block';
    result.className     = 'promo-result error';
    result.textContent   = '⚠ Please enter a promo code.';
    return;
  }
  const used = FREE.promoHistory.find(h => h.code === code);
  if (used) {
    result.style.display = 'block';
    result.className     = 'promo-result error';
    result.textContent   = '❌ You have already used this code.';
    return;
  }
  const promo = PROMO_CODES[code];
  if (!promo) {
    result.style.display = 'block';
    result.className     = 'promo-result error';
    result.textContent   = '❌ Invalid promo code. Check and try again.';
    return;
  }
  FREE.promoHistory.push({ code, coins: promo.coins, date: new Date().toISOString() });
  addCoins(promo.coins, 'Promo code: ' + code);
  result.style.display = 'block';
  result.className     = 'promo-result success';
  result.textContent   = `🎉 Code redeemed! +${promo.coins} coins — ${promo.desc}`;
  input.value = '';
  renderPromoList();
  renderPromoHistory();
  saveState();
}

/* ── Referral sharing ───────────────────────────────────── */
function copyReferralLink() {
  const baseUrl = window.location.origin + '/free.html';
  const link    = `${baseUrl}?ref=${FREE.refCode}`;
  navigator.clipboard.writeText(link).then(() => {
    showToast('✅ Copied!', 'Referral link copied to clipboard!', 'green');
  }).catch(() => {
    showToast('📋 Link', link, 'purple');
  });
}

function shareReferral(platform) {
  const baseUrl = window.location.origin + '/free.html';
  const link    = `${baseUrl}?ref=${FREE.refCode}`;
  const text    = `🚀 I'm using GrowthLab Studio for Instagram growth! Join me and get free coins: ${link}`;
  if (platform === 'whatsapp') {
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank');
  } else if (platform === 'telegram') {
    window.open('https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent('🚀 Join GrowthLab Studio and earn free Instagram growth!'), '_blank');
  }
}

function openReferral() {
  const modal = document.getElementById('referral-modal');
  if (modal) modal.classList.add('open');
}

/* ── Redeem flow ────────────────────────────────────────── */
function openRedeemForm(opt) {
  FREE.redeemTarget = opt;
  const box        = document.getElementById('redeem-form-box');
  const icon       = document.getElementById('redeem-form-icon');
  const title      = document.getElementById('redeem-form-title');
  const costVal    = document.getElementById('redeem-cost-value');
  const resultEl   = document.getElementById('redeem-result');
  if (!box) return;
  if (icon)    icon.textContent    = opt.icon;
  if (title)   title.textContent   = 'Redeem for ' + opt.title;
  if (costVal) costVal.textContent = opt.cost.toLocaleString() + ' coins';
  if (resultEl) { resultEl.style.display = 'none'; resultEl.textContent = ''; }
  box.style.display = 'block';
  box.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeRedeemForm() {
  const box = document.getElementById('redeem-form-box');
  if (box) box.style.display = 'none';
  FREE.redeemTarget = null;
}

function submitRedeem() {
  const opt      = FREE.redeemTarget;
  const username = (document.getElementById('redeem-username') || {}).value || '';
  const resultEl = document.getElementById('redeem-result');
  if (!opt) return;
  if (!username.trim()) {
    if (resultEl) { resultEl.style.display = 'block'; resultEl.style.cssText = 'display:block;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.2);color:#f87171;padding:.75rem;border-radius:.75rem;font-size:.8125rem;margin-top:.875rem'; resultEl.textContent = '⚠ Please enter your Instagram username.'; }
    return;
  }
  if (FREE.coins < opt.cost) {
    if (resultEl) { resultEl.style.display = 'block'; resultEl.style.cssText = 'display:block;background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.2);color:#f87171;padding:.75rem;border-radius:.75rem;font-size:.8125rem;margin-top:.875rem'; resultEl.textContent = '❌ Insufficient coins. You need ' + opt.cost.toLocaleString() + ' coins.'; }
    return;
  }
  FREE.coins -= opt.cost;
  addActivity(`-${opt.cost} coins — Redeemed: ${opt.title} for @${username}`);
  updateWalletUI();
  saveState();
  const waMsg = `Hi GrowthLab Studio!\n\nI'd like to redeem my coins:\n\n🪙 Coins Used: ${opt.cost}\n🎁 Reward: ${opt.title}\n📸 Instagram: @${username.replace(/^@/, '')}\n\nPlease process my free order. Thank you!`;
  window.open('https://wa.me/919311723941?text=' + encodeURIComponent(waMsg), '_blank');
  if (resultEl) { resultEl.style.display = 'block'; resultEl.style.cssText = 'display:block;background:rgba(16,185,129,.1);border:1px solid rgba(16,185,129,.2);color:#34d399;padding:.75rem;border-radius:.75rem;font-size:.8125rem;margin-top:.875rem'; resultEl.textContent = '🎉 Redemption request sent! Check WhatsApp to confirm your order.'; }
  renderRedeemOptions();
  setTimeout(closeRedeemForm, 4000);
}

/* ── Toast ───────────────────────────────────────────────── */
function showToast(title, sub, type) {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className = 'toast';
  const colors = { green: 'linear-gradient(135deg,#059669,#047857)', purple: 'linear-gradient(135deg,#7c3aed,#4f46e5)', orange: 'linear-gradient(135deg,#d97706,#b45309)', blue: 'linear-gradient(135deg,#2563eb,#1d4ed8)' };
  const avatars = { green: '✅', purple: '🪙', orange: '⚡', blue: 'ℹ️' };
  toast.innerHTML = `
    <div class="toast-avatar" style="background:${colors[type]||colors.purple};font-size:1rem">${avatars[type]||'🪙'}</div>
    <div class="toast-body">
      <div class="toast-title">${title}</div>
      <div class="toast-sub">${sub}</div>
    </div>
    <span class="toast-badge ${type==='green'?'green':type==='blue'?'blue':'purple'}">${type==='green'?'Earned':'Info'}</span>
  `;
  container.appendChild(toast);
  setTimeout(() => { toast.classList.add('removing'); setTimeout(() => toast.remove(), 300); }, 4000);
}

function showCoinToast(amount, reason) {
  showToast(`+${amount} coins earned! 🪙`, reason, 'green');
}

/* ── Tab switching ───────────────────────────────────────── */
function initTabs() {
  const tabs = document.querySelectorAll('.earn-nav-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      const target = tab.dataset.tab;
      document.querySelectorAll('.earn-tab-content').forEach(c => c.style.display = 'none');
      const panel = document.getElementById('tab-' + target);
      if (panel) panel.style.display = 'block';
    });
  });
}

/* ── Init ───────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  loadState();
  if (!FREE.refCode) FREE.refCode = generateRefCode();
  checkStreak();
  checkReferral();
  updateWalletUI();
  initTabs();
  renderTaskCards(DAILY_TASKS, 'daily-tasks-container');
  renderTaskCards(SOCIAL_TASKS, 'social-tasks-container');
  renderUploadTasks(UPLOAD_TASKS, 'upload-tasks-container');
  renderVideoTasks();
  renderOfferWall();
  renderRedeemOptions();
  renderPromoList();
  renderPromoHistory();
  renderActivityLog();
  renderReferralUI();

  /* Update ad counter display */
  const adToday = document.getElementById('ad-coins-today');
  if (adToday) adToday.textContent = `Today: ${FREE.adCoinsToday}/${20 * 15} coins earned`;

  /* Update daily reset badge */
  const resetBadge = document.getElementById('daily-reset-badge');
  if (resetBadge) {
    const now  = new Date();
    const next = new Date(now);
    next.setDate(next.getDate() + 1);
    next.setHours(0,0,0,0);
    const hoursLeft = Math.ceil((next - now) / 3600000);
    resetBadge.textContent = `Resets in ${hoursLeft}h`;
  }

  /* Referral modal close on backdrop */
  const modal = document.getElementById('referral-modal');
  if (modal) modal.addEventListener('click', e => { if (e.target === modal) modal.classList.remove('open'); });
});
