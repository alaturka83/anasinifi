/* ============================================================
   UI — Kullanıcı arayüzü geri bildirimleri ve navigasyon
   Toast bildirimleri, sayfa geçişleri, ayar/kayıt mesaj kutucukları,
   karanlık mod altyapısı ve ses motoru (Web Audio API) burada toplanır.
   Bu dosya "kullanıcıya bir şey söyleme/gösterme" katmanıdır; veri
   okuma/yazma işleri js/storage.js ve js/state.js'te kalır.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/* ============================================================
   SES MOTORU — Web Audio API ile sentezlenen stüdyo kalitesinde
   efekt ve fon müziği (harici dosya gerektirmez, %100 yerel).
============================================================ */
/* ============================================================
   UYGULAMA ÇEKİRDEĞİ (ses motoru, toast, navigasyon, ayarlar, başlangıç)
   Öğrenci Kayıt ve Kimlik Sistemi — script.js dosyasından ayrıştırılmıştır.
============================================================ */

/* ============================================================
   SES MOTORU — Web Audio API ile sentezlenen stüdyo kalitesinde
   efekt ve fon müziği (harici dosya gerektirmez, %100 yerel).
============================================================ */
const LS_KEY_SES = 'oks_ses_kapali_v1';

let SES_KAPALI = STORAGE.getItem(LS_KEY_SES) === '1';

let SES_CTX = null;

function sesBaglamAl(){
  if(SES_KAPALI) return null;
  try{
    if(!SES_CTX) SES_CTX = new (window.AudioContext || window.webkitAudioContext)();
    if(SES_CTX.state === 'suspended') SES_CTX.resume();
    return SES_CTX;
  }catch(e){ return null; }
}

function sesDurumGuncelle(){
  document.querySelectorAll('.ses-toggle-btn').forEach(b=>{
    b.textContent = SES_KAPALI ? '🔇 Ses Kapalı' : '🔊 Ses Açık';
    b.classList.toggle('ses-kapali', SES_KAPALI);
  });
}

function sesToggle(){
  SES_KAPALI = !SES_KAPALI;
  STORAGE.setItem(LS_KEY_SES, SES_KAPALI ? '1' : '0');
  if(SES_KAPALI) sesAmbiyansDurdur();
  else sesBaglamAl();
  sesDurumGuncelle();
}

/* Stüdyo tarzı kısa kuyruklu bir yankı (reverb) — ding/fanfar seslerine derinlik katar */
let SES_REVERB = null;

function sesReverbAl(){
  const ctx = sesBaglamAl();
  if(!ctx) return null;
  if(SES_REVERB && SES_REVERB.ctx === ctx) return SES_REVERB.node;
  try{
    const sure = 1.6, sonme = 2.4;
    const len = Math.floor(ctx.sampleRate * sure);
    const buffer = ctx.createBuffer(2, len, ctx.sampleRate);
    for(let ch=0; ch<2; ch++){
      const data = buffer.getChannelData(ch);
      for(let i=0;i<len;i++) data[i] = (Math.random()*2-1) * Math.pow(1 - i/len, sonme);
    }
    const conv = ctx.createConvolver();
    conv.buffer = buffer;
    const wet = ctx.createGain(); wet.gain.value = 0.22;
    conv.connect(wet).connect(ctx.destination);
    SES_REVERB = { ctx, node: conv };
    return conv;
  }catch(e){ return null; }
}

/* Simülasyon pencerelerindeki (kura/foto) canlı işlem günlüğünü render eder */
function animLogRenderla(elId, satirlar, bosMesaj){
  const el = document.getElementById(elId);
  if(!el) return;
  if(!satirlar.length){ el.innerHTML = '<div class="kura-anim-log-bos">'+escapeHtml(bosMesaj)+'</div>'; return; }
  el.innerHTML = satirlar.map(s=>`<div class="satir"><span class="ad">${s.ikon||''} ${escapeHtml(s.ad)}</span><span class="hedef">${escapeHtml(s.hedef)}</span></div>`).join('');
}

/* Tek bir yumuşak ton çalar (click/pop olmaması için exponential zarf kullanır) */
function sesTon({freq=440, tip='sine', sure=0.14, kazanc=0.16, baslangic=0, bitisFreq=null, reverb=false}={}){
  const ctx = sesBaglamAl();
  if(!ctx) return;
  const t0 = ctx.currentTime + baslangic;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = tip;
  osc.frequency.setValueAtTime(freq, t0);
  if(bitisFreq) osc.frequency.exponentialRampToValueAtTime(bitisFreq, t0 + sure);
  gain.gain.setValueAtTime(0.0001, t0);
  gain.gain.exponentialRampToValueAtTime(kazanc, t0 + Math.min(0.02, sure*0.3));
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + sure);
  osc.connect(gain).connect(ctx.destination);
  if(reverb){ const rv = sesReverbAl(); if(rv) gain.connect(rv); }
  osc.start(t0);
  osc.stop(t0 + sure + 0.03);
}

/* Kısa, zarif "tık" — kura/eşleştirme adımlarında her isim geçişinde. Sert bir "click" yerine
   yumuşak, tek bileşenli, düşük seviyeli bir darbe kullanır: profesyonel arayüzlerde duyulan
   "sekme sesi" hissini verir. */
/* Kısa, zarif "tık" — kura/eşleştirme adımlarında her isim geçişinde. Sert bir "click" yerine
   yumuşak, tek bileşenli, düşük seviyeli bir darbe kullanır: profesyonel arayüzlerde duyulan
   "sekme sesi" hissini verir. */
function sesTik(){
  sesTon({freq: 1180 + Math.random()*90, tip:'sine', sure:0.05, kazanc:0.075, bitisFreq: 820});
}

/* Yumuşak, olumlu "eşleşme/yerleşme" sesi — kısa bir yankıyla desteklenmiş, sakin bir majör akor */
function sesOnayDing(){
  sesTon({freq:784, tip:'sine', sure:0.22, kazanc:0.10, reverb:true});
  sesTon({freq:988, tip:'sine', sure:0.28, kazanc:0.085, baslangic:0.05, reverb:true});
  sesTon({freq:1568, tip:'sine', sure:0.24, kazanc:0.03, baslangic:0.05});
}

/* Eşleşme bulunamadığında çalan, nötr/uyarıcı kısa ton — rahatsız etmeyecek kadar yumuşak */
function sesUyariTon(){
  sesTon({freq:294, tip:'sine', sure:0.2, kazanc:0.075, bitisFreq:233});
}

/* Beyaz gürültü tabanlı yumuşak "cymbal / shimmer" — kutlama anında */
function sesParilti(sure){
  const ctx = sesBaglamAl();
  if(!ctx) return;
  const t0 = ctx.currentTime;
  const buffLen = Math.floor(ctx.sampleRate * sure);
  const buffer = ctx.createBuffer(1, buffLen, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for(let i=0;i<buffLen;i++) data[i] = (Math.random()*2-1) * (1 - i/buffLen);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filt = ctx.createBiquadFilter();
  filt.type = 'highpass'; filt.frequency.value = 6000;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.16, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0+sure);
  src.connect(filt).connect(gain).connect(ctx.destination);
  src.start(t0);
}

/* Tamamlanma anında çalan zarif, kısa fanfar — yumuşak majör arpej, hafif yankı ve parıltı ile
   "stüdyo" hissi verecek şekilde katmanlanmıştır (sert/keskin "oyun sesi" tonlarından kaçınılır). */
/* Tamamlanma anında çalan zarif, kısa fanfar — yumuşak majör arpej, hafif yankı ve parıltı ile
   "stüdyo" hissi verecek şekilde katmanlanmıştır (sert/keskin "oyun sesi" tonlarından kaçınılır). */
function sesFanfar(){
  const notalar = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
  notalar.forEach((f,i)=>{
    sesTon({freq:f, tip:'sine', sure:0.55, kazanc:0.12, baslangic:i*0.1, reverb:true});
    sesTon({freq:f*2, tip:'triangle', sure:0.32, kazanc:0.03, baslangic:i*0.1});
  });
  sesParilti(1.1);
}

/* Not: Bu sürümde çekiliş sırasında fon müziği (ambiyans) ÇALINMAZ — yalnızca her isim
   geçişinde duyulan kısa "tık" çekim efekti (sesTik) ve bitişte çalan kısa fanfar (sesFanfar)
   kullanılır. Fonksiyonlar, olası dış çağrılar için no-op olarak bırakılmıştır. */
/* Not: Bu sürümde çekiliş sırasında fon müziği (ambiyans) ÇALINMAZ — yalnızca her isim
   geçişinde duyulan kısa "tık" çekim efekti (sesTik) ve bitişte çalan kısa fanfar (sesFanfar)
   kullanılır. Fonksiyonlar, olası dış çağrılar için no-op olarak bırakılmıştır. */
function sesAmbiyansBaslat(){ /* kasıtlı olarak boş: fon müziği kaldırıldı */ }

function sesAmbiyansDurdur(){ /* kasıtlı olarak boş: fon müziği kaldırıldı */ }

/* ============================================================
   TOAST
============================================================ */
/* ============================================================
   TOAST
============================================================ */
function toast(msg, tip){
  const el = document.createElement('div');
  el.className = 'toast-item' + (tip==='err' ? ' err' : '');
  el.textContent = msg;
  document.getElementById('toast').appendChild(el);
  setTimeout(()=>{ el.style.opacity='0'; el.style.transition='opacity .4s'; setTimeout(()=>el.remove(),400); }, 2600);
}

/* Eylemli bildirim: mesajın yanında bir aksiyon düğmesi gösterir (ör. "Geri Al").
   Düğmeye basılınca aksiyonFn çalışır ve bildirim kapanır; basılmazsa birkaç
   saniye sonra kendiliğinden kapanır. */
/* Eylemli bildirim: mesajın yanında bir aksiyon düğmesi gösterir (ör. "Geri Al").
   Düğmeye basılınca aksiyonFn çalışır ve bildirim kapanır; basılmazsa birkaç
   saniye sonra kendiliğinden kapanır. */
function toastEylemli(msg, aksiyonMetni, aksiyonFn, tip){
  const el = document.createElement('div');
  el.className = 'toast-item' + (tip==='err' ? ' err' : '');
  const metin = document.createElement('span');
  metin.textContent = msg;
  el.appendChild(metin);
  const kapat = ()=>{ el.style.opacity='0'; el.style.transition='opacity .4s'; setTimeout(()=>el.remove(),400); };
  if(aksiyonFn){
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action-btn';
    btn.textContent = aksiyonMetni;
    btn.onclick = ()=>{ aksiyonFn(); kapat(); };
    el.appendChild(btn);
  }
  document.getElementById('toast').appendChild(el);
  setTimeout(kapat, 6000); // aksiyonlu bildirimler biraz daha uzun görünür kalır
}

/* ============================================================
   NAVİGASYON
============================================================ */
/** Sol menüden seçilen sayfayı aktif eder ve o sayfaya özgü render fonksiyonlarını tetikler (orkestrasyon). */
/* ============================================================
   NAVİGASYON
============================================================ */
/** Sol menüden seçilen sayfayı aktif eder ve o sayfaya özgü render fonksiyonlarını tetikler (orkestrasyon). */
function sayfayaGit(id){
  document.querySelectorAll('.page').forEach(p=>p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
  document.getElementById('page-'+id).classList.add('active');
  document.querySelector('.nav-item[data-page="'+id+'"]').classList.add('active');
  if(id==='panel') panelRenderla();
  if(id==='liste') listeRenderla();
  if(id==='kimlik') topluRenderla();
  if(id==='istatistik') istatistikRenderla();
  if(id==='silinenler') silinenlerRenderla();
  if(id==='kura'){
    const engelli = rolKullanici();
    document.getElementById('kuraIcerik').style.display = engelli ? 'none' : '';
    document.getElementById('kuraErisimEngelli').style.display = engelli ? '' : 'none';
    if(!engelli){
      if(typeof kuraSubeSayisiGeriYukle === 'function') kuraSubeSayisiGeriYukle();
      kuraBilgiGuncelle();
      if(typeof kuraKisitSayfasiHazirla === 'function') kuraKisitSayfasiHazirla();
    }
  }
  if(id==='sinifDagilimi'){
    /* Sınıf Dağılımı, Şube Kuraları gibi yalnızca Yönetici rolüne açıktır:
       toplu içe aktarma ve kayıt üzerine yazma içerir. */
    const engelli = rolKullanici();
    document.getElementById('sinifDagilimiIcerik').style.display = engelli ? 'none' : '';
    document.getElementById('sinifDagilimiErisimEngelli').style.display = engelli ? '' : 'none';
    if(!engelli && typeof sinifDagilimiRenderla === 'function') sinifDagilimiRenderla();
  }
  if(id==='topluFoto'){
    const engelli = rolKullanici();
    document.getElementById('topluFotoIcerik').style.display = engelli ? 'none' : '';
    document.getElementById('topluFotoErisimEngelli').style.display = engelli ? '' : 'none';
    if(!engelli) topluFotoGaleriRenderla();
  }
  if(id==='ayarlar'){
    const engelli = rolKullanici();
    document.getElementById('ayarlarIcerik').style.display = engelli ? 'none' : '';
    document.getElementById('ayarlarErisimEngelli').style.display = engelli ? '' : 'none';
    if(!engelli) otomatikYedekBilgisiGuncelle();
    if(!engelli) depolamaKullanimiGuncelle();
    if(!engelli && typeof senkronDurumGoster==='function') senkronDurumGoster(typeof supabaseAktifMi==='function' && supabaseAktifMi() ? 'ok' : null);
  }
  if(id==='iletiler'){
    if(typeof iletileriRenderla === 'function') iletileriRenderla();
    if(typeof iletileriGetir === 'function') iletileriGetir(true);
  }
  if(id==='islemGecmisi') logRenderla();
  // "Yeni Öğrenci Kayıt" sayfasından ayrılınca, Excel içe aktarma sonucu ekranda kalmasın
  if(id!=='yenikayit'){
    const es = document.getElementById('excelSonuc'); elBosalt(es);
    const km = document.getElementById('kayitMsg'); if(km){ km.textContent=''; km.className='msg'; }
  }
}


/* ============================================================
   MESAJ KUTUCUKLARI (sayfa içi kısa ok/err mesajları)
============================================================ */
/* ============================================================
   AYARLAR
============================================================ */
function ayarMesaj(txt, tip){
  const el = document.getElementById('ayarMsg');
  el.textContent = txt; el.className = 'msg '+tip;
  setTimeout(()=>{ el.className='msg'; }, 3000);
}

/* ============================================================
   KARANLIK MOD ALTYAPISI (henüz aktif değil)
   css/style.css içinde :root[data-theme="dark"] altında karşılık gelen
   renk değişkenleri tanımlıdır. Bu fonksiyon çağrıldığında temayı
   değiştirir ve tercihi hatırlar; ancak şu an arayüzde bunu tetikleyen
   bir düğme yok — yalnızca ileride kolayca eklenebilmesi için altyapı
   hazırdır.
============================================================ */
/* ============================================================
   KARANLIK MOD ALTYAPISI (henüz aktif değil)
   css/style.css içinde :root[data-theme="dark"] altında karşılık gelen
   renk değişkenleri tanımlıdır. Bu fonksiyon çağrıldığında temayı
   değiştirir ve tercihi hatırlar; ancak şu an arayüzde bunu tetikleyen
   bir düğme yok — yalnızca ileride kolayca eklenebilmesi için altyapı
   hazırdır.
============================================================ */
const LS_KEY_TEMA = 'oks_tema_v1';

/* ============================================================
   AYARLAR — sekme (tab) geçişi
============================================================ */
function ayarlarSekmeGoster(sekme){
  document.querySelectorAll('.ayarlar-subnav-item').forEach(b=>b.classList.toggle('active', b.dataset.sekme===sekme));
  document.querySelectorAll('#ayarlarIcerik > .ayarlar-layout > .ayarlar-panel > .ayarlar-sekme').forEach(s=>{
    s.style.display = (s.id === 'ayarlarSekme-'+sekme) ? '' : 'none';
  });
}

/** Kimlik Kartı sayfasındaki sekmeler arasında geçiş yapar (Ayarlar sayfasıyla
    aynı görsel bileşenleri kullanır; #page-kimlik ile kapsamlandırılır ki
    Ayarlar/Şube Kuraları sayfalarının kendi sekmelerini etkilemesin). */
function kimlikSekmeGoster(sekme){
  document.querySelectorAll('#page-kimlik .ayarlar-subnav-item').forEach(b=>b.classList.toggle('active', b.dataset.sekme===sekme));
  document.querySelectorAll('#page-kimlik .ayarlar-sekme').forEach(s=>{
    s.style.display = (s.id === 'kimlikSekme-'+sekme) ? '' : 'none';
  });
}

function karanlikModAyarla(aktifMi){
  document.documentElement.dataset.theme = aktifMi ? 'dark' : 'light';
  try{ STORAGE.setItem(LS_KEY_TEMA, aktifMi ? 'dark' : 'light'); }catch(e){}
}

/* ============================================================
   ROL BAZLI YETKİLENDİRME — arayüz uygulaması
   Girişten hemen sonra çağrılır. Kullanıcı rolü için: toplu (Excel) öğrenci
   aktarımı kartı gizlenir. Ayarlar, Toplu Fotoğraf Yükleme ve Şube Kuraları
   sayfalarına Kullanıcı rolüyle hiç girilemez — sayfayaGit() içinde
   "Erişim yetkiniz bulunmamaktadır." ekranıyla tamamen engellenir.
   Aşağıdaki disable işlemleri, olası bir DOM/URL manipülasyonuna karşı ekstra
   güvenlik katmanı olarak korunmuştur (defense in depth).
============================================================ */
function yetkileriUygula(){
  const kisitli = rolKullanici();
  const excelKarti = document.getElementById('excelTopluKarti');
  if(excelKarti) excelKarti.style.display = kisitli ? 'none' : '';
  ['kuraCekBtn','kuraTemizleBtn'].forEach(id=>{
    const el = document.getElementById(id);
    if(!el) return;
    el.disabled = kisitli;
    el.classList.toggle('no-yetki', kisitli);
    el.title = kisitli ? 'Bu işlem için Yönetici yetkisi gereklidir.' : '';
  });
  // Şube Kuraları sayfası artık Kullanıcı rolüne sayfayaGit() içinde tamamen
  // kapatılıyor; aşağıdaki satır yalnızca ekstra güvenlik katmanı olarak kalır.
  document.querySelectorAll('#page-kura .ayarlar-panel input, #page-kura .ayarlar-panel select, #page-kura .ayarlar-panel button').forEach(el=>{
    el.disabled = kisitli;
    el.title = kisitli ? 'Bu işlem için Yönetici yetkisi gereklidir.' : '';
  });
  /* Yukarıdaki toplu disabled=false ataması, "çekilmiş kura varken yeni kura
     çekilemez" kilidini de kaldırırdı; bu yüzden o kilit en sonda yeniden uygulanır. */
  if(typeof kuraCekButonDurumuGuncelle === 'function') kuraCekButonDurumuGuncelle();
}
