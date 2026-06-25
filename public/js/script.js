/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio — script.js  |  Pure Vanilla JS
═══════════════════════════════════════════════════════════ */

/* ── Config ─────────────────────────────────────────────── */
const CONFIG = {
  emailjs: { serviceId:'service_bfh6tsn', templateId:'template_eycv0hl', publicKey:'mUk3UkzByjigHxBo8' },
  upiId: 'dongaming9311@gmail.com',
  whatsapp: '919311723941',
  offerHours: 23,
};

const API_BASE = "";
let CALC_RATE = 1;        // followers per rupee at discounted price (e.g. 1 follower/₹1 after 50% OFF)
let GLOBAL_DISC_PCT = 50; // global discount % — updated from admin "Price of Followers"
let _SERVICES = [];      // all active services from backend
let _SELECTED_SVC = null; // currently selected service object in order form

/* Parse raw DB service row (description is a JSON string) */
function _parseSvcRow(r){
  let ex={};
  try{ex=JSON.parse(r.description||'{}');}catch{}
  return {
    id:       r.id,
    name:     r.name||'Service',
    price:    Number(r.price)||100,
    minQty:   Number(ex.minQty)||10,
    discount: Number(ex.discount)||0,
    desc:     ex.desc||'',
    active:   r.active!==false,
  };
}

/* SVG paths for service buttons by name */
const SVC_SVGS={
  followers:'<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  likes:    '<path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>',
  comments: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
  saves:    '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
  reposts:  '<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
  views:    '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
  shares:   '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>',
};
function _svcSvg(name){
  const k=(name||'').toLowerCase().trim();
  return SVC_SVGS[k]||SVC_SVGS.followers;
}

function loadPublicConfig(){
  fetch(`${API_BASE}/api/config`)
    .then(res => { if(!res.ok) throw new Error('config fetch failed'); return res.json(); })
    .then(cfg => {
      if(!cfg) return;
      if(cfg.whatsapp) CONFIG.whatsapp = cfg.whatsapp;
      if(cfg.upi) CONFIG.upiId = cfg.upi;

      // WhatsApp — update all links + display text
      if(cfg.whatsapp){
        document.querySelectorAll('a[href*="wa.me"]').forEach(a => {
          a.href = a.href.replace(/wa\.me\/\d+/, 'wa.me/' + cfg.whatsapp);
        });
        document.querySelectorAll('[data-whatsapp-display]').forEach(el => {
          const digits = cfg.whatsapp.replace(/^\+/, '');
          el.textContent = '+' + digits;
        });
      }

      // Instagram — update display text + link href
      if(cfg.instagram){
        document.querySelectorAll('[data-instagram]').forEach(el => {
          el.textContent = cfg.instagram;
        });
        document.querySelectorAll('[data-instagram-link]').forEach(a => {
          const handle = cfg.instagram.replace(/^@/, '');
          a.href = 'https://instagram.com/' + handle;
        });
      }

      // Telegram — update display text + link href
      if(cfg.telegram){
        document.querySelectorAll('[data-telegram]').forEach(el => {
          el.textContent = cfg.telegram;
        });
        document.querySelectorAll('[data-telegram-link]').forEach(a => {
          const handle = cfg.telegram.replace(/^@/, '');
          a.href = 'https://t.me/' + handle;
        });
      }

      // Email — update display text + mailto link
      if(cfg.email){
        document.querySelectorAll('[data-email]').forEach(el => {
          el.textContent = cfg.email;
        });
        document.querySelectorAll('[data-email-link]').forEach(a => {
          a.href = 'mailto:' + cfg.email;
        });
      }

      // Apply follower pricing (followers_per_rupee & followers_discount)
      if (cfg.followers_per_rupee !== undefined || cfg.followers_discount !== undefined) {
        const baseRate = parseFloat(cfg.followers_per_rupee) || 1;
        const disc     = parseFloat(cfg.followers_discount)  || 0;
        GLOBAL_DISC_PCT = (disc >= 0 && disc < 100) ? disc : 0;
        // effective rate = base ÷ (1 − discount) — same formula as admin live-preview
        CALC_RATE = GLOBAL_DISC_PCT > 0 ? baseRate / (1 - GLOBAL_DISC_PCT / 100) : baseRate;
        // Lock: prevent _applyServicePricing from overriding admin-configured rate
        window._GLS_RATE_FROM_CONFIG = true;
        // Sync discount on all loaded services so calcPrice() stays consistent
        _SERVICES.forEach(s => { s.discount = GLOBAL_DISC_PCT; });
        if (_SELECTED_SVC) _SELECTED_SVC.discount = GLOBAL_DISC_PCT;
        // Refresh calculator & table rows with new rate
        _calcUpdateTableRows();
        // Refresh order form price preview
        if (typeof window.refreshOrderPreview === 'function') window.refreshOrderPreview();
        // Update offer description text
        const offerDesc = document.querySelector('.offer-desc');
        if (offerDesc) {
          const rateStr = CALC_RATE === Math.round(CALC_RATE) ? CALC_RATE.toFixed(0) : CALC_RATE.toFixed(1);
          offerDesc.textContent = `1 Rupee = ${rateStr} Followers. Pay Rs.100, get ${Math.round(100 * CALC_RATE)} Followers instantly.`;
        }
        // Update calculator discount badge
        const badge = document.querySelector('.calc-badge');
        if (badge) badge.textContent = GLOBAL_DISC_PCT > 0 ? GLOBAL_DISC_PCT + '% OFF Active' : 'Current Pricing';
      }

      // Apply About section content if set in admin
      const applyText = (id, val) => { if (val) { const e = document.getElementById(id); if (e) e.textContent = val; } };
      applyText('about-desc-1',    cfg.about_desc1);
      applyText('about-desc-2',    cfg.about_desc2);
      applyText('about-trust1-title', cfg.trust1_title);
      applyText('about-trust1-desc',  cfg.trust1_desc);
      applyText('about-trust2-title', cfg.trust2_title);
      applyText('about-trust2-desc',  cfg.trust2_desc);
      applyText('about-trust3-title', cfg.trust3_title);
      applyText('about-trust3-desc',  cfg.trust3_desc);
      applyText('about-trust4-title', cfg.trust4_title);
      applyText('about-trust4-desc',  cfg.trust4_desc);

      // Update localStorage so order flow uses latest
      try {
        const stored = JSON.parse(localStorage.getItem('gls_site_config') || '{}');
        Object.assign(stored, cfg);
        localStorage.setItem('gls_site_config', JSON.stringify(stored));
      } catch(e){}
    })
    .catch(e => console.warn('[GLS] loadPublicConfig failed (using stored values):', e.message));
}

window.addEventListener("load", loadPublicConfig);

/* ── Helpers ─────────────────────────────────────────────── */
function randInt(min,max){return Math.floor(Math.random()*(max-min+1))+min;}
function formatK(n){
  if(n>=1000000) return (n/1000000).toFixed(1).replace(/\.0$/,'')+'M';
  if(n>=1000)    return (n/1000).toFixed(1).replace(/\.0$/,'')+'K';
  return String(n);
}
function $(id){return document.getElementById(id);}
function setText(id,val){const e=$(id);if(e)e.textContent=val;}

/* Sound is provided by sounds.js loaded before this file */

/* ── Order Storage — Render backend only, no localStorage ── */
const OrderStorage={
  generateId(){ return generateOrderId(); },
  async save(order){
    return await sbInsertOrder(order);
  },
  async getById(id){
    return await sbGetOrderById(id);
  },
};

/* ── Navbar ─────────────────────────────────────────────── */
function initNavbar(){
  const nav=$('navbar');
  const hamburger=$('btn-hamburger');
  const mobileMenu=$('mobile-menu');
  if(!nav)return;

  window.addEventListener('scroll',()=>{
    nav.classList.toggle('scrolled',window.scrollY>20);
    Sound.scroll();
  },{passive:true});

  hamburger&&hamburger.addEventListener('click',()=>{
    Sound.click();
    mobileMenu&&mobileMenu.classList.toggle('open');
  });

  /* Mute button & settings panel are wired by sounds.js */

  document.querySelectorAll('[data-scroll]').forEach(el=>{
    el.addEventListener('click',e=>{
      e.preventDefault();Sound.click();
      mobileMenu&&mobileMenu.classList.remove('open');
      const section=document.querySelector(el.dataset.scroll);
      if(section)section.scrollIntoView({behavior:'smooth'});
    });
  });
}

/* ── Scroll Reveal ──────────────────────────────────────── */
function initScrollReveal(){
  const els=document.querySelectorAll('.reveal');
  const vh=window.innerHeight;
  // Add JS-only opacity:0 state (so without JS content is always visible)
  els.forEach(el=>el.classList.add('reveal-js'));
  // Immediately reveal elements already in or near the viewport
  els.forEach(el=>{
    const r=el.getBoundingClientRect();
    if(r.top<vh*1.2) el.classList.add('visible');
  });
  // Observer reveals the rest as user scrolls
  const observer=new IntersectionObserver(entries=>{
    entries.forEach(entry=>{
      if(entry.isIntersecting){entry.target.classList.add('visible');observer.unobserve(entry.target);}
    });
  },{threshold:0.04,rootMargin:'0px 0px -30px 0px'});
  els.forEach(el=>{ if(!el.classList.contains('visible')) observer.observe(el); });
  // Absolute failsafe: everything visible after 400ms regardless
  setTimeout(()=>{ document.querySelectorAll('.reveal:not(.visible)').forEach(el=>el.classList.add('visible')); },400);
}

/* ── Animated Counters ──────────────────────────────────── */
function initCounters(){
  const counters=document.querySelectorAll('[data-count]');
  if(!counters.length)return;

  let soundTickCd=false;
  function playCounterTick(){
    if(soundTickCd)return;
    soundTickCd=true;
    if(typeof Sound!=='undefined'){
      try{
        const c=Sound._ctx||null;
        // Use existing tone primitive via hover (very subtle)
        Sound.hover();
      }catch(e){}
    }
    setTimeout(()=>{soundTickCd=false;},60);
  }

  const observer=new IntersectionObserver(entries=>{
    entries.forEach(entry=>{
      if(!entry.isIntersecting)return;
      const el=entry.target;
      const target=parseInt(el.dataset.count,10);
      const suffix=el.dataset.suffix||'';
      const dur=1800;
      const start=performance.now();
      let lastTick=0;
      function step(now){
        const prog=Math.min((now-start)/dur,1);
        const ease=1-Math.pow(1-prog,3);
        const cur=Math.floor(ease*target);
        el.textContent=cur.toLocaleString()+suffix;
        // Play subtle tick every ~120ms during animation
        if(now-lastTick>120&&prog<0.98&&prog>0){
          playCounterTick();
          lastTick=now;
        }
        if(prog<1)requestAnimationFrame(step);
        else el.textContent=target.toLocaleString()+suffix;
      }
      requestAnimationFrame(step);
      observer.unobserve(el);
    });
  },{threshold:0.1,rootMargin:'0px 0px -20px 0px'});
  counters.forEach(el=>observer.observe(el));
}

/* ── Countdown Timer ────────────────────────────────────── */
function initCountdown(){
  const hoursEl=$('cd-hours'),minsEl=$('cd-mins'),secsEl=$('cd-secs');
  if(!hoursEl)return;
  let end=parseInt(localStorage.getItem('gls_offer_end')||'0');
  if(!end||end<Date.now()){
    end=Date.now()+CONFIG.offerHours*60*60*1000;
    localStorage.setItem('gls_offer_end',String(end));
  }
  function update(){
    const rem=Math.max(0,end-Date.now());
    const h=Math.floor(rem/3600000),m=Math.floor((rem%3600000)/60000),s=Math.floor((rem%60000)/1000);
    const pad=n=>String(n).padStart(2,'0');
    hoursEl.textContent=pad(h);minsEl.textContent=pad(m);secsEl.textContent=pad(s);
  }
  update();setInterval(update,1000);
}

/* ── Calculator ─────────────────────────────────────────── */
function _calcUpdate(){
  const input=$('calc-amount'),result=$('calc-result-num'),saving=$('calc-savings'),btnOrder=$('btn-calc-order');
  if(!input)return;
  const amt=parseFloat(input.value);
  if(!amt||amt<=0||isNaN(amt)){result&&(result.textContent='0');saving&&(saving.textContent='');return;}
  const qty=Math.floor(amt*CALC_RATE);
  const unit=$('calc-result-unit');
  const unitName=unit?unit.textContent:'Followers';
  result&&(result.textContent=qty.toLocaleString());
  const discPct = GLOBAL_DISC_PCT || 50;
  saving&&(saving.textContent=discPct>0?`${discPct}% OFF Active — You save Rs.${Math.floor(amt)} on this order`:'');
  btnOrder&&(btnOrder.textContent=`Order ${qty.toLocaleString()} ${unitName}`);
}
function _calcUpdateTableRows(){
  document.querySelectorAll('.calc-table-row').forEach(row=>{
    const amt=parseFloat(row.dataset.amount||'0');
    if(!amt)return;
    const qty=Math.floor(amt*CALC_RATE);
    const resultEl=row.querySelector('.calc-table-result');
    if(resultEl)resultEl.textContent=qty.toLocaleString()+' Followers';
  });
  _calcUpdate();
}
function initCalculator(){
  const input=$('calc-amount'),btnOrder=$('btn-calc-order');
  if(!input)return;
  input.addEventListener('input',_calcUpdate);
  btnOrder&&btnOrder.addEventListener('click',()=>{Sound.click();document.querySelector('#order').scrollIntoView({behavior:'smooth'});});
  document.querySelectorAll('.calc-table-row').forEach(row=>{
    row.addEventListener('click',()=>{Sound.click();if(row.dataset.amount){input.value=row.dataset.amount;_calcUpdate();}});
    row.addEventListener('mouseenter',()=>Sound.hover());
  });
}

/* ── Live Toast Notifications ───────────────────────────── */
function initToasts(){
  const container=$('toast-container');
  if(!container)return;

  const notifications=[
    {name:'Rahul K.',loc:'Delhi',service:'500 Followers',color:'linear-gradient(135deg,#7c3aed,#6d28d9)',initials:'RK',badge:'New Order',type:'purple'},
    {name:'Anjali M.',loc:'Mumbai',service:'200 Likes',color:'linear-gradient(135deg,#db2777,#be185d)',initials:'AM',badge:'Completed',type:'green'},
    {name:'Vikram N.',loc:'Pune',service:'1000 Followers',color:'linear-gradient(135deg,#059669,#047857)',initials:'VN',badge:'New Order',type:'purple'},
    {name:'Sneha P.',loc:'Chennai',service:'300 Saves',color:'linear-gradient(135deg,#d97706,#b45309)',initials:'SP',badge:'Processing',type:'purple'},
    {name:'Arjun S.',loc:'Bangalore',service:'500 Likes',color:'linear-gradient(135deg,#2563eb,#1d4ed8)',initials:'AS',badge:'Completed',type:'green'},
    {name:'Pooja R.',loc:'Hyderabad',service:'1000 Followers',color:'linear-gradient(135deg,#7c3aed,#4f46e5)',initials:'PR',badge:'Completed',type:'green'},
    {name:'Karan T.',loc:'Kolkata',service:'200 Comments',color:'linear-gradient(135deg,#0891b2,#0e7490)',initials:'KT',badge:'New Order',type:'purple'},
    {name:'Priya S.',loc:'Jaipur',service:'2000 Followers',color:'linear-gradient(135deg,#db2777,#9d174d)',initials:'PS',badge:'Completed',type:'green'},
    {name:'Mohit V.',loc:'Lucknow',service:'100 Reposts',color:'linear-gradient(135deg,#7c3aed,#4f46e5)',initials:'MV',badge:'Processing',type:'purple'},
    {name:'Divya A.',loc:'Ahmedabad',service:'500 Followers',color:'linear-gradient(135deg,#059669,#065f46)',initials:'DA',badge:'New Order',type:'purple'},
  ];

  let idx=0;
  function showToast(){
    const n=notifications[idx%notifications.length];idx++;
    const toast=document.createElement('div');
    toast.className='toast';
    toast.innerHTML=`
      <div class="toast-avatar" style="background:${n.color}">${n.initials}</div>
      <div class="toast-body">
        <div class="toast-title">${n.name} from ${n.loc}</div>
        <div class="toast-sub">purchased ${n.service}</div>
      </div>
      <span class="toast-badge ${n.type}">${n.badge}</span>`;
    container.appendChild(toast);
    setTimeout(()=>{
      toast.classList.add('removing');
      setTimeout(()=>toast.remove(),300);
    },4500);
  }

  // First toast after 3s, then every 8-15s
  setTimeout(showToast,3000);
  setInterval(showToast,randInt(8000,15000));
}

/* ── FAQ Accordion — event delegation so it works after dynamic render ── */
function initFAQ(){
  const wrap=document.querySelector('.faq-wrap')||document.querySelector('#faq');
  if(!wrap||wrap._faqBound)return;
  wrap._faqBound=true;
  wrap.addEventListener('click',e=>{
    const q=e.target.closest('.faq-q');
    if(!q)return;
    Sound.click();
    const item=q.closest('.faq-item');
    if(!item)return;
    const isOpen=item.classList.contains('open');
    wrap.querySelectorAll('.faq-item.open').forEach(i=>{if(i!==item)i.classList.remove('open');});
    item.classList.toggle('open',!isOpen);
  });
}

/* ── Instagram Preview ──────────────────────────────────── */
const igStatsCache={};
function getIgStats(u){
  if(!igStatsCache[u])igStatsCache[u]={followers:randInt(800,5000),following:randInt(200,1000),posts:randInt(10,300)};
  return igStatsCache[u];
}
function updateIgPreview(username){
  const avatarEl=$('ig-avatar-img'),nameEl=$('ig-username');
  const followsEl=$('ig-stat-followers'),followingEl=$('ig-stat-following'),postsEl=$('ig-stat-posts');
  if(!nameEl)return;
  const u=username.trim().replace(/^@/,'')||'username';
  if(avatarEl){
    avatarEl.src=`https://ui-avatars.com/api/?name=${encodeURIComponent(u)}&background=random&color=fff&size=128&bold=true&format=png`;
    avatarEl.onerror=()=>{avatarEl.style.display='none';};
  }
  nameEl.textContent=u;
  const handleEl=$('ig-handle');if(handleEl)handleEl.textContent='@'+u;
  const stats=getIgStats(u);
  if(followsEl)followsEl.textContent=formatK(stats.followers);
  if(followingEl)followingEl.textContent=formatK(stats.following);
  if(postsEl)postsEl.textContent=formatK(stats.posts);
}

/* ── Build WhatsApp URL ─────────────────────────────────── */
function buildWhatsAppURL(od){
  const waLine = od.whatsapp ? `WhatsApp: ${od.whatsapp}\n` : '';
  const msg=
    `📩 GrowthLab Studio — Order Confirmation Request\n\n`+
    `Hello GrowthLab Studio Team,\n\n`+
    `I would like to place an order for Instagram ${(od.service||'followers').toLowerCase()}.\n\n`+
    `*Order Details:*\n\n`+
    `Username: @${od.username}\n`+
    `Service: ${od.service}\n`+
    `Quantity: ${od.quantity} ${od.service}\n`+
    `Total Price: ₹${od.final}\n`+
    `Order ID: ${od.orderId}\n\n`+
    `*Payment Details:*\n\n`+
    `Status: Completed via UPI\n`+
    waLine+
    `\nPlease confirm my order and let me know the expected delivery time.\n\n`+
    `Thank you.`;
  return`https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(msg)}`;
}

/* ── Screenshot Upload Helper ───────────────────────────── */
function initUploadZone(zoneId,previewId,removeId,successId,storeKey,onFileLoaded){
  const zone=document.getElementById(zoneId);
  const preview=document.getElementById(previewId);
  const removeBtn=document.getElementById(removeId);
  const successEl=document.getElementById(successId);
  if(!zone)return;

  const fileInput=zone.querySelector('input[type="file"]');

  function handleFile(file){
    if(!file||!file.type.startsWith('image/'))return;
    const reader=new FileReader();
    reader.onload=e=>{
      const dataUrl=e.target.result;
      if(preview){
        preview.classList.add('show');
        const img=preview.querySelector('img');
        if(img)img.src=dataUrl;
      }
      if(successEl)successEl.classList.add('show');
      if(onFileLoaded)onFileLoaded(dataUrl);
    };
    reader.readAsDataURL(file);
  }

  fileInput&&fileInput.addEventListener('change',e=>handleFile(e.target.files[0]));

  // Drag & drop
  zone.addEventListener('dragover',e=>{e.preventDefault();zone.classList.add('drag-over');});
  zone.addEventListener('dragleave',()=>zone.classList.remove('drag-over'));
  zone.addEventListener('drop',e=>{
    e.preventDefault();zone.classList.remove('drag-over');
    const file=e.dataTransfer.files[0];
    if(file&&fileInput){
      const dt=new DataTransfer();dt.items.add(file);fileInput.files=dt.files;
      handleFile(file);
    }
  });

  removeBtn&&removeBtn.addEventListener('click',e=>{
    e.stopPropagation();
    if(preview){preview.classList.remove('show');const img=preview.querySelector('img');if(img)img.src='';}
    if(successEl)successEl.classList.remove('show');
    if(fileInput)fileInput.value='';
    if(onFileLoaded)onFileLoaded(null);
  });
}

/* ── Terms Modal ────────────────────────────────────────── */
function initTermsModal(onAccept){
  const overlay=$('terms-modal');
  const checkBox=$('terms-checkbox');
  const btnProceed=$('btn-terms-proceed');
  const btnCancel=$('btn-terms-cancel');
  if(!overlay)return{show:()=>{}};

  function show(){overlay.classList.add('open');}
  function hide(){overlay.classList.remove('open');}

  btnProceed&&btnProceed.addEventListener('click',()=>{
    if(!checkBox||!checkBox.checked){
      checkBox&&checkBox.closest('.modal-check-row')&&(checkBox.closest('.modal-check-row').style.borderColor='rgba(239,68,68,.6)');
      setTimeout(()=>{checkBox&&checkBox.closest('.modal-check-row')&&(checkBox.closest('.modal-check-row').style.borderColor='');},1500);
      return;
    }
    Sound.click();hide();onAccept();
  });
  btnCancel&&btnCancel.addEventListener('click',()=>{Sound.click();hide();});
  overlay.addEventListener('click',e=>{if(e.target===overlay)hide();});
  return{show};
}

/* ── Order Flow ─────────────────────────────────────────── */
function initOrderFlow(){
  let currentStep=1,selectedService='',orderData={};
  let profileScreenshot=null,paymentScreenshot=null,customerWhatsApp=null;
  let termsModal=null;

  const steps=[1,2,3,4];

  function showStep(n){
    steps.forEach(s=>{
      const el=document.getElementById('order-step-'+s);
      if(el)el.classList.toggle('active',s===n);
    });
    for(let i=1;i<=3;i++){
      const dot=document.getElementById('step-dot-'+i);
      const lbl=document.getElementById('step-lbl-'+i);
      if(!dot)continue;
      dot.classList.remove('active','done');
      lbl&&lbl.classList.remove('active');
      if(i<n){dot.classList.add('done');lbl&&lbl.classList.add('active');}
      else if(i===n){dot.classList.add('active');lbl&&lbl.classList.add('active');}
    }
    for(let i=1;i<=2;i++){
      const line=document.getElementById('step-line-'+i);
      if(line)line.classList.toggle('done',i<n);
    }
    currentStep=n;
  }

  function calcPrice(qty){
    // Pricing rule: discounted rate = 1 INR per follower (CALC_RATE=1)
    // Original rate = 2 INR per follower (50% off the original)
    const disc=((_SELECTED_SVC?_SELECTED_SVC.discount:null)??GLOBAL_DISC_PCT??50)/100;
    const rate=CALC_RATE>0?CALC_RATE:1;       // followers per rupee at discounted price
    const final=Math.ceil(qty/rate);           // INR customer pays (discounted)
    const normal=disc>0?Math.ceil(final/(1-disc)):final; // INR at original price
    const discount=normal-final;
    return{normal,discount,final};
  }

  function _refreshPricePreview(){
    const qty=parseInt(($('order-qty')||{}).value||'0')||0;
    if(!qty)return;
    const{normal,discount,final}=calcPrice(qty);
    const svcName=_SELECTED_SVC?_SELECTED_SVC.name:'Followers';
    const discPct=_SELECTED_SVC?(_SELECTED_SVC.discount||0):(GLOBAL_DISC_PCT||0);
    // Show "Rs.200 = 100 Followers" as original, then "(50% OFF) Rs.100" as final
    setText('preview-normal','Rs.'+normal+' = '+qty.toLocaleString()+' '+svcName);
    setText('preview-final','Rs.'+final);
    const lbl=document.querySelector('.price-preview-label');
    if(lbl)lbl.textContent=discPct>0?`(${discPct}% OFF) — Pay Only`:'Total Price';
  }

  // Expose globally so loadPublicConfig() can re-trigger after rate changes
  window.refreshOrderPreview = _refreshPricePreview;

  // Price preview on qty change — and seed immediately on load
  const qtyInput=$('order-qty');
  qtyInput&&qtyInput.addEventListener('input',_refreshPricePreview);
  qtyInput&&qtyInput.addEventListener('change',_refreshPricePreview);
  _refreshPricePreview();

  // IG preview live update
  const usernameInput=$('order-username');
  usernameInput&&usernameInput.addEventListener('input',()=>{
    const u=usernameInput.value.trim();if(u.length>=2)updateIgPreview(u);
  });

  // Service buttons — event delegation so it works for both static & dynamic buttons
  const svcBtnsWrap=document.getElementById('service-btns');
  svcBtnsWrap&&svcBtnsWrap.addEventListener('click',e=>{
    const btn=e.target.closest('.service-btn');
    if(!btn)return;
    Sound.click();
    svcBtnsWrap.querySelectorAll('.service-btn').forEach(b=>b.classList.remove('active'));
    btn.classList.add('active');
    selectedService=btn.dataset.service;
    // Set selected service object for price calculation
    _SELECTED_SVC=_SERVICES.find(s=>s.name===selectedService)||null;
    $('service-err')&&$('service-err').classList.remove('show');
    // Refresh the price preview with the new service's pricing
    _refreshPricePreview();
    // Update calculator unit label to selected service name
    const unit=document.querySelector('.calc-result-unit');
    if(unit&&_SELECTED_SVC)unit.textContent=_SELECTED_SVC.name;
  });
  svcBtnsWrap&&svcBtnsWrap.addEventListener('mouseover',e=>{
    if(e.target.closest('.service-btn'))Sound.hover();
  });

  // Screenshot upload handlers
  initUploadZone(
    'profile-upload-zone','profile-preview','profile-preview-remove','profile-upload-success','profile',
    dataUrl=>{profileScreenshot=dataUrl;}
  );
  initUploadZone(
    'payment-upload-zone','payment-preview','payment-preview-remove','payment-upload-success','payment',
    dataUrl=>{paymentScreenshot=dataUrl;}
  );

  // Terms modal init
  termsModal=initTermsModal(()=>proceedToStep2());

  // ── Step 1 submit ──
  const btnPlaceOrder=$('btn-place-order');
  btnPlaceOrder&&btnPlaceOrder.addEventListener('click',()=>{
    Sound.click();
    const username=($('order-username').value||'').trim();
    const qty=parseInt(($('order-qty').value||''));
    let valid=true;

    const usernameErr=$('username-err'),qtyErr=$('qty-err'),serviceErr=$('service-err'),profileErr=$('profile-err');

    if(!username||!/^[a-zA-Z0-9._]{1,30}$/.test(username)){
      if(usernameErr){usernameErr.textContent='Please enter a valid Instagram username.';usernameErr.classList.add('show');}
      valid=false;
    }else{usernameErr&&usernameErr.classList.remove('show');}

    if(!selectedService){serviceErr&&serviceErr.classList.add('show');valid=false;}
    else{serviceErr&&serviceErr.classList.remove('show');}

    if(!qty||qty<100||qty>100000){
      if(qtyErr){qtyErr.textContent='Minimum order quantity is 100 followers.';qtyErr.classList.add('show');}
      valid=false;
    }else{qtyErr&&qtyErr.classList.remove('show');}

    if(!profileScreenshot){
      if(profileErr){profileErr.classList.add('show');}
      const zone=document.getElementById('profile-upload-zone');
      if(zone){zone.style.borderColor='rgba(239,68,68,.6)';setTimeout(()=>{zone.style.borderColor='';},2000);}
      valid=false;
    }else{profileErr&&profileErr.classList.remove('show');}

    if(!valid){
      const orderCard=document.querySelector('.order-card');
      if(orderCard){orderCard.classList.add('shake');setTimeout(()=>orderCard.classList.remove('shake'),500);}
      return;
    }

    const{normal,discount,final}=calcPrice(qty);
    const orderId=OrderStorage.generateId();
    orderData={username,service:selectedService,quantity:qty,postUrl:($('order-post-url').value||'').trim(),notes:($('order-notes').value||'').trim(),normal,discount,final,orderId};

    // Show terms modal
    termsModal.show();
  });

  function proceedToStep2(){
    // Populate step 2
    setText('s2-username','@'+orderData.username);
    setText('s2-service',orderData.service);
    setText('s2-qty',orderData.quantity.toLocaleString());
    setText('s2-post-url',orderData.postUrl||'N/A');
    setText('s2-normal-price','Rs.'+orderData.normal);
    setText('s2-discount','- Rs.'+orderData.discount);
    setText('s2-bonus','+'+orderData.discount+' bonus');
    setText('s2-final','Rs.'+orderData.final);
    updateIgPreview(orderData.username);
    showStep(2);
    window.scrollTo({top:document.getElementById('order').offsetTop-80,behavior:'smooth'});
  }

  // Step 2 → 3
  const btnProceed=$('btn-proceed-payment');
  btnProceed&&btnProceed.addEventListener('click',()=>{
    Sound.click();
    setText('s3-amount','Rs.'+orderData.final);
    setText('s3-amount-big','Rs.'+orderData.final);
    setText('s3-sub','for '+orderData.quantity.toLocaleString()+' '+orderData.service);
    showStep(3);
    window.scrollTo({top:document.getElementById('order').offsetTop-80,behavior:'smooth'});

    function _applyPaymentCfg(data){
      const upi=data.upi||CONFIG.upiId;
      CONFIG.upiId=upi;
      const upiText=$('upi-id-text');if(upiText)upiText.textContent=upi;
      const qrImg=$('payment-qr-img');
      const ph=$('qr-placeholder-box');
      const qrEnabled=data.qrEnabled!=='false'&&data.qrEnabled!==false;
      const qrImage=data.qrImage||'';
      if(qrImg&&qrEnabled&&qrImage){
        qrImg.src=qrImage;
        qrImg.style.display='block';
        if(ph)ph.style.display='none';
      }else{
        if(qrImg)qrImg.style.display='none';
        if(ph)ph.style.display='flex';
      }
      try{localStorage.setItem('gls_payment_cfg',JSON.stringify(data));}catch(e){}
    }

    // Fetch live payment settings from backend (always fresh)
    fetch('/api/payment')
      .then(r=>r.ok?r.json():null)
      .then(data=>{
        if(!data)throw new Error('empty');
        _applyPaymentCfg(data);
      })
      .catch(()=>{
        // Fallback: try gls_payment_cfg, then gls_site_config
        const payCfg=getData('gls_payment_cfg',{});
        const siteCfg=getData('gls_site_config',{});
        _applyPaymentCfg({
          upi:       payCfg.upi||siteCfg.upi||CONFIG.upiId,
          qrEnabled: payCfg.qrEnabled!==undefined?payCfg.qrEnabled:true,
          qrImage:   payCfg.qrImage||'',
        });
      });
  });

  // Step 2 Back
  $('btn-back-2')&&$('btn-back-2').addEventListener('click',()=>{Sound.click();showStep(1);});

  // Copy UPI
  const btnCopy=$('btn-copy-upi');
  btnCopy&&btnCopy.addEventListener('click',()=>{
    Sound.click();
    const upiTextEl=$('upi-id-text');
    const text=(upiTextEl&&upiTextEl.textContent&&upiTextEl.textContent!=='••••••••••••')?upiTextEl.textContent:CONFIG.upiId;
    if(navigator.clipboard&&navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).catch(()=>fallbackCopy(text));
    }else{fallbackCopy(text);}
    const hint=$('copy-hint');
    if(hint){hint.textContent='✓ UPI ID Copied!';hint.style.color='#4ade80';setTimeout(()=>{hint.textContent='';},2500);}
    const upiText=$('upi-id-text');
    if(upiText){upiText.style.color='#4ade80';setTimeout(()=>{upiText.style.color='';},1200);}
  });
  function fallbackCopy(text){
    const ta=document.createElement('textarea');ta.value=text;
    ta.style.cssText='position:fixed;top:-9999px;left:-9999px;';
    document.body.appendChild(ta);ta.select();
    try{document.execCommand('copy');}catch{}
    document.body.removeChild(ta);
  }

  // Continue to WhatsApp
  const btnWA=$('btn-continue-wa');
  btnWA&&btnWA.addEventListener('click',async()=>{
    Sound.click();

    // Validate WhatsApp number (required)
    const waNumInput=$('order-whatsapp');
    const waNumErr=$('wa-number-err');
    const waNum=(waNumInput?waNumInput.value:'').replace(/\D/g,'').trim();
    if(!waNum||waNum.length<7){
      if(waNumErr)waNumErr.style.display='block';
      if(waNumInput){waNumInput.focus();waNumInput.style.borderColor='#f87171';}
      const orderCard=document.querySelector('.order-card');
      if(orderCard){orderCard.classList.add('shake');setTimeout(()=>orderCard.classList.remove('shake'),500);}
      return;
    }
    if(waNumErr)waNumErr.style.display='none';
    if(waNumInput)waNumInput.style.borderColor='';
    customerWhatsApp=waNum;
    orderData.whatsapp=waNum;

    // Show loading state on button
    const origBtnHTML=btnWA.innerHTML;
    btnWA.disabled=true;
    btnWA.innerHTML='<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;animation:spin .7s linear infinite"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-3"/></svg> Saving Order...';

    // Upload screenshots to Supabase Storage
    let profileUrl=null;
    let paymentUrl=null;
    try{
      if(profileScreenshot){
        profileUrl=await uploadImageToStorage(profileScreenshot,'screenshots','profile_'+orderData.orderId);
      }
      if(paymentScreenshot){
        paymentUrl=await uploadImageToStorage(paymentScreenshot,'payments','payment_'+orderData.orderId);
      }
    }catch(e){
      console.warn('Screenshot upload failed, using base64 fallback',e);
    }

    // Save order (cloud + local fallback)
    await OrderStorage.save({
      orderId:orderData.orderId,
      username:orderData.username,
      service:orderData.service,
      quantity:orderData.quantity,
      postUrl:orderData.postUrl,
      notes:orderData.notes,
      amount:orderData.final,
      normalAmount:orderData.normal,
      whatsapp:customerWhatsApp||null,
      // Use Storage URL if uploaded successfully, otherwise keep base64
      profileScreenshot:profileUrl||profileScreenshot||null,
      paymentScreenshot:paymentUrl||paymentScreenshot||null,
      paymentStatus:'Unpaid',
      orderStatus:'Pending',
      adminNotes:[],
      createdAt:new Date().toISOString(),
    });

    btnWA.disabled=false;
    btnWA.innerHTML=origBtnHTML;

    Sound.success();
    const waURL=buildWhatsAppURL(orderData);
    window.open(waURL,'_blank');

    // Step 4
    setText('order-success-id',orderData.orderId);
    setText('track-order-id-display',orderData.orderId);
    const waFinalLink=$('wa-final-link');if(waFinalLink)waFinalLink.href=buildWhatsAppURL(orderData);
    // Wire "Track Your Order" button with the actual order ID
    const trackBtn=$('btn-track-order-success');
    if(trackBtn)trackBtn.href='track-order.html?id='+encodeURIComponent(orderData.orderId);

    showStep(4);
    window.scrollTo({top:document.getElementById('order').offsetTop-80,behavior:'smooth'});
  });

  // Step 3 Back
  $('btn-back-3')&&$('btn-back-3').addEventListener('click',()=>{Sound.click();showStep(2);});

  // Place another
  $('btn-place-another')&&$('btn-place-another').addEventListener('click',()=>{
    Sound.click();
    selectedService='';orderData={};profileScreenshot=null;paymentScreenshot=null;customerWhatsApp=null;
    const waInput=$('order-whatsapp');if(waInput)waInput.value='';
    const waErr=$('wa-number-err');if(waErr)waErr.style.display='none';
    ['order-username','order-post-url','order-notes'].forEach(id=>{const e=$(id);if(e)e.value='';});
    const qtyEl=$('order-qty');if(qtyEl)qtyEl.value='100';
    document.querySelectorAll('.service-btn').forEach(b=>b.classList.remove('active'));
    // Reset upload zones
    ['profile-preview','payment-preview'].forEach(id=>{const e=$(id);if(e)e.classList.remove('show');});
    ['profile-upload-success','payment-upload-success'].forEach(id=>{const e=$(id);if(e)e.classList.remove('show');});
    showStep(1);
    window.scrollTo({top:document.getElementById('order').offsetTop-80,behavior:'smooth'});
  });

  // Hover sounds on interactive elements
  document.querySelectorAll('.btn-primary,.btn-hero-primary,.btn-hero-outline,.btn-claim,.service-card,.feature-card,.testimonial-card,.btn-wa,.btn-wa-full,.faq-q').forEach(el=>{
    el.addEventListener('mouseenter',()=>Sound.hover());
  });
}

/* ── Contact Form ───────────────────────────────────────── */
function initContact(){
  const form=$('contact-form'),btnSend=$('btn-send'),msgOk=$('msg-success'),msgErr=$('msg-error');
  if(!form)return;
  form.addEventListener('submit',async e=>{
    e.preventDefault();Sound.click();
    const name=form.querySelector('[name="formName"]').value.trim();
    const email=form.querySelector('[name="formEmail"]').value.trim();
    const message=form.querySelector('[name="formMessage"]').value.trim();
    if(name.length<2||!email.includes('@')||message.length<10){
      msgErr&&msgErr.classList.add('show');
      form.classList.add('shake');setTimeout(()=>form.classList.remove('shake'),500);
      setTimeout(()=>msgErr&&msgErr.classList.remove('show'),4000);return;
    }
    if(btnSend){btnSend.disabled=true;btnSend.textContent='Sending...';}
    msgOk&&msgOk.classList.remove('show');msgErr&&msgErr.classList.remove('show');
    try{
      const resp=await fetch('https://api.emailjs.com/api/v1.0/email/send',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({service_id:CONFIG.emailjs.serviceId,template_id:CONFIG.emailjs.templateId,user_id:CONFIG.emailjs.publicKey,template_params:{formName:name,formEmail:email,formMessage:message}}),
      });
      if(!resp.ok)throw new Error('Failed');
      msgOk&&msgOk.classList.add('show');Sound.success();form.reset();
      setTimeout(()=>msgOk&&msgOk.classList.remove('show'),5000);
    }catch{
      msgErr&&msgErr.classList.add('show');form.classList.add('shake');setTimeout(()=>form.classList.remove('shake'),500);
      setTimeout(()=>msgErr&&msgErr.classList.remove('show'),4000);
    }finally{
      if(btnSend){btnSend.disabled=false;btnSend.innerHTML='<svg viewBox="0 0 24 24"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg> Send Message';}
    }
  });
}

/* ── Loading Sound ──────────────────────────────────────── */
/* Plays on first user interaction after page load, not before */
function initLoadingSound(){
  function onFirstGesture(){
    Sound.loading();
    ['touchstart','mousedown','keydown','pointerdown'].forEach(e=>document.removeEventListener(e,onFirstGesture));
  }
  ['touchstart','mousedown','keydown','pointerdown'].forEach(e=>
    document.addEventListener(e,onFirstGesture,{once:true,passive:true,capture:true})
  );
}

/* ── Track Order ────────────────────────────────────────── */
function initTrackOrder(){
  const input=$('track-input'),btn=$('btn-track-order'),resultBox=$('track-result'),notFound=$('track-not-found');
  if(!input)return;
  const statusConfigs={
    'Pending':{cls:'status-pending',label:'Pending',steps:1},
    'Payment Verified':{cls:'status-verified',label:'Payment Verified',steps:2},
    'Processing':{cls:'status-processing',label:'Processing',steps:3},
    'Completed':{cls:'status-completed',label:'Completed',steps:4},
    'Rejected':{cls:'status-rejected',label:'Rejected',steps:0},
  };
  const statusNotes={
    'Pending':'Your order is under review. Delivery starts after payment confirmation.',
    'Payment Verified':'Payment has been verified. Your order is being queued.',
    'Processing':'Your order is being processed. Delivery is on the way!',
    'Completed':'Your order has been completed. Enjoy your growth!',
    'Rejected':'Your order was rejected. Please contact support.',
  };
  const progressLabels=['Pending','Verified','Processing','Completed'];

  function displayOrder(order){
    Sound.success();
    setText('result-order-id',order.orderId);
    setText('result-username','@'+order.username);
    setText('result-service',order.service);
    setText('result-quantity',(order.quantity||0).toLocaleString());
    setText('result-amount','Rs. '+(order.amount||0));
    setText('result-payment',order.paymentStatus||'Pending Verification');
    setText('result-date',new Date(order.createdAt).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}));

    const badge=$('result-status-badge');
    const cfg=statusConfigs[order.orderStatus]||statusConfigs['Pending'];
    if(badge){
      badge.className='status-badge '+cfg.cls;
      badge.innerHTML=`<svg viewBox="0 0 24 24" style="width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>${cfg.label}`;
    }
    const noteEl=$('result-status-note');if(noteEl)noteEl.textContent=statusNotes[order.orderStatus]||'';

    const idx=cfg.steps;
    progressLabels.forEach((_,i)=>{
      const dot=$('prog-dot-'+(i+1)),lbl=$('prog-lbl-'+(i+1));
      if(dot)dot.classList.toggle('done',i<idx);
      if(lbl)lbl.classList.toggle('done',i<idx);
    });
    for(let i=1;i<=3;i++){
      const line=$('prog-line-'+i);if(line)line.classList.toggle('done',i<idx);
    }
    resultBox&&resultBox.classList.add('show');
  }

  async function search(){
    Sound.click();
    const id=input.value.trim().toUpperCase();if(!id)return;
    resultBox&&resultBox.classList.remove('show');
    notFound&&notFound.classList.remove('show');

    // Show searching state
    if(btn){btn.disabled=true;btn.textContent='Searching...';}

    const order=await OrderStorage.getById(id);

    if(btn){btn.disabled=false;btn.innerHTML='<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg> Search';}

    if(!order){notFound&&notFound.classList.add('show');Sound.click();return;}
    displayOrder(order);
  }
  btn&&btn.addEventListener('click',search);
  input.addEventListener('keydown',e=>{if(e.key==='Enter')search();});
}

/* ── Init ───────────────────────────────────────────────── */
/* ── Dynamic Content Loader ──────────────────────────────── */
function getData(key,def){try{return JSON.parse(localStorage.getItem(key))??def;}catch{return def;}}

function _applyAnnouncement(ann){
  const bar=document.getElementById('announcement-bar');
  if(!bar||!ann||!ann.enabled||!ann.text)return;
  bar.className='show color-'+(ann.color||'purple');
  const textEl=document.getElementById('ann-bar-text');
  if(textEl)textEl.textContent=ann.text;
  const linkEl=document.getElementById('ann-bar-link');
  if(linkEl&&ann.link&&ann.linkText){
    linkEl.href=ann.link;linkEl.textContent=ann.linkText;linkEl.style.display='inline-flex';
  }
  const closeEl=document.getElementById('ann-bar-close');
  if(closeEl)closeEl.addEventListener('click',()=>{bar.style.display='none';});
}

function initAnnouncementBar(){
  /* Show cached version instantly */
  const cached=getData('gls_announcement',null);
  if(cached)_applyAnnouncement(cached);
  /* Then fetch live from backend */
  fetch('/api/announcement').then(r=>r.ok?r.json():null).then(ann=>{
    if(!ann)return;
    localStorage.setItem('gls_announcement',JSON.stringify({enabled:ann.enabled,text:ann.text,color:ann.color,link:ann.link,linkText:ann.linkText}));
    _applyAnnouncement(ann);
  }).catch(()=>{});
}

function initDynamicStats(){
  const defaults={orders:12847,customers:5231,discount:50,satisfaction:99};
  /* Apply immediately from cache */
  const cached=getData('gls_live_stats',defaults);
  _applyStats(cached);
  /* Then fetch live */
  fetch('/api/live-stats').then(r=>r.ok?r.json():null).then(rows=>{
    if(!Array.isArray(rows)||!rows.length)return;
    const map={};rows.forEach(r=>{map[r.stat_key]=r.stat_value;});
    const merged=Object.assign({},defaults,map);
    localStorage.setItem('gls_live_stats',JSON.stringify(merged));
    _applyStats(merged);
  }).catch(()=>{});
}

function _applyStats(stats){
  /* Find counter elements by their current data-count value or by known ids */
  const keys=[['orders','12847'],['customers','5231'],['discount','50'],['satisfaction','99']];
  keys.forEach(([k,fallback])=>{
    const el=document.querySelector('[data-count="'+fallback+'"]')||document.querySelector('[data-stat="'+k+'"]');
    if(el&&stats[k]){el.dataset.count=stats[k];el.textContent='0';}
  });
}

function initDynamicFAQ(){
  /* Fetch FAQ from backend, then render */
  fetch('/api/faq').then(r=>r.ok?r.json():null).then(rows=>{
    if(!Array.isArray(rows)||!rows.length){
      /* Fall back to localStorage cache */
      const cached=getData('gls_faq',null);
      if(cached&&cached.length)_renderFAQ(cached);
      return;
    }
    const list=rows.map(r=>({id:String(r.id),q:r.question,a:r.answer}));
    localStorage.setItem('gls_faq',JSON.stringify(list));
    _renderFAQ(list);
  }).catch(()=>{
    const cached=getData('gls_faq',null);
    if(cached&&cached.length)_renderFAQ(cached);
  });
}

function _renderFAQ(storedFAQ){
  if(!storedFAQ||!storedFAQ.length)return;
  const wrap=document.querySelector('.faq-wrap');
  if(!wrap)return;
  wrap.innerHTML=storedFAQ.map((f,i)=>`
  <div class="faq-item reveal${i>0?' reveal-delay-'+Math.min(i,4):''}">
    <div class="faq-q">
      <span class="faq-q-text">${f.q}</span>
      <svg class="faq-chevron" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
    </div>
    <div class="faq-a"><div class="faq-a-inner">${f.a}</div></div>
  </div>`).join('');
}

function _renderTestimonials(list){
  const wrap=document.querySelector('.testimonials-track');
  if(!wrap||!list||!list.length)return;
  wrap.innerHTML=list.map(t=>`
  <div class="testimonial-card glass-card">
    <div class="testi-header">
      <div class="testi-avatar">${(t.name||'A').charAt(0).toUpperCase()}</div>
      <div><div class="testi-name">${t.name||''}</div><div class="testi-handle">${t.handle||''}</div></div>
    </div>
    <div class="testi-text">"${t.text||''}"</div>
    <div class="testi-stars">${'★'.repeat(t.stars||5)}</div>
  </div>`).join('');
}

function initDynamicTestimonials(){
  /* Show cached instantly */
  const cached=getData('gls_testimonials',null);
  if(cached&&cached.length)_renderTestimonials(cached);
  /* Then fetch live */
  fetch('/api/testimonials').then(r=>r.ok?r.json():null).then(rows=>{
    if(!Array.isArray(rows)||!rows.length)return;
    const list=rows.filter(r=>r.active!==false).map(r=>{
      const parts=(r.username||'').split(' ');
      const handle=parts.length>1&&parts[parts.length-1].startsWith('@')?parts[parts.length-1]:'';
      const name=handle?parts.slice(0,-1).join(' '):(r.username||'Anonymous');
      return{id:String(r.id),name,handle,text:r.review||'',stars:r.rating||5};
    });
    localStorage.setItem('gls_testimonials',JSON.stringify(list));
    _renderTestimonials(list);
  }).catch(()=>{});
}

function initDynamicNotifications(){
  const settings=getData('gls_notif_settings',{enabled:true});
  if(settings.enabled===false)return;
  const feed=getData('gls_notif_feed',null);
  if(!feed||!feed.length)return;
  const container=$('toast-container'); if(!container)return;
  const colors=['linear-gradient(135deg,#7c3aed,#4f46e5)','linear-gradient(135deg,#db2777,#be185d)','linear-gradient(135deg,#059669,#047857)','linear-gradient(135deg,#d97706,#b45309)','linear-gradient(135deg,#2563eb,#1d4ed8)'];
  let idx=0;
  function showNotif(){
    const n=feed[idx%feed.length];idx++;
    const initials=(n.name||'?').split(' ').map(p=>p[0]).join('').toUpperCase().slice(0,2);
    const badgeType=n.badge==='Completed'?'green':n.badge==='Processing'?'purple':'purple';
    const color=colors[idx%colors.length];
    const toast=document.createElement('div');
    toast.className='toast';
    toast.innerHTML=`<div class="toast-avatar" style="background:${color}">${initials}</div><div class="toast-body"><div class="toast-title">${n.name}${n.city?' from '+n.city:''}</div><div class="toast-sub">purchased ${n.service}</div></div><span class="toast-badge ${badgeType}">${n.badge||'New Order'}</span>`;
    container.appendChild(toast);
    setTimeout(()=>{toast.classList.add('removing');setTimeout(()=>toast.remove(),300);},4500);
  }
  setTimeout(showNotif,3000);
  setInterval(showNotif,randInt(8000,15000));
}

function initOfferPopup(){
  const offers=getData('gls_offers',[]);
  const popupOffers=offers.filter(o=>o.active&&o.display==='popup');
  if(!popupOffers.length)return;
  const offer=popupOffers[0];
  const overlay=document.getElementById('offer-popup-overlay');
  if(!overlay)return;

  const badge=document.getElementById('popup-badge');
  const pct=document.getElementById('popup-pct');
  const title=document.getElementById('popup-title');
  const desc=document.getElementById('popup-desc');
  const btn=document.getElementById('popup-btn');

  if(badge)badge.textContent='⚡ '+(offer.badge||'Limited Time');
  if(pct)pct.textContent=offer.discount+'% OFF';
  if(title)title.textContent=offer.title||'';
  if(desc)desc.textContent=offer.desc||'';
  if(btn){btn.textContent=offer.btnText||'Claim Offer Now';btn.href=offer.btnLink||'#order';}

  // Countdown
  const cdKey='gls_offer_end_'+offer.id;
  let end=parseInt(localStorage.getItem(cdKey)||'0');
  if(!end||end<Date.now()){end=Date.now()+(offer.hours||24)*3600000;localStorage.setItem(cdKey,String(end));}
  const cdEl=document.getElementById('popup-cd');
  if(cdEl){
    function tick(){
      const rem=Math.max(0,end-Date.now());
      const h=Math.floor(rem/3600000),m=Math.floor((rem%3600000)/60000),s=Math.floor((rem%60000)/1000);
      const p=n=>String(n).padStart(2,'0');
      cdEl.textContent=`${p(h)}:${p(m)}:${p(s)}`;
    }
    tick();setInterval(tick,1000);
  }

  // Show after 5s if not dismissed
  if(!sessionStorage.getItem('popup_dismissed_'+offer.id)){
    setTimeout(()=>{overlay.classList.add('show');Sound.click();},5000);
  }

  document.getElementById('offer-popup-close').addEventListener('click',()=>{
    overlay.classList.remove('show');
    sessionStorage.setItem('popup_dismissed_'+offer.id,'1');
  });
  overlay.addEventListener('click',e=>{
    if(e.target===overlay){overlay.classList.remove('show');sessionStorage.setItem('popup_dismissed_'+offer.id,'1');}
  });
  if(btn)btn.addEventListener('click',()=>{overlay.classList.remove('show');});
}

function initDynamicOffer(){
  /* Fetch offers from backend, then apply */
  fetch('/api/offers').then(r=>r.ok?r.json():null).then(rows=>{
    if(Array.isArray(rows)&&rows.length){
      const list=rows.map(r=>{let ex={};try{ex=JSON.parse(r.description||'{}')}catch{};return{id:String(r.id),title:r.title||'',badge:ex.badge||'',subtitle:ex.subtitle||'',desc:ex.desc||'',btnText:ex.btnText||'Claim Offer Now',btnLink:ex.btnLink||'#order',hours:ex.hours||24,glow:ex.glow||'#7c3aed',display:ex.display||'hero',discount:r.discount||50,active:r.active!==false};});
      localStorage.setItem('gls_offers',JSON.stringify(list));
      _applyOffer(list);
    }else{
      _applyOffer(getData('gls_offers',[]));
    }
  }).catch(()=>{_applyOffer(getData('gls_offers',[]));});
}

function _applyOffer(offers){
  const heroOffers=offers.filter(o=>o.active&&o.display==='hero');
  if(!heroOffers.length)return;
  const offer=heroOffers[0];

  // Update hero badge
  const heroBadge=document.querySelector('.hero-badge span:last-child');
  if(heroBadge)heroBadge.textContent=offer.badge||offer.title||'Limited Time Offer';

  // Update offer section
  const ofTitle=document.querySelector('.offer-title');
  const ofPct=document.querySelector('.offer-pct');
  const ofDesc=document.querySelector('.offer-desc');
  if(ofTitle)ofTitle.textContent=offer.title||'';
  if(ofPct)ofPct.textContent=offer.discount+'% OFF';
  if(ofDesc)ofDesc.textContent=offer.desc||'';

  // Update countdown for this offer
  const cdKey='gls_offer_end_'+offer.id;
  const hoursEl=$('cd-hours'),minsEl=$('cd-mins'),secsEl=$('cd-secs');
  if(hoursEl&&minsEl&&secsEl){
    let end=parseInt(localStorage.getItem(cdKey)||'0');
    if(!end||end<Date.now()){end=Date.now()+(offer.hours||24)*3600000;localStorage.setItem(cdKey,String(end));}
    localStorage.setItem('gls_offer_end',String(end));
  }
}

function initMinimumOrderValidation(){
  const MIN_QTY=100;

  // Add warning element after qty input if not exists
  const qtyInput=$('order-qty');
  if(!qtyInput)return;

  let warnEl=document.getElementById('min-order-warn');
  if(!warnEl){
    warnEl=document.createElement('div');
    warnEl.id='min-order-warn';
    warnEl.className='min-order-warning';
    warnEl.innerHTML=`<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg><span>⚠ Minimum order quantity is ${MIN_QTY} followers. Please increase your quantity.</span>`;
    qtyInput.parentNode.insertBefore(warnEl, qtyInput.nextSibling);
  }

  function checkMin(){
    const qty=parseInt(qtyInput.value)||0;
    const min=MIN_QTY;
    if(qty>0&&qty<min){
      warnEl.classList.add('show');
      const btn=$('btn-place-order');
      if(btn){btn.style.opacity='.5';btn.style.pointerEvents='none';}
    } else {
      warnEl.classList.remove('show');
      const btn=$('btn-place-order');
      if(btn){btn.style.opacity='';btn.style.pointerEvents='';}
    }
  }
  qtyInput.addEventListener('input',checkMin);
}

/* ── Dynamic Services — drives website cards, order form buttons, calculator ── */
const SERVICE_ICONS=[
  {grad:'linear-gradient(135deg,#7c3aed,#6d28d9)',shadow:'rgba(124,58,237,.4)'},
  {grad:'linear-gradient(135deg,#db2777,#be185d)',shadow:'rgba(219,39,119,.4)'},
  {grad:'linear-gradient(135deg,#2563eb,#1d4ed8)',shadow:'rgba(37,99,235,.4)'},
  {grad:'linear-gradient(135deg,#d97706,#b45309)',shadow:'rgba(217,119,6,.4)'},
  {grad:'linear-gradient(135deg,#059669,#047857)',shadow:'rgba(5,150,105,.4)'},
  {grad:'linear-gradient(135deg,#0891b2,#0e7490)',shadow:'rgba(8,145,178,.4)'},
];
const CARD_DELAYS=['reveal-delay-1','reveal-delay-2','reveal-delay-3','reveal-delay-4','','reveal-delay-1'];

function _applyServicePricing(svc){
  /* svc: {price, minQty, discount, name} — update CALC_RATE & all derived UI.
     Admin config (followers_per_rupee / followers_discount from site_settings)
     always wins — if _GLS_RATE_FROM_CONFIG is set we keep CALC_RATE as-is. */

  // Discount: GLOBAL_DISC_PCT (from admin config) always wins over service row value
  const discPct = GLOBAL_DISC_PCT > 0 ? GLOBAL_DISC_PCT : (svc.discount || 0);
  const disc = discPct / 100;
  // Sync service object so calcPrice() uses same value
  svc.discount = discPct;
  if (_SELECTED_SVC) _SELECTED_SVC.discount = discPct;
  GLOBAL_DISC_PCT = discPct;

  /* Only recompute CALC_RATE from service data when admin hasn't set it explicitly */
  if (!window._GLS_RATE_FROM_CONFIG) {
    CALC_RATE = svc.minQty / (svc.price * (1 - disc) || svc.price);
  }

  /* Calculator badge */
  const badge=document.querySelector('.calc-badge');
  if(badge)badge.textContent=(discPct?discPct+'% OFF Active':'Current Pricing');

  /* Offer banner */
  const offerDesc=document.querySelector('.offer-desc');
  if(offerDesc){
    const per100=Math.round(100*CALC_RATE);
    const rateStr=CALC_RATE===Math.round(CALC_RATE)?CALC_RATE.toFixed(0):CALC_RATE.toFixed(1);
    offerDesc.textContent=`1 Rupee = ${rateStr} ${svc.name}. Pay Rs.100, get ${per100} ${svc.name} instantly.`;
  }

  /* Calculator result unit */
  const unit=document.querySelector('.calc-result-unit');
  if(unit)unit.textContent=svc.name;

  /* Table rows + order form preview */
  _calcUpdateTableRows();
  if(typeof window.refreshOrderPreview==='function') window.refreshOrderPreview();
}

function initDynamicServices(){
  fetch('/api/services').then(r=>r.ok?r.json():null).then(rows=>{
    if(!Array.isArray(rows)||!rows.length)return;
    const active=rows.filter(r=>r.active!==false).map(_parseSvcRow);
    if(!active.length)return;

    /* Store globally so order form can use them */
    _SERVICES=active;

    /* ── 1. Services section cards ── */
    const grid=document.querySelector('.services-grid');
    if(grid){
      grid.innerHTML=active.map((svc,i)=>{
        const ic=SERVICE_ICONS[i%SERVICE_ICONS.length];
        const dl=CARD_DELAYS[i%CARD_DELAYS.length];
        return `<div class="service-card glass-card reveal${dl?' '+dl:''}">
          <div class="service-icon" style="background:${ic.grad};box-shadow:0 0 20px ${ic.shadow}"><svg viewBox="0 0 24 24">${_svcSvg(svc.name)}</svg></div>
          <h3 class="service-name">${svc.name}</h3>
          <p class="service-desc">${svc.desc||svc.name+' service for Instagram'}</p>
          <div class="service-footer"><span class="service-price">Starting at Rs.${svc.price}</span><a href="#order" class="service-link">Order Now &rarr;</a></div>
        </div>`;
      }).join('');
      grid.querySelectorAll('.service-card').forEach(el=>{
        el.addEventListener('mouseenter',()=>Sound&&Sound.hover&&Sound.hover());
        el.addEventListener('click',()=>{Sound&&Sound.click&&Sound.click();document.querySelector('#order').scrollIntoView({behavior:'smooth'});});
      });
    }

    /* ── 2. Order form service buttons ── */
    const btnsWrap=document.getElementById('service-btns');
    if(btnsWrap){
      btnsWrap.innerHTML=active.map(svc=>`
        <button class="service-btn" data-service="${svc.name}" data-svc-id="${svc.id}">
          <svg viewBox="0 0 24 24">${_svcSvg(svc.name)}</svg>${svc.name}
        </button>`).join('');
    }

    /* ── 3. Calculator & offer — use first (Followers) service ── */
    const followersSvc=active.find(s=>s.name.toLowerCase().includes('follower'))||active[0];
    _applyServicePricing(followersSvc);

  }).catch(()=>{});
}

document.addEventListener('DOMContentLoaded',()=>{
  initAnnouncementBar();
  initDynamicStats();
  initDynamicFAQ();
  initDynamicTestimonials();
  initDynamicServices();
  initNavbar();
  initScrollReveal();
  initCounters();
  initCountdown();
  initCalculator();
  initDynamicNotifications();
  initFAQ();
  initOrderFlow();
  initContact();
  initLoadingSound();
  initTrackOrder();
  initDynamicOffer();
  initOfferPopup();
  initMinimumOrderValidation();
});
