/* ═══════════════════════════════════════════════════════════
   GrowthLab Studio — animations.js  v2.0
   Cinematic Premium Animation Engine
   GPU-first · requestAnimationFrame · IntersectionObserver
═══════════════════════════════════════════════════════════ */

(function GLSAnimations() {
  'use strict';

  /* ── Feature detection ────────────────────────────────── */
  const isMobile      = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
  const prefersReduced= window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const isLowEnd      = (navigator.hardwareConcurrency || 4) <= 2;
  const canvasOK      = !!document.createElement('canvas').getContext;

  /* ══════════════════════════════════════════════════════
     1. AMBIENT BACKGROUND ORBS
  ══════════════════════════════════════════════════════ */
  function initAmbientOrbs() {
    if (prefersReduced || isMobile) return;
    ['ambient-orb ambient-orb-1',
     'ambient-orb ambient-orb-2',
     'ambient-orb ambient-orb-3'].forEach((cls, i) => {
      const orb = document.createElement('div');
      orb.className = cls;
      document.body.appendChild(orb);
      setTimeout(() => orb.classList.add('ready'), 200 + i * 150);
    });
  }

  /* ══════════════════════════════════════════════════════
     2. CANVAS PARTICLE SYSTEM
  ══════════════════════════════════════════════════════ */
  function initParticles() {
    if (prefersReduced || isLowEnd || !canvasOK) return;

    const canvas = document.createElement('canvas');
    canvas.id = 'particle-canvas';
    document.body.appendChild(canvas);
    const ctx = canvas.getContext('2d');

    const COUNT = isMobile ? 18 : 48;
    let W, H;

    function resize() {
      W = canvas.width  = window.innerWidth;
      H = canvas.height = window.innerHeight;
    }
    resize();

    let resizeTimer;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(resize, 200);
    }, { passive: true });

    class Particle {
      constructor(init) { this.reset(init); }
      reset(init) {
        this.x        = Math.random() * W;
        this.y        = init ? Math.random() * H : H + 8;
        this.size     = Math.random() * 1.6 + 0.4;
        this.speedY   = -(Math.random() * 0.38 + 0.08);
        this.speedX   = (Math.random() - 0.5) * 0.14;
        this.maxOp    = Math.random() * 0.3 + 0.04;
        this.opacity  = 0;
        this.life     = 0;
        this.maxLife  = Math.random() * 320 + 180;
        this.hue      = Math.random() > 0.65 ? 220 : 270;
      }
      update() {
        this.y += this.speedY;
        this.x += this.speedX;
        this.life++;
        const p = this.life / this.maxLife;
        if (p < 0.15)       this.opacity = (p / 0.15) * this.maxOp;
        else if (p > 0.72)  this.opacity = ((1 - p) / 0.28) * this.maxOp;
        else                this.opacity = this.maxOp;
        if (this.life >= this.maxLife) this.reset(false);
      }
      draw() {
        ctx.globalAlpha = this.opacity;
        ctx.fillStyle   = `hsl(${this.hue},75%,72%)`;
        ctx.shadowBlur  = 7;
        ctx.shadowColor = `hsl(${this.hue},80%,65%)`;
        ctx.beginPath();
        ctx.arc(this.x, this.y, this.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const particles = Array.from({ length: COUNT }, () => new Particle(true));
    let rafId;

    function tick() {
      ctx.clearRect(0, 0, W, H);
      ctx.shadowBlur = 0;
      particles.forEach(p => { p.update(); p.draw(); });
      ctx.globalAlpha = 1;
      ctx.shadowBlur  = 0;
      rafId = requestAnimationFrame(tick);
    }
    tick();

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) cancelAnimationFrame(rafId);
      else tick();
    });
  }

  /* ══════════════════════════════════════════════════════
     3. CINEMATIC HERO ENTRANCE
  ══════════════════════════════════════════════════════ */
  function initHeroEntrance() {
    const items = [
      { sel: '.hero-badge',  delay: 0 },
      { sel: '.hero-title',  delay: 0.16 },
      { sel: '.hero-sub',    delay: 0.30 },
      { sel: '.hero-ctas',   delay: 0.44 },
      { sel: '.hero-icons',  delay: 0.56 },
      { sel: '.hero-stats',  delay: 0.66 },
    ];

    const visible = items.map(({ sel, delay }) => ({
      el: document.querySelector(sel),
      delay,
    })).filter(({ el }) => !!el);

    /* Set initial state */
    visible.forEach(({ el, delay }) => {
      el.style.cssText += [
        'opacity:0',
        'transform:translateY(36px)',
        'filter:blur(8px)',
        `transition:opacity .75s ${delay}s cubic-bezier(0.16,1,0.3,1),transform .75s ${delay}s cubic-bezier(0.16,1,0.3,1),filter .6s ${delay}s ease`,
      ].join(';');
    });

    /* Trigger entrance after loader clears */
    const fire = () => visible.forEach(({ el }) => {
      el.style.opacity   = '1';
      el.style.transform = 'translateY(0)';
      el.style.filter    = 'blur(0)';
    });

    const loader = document.getElementById('page-loader');
    if (loader) {
      /* Wait until loader hides */
      const mo = new MutationObserver(() => {
        if (loader.classList.contains('hide')) { fire(); mo.disconnect(); }
      });
      mo.observe(loader, { attributes: true });
      /* Failsafe */
      setTimeout(fire, 900);
    } else {
      setTimeout(fire, 300);
    }
  }

  /* ══════════════════════════════════════════════════════
     4. SCROLL REVEAL (enhances script.js base reveal)
  ══════════════════════════════════════════════════════ */
  function initScrollReveal() {
    /* script.js handles the core reveal; we just ensure
       filter:blur is cleared on reveal for older browsers */
    const style = document.createElement('style');
    style.textContent = `
      .reveal.visible { filter: blur(0) !important; }
    `;
    document.head.appendChild(style);
  }

  /* ══════════════════════════════════════════════════════
     5. STAGGER GRID CHILDREN
  ══════════════════════════════════════════════════════ */
  function initStagger() {
    const selectors = [
      '.services-grid',
      '.features-grid',
      '.steps-grid',
      '.live-stats-grid',
      '.testimonials-grid',
    ];

    selectors.forEach(sel => {
      document.querySelectorAll(sel).forEach(grid => {
        grid.classList.add('stagger-children');
        const io = new IntersectionObserver(entries => {
          if (entries[0].isIntersecting) {
            grid.classList.add('visible');
            io.unobserve(grid);
          }
        }, { threshold: 0.07 });
        io.observe(grid);
      });
    });
  }

  /* ══════════════════════════════════════════════════════
     6. PARALLAX HERO LAYERS
  ══════════════════════════════════════════════════════ */
  function initParallax() {
    if (isMobile || prefersReduced) return;

    const heroGrid = document.querySelector('.hero-grid');
    const orb1     = document.querySelector('.hero-orb-1');
    const orb2     = document.querySelector('.hero-orb-2');
    const orb3     = document.querySelector('.hero-orb-3');
    let ticking    = false;

    function onScroll() {
      if (ticking) return;
      requestAnimationFrame(() => {
        const sy = window.scrollY;
        if (heroGrid) heroGrid.style.transform = `translateY(${sy * 0.25}px)`;
        if (orb1)     orb1.style.transform     = `translateY(${sy * 0.14}px)`;
        if (orb2)     orb2.style.transform     = `translateY(${sy * 0.2}px)`;
        if (orb3)     orb3.style.transform     = `translateY(${sy * 0.1}px)`;
        ticking = false;
      });
      ticking = true;
    }

    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ══════════════════════════════════════════════════════
     7. CARD CURSOR-FOLLOW GLOW
  ══════════════════════════════════════════════════════ */
  function initCardGlow() {
    if (isMobile) return;

    document.querySelectorAll('.service-card, .feature-card').forEach(card => {
      card.addEventListener('mousemove', e => {
        const r  = card.getBoundingClientRect();
        const cx = ((e.clientX - r.left) / r.width)  * 100;
        const cy = ((e.clientY - r.top)  / r.height) * 100;
        card.style.setProperty('--cx', cx + '%');
        card.style.setProperty('--cy', cy + '%');
      });
    });
  }

  /* ══════════════════════════════════════════════════════
     8. 3D TILT ON CARDS
  ══════════════════════════════════════════════════════ */
  function initCardTilt() {
    if (isMobile || prefersReduced) return;

    const cards = document.querySelectorAll(
      '.service-card, .step-content, .live-stat-card, .glass-card'
    );

    cards.forEach(card => {
      card.addEventListener('mousemove', e => {
        const r  = card.getBoundingClientRect();
        const x  = (e.clientX - r.left - r.width  / 2) / r.width;
        const y  = (e.clientY - r.top  - r.height / 2) / r.height;
        card.style.transform = `perspective(700px) rotateY(${x * 7}deg) rotateX(${-y * 7}deg) translateY(-6px) scale(1.02)`;
      });
      card.addEventListener('mouseleave', () => {
        card.style.transform = '';
      });
    });
  }

  /* ══════════════════════════════════════════════════════
     9. MAGNETIC BUTTONS
  ══════════════════════════════════════════════════════ */
  function initMagneticButtons() {
    if (isMobile || prefersReduced) return;

    document.querySelectorAll('.btn-primary, .btn-wa, .btn-wa-full').forEach(btn => {
      btn.addEventListener('mousemove', e => {
        const r = btn.getBoundingClientRect();
        const x = e.clientX - r.left - r.width  / 2;
        const y = e.clientY - r.top  - r.height / 2;
        btn.style.transform = `translate(${x * 0.22}px, ${y * 0.22}px) translateY(-2px)`;
      });
      btn.addEventListener('mouseleave', () => {
        btn.style.transform = '';
      });
    });
  }

  /* ══════════════════════════════════════════════════════
     10. SCROLL DOWN INDICATOR
  ══════════════════════════════════════════════════════ */
  function initScrollIndicator() {
    if (isMobile) return;
    const hero = document.getElementById('hero');
    if (!hero) return;

    const ind = document.createElement('div');
    ind.className = 'scroll-indicator';
    ind.innerHTML = `
      <div class="scroll-indicator-mouse">
        <div class="scroll-indicator-wheel"></div>
      </div>
      <span class="scroll-indicator-text">Scroll</span>
    `;
    hero.appendChild(ind);

    let lastOpacity = '1';
    window.addEventListener('scroll', () => {
      const op = window.scrollY > 100 ? '0' : '1';
      if (op !== lastOpacity) { ind.style.opacity = op; lastOpacity = op; }
    }, { passive: true });
  }

  /* ══════════════════════════════════════════════════════
     11. RIPPLE ON ALL PRIMARY BUTTONS
  ══════════════════════════════════════════════════════ */
  function initRipple() {
    document.querySelectorAll('.btn-primary, .btn-wa-full, .btn-claim').forEach(btn => {
      btn.style.position = 'relative';
      btn.style.overflow = 'hidden';
      btn.addEventListener('click', e => {
        const r   = btn.getBoundingClientRect();
        const rip = document.createElement('span');
        rip.className  = 'ripple-effect';
        rip.style.left = (e.clientX - r.left) + 'px';
        rip.style.top  = (e.clientY - r.top)  + 'px';
        btn.appendChild(rip);
        rip.addEventListener('animationend', () => rip.remove());
      });
    });
  }

  /* ══════════════════════════════════════════════════════
     12. CINEMATIC LOADER UPGRADE
  ══════════════════════════════════════════════════════ */
  function upgradeLoader() {
    const text = document.querySelector('.loader-text');
    if (!text || prefersReduced) return;

    const original = text.textContent;
    text.textContent = '';
    let i = 0;
    const speed = 55;
    const type  = setInterval(() => {
      text.textContent += original[i++];
      if (i >= original.length) clearInterval(type);
    }, speed);
  }

  /* ══════════════════════════════════════════════════════
     13. COUNTER NUMBER SPARKLE
  ══════════════════════════════════════════════════════ */
  function initCounterSparkle() {
    document.querySelectorAll('[data-count]').forEach(el => {
      const io = new IntersectionObserver(entries => {
        if (entries[0].isIntersecting) {
          el.classList.add('count-animated');
          el.addEventListener('animationend', () => el.classList.remove('count-animated'), { once: true });
          io.unobserve(el);
        }
      }, { threshold: 0.5 });
      io.observe(el);
    });
  }

  /* ══════════════════════════════════════════════════════
     14. SMOOTH SECTION ENTRANCE OBSERVER
  ══════════════════════════════════════════════════════ */
  function initSectionObserver() {
    const sections = document.querySelectorAll('section');
    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          entry.target.classList.add('section-active');
        }
      });
    }, { threshold: 0.04 });
    sections.forEach(s => io.observe(s));
  }

  /* ══════════════════════════════════════════════════════
     15. OFFER POPUP SOUND + ANIMATION SYNC
  ══════════════════════════════════════════════════════ */
  function initPopupSync() {
    const overlay = document.getElementById('offer-popup-overlay');
    if (!overlay) return;

    /* When overlay becomes visible, fire popup sound */
    const io = new IntersectionObserver(entries => {
      if (entries[0].isIntersecting && typeof Sound !== 'undefined') {
        Sound.popup();
        io.unobserve(overlay);
      }
    }, { threshold: 0.5 });
    io.observe(overlay);
  }

  /* ══════════════════════════════════════════════════════
     16. HERO BADGE — CONTINUOUS SHIMMER
  ══════════════════════════════════════════════════════ */
  function initBadgeShimmer() {
    const badge = document.querySelector('.hero-badge');
    if (!badge || prefersReduced) return;
    badge.style.animation = 'none';
    badge.style.overflow  = 'hidden';
    const shimmer = document.createElement('span');
    shimmer.style.cssText = `
      position:absolute;inset:0;
      background:linear-gradient(90deg,transparent 0%,rgba(255,255,255,.18) 50%,transparent 100%);
      background-size:200% 100%;
      animation:badgeShimmer 2.8s ease-in-out infinite;
      pointer-events:none;border-radius:inherit;
    `;
    badge.style.position = 'relative';
    badge.appendChild(shimmer);

    const style = document.createElement('style');
    style.textContent = `@keyframes badgeShimmer{0%,100%{background-position:200% 0}50%{background-position:-200% 0}}`;
    document.head.appendChild(style);
  }

  /* ══════════════════════════════════════════════════════
     17. SMOOTH CURSOR GLOW (enhanced)
  ══════════════════════════════════════════════════════ */
  function initCursorGlow() {
    if (isMobile) return;
    const glow = document.getElementById('cursor-glow');
    if (!glow || !window.matchMedia('(hover: hover)').matches) {
      if (glow) glow.style.display = 'none';
      return;
    }

    let rx = window.innerWidth / 2, ry = window.innerHeight / 2;
    let tx = rx, ty = ry;
    const EASE = 0.075;

    document.addEventListener('mousemove', e => {
      tx = e.clientX; ty = e.clientY;
    }, { passive: true });

    (function loop() {
      rx += (tx - rx) * EASE;
      ry += (ty - ry) * EASE;
      glow.style.transform = `translate(${rx}px, ${ry}px) translate(-50%,-50%)`;
      requestAnimationFrame(loop);
    })();
  }

  /* ══════════════════════════════════════════════════════
     18. SMOOTH NAV LINK UNDERLINE (wired via CSS)
     + active section highlighting
  ══════════════════════════════════════════════════════ */
  function initNavHighlight() {
    if (prefersReduced) return;

    const sections = ['hero','services','calculator','order','faq','contact'];
    const links    = document.querySelectorAll('.nav-links a[data-scroll]');
    if (!links.length) return;

    const io = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const id = entry.target.id;
        links.forEach(a => {
          const match = a.dataset.scroll === '#' + id;
          a.style.color = match ? '#c4b5fd' : '';
        });
      });
    }, { threshold: 0.4, rootMargin: '-80px 0px -60% 0px' });

    sections.forEach(id => {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    });
  }

  /* ══════════════════════════════════════════════════════
     19. SERVICE CARD — CLICK SCALE FEEDBACK
  ══════════════════════════════════════════════════════ */
  function initCardClick() {
    document.querySelectorAll('.service-card').forEach(card => {
      card.addEventListener('pointerdown', () => {
        card.style.transition = 'transform .12s ease';
        card.style.transform  = 'scale(0.96)';
      });
      card.addEventListener('pointerup', () => {
        card.style.transition = '';
        card.style.transform  = '';
      });
      card.addEventListener('pointerleave', () => {
        card.style.transition = '';
        card.style.transform  = '';
      });
    });
  }

  /* ══════════════════════════════════════════════════════
     20. FAQ SMOOTH ACCORDION HEIGHT
  ══════════════════════════════════════════════════════ */
  function initFAQSmooth() {
    document.querySelectorAll('.faq-item').forEach(item => {
      const answer = item.querySelector('.faq-a');
      if (!answer) return;

      /* Let CSS handle it via max-height trick */
      answer.style.overflow   = 'hidden';
      answer.style.maxHeight  = '0';
      answer.style.opacity    = '0';
      answer.style.transition = 'max-height .42s cubic-bezier(0,0,.2,1), opacity .35s ease';

      item.addEventListener('click', () => {
        const isOpen = item.classList.contains('open');
        /* Close all */
        document.querySelectorAll('.faq-item.open').forEach(other => {
          const a = other.querySelector('.faq-a');
          if (a) { a.style.maxHeight = '0'; a.style.opacity = '0'; }
          other.classList.remove('open');
        });
        /* Open clicked */
        if (!isOpen && answer) {
          answer.style.maxHeight = answer.scrollHeight + 'px';
          answer.style.opacity   = '1';
          item.classList.add('open');
        }
      });
    });
  }

  /* ══════════════════════════════════════════════════════
     INIT
  ══════════════════════════════════════════════════════ */
  function init() {
    upgradeLoader();
    initAmbientOrbs();
    initParticles();
    initHeroEntrance();
    initScrollReveal();
    initStagger();
    initScrollIndicator();
    initParallax();
    initCardGlow();
    initCardTilt();
    initMagneticButtons();
    initRipple();
    initCounterSparkle();
    initSectionObserver();
    initBadgeShimmer();
    initCursorGlow();
    initNavHighlight();
    initCardClick();
    initFAQSmooth();
    setTimeout(initPopupSync, 100);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
