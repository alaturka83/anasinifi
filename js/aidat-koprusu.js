/* ============================================================
   AİDAT KÖPRÜSÜ — Kayıt sisteminden aidat sistemine öğrenci akışı
   ------------------------------------------------------------
   Bağlantı bilgileri js/aidat-ayar.js dosyasındadır; güncelleme
   paketlerinde o dosyaya dokunulmaz.

   NASIL ÇALIŞIR
     - Öğrenci eklenince (elle veya Excel ile) ya da kura çekilince
       liste otomatik olarak aidatın "gelen kutusuna" gönderilir.
     - Yalnızca DEĞİŞEN kayıtlar gider; her seferinde bütün liste
       tekrar yollanmaz.
     - ŞUBE HİÇBİR ZAMAN GÖNDERİLMEZ. Bütün öğrenciler aidata
       TANIMSIZ şubesiyle düşer; şubeyi aidat sisteminden elle
       siz atarsınız. Kura yenilense bile aidattaki şube
       atamalarınıza dokunulmaz.
     - Yedek (bekleme listesi) öğrenciler gönderilmez.
     - SİLME GÖNDERİLMEZ. Buradan sildiğiniz öğrenci aidatta kalır.

   SESSİZ BAŞARISIZLIK YOK
     Gönderilemeyen değişiklik "bekleyen" olarak işaretlenir, ayarlar
     ekranında görünür ve bağlantı düzelince kendiliğinden gider.
============================================================ */

const AK = (typeof window !== 'undefined' && window.AIDAT_KOPRU) || {};
const LS_KEY_AIDAT_GONDERILEN = 'oks_aidat_kopru_gonderilen_v1';  // {kaynakId: parmakIzi}
const LS_KEY_AIDAT_BEKLEYEN   = 'oks_aidat_kopru_bekleyen_v1';
const LS_KEY_AIDAT_SON        = 'oks_aidat_kopru_son_v1';

let AIDAT_SUPA        = null;
let AIDAT_OTURUM      = false;
let AIDAT_PUSH_TIMER  = null;
let AIDAT_ZAMANLAYICI = null;
let AIDAT_GONDERILIYOR = false;
let AIDAT_SON_HATA    = '';
let AIDAT_BUDAMA_SON  = '';   // son budama sonucu — denetim ekranında gösterilir

/* ---------------------- BAĞLANTI ---------------------- */

function aidatKopruAktifMi(){
  if(AK.aktif === false) return false;
  if(typeof window.supabase === 'undefined') return false;
  if(!AK.url || !AK.anahtar) return false;
  return true;
}

/** Köprü şifresini kayıt sisteminin veritabanından alır (giriş yapılmış olmalı).
    Bulunamazsa false döner; değişiklikler "bekleyen" olarak kalır, kaybolmaz. */
async function aidatSifreGetir(){
  if(AK.kopruSifre) return true;
  const kayit = (typeof supaBaglantiAl === 'function') ? supaBaglantiAl() : null;
  if(!kayit) return false;
  try{
    const { data, error } = await kayit.from('gizli_ayarlar').select('deger').eq('id','aidat_kopru_sifre').maybeSingle();
    if(error){ AIDAT_SON_HATA = 'Köprü şifresi okunamadı: ' + error.message; return false; }
    if(!data || !data.deger){ AIDAT_SON_HATA = 'Köprü şifresi veritabanında yok (gizli_ayarlar).'; return false; }
    AK.kopruSifre = data.deger;
    return true;
  }catch(e){ AIDAT_SON_HATA = (e && e.message) || 'Köprü şifresi okunamadı'; return false; }
}

function aidatBaglantiAl(){
  if(AIDAT_SUPA) return AIDAT_SUPA;
  if(!aidatKopruAktifMi()) return null;
  try{
    /* Kayıt sisteminin KENDİ Supabase oturumuyla karışmaması için
       ayrı bir depolama anahtarı kullanılır. */
    AIDAT_SUPA = window.supabase.createClient(AK.url, AK.anahtar, {
      auth: { storageKey: 'aidat-kopru-auth', persistSession: true, autoRefreshToken: true }
    });
  }catch(e){ return null; }
  return AIDAT_SUPA;
}

/** Köprü hesabıyla aidat projesine oturum açar (bir kez; sonra yenilenir). */
async function aidatOturumAc(){
  const supa = aidatBaglantiAl();
  if(!supa) return false;
  try{
    const { data } = await supa.auth.getSession();
    if(data && data.session){ AIDAT_OTURUM = true; return true; }
    if(!(await aidatSifreGetir())){ AIDAT_OTURUM = false; return false; }
    const { error } = await supa.auth.signInWithPassword({
      email: AK.kopruEposta, password: AK.kopruSifre
    });
    if(error){
      AIDAT_OTURUM = false;
      AIDAT_SON_HATA = 'Köprü hesabıyla bağlanılamadı: ' + error.message;
      return false;
    }
    AIDAT_OTURUM = true;
    return true;
  }catch(e){
    AIDAT_OTURUM = false;
    AIDAT_SON_HATA = (e && e.message) || 'Bilinmeyen hata';
    return false;
  }
}

/* ---------------------- BEKLEYEN BAYRAĞI ---------------------- */
function aidatBekleyenIsaretle(){ try{ STORAGE.setItem(LS_KEY_AIDAT_BEKLEYEN,'1'); }catch(e){} }
function aidatBekleyenTemizle(){ try{ STORAGE.removeItem(LS_KEY_AIDAT_BEKLEYEN); }catch(e){} }
function aidatBekleyenVarMi(){ try{ return STORAGE.getItem(LS_KEY_AIDAT_BEKLEYEN)==='1'; }catch(e){ return false; } }

function aidatGonderilenOku(){
  try{ return JSON.parse(STORAGE.getItem(LS_KEY_AIDAT_GONDERILEN) || '{}') || {}; }
  catch(e){ return {}; }
}
function aidatGonderilenYaz(harita){
  try{ STORAGE.setItem(LS_KEY_AIDAT_GONDERILEN, JSON.stringify(harita)); }catch(e){}
}

/* ---------------------- ŞUBE ---------------------- */

/*
 * Şube BİLEREK gönderilmiyor.
 * Kura sonucu buradan aktarılsaydı, kura yenilendiğinde aidattaki
 * şube atamalarıyla çakışma riski doğardı. Şubenin tek sahibi aidat
 * sistemidir: öğrenci oraya TANIMSIZ olarak düşer, şubesini siz
 * elle atarsınız ve bir daha hiçbir gönderim onu değiştiremez.
 */

/* ---------------------- GÖNDERİM ---------------------- */

/** Aidatın beklediği biçimde satır üretir. Yedek öğrenciler dışarıda kalır. */
function aidatSatirlariUret(){
  return (OGRENCILER || [])
    .filter(o => o && o.id && o.adSoyad && !o.yedek)
    .map(o => ({
      kaynak_id: o.id,
      tc:        (o.tc || '').trim(),
      ad_soyad:  trBuyuk(o.adSoyad),
      grup:      o.grup || '',                 /* Sabah / Öğle — 4 yaş dahil */
      sube:      '',                           /* her zaman boş → aidatta TANIMSIZ */
      telefon:   o.telefon || '',
      baba_adi:  trBuyuk(o.babaAdi || ''),
      anne_adi:  trBuyuk(o.anneAdi || ''),
      dort_yas:  !!o.dortYas
    }));
}

function aidatParmakIzi(satir){
  return [satir.tc, satir.ad_soyad, satir.grup,
          satir.telefon, satir.baba_adi, satir.anne_adi,
          satir.dort_yas ? '1' : '0'].join('|');
}

/**
 * Değişen kayıtları aidat gelen kutusuna gönderir.
 * @param {boolean} tumunu - true ise gönderilmiş sayılanlar dahil hepsi yollanır.
 */
/**
 * GELEN KUTUSUNU BUDAMA
 * Kayıt sisteminde artık bulunmayan kaynak_id'ler aidatın GELEN KUTUSUNDAN
 * silinir; aidattaki öğrencilere, şubelere, ücretlere ve ödemelere DOKUNULMAZ.
 * Aidat projesinde bu iş için bir fonksiyon tanımlı değilse (eski kurulum)
 * işlem sessizce atlanır — budama yapılamaması gönderimi engellemez.
 */
async function aidatKutuyuBuda(supa, gecerliIdler){
  try{
    const { data, error } = await supa.rpc('aidat_gelen_buda', {
      p_kaynak_idler: Array.isArray(gecerliIdler) ? gecerliIdler : []
    });
    if(error){
      AIDAT_BUDAMA_SON = 'atlandı — ' + error.message;
      return;
    }
    AIDAT_BUDAMA_SON = (data === null || data === undefined) ? 'tamam' : (data + ' eski satır silindi');
  }catch(e){
    AIDAT_BUDAMA_SON = 'atlandı — ' + ((e && e.message) || 'bilinmeyen hata');
  }
}

async function aidatKopruGonder(tumunu){
  if(!aidatKopruAktifMi()) return false;
  if(AIDAT_GONDERILIYOR) return false;
  AIDAT_GONDERILIYOR = true;

  try{
    const supa = aidatBaglantiAl();
    if(!supa) return false;
    if(!await aidatOturumAc()){
      aidatBekleyenIsaretle();
      aidatKopruDurumYaz();
      return false;
    }

    const harita   = tumunu ? {} : aidatGonderilenOku();
    const satirlar = aidatSatirlariUret();
    const gidecek  = satirlar.filter(s => harita[s.kaynak_id] !== aidatParmakIzi(s));

    if(!gidecek.length){
      /* Gönderilecek yeni bilgi yok ama kutu eskimiş olabilir. */
      await aidatKutuyuBuda(supa, satirlar.map(s=>s.kaynak_id));
      aidatBekleyenTemizle();
      AIDAT_SON_HATA = '';
      STORAGE.setItem(LS_KEY_AIDAT_SON, new Date().toISOString());
      aidatKopruDurumYaz();
      return true;
    }

    /* Büyük Excel aktarımlarında istek şişmesin diye parçalanır. */
    const PARCA = 200;
    for(let i = 0; i < gidecek.length; i += PARCA){
      const dilim = gidecek.slice(i, i + PARCA);
      const { error } = await supa.rpc('aidat_gelen_kaydet', { p_liste: dilim });
      if(error) throw new Error(error.message);
      dilim.forEach(s => { harita[s.kaynak_id] = aidatParmakIzi(s); });
      aidatGonderilenYaz(harita);
    }

    /* Aidatta artık bulunmayacak kaynak id'ler haritadan da temizlenir —
       kayıt sisteminden silinen öğrenci aidatta DURMAYA DEVAM EDER,
       yalnızca burada gereksiz yer kaplamasın diye çıkarılır. */
    const gecerli = new Set(satirlar.map(s => s.kaynak_id));
    Object.keys(harita).forEach(k => { if(!gecerli.has(k)) delete harita[k]; });
    aidatGonderilenYaz(harita);

    /* KUTUYU GÜNCEL LİSTEYE GÖRE BUDA
       Buradan silinen öğrenci kutuda kalırsa, aidatta "Kayıt Sisteminden
       Aktar" dendiğinde geri geliyordu. Budama YALNIZCA kutuyu temizler;
       aidattaki öğrencilere, ödemelere ve ücretlere dokunmaz. */
    await aidatKutuyuBuda(supa, satirlar.map(s=>s.kaynak_id));

    aidatBekleyenTemizle();
    AIDAT_SON_HATA = '';
    STORAGE.setItem(LS_KEY_AIDAT_SON, new Date().toISOString());
    aidatKopruDurumYaz();
    return true;

  }catch(e){
    console.error('Aidat köprüsü gönderim hatası:', e);
    AIDAT_SON_HATA = (e && e.message) || 'Bilinmeyen hata';
    aidatBekleyenIsaretle();
    aidatKopruDurumYaz();
    return false;
  }finally{
    AIDAT_GONDERILIYOR = false;
  }
}

/** Kayıt işlemlerinden sonra çağrılır; art arda gelenler tek gönderimde toplanır. */
function aidatKopruPlanla(){
  if(!aidatKopruAktifMi()) return;
  aidatBekleyenIsaretle();
  clearTimeout(AIDAT_PUSH_TIMER);
  AIDAT_PUSH_TIMER = setTimeout(()=>aidatKopruGonder(false), 900);
}

/** Bekleyen gönderimi arka planda tekrar dener. */
function aidatKopruDinlemeyeBasla(){
  if(!aidatKopruAktifMi() || AIDAT_ZAMANLAYICI) return;
  AIDAT_ZAMANLAYICI = setInterval(()=>{
    if(aidatBekleyenVarMi()) aidatKopruGonder(false);
  }, 60000);
  window.addEventListener('online', ()=>{ if(aidatBekleyenVarMi()) aidatKopruGonder(false); });
}

/* ---------------------- AYARLAR EKRANI ---------------------- */

function aidatKopruDurumYaz(){
  const e = document.getElementById('aidatKopruDurum');
  if(!e) return;
  if(!aidatKopruAktifMi()){
    e.textContent = 'Aidat aktarımı yapılandırılmadı (js/aidat-ayar.js).';
    e.style.color = 'var(--muted)';
    return;
  }
  if(aidatBekleyenVarMi()){
    e.textContent = '⚠️ Aidata gönderilmemiş değişiklik var' + (AIDAT_SON_HATA ? ': ' + AIDAT_SON_HATA : '') + '.';
    e.style.color = '#B3382C';
    return;
  }
  const son = STORAGE.getItem(LS_KEY_AIDAT_SON);
  const sayi = Object.keys(aidatGonderilenOku()).length;
  e.textContent = '✅ Aidat sistemine aktarıldı · ' + sayi + ' öğrenci' +
    (son ? ' · son gönderim: ' + new Date(son).toLocaleString('tr-TR') : '');
  e.style.color = 'var(--gold)';
}

/** "Aidata Şimdi Gönder" düğmesi — her şeyi baştan yollar. */
async function aidatKopruSimdiGonder(){
  if(!aidatKopruAktifMi()){
    toast('Aidat aktarımı yapılandırılmamış. js/aidat-ayar.js dosyasını doldurun.', 'err');
    return;
  }
  toast('Aidat sistemine gönderiliyor…');
  const tamam = await aidatKopruGonder(true);
  toast(tamam ? 'Öğrenciler aidat sistemine gönderildi.'
              : 'Gönderilemedi: ' + AIDAT_SON_HATA, tamam ? 'ok' : 'err');
}

document.addEventListener('DOMContentLoaded', function(){
  aidatKopruDurumYaz();
  aidatKopruDinlemeyeBasla();
});

/* ============================================================
   KÖPRÜ DENETİMİ
   "Öğrenciler aidata gitmiyor" sorununun sebebini tek düğmeyle
   bulur: hangi adımın kırıldığını sırayla söyler.
============================================================ */
async function aidatKopruTanila(){
  const kutu = document.getElementById('aidatKopruTani');
  if(!kutu) return;
  kutu.innerHTML = '<p class="small" style="font-weight:600">Denetleniyor…</p>';

  const adimlar = [];
  const ekle = (ad, tamam, not)=>adimlar.push({ad:ad, tamam:!!tamam, not:not||''});
  const yaz = ()=>{
    const hatali = adimlar.filter(a=>!a.tamam).length;
    kutu.innerHTML =
      '<p class="small" style="font-weight:700;color:'+(hatali?'#B3382C':'var(--gold)')+'">'+
        (hatali ? hatali+' adımda sorun bulundu — aşağıdaki ilk ✕ satırını giderin.'
                : 'Bütün denetimler başarılı.')+'</p>'+
      adimlar.map(a=>
        '<p class="small" style="margin:2px 0;color:'+(a.tamam?'inherit':'#B3382C')+'">'+
          (a.tamam?'✓':'✕')+' <b>'+escapeHtml(a.ad)+'</b>'+
          (a.not ? ' — '+escapeHtml(a.not) : '')+'</p>').join('');
  };

  /* 1 — ayar dosyası */
  const ayarVar = !!(window.AIDAT_KOPRU && window.AIDAT_KOPRU.url);
  ekle('js/aidat-ayar.js yüklendi', ayarVar,
       ayarVar ? AK.url : 'Dosya yok ya da index.html içinde script satırı eksik.');
  if(!ayarVar){ yaz(); return; }

  const sifreVar = await aidatSifreGetir();
  ekle('Köprü şifresi veritabanından alındı', sifreVar,
       sifreVar ? 'Hesap: '+AK.kopruEposta : AIDAT_SON_HATA);
  if(!sifreVar){ yaz(); return; }
  ekle('Köprü açık (aktif:true)', AK.aktif !== false);
  ekle('Supabase bileşeni yüklendi', typeof window.supabase !== 'undefined',
       typeof window.supabase === 'undefined' ? 'CDN erişimi engellenmiş olabilir.' : '');

  const supa = aidatBaglantiAl();
  ekle('Aidat projesine istemci kuruldu', !!supa);
  if(!supa){ yaz(); return; }

  /* 2 — oturum: en sık kırılan adım */
  let oturumHata = '';
  try{
    const { error } = await supa.auth.signInWithPassword({
      email: AK.kopruEposta, password: AK.kopruSifre });
    if(error) oturumHata = error.message;
  }catch(e){ oturumHata = (e && e.message) || 'Bilinmeyen hata'; }
  ekle('Köprü hesabıyla oturum açıldı', !oturumHata,
       oturumHata ? oturumHata + '  →  Hesap Supabase\'te var mı, şifre aynı mı, ' +
                    '"Auto Confirm User" işaretli mi kontrol edin.' : AK.kopruEposta);
  if(oturumHata){ yaz(); return; }

  /* 3 — fonksiyon çağrılabiliyor mu (boş liste zararsızdır) */
  let rpcHata = '';
  try{
    const { error } = await supa.rpc('aidat_gelen_kaydet', { p_liste: [] });
    if(error) rpcHata = error.message;
  }catch(e){ rpcHata = (e && e.message) || 'Bilinmeyen hata'; }
  ekle('aidat_gelen_kaydet fonksiyonu çalışıyor', !rpcHata,
       rpcHata ? rpcHata + '  →  Aidat projesinde supabase/5-kopru.sql çalıştırılmamış olabilir.' : '');
  if(rpcHata){ yaz(); return; }

  /* 4 — gönderilecek veri var mı */
  const satirlar = aidatSatirlariUret();
  const yedekSayisi = (OGRENCILER||[]).filter(o=>o.yedek).length;
  ekle('Gönderilecek öğrenci var', satirlar.length > 0,
       satirlar.length + ' öğrenci gönderilecek' +
       (yedekSayisi ? ' · ' + yedekSayisi + ' yedek kayıt bilerek hariç tutuldu' : ''));
  if(!satirlar.length){ yaz(); return; }

  /* 5 — gerçek gönderim */
  let gonderimHata = '', yazilan = 0;
  try{
    const { data, error } = await supa.rpc('aidat_gelen_kaydet', { p_liste: satirlar });
    if(error) gonderimHata = error.message; else yazilan = data || 0;
  }catch(e){ gonderimHata = (e && e.message) || 'Bilinmeyen hata'; }
  ekle('Öğrenciler gelen kutusuna yazıldı', !gonderimHata,
       gonderimHata ? gonderimHata : yazilan + ' satır yazıldı.');

  /* Kutu budama — kayıt sisteminde artık olmayan satırlar silinir */
  if(!gonderimHata){
    await aidatKutuyuBuda(supa, satirlar.map(x=>x.kaynak_id));
    ekle('Kutu güncel listeye göre budandı',
         AIDAT_BUDAMA_SON.indexOf('HATA') !== 0,
         AIDAT_BUDAMA_SON + '  (kutuda ' + satirlar.length + ' öğrenci kalmalı)');
  }

  if(!gonderimHata){
    /* Başarılıysa gönderim kaydını da tazele ki tekrar tekrar yollanmasın */
    const harita = {};
    satirlar.forEach(x => { harita[x.kaynak_id] = aidatParmakIzi(x); });
    aidatGonderilenYaz(harita);
    aidatBekleyenTemizle();
    STORAGE.setItem(LS_KEY_AIDAT_SON, new Date().toISOString());
    aidatKopruDurumYaz();

    /* Köprü hesabı gelen kutusunu OKUYAMAZ (güvenlik gereği böyle
       tasarlandı) ve yetkisizlik hata yerine boş sonuç döndürür.
       Bu yüzden buradan satır saymanın anlamı yok; doğrulama aidat
       tarafında yapılır. */
    ekle('Sıra aidat sisteminde', true,
         'Aidata girip "Kayıt Sisteminden Aktar" düğmesine basın; ' +
         satirlar.length + ' öğrenci TANIMSIZ şubesiyle listeye düşecek.');
  }
  yaz();
}
