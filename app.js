/* ============================================================
   Marmara Hava — uygulama
   ============================================================ */

import { CONFIG } from './config.js';
import { PROVINCES } from './provinces.js';
import { loadAll, owmGeo, owmReverse, saveLast, readLast, openMeteo } from './api.js';
import {
  fromOwmIcon, fromWmo, weatherInfo, alertHeadline, alertBody, TYPE_LABEL,
  fmtTime, fmtDateLong, fmtDayShort, relMinutes, minutesUntil, parseTime,
  windDir, windKmh, beaufort, uvLabel, r0, r1, alertIcon
} from './logic.js';
import { wxIcon, miniIcon } from './icons.js';
import { Sky, initParallax, initTilt, initReveal, countUp } from './effects.js';
import { Notify, AlertWatcher } from './notify.js';
import { WeatherMap } from './map.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* noop */ } }
};

const state = {
  loc: null,
  data: null,
  alert: null,
  sky: null,
  map: null,
  hourlyDay: 0,
  busy: false,
  lastError: null
};

/* ============================================================
   BAŞLAT
   ============================================================ */

async function boot() {
  document.body.classList.remove('boot');
  state.sky = new Sky($('#fx'));
  initParallax();
  initTilt();
  initReveal();

  buildSkeletons();
  bindUI();

  Notify.init().then(updateNotifUI);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', (e) => {
      const d = e.data;
      if (d?.type === 'mh:goto' && d.lat != null) {
        state.map?.flyTo(d.lat, d.lon, 10);
        toast(`${d.name || 'Konum'} haritada gösteriliyor`, 'ok');
      }
    });
  }

  const saved = store.get(CONFIG.storageKeys.location, null);
  if (saved?.lat != null) {
    setLocation(saved, { silent: true, skipSave: true });
  } else {
    // ilk açılışta boş ekran yerine hemen varsayılan şehri göster
    await loadDefault();
    const perm = await geoPermission();
    if (perm === 'denied') {
      openLocModal();
    } else {
      try {
        const pos = await getPosition(8000);
        await useCoords(pos.coords.latitude, pos.coords.longitude);
      } catch {
        openLocModal();
      }
    }
  }

  setInterval(() => { if (!document.hidden) refresh({ quiet: true }); }, CONFIG.refreshMs);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && Date.now() - (state.data?.fetchedAt || 0) > CONFIG.refreshMs) refresh({ quiet: true });
  });
  window.addEventListener('online', () => toast('Bağlantı geri geldi', 'ok'));
  window.addEventListener('offline', () => toast('Çevrimdışısın — son veriler gösteriliyor', 'warn'));

  setInterval(updateAlertCountdown, 30000);
  initMap();
}

/* ============================================================
   KONUM
   ============================================================ */

function getPosition(timeout = 9000) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Konum desteklenmiyor'));
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false, timeout, maximumAge: 10 * 60000
    });
  });
}

async function useCoords(lat, lon, extra = {}) {
  let name = extra.name, detail = extra.detail || '';
  if (!name) {
    try {
      const [r] = await owmReverse(lat, lon);
      if (r) {
        name = r.name || 'Konumun';
        detail = [r.state, r.country === 'TR' ? 'Türkiye' : r.country].filter(Boolean).join(', ');
      }
    } catch { /* yoksay */ }
  }
  const loc = { name: name || 'Konumun', detail, lat, lon, source: extra.source || 'gps' };
  setLocation(loc);
}

function setLocation(loc, { silent = false, skipSave = false } = {}) {
  state.loc = loc;
  if (!skipSave) store.set(CONFIG.storageKeys.location, loc);
  $('#locName').textContent = loc.name;
  $('#locDetail').textContent = loc.detail || '';
  $('#searchInput').value = '';
  closeSuggest();
  closeLocModal();

  state.map?.flyTo(loc.lat, loc.lon, 9);
  state.map?.setUserMarker(loc.lat, loc.lon, loc.name);

  if (!silent) toast(`${loc.name} seçildi`, 'ok');
  refresh();
  if (watcher) { watcher.setLocation(loc); }

  // ilçe seçimlerinde il adını tamamla
  if (!loc.detail || loc.detail === 'Türkiye') {
    owmReverse(loc.lat, loc.lon).then(([r]) => {
      if (!r?.state) return;
      loc.detail = `${r.state}, Türkiye`;
      if (state.loc === loc) $('#locDetail').textContent = loc.detail;
      store.set(CONFIG.storageKeys.location, loc);
    }).catch(() => {});
  }
}

async function loadDefault() {
  state.loc = { ...CONFIG.defaultLocation };
  $('#locName').textContent = state.loc.name;
  $('#locDetail').textContent = 'Varsayılan';
  await refresh();
}

async function geoPermission() {
  try {
    if (!navigator.permissions?.query) return 'unknown';
    const st = await navigator.permissions.query({ name: 'geolocation' });
    return st.state;
  } catch { return 'unknown'; }
}

/* ============================================================
   VERİ YÜKLEME
   ============================================================ */

let watcher = null;

async function refresh({ quiet = false } = {}) {
  if (!state.loc) return;
  if (state.busy) { state.queued = true; return; }
  state.busy = true;
  document.body.classList.add('loading');
  if (!quiet) $('#refreshBtn')?.classList.add('spin');

  try {
    const data = await loadAll(state.loc.lat, state.loc.lon);
    state.data = data;
    state.lastError = null;
    saveLast(state.loc, data);
    renderAll();
    document.body.classList.remove('offline');
    if (!quiet) toast('Hava durumu güncellendi', 'ok');
  } catch (err) {
    state.lastError = err.message;
    const cached = readLast();
    if (cached?.data && !state.data) {
      state.data = cached.data;
      renderAll();
      document.body.classList.add('offline');
      toast('Canlı veriye ulaşılamadı — son kayıt gösteriliyor', 'warn');
    } else {
      toast(err.message || 'Veri alınamadı', 'err');
    }
  } finally {
    state.busy = false;
    document.body.classList.remove('loading');
    $('#refreshBtn')?.classList.remove('spin');
    updateUpdatedAt();
    if (state.queued) {
      state.queued = false;
      setTimeout(() => refresh({ quiet: true }), 250);
    }
  }
}

/* ============================================================
   RENDER
   ============================================================ */

function renderAll() {
  const { om, owm } = state.data || {};
  if (!om && !owm) return;
  renderHero(om, owm);
  renderAlert(state.alert);
  renderHourDays(om);
  renderHourly(om);
  renderDaily(om);
  renderDetails(om, owm);
  renderSun(om, owm);
  updateUpdatedAt();

  if (om?.minutely_15) {
    if (!watcher) initWatcher();
    watcher.update(om.minutely_15);
  }
}

function currentValues(om, owm) {
  const cur = om?.current || {};
  const temp = cur.temperature_2m ?? owm?.main?.temp ?? null;
  const code = cur.weather_code ?? null;
  const key = code != null ? fromWmo(code) : fromOwmIcon(owm?.weather?.[0]?.icon);
  const isDay = cur.is_day != null ? !!cur.is_day : isDayNow();
  return {
    temp,
    feels: cur.apparent_temperature ?? owm?.main?.feels_like ?? null,
    humidity: cur.relative_humidity_2m ?? owm?.main?.humidity ?? null,
    pressure: cur.pressure_msl ?? owm?.main?.pressure ?? null,
    wind: cur.wind_speed_10m ?? owm?.wind?.speed ?? null,
    gust: cur.wind_gusts_10m ?? null,
    windDir: cur.wind_direction_10m ?? owm?.wind?.deg ?? null,
    cloud: cur.cloud_cover ?? owm?.clouds?.all ?? null,
    precip: cur.precipitation ?? owm?.rain?.['1h'] ?? 0,
    visibility: om?.hourly?.visibility?.[nowHourIndex(om)] ?? owm?.visibility ?? null,
    isDay, key,
    desc: weatherInfo(key).label,
    descOwm: owm?.weather?.[0]?.description || null,
    sunrise: om?.daily?.sunrise?.[0] ?? (owm?.sys?.sunrise ? new Date(owm.sys.sunrise * 1000) : null),
    sunset: om?.daily?.sunset?.[0] ?? (owm?.sys?.sunset ? new Date(owm.sys.sunset * 1000) : null)
  };
}

function renderHero(om, owm) {
  const c = currentValues(om, owm);
  const info = weatherInfo(c.key);

  $('#tempBig').dataset.val = $('#tempBig').dataset.val || '0';
  countUp($('#tempBig'), c.temp ?? 0);
  $('#condLabel').textContent = c.desc;
  $('#feels').textContent = c.feels != null ? `Hissedilen ${r0(c.feels)}°` : '';
  $('#nowDate').textContent = fmtDateLong(new Date());
  $('#nowIcon').innerHTML = wxIcon(info.icon, { isDay: c.isDay, size: 168 });

  const d0 = om?.daily;
  if (d0?.temperature_2m_max?.[0] != null) {
    $('#todayRange').innerHTML =
      `<span class="hi">↑ ${r0(d0.temperature_2m_max[0])}°</span>
       <span class="lo">↓ ${r0(d0.temperature_2m_min[0])}°</span>
       ${d0.precipitation_probability_max?.[0] != null
        ? `<span class="pop">💧 %${r0(d0.precipitation_probability_max[0])}</span>` : ''}`;
  } else $('#todayRange').innerHTML = '';

  const metrics = [
    ['humidity', 'Nem', `%${r0(c.humidity)}`, ''],
    ['wind', 'Rüzgar', `${windDir(c.windDir)} ${r0(windKmh(c.wind))}`, 'km/sa'],
    ['pressure', 'Basınç', `${r0(c.pressure)}`, 'hPa'],
    ['cloud', 'Bulut', `%${r0(c.cloud)}`, '']
  ];
  $('#nowMetrics').innerHTML = metrics.map(([ic, label, val, unit]) => `
    <div class="metric">
      <span class="metric-ico">${mIcon(ic)}</span>
      <span class="metric-val">${val}<i>${unit}</i></span>
      <span class="metric-label">${label}</span>
    </div>`).join('');

  // gökyüzü teması
  const density = { 'rain-heavy': 1.35, thunder: 1.3, hail: 1.35, rain: 0.9, drizzle: 0.45, snow: 1, 'snow-heavy': 1.25, sleet: 0.7 }[c.key] || 1;
  state.sky.setCondition(info.sky, c.isDay, { density });
  document.documentElement.style.setProperty('--temp-hue', String(tempHue(c.temp)));
  const theme = document.querySelector('meta[name="theme-color"]');
  if (theme) theme.setAttribute('content', c.isDay ? '#1b2a45' : '#080d18');

  // sekme başlığı
  document.title = `${r0(c.temp)}° ${c.desc} · ${state.loc?.name || 'Marmara Hava'}`;
}

function renderAlert(alert) {
  const card = $('#alertCard');
  if (!alert) {
    card.className = 'alert-card glass tilt calm';
    card.innerHTML = `
      <div class="alert-head">
        <span class="alert-orb calm">✓</span>
        <div><h2>Şu an sakin</h2><p>Önümüzdeki 3 saatte konumuna yaklaşan yağış kütlesi görünmüyor.</p></div>
      </div>
      <div class="alert-foot">
        <span class="mini-note">${Notify.permission === 'granted' ? 'Bildirimler açık — kütle yaklaşınca haber vereceğim.' : 'Bildirimleri açarsan yaklaşan yağışı kaçırmazsın.'}</span>
        <button class="btn tiny" id="alertNotifBtn">${Notify.permission === 'granted' ? 'Test et' : 'Bildirimleri aç'}</button>
      </div>`;
  } else {
    const lvl = alert.intensity.level;
    card.className = `alert-card glass tilt active lvl-${lvl} ${alert.type}`;
    const pct = Math.max(6, Math.min(100, (1 - alert.minutes / 90) * 100));
    card.innerHTML = `
      <div class="alert-head">
        <span class="alert-orb ${alert.type}">${alertIcon(alert.type)}</span>
        <div>
          <h2>${alertHeadline(alert).replace(/^\S+\s/, '')}</h2>
          <p id="alertWhen">${relMinutes(alert.minutes)} · ${alert.intensity.label}</p>
        </div>
      </div>
      <div class="alert-meter"><i style="width:${pct}%"></i></div>
      <div class="alert-stats">
        <span><b>${alert.intensity.label}</b><i>Şiddet</i></span>
        <span><b>${alert.peakRate.toFixed(1)}</b><i>mm/sa</i></span>
        <span><b>${Math.round(alert.temp)}°C</b><i>${alert.type === 'snow' ? 'Kar' : 'Yağmur'}</i></span>
        <span><b>~${alert.durationMin} dk</b><i>Süre</i></span>
      </div>
      <div class="alert-foot">
        <span class="mini-note">${alert.type === 'snow' ? 'Sıcaklık 0 °C altında → kar' : 'Sıcaklık 0 °C üzerinde → yağmur'}</span>
        <button class="btn tiny" id="alertNotifBtn">${Notify.permission === 'granted' ? 'Bildirim gönder' : 'Bildirimi aç'}</button>
      </div>`;
  }
  $('#alertNotifBtn')?.addEventListener('click', onNotifAction);
}

function updateAlertCountdown() {
  if (!state.alert) return;
  const el = $('#alertWhen');
  if (el) el.textContent = `${relMinutes(minutesUntil(state.alert.start))} · ${state.alert.intensity.label}`;
}

/** Saatlik veriyi yerel günlere böler (en fazla 7 gün). */
function hourDays(om) {
  const times = om?.hourly?.time || [];
  const days = [];
  for (let i = 0; i < times.length; i++) {
    const t = parseTime(times[i]);
    const key = `${t.getFullYear()}-${t.getMonth()}-${t.getDate()}`;
    let d = days[days.length - 1];
    if (!d || d.key !== key) {
      d = { key, date: t, start: i, end: i, indices: [] };
      days.push(d);
    }
    d.end = i;
    d.indices.push(i);
  }
  return days.slice(0, 7);
}

/** 7 günlük, yatay kaydırılabilir gün şeridi. */
function renderHourDays(om) {
  const box = $('#hourDays');
  if (!box) return;
  const days = hourDays(om);
  if (!days.length) { box.innerHTML = ''; return; }
  if (state.hourlyDay >= days.length) state.hourlyDay = 0;

  const h = om.hourly;
  const prev = box.scrollLeft;
  box.innerHTML = days.map((d, i) => {
    let probMax = 0, total = 0;
    for (const idx of d.indices) {
      probMax = Math.max(probMax, h.precipitation_probability?.[idx] ?? 0);
      total += h.precipitation?.[idx] ?? 0;
    }
    const name = fmtDayShort(d.date, i);
    const date = new Intl.DateTimeFormat('tr-TR', {
      day: 'numeric', month: 'short', timeZone: 'Europe/Istanbul'
    }).format(d.date);
    const meta = total >= 0.1 ? `💧 ${r1(total)} mm` : probMax ? `%${r0(probMax)}` : '—';
    return `<button class="day-chip ${i === state.hourlyDay ? 'active' : ''}" data-day="${i}" type="button" role="tab" aria-selected="${i === state.hourlyDay}">
      <b>${name}</b><span>${date}</span><i class="${probMax >= 40 || total >= 0.1 ? 'wet' : ''}">${meta}</i>
    </button>`;
  }).join('');
  box.scrollLeft = prev;
  const active = box.querySelector('.day-chip.active');
  if (active) {
    const ar = active.getBoundingClientRect(), br = box.getBoundingClientRect();
    box.scrollLeft += (ar.left - br.left) - (br.width - ar.width) / 2;
  }
}

function renderHourly(om) {
  const box = $('#hourly');
  const h = om?.hourly;
  if (!h?.time) { box.innerHTML = '<div class="empty">Saatlik veri yok.</div>'; return; }

  const days = hourDays(om);
  if (!days.length) { box.innerHTML = '<div class="empty">Saatlik veri yok.</div>'; return; }
  if (state.hourlyDay >= days.length) state.hourlyDay = 0;

  const day = days[state.hourlyDay];
  const nowIdx = nowHourIndex(om);
  const inDay = nowIdx >= day.start && nowIdx <= day.end;
  const start = state.hourlyDay === 0 && inDay
    ? Math.max(day.start, nowIdx)
    : day.start;

  const items = [];
  for (let i = start; i <= day.end; i++) {
    const t = parseTime(h.time[i]);
    const key = fromWmo(h.weather_code?.[i]);
    const temp = h.temperature_2m?.[i];
    const prob = h.precipitation_probability?.[i] ?? 0;
    const mm = h.precipitation?.[i] ?? 0;
    const snow = h.snowfall?.[i] ?? 0;
    const isDay = h.is_day?.[i] != null ? !!h.is_day[i] : (t.getHours() >= 7 && t.getHours() < 18);
    const type = temp <= 0 || snow > 0 ? 'snow' : 'rain';
    const width = Math.max(prob ? 4 : 0, Math.min(100, prob));
    const isNow = i === nowIdx;
    items.push(`
      <div class="hour ${isNow ? 'now' : ''} ${prob >= 40 ? 'wet' : ''}" title="${weatherInfo(key).label}${mm ? ' · ' + r1(mm) + ' mm' : ''}">
        <span class="hour-time">${isNow ? 'Şimdi' : fmtTime(t)}</span>
        <span class="hour-ico">${miniIcon(weatherInfo(key).icon, isDay)}</span>
        <span class="hour-temp">${r0(temp)}°</span>
        <span class="hour-meter ${type}${prob ? '' : ' off'}"><i style="width:${width}%"></i></span>
        <span class="hour-prob">${prob ? '%' + r0(prob) : ''}</span>
        <span class="hour-mm">${snow > 0 ? '❄ ' + r1(snow) + ' cm' : mm >= 0.05 ? '💧 ' + r1(mm) + ' mm' : ''}</span>
        <span class="hour-wind" title="Rüzgar ${windDir(h.wind_direction_10m?.[i])} ${r0(windKmh(h.wind_speed_10m?.[i]))} km/sa">${windDir(h.wind_direction_10m?.[i])} ${r0(windKmh(h.wind_speed_10m?.[i]))}</span>
      </div>`);
  }
  box.innerHTML = items.join('');

  const note = $('#hourNote');
  if (note) {
    const dayName = fmtDayShort(day.date, state.hourlyDay);
    note.textContent = `${dayName} · ${items.length} saat · ${state.loc?.name || ''}`;
  }

  const nowEl = box.querySelector('.hour.now');
  if (nowEl) {
    const nr = nowEl.getBoundingClientRect(), br = box.getBoundingClientRect();
    box.scrollLeft += (nr.left - br.left) - (br.width - nr.width) / 2;
  }
}

function renderDaily(om) {
  const box = $('#daily');
  const d = om?.daily;
  if (!d?.time) { box.innerHTML = '<div class="empty">Günlük veri yok.</div>'; return; }
  const mins = d.temperature_2m_min || [];
  const maxs = d.temperature_2m_max || [];
  const weekMin = Math.min(...mins.filter(v => v != null));
  const weekMax = Math.max(...maxs.filter(v => v != null));
  const span = Math.max(1, weekMax - weekMin);

  box.innerHTML = d.time.map((tStr, i) => {
    const date = parseTime(tStr);
    const key = fromWmo(d.weather_code?.[i]);
    const info = weatherInfo(key);
    const min = mins[i], max = maxs[i];
    const left = ((min - weekMin) / span) * 100;
    const width = Math.max(6, ((max - min) / span) * 100);
    const prob = d.precipitation_probability_max?.[i] ?? 0;
    const snow = d.snowfall_sum?.[i] ?? 0;
    return `
      <div class="day ${i === 0 ? 'today' : ''}">
        <div class="day-name">
          <b>${fmtDayShort(date, i)}</b>
          <span>${new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' }).format(date)}</span>
        </div>
        <div class="day-ico">${miniIcon(info.icon, true)}</div>
        <div class="day-range">
          <span class="min">${r0(min)}°</span>
          <div class="range-bar"><i style="left:${left}%;width:${width}%"></i></div>
          <span class="max">${r0(max)}°</span>
        </div>
        <div class="day-meta">
          <span class="day-desc">${info.label}</span>
          <span class="day-precip ${snow > 0 ? 'snow' : ''}">${snow > 0 ? '❄️ ' + r1(snow) + ' cm' : prob ? '💧 %' + r0(prob) : '—'}</span>
        </div>
      </div>`;
  }).join('');
}

function renderDetails(om, owm) {
  const c = currentValues(om, owm);
  const idx = nowHourIndex(om);
  const h = om?.hourly || {};
  const dew = h.temperature_2m?.[idx] != null && h.relative_humidity_2m?.[idx] != null
    ? h.temperature_2m[idx] - ((100 - h.relative_humidity_2m[idx]) / 5) : null;
  const vis = h.visibility?.[idx] != null ? h.visibility[idx] / 1000 : (c.visibility ? c.visibility / 1000 : null);
  const uv = om?.daily?.uv_index_max?.[0] ?? h.uv_index?.[idx] ?? null;
  const gust = c.gust != null ? windKmh(c.gust) : null;
  const bf = beaufort(windKmh(c.wind) || 0);

  const tiles = [
    ['thermo', 'Hissedilen', c.feels != null ? `${r0(c.feels)}°` : '—', 'gerçek sıcaklık hissi'],
    ['humidity', 'Nem', c.humidity != null ? `%${r0(c.humidity)}` : '—', c.humidity > 70 ? 'yüksek' : c.humidity < 30 ? 'kuru' : 'normal'],
    ['wind', 'Rüzgar', `${windDir(c.windDir)} · ${r0(windKmh(c.wind))} km/sa`, bf.label],
    ['gust', 'Hamle', gust != null ? `${r0(gust)} km/sa` : '—', gust > 50 ? 'dikkat' : 'sakin seyir'],
    ['gauge', 'Basınç', c.pressure != null ? `${r0(c.pressure)} hPa` : '—', c.pressure > 1015 ? 'yüksek' : c.pressure < 1005 ? 'alçak' : 'normal'],
    ['eye', 'Görüş', vis != null ? `${r1(vis)} km` : '—', vis != null && vis < 4 ? 'puslu' : 'açık'],
    ['uv', 'UV indeksi', uv != null ? `${r1(uv)}` : '—', uvLabel(uv)],
    ['droplet', 'Çiy noktası', dew != null ? `${r0(dew)}°` : '—', dew != null && dew > 16 ? 'nemli' : 'kuru'],
    ['cloud', 'Bulutluluk', c.cloud != null ? `%${r0(c.cloud)}` : '—', c.cloud > 80 ? 'kapalı' : c.cloud > 40 ? 'parçalı' : 'açık'],
    ['rain', 'Bugün yağış', om?.daily?.precipitation_sum?.[0] != null ? `${r1(om.daily.precipitation_sum[0])} mm` : '—',
      (om?.daily?.snowfall_sum?.[0] || 0) > 0
        ? `${r1(om.daily.snowfall_sum[0])} cm kar`
        : (om?.daily?.precipitation_sum?.[0] || 0) > 0 ? 'yağmur' : 'yağış yok']
  ];

  $('#details').innerHTML = tiles.map(([ic, label, val, sub]) => `
    <div class="detail">
      <span class="detail-ico">${mIcon(ic)}</span>
      <div class="detail-body">
        <span class="detail-label">${label}</span>
        <span class="detail-val">${val}</span>
        <span class="detail-sub">${sub || ''}</span>
      </div>
    </div>`).join('');
}

function renderSun(om, owm) {
  const c = currentValues(om, owm);
  const sr = c.sunrise ? parseTime(c.sunrise) : null;
  const ss = c.sunset ? parseTime(c.sunset) : null;
  if (!sr || !ss) { $('#sunCard').innerHTML = ''; return; }

  const now = new Date();
  const total = ss - sr;
  const passed = Math.max(0, Math.min(1, (now - sr) / total));
  const dayLen = Math.round(total / 60000);
  const hh = Math.floor(dayLen / 60), mm = dayLen % 60;
  const pct = Math.round(passed * 100);

  // güneşi yay üzerinde konumlandır (quadratic bezier)
  const bx = (1 - passed) ** 2 * 10 + 2 * (1 - passed) * passed * 100 + passed ** 2 * 190;
  const by = (1 - passed) ** 2 * 80 + 2 * (1 - passed) * passed * -10 + passed ** 2 * 80;
  const sunStyle = `left:${(bx / 2).toFixed(1)}%;top:${(by / 0.9).toFixed(1)}%`;

  $('#sunCard').innerHTML = `
    <div class="sun-head"><h2>Günün ışığı</h2><span>${hh} sa ${mm} dk</span></div>
    <div class="sun-arc">
      <svg viewBox="0 0 200 90" preserveAspectRatio="none">
        <defs>
          <linearGradient id="sunArcGrad" x1="0" x2="1">
            <stop offset="0" stop-color="#ffb36b"/><stop offset=".5" stop-color="#ffe9a8"/><stop offset="1" stop-color="#ff9f7a"/>
          </linearGradient>
        </defs>
        <path class="arc-bg" d="M10 80 Q100 -10 190 80"/>
        <path class="arc-fg" d="M10 80 Q100 -10 190 80" pathLength="100"
              stroke-dasharray="${pct} 100"/>
      </svg>
      <div class="sun-pos" style="${sunStyle}"></div>
    </div>
    <div class="sun-times">
      <span><i>↑</i> Gün doğumu <b>${fmtTime(sr)}</b></span>
      <span><i>↓</i> Gün batımı <b>${fmtTime(ss)}</b></span>
    </div>`;
}

function buildSkeletons() {
  $('#hourly').innerHTML = Array.from({ length: 10 }, () => '<div class="hour skel"></div>').join('');
  $('#daily').innerHTML = Array.from({ length: 5 }, () => '<div class="day skel"></div>').join('');
  $('#details').innerHTML = Array.from({ length: 8 }, () => '<div class="detail skel"></div>').join('');
}

function updateUpdatedAt() {
  const at = state.data?.fetchedAt;
  const el = $('#updatedAt');
  if (el && at) {
    el.textContent = `Son güncelleme ${fmtTime(new Date(at))}`;
  }
  const dot = $('#liveDot');
  if (dot) dot.classList.toggle('stale', !!state.lastError);
}

/* ============================================================
   BİLDİRİMLER
   ============================================================ */

function initWatcher() {
  watcher = new AlertWatcher({
    onAlert: (a) => { state.alert = a; renderAlert(a); },
    onStatus: (s) => {
      if (!s.ok) console.warn('Uyarı kontrolü başarısız:', s.error);
    }
  });
  if (state.loc) watcher.setLocation(state.loc);
  watcher.start();
}

async function onNotifAction() {
  if (Notify.permission !== 'granted') {
    const p = await Notify.request();
    updateNotifUI();
    if (p === 'granted') {
      toast('Bildirimler açıldı', 'ok');
      Notify.show({
        title: '🔔 Bildirimler hazır',
        body: 'Yaklaşan yağmur/kar kütlesi olduğunda haber vereceğim.',
        tag: 'mh-welcome'
      });
    } else if (p === 'denied') {
      toast('Bildirim izni reddedildi. Tarayıcı ayarlarından açabilirsin.', 'warn');
    }
  } else if (state.alert) {
    Notify.show({
      title: alertHeadline(state.alert),
      body: alertBody(state.alert),
      tag: 'mh-manual-' + Date.now()
    });
    toast('Test bildirimi gönderildi', 'ok');
  } else {
    await Notify.test();
    toast('Test bildirimi gönderildi', 'ok');
  }
}

function updateNotifUI() {
  const bell = $('#notifBtn');
  const granted = Notify.permission === 'granted';
  bell?.classList.toggle('on', granted);
  const st = $('#notifStatus');
  if (st) {
    st.className = `notif-status ${granted ? 'ok' : Notify.permission === 'denied' ? 'bad' : ''}`;
    st.innerHTML = granted
      ? '<b>Bildirimler açık</b><span>Yaklaşan yağış kütlesini 5 dakikada bir kontrol ediyorum.</span>'
      : Notify.permission === 'denied'
        ? '<b>Bildirimler kapalı</b><span>Tarayıcı adres çubuğundaki kilit ikonundan izin verebilirsin.</span>'
        : '<b>Bildirimler kapalı</b><span>Açtığında yaklaşan yağmur/kar kütlesini haber vereceğim.</span>';
  }
  const btn = $('#notifEnable');
  if (btn) btn.textContent = granted ? 'Bildirim gönder' : 'Bildirimleri aç';
  const test = $('#notifTest');
  if (test) test.hidden = granted;
}

/* ============================================================
   ARAMA
   ============================================================ */

function attachSearch(input, panel, { onPick } = {}) {
  let items = [], active = -1, timer = null, reqId = 0;

  const close = () => { panel.hidden = true; panel.innerHTML = ''; active = -1; };
  input.addEventListener('input', () => {
    const q = input.value.trim();
    clearTimeout(timer);
    if (q.length < 2) { close(); return; }
    timer = setTimeout(() => search(q), 260);
  });
  input.addEventListener('focus', () => { if (items.length) panel.hidden = false; });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && panel.hidden && input.value.trim().length >= 2) {
      e.preventDefault();
      clearTimeout(timer);
      search(input.value.trim()).then(() => { if (items.length) pick(items[0]); });
      return;
    }
    if (panel.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(items.length - 1, active + 1); paint(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(0, active - 1); paint(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (items.length) pick(items[active >= 0 ? active : 0]);
    }
    else if (e.key === 'Escape') { close(); }
  });
  document.addEventListener('click', (e) => {
    if (!panel.contains(e.target) && e.target !== input) close();
  });

  function paint() {
    $$('.sug', panel).forEach((el, i) => el.classList.toggle('active', i === active));
  }

  async function search(q) {
    const id = ++reqId;
    const local = PROVINCES
      .filter(p => p.name.toLocaleLowerCase('tr').startsWith(q.toLocaleLowerCase('tr')))
      .slice(0, 5)
      .map(p => ({ name: p.name, detail: 'Türkiye', lat: p.lat, lon: p.lon, kind: 'il' }));

    items = local;
    if (local.length) render(`<div class="sug-head">İller</div>` + local.map(sugHTML).join(''));

    try {
      const remote = await owmGeo(q);
      if (id !== reqId) return;
      const merged = [...local];
      const seen = new Set(local.map(m => `${m.name}|${m.detail}`));
      for (const r of remote) {
        const detail = [r.state, r.country === 'TR' ? 'Türkiye' : r.country].filter(Boolean).join(', ');
        const k = `${r.name}|${detail}`;
        if (seen.has(k)) continue;
        seen.add(k);
        merged.push({
          name: r.name,
          detail,
          lat: r.lat, lon: r.lon,
          kind: r.state ? 'ilçe' : (r.country === 'TR' ? 'yer' : 'dünya')
        });
      }
      items = merged.slice(0, 8);
      render((local.length ? '<div class="sug-head">İller</div>' : '') + items.map(sugHTML).join(''));
    } catch {
      if (!local.length) render('<div class="sug-empty">Sonuç bulunamadı</div>');
    }
  }

  function render(html) {
    panel.innerHTML = html;
    panel.hidden = false;
    active = -1;
    $$('.sug', panel).forEach((el, i) => {
      el.addEventListener('mouseenter', () => { active = i; paint(); });
      el.addEventListener('click', () => pick(items[i]));
    });
  }

  function sugHTML(s, i) {
    return `<button class="sug" type="button" data-i="${i}">
      <span class="sug-pin">${mIcon('pin')}</span>
      <span class="sug-text"><b>${s.name}</b><small>${s.detail || ''}</small></span>
      <span class="sug-kind">${s.kind}</span>
    </button>`;
  }

  function pick(s) {
    if (!s) return;
    close();
    input.value = '';
    input.blur();
    onPick(s);
  }

  return { close };
}

/* ============================================================
   HARİTA
   ============================================================ */

let mapObserver = null;
function initMap() {
  const shell = $('#mapShell');
  if (!shell) return;
  state.map = new WeatherMap(shell);
  const start = () => {
    state.map.init().then(() => {
      if (state.loc) {
        state.map.setUserMarker(state.loc.lat, state.loc.lon, state.loc.name);
        state.map.map.setView([state.loc.lat, state.loc.lon], 8);
      }
    });
    mapObserver?.disconnect();
  };
  if ('IntersectionObserver' in window) {
    mapObserver = new IntersectionObserver((en) => {
      if (en.some(e => e.isIntersecting)) start();
    }, { rootMargin: '300px' });
    mapObserver.observe(shell);
  } else start();
}

/* ============================================================
   UI BAĞLAMA
   ============================================================ */

function bindUI() {
  $('#refreshBtn').addEventListener('click', () => refresh());

  $('#geoBtn').addEventListener('click', async () => {
    const btn = $('#geoBtn');
    btn.classList.add('spin');
    try {
      const pos = await getPosition(10000);
      await useCoords(pos.coords.latitude, pos.coords.longitude, { source: 'gps' });
      toast('Konumun alındı', 'ok');
    } catch (err) {
      toast(err.code === 1 ? 'Konum izni verilmedi — arama kutusunu kullanabilirsin' : 'Konum alınamadı', 'warn');
      openLocModal();
    } finally {
      btn.classList.remove('spin');
    }
  });

  // arama
  const s1 = attachSearch($('#searchInput'), $('#suggest'), {
    onPick: (s) => setLocation({ name: s.name, detail: s.detail, lat: s.lat, lon: s.lon, source: 'search' })
  });

  // modal
  $('#modalGeo').addEventListener('click', async () => {
    try {
      const pos = await getPosition(10000);
      await useCoords(pos.coords.latitude, pos.coords.longitude, { source: 'gps' });
    } catch {
      toast('Konum alınamadı. Aşağıdan il/ilçe arayabilirsin.', 'warn');
      $('#modalSearch').focus();
    }
  });
  $('#modalClose').addEventListener('click', () => {
    if (state.loc) store.set(CONFIG.storageKeys.location, state.loc);
    closeLocModal();
  });
  attachSearch($('#modalSearch'), $('#modalSuggest'), {
    onPick: (s) => setLocation({ name: s.name, detail: s.detail, lat: s.lat, lon: s.lon, source: 'search' })
  });

  // saatlik: 7 günlük, sürüklenebilir gün şeridi
  initDragScroll($('#hourDays'));
  initDragScroll($('#hourly'));
  $('#hourDays').addEventListener('click', (e) => {
    const b = e.target.closest('[data-day]');
    if (!b) return;
    state.hourlyDay = +b.dataset.day;
    $$('#hourDays .day-chip').forEach(x => {
      const on = x === b;
      x.classList.toggle('active', on);
      x.setAttribute('aria-selected', String(on));
    });
    renderHourly(state.data?.om);
  });

  // bildirim paneli
  $('#notifBtn').addEventListener('click', openNotifModal);
  $('#notifClose').addEventListener('click', closeNotifModal);
  $('#notifModal').addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeNotifModal();
  });
  $('#notifEnable').addEventListener('click', onNotifAction);
  $('#notifTest').addEventListener('click', async () => {
    const r = await Notify.test();
    if (r === 'granted') toast('Test bildirimi gönderildi', 'ok');
    else toast('Önce bildirim izni gerekiyor', 'warn');
  });
  $('#notifWatch').addEventListener('change', (e) => {
    if (e.target.checked) { watcher?.start(); toast('Otomatik uyarı takibi açık', 'ok'); }
    else { watcher?.stop(); toast('Otomatik uyarı takibi duraklatıldı', 'warn'); }
  });

  // klavye kısayolları
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !/input|textarea/i.test(document.activeElement.tagName)) {
      e.preventDefault(); $('#searchInput').focus();
    }
    if (e.key === 'Escape') { closeLocModal(); closeNotifModal(); }
  });

  // harita başlığındaki tarih
  $('#mapDate') && ($('#mapDate').textContent = new Intl.DateTimeFormat('tr-TR', {
    day: 'numeric', month: 'long', weekday: 'long'
  }).format(new Date()));
}

function openLocModal() {
  const m = $('#locModal');
  if (!m) return;
  const skip = $('#modalClose');
  if (skip) skip.textContent = state.loc ? 'Mevcut konumla devam et' : 'Şimdilik İstanbul ile devam et';
  m.hidden = false;
  requestAnimationFrame(() => m.classList.add('in'));
  setTimeout(() => $('#modalSearch')?.focus(), 320);
}

function closeLocModal() {
  const m = $('#locModal');
  if (!m || m.hidden) return;
  m.classList.remove('in');
  setTimeout(() => { m.hidden = true; }, 260);
}

function openNotifModal() {
  updateNotifUI();
  const m = $('#notifModal');
  if (!m) return;
  m.hidden = false;
  requestAnimationFrame(() => m.classList.add('in'));
}

function closeNotifModal() {
  const m = $('#notifModal');
  if (!m || m.hidden) return;
  m.classList.remove('in');
  setTimeout(() => { m.hidden = true; }, 260);
}

function closeSuggest() {
  const s = $('#suggest');
  if (s) { s.hidden = true; s.innerHTML = ''; }
}

/* ============================================================
   YARDIMCILAR
   ============================================================ */

/** Yatay şeritleri fareyle sürükleyerek kaydırma (dokunmatikte native). */
function initDragScroll(el) {
  if (!el || el._dragReady) return;
  el._dragReady = true;
  let down = false, moved = false, startX = 0, startLeft = 0;

  const onMove = e => {
    if (!down) return;
    const dx = e.clientX - startX;
    if (Math.abs(dx) > 5) moved = true;
    if (!moved) return;
    el.scrollLeft = startLeft - dx;
    e.preventDefault();
  };
  const onUp = () => {
    if (!down) return;
    down = false;
    el.classList.remove('dragging');
    document.removeEventListener('pointermove', onMove);
    setTimeout(() => { moved = false; }, 0);
  };

  el.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    down = true;
    moved = false;
    startX = e.clientX;
    startLeft = el.scrollLeft;
    el.classList.add('dragging');
    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp, { once: true });
  });
  el.addEventListener('click', e => {
    if (!moved) return;
    e.preventDefault();
    e.stopPropagation();
  }, true);
}

function nowHourIndex(om) {
  const times = om?.hourly?.time;
  if (!times) return 0;
  const now = Date.now();
  let best = 0, bestDiff = Infinity;
  for (let i = 0; i < times.length; i++) {
    const d = parseTime(times[i]);
    const diff = Math.abs(d.getTime() - now);
    if (diff < bestDiff) { bestDiff = diff; best = i; }
  }
  return best;
}

function isDayNow() {
  const h = new Date().getHours();
  return h >= 7 && h < 18;
}

function tempHue(t) {
  if (t == null) return 210;
  if (t <= -10) return 265;
  if (t <= 0) return 225;
  if (t <= 10) return 195;
  if (t <= 20) return 160;
  if (t <= 28) return 35;
  return 12;
}

function toast(msg, kind = '') {
  const box = $('#toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `<span>${msg}</span>`;
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => {
    el.classList.remove('in');
    setTimeout(() => el.remove(), 350);
  }, 3800);
}

/* ---------------- metrik ikonları ---------------- */

function mIcon(name) {
  const p = {
    pin: '<path d="M12 21s7-5.5 7-11a7 7 0 1 0-14 0c0 5.5 7 11 7 11Z"/><circle cx="12" cy="10" r="2.6"/>',
    humidity: '<path d="M12 3.5s6 6.3 6 10.2a6 6 0 1 1-12 0C6 9.8 12 3.5 12 3.5Z"/>',
    wind: '<path d="M3 8h11a3 3 0 1 0-3-3"/><path d="M3 12h15a3 3 0 1 1-3 3"/><path d="M3 16h8"/>',
    pressure: '<circle cx="12" cy="13" r="7.5"/><path d="M12 13l3.5-3.5"/><path d="M12 5.5V4"/>',
    cloud: '<path d="M7 18a4 4 0 0 1 0-8 5 5 0 0 1 9.5-1A3.5 3.5 0 0 1 18 18Z"/>',
    thermo: '<path d="M10 13.5V5a2 2 0 1 1 4 0v8.5a4 4 0 1 1-4 0Z"/><path d="M12 9.5v5"/>',
    gust: '<path d="M4 9h9a2.5 2.5 0 1 0-2.5-2.5"/><path d="M4 14h13a2.5 2.5 0 1 1-2.5 2.5"/><path d="M4 19h5"/>',
    gauge: '<circle cx="12" cy="12" r="8"/><path d="M12 12l4-4"/><path d="M8 16h8"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="2.8"/>',
    uv: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5 19 19M19 5l-1.5 1.5M6.5 17.5 5 19"/>',
    droplet: '<path d="M12 3.5s6 6.3 6 10.2a6 6 0 1 1-12 0C6 9.8 12 3.5 12 3.5Z"/><path d="M9.5 14a2.5 2.5 0 0 0 2.5 2.5"/>',
    rain: '<path d="M7 15a4 4 0 0 1 0-8 5 5 0 0 1 9.5-1A3.5 3.5 0 0 1 18 15"/><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/>',
    snow: '<path d="M12 3v18M4 7l16 10M20 7 4 17"/>',
    temp: '<path d="M10 13V5a2 2 0 1 1 4 0v8a4 4 0 1 1-4 0Z"/>',
    radar: '<path d="M12 12 19 5"/><path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7a5 5 0 1 0 5 5"/>'
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p[name] || ''}</svg>`;
}

/* ---------------- başlat ---------------- */

// hata ayıklama / geliştirici kancası
window.__mh = { state, refresh, renderAlert };

boot().catch(err => {
  console.error(err);
  toast('Uygulama başlatılırken hata: ' + err.message, 'err');
});
