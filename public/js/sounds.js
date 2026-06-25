/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio — sounds.js  v2.0
   Premium Web Audio API Sound Engine
   Works on: Chrome, Safari, Firefox, Edge, iOS, Android
═══════════════════════════════════════════════════════════ */

const Sound = (() => {
  /* ── Persistent prefs ───────────────────────────────── */
  let muted   = localStorage.getItem('gls_muted')  === 'true';
  let volume  = parseFloat(localStorage.getItem('gls_vol') ?? '0.2');
  if (isNaN(volume) || volume < 0) volume = 0.2;
  if (volume > 1) volume = 1;

  /* ── AudioContext — created ONLY inside unlock() ───────── */
  let ctx          = null;
  let audioUnlocked = false;
  let unlockBound  = false;

  function getCtx() {
    if (!ctx) return null;
    return ctx;
  }

  /* ── Unlock: idempotent, async-safe ─────────────────── */
  async function unlock() {
    if (audioUnlocked) return;
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
      } catch (e) { return; }
    }
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    audioUnlocked = true;
    /* Silent buffer — fully unlocks Web Audio on iOS */
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch (e) {}
  }

  /* ── Bind unlock listeners exactly once ─────────────── */
  function bindUnlock() {
    if (unlockBound) return;
    unlockBound = true;
    ['click', 'touchstart', 'keydown'].forEach(evt => {
      document.addEventListener(evt, unlock, { once: true, passive: true, capture: true });
    });
  }

  if (document.readyState !== 'loading') {
    bindUnlock();
  } else {
    document.addEventListener('DOMContentLoaded', bindUnlock);
  }

  /* ── Master compressor (shared, created once) ────────── */
  let masterComp = null;
  let masterGain = null;

  function getMaster() {
    const c = getCtx();
    if (!c) return null;
    if (!masterComp) {
      masterComp = c.createDynamicsCompressor();
      masterComp.threshold.value = -18;
      masterComp.knee.value      = 12;
      masterComp.ratio.value     = 4;
      masterComp.attack.value    = 0.003;
      masterComp.release.value   = 0.2;

      masterGain = c.createGain();
      masterGain.gain.value = volume;

      masterGain.connect(masterComp);
      masterComp.connect(c.destination);
    }
    return { comp: masterComp, gain: masterGain, ctx: c };
  }

  function updateMasterVolume() {
    if (masterGain) masterGain.gain.value = muted ? 0 : volume;
  }

  /* ── Core oscillator tone ───────────────────────────── */
  function tone(freq, dur, vol, type = 'sine', atk = 0.008, rel = 0.06, detune = 0) {
    if (!audioUnlocked) return;
    if (muted) return;
    try {
      const m = getMaster(); if (!m) return;
      const { ctx: c, gain: dest } = m;
      const osc  = c.createOscillator();
      const gain = c.createGain();
      osc.connect(gain); gain.connect(dest);
      osc.type            = type;
      osc.frequency.value = freq;
      osc.detune.value    = detune;
      const t = c.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(Math.min(1, vol), t + atk);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur - rel);
      osc.start(t);
      osc.stop(t + dur);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
    } catch (e) {}
  }

  /* ── Noise burst ────────────────────────────────────── */
  function noise(dur, vol, hiFreq = 4000, loFreq = 80) {
    if (!audioUnlocked) return;
    if (muted) return;
    try {
      const m = getMaster(); if (!m) return;
      const { ctx: c, gain: dest } = m;
      const size = Math.ceil(c.sampleRate * dur);
      const buf  = c.createBuffer(1, size, c.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
      const src    = c.createBufferSource();
      src.buffer   = buf;
      const filter = c.createBiquadFilter();
      filter.type            = 'bandpass';
      filter.frequency.value = (hiFreq + loFreq) / 2;
      filter.Q.value         = 0.5;
      const gain = c.createGain();
      src.connect(filter); filter.connect(gain); gain.connect(dest);
      const t = c.currentTime;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.start(t); src.stop(t + dur);
      src.onended = () => { src.disconnect(); filter.disconnect(); gain.disconnect(); };
    } catch (e) {}
  }

  /* ── Cooldown helpers ───────────────────────────────── */
  let hoverCd  = false;
  let scrollCd = false;
  let notifCd  = false;

  /* ══════════════════════════════════════════════════════
     SOUND LIBRARY
  ══════════════════════════════════════════════════════ */

  /* Premium click — soft low thud + high shimmer */
  function click() {
    tone(55,  0.06, 0.9, 'sine',     0.002, 0.04);
    tone(1200, 0.04, 0.25, 'sine',   0.001, 0.025);
  }

  /* Hover — barely-there shimmer, cooldown prevents spam */
  function hover() {
    if (hoverCd) return;
    hoverCd = true;
    tone(920, 0.04, 0.18, 'sine', 0.003, 0.028);
    setTimeout(() => { hoverCd = false; }, 180);
  }

  /* Scroll tick — ultra-subtle, debounced */
  function scroll() {
    if (scrollCd) return;
    scrollCd = true;
    tone(1800, 0.022, 0.1, 'sine', 0.002, 0.012);
    setTimeout(() => { scrollCd = false; }, 280);
  }

  /* Success — ascending triad (Apple-inspired) */
  function success() {
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((f, i) => {
      setTimeout(() => {
        tone(f,     0.22, 0.5,  'sine', 0.01, 0.12);
        tone(f * 2, 0.12, 0.1,  'sine', 0.005, 0.08);
      }, i * 80);
    });
  }

  /* Popup open — swift whoosh + noise layer */
  function popup() {
    if (!audioUnlocked) return;
    try {
      const m = getMaster(); if (!m) return;
      const { ctx: c, gain: dest } = m;
      const osc  = c.createOscillator();
      const gain = c.createGain();
      osc.connect(gain); gain.connect(dest);
      osc.type = 'sine';
      const t = c.currentTime;
      osc.frequency.setValueAtTime(180, t);
      osc.frequency.exponentialRampToValueAtTime(520, t + 0.12);
      osc.frequency.exponentialRampToValueAtTime(480, t + 0.22);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.18, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.start(t); osc.stop(t + 0.3);
    } catch (e) {}
    noise(0.06, 0.25, 3000, 800);
  }

  /* Notification ping — gentle bell, 2-second cooldown */
  function notification() {
    if (notifCd) return;
    notifCd = true;
    tone(1046.5, 0.35, 0.45, 'sine', 0.003, 0.22);
    tone(1318.5, 0.25, 0.22, 'sine', 0.003, 0.18);
    setTimeout(() => { notifCd = false; }, 2000);
  }

  /* Page load sweep — plays only after first user interaction */
  function loading() {
    if (!audioUnlocked) return;
    try {
      const m = getMaster(); if (!m) return;
      const { ctx: c, gain: dest } = m;
      const osc  = c.createOscillator();
      const gain = c.createGain();
      osc.connect(gain); gain.connect(dest);
      osc.type = 'sine';
      const t = c.currentTime;
      osc.frequency.setValueAtTime(220, t);
      osc.frequency.exponentialRampToValueAtTime(660, t + 0.45);
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.08);
      gain.gain.linearRampToValueAtTime(0, t + 0.6);
      osc.start(t); osc.stop(t + 0.65);
    } catch (e) {}
  }

  /* Error buzz */
  function error() {
    tone(150, 0.15, 0.65, 'sawtooth', 0.003, 0.08);
    tone(120, 0.22, 0.45, 'sawtooth', 0.005, 0.1, -15);
  }

  /* Tab / navigation switch */
  function tab() {
    tone(440, 0.08, 0.28, 'sine', 0.003, 0.05);
  }

  /* ══════════════════════════════════════════════════════
     SETTINGS PANEL
  ══════════════════════════════════════════════════════ */

  function buildSettingsPanel() {
    if (document.getElementById('gls-sound-panel')) return;

    const panel = document.createElement('div');
    panel.id = 'gls-sound-panel';
    panel.setAttribute('aria-label', 'Sound settings');
    panel.innerHTML = `
      <div class="gsp-row">
        <span class="gsp-label">Sound</span>
        <button class="gsp-mute-btn" id="gsp-mute" title="Toggle mute">
          ${muteIcon(muted)}
        </button>
      </div>
      <div class="gsp-row gsp-vol-row" id="gsp-vol-row" style="${muted ? 'opacity:.4;pointer-events:none' : ''}">
        <span class="gsp-label">Volume</span>
        <input type="range" id="gsp-slider" min="0" max="100"
               value="${Math.round(volume * 100)}"
               class="gsp-slider" aria-label="Volume" />
        <span class="gsp-val" id="gsp-vol-val">${Math.round(volume * 100)}</span>
      </div>`;

    const style = document.createElement('style');
    style.textContent = `
      #gls-sound-panel{
        position:fixed;bottom:5.5rem;right:1.25rem;z-index:9999;
        background:rgba(15,15,25,.92);
        border:1px solid rgba(255,255,255,.1);
        backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);
        border-radius:1rem;padding:.875rem 1rem;
        display:none;flex-direction:column;gap:.6rem;
        min-width:210px;
        box-shadow:0 8px 32px rgba(0,0,0,.55);
        font-family:'Space Grotesk',sans-serif;
      }
      #gls-sound-panel.open{display:flex}
      .gsp-row{display:flex;align-items:center;gap:.65rem}
      .gsp-label{font-size:.78rem;color:rgba(255,255,255,.55);flex-shrink:0;width:52px}
      .gsp-mute-btn{
        background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);
        border-radius:.5rem;padding:.35rem .5rem;cursor:pointer;
        color:#fff;display:flex;align-items:center;justify-content:center;
        transition:background .2s;
      }
      .gsp-mute-btn:hover{background:rgba(255,255,255,.14)}
      .gsp-mute-btn svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
      .gsp-slider{
        flex:1;-webkit-appearance:none;appearance:none;
        height:4px;border-radius:2px;
        background:rgba(255,255,255,.18);outline:none;cursor:pointer;
      }
      .gsp-slider::-webkit-slider-thumb{
        -webkit-appearance:none;width:14px;height:14px;border-radius:50%;
        background:#a78bfa;cursor:pointer;
      }
      .gsp-slider::-moz-range-thumb{
        width:14px;height:14px;border-radius:50%;border:none;
        background:#a78bfa;cursor:pointer;
      }
      .gsp-val{font-size:.75rem;color:rgba(255,255,255,.5);width:28px;text-align:right}
    `;
    document.head.appendChild(style);
    document.body.appendChild(panel);

    const muteBtn  = panel.querySelector('#gsp-mute');
    const slider   = panel.querySelector('#gsp-slider');
    const volVal   = panel.querySelector('#gsp-vol-val');
    const volRow   = panel.querySelector('#gsp-vol-row');

    muteBtn.addEventListener('click', () => {
      muted = !muted;
      localStorage.setItem('gls_muted', String(muted));
      updateMasterVolume();
      muteBtn.innerHTML = muteIcon(muted);
      volRow.style.opacity         = muted ? '.4' : '';
      volRow.style.pointerEvents   = muted ? 'none' : '';
      /* sync navbar mute icon */
      const navIcon = document.getElementById('mute-icon');
      if (navIcon) navIcon.innerHTML = navbarMuteIcon(muted);
      if (!muted) click();
    });

    slider.addEventListener('input', () => {
      volume = parseInt(slider.value, 10) / 100;
      volVal.textContent = slider.value;
      localStorage.setItem('gls_vol', String(volume));
      if (masterGain) masterGain.gain.value = muted ? 0 : volume;
    });
  }

  function muteIcon(m) {
    return m
      ? `<svg viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`
      : `<svg viewBox="0 0 24 24"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
  }

  function navbarMuteIcon(m) {
    return m
      ? `<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M11 5L6 9H2v6h4l5 4V5z"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`
      : `<svg viewBox="0 0 24 24" style="width:20px;height:20px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
  }

  /* Toggle the floating panel */
  function togglePanel() {
    const panel = document.getElementById('gls-sound-panel');
    if (panel) panel.classList.toggle('open');
  }

  /* ── Wire navbar mute button to also open the panel ─── */
  function wireNavbar() {
    const muteBtn  = document.getElementById('btn-mute');
    const muteIcon = document.getElementById('mute-icon');
    if (!muteBtn) return;
    /* Update icon on load */
    if (muteIcon) muteIcon.innerHTML = navbarMuteIcon(muted);
    /* Replace existing listener: open panel instead of just toggling */
    muteBtn.addEventListener('click', () => {
      buildSettingsPanel();
      togglePanel();
      click();
    });
  }

  /* Build panel + wire navbar once DOM is ready */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { buildSettingsPanel(); wireNavbar(); });
  } else {
    buildSettingsPanel();
    wireNavbar();
  }

  /* Public API */
  return {
    get muted()  { return muted; },
    get volume() { return volume; },
    toggleMute() {
      muted = !muted;
      localStorage.setItem('gls_muted', String(muted));
      updateMasterVolume();
      const navIcon = document.getElementById('mute-icon');
      if (navIcon) {
        navIcon.innerHTML = navbarMuteIcon(muted);
      }
      return muted;
    },
    setVolume(v) {
      volume = Math.max(0, Math.min(1, v));
      localStorage.setItem('gls_vol', String(volume));
      if (masterGain) masterGain.gain.value = muted ? 0 : volume;
    },
    click, hover, scroll, success, popup, notification, loading, error, tab,
    unlock,
  };
})();
