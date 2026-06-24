/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio X — Custom Cursor Animation
   Smooth dot + ring with lag effect, hover/click states
═══════════════════════════════════════════════════════════ */

(function () {
  'use strict';

  /* Only run on true pointer devices (skip touch-only) */
  if (window.matchMedia('(hover: none), (pointer: coarse)').matches) return;

  /* ── Create DOM elements ─────────────────────────────── */
  var dot  = document.createElement('div');
  var ring = document.createElement('div');
  dot.id   = 'gl-cursor-dot';
  ring.id  = 'gl-cursor-ring';
  document.body.appendChild(dot);
  document.body.appendChild(ring);

  /* ── State ───────────────────────────────────────────── */
  var dotX  = 0, dotY  = 0;   // dot follows mouse instantly
  var ringX = 0, ringY = 0;   // ring lags behind
  var mouseX = 0, mouseY = 0;
  var rafId = null;
  var lag = 0.11; // 0 = instant, higher = more lag

  /* ── Animation loop ──────────────────────────────────── */
  function animate() {
    /* Ring lerps toward dot position */
    ringX += (mouseX - ringX) * lag;
    ringY += (mouseY - ringY) * lag;

    dot.style.transform  = 'translate3d(calc(' + mouseX + 'px - 50%), calc(' + mouseY + 'px - 50%), 0)';
    ring.style.transform = 'translate3d(calc(' + ringX  + 'px - 50%), calc(' + ringY  + 'px - 50%), 0)';

    rafId = requestAnimationFrame(animate);
  }

  /* ── Track mouse ─────────────────────────────────────── */
  document.addEventListener('mousemove', function (e) {
    mouseX = e.clientX;
    mouseY = e.clientY;

    /* Make cursors visible on first move */
    if (!document.body.classList.contains('gl-cursor-ready')) {
      document.body.classList.add('gl-cursor-ready');
      /* Seed ring at same position to avoid initial slide-in */
      ringX = mouseX;
      ringY = mouseY;
      if (!rafId) animate();
    }
  }, { passive: true });

  /* ── Hover detection ─────────────────────────────────── */
  var hoverTargets = 'a, button, [role="button"], input[type="submit"], label, select, .btn, .cta, .card, .plan-card, .service-card, .tag, .badge, summary';

  document.addEventListener('mouseover', function (e) {
    if (e.target.closest(hoverTargets)) {
      document.body.classList.add('gl-cursor-hover');
    }
  }, { passive: true });

  document.addEventListener('mouseout', function (e) {
    if (e.target.closest(hoverTargets)) {
      document.body.classList.remove('gl-cursor-hover');
    }
  }, { passive: true });

  /* ── Click feedback ──────────────────────────────────── */
  document.addEventListener('mousedown', function () {
    document.body.classList.add('gl-cursor-click');
  });

  document.addEventListener('mouseup', function () {
    document.body.classList.remove('gl-cursor-click');
  });

  /* ── Hide when cursor leaves window ─────────────────── */
  document.addEventListener('mouseleave', function () {
    dot.style.opacity  = '0';
    ring.style.opacity = '0';
  });

  document.addEventListener('mouseenter', function () {
    if (document.body.classList.contains('gl-cursor-ready')) {
      dot.style.opacity  = '';
      ring.style.opacity = '';
    }
  });

})();
