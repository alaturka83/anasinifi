/* ============================================================
   SERVICE WORKER — "Ana ekrana / Masaüstüne ekle" (PWA) için
   ------------------------------------------------------------
   Kök dizinde durur ki hem index.html (yönetici) hem de
   ogretmen.html aynı dosyayı, tam kapsam ("/") ile kaydedebilsin.
   Önceden js/sw.js altında duruyordu; bir script kendi bulunduğu
   klasörden daha geniş bir kapsamı kontrol edemediği için o dosya
   yalnızca "/js/" kapsamını alabiliyordu ve index.html/ogretmen.html
   hiçbir zaman gerçekten onun kapsamına girmiyordu.

   Amaç yalnızca uygulamanın kurulabilmesi ve bağlantı koptuğunda
   beyaz ekran yerine son açılan sayfanın gelmesidir.

   ÖNEMLİ: Strateji "önce ağ, olmazsa önbellek". Yani sunucuya
   yeni bir sürüm yüklediğinizde kullanıcı HER ZAMAN yeni sürümü
   alır; önbellek sadece internet yokken devreye girer. Böylece
   güncelleme yaptığınızda kimsede eski sayfa asılı kalmaz.

   Öğrenci verileri BURADA ÖNBELLEKLENMEZ; her açılışta Supabase'ten
   tazesi çekilir.
============================================================ */
const ONBELLEK = 'kayit-sistemi-kabuk-v2';
const KABUK = [
  './index.html',
  './ogretmen.html',
  './manifest.json',
  './manifest-yonetici.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(ONBELLEK).then(c => c.addAll(KABUK)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(adlar => Promise.all(adlar.filter(a => a.indexOf('kayit-sistemi-') === 0 && a !== ONBELLEK).map(a => caches.delete(a))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const istek = e.request;
  if (istek.method !== 'GET') return;
  const url = new URL(istek.url);
  if (url.origin !== self.location.origin) return;   // Supabase/CDN istekleri hiç karışmadan geçer

  /* Hangi kabuk sayfasının fallback olacağı, isteğin hangi panelden
     geldiğine göre belirlenir: yönetici çevrimdışı kalırsa index.html,
     öğretmen çevrimdışı kalırsa ogretmen.html görsün. */
  const yedekSayfa = url.pathname.includes('ogretmen.html') ? './ogretmen.html' : './index.html';

  e.respondWith(
    fetch(istek)
      .then(cevap => {
        if (cevap && cevap.ok) {
          const kopya = cevap.clone();
          caches.open(ONBELLEK).then(c => c.put(istek, kopya)).catch(() => {});
        }
        return cevap;
      })
      .catch(() => caches.match(istek).then(c => c || caches.match(yedekSayfa)))
  );
});
