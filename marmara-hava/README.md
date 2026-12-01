# 🌤️ Marmara Hava

Konum tabanlı, **Marmara odaklı** hava durumu ve radar sitesi. Tek bir HTML sayfası + vanilla JavaScript ile çalışır; derleme adımı yoktur.

![Durum](https://img.shields.io/badge/durum-haz%C4%B1r-63e6be) ![Bağımlılık](https://img.shields.io/badge/build-yok-4cc4ff)

---

## Özellikler

### Konum
- Açılışta **tarayıcı konumu** istenir (izin verilirse otomatik olarak bulunduğun yer seçilir).
- İzin verilmezse **il / ilçe arama** devreye girer (81 il anında, ilçeler OpenWeatherMap geocoding ile).
- Seçim `localStorage`'a kaydedilir; sonraki açılışta doğrudan o konum yüklenir.
- Sağ üstteki 🎯 butonuyla konum her zaman yeniden alınabilir.

### Bildirimler (yaklaşan yağmur/kar kütlesi)
- Open-Meteo'nun **15 dakikalık** yağış verisiyle önümüzdeki 3 saat taranır.
- Kütle yaklaşıyorsa **en fazla 90 dakika önce** bildirim gönderilir.
- Bildirimde:
  - **Yağmur mu kar mı?** → sıcaklık **0 °C üzerindeyse yağmur**, **0 °C ve altındaysa kar**.
  - **Şiddet** → `< 2.5 mm/sa` hafif, `2.5–7.6` orta, `> 7.6` kuvvetli.
  - Kaç dakika sonra başlayacağı, süre ve sıcaklık.
- Aynı olay için 45 dakika içinde tekrar bildirim gönderilmez.
- Sekme açıkken **5 dakikada bir** kontrol edilir; ayrıca sayfa yenilendikçe güncellenir.
- Bildirimler: sağ üstteki 🔔 → **Bildirimleri aç**, izin verdikten sonra **Bildirim gönder** ile test et.

> **Sınır:** Tarayıcı tamamen kapalıyken bildirim almak için sunucu tarafı Web Push (VAPID) gerekir. Bu sürüm sunucusuz çalıştığı için bildirimler sekme/uygulama açıkken gelir. Service worker ve `push` dinleyicisi hazır bırakıldı; ileride bir backend eklenirse aynı arayüz kullanılabilir.

### Hava durumu
- **Anlık:** sıcaklık, hissedilen, nem, rüzgar yönü/hızı, basınç, bulutluluk, görüş, UV, çiy noktası, gün doğumu/batımı, günün ışığı yayı.
- **Saatlik:** **7 günlük gün şeridi** (Bugün, Yarın, …) — bir güne basınca o günün 24 saati listelenir; yağış ihtimali çubuğu, saatlik **mm/cm**, rüzgar, gece/gündüz ikonları. Gün şeridi ve saat satırı fareyle **sürüklenerek** kaydırılır.
- **7 günlük:** min/maks aralık çubuğu, yağış ihtimali, kar miktarı (cm).
- Konum değişince tüm veriler yenilenir; internet yoksa son kayıt gösterilir.

### Harita (Marmara + Türkiye geneli)
- Leaflet + Esri Dark Gray taban, 81 il sınırı ve **sıcaklık etiketli şehir rozetleri**.
- Katmanlar:
  - **Radar** — RainViewer canlı radar, son 8 kare + kısa tahmin, oynat/duraklat ve zaman çubuğu. Kare geçişi **çift tamponludur**: yeni karenin karoları yüklenene kadar önceki kare görünür kalır, böylece yağış kütleleri kare arasında kaybolup yeniden belirmez. Radardaki yağış kütlesinin üzerine **yağış türü rozeti** konur: 0 °C altı ❄ Kar, 0–2 °C 🌨 Karma, üstü 🌧 Yağmur. Kütle yoksa “bölgede kütle yok” notu gösterilir.
  - **Yağış** — Anlık OpenWeatherMap katmanı veya **10 güne kadar günlük** yağış (Open-Meteo, mm) ve 2 / 5 / 10 günlük toplam. Günlük görünümde her gün için ayrı harita çizilir; en yoğun yağış noktalarının üzerine ❄ kar / 🌨 karma / 💧 yağmur ikonu ve mm–cm değeri konur.
  - **Sıcaklık** — OpenWeatherMap temp.
  - **Kar birikimi** — **2 / 5 / 10 günlük** ızgara (Open-Meteo, 14×10 = 140 nokta, cm) ve **ECMWF / GFS** model seçimi. Renkler birbirinin tonu değil, ayırt edilebilir **mavi → yeşil → sarı → turuncu → kırmızı → mor** kademeleridir; eşikler seçilen gün sayısına göre ölçeklenir (2 gün 1/3/6/12/25 cm, 10 gün 5/15/30/60/120 cm). Seçili bölgeye göre yenilenir; haritada görünmeyen en yoğun noktaya tek tıkla gidilir.
  - **Kar yağışı** — Yalnızca karı gösteren günlük katman. 10 günlük gün şeridi, altta sürüklenebilir zaman çubuğu ve oynat/duraklat; her günün en yoğun kar noktalarına ❄ cm rozetleri konur.
  - **Rüzgar** — OpenWeatherMap wind.
  - **Bulut** — Gri OWM karoları yerine renkli ızgara: **kar üreten bulutlar sarı**, **yağmur üreten bulutlar mavi**, diğer bulutlar yarı saydam gridir. Renk yoğunluğu bulutluluk yüzdesidir; alttaki harita görünür kalır.
- **3D animasyon** — Her katman menüsünün altındaki **Animasyon** düğmesi konu (radar, yağış, sıcaklık, kar, kar yağışı, rüzgar, bulut) ve bölge seçtirir; haritanın üzerinde batıdan doğuya akan, derinlikli ışık kütleleri, ❄ taneleri ve akış şeritleriyle sinematik bir animasyon üretir. Üstte konu/bölge ve model özeti, altta oynat/duraklat ve ilerleme çubuğu vardır.
- **Hava uyarı (asistan)** — “Hava uyarı” düğmesiyle hava ile ilgili soru yazılır. Yanıt, seçili bölgenin Open-Meteo model özeti (sıcaklık, bulut, yağış, kar, günlük tahmin) AI'ya verilerek üretilir; AI servisine ulaşılamazsa aynı veriden yerel, kural tabanlı Türkçe yanıt gösterilir.
- Kar/yağış birikiminde ve günlük kar yağışında haritaya basınca **sürüklenebilir ölçer** çıkar: kar katmanlarında **cm**, yağmur birikiminde **mm** gösterir; ölçeri istediğin yere sürükleyince değer canlı güncellenir.
- Haritanın sağında **yağış gücü sütunu**: Hafif (mavi), Orta kuvvetli (yeşil), Kuvvetli (sarı), Çok kuvvetli (turuncu), Ekstrem (kırmızı).
- Kar katmanında karlı şehirlerin yanında **i** işareti çıkar; tıklayınca o şehrin kar kalınlığına göre **kardan adam / trafik** değerlendirmesi açılır (ör. 1 cm → “ince bir örtü, kardan adam yapılmaz”).
- Haritaya tıklayınca o noktanın anlık havası + 6 saatlik yağış ihtimali açılır.
- **8 bölge kısayolu** (Türkiye geneli, Marmara, Ege, Akdeniz, İç Anadolu, Karadeniz, Doğu Anadolu, Güneydoğu) — tıklayınca harita o bölgeye uçar, şehir rozetleri ve sıcaklıklar bölgeye göre yenilenir, kar/yağış katmanı o bölgenin ızgarasını yükler. Haritayı elle kaydırınca da aktif bölge otomatik güncellenir (zoom ≤ 6 → Türkiye geneli). Tam ekran ve şehir etiketi aç/kapa.

### Tasarım
- Duruma göre değişen gökyüzü teması, canvas yağmur/kar parçacıkları, şimşek efekti.
- Cam (glassmorphism) paneller, fareyle **3D eğilen** kartlar, yumuşak giriş animasyonları.
- Animasyonlu SVG hava ikonları (güneş ışınları döner, damlalar düşer, kar taneleri süzülür).
- Mobil uyumlu, `prefers-reduced-motion` desteği, PWA (yüklenebilir + çevrimdışı kabuk).

---

## Çalıştırma

Tarayıcı **konum ve bildirim** izinlerini yalnızca `https://` veya `http://localhost` üzerinde verir. Hava verisi ve harita tek dosyada çift tıklamayla da çalışır; konum/bildirim için küçük bir yerel sunucu kullan.

### Tek dosya sürümü
Tüm CSS, JavaScript, Leaflet ve 81 il sınırı verisi tek bir HTML içinde:
`tek-dosya/index.html` (~666 KB). Hava durumu ve harita için sunucu gerekmez; dosyayı çift tıklayıp açabilir veya herhangi bir statik hostinge tek başına yükleyebilirsin.

Kaynak dosyalarda değişiklik yaptıktan sonra yeniden üretmek için:
```bash
python tools/build_tek_dosya.py
```
Not: tek dosyada service worker kapalıdır; bildirimler sekme açıkken çalışır.

### Windows
```
baslat.bat
```
(İlk çalıştırmada Python gerekir. `python -m http.server 8080` çalışır ve tarayıcı açılır.)

### Elle
```bash
cd marmara-hava
python -m http.server 8080
# http://localhost:8080
```

### Telefonda denemek
Bilgisayar ve telefon aynı Wi-Fi'da olsun:
```bash
python -m http.server 8080 --bind 0.0.0.0
```
Telefondan `http://<bilgisayar-ip>:8080` adresini aç. (HTTP olduğu için konum/bildirim izinleri kısıtlı olabilir; kalıcı kullanım için HTTPS'e yayınla.)

---

## Yayına alma

Statik site olduğu için **Netlify, Vercel, GitHub Pages, Cloudflare Pages**'e klasörü olduğu gibi yükleyebilirsin.

Yayına aldıktan sonra:
1. OpenWeatherMap anahtarını **HTTP referrer** ile kısıtla (anahtar istemci kodunda görünür).
2. HTTPS zorunlu — konum, bildirim ve service worker için.
3. Dilersen `js/config.js` içindeki `defaultLocation` ve `bounds` değerlerini değiştir.

---

## Dosya yapısı

```
marmara-hava/
├─ index.html               # tek sayfa
├─ css/styles.css           # tema, cam paneller, animasyonlar, responsive
├─ js/
│  ├─ app.js                # akış, render, arama, olaylar
│  ├─ api.js                # OWM + Open-Meteo + önbellek
│  ├─ logic.js              # WMO kodu, yağmur/kar/şiddet, uyarı tespiti
│  ├─ map.js                # Leaflet, radar animasyonu, yağış türü, kar/yağış birikimi
│  ├─ icons.js              # animasyonlu SVG ikonlar
│  ├─ effects.js            # gökyüzü, parçacıklar, tilt, reveal
│  ├─ notify.js             # bildirim + uyarı takibi
│  ├─ provinces.js          # 81 il + merkez koordinatları
│  └─ config.js             # API anahtarı, sabitler
├─ data/tr-provinces.geojson
├─ vendor/leaflet/          # yerel Leaflet (CDN bağımlılığı yok)
├─ icons/                   # PWA ikonları
├─ sw.js                    # service worker (önbellek + bildirim tıklaması)
├─ manifest.webmanifest
└─ tools/make_icons.py      # ikonları yeniden üretir
```

---

## Veri kaynakları

| Servis | Kullanım | Ücret |
|---|---|---|
| [OpenWeatherMap](https://openweathermap.org/api) | Anlık hava, geocoding, harita katmanları | Ücretsiz plan |
| [Open-Meteo](https://open-meteo.com/) | Saatlik/günlük/15 dk tahmin, kar/yağış ızgarası (ECMWF, GFS), yağış türü | Ücretsiz, anahtarsız |
| [RainViewer](https://www.rainviewer.com/api.html) | Canlı radar karoları (maks. z=7) | Ücretsiz |
| [Pollinations](https://pollinations.ai/) | Hava asistanı için Türkçe AI yanıtı | Ücretsiz, anahtarsız |
| Esri Dark Gray Canvas | Harita tabanı | Ücretsiz/atıflı |
| Leaflet | Harita motoru | BSD |

---

## Bilinen sınırlar

- One Call 3.0 abonelik gerektirdiği için kullanılmadı; saatlik veri Open-Meteo'dan geliyor.
- RainViewer ücretsiz katmanı **z=7** üstünde karo üretmez; harita z=8+ seviyede karoları büyütür. Bölgeler arasında çok hızlı gezinirken dakikalık karo limiti (HTTP 429) görülebilir; birkaç saniye sonra kendiliğinden düzelir. Bu yüzden yalnızca son 8 kare yüklenir ve aynı anda en fazla 2 kare takılı kalır.
- OpenWeatherMap anahtarı istemci tarafındadır; üretimde kısıtlanmalı veya bir proxy arkasına alınmalı.
- Bildirimler tarayıcı kapalıyken gelmez (sunucusuz mimari).
- Kar ve yağış birikimi bir **tahmindir** (Open-Meteo günlük toplamları), ölçüm değildir. Izgara 14×10 = 140 noktadır ve 30 dakika önbelleklenir; ECMWF/GFS modelleri birbirinden farklı sonuç verebilir. Haritadaki renkler 140 noktadan yumuşatılarak üretilir; ölçer de aynı ızgaradan iki doğrusal interpolasyonla okur, bu yüzden renk geçişlerinde küçük farklar normaldir.
- Yağış türü rozetleri 7×5 = 35 noktalık kaba bir ızgaradan (best_match) beslenir; radar kütlesinin tam üzerine yerleştirilir, ancak tür tahmini nokta bazlıdır.
- Günlük yağış görünümü 10 günlük Open-Meteo günlük toplamlarını tek istekte (140 nokta) çeker; gün değiştirmek yeniden istek atmaz, 30 dakika önbellekten okur.
- **3D animasyon** tarayıcıda canvas ile anlık üretilir; gerçek bir video dosyası değildir. Akış yönü batıdan doğuya sabittir, parçacık yoğunluğu modeldeki yağış/bulut/kar değerlerine göre ölçeklenir.
- Hava asistanı ücretsiz **Pollinations** metin servisini kullanır; soru ve model özeti bu üçüncü taraf servise gönderilir. Servis yoğunsa veya CORS engelliyse yanıt yerel model özetinden üretilir. AI yanıtı tahmin verisinin yorumudur, resmî uyarı değildir.
- Harita şehir sıcaklıkları 15 dakika, yağış türü ızgarası 10 dakika önbelleklenir; sık bölge değiştirmek Open-Meteo kotasını hızlı tüketmez.

---

## Geliştirici notları

- Hata ayıklama: konsolda `__mh.state`, `__mh.refresh()`, `__mh.renderAlert({...})`.
- Uyarı eşikleri `js/config.js` içinde: `alertWindowMin`, `alertLeadMin`, `minPrecipMm`, `dedupeMs`.
- Şiddet eşikleri `js/logic.js` → `intensity()`.
- Haritaya katman eklemek: `js/config.js` → `MAP_LAYERS` + `js/map.js` → `_setLayer`.
