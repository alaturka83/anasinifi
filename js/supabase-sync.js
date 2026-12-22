/* ============================================================
   SUPABASE OTOMATİK SENKRONİZASYON
   ------------------------------------------------------------
   SUPABASE_URL / SUPABASE_ANON_KEY aşağıda doldurulmadığı sürece bu dosya
   tamamen etkisizdir; uygulama her zamanki gibi yalnızca bu tarayıcıda
   (localStorage) çalışmaya devam eder. Doldurulduğunda ise otomatik olarak:

   - Girişte buluttaki en güncel veriyi çekip yerel veriyle eşitler,
   - Her kayıt işleminden (öğrenci ekle/sil/güncelle, ayar değiştir, vb.)
     kısa bir süre sonra değişikliği otomatik olarak buluta gönderir,
   - Uygulama açıkken ~20 saniyede bir ve pencereye her geri dönüldüğünde
     buluttaki değişiklikleri kontrol edip varsa ekranı günceller.

   Bu sayede farklı bilgisayar/tarayıcılardan girildiğinde EK BİR TIKLAMAYA
   GEREK KALMADAN kayıtlar otomatik olarak senkronize görünür.

   Kurulum adımları için BULUT_SURUMU_KURULUM.md dosyasına bakın.
============================================================ */

const SUPABASE_URL = 'https://gxoxuycarjndgfahmldu.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd4b3h1eWNhcmpuZGdmYWhtbGR1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQwMjU3NDcsImV4cCI6MjA5OTYwMTc0N30.h9K8og-YxygaToujdNSQ-L3tnemN3vICbrDod1AKEyk';

const LS_KEY_SENKRON = 'oks_senkron_zaman_v1';           // buluttan en son bildiğimiz "son_degisiklik" zaman damgası
const LS_KEY_LOG_WATERMARK = 'oks_senkron_log_wm_v1';    // en son buluta gönderilen log kaydının zaman damgası
const LS_KEY_TEL_ANLIK    = 'oks_senkron_tel_anlik_v1';  // en son senkronda bilinen {ogrenciId: telefon} eşlemesi

let SUPA = null;
let SON_PUSH_ZAMANI = 0;          // Date.now() — kendi push'umuzun hemen ardından gelen yoklamada gereksiz tekrar pull yapmamak için
let SUPABASE_PUSH_TIMER = null;
let SENKRON_ZAMANLAYICI = null;
let SENKRON_FOCUS_DINLEYICI = null;

/* ============================================================
   SUPABASE AUTH — GİRİŞ/ÇIKIŞ
   Uygulamanın iki paylaşımlı rolü (Yönetici/Kullanıcı), Supabase
   Authentication'da önceden oluşturulmuş sabit birer hesaba eşlenir.
   Böylece "kim okuyup yazabilir" kararı artık anon anahtarına değil,
   gerçek bir oturum açma işlemine (auth.uid()) dayandırılabilir.
   Bu eşleme yalnızca YEREL bir sözleşmedir; Supabase tarafında bu
   e-postalarla ayrıca kullanıcı oluşturulmuş olması gerekir.
============================================================ */
const SUPABASE_ROL_EPOSTA = {
  'Yönetici': 'yalcinisa@hotmail.com',
  'Kullanıcı': 'kullanici@hotmail.com'
};

/**
 * Verilen rol ve şifreyle Supabase Auth üzerinden oturum açmayı dener.
 * @returns {Promise<{basarili:boolean, yapilandirilmadi?:boolean, hata?:string}>}
 */
async function supabaseGirisYap(rol, sifre){
  const supa = supaBaglantiAl();
  if(!supa) return { basarili:false, yapilandirilmadi:true };
  const eposta = SUPABASE_ROL_EPOSTA[rol];
  if(!eposta) return { basarili:false, hata:'Bu rol için tanımlı bir bulut hesabı yok.' };
  try{
    const { data, error } = await supa.auth.signInWithPassword({ email: eposta, password: sifre });
    if(error) return { basarili:false, hata:error.message };
    return { basarili:true, data };
  }catch(e){ return { basarili:false, hata:(e && e.message) || 'Bilinmeyen hata' }; }
}

/** Supabase Auth oturumunu kapatır (yerel çıkışla birlikte çağrılır; hata sessizce yutulur). */
async function supabaseCikisYap(){
  const supa = supaBaglantiAl();
  if(!supa) return;
  try{ await supa.auth.signOut(); }catch(e){ /* sessizce geç */ }
}

/**
 * Şu an oturumu açık olan hesabın KENDİ Supabase Auth şifresini günceller.
 * Supabase, bir kullanıcının yalnızca kendi şifresini değiştirmesine izin
 * verir — başka bir hesabın şifresini istemci taraflı değiştirmek (admin
 * yetkisi/service_role anahtarı gerektirir) güvenlik nedeniyle mümkün
 * değildir ve buraya bilerek eklenmemiştir.
 * @returns {Promise<{basarili:boolean, yapilandirilmadi?:boolean, hata?:string}>}
 */
async function supabaseSifreGuncelle(yeniSifre){
  const supa = supaBaglantiAl();
  if(!supa) return { basarili:false, yapilandirilmadi:true };
  try{
    const { error } = await supa.auth.updateUser({ password: yeniSifre });
    if(error) return { basarili:false, hata:error.message };
    return { basarili:true };
  }catch(e){ return { basarili:false, hata:(e && e.message) || 'Bilinmeyen hata' }; }
}

function supaBaglantiAl(){
  if(SUPA) return SUPA;
  if(typeof window.supabase === 'undefined') return null;
  if(SUPABASE_URL.includes('YOUR-PROJECT') || SUPABASE_ANON_KEY.includes('YOUR-ANON-KEY')) return null;
  try{ SUPA = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY); }catch(e){ return null; }
  return SUPA;
}
/** Bulut senkronizasyonu yapılandırılmış ve kullanılabilir mi? */
function supabaseAktifMi(){ return !!supaBaglantiAl(); }

/** Ayarlar → Veri Yönetimi kartındaki durum satırını günceller (eleman yoksa sessizce atlar). */
function senkronDurumGoster(durum, ekMesaj){
  const el = document.getElementById('bulutSenkronDurum');
  if(!el) return;
  const simdi = new Date().toLocaleTimeString('tr-TR');
  if(durum==='yukleniyor'){ el.textContent = '☁️ Senkronize ediliyor…'; el.style.color = 'var(--muted)'; }
  else if(durum==='ok'){ el.textContent = '☁️ Bulut senkronizasyonu aktif · son kontrol: '+simdi; el.style.color = 'var(--gold)'; }
  else if(durum==='err'){ el.textContent = '⚠️ Bulut senkronizasyonunda hata'+(ekMesaj?': '+ekMesaj:'')+' · '+simdi; el.style.color = '#B3382C'; }
  else { el.textContent = 'Bulut senkronizasyonu yapılandırılmadı (bu tarayıcıda yerel olarak çalışıyor).'; el.style.color = 'var(--muted)'; }
}

/* ============================================================
   PUSH (yerelden buluta gönderme)
   Bir Supabase tablosunun içeriğini, verilen yerel dizi ile BİREBİR
   eşitler: yerelde artık bulunmayan satırları buluttan siler, mevcut
   olanları upsert eder. Bu sayede öğrenci silme/kalıcı silme gibi
   işlemler de doğru şekilde buluta yansır (yalnızca upsert yapan bir
   senkronizasyon, silinen kayıtları buluta "hayalet" olarak bırakır ve
   sonraki pull'da geri getirirdi).
============================================================ */
/* ============================================================
   TELEFON ÇAKIŞMA KORUMASI (üç yönlü birleştirme)
   ------------------------------------------------------------
   Buluttaki öğrenci kayıtlarını bu uygulamanın dışından
   değiştirebilen tek taraf öğretmen sayfasıdır ve yalnızca TEK
   alanı değiştirir: telefon. Gönderim (push) ise bütün tabloyu
   yerel hâliyle üzerine yazar. Bu yüzden uzun süre kapalı kalmış
   bir cihaz açılıp herhangi bir kayıt yaptığında, öğretmenin bu
   arada güncellediği numara eski hâline dönebiliyordu.

   Çözüm: her başarılı senkronizasyonda {id: telefon} eşlemesi
   "son bilinen hâl" olarak saklanır. Gönderimden hemen önce
   buluttaki güncel telefonlar okunur ve üç değer karşılaştırılır:

     bulut ≠ son bilinen  →  numarayı BAŞKASI değiştirmiş
     yerel = son bilinen  →  numaraya BİZ dokunmamışız
   Bu iki koşul birlikte sağlanıyorsa buluttaki numara yerele
   alınır ve öyle gönderilir. İkisi de değişmişse (aynı anda hem
   öğretmen hem yönetici düzenlemişse) yerel kayıt kazanır ve
   durum konsola yazılır.
============================================================ */
function telAnlikOku(){
  try{ return JSON.parse(STORAGE.getItem(LS_KEY_TEL_ANLIK)) || {}; }catch(e){ return {}; }
}
function telAnlikYaz(list){
  try{
    const harita = {};
    (list||[]).forEach(o=>{ if(o && o.id) harita[o.id] = o.telefon || ''; });
    STORAGE.setItem(LS_KEY_TEL_ANLIK, JSON.stringify(harita));
  }catch(e){}
}

/**
 * Gönderim öncesi telefon birleştirmesi. Yereldeki OGRENCILER dizisini
 * yerinde günceller; kaç numaranın buluttan alındığını döndürür.
 */
async function telefonlariBirlestir(supa){
  if(!Array.isArray(OGRENCILER) || !OGRENCILER.length) return 0;
  const { data, error } = await supa.from('ogrenciler').select('id, telefon');
  if(error) throw new Error('[ogrenciler telefon okuma] '+error.message);
  const bulut = {};
  (data||[]).forEach(r=>{ bulut[r.id] = r.telefon || ''; });

  const anlik = telAnlikOku();
  let alinan = 0;
  OGRENCILER.forEach(o=>{
    if(!o || !o.id || !(o.id in bulut)) return;
    const bulutTel = bulut[o.id];
    const eskiTel  = anlik[o.id];
    if(eskiTel === undefined) return;              // bu kayıt için karşılaştırma noktamız yok
    const yerelTel = o.telefon || '';
    if(bulutTel === eskiTel) return;               // bulutta değişiklik yok
    if(yerelTel === eskiTel){                      // biz dokunmamışız → buluttaki kazanır
      o.telefon = bulutTel;
      alinan++;
    } else {
      console.warn('Telefon çakışması (yerel kayıt korundu):', o.adSoyad, {yerel:yerelTel, bulut:bulutTel, sonBilinen:eskiTel});
    }
  });
  if(alinan) ogrencileriYerelYaz(OGRENCILER);
  return alinan;
}

async function tabloyuTamEsitle(supa, tablo, yerelSatirlar){
  const yerelIdler = new Set(yerelSatirlar.map(r=>r.id));
  const { data: mevcutlar, error: okumaHata } = await supa.from(tablo).select('id');
  if(okumaHata) throw new Error('['+tablo+' okuma] '+okumaHata.message);
  if(mevcutlar && mevcutlar.length){
    const silinecekIdler = mevcutlar.map(r=>r.id).filter(id=>!yerelIdler.has(id));
    if(silinecekIdler.length){
      const { error: silmeHata } = await supa.from(tablo).delete().in('id', silinecekIdler);
      if(silmeHata) throw new Error('['+tablo+' silme] '+silmeHata.message);
    }
  }
  if(yerelSatirlar.length){
    /* Fotoğraflar (base64) satırları büyüttüğü için tüm liste tek istekte
       gönderilirse istek boyut sınırına takılabilir. 25'erlik gruplara
       bölerek gönderiyoruz; hata olursa hangi grupta olduğu da anlaşılır. */
    const GRUP = 25;
    for(let i = 0; i < yerelSatirlar.length; i += GRUP){
      const dilim = yerelSatirlar.slice(i, i + GRUP);
      const { error: yazmaHata } = await supa.from(tablo).upsert(dilim);
      if(yazmaHata) throw new Error('['+tablo+' yazma '+(i+1)+'-'+(i+dilim.length)+'] '+yazmaHata.message);
    }
  }
}

/** Tüm yerel veriyi (ayarlar, öğrenciler, silinenler, yeni log kayıtları) buluta gönderir. */
/** js/storage.js'teki ogrencileriKaydet() ile aynı ayrıştırma mantığını
    (fotoğrafları localStorage'dan çıkarıp IndexedDB'ye yazma) uygular, ancak
    supabaseDegisiklikBildir()'i TEKRAR tetiklemez — zaten senkronizasyon
    akışının içindeyken (push/pull) kullanılır, sonsuz döngü olmaz. */
function ogrencileriYerelYaz(list){
  const hafifListe = list.map(o=>{
    if(!o.kimlikFoto && !o.profilFoto) return o;
    const kopya = Object.assign({}, o);
    delete kopya.kimlikFoto;
    delete kopya.profilFoto;
    return kopya;
  });
  STORAGE.setItem(LS_KEY_STU, JSON.stringify(hafifListe));
  if(typeof idbYaz === 'function') idbYaz(LS_KEY_STU, hafifListe);
  if(typeof fotografGuncelle === 'function'){
    list.forEach(o=>{
      /* GÜVENLİK FRENİ — buluttan gelen BOŞ fotoğraf, cihazdaki fotoğrafı SİLMEZ.
         Fotoğraflar IndexedDB'de tutulur ve buluta ancak bir gönderim (push)
         sırasında yazılır. Bulut kaydında fotoğraf henüz yoksa (ör. kayıtlar
         buluta fotoğrafsız yazılmışsa), eski davranış her indirmede cihazdaki
         fotoğrafı siliyordu. Artık yalnızca DOLU gelen fotoğraf yazılır.
         Not: Bir fotoğrafı kaldırma işlemi, kaldırmanın yapıldığı cihazda
         zaten uygulanır; diğer cihazlarda ilk açılışta eski fotoğraf
         görünebilir, bir sonraki fotoğraf güncellemesinde düzelir. */
      if(o.kimlikFoto) fotografGuncelle(o.id, 'kimlik', o.kimlikFoto);
      if(o.profilFoto) fotografGuncelle(o.id, 'profil', o.profilFoto);
    });
  }
}

async function supabaseTumVeriyiGonder(){
  const supa = supaBaglantiAl();
  if(!supa) return false;
  try{
    // Eski biçimde (uuid olmayan) id'si kalan kayıtlar varsa (önceki sürümden
    // yükseltilen kurulumlar) kalıcı olarak yeni bir UUID atanır; bu yalnızca
    // bir kez olur, sonrasında tüm id'ler zaten UUID formatındadır.
    const uuidRx = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    let idDegisti = false;
    OGRENCILER.forEach(o=>{ if(!uuidRx.test(o.id)){ o.id = uuidUret(); idDegisti = true; } });
    const silinenler = silinenleriYukle();
    silinenler.forEach(o=>{ if(!uuidRx.test(o.id)){ o.id = uuidUret(); idDegisti = true; } });
    if(idDegisti){ ogrencileriYerelYaz(OGRENCILER); STORAGE.setItem(LS_KEY_DEL, JSON.stringify(silinenler)); }

    senkronDurumGoster('yukleniyor');

    /* GÜVENLİK FRENİ (gönderme yönü) — bu cihazda hiç öğrenci yokken bulutta
       kayıt varsa gönderim İPTAL edilir. Aksi hâlde boş açılmış bir tarayıcı
       (henüz indirme yapılmamış, veri sıfırlanmış ya da yeni bir cihaz) tek bir
       kayıt işlemiyle buluttaki tüm kayıtları silebilir: tabloyuTamEsitle,
       yerelde olmayan satırları buluttan siler. Gerçekten hepsini silmek
       isteyen kullanıcı bunu uygulamadan (Tüm Verileri Sıfırla) yapar; orası
       zaten çift onaylıdır ve o akış bu frene takılmaz çünkü silme işlemi
       buluta ayrıca yansıtılır. */
    if(!Array.isArray(OGRENCILER) || OGRENCILER.length === 0){
      const { count: bulutSayisi } = await supa.from('ogrenciler').select('id', {count:'exact', head:true});
      if(bulutSayisi && bulutSayisi > 0){
        console.warn('Buluta gönderme durduruldu: bu cihazda hiç kayıt yok ama bulutta '
          + bulutSayisi + ' kayıt var. Bulut verisi korundu.');
        senkronDurumGoster('err', 'bu cihaz boş göründüğü için gönderim durduruldu, bulut verisi korundu');
        if(typeof toast === 'function') toast('Bu cihazda kayıt yok ama bulutta '+bulutSayisi+' kayıt var. Bulut korundu — sayfayı yenileyip verilerin inmesini bekleyin.','err');
        return false;
      }
    }

    /* Gönderimden önce telefon birleştirmesi: öğretmen sayfasından yapılan
       güncellemeler bu cihazın eski verisiyle ezilmesin (bkz. telefonlariBirlestir). */
    try{
      const alinan = await telefonlariBirlestir(supa);
      if(alinan) console.info('Öğretmen sayfasından gelen '+alinan+' telefon güncellemesi korundu.');
    }catch(e){ console.warn('Telefon birleştirmesi yapılamadı, gönderime devam ediliyor:', e.message||e); }

    const a = AYAR;
    const { error: ayarHata } = await supa.from('ayarlar').upsert({
      id: 1, kurum_adi: a.kurumAdi, egitim_yili: a.egitimYili||'', logo: a.logo||'', kurum_foto: a.kurumFoto||'', sosyal_qr: a.sosyalQR||'',
      adres: a.adres||'', telefon: a.telefon||'', veli_mesaji: a.veliMesaji||'',
      kontenjan_sabah: a.kontenjanSabah||0, kontenjan_ogle: a.kontenjanOgle||0, kontenjan_dort_yas: a.kontenjanDortYas||0,
      okul_baslama_tarihi: a.okulBaslamaTarihi || null
      // sifre_yonetici / sifre_kullanici KASITLI OLARAK gönderilmiyor: gerçek kimlik
      // doğrulama artık Supabase Auth'ta (şifreler orada güvenli biçimde hash'lenir).
      // Bu alanları buradan senkronize etmek, Kullanıcı rolünün Yönetici'nin (ve
      // tersinin) düz metin şifresini bu tablodan okumasına izin verirdi.
    });
    if(ayarHata) throw new Error('[ayarlar yazma] '+ayarHata.message);

    const ogrenciSatirlari = OGRENCILER.map(o=>({
      id:o.id, tc:o.tc, ad_soyad:o.adSoyad, dogum_tarihi:o.dogumTarihi||null, grup:o.grup||null, cinsiyet:o.cinsiyet||null,
      telefon:o.telefon, baba_adi:o.babaAdi, baba_meslek:o.babaMeslek, anne_adi:o.anneAdi,
      anne_meslek:o.anneMeslek, ozel_durum:o.ozelDurum, ozel_not:o.ozelNot||'', uyruk:o.uyruk, yedek:!!o.yedek,
      dort_yas:!!o.dortYas,
      sinif:o.sinif||null, sinif_ogretmeni:o.sinifOgretmeni||null, okul_no:o.okulNo||null,
      kimlik_foto:o.kimlikFoto||'', profil_foto:o.profilFoto||'', evrak_teslim:!!o.evrakTeslim,
      aidat_yatir:!!o.aidatYatir, kayit_tarihi:o.kayitTarihi, ekleyen_rol:o.ekleyenRol||''
    }));
    await tabloyuTamEsitle(supa, 'ogrenciler', ogrenciSatirlari);

    const silinenSatirlari = silinenler.map(o=>({ id:o.id, ogrenci_verisi:o, silinme_tarihi:o.silinmeTarihi||new Date().toISOString() }));
    await tabloyuTamEsitle(supa, 'silinen_ogrenciler', silinenSatirlari);

    const { error: kuraHata } = await supa.from('kura_sonucu').upsert({id:1, veri: (typeof kuraHafifKopya === 'function' ? kuraHafifKopya(STATE.kura) : STATE.kura) || null});
    if(kuraHata) throw new Error('[kura_sonucu yazma] '+kuraHata.message);

    const { error: kisitHata } = await supa.from('kura_kisitlamalar').upsert({id:1, veri: kuraKisitYukle()});
    if(kisitHata) throw new Error('[kura_kisitlamalar yazma] '+kisitHata.message);

    const { error: ogretmenHata } = await supa.from('kura_ogretmenler').upsert({id:1, veri: kuraOgretmenYukle()});
    if(ogretmenHata) throw new Error('[kura_ogretmenler yazma] '+ogretmenHata.message);

    // Yalnızca son push'tan sonra eklenen log kayıtları gönderilir (mükerrer satır oluşmasın)
    const watermark = STORAGE.getItem(LS_KEY_LOG_WATERMARK) || '';
    const gunluk = logListele().filter(k => (k.zamanDamgasi||'') > watermark);
    if(gunluk.length){
      const logSatirlari = gunluk.map(k=>({ kullanici_rol:k.kullanici, islem_tipi:k.islemTipi, detay:k.detay, zaman_damgasi:k.zamanDamgasi }));
      const { error: logHata } = await supa.from('islem_gecmisi').insert(logSatirlari);
      if(logHata) throw new Error('[islem_gecmisi yazma] '+logHata.message);
      const enYeni = gunluk.reduce((maks,k)=> k.zamanDamgasi>maks?k.zamanDamgasi:maks, watermark);
      STORAGE.setItem(LS_KEY_LOG_WATERMARK, enYeni);
    }

    const simdiIso = new Date().toISOString();
    const { error: metaHata } = await supa.from('senkron_meta').upsert({id:1, son_degisiklik:simdiIso});
    if(metaHata) throw new Error('[senkron_meta yazma] '+metaHata.message);
    STORAGE.setItem(LS_KEY_SENKRON, simdiIso);
    telAnlikYaz(OGRENCILER);
    SON_PUSH_ZAMANI = Date.now();
    senkronDurumGoster('ok');
    return true;
  }catch(e){
    console.error('Bulut senkron push hatası:', e);
    senkronDurumGoster('err', e.message);
    return false;
  }
}

/** Kayıt işlemlerinden (js/storage.js) sonra çağrılır; art arda gelen birden
    çok kaydı tek bir push'ta toplamak için kısa bir gecikmeyle (debounce)
    tetiklenir. Supabase yapılandırılmadıysa tamamen etkisizdir. */
function supabaseDegisiklikBildir(){
  if(!supabaseAktifMi()) return;
  clearTimeout(SUPABASE_PUSH_TIMER);
  SUPABASE_PUSH_TIMER = setTimeout(supabaseTumVeriyiGonder, 500);
}

/* ============================================================
   PULL (buluttan yerele indirme)
============================================================ */
/**
 * Buluttaki verinin bizim bildiğimizden daha yeni olup olmadığını kontrol
 * eder; yeniyse indirip yerel veriyi (localStorage) günceller.
 * @param {boolean} sessiz - true ise onay istemez, toast göstermez (otomatik çağrılar için).
 * @returns {Promise<boolean>} Veri gerçekten güncellendiyse true.
 */
async function supabaseTumVeriyiIndir(sessiz){
  const supa = supaBaglantiAl();
  if(!supa) return false;
  /* Yedekten geri yükleme sürerken indirme YAPILMAZ (bkz. js/app.js
     içindeki YEDEK_GERI_YUKLENIYOR açıklaması): aksi hâlde bulut, henüz
     buluta yazılmamış olan yeni geri yüklenmiş verinin üzerine yazar. */
  if(typeof YEDEK_GERI_YUKLENIYOR !== 'undefined' && YEDEK_GERI_YUKLENIYOR) return false;
  try{
    const { data: metaSatiri, error: metaOkumaHata } = await supa.from('senkron_meta').select('son_degisiklik').eq('id',1).maybeSingle();
    if(metaOkumaHata) throw new Error('[senkron_meta okuma] '+metaOkumaHata.message);
    const cloudZaman = metaSatiri && metaSatiri.son_degisiklik ? metaSatiri.son_degisiklik : null;
    const yerelBilinenZaman = STORAGE.getItem(LS_KEY_SENKRON) || '';
    if(!cloudZaman || cloudZaman <= yerelBilinenZaman){
      if(!sessiz) toast('Zaten güncel — buluttan indirilecek yeni bir değişiklik yok.');
      return false;
    }

    /* KURUM GÖRSELLERİ ARTIK HER SEFERİNDE İNMİYOR
       logo + kurum fotoğrafı + sosyal QR birlikte ~483 kB tutuyor ve yılda
       bir değişiyor; oysa her senkronizasyonda yeniden iniyordu. Artık
       yalnızca gorsel_hash (32 karakter) okunuyor, görseller ancak özet
       değiştiğinde bir kez indiriliyor.
       Kurulum: supabase/supabase-gorsel-hash.sql */
    const AYAR_SUTUNLARI = 'id, kurum_adi, egitim_yili, adres, telefon, veli_mesaji, '
      + 'kontenjan_sabah, kontenjan_ogle, kontenjan_dort_yas, okul_baslama_tarihi';
    let gorselHashVar = true;
    let { data: ayarSatiri, error: ayarOkumaHata } =
      await supa.from('ayarlar').select(AYAR_SUTUNLARI + ', gorsel_hash').eq('id',1).maybeSingle();
    if(ayarOkumaHata && /gorsel_hash/i.test(ayarOkumaHata.message||'')){
      gorselHashVar = false;   // SQL henüz çalıştırılmamış: eski yola dön
      const eski = await supa.from('ayarlar').select('*').eq('id',1).maybeSingle();
      ayarSatiri = eski.data; ayarOkumaHata = eski.error;
    }
    if(ayarOkumaHata) throw new Error('[ayarlar okuma] '+ayarOkumaHata.message);
    if(ayarSatiri){
      AYAR.kurumAdi = ayarSatiri.kurum_adi || AYAR.kurumAdi; AYAR.egitimYili = ayarSatiri.egitim_yili||'';
      if(!gorselHashVar){
        AYAR.logo = ayarSatiri.logo||''; AYAR.kurumFoto = ayarSatiri.kurum_foto||''; AYAR.sosyalQR = ayarSatiri.sosyal_qr||'';
      }else if((ayarSatiri.gorsel_hash||'') !== (AYAR.gorselHash||'')){
        const { data: gorselSatiri, error: gorselHata } =
          await supa.from('ayarlar').select('logo, kurum_foto, sosyal_qr').eq('id',1).maybeSingle();
        if(gorselHata) throw new Error('[kurum görselleri okuma] '+gorselHata.message);
        if(gorselSatiri){
          AYAR.logo = gorselSatiri.logo||''; AYAR.kurumFoto = gorselSatiri.kurum_foto||''; AYAR.sosyalQR = gorselSatiri.sosyal_qr||'';
        }
        AYAR.gorselHash = ayarSatiri.gorsel_hash||'';
      }
      AYAR.adres = ayarSatiri.adres||''; AYAR.telefon = ayarSatiri.telefon||''; AYAR.veliMesaji = ayarSatiri.veli_mesaji||'';
      AYAR.kontenjanSabah = ayarSatiri.kontenjan_sabah||0; AYAR.kontenjanOgle = ayarSatiri.kontenjan_ogle||0;
      AYAR.kontenjanDortYas = ayarSatiri.kontenjan_dort_yas||0;
      AYAR.okulBaslamaTarihi = ayarSatiri.okul_baslama_tarihi||'';
      // sifreYonetici / sifreKullanici artık buluttan çekilmiyor (bkz. supabaseTumVeriyiGonder
      // içindeki not) — her cihazın yerel şifresi, yalnızca Supabase'e ulaşılamadığında
      // kullanılan çevrimdışı yedek olarak kendi haline bırakılır.
      STORAGE.setItem(LS_KEY_SET, JSON.stringify(AYAR)); // doğrudan yazılır — ayarlariKaydet() çağrılmaz (yoksa yeniden push tetiklenir)
    }

    /* FOTOĞRAFLAR ARTIK HER SEFERİNDE İNMİYOR
       Eskiden select('*') ile kimlik_foto ve profil_foto sütunları da,
       bütün öğrenciler için, her senkronizasyonda iniyordu. Artık önce
       fotoğrafsız satırlar + foto_hash okunuyor; fotoğrafı gerçekten
       değişmiş öğrenciler için ayrı ve küçük bir sorgu yapılıyor.
       Değişmeyenlerin fotoğrafı bu cihazdaki kopyadan alınır. */
    const OGRENCI_SUTUNLARI = 'id, tc, ad_soyad, dogum_tarihi, grup, cinsiyet, telefon, '
      + 'baba_adi, baba_meslek, anne_adi, anne_meslek, ozel_durum, ozel_not, uyruk, dort_yas, '
      + 'sinif, sinif_ogretmeni, okul_no, yedek, evrak_teslim, aidat_yatir, kayit_tarihi, ekleyen_rol';
    let fotoHashVar = true;
    let { data: ogrenciSatirlari, error: ogrenciOkumaHata } =
      await supa.from('ogrenciler').select(OGRENCI_SUTUNLARI + ', foto_hash');
    if(ogrenciOkumaHata && /foto_hash/i.test(ogrenciOkumaHata.message||'')){
      fotoHashVar = false;   // SQL henüz çalıştırılmamış: eski yola dön
      const eski = await supa.from('ogrenciler').select('*');
      ogrenciSatirlari = eski.data; ogrenciOkumaHata = eski.error;
    }
    if(ogrenciOkumaHata) throw new Error('[ogrenciler okuma] '+ogrenciOkumaHata.message);

    /* GÜVENLİK FRENİ — bulut boş, yerel dolu ise otomatik indirme İPTAL edilir.
       Bu durum neredeyse her zaman bir kaza belirtisidir (yanlışlıkla sıfırlama,
       yarım kalmış bir gönderim, başka bir cihazdaki hata). Otomatik indirmenin
       bu hâli yerele yazması, elde kalan son sağlam kopyayı da yok eder.
       Öğrencileri gerçekten silmek isteyen kullanıcı bunu Ayarlar >
       "Şimdi Senkronize Et" ile (sessiz=false) bilinçli olarak yapabilir. */
    if(sessiz && Array.isArray(ogrenciSatirlari) && ogrenciSatirlari.length === 0
       && Array.isArray(OGRENCILER) && OGRENCILER.length > 0){
      console.warn('Bulut senkronizasyonu durduruldu: bulutta hiç öğrenci yok, bu cihazda '
        + OGRENCILER.length + ' kayıt var. Yerel veriler korundu.');
      senkronDurumGoster('err', 'bulut boş göründüğü için indirme durduruldu, yerel veriler korundu');
      if(typeof toast === 'function') toast('Bulutta kayıt görünmüyor; bu cihazdaki '+OGRENCILER.length+' kayıt korundu. Doğruysa Ayarlar > “Şimdi Senkronize Et” ile buluta yazın.','err');
      return false;
    }

    if(ogrenciSatirlari){
      /* Bu cihazda hâlihazırda duran fotoğrafları kimliğe göre indeksle. */
      const yerelFoto = {};
      (Array.isArray(OGRENCILER) ? OGRENCILER : []).forEach(o=>{
        yerelFoto[o.id] = { kimlik:o.kimlikFoto||'', profil:o.profilFoto||'', hash:o.fotoHash||'' };
      });

      /* Yalnızca yeni ya da fotoğrafı değişmiş öğrenciler indirilecek. */
      const inecek = [];
      if(fotoHashVar){
        ogrenciSatirlari.forEach(o=>{
          const h = o.foto_hash || '';
          if(!h) return;                                  // bulutta fotoğraf yok
          const y = yerelFoto[o.id];
          if(!y || y.hash !== h) inecek.push(o.id);
        });
      }

      const yeniFoto = {};
      for(let i=0; i<inecek.length; i+=100){              // 100'erlik paketler
        const parca = inecek.slice(i, i+100);
        const { data: fotoSatirlari, error: fotoHata } = await supa.from('ogrenciler')
          .select('id, kimlik_foto, profil_foto').in('id', parca);
        if(fotoHata) throw new Error('[fotoğraf okuma] '+fotoHata.message);
        (fotoSatirlari||[]).forEach(f=>{ yeniFoto[f.id] = f; });
      }
      if(inecek.length) console.info('Bulut senkron: '+inecek.length+' öğrencinin fotoğrafı yenilendi, '
        + (ogrenciSatirlari.length - inecek.length) + ' fotoğraf yeniden indirilmedi.');

      OGRENCILER = ogrenciSatirlari.map((o,i)=>{
        const y = yerelFoto[o.id] || {};
        const taze = yeniFoto[o.id];
        const h = fotoHashVar ? (o.foto_hash||'') : '';
        let kimlikFoto, profilFoto;
        if(!fotoHashVar){ kimlikFoto = o.kimlik_foto||''; profilFoto = o.profil_foto||''; }
        else if(taze){    kimlikFoto = taze.kimlik_foto||''; profilFoto = taze.profil_foto||''; }
        else if(!h){      kimlikFoto = ''; profilFoto = ''; }   // bulutta silinmiş
        else {            kimlikFoto = y.kimlik||''; profilFoto = y.profil||''; }
        return {
          id:o.id, sira:i+1, tc:o.tc, adSoyad:o.ad_soyad, dogumTarihi:o.dogum_tarihi, grup:o.grup,
          cinsiyet:o.cinsiyet, telefon:o.telefon, babaAdi:o.baba_adi, babaMeslek:o.baba_meslek,
          anneAdi:o.anne_adi, anneMeslek:o.anne_meslek, ozelDurum:o.ozel_durum, ozelNot:o.ozel_not||'', uyruk:o.uyruk,
          dortYas:!!o.dort_yas,
          sinif:o.sinif||'', sinifOgretmeni:o.sinif_ogretmeni||'', okulNo:o.okul_no||'',
          yedek:o.yedek, kimlikFoto:kimlikFoto, profilFoto:profilFoto, fotoHash:h,
          evrakTeslim:o.evrak_teslim, aidatYatir:o.aidat_yatir, kayitTarihi:o.kayit_tarihi, ekleyenRol:o.ekleyen_rol||''
        };
      });
      ogrencileriYerelYaz(OGRENCILER);
      telAnlikYaz(OGRENCILER);
    }

    const { data: silinenSatirlari, error: silinenOkumaHata } = await supa.from('silinen_ogrenciler').select('*');
    if(silinenOkumaHata) throw new Error('[silinen_ogrenciler okuma] '+silinenOkumaHata.message);
    if(silinenSatirlari){
      const silinenler = silinenSatirlari.map(r=>r.ogrenci_verisi);
      STORAGE.setItem(LS_KEY_DEL, JSON.stringify(silinenler));
      STATE.silinenler = silinenler;
    }

    const { data: kuraSatiri, error: kuraOkumaHata } = await supa.from('kura_sonucu').select('veri').eq('id',1).maybeSingle();
    if(kuraOkumaHata) throw new Error('[kura_sonucu okuma] '+kuraOkumaHata.message);
    if(kuraSatiri){
      const kuraVerisi = kuraSatiri.veri || null;
      STATE.kura = kuraVerisi;
      if(kuraVerisi) STORAGE.setItem(LS_KEY_KURA, JSON.stringify(kuraVerisi));
      else STORAGE.removeItem(LS_KEY_KURA);
    }

    const { data: kisitSatiri, error: kisitOkumaHata } = await supa.from('kura_kisitlamalar').select('veri').eq('id',1).maybeSingle();
    if(kisitOkumaHata) throw new Error('[kura_kisitlamalar okuma] '+kisitOkumaHata.message);
    if(kisitSatiri && kisitSatiri.veri){
      STORAGE.setItem(LS_KEY_KURA_KISIT, JSON.stringify(kisitSatiri.veri));
      if(typeof idbYaz === 'function') idbYaz(LS_KEY_KURA_KISIT, kisitSatiri.veri);
    }

    const { data: ogretmenSatiri, error: ogretmenOkumaHata } = await supa.from('kura_ogretmenler').select('veri').eq('id',1).maybeSingle();
    if(ogretmenOkumaHata) throw new Error('[kura_ogretmenler okuma] '+ogretmenOkumaHata.message);
    if(ogretmenSatiri && ogretmenSatiri.veri){
      STORAGE.setItem(LS_KEY_KURA_OGRETMEN, JSON.stringify(ogretmenSatiri.veri));
      if(typeof idbYaz === 'function') idbYaz(LS_KEY_KURA_OGRETMEN, ogretmenSatiri.veri);
    }

    STORAGE.setItem(LS_KEY_SENKRON, cloudZaman);
    if(!sessiz) toast('Bulut ile senkronize edildi.');
    senkronDurumGoster('ok');
    return true;
  }catch(e){
    console.error('Bulut senkron pull hatası:', e);
    senkronDurumGoster('err', e.message);
    return false;
  }
}

/* ============================================================
   OTOMATİK DİNLEME — periyodik yoklama + pencere odaklanınca kontrol
============================================================ */
function senkronDinlemeyeBasla(){
  if(SENKRON_ZAMANLAYICI) return; // zaten çalışıyor
  SENKRON_ZAMANLAYICI = setInterval(async ()=>{
    /* Arka plandaki sekme sorgu göndermez. Eskiden bu fren yoktu: açık
       bırakılmış bir pencere, tarayıcı simge durumundayken ve gece boyunca
       da 10 saniyede bir yoklama yapıyordu. Sekmeye dönüldüğünde aşağıdaki
       'focus' dinleyicisi zaten anında kontrol ediyor. */
    if(document.hidden) return;
    if(Date.now() - SON_PUSH_ZAMANI < 3000) return; // kendi push'umuzun hemen arkasından tekrar kontrol etme
    const degisti = await supabaseTumVeriyiIndir(true);
    if(degisti && STATE.oturum && STATE.oturum.girisYapildiMi) girisSonrasiHazirla();
  }, 30000);   // 10 sn idi; pencereye dönüldüğünde zaten anında kontrol ediliyor
  SENKRON_FOCUS_DINLEYICI = async ()=>{
    if(!STATE.oturum || !STATE.oturum.girisYapildiMi) return;
    const degisti = await supabaseTumVeriyiIndir(true);
    if(degisti) girisSonrasiHazirla();
  };
  window.addEventListener('focus', SENKRON_FOCUS_DINLEYICI);
}
function supabaseSenkronDurdur(){
  if(SENKRON_ZAMANLAYICI){ clearInterval(SENKRON_ZAMANLAYICI); SENKRON_ZAMANLAYICI = null; }
  if(SENKRON_FOCUS_DINLEYICI){ window.removeEventListener('focus', SENKRON_FOCUS_DINLEYICI); SENKRON_FOCUS_DINLEYICI = null; }
}

/** Girişten hemen sonra çağrılır: buluttaki en güncel veriyi çeker ve
    otomatik dinlemeyi (periyodik yoklama + pencere odağı) başlatır. */
async function supabaseSenkronBaslat(){
  if(!supabaseAktifMi()) return;
  senkronDurumGoster('yukleniyor');
  await supabaseTumVeriyiIndir(true);
  senkronDinlemeyeBasla();
}

/** Ayarlar sayfasındaki "Şimdi Senkronize Et" düğmesi: önce yereldeki
    değişiklikleri buluta gönderir, sonra buluttaki en güncel hali indirir. */
async function supabaseSimdiSenkronEt(){
  if(!supabaseAktifMi()){ toast('Bulut senkronizasyonu yapılandırılmadı. BULUT_SURUMU_KURULUM.md dosyasına bakın.','err'); return; }
  const pushTamam = await supabaseTumVeriyiGonder();
  if(!pushTamam){
    toast('Buluta gönderme başarısız oldu — tarayıcı konsolunda (F12) hata detayını görebilir, ya da supabaseTaniKontrol() yazıp Enter\'a basarak tanı çalıştırabilirsiniz.', 'err');
    return;
  }
  await supabaseTumVeriyiIndir(true);
  girisSonrasiHazirla();
  toast('Bulut ile senkronize edildi.');
}

/* ============================================================
   TANI KONTROLÜ (SORUN GİDERME)
   Tarayıcı konsolunda (F12 → Console) supabaseTaniKontrol() yazıp Enter'a
   basarak çalıştırılır. Yapılandırmadan tablo/politika erişimine kadar her
   adımı tek tek test edip sonucu konsola yazar — hangi adımın başarısız
   olduğunu (kütüphane yüklenmedi mi, URL/anahtar hatalı mı, tablo eksik mi,
   RLS politikası engelliyor mu) doğrudan gösterir.
============================================================ */
async function supabaseTaniKontrol(){
  console.log('%c--- Supabase Tanı Kontrolü Başladı ---', 'font-weight:bold;');
  const kutuphaneVar = typeof window.supabase !== 'undefined';
  console.log('1) Supabase JS kütüphanesi yüklendi mi?', kutuphaneVar);
  if(!kutuphaneVar){
    console.log('   → Sorun burada: index.html içinde @supabase/supabase-js script etiketinin YÜKLENDİĞİNİ Network sekmesinden kontrol edin (ağ engeli, reklam engelleyici, CDN erişim sorunu olabilir).');
    return;
  }
  const yapilandirildi = !SUPABASE_URL.includes('YOUR-PROJECT') && !SUPABASE_ANON_KEY.includes('YOUR-ANON-KEY');
  console.log('2) SUPABASE_URL / SUPABASE_ANON_KEY dolduruldu mu?', yapilandirildi, '(URL: '+SUPABASE_URL+')');
  if(!yapilandirildi){
    console.log('   → Sorun burada: js/supabase-sync.js dosyasının başındaki iki değişkeni doldurup Netlify\'a yeniden yüklemeniz gerekiyor.');
    return;
  }
  const supa = supaBaglantiAl();
  console.log('3) İstemci (client) oluşturuldu mu?', !!supa);
  if(!supa){ console.log('   → Sorun burada: URL veya anahtar formatı hatalı olabilir.'); return; }

  let hataVarMi = false;
  for(const tablo of ['ayarlar','ogrenciler','silinen_ogrenciler','islem_gecmisi','senkron_meta','kura_sonucu','kura_kisitlamalar','kura_ogretmenler']){
    try{
      const { data, error } = await supa.from(tablo).select('*').limit(1);
      if(error){
        hataVarMi = true;
        console.log('4) Tablo "'+tablo+'" okunabiliyor mu? ❌ HATA:', error.message, '(code: '+error.code+')');
      } else {
        console.log('4) Tablo "'+tablo+'" okunabiliyor mu? ✅ Evet ('+(data?data.length:0)+' satır göründü)');
      }
    }catch(e){
      hataVarMi = true;
      console.log('4) Tablo "'+tablo+'" okunabiliyor mu? ❌ BEKLENMEYEN HATA:', e.message||e);
    }
  }
  if(hataVarMi){
    console.log('%c→ En az bir tablo okunamadı. En sık nedenler:', 'font-weight:bold;');
    console.log('   a) supabase/schema.sql dosyasının TAMAMI Supabase SQL Editor\'da çalıştırılmamış olabilir (özellikle "senkron_meta" tablosu ve en alttaki RLS politikaları — "create policy" satırları).');
    console.log('   b) Şema çalıştırılırken ortada bir hata çıkıp betik yarıda kalmış olabilir — SQL Editor\'da tekrar TAMAMINI çalıştırıp hata çıkıp çıkmadığını kontrol edin.');
    console.log('   c) Doğru Supabase PROJESİNDE çalıştırmamış olabilirsiniz (birden fazla proje varsa URL\'nin doğru projeye ait olduğunu kontrol edin).');
  } else {
    console.log('%c→ Tüm tablolar okunabiliyor. Yapılandırma doğru görünüyor.', 'font-weight:bold; color:green;');
    console.log('   Şimdi Ayarlar → "☁️ Şimdi Senkronize Et" düğmesine basıp sonucu kontrol edin; hâlâ sorun varsa bu konsol çıktısının tamamını paylaşın.');
  }
  console.log('%c--- Tanı Kontrolü Bitti ---', 'font-weight:bold;');
}
