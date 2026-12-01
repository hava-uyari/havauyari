/* ============================================================
   Marmara Hava — yapılandırma
   Tüm servisler ücretsiz planlarda çalışır.
   ============================================================ */

export const CONFIG = {
  // OpenWeatherMap (ücretsiz plan). Tarayıcıda görünür — üretimde
  // anahtarı HTTP referrer kısıtlamasıyla koruyun.
  owmKey: 'f3bdc6313d3e1a3585a411d5bc4f1eb5',

  // Marmara odak
  center: { lat: 40.72, lon: 28.65 },
  zoom: 8,
  bounds: { south: 39.2, west: 25.0, north: 42.4, east: 32.4 },

  defaultLocation: {
    name: 'İstanbul',
    detail: 'Marmara',
    lat: 41.0082,
    lon: 28.9784,
    source: 'default'
  },

  refreshMs: 5 * 60 * 1000,        // ana veri yenileme
  alertPollMs: 5 * 60 * 1000,      // bildirim kontrolü
  alertWindowMin: 180,             // önümüzdeki 3 saat
  alertLeadMin: 90,                // en fazla 90 dk önceden uyar
  minPrecipMm: 0.08,               // gürültü eşiği (15 dk)
  dedupeMs: 45 * 60 * 1000,

  storageKeys: {
    location: 'mh.location.v1',
    lastData: 'mh.lastdata.v1',
    notified: 'mh.notified.v1',
    settings: 'mh.settings.v1'
  }
};

// OpenWeatherMap harita katmanları (ücretsiz)
export const OWM_LAYERS = {
  temp:   { id: 'temp_new',         label: 'Sıcaklık',      opacity: 0.72, unit: '°C' },
  precip: { id: 'precipitation_new', label: 'Yağış',        opacity: 0.78, unit: 'mm' },
  clouds: { id: 'clouds_new',       label: 'Bulutluluk',    opacity: 0.55, unit: '%' },
  wind:   { id: 'wind_new',         label: 'Rüzgar',        opacity: 0.62, unit: 'm/s' },
  press:  { id: 'pressure_new',     label: 'Basınç',        opacity: 0.55, unit: 'hPa' }
};

export const MAP_LAYERS = [
  { key: 'radar',  label: 'Radar',        icon: 'radar',  kind: 'radar' },
  { key: 'precip', label: 'Yağış',        icon: 'rain',   kind: 'owm',  owm: 'precip' },
  { key: 'temp',   label: 'Sıcaklık',     icon: 'temp',   kind: 'owm',  owm: 'temp' },
  { key: 'snow',   label: 'Kar birikimi', icon: 'snow',   kind: 'snow' },
  { key: 'snowfall', label: 'Kar yağışı', icon: 'snow',   kind: 'snowfall' },
  { key: 'wind',   label: 'Rüzgar',       icon: 'wind',   kind: 'owm',  owm: 'wind' },
  { key: 'clouds', label: 'Bulut',        icon: 'cloud',  kind: 'cloud' }
];

// Türkiye'nin 7 bölgesi + Türkiye geneli — haritada hızlı gezinme
// bounds: bölgenin kaba sınırları (kar/yağış ızgarası ve etiketler için)
export const REGIONS = [
  { name: 'Türkiye', label: 'Türkiye geneli', lat: 39.00, lon: 35.20, zoom: 5.6,
    bounds: { south: 35.7, west: 25.4, north: 42.3, east: 44.9 } },
  { name: 'Marmara',      lat: 40.72, lon: 28.65, zoom: 8,
    bounds: { south: 39.2, west: 25.0, north: 42.4, east: 32.4 } },
  { name: 'Ege',          lat: 38.60, lon: 27.50, zoom: 7,
    bounds: { south: 36.9, west: 25.0, north: 39.8, east: 30.8 } },
  { name: 'Akdeniz',      lat: 36.90, lon: 34.00, zoom: 7,
    bounds: { south: 35.7, west: 29.3, north: 38.2, east: 37.3 } },
  { name: 'İç Anadolu',   lat: 39.20, lon: 33.50, zoom: 7,
    bounds: { south: 37.3, west: 30.2, north: 40.7, east: 38.3 } },
  { name: 'Karadeniz',    lat: 41.10, lon: 37.50, zoom: 7,
    bounds: { south: 39.8, west: 30.3, north: 42.8, east: 42.8 } },
  { name: 'Doğu Anadolu', lat: 39.20, lon: 42.50, zoom: 7,
    bounds: { south: 37.3, west: 38.0, north: 41.8, east: 45.2 } },
  { name: 'Güneydoğu',    lat: 37.60, lon: 40.50, zoom: 7,
    bounds: { south: 36.3, west: 36.3, north: 38.4, east: 43.1 } }
];
