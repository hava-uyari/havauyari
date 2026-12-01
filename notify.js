/* ============================================================
   Bildirim yöneticisi — Web Notification + Service Worker
   ============================================================ */

import { CONFIG } from './config.js';
import { detectIncoming, alertHeadline, alertBody } from './logic.js';

export const Notify = {
  sw: null,
  supported: 'Notification' in window,
  permission: 'Notification' in window ? Notification.permission : 'unsupported',

  async init() {
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      try {
        this.sw = await navigator.serviceWorker.register('./sw.js', { scope: './' });
        // yeni sürüm varsa hemen indir (24 saat bekleme)
        this.sw.update?.().catch(() => {});
      } catch (err) {
        console.warn('SW kaydı başarısız:', err.message);
      }
    }
    return this.permission;
  },

  async request() {
    if (!this.supported) return 'unsupported';
    try {
      const p = await Notification.requestPermission();
      this.permission = p;
      return p;
    } catch {
      return this.permission;
    }
  },

  async show({ title, body, tag = 'mh-alert', data = {}, renotify = true, silent = false }) {
    if (!this.supported || Notification.permission !== 'granted') return false;
    const opts = {
      body,
      tag,
      renotify,
      silent,
      icon: './icons/icon-192.png',
      badge: './icons/badge-96.png',
      vibrate: [90, 60, 90],
      data,
      dir: 'ltr',
      lang: 'tr'
    };
    try {
      if (this.sw) {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification(title, opts);
      } else {
        new Notification(title, opts);
      }
      if (navigator.vibrate) navigator.vibrate([90, 60, 90]);
      return true;
    } catch (err) {
      console.warn('Bildirim gösterilemedi:', err);
      return false;
    }
  },

  async test() {
    const perm = this.permission === 'granted' ? 'granted' : await this.request();
    if (perm !== 'granted') return perm;
    await this.show({
      title: '🔔 Marmara Hava bildirimleri açık',
      body: 'Yaklaşan yağmur veya kar kütlesi olduğunda burada haber vereceğim.',
      tag: 'mh-test',
      data: { url: './' }
    });
    return 'granted';
  }
};

/* ---------------- yaklaşan kütle takibi ---------------- */

export class AlertWatcher {
  constructor({ onAlert, onStatus } = {}) {
    this.onAlert = onAlert || (() => {});
    this.onStatus = onStatus || (() => {});
    this.timer = null;
    this.location = null;
    this.current = null;
  }

  setLocation(loc) {
    this.location = loc;
    this.checkNow();
  }

  start() {
    this.stop();
    this.timer = setInterval(() => this.checkNow(), CONFIG.alertPollMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** app.js veriyi yeniledikçe buraya da taze minutely verisi verilebilir. */
  update(minutely) {
    if (!minutely) return;
    const alert = detectIncoming(minutely, new Date());
    this.current = alert;
    this.onAlert(alert);
    if (alert) this._maybeNotify(alert);
  }

  async checkNow() {
    if (!this.location) return;
    try {
      const { openMeteo } = await import('./api.js');
      const om = await openMeteo(this.location.lat, this.location.lon);
      this.onStatus({ ok: true, at: Date.now() });
      this.update(om?.minutely_15);
    } catch (err) {
      this.onStatus({ ok: false, error: err.message, at: Date.now() });
    }
  }

  _maybeNotify(alert) {
    if (!alert) return;
    const seen = this._read();
    const now = Date.now();
    const last = seen[alert.key] || 0;
    if (now - last < CONFIG.dedupeMs) return;

    seen[alert.key] = now;
    // 6 saatten eski kayıtları temizle
    for (const [k, v] of Object.entries(seen)) if (now - v > 6 * 3600e3) delete seen[k];
    this._write(seen);

    Notify.show({
      title: alertHeadline(alert),
      body: alertBody(alert),
      tag: alert.key,
      data: {
        url: './',
        lat: this.location?.lat,
        lon: this.location?.lon,
        name: this.location?.name,
        type: alert.type,
        intensity: alert.intensity.key
      }
    });
  }

  _read() {
    try { return JSON.parse(localStorage.getItem(CONFIG.storageKeys.notified) || '{}'); }
    catch { return {}; }
  }

  _write(v) {
    try { localStorage.setItem(CONFIG.storageKeys.notified, JSON.stringify(v)); } catch { /* noop */ }
  }
}
