/* ============================================================
   GİRİŞ / ÇIKIŞ
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/* ============================================================
   GİRİŞ / ÇIKIŞ
   Sistemde iki rol vardır: "Yönetici" (tüm yetkiler) ve "Kullanıcı"
   (sınırlı yetkiler — bkz. js/state.js içindeki yetki fonksiyonları).
   Giriş ekranında kullanıcı önce rolünü seçer, sonra o role ait şifreyi girer.
============================================================ */
/** Giriş ekranındaki şifre alanının içeriğini gizli/açık arasında değiştirir (göz simgesi). */
function sifreGosterGizle(){
  const el = document.getElementById('loginPass');
  const btn = document.getElementById('loginPassToggle');
  if(!el) return;
  const gosteriliyor = el.type === 'text';
  el.type = gosteriliyor ? 'password' : 'text';
  if(btn) btn.classList.toggle('gosteriliyor', !gosteriliyor);
}

/* Giriş ekranında seçili rol (henüz giriş yapılmadan önce) */
let LOGIN_SECILI_ROL = 'Yönetici';
function rolSec(rol){
  LOGIN_SECILI_ROL = rol;
  document.getElementById('rolBtnYonetici').classList.toggle('active', rol==='Yönetici');
  document.getElementById('rolBtnKullanici').classList.toggle('active', rol==='Kullanıcı');
  document.getElementById('loginErr').classList.remove('goster');
}
/**
 * Seçili role ait şifreyi AYAR ile karşılaştırır.
 * Doğruysa giriş ekranını gizler, uygulamayı gösterir, oturum bilgisini
 * (STATE.oturum, rol dahil) günceller ve girisSonrasiHazirla() ile tüm
 * sayfaları hazırlar. Yanlışsa hata mesajı gösterir.
 */
/**
 * Seçili role ait şifreyi doğrular. Bulut senkronizasyonu yapılandırılmışsa
 * doğrulama, ilgili role eşlenmiş gerçek bir Supabase Auth hesabı üzerinden
 * yapılır (bkz. js/supabase-sync.js SUPABASE_ROL_EPOSTA) — bu sayede şifre
 * kontrolü artık herkese açık anon anahtarına değil, gerçek bir oturum açma
 * işlemine dayanır. Supabase'e ulaşılamazsa (ağ sorunu vb.), çevrimdışı
 * çalışmaya devam edebilmek için yerel (AYAR içindeki) şifreyle karşılaştırma
 * yedek olarak kullanılır. Bulut hiç yapılandırılmamışsa doğrudan yerel
 * şifre kontrolü yapılır (eski davranış).
 */
/* Giriş butonu durumu: kontrol sırasında spinner + "Kontrol ediliyor…",
   normalde ok + "Giriş Yap". (Eskiden textContent kullanıldığından başarısız
   bulut girişinden sonra ➜ oku kayboluyordu; artık innerHTML ile korunur.) */
function loginButonDurum(yukleniyor){
  const btn = document.getElementById('loginBtn');
  if(!btn) return;
  btn.disabled = !!yukleniyor;
  btn.innerHTML = yukleniyor
    ? '<span class="login-spinner"></span> Kontrol ediliyor…'
    : '<span class="login-btn-icon">➜</span> Giriş Yap';
}
/* Yanlış şifre: uyarıyı göster, şifre alanını MUTLAKA temizle, kartı kısa süre
   titret (shake) ve imleci tekrar şifre alanına al. */
function sifreHatasiGoster(){
  const err = document.getElementById('loginErr');
  const pass = document.getElementById('loginPass');
  const inner = document.querySelector('#loginScreen .login-card-inner');
  if(err) err.classList.add('goster');
  if(pass) pass.value='';
  if(inner){
    inner.classList.remove('shake');
    void inner.offsetWidth;      // reflow → animasyonun yeniden tetiklenmesi için
    inner.classList.add('shake');
  }
  if(pass) pass.focus();
}

async function dogrulaGiris(){
  const p = document.getElementById('loginPass').value;
  const err = document.getElementById('loginErr');
  const rol = LOGIN_SECILI_ROL;
  const btn = document.getElementById('loginBtn');

  const girisiTamamla = async ()=>{
    err.classList.remove('goster');
    document.getElementById('loginScreen').style.display='none';
    document.getElementById('appShell').style.display='block';
    STATE.oturum = { girisYapildiMi: true, girisZamani: new Date().toISOString(), kullaniciAdi: rol, rol: rol };
    if(typeof supabaseSenkronBaslat === 'function'){
      try{ await supabaseSenkronBaslat(); }catch(e){ console.error('Bulut senkronizasyonu başlatılamadı:', e); }
    }
    girisSonrasiHazirla();
    if(typeof iletiIzlemeBaslat === 'function') iletiIzlemeBaslat();
    if(typeof duyurulariGetir === 'function') duyurulariGetir(true);
    if(typeof sayfayaGit === 'function') sayfayaGit('panel');
  };

  if(typeof supabaseAktifMi === 'function' && supabaseAktifMi()){
    loginButonDurum(true);
    const sonuc = await supabaseGirisYap(rol, p);
    loginButonDurum(false);
    if(sonuc.basarili){ await girisiTamamla(); return; }
    // Supabase'e ulaşılamadıysa (yapılandırma hatası değil, ağ/bağlantı sorunu
    // olabilir) çevrimdışı çalışabilmek için yerel şifreyle bir kez daha dener.
    const dogruSifreYerel = rol==='Yönetici' ? AYAR.sifreYonetici : AYAR.sifreKullanici;
    if(p === dogruSifreYerel){ await girisiTamamla(); return; }
    sifreHatasiGoster();
    return;
  }

  const dogruSifre = rol==='Yönetici' ? AYAR.sifreYonetici : AYAR.sifreKullanici;
  if(p === dogruSifre){ await girisiTamamla(); }
  else{ sifreHatasiGoster(); }
}
document.getElementById('loginPass').addEventListener('keydown', e=>{ if(e.key==='Enter') dogrulaGiris(); });

/* Caps Lock uyarısı: şifre alanında Caps Lock açıkken küçük bir uyarı gösterilir. */
function loginCapsKontrol(e){
  const uyari = document.getElementById('capsUyari');
  if(!uyari || typeof e.getModifierState !== 'function') return;
  uyari.classList.toggle('goster', e.getModifierState('CapsLock'));
}
(function(){
  const pass = document.getElementById('loginPass');
  if(!pass) return;
  pass.addEventListener('keydown', loginCapsKontrol);
  pass.addEventListener('keyup', loginCapsKontrol);
  pass.addEventListener('blur', ()=>{ const u=document.getElementById('capsUyari'); if(u) u.classList.remove('goster'); });
  // Kullanıcı yeniden yazmaya başlayınca "Şifre hatalı" uyarısı gizlensin
  pass.addEventListener('input', ()=>{ const err=document.getElementById('loginErr'); if(err) err.classList.remove('goster'); });
})();

/* Çıkış → yeniden giriş ekranı dönüşünde sahnelenmiş giriş animasyonlarını
   baştan oynatır (yalnızca öğe animasyonları yeniden tetiklenir). */
function loginGirisAnimasyonlariTekrarOynat(){
  const secim = '#loginScreen .login-visual-badge, #loginScreen .login-visual-badge img, '
    + '#loginScreen .login-visual-kurum, #loginScreen .login-visual-alt, #loginScreen .login-visual-divider, '
    + '#loginScreen .login-visual-quote .lvq-title, #loginScreen .login-visual-quote .lvq-sub, '
    + '#loginScreen .login-visual-features .lvf, '
    + '#loginScreen .login-card-icon, #loginScreen .login-card .login-divider, '
    + '#loginScreen .rol-secim-row, #loginScreen .login-card .field, #loginScreen .login-card .btn-block, '
    + '#loginScreen .login-card-signature img';
  document.querySelectorAll(secim).forEach(el=>{
    el.style.animation = 'none';
    void el.offsetWidth;          // reflow
    el.style.animation = '';      // stylesheet'teki animasyona dön → baştan oynar
  });
}

/* Sayfa açılışında (giriş ekranı görünürken) imleç doğrudan şifre alanına gelsin. */
window.addEventListener('load', function(){
  const ls = document.getElementById('loginScreen');
  const pass = document.getElementById('loginPass');
  if(pass && ls && ls.style.display !== 'none'){ pass.focus(); }
});

/** Kullanıcıyı çıkış yaptırır: uygulamayı gizler, giriş ekranını gösterir, oturum bilgisini sıfırlar. */
function cikisYap(){
  document.getElementById('appShell').style.display='none';
  document.getElementById('loginScreen').style.display='flex';
  document.getElementById('loginPass').value='';
  rolSec('Yönetici');
  loginButonDurum(false);
  { const cu = document.getElementById('capsUyari'); if(cu) cu.classList.remove('goster'); }
  if(typeof loginGirisAnimasyonlariTekrarOynat === 'function') loginGirisAnimasyonlariTekrarOynat();
  setTimeout(function(){ const p = document.getElementById('loginPass'); if(p) p.focus(); }, 60);
  STATE.oturum = { girisYapildiMi: false, girisZamani: null, kullaniciAdi: null, rol: null };
  if(typeof iletiIzlemeDurdur === 'function') iletiIzlemeDurdur();
  if(typeof DUYURULAR !== 'undefined'){ DUYURULAR = []; DUYURU_OKUNMALAR = {}; }
  if(typeof supabaseSenkronDurdur === 'function') supabaseSenkronDurdur();
  if(typeof supabaseCikisYap === 'function') supabaseCikisYap();
}

/**
 * Başarılı girişten hemen sonra çağrılır: üst bar/tarih alanlarını doldurur,
 * ayarlar formunu günceller ve tüm ana sayfaları (panel, liste, kura, toplu
 * foto, log, yedek bilgisi) baştan render eder.
 */
function girisSonrasiHazirla(){
  document.getElementById('topKurumAdi').textContent = AYAR.kurumAdi;
  const d = new Date();
  document.getElementById('topTarih').textContent = d.toLocaleDateString('tr-TR', {day:'2-digit',month:'long',year:'numeric'});
  document.getElementById('f_kayitTarihi').value = d.toLocaleString('tr-TR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  if(typeof kayitOzetGuncelle === 'function') kayitOzetGuncelle();
  document.getElementById('ayar_kurumadi').value = AYAR.kurumAdi;
  document.getElementById('ayar_kontenjanSabah').value = AYAR.kontenjanSabah || '';
  document.getElementById('ayar_kontenjanOgle').value = AYAR.kontenjanOgle || '';
  { const dy = document.getElementById('ayar_kontenjanDortYas'); if(dy) dy.value = AYAR.kontenjanDortYas || ''; }
  document.getElementById('ayar_adres').value = AYAR.adres || '';
  document.getElementById('ayar_telefon').value = AYAR.telefon || '';
  document.getElementById('ayar_veliMesaji').value = AYAR.veliMesaji || '';
  const egitimYiliEl = document.getElementById('ayar_egitimYili');
  if(egitimYiliEl) egitimYiliEl.value = AYAR.egitimYili || '';
  const okulBaslamaEl = document.getElementById('ayar_okulBaslama');
  if(okulBaslamaEl) okulBaslamaEl.value = AYAR.okulBaslamaTarihi || '';
  topAltBaslikGuncelle();
  if(AYAR.sosyalQR){ elGorselYaz(document.getElementById('box_sosyalqr'), AYAR.sosyalQR, 'Sosyal Medya QR'); }
  document.getElementById('ayarSurum').textContent = 'v'+APP_VERSION;
  if(AYAR.logo){ elGorselYaz(document.getElementById('box_logo'), AYAR.logo, 'Kurum Logosu'); }
  if(AYAR.kurumFoto){ elGorselYaz(document.getElementById('box_kurumfoto'), AYAR.kurumFoto, 'Kurum Fotoğrafı'); }
  topLogoGuncelle();
  if(typeof loginLogoGuncelle === 'function') loginLogoGuncelle();
  if(typeof loginKurumFotoGuncelle === 'function') loginKurumFotoGuncelle();
  eskiFormatLogoUyarisiGoster();
  panelRenderla();
  listeRenderla();
  silinenlerRenderla();
  istatistikRenderla();
  topluRenderla();
  kuraGorunumuYenile();
  if(typeof kuraKisitSayfasiHazirla === 'function') kuraKisitSayfasiHazirla();
  topluFotoGaleriRenderla();
  logRenderla();
  otomatikYedekBilgisiGuncelle();
  yetkileriUygula();
}
/** Üst bardaki markanın içeriğini günceller: kurum logosu varsa onu gösterir,
    yoksa genel bir okul simgesine döner (eskiden anlamsız "İK" harfleri vardı). */
function topLogoGuncelle(){
  const el = document.getElementById('topMark');
  if(!el) return;
  if(AYAR.logo) elGorselYaz(el, AYAR.logo, 'Kurum Logosu');
  else elMetinYaz(el, '🏫');
}
/** Üst bardaki "Yönetim Paneli · vX" alt başlığını, ayarlanmışsa Eğitim
    Öğretim Yılı ile değiştirir (ör. "2025-2026 Eğitim Öğretim Yılı"). */
function topAltBaslikGuncelle(){
  const el = document.getElementById('topAltBaslik');
  if(!el) return;
  el.textContent = (AYAR.egitimYili && AYAR.egitimYili.trim()) ? AYAR.egitimYili.trim() : ('Yönetim Paneli · v'+APP_VERSION);
}

