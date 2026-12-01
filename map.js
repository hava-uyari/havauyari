/* ============================================================
   Marmara Hava Haritası — Leaflet + OWM katmanları + RainViewer
   radar animasyonu + kendi kar birikimi ızgaramız
   ============================================================ */

import { CONFIG, MAP_LAYERS, REGIONS } from './config.js';
import { PROVINCES } from './provinces.js';
import { owmTileUrl, accumGrid, phaseGrid, pointWeather, cityTemps } from './api.js';
import { fromWmo, weatherInfo, r0, windDir, windKmh, fmtTime, precipPower } from './logic.js';

const BASE = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}';
const ATTR = 'Tiles &copy; Esri · Veri: OpenWeatherMap / RainViewer / Open-Meteo';

// Marmara görünümünde önce bu iller etiketlenir (eski görünüm korunur),
// ardından Türkiye genelinde büyük şehirler önceliklidir.
const LABEL_FIRST = [
  'İstanbul', 'Edirne', 'Kırklareli', 'Tekirdağ', 'Çanakkale', 'Balıkesir', 'Bursa',
  'Yalova', 'Kocaeli', 'Sakarya', 'Bilecik', 'Düzce', 'Bolu', 'Eskişehir',
  'İzmir', 'Manisa', 'Kütahya',
  'Ankara', 'Antalya', 'Adana', 'Mersin', 'Konya', 'Gaziantep', 'Şanlıurfa',
  'Diyarbakır', 'Kayseri', 'Samsun', 'Trabzon', 'Erzurum', 'Van', 'Malatya',
  'Denizli', 'Muğla', 'Aydın', 'Hatay', 'Kahramanmaraş', 'Ordu', 'Rize',
  'Zonguldak', 'Kastamonu', 'Sinop', 'Afyon', 'Isparta', 'Burdur', 'Uşak',
  'Aksaray', 'Niğde', 'Nevşehir', 'Kırşehir', 'Kırıkkale', 'Yozgat', 'Sivas',
  'Tokat', 'Amasya', 'Çorum', 'Çankırı', 'Karabük', 'Bartın', 'Kars', 'Ağrı',
  'Elazığ', 'Muş', 'Bitlis', 'Bingöl', 'Hakkari', 'Iğdır', 'Ardahan', 'Tunceli',
  'Erzincan', 'Bayburt', 'Gümüşhane', 'Artvin', 'Giresun', 'Mardin', 'Batman',
  'Adıyaman', 'Siirt', 'Şırnak', 'Kilis'
];

const LEGENDS = {
  radar: {
    title: 'Radar yansıması (dBZ)',
    type: 'grad',
    colors: ['#0b3d91', '#1e88e5', '#26c6da', '#66bb6a', '#d4e157', '#ffca28', '#ff7043', '#e53935', '#8e24aa'],
    labels: ['Zayıf', 'Orta', 'Güçlü', 'Çok güçlü']
  },
  precip: {
    title: 'Yağış (mm/sa)',
    type: 'grad',
    colors: ['rgba(120,200,255,0)', '#7dd3fc', '#38bdf8', '#2563eb', '#7c3aed', '#db2777'],
    labels: ['0', '2', '5', '10', '20+']
  },
  temp: {
    title: 'Sıcaklık (°C)',
    type: 'grad',
    colors: ['#4c1d95', '#2563eb', '#06b6d4', '#22c55e', '#facc15', '#f97316', '#dc2626'],
    labels: ['-20', '0', '10', '20', '30', '40']
  },
  wind: {
    title: 'Rüzgar (m/s)',
    type: 'grad',
    colors: ['#0ea5e9', '#22d3ee', '#a3e635', '#facc15', '#fb923c', '#ef4444'],
    labels: ['0', '5', '10', '15', '20+']
  },
  clouds: {
    title: 'Bulutluluk (%)',
    type: 'grad',
    colors: ['rgba(255,255,255,0.08)', '#94a3b8', '#e2e8f0', '#ffffff'],
    labels: ['0', '50', '100']
  },
  snow: {
    title: 'Kar birikimi (cm)',
    type: 'steps',
    steps: [
      ['#38bdf8', '0–1'], ['#22c55e', '1–3'], ['#facc15', '3–6'],
      ['#f97316', '6–12'], ['#ef4444', '12–25'], ['#a855f7', '25+']
    ]
  }
};

/** Gün sayısına göre kar birikimi eşikleri (cm). 2 gün tabanı: 1/3/6/12/25. */
const SNOW_STEPS = {
  1: [0.5, 1.5, 4, 8, 15],
  2: [1, 3, 6, 12, 25],
  5: [3, 8, 15, 30, 60],
  10: [5, 15, 30, 60, 120]
};

const SNOW_COLORS = ['#38bdf8', '#22c55e', '#facc15', '#f97316', '#ef4444', '#a855f7'];

function snowThresholds(days = 2) {
  return SNOW_STEPS[days] || SNOW_STEPS[2];
}

function snowColor(cm, days = 2) {
  const [a, b, c, d, e] = snowThresholds(days);
  if (cm < 0.2) return null;
  if (cm < a) return 'rgba(56,189,248,0.50)';
  if (cm < b) return 'rgba(34,197,94,0.54)';
  if (cm < c) return 'rgba(250,204,21,0.58)';
  if (cm < d) return 'rgba(249,115,22,0.60)';
  if (cm < e) return 'rgba(239,68,68,0.62)';
  return 'rgba(168,85,247,0.64)';
}

/** Kar lejantı: eşikler seçilen gün sayısına göre ölçeklenir. */
function snowSteps(days = 2) {
  const t = snowThresholds(days);
  const f = n => String(n).replace('.', ',');
  const labels = [
    `0–${f(t[0])}`, `${f(t[0])}–${f(t[1])}`, `${f(t[1])}–${f(t[2])}`,
    `${f(t[2])}–${f(t[3])}`, `${f(t[3])}–${f(t[4])}`, `${f(t[4])}+`
  ];
  return SNOW_COLORS.map((c, i) => [c, labels[i]]);
}

/** Kar birikimini "kardan adam / trafik" açısından yorumlar. */
function snowAdvice(cm) {
  if (cm < 1) return {
    emoji: '❄', title: 'İnce bir örtü',
    text: '1 cm karda kardan adam yapılmaz; sadece ince bir örtü oluşur. Yollar genelde açık kalır.'
  };
  if (cm < 3) return {
    emoji: '❄', title: 'İnce örtü',
    text: 'Kardan adam yapılmaz; çatı ve kaldırımlarda ince bir örtü oluşur. Yollar kaygan olabilir.'
  };
  if (cm < 5) return {
    emoji: '⛄', title: 'Kardan adam yapılabilir',
    text: 'Kardan adam için yeterli kar var. Ana yollar açık kalır, ara sokaklar kaygan olabilir.'
  };
  if (cm < 10) return {
    emoji: '⛄', title: 'İyi kar',
    text: 'Kardan adam ve kartopu için ideal. Trafikte yavaşla; kış lastiği önerilir.'
  };
  if (cm < 20) return {
    emoji: '🚗', title: 'Yoğun kar',
    text: 'Trafikte aksamalar olabilir, okullar tatil edilebilir. Zincir/kış lastiği şart; zorunlu değilse yola çıkma.'
  };
  return {
    emoji: '🚨', title: 'Ekstrem kar',
    text: 'Trafik kilitlenebilir, yollar kapanabilir. Zorunlu olmadıkça dışarı çıkma.'
  };
}

const fmtCm = cm => (Math.round((cm || 0) * 10) / 10).toFixed(1).replace('.', ',');
const rnd1 = n => Math.round((n || 0) * 10) / 10;

/**
 * Bulut rengi: kar üreten bulut sarı, yağmur üreten bulut mavi,
 * diğer bulutlar yarı saydam gri. Alfa bulutluluk yüzdesine bağlı.
 */
function cloudColor(p) {
  const cl = p.cloud ?? 0;
  if (cl < 8) return null;
  const a = Math.min(0.6, 0.1 + (cl / 100) * 0.52);
  const precip = p.precip ?? 0;
  const temp = p.temp ?? 99;
  const snowy = (p.snow ?? 0) > 0.05 || (temp <= 0.5 && precip > 0.05);
  if (snowy) return `rgba(250,204,21,${a})`;
  if (precip > 0.05 && temp > 0.5) return `rgba(59,130,246,${Math.min(0.55, a)})`;
  return `rgba(148,163,184,${Math.min(0.3, a * 0.5)})`;
}

/** Birikmiş yağmur (mm) → 5 kademeli renk. */
function rainColor(mm, days = 1) {
  const d = Math.max(1, days);
  if (mm < 0.2) return null;
  if (mm < 2.5 * d) return 'rgba(59,130,246,0.48)';
  if (mm < 10 * d) return 'rgba(34,197,94,0.52)';
  if (mm < 25 * d) return 'rgba(250,204,21,0.56)';
  if (mm < 50 * d) return 'rgba(249,115,22,0.60)';
  return 'rgba(220,38,38,0.62)';
}

function rainSteps(days = 1) {
  const d = Math.max(1, days);
  return [
    ['#3b82f6', `0–${Math.round(2.5 * d)}`],
    ['#22c55e', `${Math.round(2.5 * d)}–${Math.round(10 * d)}`],
    ['#facc15', `${Math.round(10 * d)}–${Math.round(25 * d)}`],
    ['#f97316', `${Math.round(25 * d)}–${Math.round(50 * d)}`],
    ['#dc2626', `${Math.round(50 * d)}+`]
  ];
}

const INTENSITY_ITEMS = [
  ['#3b82f6', 'Hafif'],
  ['#22c55e', 'Orta kuvvetli'],
  ['#facc15', 'Kuvvetli'],
  ['#f97316', 'Çok kuvvetli'],
  ['#dc2626', 'Ekstrem']
];

export class WeatherMap {
  constructor(root) {
    this.root = root;
    this.mapEl = root.querySelector('#map');
    this.layerKey = 'radar';
    this.radar = null;
    this.radarFrames = [];
    this.radarIdx = 0;
    this.radarTimer = null;
    this.playing = true;
    this.owmLayer = null;
    this.snowLayer = null;
    this.snowData = null;
    this._snowSeq = 0;
    this._snowTimer = null;
    this.snowDays = 2;
    this.snowModel = 'ecmwf';

    this.rainLayer = null;
    this.rainData = null;
    this.rainBase = null;
    this._rainSeq = 0;
    this._rainTimer = null;
    this.precipDays = 0;
    this.precipDay = 0;          // 1..10: günlük görünüm, 0: toplam/anlık

    this.snowfallLayer = null;
    this.snowfallData = null;
    this.snowfallBase = null;
    this.snowfallView = null;
    this._snowfallSeq = 0;
    this.snowfallDay = 0;        // 0..9
    this.snowfallPlaying = false;
    this._snowfallTimer = null;

    this.cloudLayer = null;
    this.cloudData = null;
    this._cloudSeq = 0;
    this._cloudTimer = null;

    this._anim = null;
    this._animTimer = null;
    this._animSeq = 0;
    this._animSpriteCache = null;

    this.phaseLayer = null;
    this.rainPhaseLayer = null;
    this.phaseData = null;
    this._phaseSeq = 0;
    this._phaseTimer = null;
    this._phaseText = '';
    this._phaseRegion = '';

    this._radarNoteText = '';
    this._radarNoteTimer = null;
    this._radarCoverage = new Map();
    this._activeRadarLayer = null;
    this._visibleRadarLayer = null;
    this._prevRadarTimer = null;
    this._frameFadeTimer = null;
    this.radarEchoes = [];
    this._radarMeasured = false;
    this._radarWeakOnly = false;
    this._radarPromise = null;
    this.radarFetchedAt = 0;

    this.labelsOn = true;
    this.region = REGIONS.find(r => r.name === 'Marmara') || REGIONS[0];
    this.probe = null;
    this.probeMarker = null;
    this.ready = false;
  }

  async init() {
    if (this.ready) return;
    this.map = L.map(this.mapEl, {
      center: [CONFIG.center.lat, CONFIG.center.lon],
      zoom: CONFIG.zoom,
      minZoom: 5,
      maxZoom: 12,
      zoomControl: false,
      attributionControl: true,
      worldCopyJump: false,
    });

    L.tileLayer(BASE, { attribution: ATTR, maxZoom: 12, maxNativeZoom: 16 }).addTo(this.map);

    ['owm', 'cloud', 'snow', 'radar', 'phase', 'borders', 'labels'].forEach((name, i) => {
      const pane = this.map.createPane(name);
      pane.style.zIndex = String(410 + i * 10);
      // Etiketlerdeki kar notu düğmesi tıklanabilsin; diğer katmanlar tıklamayı geçirsin.
      pane.style.pointerEvents = name === 'labels' ? 'auto' : 'none';
    });

    L.control.zoom({ position: 'bottomright' }).addTo(this.map);

    this._buildUI();
    this._bindMapEvents();
    this._bindLegendFit();
    await this._loadBorders();
    this._addLabels();
    this._bindLabelClicks();
    this._setLayer('radar', { silent: true });
    this.ready = true;

    if (this._pendingMarker) {
      const p = this._pendingMarker;
      this._pendingMarker = null;
      this.setUserMarker(p.lat, p.lon, p.name);
      this.map.setView([p.lat, p.lon], 8);
    }

    // harita boyutu oturana kadar düzelt
    setTimeout(() => this.map.invalidateSize(), 350);
    window.addEventListener('resize', () => this.map.invalidateSize());
    this._bindVisibility();
  }

  /** Lejant uzun olduğunda katman düğmeleriyle çakışmasın. */
  _bindLegendFit() {
    const box = this.root.querySelector('#mapLegend');
    if (!box || typeof ResizeObserver === 'undefined') return;
    const fit = () => {
      const tall = box.offsetHeight > this.mapEl.clientHeight * 0.42;
      this.root.classList.toggle('legend-tall', tall);
    };
    this._legendRO = new ResizeObserver(fit);
    this._legendRO.observe(box);
    fit();
  }

  /** Sekme arka plandayken veya harita ekranda değilken radar ağ trafiğini durdur. */
  _bindVisibility() {
    this._resumeRadar = false;
    const pause = () => {
      if (this.playing) this._resumeRadar = true;
      this.playing = false;
      this.stopRadar();
      this._updatePlayBtn();
    };
    const resume = () => {
      if (this._resumeRadar && this.layerKey === 'radar' && this.radarLayers?.length) {
        this._resumeRadar = false;
        this.startRadar();
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pause();
      else resume();
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(entries => {
        if (entries[0]?.isIntersecting) resume();
        else pause();
      }, { threshold: 0 }).observe(this.mapEl);
    }
  }

  /* ---------------- UI ---------------- */

  _buildUI() {
    const chips = this.root.querySelector('#mapLayers');
    chips.innerHTML = MAP_LAYERS.map(l => `
      <button class="chip" data-layer="${l.key}" type="button">
        <span class="chip-ico">${chipIcon(l.icon)}</span>${l.label}
      </button>`).join('');

    chips.addEventListener('click', e => {
      const btn = e.target.closest('[data-layer]');
      if (!btn) return;
      this._setLayer(btn.dataset.layer);
    });

    chips.insertAdjacentHTML('beforeend', `
      <button class="chip chip-action" id="mapAnimBtn" type="button">
        <span class="chip-ico">${chipIcon('spark')}</span>Animasyon
      </button>
      <button class="chip chip-action" id="mapAskBtn" type="button">
        <span class="chip-ico">${chipIcon('ask')}</span>Hava uyarı
      </button>`);
    this.root.querySelector('#mapAnimBtn').addEventListener('click', () => this._openAnimPanel());
    this.root.querySelector('#mapAskBtn').addEventListener('click', () => this._openAskPanel());

    this.root.querySelector('#mapRegions').innerHTML = REGIONS.map(r =>
      `<button class="region-btn ${r.name === this.region.name ? 'active' : ''}" data-region="${r.name}" type="button">${r.label || r.name}</button>`
    ).join('');

    this.root.querySelector('#mapRegions').addEventListener('click', e => {
      const btn = e.target.closest('[data-region]');
      if (!btn) return;
      const r = REGIONS.find(x => x.name === btn.dataset.region);
      if (r) this._setRegion(r);
    });

    const bar = this.root.querySelector('#radarBar');
    bar.innerHTML = `
      <button class="radar-play" id="radarPlay" type="button" aria-label="Radar animasyonu">${iconPause()}</button>
      <input id="radarRange" class="radar-range" type="range" min="0" max="0" value="0" step="1" aria-label="Radar zamanı">
      <span class="radar-time" id="radarTime">—</span>`;

    bar.querySelector('#radarPlay').addEventListener('click', () => this.toggleRadar());
    bar.querySelector('#radarRange').addEventListener('input', e => {
      this.playing = false;
      this._updatePlayBtn();
      this._showFrame(+e.target.value);
    });

    this.root.querySelector('#mapFull').addEventListener('click', () => {
      this.root.classList.toggle('expanded');
      setTimeout(() => this.map.invalidateSize(), 320);
    });

    this.root.querySelector('#mapLabels').addEventListener('change', e => {
      this.labelsOn = e.target.checked;
      this.labels?.getElement?.().classList.toggle('hidden', !this.labelsOn);
      if (this.labels) this.labels.eachLayer(l => l.getElement?.()?.classList.toggle('hidden', !this.labelsOn));
    });

    this.root.addEventListener('click', e => {
      const link = e.target.closest('.legend-link');
      if (link) {
        this.map.flyTo([+link.dataset.lat, +link.dataset.lon], 9, { duration: 0.9 });
        return;
      }
      const days = e.target.closest('[data-days]');
      if (days) { this.snowDays = +days.dataset.days; this._reloadSnow(); return; }
      const model = e.target.closest('[data-model]');
      if (model) { this.snowModel = model.dataset.model; this._reloadSnow(); this._reloadSnowfall(); return; }
      const pday = e.target.closest('[data-pday]');
      if (pday) { this._setPrecipDay(+pday.dataset.pday); return; }
      const pmode = e.target.closest('[data-pmode]');
      if (pmode) { this.precipDay = 0; this.precipDays = 0; this._reloadPrecip(); return; }
      const pdays = e.target.closest('[data-pdays]');
      if (pdays) { this._setPrecipTotal(+pdays.dataset.pdays); return; }
      const sday = e.target.closest('[data-sday]');
      if (sday) {
        this.stopSnowfallPlay();
        this.snowfallDay = +sday.dataset.sday - 1;
        this._drawSnowfall();
        return;
      }
    });

    const col = this.root.querySelector('#intensityCol');
    if (col) {
      col.innerHTML = `<div class="intensity-title">Yağış gücü</div>
        <div class="intensity-bar">${INTENSITY_ITEMS.map(([c, l]) =>
          `<span><i style="background:${c}"></i>${l}</span>`).join('')}</div>`;
    }

    this._buildActionUI();
  }

  /** Animasyon / hava asistanı panelleri ve kar yağışı zaman çubuğu. */
  _buildActionUI() {
    const body = this.mapEl.parentElement;

    const snowBar = this.root.querySelector('#snowBar');
    snowBar.innerHTML = `
      <button class="radar-play" id="snowPlay" type="button" aria-label="Kar yağışı animasyonu">${iconPlay()}</button>
      <input id="snowRange" class="radar-range" type="range" min="0" max="9" value="0" step="1" aria-label="Kar yağışı günü">
      <span class="radar-time" id="snowTime">—</span>`;
    snowBar.querySelector('#snowPlay').addEventListener('click', () => this.toggleSnowfallPlay());
    snowBar.querySelector('#snowRange').addEventListener('input', e => {
      this.stopSnowfallPlay();
      this.snowfallDay = +e.target.value;
      this._drawSnowfall();
    });

    body.insertAdjacentHTML('beforeend', `
      <div class="anim-panel glass" id="animPanel" hidden>
        <div class="anim-head">
          <b>3D hava animasyonu</b>
          <button class="anim-x" type="button" data-close="anim" aria-label="Kapat">✕</button>
        </div>
        <p class="anim-sub">Konuyu ve bölgeyi seç; harita üzerinde akış animasyonu oluşsun.</p>
        <div class="anim-label">Konu</div>
        <div class="anim-opts" id="animTopics">${MAP_LAYERS.map(l =>
          `<button type="button" data-topic="${l.key}">${l.label}</button>`).join('')}</div>
        <div class="anim-label">Bölge</div>
        <div class="anim-opts" id="animRegions">${REGIONS.map(r =>
          `<button type="button" data-aregion="${r.name}">${r.label || r.name}</button>`).join('')}</div>
        <button class="btn primary wide" id="animCreate" type="button">Animasyonu oluştur</button>
        <p class="anim-note">Animasyon tarayıcıda anlık üretilir; video indirmez.</p>
      </div>

      <div class="anim-panel ask-panel glass" id="askPanel" hidden>
        <div class="anim-head">
          <b>Hava asistanı</b>
          <button class="anim-x" type="button" data-close="ask" aria-label="Kapat">✕</button>
        </div>
        <p class="anim-sub" id="askSub">Open-Meteo modeline göre yanıtlar.</p>
        <div class="ask-chips" id="askChips">
          <button type="button">Yarın yağış var mı?</button>
          <button type="button">Kar ne zaman?</button>
          <button type="button">Ne giysem?</button>
          <button type="button">Rüzgar ne kadar?</button>
        </div>
        <form class="ask-form" id="askForm">
          <input id="askInput" type="text" placeholder="Hava ile ilgili sorunu yaz…" autocomplete="off" aria-label="Hava sorusu">
          <button type="submit">Sor</button>
        </form>
        <div class="ask-answer" id="askAnswer">Sorunu yaz; seçili bölgenin tahminine göre yanıtlayayım.</div>
      </div>

      <canvas class="map-anim-canvas" id="mapAnimCanvas" hidden></canvas>
      <div class="anim-hud" id="animHud" hidden>
        <div class="anim-hud-main">
          <span class="anim-hud-dot"></span>
          <span id="animInfo">Animasyon hazırlanıyor…</span>
        </div>
        <div class="anim-hud-actions">
          <button type="button" id="animToggle">Duraklat</button>
          <button type="button" id="animClose">✕</button>
        </div>
        <div class="anim-progress"><i id="animProgress"></i></div>
      </div>`);

    const anim = this.root.querySelector('#animPanel');
    anim.querySelector('#animTopics').addEventListener('click', e => {
      const b = e.target.closest('[data-topic]');
      if (!b) return;
      anim.querySelectorAll('[data-topic]').forEach(x => x.classList.toggle('active', x === b));
    });
    anim.querySelector('#animRegions').addEventListener('click', e => {
      const b = e.target.closest('[data-aregion]');
      if (!b) return;
      anim.querySelectorAll('[data-aregion]').forEach(x => x.classList.toggle('active', x === b));
    });
    anim.querySelector('[data-close="anim"]').addEventListener('click', () => { anim.hidden = true; });
    anim.querySelector('#animCreate').addEventListener('click', () => this._startAnimation());

    const ask = this.root.querySelector('#askPanel');
    ask.querySelector('[data-close="ask"]').addEventListener('click', () => { ask.hidden = true; });
    ask.querySelector('#askChips').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      ask.querySelector('#askInput').value = b.textContent;
      this._askAI(b.textContent);
    });
    ask.querySelector('#askForm').addEventListener('submit', e => {
      e.preventDefault();
      const q = ask.querySelector('#askInput').value.trim();
      if (q) this._askAI(q);
    });

    this.root.querySelector('#animToggle').addEventListener('click', () => {
      if (!this._anim) return;
      this._anim.paused = !this._anim.paused;
      this.root.querySelector('#animToggle').textContent = this._anim.paused ? 'Devam' : 'Duraklat';
    });
    this.root.querySelector('#animClose').addEventListener('click', () => this._stopAnimation());
  }

  /* ---------------- bölgeler ---------------- */

  _setRegion(r) {
    if (!r) return;
    this._stopAnimation();
    this.region = r;
    this.root.querySelectorAll('.region-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.region === r.name));
    this.map.flyTo([r.lat, r.lon], r.zoom, { duration: 1.1 });

    // kar katmanı açıksa yeni bölgenin ızgarasını yükle
    // (hızlı bölge geçişlerinde tek istek kalsın diye kısa gecikme)
    if (this.layerKey === 'snow') {
      clearTimeout(this._snowTimer);
      this._snowTimer = setTimeout(() => {
        if (this.layerKey !== 'snow') return;
        this._reloadSnow();
      }, 650);
    }

    // yağış birikimi açıksa yeni bölgenin ızgarasını yükle
    if (this.layerKey === 'precip' && (this.precipDays > 0 || this.precipDay > 0)) {
      clearTimeout(this._rainTimer);
      this._rainTimer = setTimeout(() => {
        if (this.layerKey !== 'precip' || (this.precipDays === 0 && this.precipDay === 0)) return;
        this._reloadPrecip();
      }, 650);
    }

    // günlük kar yağışı açıksa yeni bölge
    if (this.layerKey === 'snowfall') {
      clearTimeout(this._snowfallTimer);
      this._snowfallTimer = setTimeout(() => {
        if (this.layerKey !== 'snowfall') return;
        this._reloadSnowfall();
      }, 650);
    }

    // bulut katmanı yeni bölgeye göre yenilensin
    if (this.layerKey === 'clouds') {
      clearTimeout(this._cloudTimer);
      this._cloudTimer = setTimeout(() => {
        if (this.layerKey !== 'clouds') return;
        this._reloadClouds();
      }, 650);
    }

    // radar / yağış türü rozetleri yeni bölgeye göre yenilensin
    this._removeProbe();
    this.phaseData = null;
    this._phaseRegion = '';
    this.radarEchoes = [];
    this._radarMeasured = false;
    this._radarWeakOnly = false;
    if (this.layerKey === 'radar') {
      this._radarNoteText = '';
      this._setLegend('radar');
      this._updateRadarCoverage();
    }
    this._refreshPhase(true);
  }

  /** Harita merkezine en yakın bölgeyi aktif buton yapar. */
  _updateActiveRegion() {
    if (!this.map) return;
    const c = this.map.getCenter();
    const zoom = this.map.getZoom();
    let best = REGIONS[0], bd = Infinity;
    if (zoom <= 6) {
      best = REGIONS.find(r => r.name === 'Türkiye') || REGIONS[0];
    } else {
      for (const r of REGIONS) {
        if (r.name === 'Türkiye') continue;
        const d = this.map.distance([c.lat, c.lng], [r.lat, r.lon]);
        if (d < bd) { bd = d; best = r; }
      }
    }
    const changed = this.region?.name !== best.name;
    this.region = best;
    this.root.querySelectorAll('.region-btn').forEach(b =>
      b.classList.toggle('active', b.dataset.region === best.name));
    if (changed) this._refreshPhase();
  }

  _toggleIntensity(show) {
    const col = this.root.querySelector('#intensityCol');
    if (col) col.classList.toggle('hidden', !show);
  }

  _dayLabel(i, dates) {
    if (i === 0) return 'Bugün';
    if (i === 1) return 'Yarın';
    const s = dates?.[i];
    if (s) {
      const d = new Date(s + 'T12:00');
      if (!isNaN(d)) return new Intl.DateTimeFormat('tr-TR', {
        day: 'numeric', month: 'short', timeZone: 'Europe/Istanbul'
      }).format(d);
    }
    return `${i + 1}. gün`;
  }

  _dayButtons(active, dates, attr = 'pday') {
    return Array.from({ length: 10 }, (_, i) => {
      const v = i + 1;
      return `<button type="button" data-${attr}="${v}" class="${v === active ? 'active' : ''}">${this._dayLabel(i, dates)}</button>`;
    }).join('');
  }

  /** 10 günlük gün şeridi: haritanın üstünde ayrı bir zaman çubuğu. */
  _renderDays(key) {
    const box = this.root.querySelector('#mapDays');
    if (!box) return;
    const k = key || this.layerKey;
    let html = '';
    if (k === 'precip') {
      html = `<span class="days-label">Gün</span>
        <div class="accum-days">${this._dayButtons(this.precipDay || 0, this.rainData?.dates)}</div>`;
    } else if (k === 'snowfall') {
      html = `<span class="days-label">Kar</span>
        <div class="accum-days">${this._dayButtons(this.snowfallDay + 1, this.snowfallData?.dates, 'sday')}</div>`;
    }
    if (box.innerHTML !== html) box.innerHTML = html;
    box.classList.toggle('hidden', !html);
  }

  /** Yağış: günlük / toplam görünüm seçimi. */
  _precipControls() {
    const totalActive = this.precipDay === 0 ? this.precipDays : -1;
    return `<div class="legend-seg" data-group="pdays">
        <button type="button" data-pmode="now" class="${this.precipDays === 0 && this.precipDay === 0 ? 'active' : ''}">Anlık</button>
        ${[2, 5, 10].map(d =>
          `<button type="button" data-pdays="${d}" class="${totalActive === d ? 'active' : ''}">${d} gün toplam</button>`).join('')}
      </div>`;
  }

  _setLegend(key) {
    const box = this.root.querySelector('#mapLegend');
    if (!box) return;
    this._renderDays(key);
    // Şiddet sütunu mm/sa eşikleri içindir; birikim modunda yanıltmasın.
    this._toggleIntensity(key === 'radar' || (key === 'precip' && this.precipDays === 0 && this.precipDay === 0));

    if (key === 'snow') {
      const days = this.snowDays;
      const modelLabel = this.snowModel === 'ecmwf' ? 'ECMWF' : 'GFS';
      box.innerHTML = `<div class="legend-title">Kar birikimi (${days} gün, cm)</div>
        <div class="legend-steps">${snowSteps(days).map(([c, t]) =>
          `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>
        <div class="legend-seg" data-group="days">${[2, 5, 10].map(d =>
          `<button type="button" data-days="${d}" class="${d === days ? 'active' : ''}">${d} gün</button>`).join('')}</div>
        <div class="legend-seg" data-group="model">${[['ecmwf', 'ECMWF'], ['gfs', 'GFS']].map(([m, l]) =>
          `<button type="button" data-model="${m}" class="${m === this.snowModel ? 'active' : ''}">${l}</button>`).join('')}</div>
        <div class="legend-note">Open-Meteo ${modelLabel} tahmini · ${days} günlük toplam</div>
        <div class="legend-note">Şehirlerdeki <b>i</b> işaretine bas: kardan adam / trafik değerlendirmesi.</div>
        <div class="legend-note">Haritaya bas: <b>cm ölçeri</b> koy, sürükleyerek oku.</div>`;
      return;
    }

    if (key === 'snowfall') {
      const dates = this.snowfallData?.dates;
      const modelLabel = this.snowModel === 'ecmwf' ? 'ECMWF' : 'GFS';
      const label = this._dayLabel(this.snowfallDay, dates);
      box.innerHTML = `<div class="legend-title">Kar yağışı · ${label}</div>
        <div class="legend-steps">${snowSteps(1).map(([c, t]) =>
          `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>
        <div class="legend-seg" data-group="model">${[['ecmwf', 'ECMWF'], ['gfs', 'GFS']].map(([m, l]) =>
          `<button type="button" data-model="${m}" class="${m === this.snowModel ? 'active' : ''}">${l}</button>`).join('')}</div>
        <div class="legend-note">Günlük kar (cm) · Open-Meteo ${modelLabel}</div>
        <div class="legend-note">Alttaki zaman çubuğunu sürükle veya oynat.</div>
        <div class="legend-note phase-note" id="phaseNote">${this._phaseText || 'Kar yoğunluğu yükleniyor…'}</div>`;
      return;
    }

    if (key === 'clouds') {
      box.innerHTML = `<div class="legend-title">Bulutlar · yağış türüne göre renk</div>
        <div class="legend-steps cloud-steps">
          <span><i style="background:#facc15"></i>Kar bulutu</span>
          <span><i style="background:#3b82f6"></i>Yağmur bulutu</span>
          <span><i style="background:#cbd5e1"></i>Diğer bulutlar</span>
        </div>
        <div class="legend-note">Sarı bulut kar, mavi bulut yağmur üretir. Renk yoğunluğu bulutluluk yüzdesidir.</div>
        <div class="legend-note phase-note" id="phaseNote">${this._phaseText || 'Bulut türü yükleniyor…'}</div>`;
      return;
    }

    if (key === 'precip') {
      const pdays = this.precipDays;
      const pday = this.precipDay;
      if (pdays > 0) {
        box.innerHTML = `<div class="legend-title">Yağış birikimi (${pdays} gün, mm)</div>
          <div class="legend-steps">${rainSteps(pdays).map(([c, t]) =>
            `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>
          ${this._precipControls()}
          <div class="legend-note">Open-Meteo tahmini · ${pdays} günlük toplam</div>
          <div class="legend-note phase-note" id="phaseNote">${this._phaseText || 'Yağış türü yükleniyor…'}</div>`;
      } else if (pday > 0) {
        const label = this._dayLabel(pday - 1, this.rainData?.dates);
        box.innerHTML = `<div class="legend-title">Yağış · ${label} (mm)</div>
          <div class="legend-steps">${rainSteps(1).map(([c, t]) =>
            `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>
          ${this._precipControls()}
          <div class="legend-note phase-note" id="phaseNote">${this._phaseText || 'Yağış türü yükleniyor…'}</div>`;
      } else {
        const lg = LEGENDS.precip;
        box.innerHTML = `<div class="legend-title">${lg.title}</div>
          <div class="legend-grad" style="background:linear-gradient(90deg,${lg.colors.join(',')})"></div>
          <div class="legend-ticks">${lg.labels.map(t => `<span>${t}</span>`).join('')}</div>
          ${this._precipControls()}
          <div class="legend-note">Anlık yağış · OpenWeatherMap</div>
          <div class="legend-note phase-note" id="phaseNote">${this._phaseText || 'Yağış türü yükleniyor…'}</div>`;
      }
      return;
    }

    const lg = LEGENDS[key];
    if (!lg) { box.innerHTML = ''; return; }
    let body = '';
    if (lg.type === 'grad') {
      body = `<div class="legend-grad" style="background:linear-gradient(90deg,${lg.colors.join(',')})"></div>
        <div class="legend-ticks">${lg.labels.map(t => `<span>${t}</span>`).join('')}</div>`;
    } else {
      body = `<div class="legend-steps">${lg.steps.map(([c, t]) =>
        `<span><i style="background:${c}"></i>${t}</span>`).join('')}</div>`;
    }
    const extra = key === 'radar'
      ? `<div class="legend-note radar-note" id="radarNote">${this._radarNoteText || 'Radar kütlesi kontrol ediliyor…'}</div>
         <div class="legend-note phase-note" id="phaseNote">${this._phaseText || 'Yağış türü yükleniyor…'}</div>
         <div class="legend-note">Renkler: 💧 yağmur, ❄ kar.</div>`
      : '';
    box.innerHTML = `<div class="legend-title">${lg.title}</div>${body}${extra}`;
  }

  _mountOwm(key) {
    if (this.owmLayer) { this.map.removeLayer(this.owmLayer); this.owmLayer = null; }
    const def = MAP_LAYERS.find(l => l.key === key);
    const name = key === 'clouds' ? 'clouds' : def?.owm;
    if (!name) return;
    const meta = { temp: 'temp_new', precip: 'precipitation_new', clouds: 'clouds_new', wind: 'wind_new' }[name];
    this.owmLayer = L.tileLayer(owmTileUrl(meta), {
      opacity: { temp: 0.55, precip: 0.74, clouds: 0.45, wind: 0.55 }[name] || 0.6,
      maxZoom: 12, maxNativeZoom: 12, className: 'owm-tiles', pane: 'owm'
    }).addTo(this.map);
  }

  _reloadSnow() {
    if (this.layerKey !== 'snow') return;
    clearTimeout(this._snowTimer);
    this._snowSeq++;
    if (this.snowLayer) { this.map.removeLayer(this.snowLayer); this.snowLayer = null; }
    this.snowData = null;
    this._setLegend('snow');
    this._ensureSnow();
    this._refreshLabels();
  }

  _reloadPrecip() {
    if (this.layerKey !== 'precip') return;
    clearTimeout(this._rainTimer);
    this._rainSeq++;
    if (this.owmLayer) { this.map.removeLayer(this.owmLayer); this.owmLayer = null; }
    if (this.rainLayer) { this.map.removeLayer(this.rainLayer); this.rainLayer = null; }
    this.rainData = null;
    this.rainBase = null;
    const daily = this.precipDay > 0;
    if (!daily && this.precipDays === 0) this._removeProbe();
    this._setLegend('precip');
    if (daily || this.precipDays > 0) this._ensureRainAccum();
    else this._mountOwm('precip');
    this._refreshPhase();
  }

  /** Gün şeridinden gün seçimi: veri zaten 10 günlükse yeniden istek atmaz. */
  _setPrecipDay(v) {
    this.precipDay = v;
    this.precipDays = 0;
    if (this.rainBase?.points?.length) {
      this._setLegend('precip');
      this._drawRainView();
    } else {
      this._reloadPrecip();
    }
  }

  _setPrecipTotal(d) {
    this.precipDays = d;
    this.precipDay = 0;
    if (this.rainBase?.points?.length) {
      this._setLegend('precip');
      this._drawRainView();
    } else {
      this._reloadPrecip();
    }
  }

  _setLayer(key, { silent = false } = {}) {
    if (!MAP_LAYERS.some(l => l.key === key)) key = 'radar';
    clearTimeout(this._snowTimer);
    clearTimeout(this._rainTimer);
    clearTimeout(this._snowfallTimer);
    clearTimeout(this._cloudTimer);
    this._animRadarWasPlaying = false;
    this._stopAnimation();
    this.stopSnowfallPlay();
    this.layerKey = key;
    this.root.querySelectorAll('.chip').forEach(b => b.classList.toggle('active', b.dataset.layer === key));

    this._removeRadar();
    if (this.owmLayer) { this.map.removeLayer(this.owmLayer); this.owmLayer = null; }
    if (this.snowLayer) { this.map.removeLayer(this.snowLayer); this.snowLayer = null; }
    if (this.rainLayer) { this.map.removeLayer(this.rainLayer); this.rainLayer = null; }
    if (this.snowfallLayer) { this.map.removeLayer(this.snowfallLayer); this.snowfallLayer = null; }
    if (this.cloudLayer) { this.map.removeLayer(this.cloudLayer); this.cloudLayer = null; }
    this._clearPhase();
    this._removeProbe();
    this._radarNoteText = '';
    this.snowData = null;
    this.rainData = null;
    this.snowfallData = null;
    this.snowfallView = null;
    this.cloudData = null;
    this._snowSeq++;
    this._rainSeq++;
    this._snowfallSeq++;
    this._cloudSeq++;

    this.root.querySelector('#radarBar').classList.toggle('show', key === 'radar');
    this.root.querySelector('#snowBar').classList.toggle('show', key === 'snowfall');
    this.root.classList.toggle('is-radar', key === 'radar');

    const def = MAP_LAYERS.find(l => l.key === key);
    this.root.classList.toggle('is-color',
      def.kind === 'owm' || def.kind === 'snow' || def.kind === 'snowfall' || def.kind === 'cloud');
    if (def.kind === 'radar') {
      this._ensureRadar().then(() => {
        if (this.layerKey !== 'radar') return;
        this._showFrame(this.radarIdx);
        this.startRadar();
      });
    } else if (def.kind === 'owm') {
      if (key === 'precip' && (this.precipDays > 0 || this.precipDay > 0)) this._ensureRainAccum();
      else this._mountOwm(key);
    } else if (def.kind === 'snow') {
      this._ensureSnow();
    } else if (def.kind === 'snowfall') {
      this._ensureSnowfall();
    } else if (def.kind === 'cloud') {
      this._ensureClouds();
    }

    this._setLegend(key);
    this._refreshLabels();
    if (key === 'radar' || key === 'precip' || key === 'clouds') this._refreshPhase();
  }

  /* ---------------- radar ---------------- */

  async _ensureRadar() {
    if (this.radarFrames.length && Date.now() - (this.radarFetchedAt || 0) < 5 * 60000) return;
    if (this._radarPromise) return this._radarPromise;
    this._radarPromise = (async () => {
      this._removeRadar();
      this.radarFrames = [];
      this.radarLayers = [];
      try {
        const res = await fetch('https://api.rainviewer.com/public/weather-maps.json', { cache: 'no-store' });
        if (!res.ok) throw new Error('radar ' + res.status);
        const json = await res.json();
        const host = json.host || 'https://tilecache.rainviewer.com';
        // Karo isteği patlamasını önlemek için son 8 kare + en fazla 2 tahmin.
        const past = (json.radar?.past || []).slice(-8);
        const nowcast = (json.radar?.nowcast || []).slice(0, 2);
        const frames = [
          ...past.map(f => ({ ...f, nowcast: false })),
          ...nowcast.map(f => ({ ...f, nowcast: true }))
        ];
        this.radarFrames = frames.map(f => ({
          time: f.time * 1000,
          url: `${host}${f.path}/256/{z}/{x}/{y}/4/1_1.png`,
          nowcast: f.nowcast
        }));
        this.radarFetchedAt = Date.now();
        this.radarIdx = Math.max(0, past.length - 1);
        // Katmanlar tembel: sadece gösterilen kare haritaya eklenir.
        this.radarLayers = this.radarFrames.map(f => L.tileLayer(f.url, {
          opacity: 0, pane: 'radar', maxZoom: 12, maxNativeZoom: 7,
          className: 'radar-tiles', keepBuffer: 0, updateWhenIdle: true
        }));
        const range = this.root.querySelector('#radarRange');
        range.max = String(Math.max(0, this.radarFrames.length - 1));
        range.value = String(this.radarIdx);
        this._showFrame(this.radarIdx);
      } catch (err) {
        console.warn('Radar yüklenemedi:', err);
        this.root.querySelector('#mapLegend').innerHTML =
          `<div class="legend-title">Radar</div><div class="legend-note">Radar servisine ulaşılamadı. Diğer katmanları deneyebilirsin.</div>`;
      }
    })().finally(() => { this._radarPromise = null; });
    return this._radarPromise;
  }

  _showFrame(i) {
    if (!this.radarLayers?.length) return;
    i = Math.max(0, Math.min(this.radarLayers.length - 1, i));
    this.radarIdx = i;
    const target = this.radarLayers[i];
    const prev = this._visibleRadarLayer;
    this._activeRadarLayer = target;

    // Çift tampon: yeni karenin karoları yüklenene kadar eski kare görünür kalır.
    // Böylece kütleler kare arasında kaybolup yeniden belirmez.
    if (!this.map.hasLayer(target)) {
      target.addTo(this.map);
      target.setOpacity(0);
    }

    const swap = () => {
      if (this._activeRadarLayer !== target) return;
      target.setOpacity(0.76);
      this._visibleRadarLayer = target;
      if (prev && prev !== target) {
        prev.setOpacity(0);
        clearTimeout(this._prevRadarTimer);
        this._prevRadarTimer = setTimeout(() => {
          if (this._visibleRadarLayer !== prev && this.map.hasLayer(prev)) this.map.removeLayer(prev);
        }, 550);
      }
    };

    clearTimeout(this._frameFadeTimer);
    if (target.isLoading && target.isLoading()) {
      let loaded = false, failed = false;
      target.once('tileerror', () => { failed = true; });
      target.once('load', () => { loaded = true; swap(); });
      // Ağ yavaşsa eski kare sonsuza kadar kalmasın.
      this._frameFadeTimer = setTimeout(() => {
        if (loaded) return;
        // Hiç karo yüklenemediyse (429) eski görünen kareyi koru.
        if (failed && prev && this.map.hasLayer(prev)) {
          if (this.map.hasLayer(target)) this.map.removeLayer(target);
          this._activeRadarLayer = prev;
          this._visibleRadarLayer = prev;
          return;
        }
        swap();
      }, 1500);
    } else {
      swap();
    }

    // Aynı anda en fazla iki kare takılı kalsın (karo isteği sınırı).
    const keep = this._visibleRadarLayer;
    this.radarLayers.forEach(l => {
      if (l !== target && l !== keep && this.map.hasLayer(l)) this.map.removeLayer(l);
    });

    const f = this.radarFrames[i];
    const t = this.root.querySelector('#radarTime');
    const range = this.root.querySelector('#radarRange');
    if (t) t.textContent = f ? `${fmtTime(new Date(f.time))}${f.nowcast ? ' · tahmin' : ''}` : '—';
    if (range && +range.value !== i) range.value = String(i);
    this._updateRadarCoverage();
  }

  _removeRadar() {
    this.stopRadar();
    clearTimeout(this._prevRadarTimer);
    clearTimeout(this._frameFadeTimer);
    this.radarLayers?.forEach(l => { if (this.map.hasLayer(l)) this.map.removeLayer(l); });
    this._activeRadarLayer = null;
    this._visibleRadarLayer = null;
    this.radarEchoes = [];
    this._radarMeasured = false;
    this._radarWeakOnly = false;
  }

  _updateRadarCoverage() {
    // Animasyon her karede tetiklese de ölçüm en fazla ~1 sn'de bir çalışsın.
    if (this._radarNoteTimer) return;
    this._radarNoteTimer = setTimeout(() => {
      this._radarNoteTimer = null;
      this._measureRadar();
    }, 900);
  }

  async _measureRadar() {
    const f = this.radarFrames?.[this.radarIdx];
    if (!f || !this.map || this.layerKey !== 'radar') return;

    const b = this.map.getBounds();
    let z = 6;
    let nw = this.map.project(b.getNorthWest(), z).divideBy(256).floor();
    let se = this.map.project(b.getSouthEast(), z).divideBy(256).floor();
    if ((se.x - nw.x + 1) * (se.y - nw.y + 1) > 9) {
      z = 5;
      nw = this.map.project(b.getNorthWest(), z).divideBy(256).floor();
      se = this.map.project(b.getSouthEast(), z).divideBy(256).floor();
    }

    const key = `${f.time}:${z}:${nw.x},${nw.y},${se.x},${se.y}:${b.getSouth().toFixed(3)},${b.getWest().toFixed(3)},${b.getNorth().toFixed(3)},${b.getEast().toFixed(3)}`;
    if (this._radarCoverage.has(key)) {
      const hit = this._radarCoverage.get(key);
      this._radarNoteText = hit.text;
      this.radarEchoes = hit.echoes || [];
      this._radarMeasured = true;
      this._setRadarNote(hit.text);
      if (this.phaseData) this._drawPhase(this.phaseData);
      return;
    }

    let colored = 0, ok = 0, errors = 0;
    const echoes = [];

    // Görünür alanı piksel uzayında sınırla: her renkli piksel için
    // unproject çağırmak yerine tek seferlik karşılaştırma yeterli.
    const nwPx = this.map.project(b.getNorthWest(), z);
    const sePx = this.map.project(b.getSouthEast(), z);
    const inView = (px, py) => px >= nwPx.x && px <= sePx.x && py >= nwPx.y && py <= sePx.y;

    for (let x = nw.x; x <= se.x; x++) {
      for (let y = nw.y; y <= se.y; y++) {
        const url = f.url.replace('{z}', z).replace('{x}', x).replace('{y}', y);
        try {
          const res = await fetch(url, { cache: 'force-cache' });
          if (!res.ok) { errors++; continue; }
          const bmp = await createImageBitmap(await res.blob());
          const cv = document.createElement('canvas');
          cv.width = 256; cv.height = 256;
          const ctx = cv.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(bmp, 0, 0);
          const d = ctx.getImageData(0, 0, 256, 256).data;

          // Her karoyu 4 çeyreğe böl: kütlenin üzerine ikon koymak için
          // renkli piksellerin ağırlık merkezini bul. Sadece görünen alan.
          const q = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
          for (let py = 0; py < 256; py++) {
            for (let px = 0; px < 256; px++) {
              if (d[(py * 256 + px) * 4 + 3] <= 25) continue;
              if (!inView(x * 256 + px, y * 256 + py)) continue;
              colored++;
              const qi = (py >= 128 ? 2 : 0) + (px >= 128 ? 1 : 0);
              q[qi][0] += px;
              q[qi][1] += py;
              q[qi][2]++;
            }
          }
          q.forEach(([sx, sy, n]) => {
            if (n < 20) return;
            const ll = this.map.unproject(L.point(x * 256 + sx / n, y * 256 + sy / n), z);
            if (!b.contains(ll)) return;
            echoes.push({ lat: ll.lat, lon: ll.lng, count: n });
          });

          ok++;
        } catch { errors++; }
      }
    }
    if (this.layerKey !== 'radar') return;

    echoes.sort((a, b) => b.count - a.count);
    this.radarEchoes = echoes.slice(0, 8);
    this._radarMeasured = true;
    this._radarWeakOnly = colored > 20 && !this.radarEchoes.length;

    let text;
    if (!ok && errors) text = 'Radar karoları yüklenemedi (yoğunluk limiti). Birkaç saniye sonra tekrar dene.';
    else if (colored > 20) {
      text = this.radarEchoes.length
        ? `Radar: bölgede ${colored > 300 ? 'belirgin' : 'zayıf'} kütle var. Kütlenin üzerindeki ikon yağış türünü gösterir.`
        : 'Radar: yalnızca çok zayıf/dağınık yansıma var; ikon için belirgin kütle yok.';
    } else text = 'Radar: son karede bölgede kütle yok. Boş görünmesi normal.';
    this._radarCoverage.set(key, { text, echoes: this.radarEchoes });
    if (this._radarCoverage.size > 120) {
      const oldest = this._radarCoverage.keys().next().value;
      this._radarCoverage.delete(oldest);
    }
    this._radarNoteText = text;
    this._setRadarNote(text);

    if (this.phaseData) this._drawPhase(this.phaseData);
    else this._refreshPhase();
  }

  _setRadarNote(text) {
    const el = this.root.querySelector('#radarNote');
    if (el) { el.innerHTML = text; return; }
    const box = this.root.querySelector('#mapLegend');
    if (box && this.layerKey === 'radar') {
      box.insertAdjacentHTML('beforeend', `<div class="legend-note radar-note" id="radarNote">${text}</div>`);
    }
  }

  startRadar() {
    if (!this.radarLayers?.length) return;
    this.stopRadar();
    this.playing = true;
    this._resumeRadar = false;
    this._updatePlayBtn();
    this.radarTimer = setInterval(() => {
      if (!this.playing) return;
      const next = (this.radarIdx + 1) % this.radarLayers.length;
      this._showFrame(next);
    }, 520);
  }

  stopRadar() {
    if (this.radarTimer) clearInterval(this.radarTimer);
    this.radarTimer = null;
  }

  toggleRadar() {
    this.playing = !this.playing;
    this._updatePlayBtn();
  }

  _updatePlayBtn() {
    const b = this.root.querySelector('#radarPlay');
    if (b) b.innerHTML = this.playing ? iconPause() : iconPlay();
  }

  /* ---------------- kar / yağış birikimi ---------------- */

  async _ensureSnow() {
    if (this.snowLayer) return;
    const seq = ++this._snowSeq;
    this.root.classList.add('map-loading');
    try {
      const bounds = this.region?.bounds || CONFIG.bounds;
      const data = await accumGrid({ bounds, days: this.snowDays, model: this.snowModel });
      if (seq !== this._snowSeq || this.layerKey !== 'snow') return;
      this.snowData = data;
      this._drawSnow(data);
      this._refreshLabels();
    } catch (err) {
      if (seq === this._snowSeq) {
        console.warn('Kar verisi alınamadı:', err);
        this._setLegend('snow');
        this.root.querySelector('#mapLegend').insertAdjacentHTML('beforeend',
          '<div class="legend-note">Kar verisine ulaşılamadı. Yoğunluk sınırı (429) olabilir; biraz sonra tekrar dene.</div>');
      }
    } finally {
      if (seq === this._snowSeq) this.root.classList.remove('map-loading');
    }
  }

  async _ensureRainAccum() {
    if (this.rainLayer) return;
    const seq = ++this._rainSeq;
    this.root.classList.add('map-loading');
    try {
      const bounds = this.region?.bounds || CONFIG.bounds;
      // Tek istekte 10 gün: gün şeridi ve 2/5/10 toplamları aynı veriden.
      const data = await accumGrid({ bounds, days: 10, model: 'best' });
      if (seq !== this._rainSeq || this.layerKey !== 'precip' ||
          (this.precipDays === 0 && this.precipDay === 0)) return;
      this.rainBase = data;
      this._drawRainView();
    } catch (err) {
      if (seq === this._rainSeq) {
        console.warn('Yağış birikimi alınamadı:', err);
        this._setLegend('precip');
        this.root.querySelector('#mapLegend').insertAdjacentHTML('beforeend',
          '<div class="legend-note">Yağış birikimi alınamadı. Yoğunluk sınırı (429) olabilir; biraz sonra tekrar dene.</div>');
      }
    } finally {
      if (seq === this._rainSeq) this.root.classList.remove('map-loading');
    }
  }

  /** Seçili güne / toplam pencereye göre yağış ızgarasını çizer. */
  _drawRainView() {
    const data = this.rainBase;
    if (!data?.points?.length || this.layerKey !== 'precip') return;
    const day = this.precipDay;
    if (day > 0) {
      const idx = Math.min(9, day - 1);
      const points = data.points.map(p => {
        const d = p.daily?.[idx] || {};
        return {
          lat: p.lat, lon: p.lon,
          mm: d.precip ?? 0,
          rain: d.rain ?? 0,
          snowCm: d.cm ?? 0,
          tmin: d.tmin ?? null,
          tmax: d.tmax ?? null,
          code: d.code ?? null
        };
      });
      this.rainData = { ...data, points, days: 1, viewMode: 'day', dayIndex: idx };
      this._drawRain(this.rainData);
    } else {
      const n = this.precipDays || 10;
      const points = data.points.map(p => {
        const d = (p.daily || []).slice(0, n);
        return {
          lat: p.lat, lon: p.lon,
          mm: rnd1(d.reduce((a, b) => a + b.rain, 0)),
          precip: rnd1(d.reduce((a, b) => a + b.precip, 0)),
          cm: rnd1(d.reduce((a, b) => a + b.cm, 0))
        };
      });
      this.rainData = { ...data, points, days: n, viewMode: 'total' };
      this._drawRain(this.rainData);
    }
  }

  /** Izgarayı yumuşak, kenarları silinmiş bir PNG'ye çevirir. */
  _gridImage(points, nx, ny, colorFn) {
    const W = 1000, H = 720;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, W, H);

    const small = document.createElement('canvas');
    small.width = nx; small.height = ny;
    const sctx = small.getContext('2d');
    sctx.clearRect(0, 0, nx, ny);
    points.forEach((p, idx) => {
      const c = colorFn(p);
      if (!c) return;
      const i = idx % nx, j = Math.floor(idx / nx);
      sctx.fillStyle = c;
      sctx.fillRect(i, ny - 1 - j, 1, 1);
    });
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(small, 0, 0, W, H);

    // kenarları yumuşat — görüntü sınırında sert kesik olmasın
    const fw = Math.round(W * 0.07), fh = Math.round(H * 0.07);
    ctx.globalCompositeOperation = 'destination-in';
    const edges = [
      [[0, 0], [fw, 0]],
      [[W, 0], [W - fw, 0]],
      [[0, 0], [0, fh]],
      [[0, H], [0, H - fh]]
    ];
    for (const [a, b] of edges) {
      const g = ctx.createLinearGradient(a[0], a[1], b[0], b[1]);
      g.addColorStop(0, 'rgba(0,0,0,0)');
      g.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'source-over';
    return cv.toDataURL('image/png');
  }

  _drawSnow(data) {
    const { points, nx, ny, bounds, days } = data;
    const url = this._gridImage(points, nx, ny, p => snowColor(p.cm, this.snowDays));
    if (this.snowLayer) { this.map.removeLayer(this.snowLayer); this.snowLayer = null; }
    this.snowLayer = L.imageOverlay(url, [
      [bounds.south, bounds.west], [bounds.north, bounds.east]
    ], { opacity: 1, pane: 'snow', interactive: false }).addTo(this.map);

    const totalMax = Math.max(...points.map(p => p.cm));
    const hasSnow = totalMax >= 0.2;
    const top = points.reduce((a, b) => (b.cm > a.cm ? b : a), points[0]);
    const inView = top && this.map.getBounds().contains([top.lat, top.lon]);
    const advice = snowAdvice(totalMax);
    this.root.querySelector('#mapLegend').insertAdjacentHTML('beforeend',
      `<div class="legend-note">${hasSnow
        ? `${days * 24} saatte en yüksek <b>${fmtCm(totalMax)} cm</b> kar bekleniyor. ${advice.emoji} <b>${advice.title}</b>`
        : 'Bu dönemde bölgede anlamlı kar birikimi beklenmiyor.'}</div>
       ${hasSnow && !inView
        ? `<button class="legend-link" type="button" data-lat="${top.lat}" data-lon="${top.lon}">En yoğun kar noktasına git →</button>`
        : ''}`);
    this._refreshProbe();
  }

  _drawRain(data) {
    const { points, nx, ny, bounds, days, viewMode, dayIndex } = data;
    const isDay = viewMode === 'day';
    const url = this._gridImage(points, nx, ny, p => rainColor(p.mm, isDay ? 1 : days));
    if (this.rainLayer) { this.map.removeLayer(this.rainLayer); this.rainLayer = null; }
    this.rainLayer = L.imageOverlay(url, [
      [bounds.south, bounds.west], [bounds.north, bounds.east]
    ], { opacity: 1, pane: 'snow', interactive: false }).addTo(this.map);

    const totalMax = Math.max(...points.map(p => p.mm));
    const hasRain = totalMax >= 0.2;
    const top = points.reduce((a, b) => (b.mm > a.mm ? b : a), points[0]);
    const inView = top && this.map.getBounds().contains([top.lat, top.lon]);
    const when = isDay ? this._dayLabel(dayIndex, data.dates) : `${days} günde`;
    this.root.querySelector('#mapLegend').insertAdjacentHTML('beforeend',
      `<div class="legend-note">${hasRain
        ? `${when} en yüksek <b>${Math.round(totalMax)} mm</b> yağış bekleniyor.`
        : 'Bu dönemde bölgede anlamlı yağış beklenmiyor.'}</div>
       ${hasRain && !inView
        ? `<button class="legend-link" type="button" data-lat="${top.lat}" data-lon="${top.lon}">En yoğun yağış noktasına git →</button>`
        : ''}`);

    if (isDay) this._drawRainPhase(points);
    else this._clearRainPhase();
    this._renderDays('precip');
    this._refreshProbe();
  }

  /** Günlük yağış haritasında kütlenin üzerine kar/yağmur ikonları koyar. */
  _drawRainPhase(points) {
    this._clearRainPhase();
    // Günlük görünümde anlık radar rozetleri yanıltmasın.
    if (this.phaseLayer) { this.map.removeLayer(this.phaseLayer); this.phaseLayer = null; }

    const list = points
      .filter(p => (p.mm || 0) >= 0.5)
      .sort((a, b) => b.mm - a.mm)
      .slice(0, 8);
    if (!list.length) {
      this._phaseText = 'Bu gün bölgede belirgin yağış yok.';
      this._setPhaseNote(this._phaseText);
      return;
    }

    let snow = 0, rain = 0, sleet = 0;
    const group = L.layerGroup();
    list.forEach(p => {
      const snowCm = p.snowCm || 0;
      const isSleet = snowCm > 0.1 && p.tmin != null && p.tmax != null &&
        p.tmin <= 1.5 && p.tmax > 1.5;
      const isSnow = snowCm > 0.1 &&
        (p.tmax == null || p.tmax <= 1.5 || (!isSleet && snowCm * 0.7 > (p.rain || 0)));
      const kind = isSnow ? 'snow' : isSleet ? 'sleet' : 'rain';
      if (kind === 'snow') snow++;
      else if (kind === 'sleet') sleet++;
      else rain++;

      const power = precipPower(p.mm);
      const label = kind === 'snow' ? 'Kar' : kind === 'sleet' ? 'Karma' : 'Yağmur';
      const num = kind === 'rain'
        ? `<i>${Math.round(p.mm)}mm</i>`
        : `<i>${fmtCm(snowCm)}cm</i>`;
      const icon = L.divIcon({
        className: 'phase-label',
        html: `<span class="phase-pill on-echo" style="--pc:${power.color}">
          <b>${kind === 'snow' ? '❄' : kind === 'sleet' ? '🌨' : '💧'}</b>${label}${num}
        </span>`,
        iconSize: [0, 0], iconAnchor: [0, 0]
      });
      L.marker([p.lat, p.lon], { icon, pane: 'phase', interactive: false }).addTo(group);
    });
    group.addTo(this.map);
    this.rainPhaseLayer = group;

    const parts = [];
    if (snow) parts.push(`${snow} noktada ❄ kar`);
    if (sleet) parts.push(`${sleet} noktada 🌨 karma`);
    if (rain) parts.push(`${rain} noktada 🌧 yağmur`);
    this._phaseText = `Günlük yağış türü: ${parts.join(' · ')}.`;
    this._setPhaseNote(this._phaseText);
  }

  _clearRainPhase() {
    if (this.rainPhaseLayer) {
      if (this.map?.hasLayer(this.rainPhaseLayer)) this.map.removeLayer(this.rainPhaseLayer);
      this.rainPhaseLayer = null;
    }
  }

  /* ---------------- günlük kar yağışı ---------------- */

  async _ensureSnowfall() {
    if (this.snowfallLayer) return;
    const seq = ++this._snowfallSeq;
    this.root.classList.add('map-loading');
    try {
      const bounds = this.region?.bounds || CONFIG.bounds;
      const data = await accumGrid({ bounds, days: 10, model: this.snowModel });
      if (seq !== this._snowfallSeq || this.layerKey !== 'snowfall') return;
      this.snowfallBase = data;
      this.snowfallDay = Math.max(0, Math.min(9, this.snowfallDay));
      this._drawSnowfall();
      this._refreshLabels();
    } catch (err) {
      if (seq === this._snowfallSeq) {
        console.warn('Kar yağışı verisi alınamadı:', err);
        this._setLegend('snowfall');
        this.root.querySelector('#mapLegend').insertAdjacentHTML('beforeend',
          '<div class="legend-note">Kar yağışı verisine ulaşılamadı. Yoğunluk sınırı (429) olabilir; biraz sonra tekrar dene.</div>');
      }
    } finally {
      if (seq === this._snowfallSeq) this.root.classList.remove('map-loading');
    }
  }

  _reloadSnowfall() {
    if (this.layerKey !== 'snowfall') return;
    clearTimeout(this._snowfallTimer);
    this.stopSnowfallPlay();
    this._snowfallSeq++;
    if (this.snowfallLayer) { this.map.removeLayer(this.snowfallLayer); this.snowfallLayer = null; }
    this.snowfallBase = null;
    this.snowfallView = null;
    this.snowfallData = null;
    this._removeProbe();
    this._setLegend('snowfall');
    this._ensureSnowfall();
  }

  _drawSnowfall() {
    const base = this.snowfallBase;
    if (!base?.points?.length || this.layerKey !== 'snowfall') return;
    const idx = Math.max(0, Math.min(base.days - 1, this.snowfallDay));
    this.snowfallDay = idx;

    const points = base.points.map(p => {
      const d = p.daily?.[idx] || {};
      return {
        lat: p.lat, lon: p.lon,
        cm: d.cm ?? 0,
        rain: d.rain ?? 0,
        tmin: d.tmin ?? null,
        tmax: d.tmax ?? null,
        code: d.code ?? null
      };
    });
    const view = { ...base, points, days: 1, dayIndex: idx, viewMode: 'snowday' };
    this.snowfallView = view;
    this.snowfallData = view;

    const url = this._gridImage(points, base.nx, base.ny, p => snowColor(p.cm, 1));
    if (this.snowfallLayer) { this.map.removeLayer(this.snowfallLayer); this.snowfallLayer = null; }
    this.snowfallLayer = L.imageOverlay(url, [
      [base.bounds.south, base.bounds.west], [base.bounds.north, base.bounds.east]
    ], { opacity: 1, pane: 'snow', interactive: false }).addTo(this.map);

    const max = Math.max(...points.map(p => p.cm));
    const top = points.reduce((a, b) => (b.cm > a.cm ? b : a), points[0]);
    const inView = top && this.map.getBounds().contains([top.lat, top.lon]);
    const label = this._dayLabel(idx, base.dates);
    this._setLegend('snowfall');
    this.root.querySelector('#mapLegend').insertAdjacentHTML('beforeend',
      `<div class="legend-note">${max >= 0.2
        ? `${label}: en yüksek <b>${fmtCm(max)} cm</b> kar bekleniyor.`
        : `${label}: anlamlı kar yağışı beklenmiyor.`}</div>
       ${max >= 0.2 && !inView
        ? `<button class="legend-link" type="button" data-lat="${top.lat}" data-lon="${top.lon}">En yoğun kar noktasına git →</button>`
        : ''}`);

    const range = this.root.querySelector('#snowRange');
    const t = this.root.querySelector('#snowTime');
    if (range) { range.max = String(Math.max(0, base.days - 1)); range.value = String(idx); }
    if (t) t.textContent = `${label}${max >= 0.2 ? ' · ' + fmtCm(max) + ' cm' : ''}`;

    this._drawSnowfallPhase(points);
    this._refreshProbe();
  }

  /** Günlük kar haritasında kütlenin üzerine kar tanesi rozetleri koyar. */
  _drawSnowfallPhase(points) {
    this._clearRainPhase();
    const list = points
      .filter(p => (p.cm || 0) >= 0.2)
      .sort((a, b) => b.cm - a.cm)
      .slice(0, 8);
    if (!list.length) {
      this._phaseText = 'Bu gün belirgin kar yağışı yok.';
      this._setPhaseNote(this._phaseText);
      return;
    }
    const group = L.layerGroup();
    list.forEach(p => {
      const icon = L.divIcon({
        className: 'phase-label',
        html: `<span class="phase-pill on-echo snow-pill">
          <b>❄</b>Kar<i>${fmtCm(p.cm)}cm</i>
        </span>`,
        iconSize: [0, 0], iconAnchor: [0, 0]
      });
      L.marker([p.lat, p.lon], { icon, pane: 'phase', interactive: false }).addTo(group);
    });
    group.addTo(this.map);
    this.rainPhaseLayer = group;
    this._phaseText = `Günlük kar: ${list.length} noktada ❄ kar yağışı.`;
    this._setPhaseNote(this._phaseText);
  }

  toggleSnowfallPlay() {
    if (this.snowfallPlaying) { this.stopSnowfallPlay(); return; }
    this.snowfallPlaying = true;
    const btn = this.root.querySelector('#snowPlay');
    if (btn) btn.innerHTML = iconPause();
    this._snowfallTimer = setInterval(() => {
      if (this.layerKey !== 'snowfall' || !this.snowfallBase) return;
      this.snowfallDay = (this.snowfallDay + 1) % Math.max(1, this.snowfallBase.days);
      this._drawSnowfall();
    }, 1400);
  }

  stopSnowfallPlay() {
    this.snowfallPlaying = false;
    if (this._snowfallTimer) clearInterval(this._snowfallTimer);
    this._snowfallTimer = null;
    const btn = this.root.querySelector('#snowPlay');
    if (btn) btn.innerHTML = iconPlay();
  }

  /* ---------------- renkli bulut katmanı ---------------- */

  async _ensureClouds() {
    if (this.cloudLayer) return;
    const seq = ++this._cloudSeq;
    this.root.classList.add('map-loading');
    try {
      const data = await phaseGrid(this.region?.bounds || CONFIG.bounds);
      if (seq !== this._cloudSeq || this.layerKey !== 'clouds') return;
      this.cloudData = data;
      this._drawClouds(data);
    } catch (err) {
      if (seq === this._cloudSeq) {
        console.warn('Bulut verisi alınamadı, OWM katmanına dönülüyor:', err);
        this._mountOwm('clouds');
        this._setLegend('clouds');
        this.root.querySelector('#mapLegend').insertAdjacentHTML('beforeend',
          '<div class="legend-note">Renkli bulut verisi alınamadı; gri OWM katmanı gösteriliyor.</div>');
      }
    } finally {
      if (seq === this._cloudSeq) this.root.classList.remove('map-loading');
    }
  }

  _reloadClouds() {
    if (this.layerKey !== 'clouds') return;
    clearTimeout(this._cloudTimer);
    this._cloudSeq++;
    if (this.cloudLayer) { this.map.removeLayer(this.cloudLayer); this.cloudLayer = null; }
    this.cloudData = null;
    this._setLegend('clouds');
    this._ensureClouds();
  }

  _drawClouds(data) {
    if (this.layerKey !== 'clouds') return;
    const { points, nx, ny, bounds } = data;
    const url = this._gridImage(points, nx, ny, p => cloudColor(p));
    if (this.cloudLayer) { this.map.removeLayer(this.cloudLayer); this.cloudLayer = null; }
    this.cloudLayer = L.imageOverlay(url, [
      [bounds.south, bounds.west], [bounds.north, bounds.east]
    ], { opacity: 1, pane: 'cloud', interactive: false }).addTo(this.map);

    const rainN = points.filter(p => p.cloud > 20 && p.precip > 0.05 && !(p.snow > 0.05 || p.temp <= 0.5)).length;
    const snowN = points.filter(p => p.cloud > 20 && (p.snow > 0.05 || (p.temp <= 0.5 && p.precip > 0.05))).length;
    const parts = [];
    if (snowN) parts.push(`${snowN} noktada sarı kar bulutu`);
    if (rainN) parts.push(`${rainN} noktada mavi yağmur bulutu`);
    this._phaseText = parts.length
      ? `Bulut türü: ${parts.join(' · ')}.`
      : 'Yağış üreten bulut yok; bulutlar gri gösteriliyor.';
    this._setLegend('clouds');
    this._setPhaseNote(this._phaseText);
  }

  /** Bir noktanın kar kalınlığını ızgaradan iki doğrusal interpolasyonla okur. */
  _snowAt(lat, lon) {
    const d = this.snowData;
    if (!d?.points?.length) return 0;
    const { nx, ny, bounds, points } = d;
    const fx = ((lon - bounds.west) / (bounds.east - bounds.west)) * (nx - 1);
    const fy = ((lat - bounds.south) / (bounds.north - bounds.south)) * (ny - 1);
    const x0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
    const tx = Math.max(0, Math.min(1, fx - x0));
    const ty = Math.max(0, Math.min(1, fy - y0));
    const at = (i, j) => points[j * nx + i]?.cm || 0;
    const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
    const b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
    return a * (1 - ty) + b * ty;
  }

  /** Bir noktanın birikmiş yağışını (mm) ızgaradan okur. */
  _rainAt(lat, lon) {
    const d = this.rainData;
    if (!d?.points?.length) return 0;
    const { nx, ny, bounds, points } = d;
    const fx = ((lon - bounds.west) / (bounds.east - bounds.west)) * (nx - 1);
    const fy = ((lat - bounds.south) / (bounds.north - bounds.south)) * (ny - 1);
    const x0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
    const tx = Math.max(0, Math.min(1, fx - x0));
    const ty = Math.max(0, Math.min(1, fy - y0));
    const at = (i, j) => points[j * nx + i]?.mm || 0;
    const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
    const b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
    return a * (1 - ty) + b * ty;
  }

  /** Günlük kar yağışı görünümünden cm okur. */
  _snowfallAt(lat, lon) {
    const d = this.snowfallView;
    if (!d?.points?.length) return 0;
    const { nx, ny, bounds, points } = d;
    const fx = ((lon - bounds.west) / (bounds.east - bounds.west)) * (nx - 1);
    const fy = ((lat - bounds.south) / (bounds.north - bounds.south)) * (ny - 1);
    const x0 = Math.max(0, Math.min(nx - 2, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(ny - 2, Math.floor(fy)));
    const tx = Math.max(0, Math.min(1, fx - x0));
    const ty = Math.max(0, Math.min(1, fy - y0));
    const at = (i, j) => points[j * nx + i]?.cm || 0;
    const a = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx;
    const b = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx;
    return a * (1 - ty) + b * ty;
  }

  /* ---------------- birikim ölçeri (cm / mm) ---------------- */

  _probeMode() {
    if (this.layerKey === 'snow' && this.snowData) return 'snow';
    if (this.layerKey === 'snowfall' && this.snowfallView) return 'snowfall';
    if (this.layerKey === 'precip' && (this.precipDays > 0 || this.precipDay > 0) && this.rainData) return 'rain';
    return null;
  }

  _probeValue(lat, lon) {
    const mode = this._probeMode();
    if (!mode) return null;
    const d = mode === 'snow' ? this.snowData
      : mode === 'snowfall' ? this.snowfallView : this.rainData;
    const unit = mode === 'rain' ? 'mm' : 'cm';
    const outside = !d || lat < d.bounds.south || lat > d.bounds.north ||
      lon < d.bounds.west || lon > d.bounds.east;
    if (outside) return { mode, value: null, txt: '—', unit, color: '#64748b' };

    if (mode === 'snow') {
      const cm = this._snowAt(lat, lon);
      return { mode, value: cm, txt: fmtCm(cm), unit, color: snowColor(cm, this.snowDays) || '#38bdf8' };
    }
    if (mode === 'snowfall') {
      const cm = this._snowfallAt(lat, lon);
      return { mode, value: cm, txt: fmtCm(cm), unit, color: snowColor(cm, 1) || '#38bdf8' };
    }
    const mm = this._rainAt(lat, lon);
    const days = this.precipDay > 0 ? 1 : this.precipDays;
    return {
      mode, value: mm, unit,
      txt: mm >= 10 ? String(Math.round(mm)) : (Math.round(mm * 10) / 10).toFixed(1).replace('.', ','),
      color: rainColor(mm, days) || '#3b82f6'
    };
  }

  /** Haritaya basılan noktaya sürüklenebilir cm/mm ölçeri koyar. */
  _placeProbe(latlng) {
    const info = this._probeValue(latlng.lat, latlng.lng);
    if (!info) return;
    this._removeProbe();

    const icon = L.divIcon({
      className: 'probe-label',
      html: `<span class="probe-pill" style="--pc:${info.color}" title="Sürükleyerek ölç">
          <span class="probe-grip" aria-hidden="true">⠿</span>
          <b class="probe-val">${info.txt}</b><span class="probe-unit">${info.unit}</span>
        </span>
        <span class="probe-dot" style="--pc:${info.color}"></span>`,
      iconSize: [0, 0],
      iconAnchor: [0, 0]
    });

    const marker = L.marker(latlng, {
      icon, keyboard: false,
      pane: 'labels', zIndexOffset: 1200, bubblingMouseEvents: false
    });
    marker.addTo(this.map);

    this.probeMarker = marker;
    this.probe = latlng;
    this._bindProbeDrag(marker);
  }

  /** Ölçeri fare/parmakla serbestçe sürükler (Leaflet drag yerine pointer). */
  _bindProbeDrag(marker) {
    const iconEl = marker.getElement();
    const pill = iconEl?.querySelector('.probe-pill');
    if (!pill) return;

    pill.addEventListener('pointerdown', e => {
      e.preventDefault();
      e.stopPropagation();
      const mapEl = this.map.getContainer();
      const move = ev => {
        const r = mapEl.getBoundingClientRect();
        const ll = this.map.containerPointToLatLng(
          L.point(ev.clientX - r.left, ev.clientY - r.top));
        marker.setLatLng(ll);
        this._updateProbeAt(ll);
      };
      const up = () => {
        document.removeEventListener('pointermove', move);
        document.removeEventListener('pointerup', up);
        document.removeEventListener('pointercancel', up);
        pill.classList.remove('dragging');
        this.map.dragging.enable();
      };
      pill.classList.add('dragging');
      this.map.dragging.disable();
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up, { once: true });
      document.addEventListener('pointercancel', up, { once: true });
    });
  }

  _updateProbeAt(latlng) {
    this.probe = latlng;
    const info = this._probeValue(latlng.lat, latlng.lng);
    const el = this.probeMarker?.getElement();
    if (!info || !el) return;
    const val = el.querySelector('.probe-val');
    const pill = el.querySelector('.probe-pill');
    const dot = el.querySelector('.probe-dot');
    if (val) val.textContent = info.txt;
    if (pill) pill.style.setProperty('--pc', info.color);
    if (dot) dot.style.setProperty('--pc', info.color);
  }

  _refreshProbe() {
    if (this.probeMarker && this.probe) this._updateProbeAt(this.probe);
  }

  _removeProbe() {
    if (this.probeMarker) {
      if (this.map?.hasLayer(this.probeMarker)) this.map.removeLayer(this.probeMarker);
      this.probeMarker = null;
    }
    this.probe = null;
  }

  /* ---------------- yağış türü (kar / yağmur) ---------------- */

  _clearPhase() {
    clearTimeout(this._phaseTimer);
    this._phaseSeq++;
    this.phaseData = null;
    this._phaseRegion = '';
    this._phaseText = '';
    if (this.phaseLayer) { this.map.removeLayer(this.phaseLayer); this.phaseLayer = null; }
    this._clearRainPhase();
  }

  _refreshPhase(force = false) {
    clearTimeout(this._phaseTimer);
    if (!['radar', 'precip'].includes(this.layerKey)) { this._clearPhase(); return; }

    if (force) {
      this.phaseData = null;
      this._phaseRegion = '';
      this._phaseText = '';
      if (this.phaseLayer) { this.map.removeLayer(this.phaseLayer); this.phaseLayer = null; }
    }
    if (!force && this.phaseData && this._phaseRegion === this.region.name) {
      this._drawPhase(this.phaseData);
      return;
    }

    const seq = ++this._phaseSeq;
    this._phaseTimer = setTimeout(async () => {
      if (!['radar', 'precip'].includes(this.layerKey)) return;
      try {
        const data = await phaseGrid(this.region?.bounds || CONFIG.bounds);
        if (seq !== this._phaseSeq || !['radar', 'precip'].includes(this.layerKey)) return;
        this.phaseData = data;
        this._phaseRegion = this.region.name;
        this._drawPhase(data);
      } catch (err) {
        if (seq === this._phaseSeq) {
          this._phaseText = 'Yağış türü alınamadı.';
          this._setPhaseNote(this._phaseText);
        }
      }
    }, force ? 300 : 700);
  }

  _nearestPhase(lat, lon) {
    let best = null, bd = Infinity;
    for (const p of this.phaseData?.points || []) {
      const d = (p.lat - lat) ** 2 + (p.lon - lon) ** 2;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  _drawPhase(data) {
    if (!['radar', 'precip'].includes(this.layerKey)) return;
    if (this.phaseLayer) { this.map.removeLayer(this.phaseLayer); this.phaseLayer = null; }
    this.phaseLayer = L.layerGroup();

    // Radarda ikonlar doğrudan radar kütlesinin üzerine konur.
    // Yağış katmanında model ızgarasındaki yağışlı noktalar kullanılır.
    if (this.layerKey === 'radar' && !this._radarMeasured) {
      this._phaseText = 'Radar kütlesi ölçülüyor…';
      this._setPhaseNote(this._phaseText);
      return;
    }

    const useEcho = this.layerKey === 'radar';
    const sources = useEcho
      ? (this.radarEchoes || []).map(e => {
          const near = this._nearestPhase(e.lat, e.lon);
          return {
            lat: e.lat, lon: e.lon, echo: true,
            temp: near?.temp ?? null,
            precip: near?.precip ?? 0,
            snow: near?.snow ?? 0
          };
        })
      : data.points.map(p => ({ ...p, echo: false }));

    let snowCount = 0, rainCount = 0, sleetCount = 0;
    sources.forEach(p => {
      let mm = Math.max(p.precip || 0, (p.snow || 0) * 10);
      if (!p.echo && mm < 0.08 && !(p.snow > 0)) return;
      if (p.echo && mm < 0.2) mm = 0.2;

      const isSleet = p.temp != null && p.temp > 0 && p.temp <= 2 && p.snow > 0;
      const isSnow = p.temp != null && (p.temp <= 0 || (!isSleet && p.snow > 0));
      const kind = isSnow ? 'snow' : isSleet ? 'sleet' : 'rain';
      if (kind === 'snow') snowCount++;
      else if (kind === 'sleet') sleetCount++;
      else rainCount++;

      const power = precipPower(mm);
      const label = kind === 'snow' ? 'Kar' : kind === 'sleet' ? 'Karma' : 'Yağmur';
      const num = p.echo && mm <= 0.2 ? '' : `<i>${mm.toFixed(1)}</i>`;
      const icon = L.divIcon({
        className: 'phase-label',
        html: `<span class="phase-pill ${p.echo ? 'on-echo' : ''}" style="--pc:${power.color}">
          <b>${kind === 'snow' ? '❄' : kind === 'sleet' ? '🌨' : '💧'}</b>
          ${label}${num}
        </span>`,
        iconSize: [0, 0], iconAnchor: [0, 0]
      });
      L.marker([p.lat, p.lon], { icon, pane: 'phase', interactive: false }).addTo(this.phaseLayer);
    });

    if (this.phaseLayer.getLayers().length) this.phaseLayer.addTo(this.map);
    else this.phaseLayer = null;

    const parts = [];
    if (snowCount) parts.push(`${snowCount} kütlede ❄ kar`);
    if (sleetCount) parts.push(`${sleetCount} kütlede 🌨 karma`);
    if (rainCount) parts.push(`${rainCount} kütlede 🌧 yağmur`);
    if (!parts.length) {
      this._phaseText = useEcho
        ? (this._radarWeakOnly
            ? 'Radar yansıması çok zayıf/dağınık; ikon için belirgin kütle yok.'
            : 'Radar kütlesi yok; yağış türü gösterilemiyor.')
        : 'Şu an bölgede yağış yok (0 °C altı kar, üstü yağmur).';
    } else {
      this._phaseText = `Yağış türü: ${parts.join(' · ')}. 0 °C altı kar, üstü yağmur.`;
    }
    this._setPhaseNote(this._phaseText);
  }

  _setPhaseNote(text) {
    const el = this.root.querySelector('#phaseNote');
    if (el) { el.innerHTML = text; return; }
    const box = this.root.querySelector('#mapLegend');
    if (box && ['radar', 'precip'].includes(this.layerKey)) {
      box.insertAdjacentHTML('beforeend', `<div class="legend-note phase-note" id="phaseNote">${text}</div>`);
    }
  }

  /* ---------------- sınırlar & etiketler ---------------- */

  async _loadBorders() {
    try {
      const res = await fetch('./data/tr-provinces.geojson');
      const gj = await res.json();
      this.borders = L.geoJSON(gj, {
        pane: 'borders',
        style: { color: 'rgba(148,197,255,0.30)', weight: 1, fillColor: 'rgba(30,60,110,0.05)', fillOpacity: 1 }
      }).addTo(this.map);
    } catch (err) { console.warn('Sınırlar yüklenemedi', err); }
  }

  _addLabels() {
    this.labels = L.layerGroup().addTo(this.map);
    this._labelSeq = 0;
    this._labelTimer = null;

    // bölge değişince / harita kayınca etiketleri ve aktif bölgeyi tazele
    this.map.on('moveend zoomend', () => {
      clearTimeout(this._labelTimer);
      this._labelTimer = setTimeout(() => {
        this._updateActiveRegion();
        this._refreshLabels();
        if (this.layerKey === 'radar') {
          this.radarEchoes = [];
          this._radarMeasured = false;
          this._updateRadarCoverage();
        }
      }, 350);
    });

    this._updateActiveRegion();
    this._refreshLabels();
  }

  _renderLabels(cities, temps = null) {
    this.labels.clearLayers();
    cities.forEach((p, i) => {
      const t = temps?.[i]?.temp;
      const cm = (this.layerKey === 'snow' && this.snowData) ? this._snowAt(p.lat, p.lon) : 0;
      const note = cm >= 0.5
        ? `<button class="snow-note" type="button" data-city="${p.name}" title="${p.name} kar notu" aria-label="${p.name} kar notu">i</button>`
        : '';
      const icon = L.divIcon({
        className: 'city-label',
        html: `<span class="city-pill"><b>${p.name}</b>${t != null ? `<i>${Math.round(t)}°</i>` : ''}${note}</span>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0]
      });
      L.marker([p.lat, p.lon], { icon, interactive: false, pane: 'labels' }).addTo(this.labels);
    });
    if (!this.labelsOn) this.labels.eachLayer(l => l.getElement?.()?.classList.add('hidden'));
  }

  _bindLabelClicks() {
    const pane = this.map.getPane('labels');
    if (!pane || this._labelClickBound) return;
    this._labelClickBound = true;
    pane.addEventListener('click', e => {
      const btn = e.target.closest('.snow-note');
      if (!btn) return;
      L.DomEvent.stop(e);
      this._showSnowNote(btn.dataset.city);
    });
  }

  _showSnowNote(city) {
    const p = PROVINCES.find(x => x.name === city);
    if (!p) return;
    const cm = this._snowAt(p.lat, p.lon);
    const a = snowAdvice(cm);
    const modelLabel = this.snowModel === 'ecmwf' ? 'ECMWF' : 'GFS';
    L.popup({ className: 'wx-popup snow-pop', maxWidth: 290, closeButton: true })
      .setLatLng([p.lat, p.lon])
      .setContent(`
        <div class="snow-pop-head">${a.emoji} ${city} · ${fmtCm(cm)} cm</div>
        <div class="snow-pop-title">${a.title}</div>
        <p>${a.text}</p>
        <div class="snow-pop-foot">${this.snowDays} günlük ${modelLabel} tahmini · Open-Meteo</div>`)
      .openOn(this.map);
  }

  async _refreshLabels() {
    if (!this.labels || !this.map) return;
    const b = this.map.getBounds();
    const zoom = this.map.getZoom();
    // yakınlaştıkça daha sık, uzaklaştıkça daha seyrek etiket
    const minDeg = Math.max(0.28, 0.7 * Math.pow(2, 7 - zoom));

    const rb = this.region?.bounds;
    const inRegion = p => !rb ||
      (p.lat >= rb.south && p.lat <= rb.north && p.lon >= rb.west && p.lon <= rb.east);

    const rank = name => {
      const i = LABEL_FIRST.indexOf(name);
      return i === -1 ? 999 : i;
    };
    const pool = PROVINCES
      .filter(p => inRegion(p) && b.contains([p.lat, p.lon]))
      .sort((a, c) => rank(a.name) - rank(c.name) || a.name.localeCompare(c.name, 'tr'));

    // üst üste binmeyen etiketleri seç
    const picked = [];
    for (const p of pool) {
      if (picked.length >= 20) break;
      const free = picked.every(q =>
        Math.hypot(q.lat - p.lat, (q.lon - p.lon) * 0.78) > minDeg);
      if (free) picked.push(p);
    }

    if (!picked.length) { this.labels.clearLayers(); return; }

    const seq = ++this._labelSeq;
    this._renderLabels(picked); // önce isimler, sıcaklıklar gelince güncelle
    try {
      const temps = await cityTemps(picked.map(p => [p.name, p.lat, p.lon]));
      if (seq === this._labelSeq) this._renderLabels(picked, temps);
    } catch { /* sıcaklık alınamazsa isimler kalır */ }
  }

  /* ---------------- tıklama ---------------- */

  _bindMapEvents() {
    this.map.on('click', async (e) => {
      // Birikim katmanlarında tıklama, hava popup'ı yerine cm/mm ölçeri koyar.
      if (this._probeMode()) {
        this.map.closePopup();
        this._placeProbe(e.latlng);
        return;
      }
      const { lat, lng } = e.latlng;
      const popup = L.popup({ className: 'wx-popup', maxWidth: 260, closeButton: true })
        .setLatLng(e.latlng)
        .setContent('<div class="pop-load">Nokta sorgulanıyor…</div>')
        .openOn(this.map);
      try {
        const d = await pointWeather(lat, lng);
        const cur = d.current || {};
        const key = fromWmo(cur.weather_code);
        const info = weatherInfo(key);
        const probs = d.hourly?.precipitation_probability?.slice(0, 6) || [];
        popup.setContent(`
          <div class="pop">
            <div class="pop-top">
              <span class="pop-temp">${r0(cur.temperature_2m)}°</span>
              <span class="pop-desc">${info.label}</span>
            </div>
            <div class="pop-grid">
              <span>Hissedilen <b>${r0(cur.apparent_temperature)}°</b></span>
              <span>Rüzgar <b>${windDir(cur.wind_direction_10m ?? 0)} ${r0(windKmh(cur.wind_speed_10m))} km/sa</b></span>
              <span>Nem <b>%${r0(cur.relative_humidity_2m)}</b></span>
              <span>6 sa yağış iht. <b>%${r0(Math.max(...probs, 0))}</b></span>
            </div>
            <div class="pop-coord">${lat.toFixed(3)}, ${lng.toFixed(3)}</div>
          </div>`);
      } catch {
        popup.setContent('<div class="pop-load">Bu nokta için veri alınamadı.</div>');
      }
    });
  }

  setUserMarker(lat, lon, name = 'Konumun') {
    if (!this.map) { this._pendingMarker = { lat, lon, name }; return; }
    if (this.userMarker) this.map.removeLayer(this.userMarker);
    const icon = L.divIcon({
      className: 'user-marker',
      html: '<span class="pulse"></span><span class="dot"></span>',
      iconSize: [26, 26],
      iconAnchor: [13, 13]
    });
    this.userMarker = L.marker([lat, lon], { icon, zIndexOffset: 900 })
      .addTo(this.map)
      .bindTooltip(name, { direction: 'top', offset: [0, -12], className: 'user-tip' });
  }

  flyTo(lat, lon, zoom = 9) {
    if (!this.ready) return;
    this.map.flyTo([lat, lon], zoom, { duration: 1.0 });
    this.setUserMarker(lat, lon);
  }

  /* ---------------- 3D animasyon ---------------- */

  _openAnimPanel() {
    const panel = this.root.querySelector('#animPanel');
    const ask = this.root.querySelector('#askPanel');
    if (!panel) return;
    if (ask) ask.hidden = true;
    panel.hidden = false;

    const topics = panel.querySelectorAll('[data-topic]');
    if (!panel.querySelector('[data-topic].active')) {
      const def = MAP_LAYERS.some(l => l.key === this.layerKey) ? this.layerKey : 'snow';
      topics.forEach(b => b.classList.toggle('active', b.dataset.topic === def));
    }
    const regions = panel.querySelectorAll('[data-aregion]');
    if (!panel.querySelector('[data-aregion].active')) {
      regions.forEach(b => b.classList.toggle('active', b.dataset.aregion === this.region.name));
    }
  }

  _openAskPanel() {
    const panel = this.root.querySelector('#askPanel');
    const anim = this.root.querySelector('#animPanel');
    if (!panel) return;
    this._stopAnimation();
    if (anim) anim.hidden = true;
    panel.hidden = false;
    setTimeout(() => this.root.querySelector('#askInput')?.focus(), 60);
  }

  async _startAnimation() {
    const panel = this.root.querySelector('#animPanel');
    const canvas = this.root.querySelector('#mapAnimCanvas');
    const hud = this.root.querySelector('#animHud');
    if (!panel || !canvas || !hud) return;

    const topicKey = panel.querySelector('[data-topic].active')?.dataset.topic || 'snow';
    const regionName = panel.querySelector('[data-aregion].active')?.dataset.aregion || this.region.name;
    const region = REGIONS.find(r => r.name === regionName) || this.region;
    const topic = MAP_LAYERS.find(l => l.key === topicKey) || MAP_LAYERS[0];

    panel.hidden = true;
    this._stopAnimation();
    const seq = this._animSeq;
    canvas.hidden = false;
    hud.hidden = false;
    this.root.classList.add('is-animating');
    // Animasyon sırasında radar kareleri boşuna karo indirmesin.
    this._animRadarWasPlaying = this.playing && this.layerKey === 'radar';
    if (this.layerKey === 'radar') this.stopRadar();
    const info = hull => { const el = this.root.querySelector('#animInfo'); if (el) el.textContent = hull; };
    info('Model verisi alınıyor…');

    let phase = null, acc = null;
    try {
      phase = await phaseGrid(region.bounds);
    } catch (err) {
      console.warn('Animasyon verisi alınamadı:', err);
    }
    if (topicKey === 'snow' || topicKey === 'snowfall') {
      try {
        acc = await accumGrid({ bounds: region.bounds, days: 1, model: this.snowModel });
      } catch { /* animasyon yine de çalışsın */ }
    }
    if (canvas.hidden || seq !== this._animSeq) return;

    const view = this._animSummary(topic, region, phase, acc);
    const particles = this._animParticles(topic, region, phase, acc);
    const sprites = this._animSprites();

    this._anim = {
      topic: topicKey, label: topic.label, region, view, particles, sprites,
      raf: 0,
      paused: !!window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches,
      t0: performance.now(), last: performance.now()
    };
    info(view.text);
    const toggle = this.root.querySelector('#animToggle');
    if (toggle) toggle.textContent = this._anim.paused ? 'Devam' : 'Duraklat';

    const loop = now => {
      if (!this._anim) return;
      const dt = Math.min(60, Math.max(0, now - this._anim.last));
      this._anim.last = now;
      if (!this._anim.paused) this._animProgress(now, info);
      this._drawAnimFrame(dt);
      this._anim.raf = requestAnimationFrame(loop);
    };
    this._anim.raf = requestAnimationFrame(loop);
  }

  _stopAnimation() {
    this._animSeq++;
    if (this._anim?.raf) cancelAnimationFrame(this._anim.raf);
    this._anim = null;
    const canvas = this.root.querySelector('#mapAnimCanvas');
    const hud = this.root.querySelector('#animHud');
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
      canvas.hidden = true;
    }
    if (hud) hud.hidden = true;
    this.root.classList.remove('is-animating');
    if (this._animRadarWasPlaying) {
      this._animRadarWasPlaying = false;
      if (this.layerKey === 'radar' && this.radarLayers?.length) this.startRadar();
    }
  }

  _animProgress(now, info) {
    const a = this._anim;
    if (!a) return;
    const span = 18000;
    const p = ((now - a.t0) % span) / span;
    const bar = this.root.querySelector('#animProgress');
    if (bar) bar.style.width = (p * 100).toFixed(1) + '%';
    // Video benzeri akış: her turda kısa bilgi tazelenir.
    if (p < 0.02) info(a.view.text);
  }

  /** Animasyon başlığındaki kısa model bilgisi. */
  _animSummary(topic, region, phase, acc) {
    const where = region.label || region.name;
    const pts = phase?.points || [];
    const temps = pts.map(p => p.temp).filter(v => Number.isFinite(v));
    const tMin = temps.length ? Math.min(...temps) : null;
    const tMax = temps.length ? Math.max(...temps) : null;
    const pMax = pts.length ? Math.max(...pts.map(p => p.precip || 0)) : 0;
    const snowPts = pts.filter(p => (p.snow || 0) > 0.05 || ((p.temp ?? 99) <= 0.5 && (p.precip || 0) > 0.05)).length;
    const model = this.snowModel === 'ecmwf' ? 'ECMWF' : 'GFS';

    let text = `${topic.label} · ${where}`;
    if (topic.key === 'snow' || topic.key === 'snowfall') {
      const cm = acc?.points?.length ? Math.max(...acc.points.map(p => p.cm || 0)) : 0;
      text += cm >= 0.2
        ? ` · 24 saatte en yüksek ${fmtCm(cm)} cm kar (${model})`
        : ` · 24 saatte anlamlı kar yok (${model})`;
    } else if (topic.key === 'temp' && tMin != null) {
      text += ` · ${Math.round(tMin)}…${Math.round(tMax)} °C`;
    } else if (pMax > 0.05) {
      text += ` · en yüksek yağış ${pMax.toFixed(1).replace('.', ',')} mm`;
    } else {
      text += ' · belirgin yağış yok';
    }
    if (snowPts) text += ` · ${snowPts} noktada kar`;
    return { text, where, tMin, tMax, pMax, snowPts };
  }

  /** Akış animasyonu için parçacık bulutu üretir. */
  _animParticles(topic, region, phase, acc) {
    const b = region.bounds || CONFIG.bounds;
    const rnd = (() => {
      let s = 1337;
      return () => {
        s = (s * 1664525 + 1013904223) % 4294967296;
        return s / 4294967296;
      };
    })();
    const list = [];
    const add = (lat, lon, kind, z) => list.push({
      lat, lon, kind, z,
      r: 0.55 + rnd() * 0.9,
      sp: 0.5 + rnd() * 0.9,
      ph: rnd() * Math.PI * 2,
      jitter: (rnd() - 0.5) * 0.35
    });

    const pts = phase?.points || [];
    const accPts = acc?.points || [];
    pts.forEach(p => {
      const snow = (p.snow || 0) > 0.05 || ((p.temp ?? 99) <= 0.5 && (p.precip || 0) > 0.05);
      const rain = !snow && (p.precip || 0) > 0.05 && (p.temp ?? 99) > 0.5;
      let w = 0;
      if (topic.key === 'wind' || topic.key === 'temp') w = 0.9;
      else if (topic.key === 'clouds') w = Math.max(0.12, (p.cloud || 0) / 100);
      else if (topic.key === 'snow' || topic.key === 'snowfall') w = snow ? Math.max(0.35, Math.min(1, (p.snow || 0.2) / 1.5)) : 0;
      else w = Math.max(0, Math.min(1, (p.cloud || 0) / 100 * 0.55 + Math.min(1, (p.precip || 0) / 1.5) * 0.75));
      if (topic.key === 'temp' && p.temp == null) w = 0;
      const n = Math.round(w * 13);
      for (let k = 0; k < n; k++) {
        add(p.lat + (rnd() - 0.5) * 0.22, p.lon + (rnd() - 0.5) * 0.28,
          topic.key === 'snow' || topic.key === 'snowfall' ? 'snow'
            : topic.key === 'temp' ? 'temp' : snow ? 'snow' : rain ? 'rain'
            : topic.key === 'wind' ? 'wind' : 'cloud',
          rnd());
      }
    });

    // Kar konusu için birikim ızgarasından da bulut ekle (daha yoğun görünsün).
    if ((topic.key === 'snow' || topic.key === 'snowfall') && accPts.length) {
      const maxCm = Math.max(...accPts.map(p => p.cm || 0), 0.1);
      accPts.forEach(p => {
        const w = Math.min(1, (p.cm || 0) / maxCm);
        if (w < 0.08) return;
        const n = 1 + Math.round(w * 4);
        for (let k = 0; k < n; k++) {
          add(p.lat + (rnd() - 0.5) * 0.2, p.lon + (rnd() - 0.5) * 0.25, 'snow', rnd());
        }
      });
    }

    // Veri seyrekse bölge genelinde yumuşak bir akış göster.
    if (list.length < 150) {
      const kind = topic.key === 'snow' || topic.key === 'snowfall' ? 'snow'
        : topic.key === 'temp' ? 'temp' : topic.key === 'wind' ? 'wind' : 'cloud';
      const fill = 150 - list.length;
      for (let k = 0; k < fill; k++) {
        add(b.south + rnd() * (b.north - b.south),
          b.west + rnd() * (b.east - b.west), kind, rnd() * 0.55);
      }
    }
    return list.slice(0, 520);
  }

  /** Radial sprite'ları bir kez üret (her karede gradient çizmek yavaş). */
  _animSprites() {
    if (this._animSpriteCache) return this._animSpriteCache;
    const make = (core, mid) => {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const x = c.getContext('2d');
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, core);
      g.addColorStop(0.42, mid);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, 64, 64);
      return c;
    };
    this._animSpriteCache = {
      snow: make('rgba(255,255,255,0.94)', 'rgba(203,225,255,0.24)'),
      rain: make('rgba(224,242,254,0.9)', 'rgba(59,130,246,0.45)'),
      cloud: make('rgba(226,232,240,0.55)', 'rgba(148,163,184,0.22)'),
      wind: make('rgba(240,249,255,0.8)', 'rgba(186,230,253,0.25)'),
      warm: make('rgba(255,240,200,0.85)', 'rgba(249,115,22,0.4)'),
      cold: make('rgba(230,245,255,0.85)', 'rgba(56,189,248,0.4)')
    };
    return this._animSpriteCache;
  }

  _drawAnimFrame(dt) {
    const a = this._anim;
    if (!a) return;
    const canvas = this.root.querySelector('#mapAnimCanvas');
    if (!canvas || canvas.hidden) return;
    const mapEl = this.mapEl;
    const w = mapEl.clientWidth, h = mapEl.clientHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Atmosfer tonu (konuya göre)
    const tint = a.topic === 'snow' || a.topic === 'snowfall'
      ? 'rgba(56,189,248,0.10)'
      : a.topic === 'temp' ? 'rgba(249,115,22,0.08)'
      : a.topic === 'wind' ? 'rgba(186,230,253,0.06)' : 'rgba(59,130,246,0.07)';
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, 'rgba(8,17,30,0.16)');
    bg.addColorStop(0.55, tint);
    bg.addColorStop(1, 'rgba(5,12,22,0.24)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const b = a.region.bounds || CONFIG.bounds;
    const sec = Math.min(0.1, dt / 1000);
    const now = performance.now() / 1000;

    if (a.topic === 'wind') this._animWindStreaks(ctx, w, h, now);
    this._animRibbons(ctx, w, h, now, a.topic);

    const drawList = [];
    for (const p of a.particles) {
      if (!a.paused) {
        const drift = p.sp * p.z * 0.055 * sec * 6;
        p.lon += drift;
        p.lat += drift * 0.14;
        if (p.lon > b.east + 0.35) {
          p.lon = b.west - 0.35;
          p.lat = b.south + ((p.lat - b.south) * 0.73 + 0.13 * (b.north - b.south)) % (b.north - b.south);
          if (p.lat < b.south) p.lat += (b.north - b.south);
        }
        if (p.lat > b.north + 0.35) p.lat = b.south - 0.35;
        p.ph += sec * (0.5 + p.z);
      }
      const pt = this.map.latLngToContainerPoint([p.lat, p.lon]);
      if (pt.x < -90 || pt.x > w + 90 || pt.y < -90 || pt.y > h + 90) continue;
      drawList.push({ p, x: pt.x, y: pt.y });
    }
    drawList.sort((m, n) => m.p.z - n.p.z);

    const sp = a.sprites;
    for (const { p, x, y } of drawList) {
      const depth = 0.55 + p.z * 0.9;
      const persp = 0.72 + 0.55 * (y / h);
      const base = p.kind === 'cloud' ? 56 : p.kind === 'temp' ? 62
        : p.kind === 'snow' ? 50 : p.kind === 'rain' ? 40 : 22;
      const rad = base * p.r * depth * persp;
      let sprite = sp.cloud;
      if (p.kind === 'snow') sprite = sp.snow;
      else if (p.kind === 'rain') sprite = sp.rain;
      else if (p.kind === 'wind') sprite = sp.wind;
      else if (p.kind === 'temp') sprite = (a.view.tMax != null && a.view.tMax > 9) ? sp.warm : sp.cold;

      // hareket izi (batıdan doğuya akış)
      if (p.kind === 'snow' || p.kind === 'rain') {
        ctx.globalAlpha = 0.05 + p.z * 0.12;
        ctx.strokeStyle = p.kind === 'snow' ? 'rgba(250,204,21,0.9)' : 'rgba(147,197,253,0.9)';
        ctx.lineWidth = 1 + p.z * 1.6;
        ctx.beginPath();
        ctx.moveTo(x - rad * 0.9, y - rad * 0.12);
        ctx.lineTo(x, y);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (p.kind === 'rain') {
        // yağmur: hafif eğik çizgiler + çekirdek parıltı
        ctx.globalAlpha = 0.16 + p.z * 0.22;
        ctx.strokeStyle = 'rgba(147,197,253,0.85)';
        ctx.lineWidth = 0.8 + p.z * 1.2;
        ctx.beginPath();
        const len = 8 + p.z * 16;
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.42, y + len);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (p.kind === 'cloud' || p.kind === 'snow' || p.kind === 'temp') {
        // Üç loblu yumuşak kütle: 3B hacim hissi
        const a0 = 0.45 + p.z * 0.35;
        ctx.globalAlpha = a0;
        ctx.drawImage(sprite, x - rad, y - rad, rad * 2, rad * 2);
        ctx.globalAlpha = a0 * 0.62;
        const ox = Math.cos(p.ph) * rad * 0.42;
        const oy = Math.sin(p.ph * 0.8) * rad * 0.3;
        ctx.drawImage(sprite, x - rad * 0.72 + ox, y - rad * 0.72 + oy, rad * 1.44, rad * 1.44);
        ctx.drawImage(sprite, x - rad * 0.55 - ox * 0.7, y - rad * 0.6 - oy, rad * 1.1, rad * 1.1);
      } else {
        ctx.globalAlpha = 0.5 + p.z * 0.45;
        ctx.drawImage(sprite, x - rad, y - rad, rad * 2, rad * 2);
      }

      // 3D derinlik: öndeki parçacıklara küçük parlak çekirdek
      if (p.z > 0.6) {
        ctx.globalAlpha = 0.45 + p.z * 0.4;
        ctx.drawImage(sprite, x - rad * 0.34, y - rad * 0.34, rad * 0.68, rad * 0.68);
      }

      // Kar tanesi glifi: animasyona "video" hissi verir
      if (p.kind === 'snow' && p.z > 0.4) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(p.ph * 0.55);
        ctx.globalAlpha = 0.45 + p.z * 0.45;
        ctx.fillStyle = '#fff';
        ctx.font = `${Math.round(8 + p.z * 12)}px ui-sans-serif, system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('❄', 0, 0);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }

    // Hafif sinematik vinyet
    const vg = ctx.createRadialGradient(w * 0.5, h * 0.46, Math.min(w, h) * 0.18, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(2,8,18,0.5)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    // Üst köşe başlığı (sinematik bilgi)
    ctx.font = '700 22px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(240,249,255,0.92)';
    ctx.fillText(`${a.label}`, 18, 38);
    ctx.font = '500 10.5px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(159,215,255,0.85)';
    ctx.fillText(`${a.view.where} · ${a.view.text.replace(/^.*?·\s*/, '')}`, 18, 55);

    // Alt köşe etiketi (küçük model notu)
    ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = 'rgba(207,228,251,0.72)';
    ctx.fillText(`${a.label} · ${a.view.where} · 3D akış`, 12, h - 16);
  }

  _animRibbons(ctx, w, h, now, topic) {
    const col = topic === 'snow' || topic === 'snowfall'
      ? '250,204,21'
      : topic === 'temp' ? '249,115,22'
      : topic === 'wind' ? '224,242,254' : '96,165,250';
    for (let i = 0; i < 7; i++) {
      const y0 = h * (0.15 + i * 0.115);
      const speed = 18 + i * 5;
      const off = (now * speed) % (w + 300) - 200;
      const grad = ctx.createLinearGradient(off - 160, 0, off + 220, 0);
      grad.addColorStop(0, `rgba(${col},0)`);
      grad.addColorStop(0.45, `rgba(${col},${0.055 + (i % 3) * 0.015})`);
      grad.addColorStop(1, `rgba(${col},0)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 28 + (i % 4) * 22;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let x = -40; x <= w + 40; x += 28) {
        const yy = y0 + Math.sin((x + now * 26) / 120 + i) * (10 + i * 3);
        if (x === -40) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    ctx.lineCap = 'butt';
  }

  _animWindStreaks(ctx, w, h, now) {
    for (let i = 0; i < 26; i++) {
      const seed = i * 97.13;
      const y = ((seed * 1.7 + now * (18 + (i % 5) * 9)) % (h + 120)) - 60;
      const x = ((seed * 3.1 + now * (140 + (i % 7) * 30)) % (w + 220)) - 110;
      const len = 26 + (i % 6) * 14;
      ctx.globalAlpha = 0.05 + (i % 4) * 0.018;
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y - len * 0.18);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  /* ---------------- hava asistanı ---------------- */

  async _askAI(question) {
    const box = this.root.querySelector('#askAnswer');
    const sub = this.root.querySelector('#askSub');
    if (!box) return;
    box.innerHTML = '<span class="ask-think">Bölge tahmini okunuyor…</span>';

    const region = this.region;
    let phase = null, acc = null;
    try {
      phase = await phaseGrid(region.bounds);
    } catch (err) {
      console.warn('Asistan verisi alınamadı:', err);
    }
    const dayMatch = question.match(/(\d+)\s*gün/);
    const days = dayMatch ? Math.max(2, Math.min(10, +dayMatch[1])) : 2;
    try {
      acc = await accumGrid({ bounds: region.bounds, days, model: this.snowModel });
    } catch { /* yalnızca anlık veriyle yanıtla */ }

    const ctxData = this._aiContext(region, phase, acc, days);
    const local = this._localAnswer(question, ctxData);
    box.innerHTML = '<span class="ask-think">Yapay zekâ yanıtlıyor…</span>';
    if (sub) sub.textContent = 'Open-Meteo modeli + AI yorumu';

    let ai = null;
    try {
      ai = await this._remoteAnswer(question, ctxData);
    } catch (err) {
      console.warn('AI yanıtı alınamadı, yerel yanıt:', err);
    }
    box.textContent = ai || local;
    if (!ai && sub) sub.textContent = 'Open-Meteo modeline göre yerel yanıt';
  }

  _aiContext(region, phase, acc, days) {
    const pts = phase?.points || [];
    const temps = pts.map(p => p.temp).filter(Number.isFinite);
    const clouds = pts.map(p => p.cloud).filter(Number.isFinite);
    const snowPts = pts.filter(p => (p.snow || 0) > 0.05 || ((p.temp ?? 99) <= 0.5 && (p.precip || 0) > 0.05));
    const rainPts = pts.filter(p => (p.precip || 0) > 0.05 && (p.temp ?? 99) > 0.5);
    const daily = [];
    if (acc?.points?.length) {
      for (let i = 0; i < (acc.days || 0); i++) {
        const cm = Math.max(...acc.points.map(p => p.daily?.[i]?.cm || 0));
        const rain = Math.max(...acc.points.map(p => p.daily?.[i]?.rain || 0));
        const tmin = Math.min(...acc.points.map(p => p.daily?.[i]?.tmin ?? 99));
        const tmax = Math.max(...acc.points.map(p => p.daily?.[i]?.tmax ?? -99));
        daily.push({ date: acc.dates?.[i] || `${i + 1}. gün`, cm: rnd1(cm), rain: rnd1(rain), tmin: rnd1(tmin), tmax: rnd1(tmax) });
      }
    }
    return {
      region: region.label || region.name,
      tMin: temps.length ? rnd1(Math.min(...temps)) : null,
      tMax: temps.length ? rnd1(Math.max(...temps)) : null,
      cloud: clouds.length ? Math.round(clouds.reduce((a, b) => a + b, 0) / clouds.length) : null,
      pMax: pts.length ? rnd1(Math.max(...pts.map(p => p.precip || 0))) : 0,
      snowPts: snowPts.length,
      rainPts: rainPts.length,
      snowCm: acc?.points?.length ? rnd1(Math.max(...acc.points.map(p => p.cm || 0))) : 0,
      totalRain: acc?.points?.length ? rnd1(Math.max(...acc.points.map(p => p.mm || 0))) : 0,
      daily,
      days,
      model: this.snowModel === 'ecmwf' ? 'ECMWF' : 'GFS'
    };
  }

  _localAnswer(q, d) {
    const low = q.toLocaleLowerCase('tr-TR');
    const f = v => String(v).replace('.', ',');
    const day = d.daily[1] || d.daily[0];
    const snowLine = d.snowCm >= 0.2
      ? `${d.days} günde ${d.region} genelinde en yüksek kar birikimi ${f(d.snowCm)} cm (${d.model}).`
      : `${d.days} günlük ${d.model} tahmininde ${d.region} için anlamlı kar birikimi görünmüyor.`;
    const rainLine = d.totalRain >= 0.2
      ? `${d.days} günde en yüksek yağış ${f(d.totalRain)} mm.`
      : 'Belirgin yağış beklenmiyor.';

    if (/kar|kardan|tipi/.test(low)) {
      if (d.snowPts) {
        return `Şu an ${d.region} genelinde ${d.snowPts} noktada kar etkili. ${snowLine}`;
      }
      return `Şu an modelde kar üreten nokta yok. ${snowLine}`;
    }
    if (/yağ|yağmur|ıslan|şemsiye/.test(low)) {
      return `${d.region} için ${rainLine} ${d.pMax > 0.1 ? `Anlık en yüksek yağış ${f(d.pMax)} mm/sa.` : 'Şu an yağış sinyali zayıf.'}`;
    }
    if (/rüzgar|fırtına|fırt/.test(low)) {
      return 'Rüzgar verisi bu asistan özetinde yok. Haritadaki “Rüzgar” katmanı OpenWeatherMap akışını gösterir; hız için şehir kartındaki rüzgar değerine bakabilirsin.';
    }
    if (/giy|giyin|kıyafet|mont|şemsiye/.test(low)) {
      if (d.tMin == null) return 'Sıcaklık verisi okunamadı; katmanları yenileyip tekrar sorabilirsin.';
      if (d.tMin <= 0) return `Hava soğuk: ${f(d.tMin)}…${f(d.tMax)} °C. Kalın mont, bere, eldiven ve kaymayan bot giy; yolda buzlanmaya dikkat et.`;
      if (d.tMin <= 8) return `Serin: ${f(d.tMin)}…${f(d.tMax)} °C. Katmanlı giyin, mont ve yağmura karşı şemsiye iyi olur.`;
      if (d.tMax >= 24) return `Ilık: ${f(d.tMin)}…${f(d.tMax)} °C. Hafif giyin, güneş için şapka alabilirsin.`;
      return `Ilıman: ${f(d.tMin)}…${f(d.tMax)} °C. İnce bir ceket yeterli.`;
    }
    if (/yarın|gelecek|hafta|gün/.test(low) && day) {
      return `Yarın ${d.region} için ${d.model} tahmini: en düşük ${f(day.tmin)} °C, en yüksek ${f(day.tmax)} °C. En yüksek kar ${f(day.cm)} cm, yağış ${f(day.rain)} mm.`;
    }
    if (/sıcak|derece|soğuk|hava/.test(low)) {
      if (d.tMin == null) return 'Sıcaklık verisi şu an okunamadı.';
      return `${d.region} için anlık model aralığı ${f(d.tMin)}…${f(d.tMax)} °C, ortalama bulutluluk %${d.cloud}. ${rainLine} ${snowLine}`;
    }
    if (d.tMin == null) return 'Model verisi okunamadı. Biraz sonra tekrar dene.';
    return `${d.region} özeti: ${f(d.tMin)}…${f(d.tMax)} °C, %${d.cloud} bulutluluk. ${rainLine} ${snowLine}`;
  }

  async _remoteAnswer(question, d) {
    const daily = d.daily.slice(0, 5).map(x =>
      `${x.date}: en düşük ${x.tmin}°C, en yüksek ${x.tmax}°C, kar ${x.cm}cm, yağış ${x.rain}mm`).join('; ');
    const prompt = [
      'Sen "Marmara Hava" sitesinin Türkçe hava durumu asistanısın.',
      'Yalnızca aşağıdaki Open-Meteo model özetine dayanarak soruyu 2-3 kısa cümleyle yanıtla.',
      'Veri yoksa uydurma; "modelde bu bilgi yok" de. Samimi ve net ol.',
      `Bölge: ${d.region}. Anlık sıcaklık aralığı: ${d.tMin}…${d.tMax} °C. Bulutluluk: %${d.cloud}. En yüksek anlık yağış: ${d.pMax} mm/sa. Kar noktası: ${d.snowPts}.`,
      `${d.days} günlük en yüksek kar: ${d.snowCm} cm, en yüksek yağış: ${d.totalRain} mm. Model: ${d.model}. Günlük: ${daily}.`,
      `Soru: ${question}`
    ].join('\n');

    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 18000);
    try {
      const res = await fetch(
        `https://text.pollinations.ai/${encodeURIComponent(prompt)}?model=openai&seed=${Date.now() % 99991}`,
        { signal: ctl.signal, cache: 'no-store' }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = (await res.text()).trim();
      if (!text || text.length < 12 || /error|not available/i.test(text.slice(0, 40))) return null;
      return text
        .replace(/^["']|["']$/g, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/`+/g, '')
        .slice(0, 1200);
    } finally {
      clearTimeout(timer);
    }
  }

  refreshSnow() {
    this.snowData = null;
    this._removeProbe();
    if (this.snowLayer) { this.map.removeLayer(this.snowLayer); this.snowLayer = null; }
    if (this.layerKey === 'snow') this._ensureSnow();
  }
}

/* ---------------- minik ikonlar ---------------- */

function chipIcon(name) {
  const paths = {
    radar: '<path d="M12 12 L19 5"/><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7a5 5 0 1 0 5 5"/>',
    rain: '<path d="M7 15a4 4 0 0 1 0-8 5 5 0 0 1 9.5-1A3.5 3.5 0 0 1 18 15"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
    temp: '<path d="M10 13V5a2 2 0 1 1 4 0v8a4 4 0 1 1-4 0Z"/><path d="M12 9v5"/>',
    snow: '<path d="M12 3v18M4 7l16 10M20 7L4 17"/>',
    wind: '<path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 12h15a3 3 0 1 1-3 3"/><path d="M3 16h8"/>',
    cloud: '<path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.5-1A3.5 3.5 0 0 1 18 18Z"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/><circle cx="12" cy="12" r="2.5"/>',
    ask: '<path d="M21 12a8 8 0 0 1-8 8H8l-4 3v-5.5A8 8 0 1 1 21 12Z"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.6"/><path d="M12 16.4h.01"/>'
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || ''}</svg>`;
}

const iconPlay = () => '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>';
const iconPause = () => '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M7 5h4v14H7zM13 5h4v14h-4z"/></svg>';
