/* ============================================================
   Hava durumu mantığı: kod eşleme, yağış/kar sınıflandırma,
   yaklaşan kütle uyarısı, biçimlendirme yardımcıları.
   ============================================================ */

export const WEATHER = {
  clear:        { label: 'Açık',                 icon: 'clear',        sky: 'clear' },
  mostly:       { label: 'Az bulutlu',           icon: 'partly',       sky: 'clear' },
  partly:       { label: 'Parçalı bulutlu',      icon: 'partly',       sky: 'cloudy' },
  overcast:     { label: 'Çok bulutlu',          icon: 'cloudy',       sky: 'cloudy' },
  fog:          { label: 'Sisli',                icon: 'fog',          sky: 'fog' },
  drizzle:      { label: 'Çisenti',              icon: 'drizzle',      sky: 'rain' },
  rain:         { label: 'Yağmurlu',             icon: 'rain',         sky: 'rain' },
  'rain-heavy': { label: 'Kuvvetli yağmur',      icon: 'rain-heavy',   sky: 'storm' },
  freezing:     { label: 'Dondurucu yağış',      icon: 'sleet',        sky: 'snow' },
  sleet:        { label: 'Karla karışık yağmur', icon: 'sleet',        sky: 'snow' },
  snow:         { label: 'Kar yağışlı',          icon: 'snow',         sky: 'snow' },
  'snow-heavy': { label: 'Yoğun kar',            icon: 'snow-heavy',   sky: 'snow' },
  thunder:      { label: 'Gök gürültülü',        icon: 'thunder',      sky: 'storm' },
  hail:         { label: 'Dolulu fırtına',       icon: 'thunder',      sky: 'storm' }
};

const WMO = {
  0: 'clear', 1: 'mostly', 2: 'partly', 3: 'overcast',
  45: 'fog', 48: 'fog',
  51: 'drizzle', 53: 'drizzle', 55: 'drizzle', 56: 'freezing', 57: 'freezing',
  61: 'rain', 63: 'rain', 65: 'rain-heavy', 66: 'freezing', 67: 'freezing',
  71: 'snow', 73: 'snow', 75: 'snow-heavy', 77: 'snow',
  80: 'rain', 81: 'rain', 82: 'rain-heavy',
  85: 'snow', 86: 'snow-heavy',
  95: 'thunder', 96: 'hail', 99: 'hail'
};

export function fromWmo(code) {
  return WMO[code] ?? 'partly';
}

export function fromOwmIcon(icon = '01d') {
  const n = icon.slice(0, 2);
  const map = {
    '01': 'clear', '02': 'partly', '03': 'partly', '04': 'overcast',
    '09': 'rain', '10': 'rain', '11': 'thunder', '13': 'snow', '50': 'fog'
  };
  return map[n] ?? 'partly';
}

export function weatherInfo(key) {
  return WEATHER[key] ?? WEATHER.partly;
}

/* ---------- yağış / kar / kuvvet ---------- */

/** Kullanıcı kuralı: 0 °C üzeri yağmur, 0 °C ve altı kar. */
export function precipType(tempC, snowfallCm = 0) {
  if (tempC <= 0) return 'snow';
  if (tempC <= 2 && snowfallCm > 0) return 'sleet';
  return 'rain';
}

/** mm/saat cinsinden şiddet. */
export function intensity(mmPerHour) {
  if (mmPerHour < 0.6) return { key: 'trace',   label: 'Hafif',    level: 1 };
  if (mmPerHour < 2.5) return { key: 'light',   label: 'Hafif',    level: 1 };
  if (mmPerHour < 7.6) return { key: 'moderate',label: 'Orta',     level: 2 };
  return                      { key: 'heavy',   label: 'Kuvvetli', level: 3 };
}

/**
 * 5 kademeli yağış gücü — harita lejantı ve yağış türü rozetleri için.
 * Renkler istek üzerine: mavi / yeşil / sarı / turuncu / kırmızı.
 */
export function precipPower(mmPerHour) {
  if (mmPerHour < 2.5)  return { key: 'light',    label: 'Hafif',          color: '#3b82f6', level: 1 };
  if (mmPerHour < 7.5)  return { key: 'moderate', label: 'Orta kuvvetli',  color: '#22c55e', level: 2 };
  if (mmPerHour < 15)   return { key: 'strong',   label: 'Kuvvetli',       color: '#facc15', level: 3 };
  if (mmPerHour < 30)   return { key: 'very',     label: 'Çok kuvvetli',   color: '#f97316', level: 4 };
  return                       { key: 'extreme',  label: 'Ekstrem',        color: '#dc2626', level: 5 };
}

export const TYPE_LABEL = { rain: 'yağmur', snow: 'kar', sleet: 'karla karışık yağmur' };

/* ---------- zaman ---------- */

/** "2026-11-25T18:30" → yerel Date (Türkiye saati ile istenir). */
export function parseTime(s) {
  if (!s) return null;
  if (s instanceof Date) return s;
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return new Date(s);
  return new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
}

export const TZ = 'Europe/Istanbul';

export function fmtTime(d, opts = {}) {
  if (!d) return '--:--';
  return new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit', minute: '2-digit', timeZone: TZ, ...opts
  }).format(d);
}

export function fmtHour(d) {
  return fmtTime(d).replace(':00', '');
}

export function fmtDateLong(d) {
  return new Intl.DateTimeFormat('tr-TR', {
    weekday: 'long', day: 'numeric', month: 'long', timeZone: TZ
  }).format(d);
}

export function fmtDayShort(d, i) {
  if (i === 0) return 'Bugün';
  if (i === 1) return 'Yarın';
  return new Intl.DateTimeFormat('tr-TR', { weekday: 'short', timeZone: TZ }).format(d);
}

export function minutesUntil(d, now = new Date()) {
  return Math.max(0, Math.round((d.getTime() - now.getTime()) / 60000));
}

export function relMinutes(min) {
  if (min <= 0) return 'şimdi';
  if (min < 60) return `${min} dk sonra`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} sa ${m} dk sonra` : `${h} saat sonra`;
}

/* ---------- rüzgar ---------- */

const DIRS = ['K', 'KKD', 'KD', 'DKD', 'D', 'DGD', 'GD', 'GGD', 'G', 'GGB', 'GB', 'BGB', 'B', 'BKB', 'KB', 'KKB'];
export function windDir(deg) {
  if (deg == null || Number.isNaN(deg)) return '—';
  return DIRS[Math.round(((deg % 360) / 22.5)) % 16];
}

export function beaufort(kmh) {
  const b = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
  let i = 0;
  while (i < b.length && kmh >= b[i]) i++;
  const names = ['Sakin', 'Hafif esinti', 'Hafif esinti', 'Nazik esinti', 'Orta esinti', 'Sert esinti',
    'Kuvvetli rüzgar', 'Fırtınamsı', 'Fırtına', 'Kuvvetli fırtına', 'Tam fırtına', 'Çok şiddetli fırtına'];
  return { force: i, label: names[i] || 'Kasırga' };
}

/* ---------- yaklaşan kütle uyarısı ---------- */

/**
 * 15 dakikalık veriden önümüzdeki pencerede yaklaşan yağışı bulur.
 * @returns null | {type, intensity, start, minutes, peakRate, totalMm, durationMin, temp, key}
 */
export function detectIncoming(minutely, now = new Date()) {
  if (!minutely?.time?.length) return null;

  const t = minutely.time.map(parseTime);
  const p = minutely.precipitation || [];
  const sf = minutely.snowfall || [];
  const tp = minutely.temperature_2m || [];

  const horizon = now.getTime() + 180 * 60000;
  const startIdx = t.findIndex((d, i) => d && d.getTime() >= now.getTime() - 8 * 60000 && (p[i] || 0) >= 0.08 && d.getTime() <= horizon);
  if (startIdx < 0) return null;

  // olay penceresi: 30 dk kuru ise biter
  let endIdx = startIdx, dry = 0, peak = 0, total = 0;
  for (let i = startIdx; i < t.length; i++) {
    const mm = p[i] || 0;
    if (mm >= 0.08) { dry = 0; endIdx = i; } else { dry++; if (dry >= 2 && i > startIdx) break; }
    peak = Math.max(peak, mm);
    total += mm;
  }

  const start = t[startIdx];
  const minutes = minutesUntil(start, now);
  if (minutes > 90) return null;

  const peakRate = peak * 4;          // 15 dk mm → mm/saat
  const temp = tp[startIdx] ?? tp.find(v => v != null) ?? 10;
  const snowCm = sf.slice(startIdx, endIdx + 1).reduce((a, b) => a + (b || 0), 0);
  const type = precipType(temp, snowCm);
  const inten = intensity(peakRate);
  const durationMin = Math.max(15, (endIdx - startIdx + 1) * 15);

  return {
    type, intensity: inten, start, minutes, peakRate, totalMm: total,
    durationMin, temp, snowCm,
    key: `${type}:${start.toISOString().slice(0, 13)}:${inten.key}`,
    headline: `${TYPE_LABEL[type]} yaklaşıyor`,
    detail: `${relMinutes(minutes)} · ${inten.label} · ${peakRate.toFixed(1)} mm/sa`
  };
}

export function alertIcon(type) {
  return type === 'snow' ? '❄️' : type === 'sleet' ? '🌨️' : '🌧️';
}

export function alertHeadline(a) {
  const noun = a.type === 'snow' ? 'Kar kütlesi' : a.type === 'sleet' ? 'Karla karışık yağış' : 'Yağmur kütlesi';
  return `${alertIcon(a.type)} ${noun} yaklaşıyor`;
}

export function alertBody(a) {
  const noun = a.type === 'snow' ? 'kar' : a.type === 'sleet' ? 'karla karışık yağış' : 'yağmur';
  return `${relMinutes(a.minutes)} · ${a.intensity.label} ${noun} · ${a.peakRate.toFixed(1)} mm/sa · ${Math.round(a.temp)}°C`;
}

/* ---------- sayı / tarih yardımcıları ---------- */

export const r0 = n => (n == null || Number.isNaN(n) ? '--' : Math.round(n));
export const r1 = n => (n == null || Number.isNaN(n) ? '--' : (Math.round(n * 10) / 10).toFixed(1));

export function windKmh(ms) {
  return ms == null ? null : ms * 3.6;
}

export function uvLabel(uv) {
  if (uv == null) return '—';
  if (uv < 3) return 'Düşük';
  if (uv < 6) return 'Orta';
  if (uv < 8) return 'Yüksek';
  if (uv < 11) return 'Çok yüksek';
  return 'Aşırı';
}
