/* ============================================================
   STORAGE — Veri kalıcılık katmanı
   Bu dosya YALNIZCA "veri nasıl saklanır/okunur" sorusuyla ilgilenir:
   depolama sağlayıcı soyutlaması (StorageProvider), anahtar sabitleri,
   merkezi hata yönetimi, ayarlar/öğrenciler/silinenler için okuma-yazma
   fonksiyonları, işlem geçmişi (audit log) ve otomatik yedekleme.
   Uygulamanın GENEL DURUMU (STATE, AYAR/OGRENCILER, sürüm/migrasyon) için
   bkz. js/state.js — o dosya bu katmanın üzerine kuruludur.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/* ============================================================
   DEPOLAMA ANAHTARLARI
============================================================ */
/* ============================================================
   VERİ KATMANI (localStorage okuma/yazma, global durum)
   Öğrenci Kayıt ve Kimlik Sistemi — script.js dosyasından ayrıştırılmıştır.
============================================================ */

const LS_KEY_SET = 'oks_settings_v1';

const LS_KEY_STU = 'oks_students_v1';

const LS_KEY_DEL = 'oks_deleted_v1';

const LS_KEY_KURA = 'oks_kura_v2';

// v2: yeni dengeli kura algoritması — eski sonuçlar yüklenmez
const LS_KEY_KURA_KISIT = 'oks_kura_kisit_v1'; // manuel "Birlikte"/"Ayrı"/"Ata"/"Hariç" kısıtlama grupları
const LS_KEY_KURA_OGRETMEN = 'oks_kura_ogretmen_v1'; // şube başına öğretmen adları
const LS_KEY_LOG = 'oks_log_v1';

const LS_KEY_YEDEK = 'oks_otomatik_yedek_v1';


/* ============================================================
   DEPOLAMA SAĞLAYICI MİMARİSİ (StorageProvider)
   Üst katman (ayarlariYukle, ogrencileriKaydet, logKaydet vb.) hiçbir zaman
   doğrudan localStorage veya IndexedDB'ye dokunmaz; bunun yerine aşağıdaki
   ortak arayüzü (getItem/setItem/removeItem) kullanan tek bir STORAGE
   nesnesiyle konuşur. Bugün STORAGE bir LocalStorageProvider'dır (senkron,
   tüm tarayıcılarda güvenilir); ileride sağlayıcı IndexedDBProvider (veya
   bir sunucu API'si) ile değiştirilmek istenirse, tek yapılması gereken
   `STORAGE = ...` atamasını değiştirmek ve üst katmandaki fonksiyonları
   asenkron (await) hale getirmektir — okuma/yazma çağıran kodun geri kalanı
   aynı kalır, çünkü hepsi bu ortak arayüz üzerinden konuşur.
============================================================ */
/** Soyut depolama arayüzü. Somut sağlayıcılar bu üç metodu uygulamalıdır. */
/* ============================================================
   DEPOLAMA SAĞLAYICI MİMARİSİ (StorageProvider)
   Üst katman (ayarlariYukle, ogrencileriKaydet, logKaydet vb.) hiçbir zaman
   doğrudan localStorage veya IndexedDB'ye dokunmaz; bunun yerine aşağıdaki
   ortak arayüzü (getItem/setItem/removeItem) kullanan tek bir STORAGE
   nesnesiyle konuşur. Bugün STORAGE bir LocalStorageProvider'dır (senkron,
   tüm tarayıcılarda güvenilir); ileride sağlayıcı IndexedDBProvider (veya
   bir sunucu API'si) ile değiştirilmek istenirse, tek yapılması gereken
   `STORAGE = ...` atamasını değiştirmek ve üst katmandaki fonksiyonları
   asenkron (await) hale getirmektir — okuma/yazma çağıran kodun geri kalanı
   aynı kalır, çünkü hepsi bu ortak arayüz üzerinden konuşur.
============================================================ */
/** Soyut depolama arayüzü. Somut sağlayıcılar bu üç metodu uygulamalıdır. */
class StorageProvider {
  /** @param {string} key @returns {string|null} */
  getItem(key){ throw new Error('StorageProvider.getItem uygulanmadı'); }
  /** @param {string} key @param {string} value @returns {boolean} Başarılıysa true. */
  setItem(key, value){ throw new Error('StorageProvider.setItem uygulanmadı'); }
  /** @param {string} key */
  removeItem(key){ throw new Error('StorageProvider.removeItem uygulanmadı'); }
}

/** Tarayıcının localStorage'ını kullanan, senkron çalışan varsayılan sağlayıcı. */
class LocalStorageProvider extends StorageProvider {
  getItem(key){
    try{ return localStorage.getItem(key); }
    catch(e){ hataYonet(e, 'Depolama okunamadı ('+key+')'); return null; }
  }
  setItem(key, value){
    try{ localStorage.setItem(key, value); return true; }
    catch(e){ return false; } // "depolama dolu" gibi durumlar çağıran fonksiyon tarafından kullanıcıya özel mesajla bildirilir
  }
  removeItem(key){
    try{ localStorage.removeItem(key); }
    catch(e){ hataYonet(e, 'Depolama silinemedi ('+key+')'); }
  }
}

/**
 * IndexedDB tabanlı sağlayıcı. IndexedDB doğası gereği asenkrondur; bu yüzden
 * getItem Promise döner. Şu an uygulama STORAGE olarak bunu KULLANMIYOR
 * (birincil kaynak hâlâ LocalStorageProvider'dır); bu sınıf yalnızca (a)
 * arka planda "ayna" yazma (idbYaz) için ve (b) ileride tam geçiş
 * yapıldığında hazır bir temel olarak tutulur.
 */
/**
 * IndexedDB tabanlı sağlayıcı. IndexedDB doğası gereği asenkrondur; bu yüzden
 * getItem Promise döner. Şu an uygulama STORAGE olarak bunu KULLANMIYOR
 * (birincil kaynak hâlâ LocalStorageProvider'dır); bu sınıf yalnızca (a)
 * arka planda "ayna" yazma (idbYaz) için ve (b) ileride tam geçiş
 * yapıldığında hazır bir temel olarak tutulur.
 */
class IndexedDBProvider extends StorageProvider {
  constructor(dbAdi, depoAdi){
    super();
    this.dbAdi = dbAdi;
    this.depoAdi = depoAdi;
    this.baglanti = null;
  }
  /** IndexedDB bu tarayıcı/bağlamda kullanılabilir mi (ör. file:// bazı tarayıcılarda desteklemez). */
  desteklerMi(){ return typeof indexedDB !== 'undefined'; }
  /** Veritabanı bağlantısını açar (bir kez) ve gelecekteki çağrılar için önbelleğe alır. */
  baglan(){
    if(!this.desteklerMi()) return Promise.resolve(null);
    if(this.baglanti) return Promise.resolve(this.baglanti);
    return new Promise((resolve)=>{
      try{
        const istek = indexedDB.open(this.dbAdi, 1);
        istek.onupgradeneeded = ()=>{ istek.result.createObjectStore(this.depoAdi); };
        istek.onsuccess = ()=>{ this.baglanti = istek.result; resolve(this.baglanti); };
        istek.onerror = ()=>resolve(null);
      }catch(e){ resolve(null); }
    });
  }
  /** Promise tabanlı okuma (şu an aktif kullanılmıyor; ileride tam IndexedDB geçişi için hazır). */
  getItem(key){
    return this.baglan().then(db=>{
      if(!db) return null;
      return new Promise(resolve=>{
        try{
          const tx = db.transaction(this.depoAdi, 'readonly');
          const istek = tx.objectStore(this.depoAdi).get(key);
          istek.onsuccess = ()=>resolve(istek.result ?? null);
          istek.onerror = ()=>resolve(null);
        }catch(e){ resolve(null); }
      });
    });
  }
  /** Arka planda ("best-effort") yazar; localStorage'ın yerini almaz, ona ayna tutar. */
  setItem(key, value){
    this.baglan().then(db=>{
      if(!db) return;
      try{
        const tx = db.transaction(this.depoAdi, 'readwrite');
        tx.objectStore(this.depoAdi).put(value, key);
      }catch(e){ /* sessizce yut: bu bir arka plan aynalama işlemidir */ }
    });
    return true;
  }
  removeItem(key){
    this.baglan().then(db=>{
      if(!db) return;
      try{
        const tx = db.transaction(this.depoAdi, 'readwrite');
        tx.objectStore(this.depoAdi).delete(key);
      }catch(e){ /* sessizce yut */ }
    });
  }
  /** Verilen önekle (ör. 'foto_') başlayan TÜM anahtar/değer çiftlerini okur.
      Tam sistem yedeği alınırken öğrenci fotoğraflarının tamamını (silinmiş
      kayıtlarınkiler dahil) toplamak için kullanılır. */
  onekeGoreOku(onek){
    return this.baglan().then(db=>{
      if(!db) return {};
      return new Promise(resolve=>{
        const sonuc = {};
        try{
          const tx = db.transaction(this.depoAdi, 'readonly');
          const istek = tx.objectStore(this.depoAdi).openCursor();
          istek.onsuccess = (e)=>{
            const cursor = e.target.result;
            if(!cursor){ resolve(sonuc); return; }
            if(String(cursor.key).indexOf(onek) === 0) sonuc[cursor.key] = cursor.value;
            cursor.continue();
          };
          istek.onerror = ()=>resolve(sonuc);
        }catch(e){ resolve(sonuc); }
      });
    });
  }
  /** Verilen önekle (ör. 'foto_') başlayan TÜM anahtarları siler — "Tüm
      Verileri Sıfırla" işleminde öğrenci fotoğraflarını temizlemek için kullanılır. */
  onekeGoreTemizle(onek){
    this.baglan().then(db=>{
      if(!db) return;
      try{
        const tx = db.transaction(this.depoAdi, 'readwrite');
        const store = tx.objectStore(this.depoAdi);
        const istek = store.openCursor();
        istek.onsuccess = (e)=>{
          const cursor = e.target.result;
          if(!cursor) return;
          if(String(cursor.key).indexOf(onek) === 0) cursor.delete();
          cursor.continue();
        };
      }catch(e){ /* sessizce yut */ }
    });
  }
}

/* Uygulamanın aktif (birincil) depolama sağlayıcısı. Bugün LocalStorageProvider;
   ileride değiştirilecekse tek satır. */
/* Uygulamanın aktif (birincil) depolama sağlayıcısı. Bugün LocalStorageProvider;
   ileride değiştirilecekse tek satır. */
const STORAGE = new LocalStorageProvider();

/* Arka planda "ayna" yazma için ayrıca hazır tutulan IndexedDB sağlayıcısı
   (aktif kaynak değildir, bkz. yukarıdaki sınıf açıklaması). */
/* Arka planda "ayna" yazma için ayrıca hazır tutulan IndexedDB sağlayıcısı
   (aktif kaynak değildir, bkz. yukarıdaki sınıf açıklaması). */
const IDB_STORAGE = new IndexedDBProvider('oks_indexeddb_v1', 'kv');

/** Verilen anahtar/değeri arka planda IndexedDB'ye de yazar (geriye dönük uyumlu yardımcı fonksiyon). */
function idbYaz(anahtar, deger){ IDB_STORAGE.setItem(anahtar, deger); }

/** IndexedDB'den Promise tabanlı okuma (geriye dönük uyumlu yardımcı fonksiyon; şu an çağrılmıyor). */
function idbOku(anahtar){ return IDB_STORAGE.getItem(anahtar); }

/* ============================================================
   MERKEZİ HATA YÖNETİMİ
   Uygulama genelinde tek bir hata raporlama noktası. Var olan try/catch
   bloklarının davranışını değiştirmez (hâlâ kendi mesajlarını gösterebilirler);
   bu fonksiyon ek olarak, yakalanmamış/beklenmeyen hatalar için tutarlı bir
   kullanıcı bildirimi ve ayrıntılı bir geliştirici kaydı (console) sağlar.
============================================================ */
/**
 * Beklenmeyen bir hatayı işler: kullanıcıya sade bir bildirim gösterir,
 * geliştirici için tam hata nesnesini console'a yazar.
 * @param {Error|any} hata - Yakalanan hata nesnesi veya herhangi bir değer.
 * @param {string} [baglam] - Hatanın oluştuğu işlemi kısaca açıklayan etiket.
 */
/* ============================================================
   MERKEZİ HATA YÖNETİMİ
   Uygulama genelinde tek bir hata raporlama noktası. Var olan try/catch
   bloklarının davranışını değiştirmez (hâlâ kendi mesajlarını gösterebilirler);
   bu fonksiyon ek olarak, yakalanmamış/beklenmeyen hatalar için tutarlı bir
   kullanıcı bildirimi ve ayrıntılı bir geliştirici kaydı (console) sağlar.
============================================================ */
/**
 * Beklenmeyen bir hatayı işler: kullanıcıya sade bir bildirim gösterir,
 * geliştirici için tam hata nesnesini console'a yazar.
 * @param {Error|any} hata - Yakalanan hata nesnesi veya herhangi bir değer.
 * @param {string} [baglam] - Hatanın oluştuğu işlemi kısaca açıklayan etiket.
 */
function hataYonet(hata, baglam){
  console.error('[Hata]'+(baglam ? ' '+baglam+':' : ''), hata);
  try{
    const mesaj = baglam
      ? 'Beklenmeyen bir hata oluştu ('+baglam+'). Lütfen tekrar deneyin.'
      : 'Beklenmeyen bir hata oluştu. Lütfen tekrar deneyin.';
    if(typeof toast === 'function') toast(mesaj, 'err');
  }catch(e){ /* toast bile başarısız olursa sessiz kal; en azından console'da iz kaldı */ }
}

/* Yakalanmamış hatalar ve reddedilen (unhandled) Promise'ler de merkezi
   hata yönetimine yönlendirilir; kullanıcı beyaz ekran/sessiz çökme yerine
   her zaman anlaşılır bir bildirim görür. */
window.addEventListener('error', function(e){ hataYonet(e.error || e.message, 'Beklenmeyen JavaScript hatası'); });
window.addEventListener('unhandledrejection', function(e){ hataYonet(e.reason, 'Ele alınmamış Promise hatası'); });

/** Ayarlar için varsayılan (fabrika) değerleri döner; hiç kayıt yoksa kullanılır. */
function varsayilanAyarlar(){
  return { kurumAdi:'Öğrenci Kayıt Sistemi', logo:'', kullanici:'admin', sifre:null,
    sifreYonetici:null, sifreKullanici:null,
    kontenjanSabah:0, kontenjanOgle:0, adres:'', telefon:'', veliMesaji:'', sosyalQR:'', egitimYili:'',
    okulBaslamaTarihi:'' };
}

/**
 * Son otomatik yedekten (bkz. LS_KEY_YEDEK) tek bir alanı kurtarmayı
 * dener. Ayarlar veya öğrenci verisi bozulmuş/okunamıyor olsa bile, birkaç
 * dakika öncesine ait bir yedek varsa veri kaybı tamamen boşa gitmez.
 * @param {'ayar'|'ogrenciler'|'silinen'} alan - Yedek nesnesindeki alan adı.
 * @returns {any|null} Kurtarılan değer, yoksa null.
 */
/**
 * Son otomatik yedekten (bkz. LS_KEY_YEDEK, js/app.js) tek bir alanı kurtarmayı
 * dener. Ayarlar veya öğrenci verisi bozulmuş/okunamıyor olsa bile, birkaç
 * dakika öncesine ait bir yedek varsa veri kaybı tamamen boşa gitmez.
 * @param {'ayar'|'ogrenciler'|'silinen'} alan - Yedek nesnesindeki alan adı.
 * @returns {any|null} Kurtarılan değer, yoksa null.
 */
function bozukVeriyiYedektenKurtar(alan){
  try{
    const yedek = JSON.parse(STORAGE.getItem(LS_KEY_YEDEK));
    if(yedek && yedek[alan] !== undefined && yedek[alan] !== null) return yedek[alan];
  }catch(e){ /* yedek de okunamıyorsa yapılacak bir şey yok, çağıran taraf varsayılana döner */ }
  return null;
}

/* ============================================================
   AYARLAR — okuma/yazma
============================================================ */
/**
 * Kurum ayarlarını depolamadan okur. Veri bozuksa önce son otomatik yedekten
 * kurtarmayı dener; o da yoksa fabrika ayarlarına döner. Her iki durumda da
 * kullanıcı ve geliştirici hataYonet() ile bilgilendirilir.
 */
/**
 * Kurum ayarlarını depolamadan okur. Veri bozuksa önce son otomatik yedekten
 * kurtarmayı dener; o da yoksa fabrika ayarlarına döner. Her iki durumda da
 * kullanıcı ve geliştirici hataYonet() ile bilgilendirilir.
 */
function ayarlariYukle(){
  const ham = STORAGE.getItem(LS_KEY_SET);
  if(!ham) return varsayilanAyarlar();
  try{ return JSON.parse(ham) || varsayilanAyarlar(); }
  catch(e){
    const kurtarilan = bozukVeriyiYedektenKurtar('ayar');
    hataYonet(e, kurtarilan ? 'Ayarlar okunamadı, otomatik yedekten kurtarıldı' : 'Ayarlar okunamadı');
    return kurtarilan || varsayilanAyarlar();
  }
}

/** Kurum ayarlarını depolamaya (ve arka planda IndexedDB'ye) kaydeder. */
function ayarlariKaydet(a){
  const basarili = STORAGE.setItem(LS_KEY_SET, JSON.stringify(a));
  if(!basarili){ toast('Kaydedilemedi: Tarayıcı depolama alanı dolu. Lütfen daha küçük bir görsel deneyin.','err'); return false; }
  idbYaz(LS_KEY_SET, a);
  if(typeof supabaseDegisiklikBildir === 'function') supabaseDegisiklikBildir();
  return true;
}

/* ============================================================
   ÖĞRENCİ LİSTESİ — okuma/yazma
============================================================ */
/**
 * Öğrenci listesini depolamadan okur. Veri bozuksa önce son otomatik
 * yedekten kurtarmayı dener; o da yoksa boş liste döner (veri kaybını
 * tamamen sessiz bırakmak yerine hataYonet() ile bildirir).
 */
/**
 * Öğrenci listesini depolamadan okur. Veri bozuksa önce son otomatik
 * yedekten kurtarmayı dener; o da yoksa boş liste döner (veri kaybını
 * tamamen sessiz bırakmak yerine hataYonet() ile bildirir).
 */
/* ============================================================
   ÖĞRENCİ FOTOĞRAFLARI — ayrı depolama (IndexedDB)
   localStorage'ın tarayıcı başına ~5-10 MB sınırı vardı ve 250-300
   öğrencilik fotoğraflı kayıtlarda bu sınıra kolayca ulaşılıyordu.
   IndexedDB kotası bundan çok daha büyüktür (tarayıcıya göre değişir,
   genelde onlarca-yüzlerce MB). Bu yüzden kimlikFoto/profilFoto artık
   localStorage'daki öğrenci JSON'ının İÇİNDE değil, ayrı ayrı IndexedDB
   anahtarlarında tutulur. Bellekteki OGRENCILER nesneleri bu alanları
   hâlâ normal şekilde taşır (render kodlarının hiçbiri değişmedi);
   yalnızca "diske" (localStorage'a) YAZARKEN bu alanlar çıkarılıp
   ayrıca IndexedDB'ye yazılır, "diskten" OKURKEN de asenkron olarak
   IndexedDB'den geri okunup bellekteki nesnelere eklenir.
============================================================ */
function fotografAnahtari(id, alan){ return 'foto_'+id+'_'+alan; }
/** Bir öğrencinin tek bir fotoğrafını (kimlik/profil) IndexedDB'ye yazar veya
    (boş verilirse) siler. Arka planda, best-effort çalışır. */
function fotografGuncelle(id, alan, dataUrl){
  const anahtar = fotografAnahtari(id, alan);
  if(dataUrl) idbYaz(anahtar, dataUrl);
  else IDB_STORAGE.removeItem(anahtar);
}
/** Bir öğrencinin IndexedDB'deki her iki fotoğrafını da siler (kalıcı silmede kullanılır). */
function fotograflariSil(id){
  IDB_STORAGE.removeItem(fotografAnahtari(id,'kimlik'));
  IDB_STORAGE.removeItem(fotografAnahtari(id,'profil'));
}
/** Uygulama açılışında, localStorage'dan (fotoğrafsız) yüklenen öğrenci
    listesindeki her kayıt için IndexedDB'de saklı fotoğrafları asenkron
    olarak okuyup bellekteki nesnelere geri yazar; tamamlanınca ilgili
    ekranları yeniler. IndexedDB desteklenmiyorsa (nadir) sessizce çıkar —
    bu durumda fotoğraflar bu oturumda görünmez ama diğer veriler etkilenmez. */
async function fotograflariHazirla(liste){
  if(!liste || !liste.length || !IDB_STORAGE.desteklerMi()) return;
  let degisti = false;
  await Promise.all(liste.map(async (o)=>{
    const kimlik = await IDB_STORAGE.getItem(fotografAnahtari(o.id,'kimlik'));
    if(kimlik){ o.kimlikFoto = kimlik; degisti = true; }
    const profil = await IDB_STORAGE.getItem(fotografAnahtari(o.id,'profil'));
    if(profil){ o.profilFoto = profil; degisti = true; }
  }));
  if(!degisti) return;
  if(typeof listeRenderla === 'function') listeRenderla();
  if(typeof panelRenderla === 'function') panelRenderla();
  if(typeof topluFotoGaleriRenderla === 'function') topluFotoGaleriRenderla();
  if(typeof topluRenderla === 'function') topluRenderla();
}

/** Öğrenci listesini (fotoğrafları HARİÇ) depolamadan okur; fotoğraflar ayrıca
    ve asenkron olarak IndexedDB'den hazırlanıp bellekteki nesnelere eklenir. */
function ogrencileriYukle(){
  const ham = STORAGE.getItem(LS_KEY_STU);
  let liste;
  if(!ham) liste = [];
  else{
    try{ liste = JSON.parse(ham) || []; }
    catch(e){
      const kurtarilan = bozukVeriyiYedektenKurtar('ogrenciler');
      hataYonet(e, kurtarilan ? 'Öğrenci verisi okunamadı, otomatik yedekten kurtarıldı' : 'Öğrenci verisi okunamadı');
      liste = kurtarilan || [];
    }
  }
  liste.forEach(o=>{ if(o.kimlikFoto===undefined) o.kimlikFoto=''; if(o.profilFoto===undefined) o.profilFoto=''; });
  fotograflariHazirla(liste);
  return liste;
}

/** Öğrenci listesinin tamamını depolamaya kaydeder. Fotoğraflar (kimlikFoto/
    profilFoto) localStorage'a YAZILMAZ — onlar ayrı ayrı ve ilgili işlem
    noktalarında (fotoğraf yükleme/kaldırma) fotografGuncelle() ile
    IndexedDB'ye yazılır; burada yalnızca localStorage'a giden "hafif" kopya
    için bellekteki nesnelerden çıkarılırlar (bellekteki asıl nesneler
    etkilenmez, render kodu hiçbir şeyi kaybetmez). */
function ogrencileriKaydet(list){
  const hafifListe = list.map(o=>{
    if(!o.kimlikFoto && !o.profilFoto) return o;
    const kopya = Object.assign({}, o);
    delete kopya.kimlikFoto;
    delete kopya.profilFoto;
    return kopya;
  });
  const basarili = STORAGE.setItem(LS_KEY_STU, JSON.stringify(hafifListe));
  if(!basarili){ toast('Kaydedilemedi: Tarayıcı depolama alanı dolu. Lütfen fotoğraf boyutlarını küçültün veya eski kayıtları dışa aktarıp temizleyin.','err'); return false; }
  idbYaz(LS_KEY_STU, hafifListe);
  if(typeof supabaseDegisiklikBildir === 'function') supabaseDegisiklikBildir();
  /* Yeni öğrenciler aidat takip sistemine de aktarılır (yalnızca ekleme;
     buradan silinen öğrenci aidattan silinmez). Bkz. js/aidat-koprusu.js */
  if(typeof aidatKopruPlanla === 'function') aidatKopruPlanla();
  return true;
}

/* ============================================================
   SİLİNEN (ARŞİVLENMİŞ) KAYITLAR — okuma/yazma
============================================================ */
/** Silinen (arşivlenmiş) öğrenci kayıtlarını okur ve STATE.silinenler'i günceller. */
function silinenleriYukle(){
  const ham = STORAGE.getItem(LS_KEY_DEL);
  try{ STATE.silinenler = (ham ? JSON.parse(ham) : []) || []; }
  catch(e){
    const kurtarilan = bozukVeriyiYedektenKurtar('silinen');
    hataYonet(e, kurtarilan ? 'Silinen kayıtlar okunamadı, otomatik yedekten kurtarıldı' : 'Silinen kayıtlar okunamadı');
    STATE.silinenler = kurtarilan || [];
  }
  return STATE.silinenler;
}

/** Silinen kayıtlar listesinin tamamını kaydeder ve STATE.silinenler'i günceller. */
function silinenleriKaydet(list){
  STATE.silinenler = list;
  STORAGE.setItem(LS_KEY_DEL, JSON.stringify(list));
  idbYaz(LS_KEY_DEL, list);
  if(typeof supabaseDegisiklikBildir === 'function') supabaseDegisiklikBildir();
}

/* ============================================================
   ŞUBE KURASI SONUCU — okuma/yazma
============================================================ */
/**
 * Kura sonucunun "hafif" (fotoğrafsız) bir kopyasını üretir. Kura sonucu,
 * şubelere yerleşmiş öğrenci kayıtlarının tam bir kopyasını taşır; bellekteki
 * bu kayıtlarda kimlikFoto/profilFoto base64 verileri de bulunur (bkz.
 * fotograflariHazirla). Bunlar olduğu gibi localStorage'a yazılırsa birkaç yüz
 * öğrencilik bir okulda MB'larca yer kaplar ve kota dolduğu için kura sessizce
 * KAYDEDİLEMEZ (ekranda görünür, sayfa yenilenince kaybolur). Öğrenci listesinde
 * olduğu gibi (ogrencileriKaydet) burada da fotoğraflar yazma sırasında ayıklanır;
 * bellekteki nesneler etkilenmez ve fotoğraflar IndexedDB'den okunmaya devam eder.
 */
function kuraHafifKopya(kuraVerisi){
  if(!kuraVerisi) return kuraVerisi;
  const hafifSubeler = subeler => (subeler||[]).map(liste => (liste||[]).map(o=>{
    if(!o || (!o.kimlikFoto && !o.profilFoto)) return o;
    const kopya = Object.assign({}, o);
    delete kopya.kimlikFoto;
    delete kopya.profilFoto;
    return kopya;
  }));
  const k = Object.assign({}, kuraVerisi);
  if(k.sabahSubeleri) k.sabahSubeleri = hafifSubeler(k.sabahSubeleri);
  if(k.ogleSubeleri) k.ogleSubeleri = hafifSubeler(k.ogleSubeleri);
  if(k.dortYasSubeleri) k.dortYasSubeleri = hafifSubeler(k.dortYasSubeleri);
  return k;
}

/** Kura sonucunu kaydeder (js/kura.js kuraCek() tarafından çağrılır) ve buluta
    senkronizasyonu tetikler. Depolama doluysa sessiz kalmaz: kullanıcıya bildirir
    ve false döner — çağıran taraf (kuraCek) bu durumda animasyonu başlatmaz. */
function kuraKaydet(kuraVerisi){
  STATE.kura = kuraVerisi;
  const hafif = kuraHafifKopya(kuraVerisi);
  const basarili = STORAGE.setItem(LS_KEY_KURA, JSON.stringify(hafif));
  if(!basarili){
    if(typeof toast === 'function') toast('Kura sonucu kaydedilemedi: tarayıcı depolama alanı dolu. Ayarlar → Veri Yönetimi bölümünden yedek alıp eski kayıtları temizleyin ve kurayı tekrar çekin.','err');
    return false;
  }
  idbYaz(LS_KEY_KURA, hafif);
  if(typeof supabaseDegisiklikBildir === 'function') supabaseDegisiklikBildir();
  /* Kura sonucu aidata GÖNDERİLMEZ: şubenin tek sahibi aidat sistemidir,
     şubeleri oradan elle atarsınız. Bkz. js/aidat-koprusu.js */
  return true;
}
/** Kura sonucunu temizler (js/kura.js kuraTemizle() ve js/app.js tumVeriSil() tarafından çağrılır) ve buluta senkronizasyonu tetikler. */
function kuraTemizleKaydet(){
  STATE.kura = null;
  STORAGE.removeItem(LS_KEY_KURA);
  if(typeof supabaseDegisiklikBildir === 'function') supabaseDegisiklikBildir();
}

/* ============================================================
   ŞUBE KURASI — MANUEL KISITLAMA GRUPLARI ("Birlikte" / "Ayrı")
   Kullanıcının Şube Kuraları sayfasından elle oluşturduğu, kura sonucundan
   bağımsız KALICI gruplar (ikizler, kardeşler, ayrılması istenen öğrenciler
   vb.). Şu an yalnızca bu tarayıcıda saklanır (buluta senkronize edilmez);
   js/kura.js içindeki esitDagilimYap() dağıtım sırasında bunları okur.
============================================================ */
/** Kısıtlama gruplarını okur; hiç yoksa boş bir {birlikte, ayri} nesnesi döner. */
function kuraKisitYukle(){
  try{
    const k = JSON.parse(STORAGE.getItem(LS_KEY_KURA_KISIT)) || {};
    if(!Array.isArray(k.birlikte)) k.birlikte = [];
    if(!Array.isArray(k.ayri)) k.ayri = [];
    if(!Array.isArray(k.ata)) k.ata = [];     // {id, ogrenciIdler, grup, subeIndex, ogretmenAdSnapshot}
    if(!Array.isArray(k.haric)) k.haric = []; // {id, ogrenciIdler, grup, subeIndex, ogretmenAdSnapshot}
    return k;
  }catch(e){ return {birlikte:[], ayri:[], ata:[], haric:[]}; }
}
/** Kısıtlama gruplarının tamamını kaydeder. */
function kuraKisitKaydet(k){
  STORAGE.setItem(LS_KEY_KURA_KISIT, JSON.stringify(k));
  idbYaz(LS_KEY_KURA_KISIT, k);
  if(typeof supabaseDegisiklikBildir === 'function') supabaseDegisiklikBildir();
}

/** Şube başına öğretmen adlarını okur; hiç yoksa boş bir {sabah:[], ogle:[], dortyas:[]} nesnesi döner.
    Diziler, ilgili grubun o anki şube sayısı kadar (index=şube sırası) doludur.
    dortyas: 4 Yaş Grubu için ayrı, Sabah/Öğle'den bağımsız öğretmen/şube listesi
    (bkz. js/kura.js kuraCekDortYas() — kendi arasında, kendi öğretmenlerine kura ile dağıtılır). */
function kuraOgretmenYukle(){
  try{
    const o = JSON.parse(STORAGE.getItem(LS_KEY_KURA_OGRETMEN)) || {};
    if(!Array.isArray(o.sabah)) o.sabah = [];
    if(!Array.isArray(o.ogle)) o.ogle = [];
    if(!Array.isArray(o.dortyas)) o.dortyas = [];
    return o;
  }catch(e){ return {sabah:[], ogle:[], dortyas:[]}; }
}
/** Şube başına öğretmen adlarının tamamını kaydeder. */
function kuraOgretmenKaydet(o){
  STORAGE.setItem(LS_KEY_KURA_OGRETMEN, JSON.stringify(o));
  idbYaz(LS_KEY_KURA_OGRETMEN, o);
  if(typeof supabaseDegisiklikBildir === 'function') supabaseDegisiklikBildir();
}

/* ============================================================
   İŞLEM GEÇMİŞİ (AUDIT LOG)
   Önemli işlemler (öğrenci eklendi/silindi/güncellendi, fotoğraf değişti,
   Excel aktarıldı, kura çekildi, ayarlar değiştirildi vb.) burada tarih,
   saat, işlem tipi, kullanıcı ve detay bilgileriyle birlikte saklanır.
   Ayarlar sayfasındaki "İşlem Geçmişi" kartında görüntülenir; ileride ayrı
   bir yönetici ekranında da kullanılabilecek şekilde tasarlanmıştır.
   Depolamanın büyümesini önlemek için en fazla son 500 kayıt tutulur.
============================================================ */
/* ============================================================
   İŞLEM GEÇMİŞİ (AUDIT LOG)
   Önemli işlemler (öğrenci eklendi/silindi/güncellendi, fotoğraf değişti,
   Excel aktarıldı, kura çekildi, ayarlar değiştirildi vb.) burada tarih,
   saat, işlem tipi, kullanıcı ve detay bilgileriyle birlikte saklanır.
   Ayarlar sayfasındaki "İşlem Geçmişi" kartında görüntülenir; ileride ayrı
   bir yönetici ekranında da kullanılabilecek şekilde tasarlanmıştır.
   Depolamanın büyümesini önlemek için en fazla son 500 kayıt tutulur. ============================================================ */
const LOG_MAKS_KAYIT = 500;

/** İşlem geçmişi (audit log) kayıtlarının tamamını okur (en eskiden en yeniye). */
function logListele(){
  try{ return JSON.parse(STORAGE.getItem(LS_KEY_LOG)) || []; }catch(e){ return []; }
}

/**
 * Önemli bir işlemi (öğrenci eklendi/silindi, Excel aktarıldı, ayarlar
 * değiştirildi vb.) işlem geçmişine ekler. Her kayıt; ayrı tarih ve saat
 * alanları, işlem tipi, o anki kullanıcı adı ve serbest metin detay içerir.
 * @param {string} islemTipi - Kısa işlem başlığı (ör. 'Öğrenci silindi').
 * @param {string} [detay] - İşlemle ilgili ayrıntı (ör. öğrenci adı ve T.C.).
 */
/**
 * Önemli bir işlemi (öğrenci eklendi/silindi, Excel aktarıldı, ayarlar
 * değiştirildi vb.) işlem geçmişine ekler. Her kayıt; ayrı tarih ve saat
 * alanları, işlem tipi, o anki kullanıcı adı ve serbest metin detay içerir.
 * @param {string} islemTipi - Kısa işlem başlığı (ör. 'Öğrenci silindi').
 * @param {string} [detay] - İşlemle ilgili ayrıntı (ör. öğrenci adı ve T.C.).
 */
function logKaydet(islemTipi, detay){
  try{
    const gunluk = logListele();
    const simdi = new Date();
    gunluk.push({
      tarih: simdi.toLocaleDateString('tr-TR'),
      saat: simdi.toLocaleTimeString('tr-TR'),
      zamanDamgasi: simdi.toISOString(), // sıralama/filtreleme için makine-okur biçim
      kullanici: (typeof STATE !== 'undefined' && STATE.oturum && STATE.oturum.rol) ? STATE.oturum.rol : '',
      islemTipi,
      detay: detay || ''
    });
    while(gunluk.length > LOG_MAKS_KAYIT) gunluk.shift();
    STORAGE.setItem(LS_KEY_LOG, JSON.stringify(gunluk));
    idbYaz(LS_KEY_LOG, gunluk);
  }catch(e){ hataYonet(e, 'İşlem günlüğüne yazılamadı'); /* log hatası asıl işlemi engellememeli */ }
}

/** İşlem geçmişinin tamamını toptan yazar (tam sistem yedeğinden geri yüklerken kullanılır). */
function logListesiniKaydet(list){
  const gunluk = Array.isArray(list) ? list.slice(-LOG_MAKS_KAYIT) : [];
  STORAGE.setItem(LS_KEY_LOG, JSON.stringify(gunluk));
  idbYaz(LS_KEY_LOG, gunluk);
}

/* ============================================================
   OTOMATİK YEDEKLEME
   Veriler zaten her değişiklikte senkron biçimde localStorage'a yazılır
   (asıl kaynak budur). Buna ek bir güvenlik katmanı olarak, belirli
   aralıklarla (varsayılan: 5 dakika) ve sekme kapanmadan hemen önce,
   ayarlar+öğrenciler+silinen kayıtların tek bir JSON anlık görüntüsü
   ayrıca saklanır. Beklenmedik bir sorun olursa Ayarlar sayfasından bu
   yedekten geri yüklenebilir.
============================================================ */
/* ============================================================
   OTOMATİK YEDEKLEME
   Veriler zaten her değişiklikte senkron biçimde localStorage'a yazılır
   (asıl kaynak budur). Buna ek bir güvenlik katmanı olarak, belirli
   aralıklarla (varsayılan: 5 dakika) ve sekme kapanmadan hemen önce,
   ayarlar+öğrenciler+silinen kayıtların tek bir JSON anlık görüntüsü
   ayrıca saklanır. Beklenmedik bir sorun olursa Ayarlar sayfasından bu
   yedekten geri yüklenebilir.
============================================================ */
const OTOMATIK_YEDEK_ARALIK_MS = 5*60*1000;

// 5 dakika
function otomatikYedekAl(){
  try{
    // Fotoğraflar burada da (öğrenci verisinin ana kopyasında olduğu gibi)
    // ÇIKARILIR — onlar zaten öğrenci id'sine bağlı olarak IndexedDB'de ayrıca
    // saklanıyor (bkz. fotografGuncelle), bu yedeğe ayrıca gerek yok ve dahil
    // etmek quota sorununu geri getirirdi.
    const ogrencilerHafif = OGRENCILER.map(o=>{
      if(!o.kimlikFoto && !o.profilFoto) return o;
      const kopya = Object.assign({}, o);
      delete kopya.kimlikFoto;
      delete kopya.profilFoto;
      return kopya;
    });
    const yedek = {
      tarih: new Date().toISOString(),
      ayar: AYAR, ogrenciler: ogrencilerHafif, silinen: silinenleriYukle()
    };
    STORAGE.setItem(LS_KEY_YEDEK, JSON.stringify(yedek));
    idbYaz(LS_KEY_YEDEK, yedek);
    otomatikYedekBilgisiGuncelle();
  }catch(e){ /* yedekleme başarısız olsa da uygulamanın çalışmaya devam etmesi önceliklidir */ }
}

function otomatikYedekOku(){
  try{ return JSON.parse(STORAGE.getItem(LS_KEY_YEDEK)); }catch(e){ return null; }
}

function otomatikYedekBilgisiGuncelle(){
  const el = document.getElementById('ayarSonYedekZamani');
  if(!el) return;
  const yedek = otomatikYedekOku();
  el.textContent = yedek ? new Date(yedek.tarih).toLocaleString('tr-TR') : 'Henüz yedek alınmadı';
}

function otomatikYedekGeriYukle(){
  const yedek = otomatikYedekOku();
  if(!yedek){ toast('Henüz bir otomatik yedek bulunmuyor.','err'); return; }
  if(!confirm('En son otomatik yedek ('+new Date(yedek.tarih).toLocaleString('tr-TR')+') geri yüklenecek. Bu andaki veriler bu yedeğin üzerine yazılacak. Devam edilsin mi?')) return;
  if(yedek.ayar) AYAR = yedek.ayar;
  if(yedek.ogrenciler) OGRENCILER = yedek.ogrenciler;
  ayarlariKaydet(AYAR); ogrencileriKaydet(OGRENCILER);
  if(typeof fotograflariHazirla === 'function') fotograflariHazirla(OGRENCILER);
  if(yedek.silinen) silinenleriKaydet(yedek.silinen);
  logKaydet('Yedekten geri yüklendi', new Date(yedek.tarih).toLocaleString('tr-TR')+' tarihli otomatik yedek kullanıcı tarafından geri yüklendi.');
  toast('Otomatik yedek geri yüklendi.');
  girisSonrasiHazirla();
}

setInterval(otomatikYedekAl, OTOMATIK_YEDEK_ARALIK_MS);
window.addEventListener('beforeunload', otomatikYedekAl); // sekme kapanmadan hemen önce son bir yedek daha alınır
