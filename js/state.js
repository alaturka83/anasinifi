/* ============================================================
   STATE — Merkezi Uygulama Durumu (AppState) + sürüm/migrasyon + roller
   Uygulamanın "neyi nerede tuttuğu" sorusunun tek cevabı burasıdır: STATE
   nesnesi (ayarlar, öğrenciler, silinenler, kura, oturum), sürüm bilgisi
   (APP_VERSION/DATABASE_VERSION) ve veri migrasyon altyapısı, ve rol/yetki
   iskeleti. Kalıcı depolamanın NASIL okunup yazıldığı js/storage.js'te
   tanımlıdır; bu dosya storage.js'in üzerine kurulur.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/**
 * Uygulama sürüm numarası (kullanıcıya gösterilir: üst bar, Ayarlar sayfası, alt bilgi).
 * APP_SURUM, geriye dönük uyumluluk için korunan Türkçe bir takma addır.
 */
/**
 * Uygulama sürüm numarası (kullanıcıya gösterilir: üst bar, Ayarlar sayfası, alt bilgi).
 * APP_SURUM, geriye dönük uyumluluk için korunan Türkçe bir takma addır.
 */
const APP_VERSION = '3.0.0';

const APP_SURUM = APP_VERSION;


/**
 * Veri (şema) sürüm numarası — kullanıcıya gösterilen APP_VERSION'dan bağımsızdır.
 * localStorage'daki veri yapısı değiştiğinde (ör. bir öğrenci alanı yeniden
 * adlandırılır/taşınırsa) bu sayı artırılır ve VERI_MIGRASYON_ADIMLARI'na yeni
 * bir adım eklenir. Böylece eski bir sürümden güncellenen kullanıcılarda veri
 * otomatik ve sırayla dönüştürülür; APP_VERSION ise sadece görünen etiket olarak kalır.
 */
/**
 * Veri (şema) sürüm numarası — kullanıcıya gösterilen APP_VERSION'dan bağımsızdır.
 * localStorage'daki veri yapısı değiştiğinde (ör. bir öğrenci alanı yeniden
 * adlandırılır/taşınırsa) bu sayı artırılır ve VERI_MIGRASYON_ADIMLARI'na yeni
 * bir adım eklenir. Böylece eski bir sürümden güncellenen kullanıcılarda veri
 * otomatik ve sırayla dönüştürülür; APP_VERSION ise sadece görünen etiket olarak kalır.
 */
const DATABASE_VERSION = 1;

const LS_KEY_DB_VERSION = 'oks_db_version_v1';


/**
 * Veri migrasyon adımları listesi. Her adım { surum, calistir } biçimindedir:
 * `surum`, bu adımın veriyi hangi DATABASE_VERSION'a yükselttiğini belirtir;
 * `calistir` asıl dönüşümü (ör. OGRENCILER üzerinde alan taşıma) yapan
 * fonksiyondur. Şu an hiçbir dönüşüme ihtiyaç yok (DATABASE_VERSION 1'de
 * başlıyor); bu, ileride şema değiştiğinde kullanılacak hazır altyapıdır.
 * Örnek: { surum: 2, calistir: () => { OGRENCILER.forEach(o => { ... }); ogrencileriKaydet(OGRENCILER); } }
 */
/**
 * Veri migrasyon adımları listesi. Her adım { surum, calistir } biçimindedir:
 * `surum`, bu adımın veriyi hangi DATABASE_VERSION'a yükselttiğini belirtir;
 * `calistir` asıl dönüşümü (ör. OGRENCILER üzerinde alan taşıma) yapan
 * fonksiyondur. Şu an hiçbir dönüşüme ihtiyaç yok (DATABASE_VERSION 1'de
 * başlıyor); bu, ileride şema değiştiğinde kullanılacak hazır altyapıdır.
 * Örnek: { surum: 2, calistir: () => { OGRENCILER.forEach(o => { ... }); ogrencileriKaydet(OGRENCILER); } }
 */
const VERI_MIGRASYON_ADIMLARI = [];


/**
 * Uygulama açılışında bir kez çalışır. localStorage'da kayıtlı veri sürümüyle
 * koddaki güncel DATABASE_VERSION'ı karşılaştırır; aradaki her sürüm için
 * migrasyon adımlarını sırayla uygular ve en sonunda güncel sürümü kaydeder.
 * Bir adım hata verirse merkezi hata yönetimine (hataYonet) bildirilir ama
 * uygulamanın açılışı engellenmez.
 */
/**
 * Uygulama açılışında bir kez çalışır. localStorage'da kayıtlı veri sürümüyle
 * koddaki güncel DATABASE_VERSION'ı karşılaştırır; aradaki her sürüm için
 * migrasyon adımlarını sırayla uygular ve en sonunda güncel sürümü kaydeder.
 * Bir adım hata verirse merkezi hata yönetimine (hataYonet) bildirilir ama
 * uygulamanın açılışı engellenmez.
 */
function veriMigrasyonuUygula(){
  let kayitliSurum = 0;
  try{ kayitliSurum = parseInt(STORAGE.getItem(LS_KEY_DB_VERSION), 10) || 0; }catch(e){}
  if(kayitliSurum >= DATABASE_VERSION) return;
  VERI_MIGRASYON_ADIMLARI
    .filter(adim => adim.surum > kayitliSurum && adim.surum <= DATABASE_VERSION)
    .sort((a,b)=>a.surum-b.surum)
    .forEach(adim=>{
      try{ adim.calistir(); }
      catch(e){ hataYonet(e, 'Veri migrasyonu (v'+adim.surum+')'); }
    });
  try{ STORAGE.setItem(LS_KEY_DB_VERSION, String(DATABASE_VERSION)); }catch(e){}
}

/* ============================================================
   YETKİ SİSTEMİ ALTYAPISI (ileriye dönük hazırlık)
   Şu an uygulamada tek bir yönetici girişi var. Aşağıdaki liste ve yardımcı
   fonksiyon, ileride farklı kullanıcı tiplerinin eklenebilmesi için altyapı
   olarak hazırlanmıştır; şu an aktif bir kısıtlama uygulamaz (her rol her
   işlemi yapabilir gibi davranır) — yalnızca veri modeli ve tek bir kontrol
   noktası hazırdır, böylece ileride her ekrana dağılmadan tek yerden
   genişletilebilir.
============================================================ */
/* ============================================================
   YETKİ SİSTEMİ ALTYAPISI (ileriye dönük hazırlık)
   Şu an uygulamada tek bir yönetici girişi var. Aşağıdaki liste ve yardımcı
   fonksiyon, ileride farklı kullanıcı tiplerinin eklenebilmesi için altyapı
   olarak hazırlanmıştır; şu an aktif bir kısıtlama uygulamaz (her rol her
   işlemi yapabilir gibi davranır) — yalnızca veri modeli ve tek bir kontrol
   noktası hazırdır, böylece ileride her ekrana dağılmadan tek yerden
   genişletilebilir. ============================================================ */
const YETKI_ROLLERI = ['Yönetici','Kullanıcı'];

/** Aktif oturumun rolünü döner ('Yönetici' | 'Kullanıcı' | null — henüz giriş yapılmadıysa). */
function aktifRol(){
  return (STATE.oturum && STATE.oturum.rol) || null;
}
/** Aktif kullanıcı Yönetici mi? Yöneticinin her yetkiye sahip olduğu tek doğru kaynak budur. */
function rolYonetici(){ return aktifRol() === 'Yönetici'; }
/** Aktif kullanıcı (kısıtlı) Kullanıcı rolünde mi? */
function rolKullanici(){ return aktifRol() === 'Kullanıcı'; }

/**
 * Bir işlemin aktif rol tarafından yapılıp yapılamayacağını kontrol eder.
 * Yönetici her zaman true alır. Kullanıcı rolü için izin verilen işlemler
 * kısıtlıdır: manuel öğrenci ekleme/silme/güncelleme, tekil kimlik/profil
 * fotoğrafı yükleme, silinen kayıtları geri alma.
 * Kullanıcının YAPAMADIĞI işlemler: toplu (Excel) öğrenci aktarımı, toplu
 * fotoğraf yükleme, şube kurası çekme/temizleme/görüntüleme, kayıt kalıcı
 * silme, ayarlar. (Toplu Fotoğraf Yükleme, Şube Kuraları ve Ayarlar sayfaları
 * Kullanıcı rolüne tamamen kapalıdır — bkz. js/ui.js sayfayaGit().)
 * @param {string} islem - İşlem adı (ör. 'excelIceAktar', 'kuraCek', 'kaliciSil', 'ayarlar', 'topluFoto').
 * @returns {boolean} İşlemin izinli olup olmadığı.
 */
function yetkiVarMi(islem){
  if(rolYonetici()) return true;
  const KULLANICI_IZINLERI = ['ogrenciEkleManuel','ogrenciSil','ogrenciGuncelle','tekilFotoYukle','geriAl'];
  return KULLANICI_IZINLERI.includes(islem);
}
/* ---- Merkezi Uygulama Durumu (STATE) ----
   Ayarlar, öğrenciler, silinen kayıtlar, kura bilgileri ve oturum bilgileri
   tek bir STATE nesnesi altında toplanır. Geriye dönük uyumluluk için
   AYAR / OGRENCILER global değişkenleri kaldırılmadı; aşağıdaki get/set
   tanımları sayesinde bunlar artık STATE'in birer "aynası" durumundadır.
   Böylece dosyanın geri kalanındaki (students/excel/kura/print/app) yüzlerce
   AYAR ve OGRENCILER kullanımı hiç değiştirilmeden, şeffaf biçimde tek
   merkezden yönetilen veriyi okuyup yazmaya devam eder. */
const STATE = {
  ayarlar: ayarlariYukle(),
  ogrenciler: ogrencileriYukle(),
  silinenler: [],
  kura: null,
  /* Oturum bilgileri: giriş yapılıp yapılmadığı, giriş zamanı ve kullanıcı adı.
     login.js içindeki dogrulaGiris()/cikisYap() tarafından güncellenir. */
  oturum: { girisYapildiMi: false, girisZamani: null, kullaniciAdi: null }
};
Object.defineProperty(window, 'AYAR', {
  get(){ return STATE.ayarlar; },
  set(v){ STATE.ayarlar = v; },
  configurable: true
});
Object.defineProperty(window, 'OGRENCILER', {
  get(){ return STATE.ogrenciler; },
  set(v){ STATE.ogrenciler = v; },
  configurable: true
});
veriMigrasyonuUygula();
// Daha önce varsayılan şifreyle kaydedilmiş bir kurulum varsa yeni varsayılan şifreye taşı
if(AYAR.kullanici==='admin' && AYAR.sifre==='1234'){ AYAR.sifre=null; ayarlariKaydet(AYAR); }

// Eski sürümlerden gelen kayıtlarda kontenjan alanları bulunmayabilir; eksikse 0 (sınırsız) olarak tamamlanır
if(AYAR.kontenjanSabah===undefined || AYAR.kontenjanOgle===undefined){
  if(AYAR.kontenjanSabah===undefined) AYAR.kontenjanSabah = 0;
  if(AYAR.kontenjanOgle===undefined) AYAR.kontenjanOgle = 0;
  ayarlariKaydet(AYAR);
}
// Eski sürümlerden gelen kayıtlarda okul adresi/telefonu, veli mesajı ve sosyal medya
// QR kodu alanları bulunmayabilir; eksikse boş metin olarak tamamlanır
if(AYAR.adres===undefined || AYAR.telefon===undefined || AYAR.veliMesaji===undefined || AYAR.sosyalQR===undefined){
  if(AYAR.adres===undefined) AYAR.adres = '';
  if(AYAR.telefon===undefined) AYAR.telefon = '';
  if(AYAR.veliMesaji===undefined) AYAR.veliMesaji = '';
  if(AYAR.sosyalQR===undefined) AYAR.sosyalQR = '';
  ayarlariKaydet(AYAR);
}
// Giriş ekranında kurum adı üstündeki çerçevede gösterilen kurum fotoğrafı; eksikse boş metin olarak tamamlanır
if(AYAR.kurumFoto===undefined){
  AYAR.kurumFoto = '';
  ayarlariKaydet(AYAR);
}
// Eski sürümlerde tek bir "kullanıcı adı/şifre" çifti vardı (Yönetici-only).
// v3.1.0'dan itibaren rol bazlı iki ayrı şifre kullanılır (Yönetici/Kullanıcı).
// Eksikse varsayılan değerlerle tamamlanır; eski AYAR.sifre varsa Yönetici şifresine taşınır.
if(AYAR.sifreYonetici===undefined || AYAR.sifreKullanici===undefined){
  if(AYAR.sifreYonetici===undefined) AYAR.sifreYonetici = AYAR.sifre || null;
  if(AYAR.sifreKullanici===undefined) AYAR.sifreKullanici = null;
  ayarlariKaydet(AYAR);
}
// Eğitim Öğretim Yılı alanı eksikse boş metin olarak tamamlanır
if(AYAR.egitimYili===undefined){
  AYAR.egitimYili = '';
  ayarlariKaydet(AYAR);
}
// Okul Başlama Tarihi alanı eksikse boş metin olarak tamamlanır (boşsa yaş
// hesaplamalarında bugünün tarihi kullanılır — bkz. yasReferansTarihi()).
if(AYAR.okulBaslamaTarihi===undefined){
  AYAR.okulBaslamaTarihi = '';
  ayarlariKaydet(AYAR);
}
// 4 Yaş Grubu kontenjanı eksikse 0 (sınırsız) olarak tamamlanır. 4 Yaş Grubu,
// Sabah/Öğle'den BAĞIMSIZ ayrı bir kontenjana ve ayrı bir kuraya sahiptir —
// bkz. js/validation.js kontenjanDortYasDoluMu() ve js/kura.js kuraCekDortYas().
if(AYAR.kontenjanDortYas===undefined){
  AYAR.kontenjanDortYas = 0;
  ayarlariKaydet(AYAR);
}

/**
 * Yaş hesaplamalarında (İstatistik sayfası ortalama/dağılım, Şube Kuraları
 * yaş ortalaması) kullanılacak referans tarihi döner. Ayarlar → Grup
 * Kontenjanları kartında bir "Okul Başlama Tarihi" girilmişse yaşlar o tarihe
 * göre hesaplanır (öğrencinin bugünkü değil, okul başladığındaki yaşı önemli
 * olduğundan); girilmemişse bugünün tarihi kullanılır.
 * @returns {Date}
 */
function yasReferansTarihi(){
  const t = AYAR && AYAR.okulBaslamaTarihi;
  if(t){
    const d = new Date(t);
    if(!isNaN(d)) return d;
  }
  return new Date();
}

/**
 * Bir öğrenci listesinin yaş ortalamasını yasReferansTarihi()'ne göre AY
 * hassasiyetiyle hesaplar (tam yıla yuvarlanmış yaşları ortalamak yerine her
 * öğrencinin ay cinsinden tam yaşı toplanıp ortalaması alınır). İstatistik
 * sayfası ve Şube Kuraları özeti aynı sonucu göstersin diye tek noktadan
 * kullanılır.
 * @param {Array} ogrenciler
 * @returns {number|null} Ortalama yaş (ay cinsinden), veri yoksa null.
 */
function ogrenciYasOrtalamasiAy(ogrenciler){
  const simdi = yasReferansTarihi();
  let toplamAy = 0, sayi = 0;
  ogrenciler.forEach(o=>{
    const d = new Date(o.dogumTarihi);
    if(isNaN(d)) return;
    let ay = (simdi.getFullYear()-d.getFullYear())*12 + (simdi.getMonth()-d.getMonth());
    if(simdi.getDate() < d.getDate()) ay--;
    if(ay < 0) ay = 0;
    toplamAy += ay; sayi++;
  });
  return sayi ? toplamAy/sayi : null;
}
/** Ay cinsinden bir ortalamayı "X yıl Y ay" biçiminde okunaklı hale getirir. */
function yasAyEtiketi(ortAy){
  if(ortAy===null || ortAy===undefined) return '—';
  let yil = Math.floor(ortAy/12);
  let ay = Math.round(ortAy - yil*12);
  if(ay===12){ ay=0; yil++; }
  return yil+' yıl '+ay+' ay';
}

/* Türkçe kurallara uygun büyük harf dönüşümü (i→İ, ı→I dahil) trBuyuk() js/utils.js'te
   tanımlıdır. Aşağıdaki alan listesi ve tek seferlik göç, hangi öğrenci alanlarının
   her zaman BÜYÜK HARF tutulacağını merkezi olarak tanımlar. */
const BUYUK_ALANLAR = ['adSoyad','babaAdi','babaMeslek','anneAdi','anneMeslek','ozelDurum'];

/* Mevcut kayıtları bir defalık büyük harfe çevir (elle/excel'le nasıl girilmiş olursa olsun) */
(function buyukHarfGocu(){
  let degisti = false;
  OGRENCILER.forEach(o=>{
    BUYUK_ALANLAR.forEach(k=>{
      const y = trBuyuk(o[k]||'');
      if((o[k]||'') !== y){ o[k] = y; degisti = true; }
    });
    // Özel Not çok satırlı bir alan olduğundan satır sonlarını koruyan ayrı bir dönüşüm kullanır.
    const yeniNot = trBuyukCokSatir(o.ozelNot||'');
    if((o.ozelNot||'') !== yeniNot){ o.ozelNot = yeniNot; degisti = true; }
  });
  if(degisti) ogrencileriKaydet(OGRENCILER);
})();
