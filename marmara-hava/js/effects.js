/* ============================================================
   Arka plan efektleri: gökyüzü teması + canvas yağmur/kar
   ============================================================ */

const REDUCED = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export class Sky {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.mode = 'none';
    this.isDay = true;
    this.particles = [];
    this.w = 0; this.h = 0;
    this.lightningAt = 0;
    this.running = false;

    this._resize = this._resize.bind(this);
    this._tick = this._tick.bind(this);
    window.addEventListener('resize', this._resize);
    this._resize();
    this.running = true;
    requestAnimationFrame(this._tick);
  }

  _resize() {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.canvas.width = Math.floor(this.w * this.dpr);
    this.canvas.height = Math.floor(this.h * this.dpr);
    this.canvas.style.width = this.w + 'px';
    this.canvas.style.height = this.h + 'px';
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this._seed();
  }

  setCondition(kind = 'clear', isDay = true, opts = {}) {
    const mode = REDUCED ? 'none' : kind;
    const changed = mode !== this.mode;
    this.mode = mode;
    this.isDay = isDay;
    this.density = opts.density ?? 1;
    document.body.dataset.sky = kind;
    document.body.classList.toggle('is-night', !isDay);
    if (changed) this._seed();
  }

  _seed() {
    const area = this.w * this.h;
    let count = 0;
    if (this.mode === 'rain' || this.mode === 'storm') count = Math.round(Math.min(260, area / 9000) * (this.density || 1));
    if (this.mode === 'snow') count = Math.round(Math.min(200, area / 12000) * (this.density || 1));

    this.particles = Array.from({ length: count }, () => this._spawn(true));
    this.lightningAt = performance.now() + 4000 + Math.random() * 8000;
  }

  _spawn(initial = false) {
    const snow = this.mode === 'snow';
    return {
      x: Math.random() * this.w,
      y: initial ? Math.random() * this.h : (snow ? -20 : -this.h * 0.15),
      z: 0.35 + Math.random() * 0.85,
      v: snow ? 28 + Math.random() * 55 : 520 + Math.random() * 520,
      sway: Math.random() * Math.PI * 2,
      swaySpeed: 0.4 + Math.random() * 0.9,
      size: snow ? 1.1 + Math.random() * 2.6 : 7 + Math.random() * 16,
      alpha: snow ? 0.35 + Math.random() * 0.55 : 0.12 + Math.random() * 0.3
    };
  }

  _tick(now) {
    if (!this.running) return;
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    if (this.mode === 'rain' || this.mode === 'storm') {
      ctx.strokeStyle = this.isDay ? 'rgba(190,215,240,0.55)' : 'rgba(160,195,235,0.5)';
      ctx.lineCap = 'round';
      for (const p of this.particles) {
        p.y += p.v * 0.016 * p.z;
        p.x += 1.2 * p.z;
        if (p.y > this.h + 30) Object.assign(p, this._spawn());
        ctx.globalAlpha = p.alpha;
        ctx.lineWidth = 0.9 + p.z * 0.9;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - 3.2 * p.z, p.y - p.size * p.z);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (this.mode === 'storm' && now > this.lightningAt) {
        this._flash();
        this.lightningAt = now + 6000 + Math.random() * 12000;
      }
    } else if (this.mode === 'snow') {
      for (const p of this.particles) {
        p.sway += 0.016 * p.swaySpeed;
        p.y += p.v * 0.016 * p.z;
        p.x += Math.sin(p.sway) * 0.7 * p.z;
        if (p.y > this.h + 20) Object.assign(p, this._spawn());
        ctx.globalAlpha = p.alpha;
        ctx.fillStyle = this.isDay ? '#ffffff' : '#dbe9ff';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * p.z, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    requestAnimationFrame(this._tick);
  }

  _flash() {
    const el = document.getElementById('lightning');
    if (!el) return;
    el.classList.remove('flash');
    void el.offsetWidth;
    el.classList.add('flash');
  }
}

/* Fare hareketine göre hafif 3D paralaks */
export function initParallax() {
  if (REDUCED) return;
  const layers = [...document.querySelectorAll('[data-depth]')];
  if (!layers.length) return;
  let tx = 0, ty = 0, cx = 0, cy = 0;
  window.addEventListener('pointermove', e => {
    tx = (e.clientX / window.innerWidth - 0.5);
    ty = (e.clientY / window.innerHeight - 0.5);
  }, { passive: true });

  (function loop() {
    cx += (tx - cx) * 0.05;
    cy += (ty - cy) * 0.05;
    for (const el of layers) {
      const d = parseFloat(el.dataset.depth) || 1;
      el.style.transform = `translate3d(${(-cx * d * 26).toFixed(2)}px, ${(-cy * d * 18).toFixed(2)}px, 0)`;
    }
    requestAnimationFrame(loop);
  })();
}

/* 3D kart eğimi */
export function initTilt() {
  if (REDUCED || window.matchMedia('(pointer: coarse)').matches) return;
  const MAX = 7;
  document.addEventListener('pointermove', e => {
    const card = e.target.closest?.('.tilt');
    if (!card) return;
    const r = card.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    card.style.setProperty('--rx', (py * -MAX).toFixed(2) + 'deg');
    card.style.setProperty('--ry', (px * MAX).toFixed(2) + 'deg');
    card.style.setProperty('--mx', ((px + 0.5) * 100).toFixed(1) + '%');
    card.style.setProperty('--my', ((py + 0.5) * 100).toFixed(1) + '%');
  }, { passive: true });

  document.addEventListener('pointerleave', e => {
    const card = e.target.closest?.('.tilt');
    if (!card) return;
    card.style.setProperty('--rx', '0deg');
    card.style.setProperty('--ry', '0deg');
  });
}

/* Bölümler görünürken yumuşak giriş */
export function initReveal() {
  const els = document.querySelectorAll('.reveal');
  if (!('IntersectionObserver' in window)) { els.forEach(el => el.classList.add('in')); return; }
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
    }
  }, { threshold: 0.08, rootMargin: '0px 0px -40px 0px' });
  els.forEach(el => io.observe(el));
}

/* Sayaç animasyonu */
export function countUp(el, to, { dur = 900, suffix = '' } = {}) {
  if (REDUCED) { el.textContent = Math.round(to) + suffix; return; }
  const from = parseFloat(el.dataset.val || '0') || 0;
  const t0 = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const eased = 1 - Math.pow(1 - k, 3);
    const val = from + (to - from) * eased;
    el.textContent = Math.round(val) + suffix;
    if (k < 1) requestAnimationFrame(step);
    else el.dataset.val = String(to);
  };
  requestAnimationFrame(step);
}
