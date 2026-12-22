/* ============================================================
   ÖĞRETMEN İLETİLERİ (yönetici tarafı)
   Sınıf öğretmenlerinin ogretmen.html sayfasındaki "Yöneticiye
   Mesaj" düğmesiyle gönderdiği iletileri listeler; okundu
   işaretleme, tekil ve toplu silme işlemlerini yapar.

   Veriler Supabase'te public.ogretmen_iletileri tablosundadır
   (supabase/supabase-ogretmen-iletileri.sql). Tabloya yalnızca
   giriş yapmış yönetici erişebilir; öğretmen tarafı sadece
   ogretmen_ileti_gonder() fonksiyonuyla kayıt EKLEYEBİLİR.

   Yeni ileti geldiği anda liste kendiliğinden tazelenir (canlı
   yayın); canlı bağlantı kurulamazsa 20 saniyede bir yoklanır.
============================================================ */

let ILETILER = [];
let ILETI_SUZGEC = 'hepsi';         // 'hepsi' | 'okunmamis'
let ILETI_SECILI = [];              // toplu silme için seçilen id'ler
let ILETI_KANAL = null;             // Supabase realtime kanalı
let ILETI_ZAMANLAYICI = null;
let ILETI_FOKUS_DINLEYICI = null;
let ILETI_CANLI = false;
let ILETI_YUKLENIYOR = false;
let ILETI_CEVAPLANAN = null;       // cevap kutusu açık olan iletinin id'si
let ILETI_BOLUM = 'gelen';         // 'gelen' | 'duyuru'
let ILETI_YAZ_ACIK = false;        // yöneticinin "yeni mesaj" formu açık mı
let ILETI_YAZ_SUBE = '';           // formda seçili şube
let ILETI_YAZ_METIN = '';          // formda yazılan metin (render'da kaybolmasın)

/* ------------------------------ yardımcılar ------------------------------ */
function iletiOkunmamisSayisi(){ return ILETILER.filter(i=>!i.okundu).length; }

/** Sol menüdeki okunmamış rozetini günceller. */
function iletiRozetGuncelle(){
  const rozet = document.getElementById('iletiRozet');
  if(!rozet) return;
  const n = iletiOkunmamisSayisi();
  rozet.textContent = n > 99 ? '99+' : String(n);
  rozet.style.display = n ? '' : 'none';
}

function iletiTarihYaz(iso){
  if(!iso) return '';
  const d = new Date(iso);
  if(isNaN(d)) return '';
  return d.toLocaleDateString('tr-TR') + ' ' +
         d.toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'});
}

/* ------------------------------ veri ------------------------------ */
/**
 * İletileri buluttan çeker.
 * @param {boolean} sessiz - true ise hata/başarı bildirimi göstermez (otomatik yoklama).
 */
async function iletileriGetir(sessiz){
  const kutu = document.getElementById('iletiIcerik');
  if(typeof supabaseAktifMi !== 'function' || !supabaseAktifMi()){
    if(kutu) kutu.innerHTML = '<div class="msg err" style="display:block;">Bulut senkronizasyonu yapılandırılmadığı için iletiler okunamıyor.</div>';
    return;
  }
  const supa = supaBaglantiAl();
  if(!sessiz && kutu && !ILETILER.length){
    kutu.innerHTML = '<p class="small" style="font-weight:600;">İletiler yükleniyor…</p>';
  }
  ILETI_YUKLENIYOR = true;
  try{
    const { data, error } = await supa.from('ogretmen_iletileri')
      .select('*')
      .order('gonderme_tarihi', { ascending:false })
      .limit(300);
    if(error) throw error;
    ILETILER = data || [];
    // Silinmiş kayıtlar seçimde asılı kalmasın
    ILETI_SECILI = ILETI_SECILI.filter(id => ILETILER.some(i=>i.id===id));
    if(ILETI_CEVAPLANAN && !ILETILER.some(i=>i.id===ILETI_CEVAPLANAN)) ILETI_CEVAPLANAN = null;
    iletileriRenderla();
    iletiRozetGuncelle();
  }catch(e){
    console.error(e);
    if(kutu && !ILETILER.length){
      kutu.innerHTML = '<div class="msg err" style="display:block;">İletiler alınamadı: '
        + escapeHtml((e && e.message) || 'bilinmeyen hata')
        + '<br><span class="small">Supabase\'te <b>supabase-ogretmen-iletileri.sql</b> dosyasını çalıştırdığınızdan emin olun.</span></div>';
    } else if(!sessiz && typeof toast === 'function'){
      toast('İletiler alınamadı: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
    }
  }finally{
    ILETI_YUKLENIYOR = false;
  }
}

/* ------------------------------ ekran ------------------------------ */
function iletiSuzgecSec(hangi){
  ILETI_SUZGEC = hangi;
  iletileriRenderla();
}

function iletiSecimDegistir(id){
  ILETI_SECILI = ILETI_SECILI.includes(id)
    ? ILETI_SECILI.filter(x=>x!==id)
    : ILETI_SECILI.concat([id]);
  iletileriRenderla();
}

function iletiTumunuSec(){
  const gorunen = iletiGorunenler().map(i=>i.id);
  const hepsiSecili = gorunen.length > 0 && gorunen.every(id=>ILETI_SECILI.includes(id));
  ILETI_SECILI = hepsiSecili
    ? ILETI_SECILI.filter(id=>!gorunen.includes(id))
    : Array.from(new Set(ILETI_SECILI.concat(gorunen)));
  iletileriRenderla();
}

function iletiGorunenler(){
  return ILETI_SUZGEC==='okunmamis' ? ILETILER.filter(i=>!i.okundu) : ILETILER;
}

function iletileriRenderla(){
  const kutu = document.getElementById('iletiIcerik');
  if(!kutu) return;

  const okunmamis = iletiOkunmamisSayisi();
  const gorunen = iletiGorunenler();
  const gorunenIdler = gorunen.map(i=>i.id);
  const hepsiSecili = gorunenIdler.length > 0 && gorunenIdler.every(id=>ILETI_SECILI.includes(id));
  const secimSayisi = ILETI_SECILI.length;

  const arac = `
    <div class="ileti-arac">
      <span class="ileti-canli ${ILETI_CANLI ? '' : 'kapali'}">${ILETI_CANLI
        ? '🟢 Canlı bağlantı açık — yeni ileti anında düşer.'
        : '⏱️ Canlı bağlantı yok — liste 20 saniyede bir tazelenir.'}</span>
      <div class="ileti-arac-btn">
        <button class="btn btn-outline" style="padding:6px 12px; font-size:12px;" onclick="iletileriGetir(false)">🔄 Yenile</button>
        <button class="btn btn-outline" style="padding:6px 12px; font-size:12px;" onclick="iletiTumunuOkunduYap()" ${okunmamis?'':'disabled'}>Tümünü Okundu Yap</button>
        ${ILETI_YAZ_ACIK ? '' : `<button class="btn btn-gold" style="padding:6px 12px; font-size:12px;" onclick="iletiYazAc()">✏️ Yeni Mesaj</button>`}
      </div>
    </div>
    ${ILETI_YAZ_ACIK ? iletiYazFormHTML() : ''}
    <div class="ayarlar-subnav no-print" style="margin-bottom:12px;">
      <button type="button" class="ayarlar-subnav-item ${ILETI_SUZGEC==='hepsi'?'active':''}" onclick="iletiSuzgecSec('hepsi')">📨 Tümü (${ILETILER.length})</button>
      <button type="button" class="ayarlar-subnav-item ${ILETI_SUZGEC==='okunmamis'?'active':''}" onclick="iletiSuzgecSec('okunmamis')">🔵 Okunmamış (${okunmamis})</button>
    </div>`;

  iletiBolumRozetleri();
  if(!gorunen.length){
    kutu.innerHTML = arac + `
      <div class="empty-state" style="padding:34px 16px;">
        <div class="big">📭</div>
        ${ILETI_SUZGEC==='okunmamis' ? 'Okunmamış ileti yok.' : 'Henüz ileti gelmemiş.'}
        <div class="small" style="margin-top:6px;">Öğretmenler sınıf listelerini açtıktan sonra “Yöneticiye Mesaj Gönder” düğmesiyle buraya yazabilir.</div>
      </div>`;
    return;
  }

  const toplu = `
    <div class="ileti-toplu">
      <label class="ileti-secim">
        <input type="checkbox" ${hepsiSecili?'checked':''} onchange="iletiTumunuSec()">
        ${hepsiSecili ? 'Seçimi Kaldır' : 'Tümünü Seç'}
      </label>
      <span class="small" style="flex:1;">${secimSayisi ? secimSayisi + ' ileti seçildi' : 'Silmek istediklerinizi işaretleyin'}</span>
      <button class="btn btn-outline ileti-sil-btn" style="padding:6px 12px; font-size:12px;"
              onclick="iletiSecilenleriSil()" ${secimSayisi?'':'disabled'}>
        ${secimSayisi ? 'Seçilenleri Sil ('+secimSayisi+')' : 'Seçilenleri Sil'}
      </button>
    </div>`;

  const kartlar = gorunen.map(i=>{
    /* Yazışmayı kim açtı? 'idare' ise ileti yöneticinin, cevap öğretmenindir. */
    const idareden = (i.kaynak === 'idare');
    return `
    <div class="ileti-kart${i.okundu ? '' : ' okunmamis'}${ILETI_SECILI.includes(i.id) ? ' secili' : ''}${idareden ? ' idareden' : ''}">
      <div class="ileti-bas">
        <input type="checkbox" ${ILETI_SECILI.includes(i.id)?'checked':''}
               aria-label="İletiyi seç" onchange="iletiSecimDegistir('${escapeHtml(i.id)}')">
        <span class="pill">${escapeHtml(i.sube_adi || '—')}</span>
        <span class="ileti-ogretmen">${idareden
          ? 'Sizin açtığınız yazışma'
          : escapeHtml(i.ogretmen_adi || 'Sınıf öğretmeni')}</span>
        ${idareden ? '<span class="pill idare">İDAREDEN</span>' : ''}
        ${i.okundu ? '' : '<span class="pill ok">YENİ</span>'}
        <span class="ileti-tarih">${escapeHtml(iletiTarihYaz(i.gonderme_tarihi))}</span>
      </div>
      <p class="ileti-metin">${escapeHtml(i.ileti || '')}</p>
      ${iletiCevapHTML(i)}
      <div class="ileti-islem">
        ${idareden
          ? (i.cevap ? '' : '<span class="small" style="font-weight:600;">⏳ Öğretmenin cevabı bekleniyor</span>')
          : `<button class="btn btn-outline" style="padding:5px 10px; font-size:12px;"
                onclick="iletiCevapAc('${escapeHtml(i.id)}')">${i.cevap ? '✏️ Cevabı Düzenle' : '↩️ Cevapla'}</button>`}
        <button class="btn btn-outline" style="padding:5px 10px; font-size:12px;"
                onclick="iletiOkunduYap('${escapeHtml(i.id)}', ${i.okundu ? 'false' : 'true'})">
          ${i.okundu ? 'Okunmadı Yap' : 'Okundu Yap'}
        </button>
        <button class="btn btn-outline ileti-sil-btn" style="padding:5px 10px; font-size:12px;"
                onclick="iletiSil('${escapeHtml(i.id)}')">Sil</button>
      </div>
    </div>`;
  }).join('');

  kutu.innerHTML = arac + toplu + '<div class="ileti-liste">' + kartlar + '</div>';
  iletiBolumRozetleri();
}

/** Kartın içindeki cevap bölümü: yazılmış cevap ya da açık cevap kutusu. */
function iletiCevapHTML(i){
  const idareden = (i.kaynak === 'idare');
  if(ILETI_CEVAPLANAN === i.id && !idareden){
    return `
      <div class="ileti-cevap-kutu">
        <textarea id="iletiCevapMetin" maxlength="2000" rows="3"
                  placeholder="Öğretmene iletilecek cevabı yazın…">${escapeHtml(i.cevap || '')}</textarea>
        <div class="ileti-islem" style="margin-top:8px;">
          <button class="btn btn-gold" style="padding:6px 14px; font-size:12px;"
                  onclick="iletiCevapKaydet('${escapeHtml(i.id)}')">Cevabı Gönder</button>
          <button class="btn btn-outline" style="padding:6px 12px; font-size:12px;"
                  onclick="iletiCevapVazgec()">Vazgeç</button>
          ${i.cevap ? `<button class="btn btn-outline ileti-sil-btn" style="padding:6px 12px; font-size:12px;"
                  onclick="iletiCevapKaldir('${escapeHtml(i.id)}')">Cevabı Kaldır</button>` : ''}
        </div>
      </div>`;
  }
  if(!i.cevap) return '';
  return `
    <div class="ileti-cevap">
      <div class="ileti-cevap-bas">${idareden ? '↩️ Öğretmenin cevabı' : '↩️ İdarenin cevabı'}
        <span class="ileti-tarih">${escapeHtml(iletiTarihYaz(i.cevap_tarihi))}</span></div>
      <p class="ileti-metin" style="margin:0;">${escapeHtml(i.cevap)}</p>
    </div>`;
}

function iletiCevapAc(id){
  ILETI_CEVAPLANAN = id;
  iletileriRenderla();
  const el = document.getElementById('iletiCevapMetin');
  if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}
function iletiCevapVazgec(){
  ILETI_CEVAPLANAN = null;
  iletileriRenderla();
}

/** Cevabı buluta yazar; öğretmen kendi sayfasında görür. */
async function iletiCevapKaydet(id){
  const el = document.getElementById('iletiCevapMetin');
  const metin = el ? el.value.trim() : '';
  if(metin.length < 2){
    if(typeof toast === 'function') toast('Lütfen cevabınızı yazın.','err');
    if(el) el.focus();
    return;
  }
  const supa = supaBaglantiAl();
  if(!supa) return;
  try{
    const simdi = new Date().toISOString();
    const { error } = await supa.from('ogretmen_iletileri')
      .update({ cevap: metin, cevap_tarihi: simdi, okundu: true, okunma_tarihi: simdi })
      .eq('id', id);
    if(error) throw error;
    const k = ILETILER.find(i=>i.id===id);
    if(k){ k.cevap = metin; k.cevap_tarihi = simdi; k.okundu = true; }
    ILETI_CEVAPLANAN = null;
    iletileriRenderla();
    iletiRozetGuncelle();
    if(typeof toast === 'function') toast('Cevabınız öğretmene iletildi.');
  }catch(e){
    console.error(e);
    if(typeof toast === 'function') toast('Cevap gönderilemedi: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
  }
}

/** Yazılmış cevabı geri çeker (öğretmen sayfasından da kalkar). */
async function iletiCevapKaldir(id){
  if(!confirm('Bu cevap silinecek ve öğretmenin ekranından kalkacak. Onaylıyor musunuz?')) return;
  const supa = supaBaglantiAl();
  if(!supa) return;
  try{
    const { error } = await supa.from('ogretmen_iletileri')
      .update({ cevap: null, cevap_tarihi: null })
      .eq('id', id);
    if(error) throw error;
    const k = ILETILER.find(i=>i.id===id);
    if(k){ k.cevap = null; k.cevap_tarihi = null; }
    ILETI_CEVAPLANAN = null;
    iletileriRenderla();
    if(typeof toast === 'function') toast('Cevap kaldırıldı.');
  }catch(e){
    console.error(e);
    if(typeof toast === 'function') toast('Cevap kaldırılamadı: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
  }
}

/* ------------------------------ işlemler ------------------------------ */
async function iletiOkunduYap(id, okundu){
  const supa = supaBaglantiAl();
  if(!supa) return;
  try{
    const { error } = await supa.from('ogretmen_iletileri')
      .update({ okundu: !!okundu, okunma_tarihi: okundu ? new Date().toISOString() : null })
      .eq('id', id);
    if(error) throw error;
    const k = ILETILER.find(i=>i.id===id);
    if(k){ k.okundu = !!okundu; }
    iletileriRenderla();
    iletiRozetGuncelle();
  }catch(e){
    console.error(e);
    if(typeof toast === 'function') toast('İşlem yapılamadı: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
  }
}

async function iletiTumunuOkunduYap(){
  const supa = supaBaglantiAl();
  if(!supa || !iletiOkunmamisSayisi()) return;
  try{
    const { error } = await supa.from('ogretmen_iletileri')
      .update({ okundu:true, okunma_tarihi:new Date().toISOString() })
      .eq('okundu', false);
    if(error) throw error;
    ILETILER.forEach(i=>{ i.okundu = true; });
    iletileriRenderla();
    iletiRozetGuncelle();
    if(typeof toast === 'function') toast('Tüm iletiler okundu olarak işaretlendi.');
  }catch(e){
    console.error(e);
    if(typeof toast === 'function') toast('İşlem yapılamadı: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
  }
}

async function iletiSil(id){
  const k = ILETILER.find(i=>i.id===id);
  const kim = k && k.sube_adi ? k.sube_adi + ' şubesinden gelen' : 'Seçtiğiniz';
  if(!confirm(kim + ' ileti kalıcı olarak silinecek. Bu işlem geri alınamaz.\n\nSilinsin mi?')) return;
  const supa = supaBaglantiAl();
  if(!supa) return;
  try{
    const { error } = await supa.from('ogretmen_iletileri').delete().eq('id', id);
    if(error) throw error;
    ILETILER = ILETILER.filter(i=>i.id!==id);
    ILETI_SECILI = ILETI_SECILI.filter(x=>x!==id);
    iletileriRenderla();
    iletiRozetGuncelle();
    if(typeof toast === 'function') toast('İleti silindi.');
  }catch(e){
    console.error(e);
    if(typeof toast === 'function') toast('İleti silinemedi: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
  }
}

async function iletiSecilenleriSil(){
  const idler = ILETI_SECILI.slice();
  if(!idler.length) return;
  if(!confirm('Seçtiğiniz ' + idler.length + ' ileti kalıcı olarak silinecek. Bu işlem geri alınamaz.\n\nSilinsin mi?')) return;
  const supa = supaBaglantiAl();
  if(!supa) return;
  try{
    const { error } = await supa.from('ogretmen_iletileri').delete().in('id', idler);
    if(error) throw error;
    ILETILER = ILETILER.filter(i=>!idler.includes(i.id));
    ILETI_SECILI = [];
    iletileriRenderla();
    iletiRozetGuncelle();
    if(typeof toast === 'function') toast(idler.length + ' ileti silindi.');
  }catch(e){
    console.error(e);
    if(typeof toast === 'function') toast('İletiler silinemedi: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
    iletileriGetir(true);
  }
}

/* ------------------------------ izleme ------------------------------ */
/** Girişten sonra başlar: ilk yükleme + canlı yayın + yedek yoklama. */
function iletiIzlemeBaslat(){
  if(typeof supabaseAktifMi !== 'function' || !supabaseAktifMi()) return;
  if(ILETI_ZAMANLAYICI) return;                 // zaten çalışıyor

  iletileriGetir(true);

  const supa = supaBaglantiAl();
  try{
    // Kanal adı her abonelikte benzersiz olmalı; aynı adlı ikinci kanal sessizce düşebiliyor.
    ILETI_KANAL = supa.channel('ogretmen-iletileri-' + Math.random().toString(36).slice(2,9))
      .on('postgres_changes', { event:'*', schema:'public', table:'ogretmen_iletileri' },
          ()=>{ if(!ILETI_YUKLENIYOR && !ILETI_CEVAPLANAN) iletileriGetir(true); })
      .subscribe(durum=>{
        ILETI_CANLI = (durum === 'SUBSCRIBED');
        const sayfa = document.getElementById('page-iletiler');
        if(sayfa && sayfa.classList.contains('active')) iletileriRenderla();
      });
  }catch(e){ console.error('İleti canlı yayını başlatılamadı:', e); }

  ILETI_ZAMANLAYICI = setInterval(()=>{ if(!ILETI_CEVAPLANAN) iletileriGetir(true); }, 20000);
  ILETI_FOKUS_DINLEYICI = ()=>{ if(!document.hidden) iletileriGetir(true); };
  window.addEventListener('focus', ILETI_FOKUS_DINLEYICI);
  document.addEventListener('visibilitychange', ILETI_FOKUS_DINLEYICI);
}

/** Çıkışta çağrılır: dinleyicileri kapatır, listeyi boşaltır. */
function iletiIzlemeDurdur(){
  if(ILETI_ZAMANLAYICI){ clearInterval(ILETI_ZAMANLAYICI); ILETI_ZAMANLAYICI = null; }
  if(ILETI_FOKUS_DINLEYICI){
    window.removeEventListener('focus', ILETI_FOKUS_DINLEYICI);
    document.removeEventListener('visibilitychange', ILETI_FOKUS_DINLEYICI);
    ILETI_FOKUS_DINLEYICI = null;
  }
  if(ILETI_KANAL){
    try{ const supa = supaBaglantiAl(); if(supa) supa.removeChannel(ILETI_KANAL); }catch(e){}
    ILETI_KANAL = null;
  }
  ILETI_CANLI = false;
  ILETILER = [];
  ILETI_SECILI = [];
  iletiRozetGuncelle();
}


/* ============================================================
   BÖLÜM GEÇİŞİ — "Gelen İletiler" / "Duyurular"
============================================================ */
function iletiBolumSec(bolum){
  ILETI_BOLUM = (bolum === 'duyuru') ? 'duyuru' : 'gelen';
  const gelen = document.getElementById('iletiIcerik');
  const duyuru = document.getElementById('duyuruIcerik');
  if(gelen)  gelen.style.display  = (ILETI_BOLUM === 'gelen')  ? '' : 'none';
  if(duyuru) duyuru.style.display = (ILETI_BOLUM === 'duyuru') ? '' : 'none';

  document.querySelectorAll('#iletiBolumNav .bolum-btn').forEach(b=>{
    const secili = b.getAttribute('data-bolum') === ILETI_BOLUM;
    b.classList.toggle('aktif', secili);
    b.setAttribute('aria-pressed', secili ? 'true' : 'false');
  });

  /* Sayfa başlığı da bölüme göre değişsin: nerede olduğunuz iki yerden belli olur. */
  const bas = document.getElementById('iletiSayfaBaslik');
  const alt = document.getElementById('iletiSayfaAlt');
  if(bas) bas.textContent = (ILETI_BOLUM === 'duyuru') ? 'Duyurular' : 'Gelen İletiler';
  if(alt) alt.textContent = (ILETI_BOLUM === 'duyuru')
    ? 'Tüm okula ya da seçtiğiniz şubelere gönderdiğiniz duyurular. Duyuru, öğretmen panelini açtığında bir kez pencere olarak çıkar; hangi şubenin gördüğünü buradan izleyebilirsiniz.'
    : 'Sınıf öğretmenlerinden gelen mesajlar ve sizin bir şubeye doğrudan açtığınız yazışmalar. Yeni ileti geldiğinde liste kendiliğinden tazelenir.';

  if(ILETI_BOLUM === 'duyuru' && typeof duyurulariGetir === 'function'){
    if(!DUYURULAR.length) duyurulariGetir(false); else duyurulariRenderla();
  }
  iletiBolumRozetleri();
}

/** Bölüm düğmelerindeki sayılar: okunmamış ileti ve yayındaki duyuru sayısı. */
function iletiBolumRozetleri(){
  const g = document.getElementById('bolumGelenRozet');
  if(g){
    const n = iletiOkunmamisSayisi();
    g.textContent = n > 99 ? '99+' : String(n);
    g.style.display = n ? '' : 'none';
  }
  const d = document.getElementById('bolumDuyuruRozet');
  if(d){
    const n = (typeof DUYURULAR !== 'undefined')
      ? DUYURULAR.filter(x=>x.yayinda).length : 0;
    d.textContent = String(n);
    d.style.display = n ? '' : 'none';
  }
}

/* ============================================================
   YÖNETİCİNİN ŞUBEYE DOĞRUDAN MESAJ AÇMASI
   Duyurudan farkı: duyuru tek yönlü ve çok şubeye, bu ise tek
   şubeyle karşılıklı yazışmadır — öğretmen cevap yazabilir.
============================================================ */
function iletiYazAc(){
  ILETI_YAZ_ACIK = true;
  ILETI_YAZ_METIN = '';
  iletileriRenderla();
  const el = document.getElementById('iletiYazMetin');
  if(el) el.focus();
}
function iletiYazKapat(){
  ILETI_YAZ_ACIK = false;
  ILETI_YAZ_METIN = '';
  iletileriRenderla();
}
function iletiYazSubeDegisti(v){ ILETI_YAZ_SUBE = v; }
function iletiYazMetinDegisti(v){
  ILETI_YAZ_METIN = v;
  const s = document.getElementById('iletiYazSayac');
  if(s) s.textContent = String(v || '').length + ' / 2000';
}

/** Şube listesi öğrenci kayıtlarından üretilir (duyuru bölümüyle aynı kaynak). */
function iletiSubeListesi(){
  if(typeof duyuruSubeListesi === 'function') return duyuruSubeListesi();
  try{
    return Array.from(new Set((OGRENCILER || [])
      .filter(o=>o.sinif && !o.yedek).map(o=>String(o.sinif).trim())))
      .filter(Boolean).sort((a,b)=>a.localeCompare(b,'tr'));
  }catch(e){ return []; }
}

async function iletiYazGonder(){
  const sube = (document.getElementById('iletiYazSube') || {}).value || '';
  const metin = ((document.getElementById('iletiYazMetin') || {}).value || '').trim();
  ILETI_YAZ_SUBE = sube; ILETI_YAZ_METIN = metin;

  if(!sube) return toast('Mesajı göndereceğiniz şubeyi seçin.', 'err');
  if(metin.length < 3) return toast('Mesajınızı yazın.', 'err');

  const supa = supaBaglantiAl();
  if(!supa) return;

  const btn = document.getElementById('iletiYazGonderBtn');
  if(btn){ btn.disabled = true; btn.textContent = 'Gönderiliyor…'; }
  try{
    /* Şubenin öğretmen adı öğrenci kayıtlarından okunur; öğretmen sayfası
       bu alanı kullanmaz ama yönetici listesinde kim olduğu görünsün. */
    let ogretmen = '';
    try{
      const k = (OGRENCILER || []).find(o=>o.sinif===sube && o.sinifOgretmeni);
      ogretmen = k ? k.sinifOgretmeni : '';
    }catch(e){}

    const { error } = await supa.from('ogretmen_iletileri').insert({
      sinif: sube,
      sube_adi: sube,
      ogretmen_adi: ogretmen || '',
      ileti: metin,
      kaynak: 'idare',
      okundu: true               // yönetici kendi yazdığını okumuş sayılır
    });
    if(error){
      if(/kaynak/i.test(error.message || '')){
        throw new Error('Mesaj açma alanı veritabanında yok. Supabase\'te '
          + 'supabase-yeni-ozellikler.sql dosyasını çalıştırın.');
      }
      throw error;
    }
    toast(sube + ' şubesine mesajınız iletildi.');
    if(typeof logKaydet === 'function') logKaydet('Öğretmene mesaj', sube + ': ' + metin.slice(0,80));
    ILETI_YAZ_ACIK = false; ILETI_YAZ_METIN = '';
    iletileriGetir(true);
  }catch(e){
    console.error(e);
    toast('Gönderilemedi: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
  }finally{
    if(btn){ btn.disabled = false; btn.textContent = 'Mesajı Gönder'; }
  }
}

/** Yöneticinin şubeye mesaj açma formu. */
function iletiYazFormHTML(){
  const subeler = iletiSubeListesi();
  return `
    <div class="duyuru-form">
      <h3 style="margin:0 0 12px;">Şubeye Mesaj Gönder</h3>

      <label class="duyuru-etiket" for="iletiYazSube">Şube</label>
      <select id="iletiYazSube" onchange="iletiYazSubeDegisti(this.value)">
        <option value="">Şube seçin…</option>
        ${subeler.map(s=>`<option value="${escapeHtml(s)}" ${ILETI_YAZ_SUBE===s?'selected':''}>${escapeHtml(s)}</option>`).join('')}
      </select>

      <label class="duyuru-etiket" for="iletiYazMetin">Mesajınız</label>
      <textarea id="iletiYazMetin" rows="4" maxlength="2000"
                oninput="iletiYazMetinDegisti(this.value)"
                placeholder="Şube öğretmenine iletmek istediğinizi yazın…">${escapeHtml(ILETI_YAZ_METIN)}</textarea>
      <div class="duyuru-sayac" id="iletiYazSayac">${ILETI_YAZ_METIN.length} / 2000</div>

      <div class="small" style="margin-top:6px;">Mesaj yalnızca seçtiğiniz şubenin öğretmenine
        gider ve öğretmen buna cevap yazabilir. Tüm okula duyuru yapmak için
        <b>Duyurular</b> bölümünü kullanın.</div>

      <div class="duyuru-form-islem">
        <button class="btn btn-gold" id="iletiYazGonderBtn" onclick="iletiYazGonder()">Mesajı Gönder</button>
        <button class="btn btn-outline" onclick="iletiYazKapat()">Vazgeç</button>
      </div>
    </div>`;
}
