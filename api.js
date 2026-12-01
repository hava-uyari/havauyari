/* ============================================================
   Veri katmanı — OpenWeatherMap + Open-Meteo (hepsi ücretsiz)
   ============================================================ */

import { CONFIG } from './config.js';

const OM = 'https://api.open-meteo.com/v1/forecast';
const OWM = 'https://api.openweathermap.org';
const mem = new Map();

async function getJSON(url, { timeout = 12000, retries = 1 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(url, { signal: ctl.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      if (attempt < retries) await new Promise(r => setTimeout(r, 700));
    }
  }
  throw new Error(lastErr?.name === 'AbortError' ? 'Zaman aşımı' : (lastErr?.message || 'Bağlantı hatası'));
}

function cached(key, ttl, fn) {
  const hit = mem.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.p;
  const p = fn().catch(err => { mem.delete(key); throw err; });
  mem.set(key, { t: Date.now(), p });
  return p;
}

/* ---------------- OpenWeatherMap ---------------- */

export function owmCurrent(lat, lon) {
  const url = `${OWM}/data/2.5/weather?lat=${lat}&lon=${lon}&units=metric&lang=tr&appid=${CONFIG.owmKey}`;
  return cached(`cur:${lat.toFixed(3)},${lon.toFixed(3)}`, 4 * 60000, () => getJSON(url));
}

export function owmReverse(lat, lon) {
  const url = `${OWM}/geo/1.0/reverse?lat=${lat}&lon=${lon}&limit=1&appid=${CONFIG.owmKey}`;
  return cached(`rev:${lat.toFixed(2)},${lon.toFixed(2)}`, 30 * 60000, () => getJSON(url));
}

export function owmGeo(q) {
  const query = encodeURIComponent(q.trim());
  const url = `${OWM}/geo/1.0/direct?q=${query}&limit=8&appid=${CONFIG.owmKey}`;
  return cached(`geo:${query}`, 30 * 60000, async () => {
    let list = await getJSON(url);
    if ((!list || !list.length) && q.includes(' ')) {
      const tail = q.trim().split(/\s+/).slice(-1)[0];
      list = await getJSON(`${OWM}/geo/1.0/direct?q=${encodeURIComponent(tail)}&limit=8&appid=${CONFIG.owmKey}`);
    }
    return (list || []).filter(x => x.country === 'TR').concat((list || []).filter(x => x.country !== 'TR')).slice(0, 8);
  });
}

export function owmTileUrl(layerId) {
  return `https://tile.openweathermap.org/map/${layerId}/{z}/{x}/{y}.png?appid=${CONFIG.owmKey}`;
}

/* ---------------- Open-Meteo ---------------- */

const OM_TZ = 'timezone=Europe%2FIstanbul';
const OM_COMMON = `${OM_TZ}&models=best_match`;

// Kullanıcıya gösterilen model adı → Open-Meteo model kimliği
const OM_MODELS = {
  ecmwf: 'ecmwf_ifs025',
  gfs: 'gfs_seamless',
  best: 'best_match'
};

export function openMeteo(lat, lon) {
  const key = `om:${lat.toFixed(3)},${lon.toFixed(3)}`;
  const params = [
    'current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,snowfall,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
    'minutely_15=precipitation,rain,snowfall,temperature_2m,weather_code',
    'hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,rain,snowfall,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,relative_humidity_2m,pressure_msl,visibility,uv_index,is_day',
    'daily=weather_code,temperature_2m_max,temperature_2m_min,apparent_temperature_max,apparent_temperature_min,sunrise,sunset,uv_index_max,precipitation_sum,rain_sum,snowfall_sum,precipitation_probability_max,wind_speed_10m_max,wind_gusts_10m_max,wind_direction_10m_dominant',
    'forecast_days=7',
    'forecast_minutely_15=48',
    'past_minutely_15=0'
  ].join('&');
  return cached(key, 4 * 60000, () => getJSON(`${OM}?latitude=${lat}&longitude=${lon}&${params}&${OM_COMMON}`));
}

export function pointWeather(lat, lon) {
  const params = [
    'current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m,precipitation',
    'hourly=precipitation_probability,precipitation',
    'forecast_days=1',
    'forecast_hours=6'
  ].join('&');
  return cached(`pt:${lat.toFixed(2)},${lon.toFixed(2)}`, 10 * 60000,
    () => getJSON(`${OM}?latitude=${lat}&longitude=${lon}&${params}&${OM_COMMON}`));
}

const round1 = n => Math.round((n || 0) * 10) / 10;

/**
 * Bölge ızgarası için kar (cm) + yağmur (mm) birikimi.
 * Tek istek: 14×10 = 140 nokta, seçilen gün ve modele göre.
 * days: 2 / 5 / 10 · model: 'ecmwf' | 'gfs' | 'best'
 */
export async function accumGrid({ bounds = CONFIG.bounds, days = 2, model = 'ecmwf' } = {}) {
  const { south, west, north, east } = bounds;
  const nx = 14, ny = 10;
  const lats = [], lons = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      lats.push((south + (north - south) * (j / (ny - 1))).toFixed(3));
      lons.push((west + (east - west) * (i / (nx - 1))).toFixed(3));
    }
  }
  const fd = Math.max(2, Math.min(16, Math.round(days)));
  const modelId = OM_MODELS[model] || OM_MODELS.best;
  const params = [
    'daily=snowfall_sum,rain_sum,precipitation_sum,temperature_2m_max,temperature_2m_min,weather_code',
    `forecast_days=${fd}`,
    `models=${modelId}`
  ].join('&');
  const url = `${OM}?latitude=${lats.join(',')}&longitude=${lons.join(',')}&${params}&${OM_TZ}`;
  const cacheKey = `accum:${modelId}:${fd}:${south},${west},${north},${east}`;
  // Büyük çoklu-konum isteği: 429'da tekrar denemek kotayı ikiye katlar.
  const data = await cached(cacheKey, 30 * 60000, () => getJSON(url, { timeout: 45000, retries: 0 }));
  const arr = Array.isArray(data) ? data : [data];
  const points = arr.map((d, idx) => {
    const dl = d.daily || {};
    const day = i => ({
      cm: round1(dl.snowfall_sum?.[i] || 0),
      rain: round1(dl.rain_sum?.[i] || 0),
      precip: round1(dl.precipitation_sum?.[i] || 0),
      tmax: dl.temperature_2m_max?.[i] ?? null,
      tmin: dl.temperature_2m_min?.[i] ?? null,
      code: dl.weather_code?.[i] ?? null
    });
    const daily = Array.from({ length: fd }, (_, i) => day(i));
    return {
      lat: +lats[idx],
      lon: +lons[idx],
      cm: round1(daily.reduce((a, b) => a + b.cm, 0)),
      mm: round1(daily.reduce((a, b) => a + b.rain, 0)),
      precip: round1(daily.reduce((a, b) => a + b.precip, 0)),
      daily
    };
  });
  return {
    points, nx, ny, bounds, days: fd, model,
    dates: arr[0]?.daily?.time || [],
    updated: new Date()
  };
}

/** Eski çağrılar için kısa yol: 2 günlük ECMWF kar ızgarası. */
export function snowGrid(bounds = CONFIG.bounds) {
  return accumGrid({ bounds, days: 2, model: 'ecmwf' });
}

/**
 * Radar / yağış katmanı için kaba yağış türü ızgarası.
 * 7×5 = 35 noktada anlık sıcaklık + yağış; 0 °C altı kar, üstü yağmur.
 */
export async function phaseGrid(bounds = CONFIG.bounds) {
  const { south, west, north, east } = bounds;
  const nx = 7, ny = 5;
  const lats = [], lons = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      lats.push((south + (north - south) * (j / (ny - 1))).toFixed(3));
      lons.push((west + (east - west) * (i / (nx - 1))).toFixed(3));
    }
  }
  const params = [
    'current=temperature_2m,precipitation,rain,snowfall,cloud_cover',
    'forecast_days=1',
    'models=best_match'
  ].join('&');
  const url = `${OM}?latitude=${lats.join(',')}&longitude=${lons.join(',')}&${params}&${OM_TZ}`;
  const cacheKey = `phase:${south},${west},${north},${east}`;
  const data = await cached(cacheKey, 10 * 60000, () => getJSON(url, { timeout: 25000, retries: 0 }));
  const arr = Array.isArray(data) ? data : [data];
  const points = arr.map((d, idx) => {
    const c = d.current || {};
    return {
      lat: +lats[idx],
      lon: +lons[idx],
      temp: c.temperature_2m ?? null,
      precip: c.precipitation ?? 0,
      rain: c.rain ?? 0,
      snow: c.snowfall ?? 0,
      cloud: c.cloud_cover ?? 0
    };
  });
  return { points, nx, ny, bounds, updated: new Date() };
}

/**
 * Harita etiketleri için çoklu şehir sıcaklığı.
 * Şehir bazında 15 dk önbellek: bölge değiştikçe aynı iller yeniden istenmez.
 */
const cityTempMem = new Map();

export async function cityTemps(cities) {
  const ttl = 15 * 60000;
  const now = Date.now();
  const results = new Array(cities.length);
  const missing = [];

  cities.forEach((c, i) => {
    const hit = cityTempMem.get(c[0]);
    if (hit && now - hit.t < ttl) results[i] = hit.v;
    else missing.push({ c, i });
  });

  if (!missing.length) return results;

  const lats = missing.map(x => x.c[1].toFixed(3)).join(',');
  const lons = missing.map(x => x.c[2].toFixed(3)).join(',');
  const url = `${OM}?latitude=${lats}&longitude=${lons}&current=temperature_2m,weather_code&forecast_days=1&${OM_COMMON}`;
  const data = await getJSON(url, { timeout: 20000, retries: 0 });
  const arr = Array.isArray(data) ? data : [data];

  arr.forEach((d, k) => {
    const item = missing[k];
    if (!item) return;
    const v = {
      name: item.c[0],
      temp: d.current?.temperature_2m ?? null,
      code: d.current?.weather_code ?? null
    };
    results[item.i] = v;
    cityTempMem.set(v.name, { t: now, v });
  });

  return results;
}

/* ---------------- birleşik yükleme ---------------- */

export async function loadAll(lat, lon) {
  const [om, owm] = await Promise.allSettled([openMeteo(lat, lon), owmCurrent(lat, lon)]);
  if (om.status === 'rejected' && owm.status === 'rejected') {
    throw new Error('Hava verisi alınamadı. İnternet bağlantını kontrol et.');
  }
  return {
    om: om.status === 'fulfilled' ? om.value : null,
    owm: owm.status === 'fulfilled' ? owm.value : null,
    fetchedAt: Date.now()
  };
}

/* ---------------- önbellek / çevrimdışı ---------------- */

export function saveLast(loc, data) {
  try {
    localStorage.setItem(CONFIG.storageKeys.lastData, JSON.stringify({ loc, data, at: Date.now() }));
  } catch { /* kota */ }
}

export function readLast() {
  try {
    const raw = localStorage.getItem(CONFIG.storageKeys.lastData);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.data) return null;
    return parsed;
  } catch { return null; }
}
