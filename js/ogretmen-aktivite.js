/* ============================================================
   ÖĞRETMEN AKTİVİTESİ
   Ayarlar > Veri & Sistem sekmesindeki "Öğretmen Aktivitesi" kartını
   doldurur. Sınıf öğretmenlerinin ogretmen.html panelini en son ne zaman
   açtığını ve panelin ekranda açık kaldığı toplam süreyi gösterir.

   Kayıtlar Supabase'te public.ogretmen_oturumlari tablosunda tutulur;
   kurulum dosyası: supabase/supabase-ogretmen-aktivite.sql

   ÖLÇÜMÜN SINIRI: süre, panelin AÇIK VE ÖN PLANDA olduğu süredir.
   Sekme arka plana alınınca sayaç durur. Öğretmenin ekrana bakıp
   bakmadığı hiçbir yöntemle bilinemez; bu veri bir performans ölçütü
   değil, "panel kullanılıyor mu" sorusunun cevabıdır.
============================================================ */

/* Son çekilen özet ve ekranın durumu */
let AKTIVITE_LISTESI = [];
let AKTIVITE_GUN = 7;              // 1 = bugün, 7 = hafta, 30 = ay
let AKTIVITE_DURUM = 'kapali';     // 'kapali' | 'yukleniyor' | 'hazir' | 'kurulmadi'
let AKTIVITE_ACIK = false;
let AKTIVITE_SIL_ONAY = 0;         // iki aşamalı silme: 0 = normal, 1 = onay bekliyor
let AKTIVITE_SILINIYOR = false;
let AKTIVITE_SIL_SUBE = '';        // onay bekleyen şube (satır başına silme)
let AKTIVITE_SUBE_MESGUL = '';     // silme işlemi süren şube

/** "40 dk" / "2 sa 15 dk" biçiminde okunur süre. */
function aktiviteSureMetni(dakika){
  const d = Math.max(0, Number(dakika) || 0);
  if(d < 60) return d + ' dk';
  const saat = Math.floor(d / 60);
  const kalan = d % 60;
  return kalan ? (saat + ' sa ' + kalan + ' dk') : (saat + ' sa');
}

/** "Şu an içeride" / "12 dk önce" / "Dün 14:20" / "12.09.2026 09:15" */
function aktiviteZamanMetni(iso){
  if(!iso) return 'Hiç girmedi';
  const t = new Date(iso);
  if(isNaN(t)) return '—';
  const fark = Math.floor((Date.now() - t.getTime()) / 60000);
  if(fark < 1) return 'Şu an içeride';
  if(fark < 60) return fark + ' dk önce';
  if(fark < 24*60) return Math.floor(fark/60) + ' saat önce';
  if(fark < 48*60) return 'Dün ' + t.toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'});
  return t.toLocaleDateString('tr-TR') + ' ' +
         t.toLocaleTimeString('tr-TR', {hour:'2-digit', minute:'2-digit'});
}

/** Kartı aç/kapat. Kapalı başlar; şube sayısı arttıkça ayarlar sayfası uzamasın. */
function aktiviteAcKapa(){
  AKTIVITE_ACIK = !AKTIVITE_ACIK;
  AKTIVITE_SIL_ONAY = 0;
  if(AKTIVITE_ACIK) aktiviteYukle(AKTIVITE_GUN);
  else aktiviteRenderla();
}

function aktiviteGunSec(gun){
  AKTIVITE_GUN = gun;
  AKTIVITE_SIL_ONAY = 0;
  aktiviteYukle(gun);
}

/**
 * Özeti Supabase'ten çeker. Fonksiyonlar henüz kurulmamışsa hata fırlatmak
 * yerine "kurulmadi" durumuna geçer; böylece ayarlar ekranı SQL dosyası
 * çalıştırılmadan da açılabilir.
 */
async function aktiviteYukle(gun){
  if(typeof yetkiVarMi === 'function' && !yetkiVarMi('ayarlar')){
    AKTIVITE_DURUM = 'kurulmadi';
    AKTIVITE_LISTESI = [];
    aktiviteRenderla('Bu işlem için Yönetici yetkisi gereklidir.');
    return;
  }
  if(typeof supabaseAktifMi !== 'function' || !supabaseAktifMi()){
    AKTIVITE_DURUM = 'kurulmadi';
    AKTIVITE_LISTESI = [];
    aktiviteRenderla('Bulut senkronizasyonu yapılandırılmadığı için aktivite kaydı okunamıyor.');
    return;
  }

  AKTIVITE_DURUM = 'yukleniyor';
  aktiviteRenderla();
  try{
    const supa = supaBaglantiAl();
    const { data, error } = await supa.rpc('admin_ogretmen_aktivite', { p_gun: gun });
    if(error) throw error;
    AKTIVITE_LISTESI = data || [];
    AKTIVITE_DURUM = 'hazir';
    aktiviteRenderla();
  }catch(e){
    console.debug('aktivite özeti alınamadı', e && e.message);
    AKTIVITE_LISTESI = [];
    AKTIVITE_DURUM = 'kurulmadi';
    aktiviteRenderla();
  }
}

/**
 * Kayıtları siler. Geri alınamadığı için iki aşamalı onay uygulanır:
 * ilk dokunuş düğmeyi "Emin misiniz?" hâline getirir, ikincisi siler.
 */
async function aktiviteSifirla(){
  if(AKTIVITE_SILINIYOR) return;
  if(AKTIVITE_SIL_ONAY === 0){ AKTIVITE_SIL_ONAY = 1; aktiviteRenderla(); return; }

  AKTIVITE_SILINIYOR = true;
  aktiviteRenderla();
  try{
    const supa = supaBaglantiAl();
    const { data, error } = await supa.rpc('admin_ogretmen_aktivite_sil', { p_gun: null });
    if(error) throw error;
    const silinen = Number(data) || 0;
    if(typeof toast === 'function'){
      toast(silinen ? (silinen + ' aktivite kaydı silindi.') : 'Silinecek aktivite kaydı yoktu.', 'ok');
    }
    if(typeof logKaydet === 'function') logKaydet('Öğretmen aktivite kayıtları sıfırlandı', silinen + ' kayıt silindi');
    AKTIVITE_SIL_ONAY = 0;
    AKTIVITE_SILINIYOR = false;
    await aktiviteYukle(AKTIVITE_GUN);
    return;
  }catch(e){
    console.error('aktivite sıfırlanamadı', e);
    /* En sık karşılaşılan iki durum için anlaşılır karşılık üretilir:
       fonksiyon henüz kurulmamış olabilir ya da oturum düşmüş olabilir. */
    const kod = (e && e.code) || '';
    const metin = (e && e.message) || '';
    let aciklama;
    if(kod === 'PGRST202' || /could not find the function|does not exist/i.test(metin)){
      aciklama = 'Silme fonksiyonu bulunamadı. Supabase’te supabase-ogretmen-aktivite.sql dosyasını çalıştırın.';
    }else if(kod === '42501' || /permission denied/i.test(metin)){
      aciklama = 'Yetki reddedildi. Oturumunuz düşmüş olabilir; çıkıp tekrar giriş yapın.';
    }else{
      aciklama = metin || 'Bilinmeyen hata.';
    }
    if(typeof toast === 'function') toast(aciklama, 'err');
  }finally{
    AKTIVITE_SILINIYOR = false;
    AKTIVITE_SIL_ONAY = 0;
    aktiviteRenderla();
  }
}

function aktiviteRenderla(ozelMesaj){
  const kutu = document.getElementById('aktiviteIcerik');
  const ok = document.getElementById('aktiviteOk');
  if(!kutu) return;
  if(ok) ok.textContent = AKTIVITE_ACIK ? '▾' : '▸';

  if(!AKTIVITE_ACIK){ kutu.innerHTML = ''; return; }

  const sekmeler = [{g:1, ad:'Bugün'}, {g:7, ad:'Bu Hafta'}, {g:30, ad:'Bu Ay'}]
    .map(t => `<button type="button" class="akt-sekme${AKTIVITE_GUN===t.g?' secili':''}" onclick="aktiviteGunSec(${t.g})">${t.ad}</button>`)
    .join('');

  let govde;
  if(ozelMesaj){
    govde = `<p class="akt-bos">${escapeHtml(ozelMesaj)}</p>`;
  }else if(AKTIVITE_DURUM === 'kurulmadi'){
    govde = `<p class="akt-bos">Aktivite kaydı henüz kurulmamış. Supabase panelinde
             <b>supabase-ogretmen-aktivite.sql</b> dosyasını çalıştırın.</p>`;
  }else if(AKTIVITE_DURUM === 'yukleniyor'){
    govde = `<p class="akt-bos">Yükleniyor…</p>`;
  }else if(!AKTIVITE_LISTESI.length){
    govde = `<p class="akt-bos">Bu dönemde hiçbir öğretmen panele girmemiş.</p>`;
  }else{
    govde = `<div class="akt-liste">` + AKTIVITE_LISTESI.map(r => `
      <div class="akt-satir">
        <div class="akt-orta">
          <div class="akt-ust">
            <span class="akt-sinif">${escapeHtml(r.sinif || '—')}</span>
            <span class="akt-ogretmen">${escapeHtml(r.ogretmen_adi || 'öğretmen girilmedi')}</span>
          </div>
          <div class="akt-alt">${escapeHtml(aktiviteZamanMetni(r.son_gorulme))} · ${r.oturum_sayisi} giriş</div>
        </div>
        <div class="akt-sure">${escapeHtml(aktiviteSureMetni(r.toplam_dakika))}</div>
        <div class="akt-satir-islem">
          <button type="button" class="akt-satir-sil${AKTIVITE_SIL_SUBE===r.sinif?' onay':''}"
                  onclick="aktiviteSubeSil('${escapeHtml(r.sinif)}')"
                  ${AKTIVITE_SUBE_MESGUL===r.sinif?'disabled':''}
                  title="${escapeHtml(r.sinif)} şubesinin aktivite kayıtlarını sil"
                  aria-label="${escapeHtml(r.sinif)} şubesinin aktivite kayıtlarını sil">
            ${AKTIVITE_SUBE_MESGUL===r.sinif ? 'Siliniyor…'
              : (AKTIVITE_SIL_SUBE===r.sinif ? 'Emin misiniz?' : '✕')}
          </button>
          ${AKTIVITE_SIL_SUBE===r.sinif && AKTIVITE_SUBE_MESGUL!==r.sinif
            ? `<button type="button" class="akt-vazgec" onclick="aktiviteSubeSilVazgec()">Vazgeç</button>`
            : ''}
        </div>
      </div>`).join('') + `</div>`;
  }

  let taban = '';
  if(AKTIVITE_DURUM === 'hazir'){
    const toplam = AKTIVITE_LISTESI.reduce((a,r)=>a + (Number(r.toplam_dakika)||0), 0);
    taban = `
      <div class="akt-taban">
        <span class="akt-toplam">${AKTIVITE_LISTESI.length
          ? ('Toplam ' + aktiviteSureMetni(toplam) + ' · ' + AKTIVITE_LISTESI.length + ' şube')
          : ''}</span>
        <button type="button" class="akt-sil${AKTIVITE_SIL_ONAY===1?' onay':''}"
                onclick="aktiviteSifirla()" ${AKTIVITE_SILINIYOR?'disabled':''}>
          ${AKTIVITE_SILINIYOR ? 'Siliniyor…' : (AKTIVITE_SIL_ONAY===1 ? 'Emin misiniz? Tıklayın' : 'Kayıtları sıfırla')}
        </button>
        ${AKTIVITE_SIL_ONAY===1 ? `<button type="button" class="akt-vazgec" onclick="aktiviteSilVazgec()">Vazgeç</button>` : ''}
      </div>`;
  }

  kutu.innerHTML = `
    <p class="small akt-aciklama">Sınıf öğretmenlerinin öğretmen panelini en son ne zaman açtığı ve panelin
    ekranda açık kaldığı toplam süre. Süre, panelin ön planda olduğu süredir; öğretmenin ekrana bakıp
    bakmadığını ölçmez.</p>
    <div class="akt-sekmeler">
      ${sekmeler}
      <button type="button" class="akt-yenile" onclick="aktiviteYukle(AKTIVITE_GUN)" title="Yenile">↻</button>
    </div>
    ${govde}
    ${taban}`;
}

function aktiviteSilVazgec(){
  AKTIVITE_SIL_ONAY = 0;
  aktiviteRenderla();
}

function aktiviteSubeSilVazgec(){
  AKTIVITE_SIL_SUBE = '';
  aktiviteRenderla();
}

/* Tek bir şubenin aktivite kayıtlarını siler; diğer şubeler etkilenmez.
   İlk dokunuş onay ister, ikinci dokunuş siler. */
async function aktiviteSubeSil(sinif){
  if(!sinif || AKTIVITE_SUBE_MESGUL) return;
  if(AKTIVITE_SIL_SUBE !== sinif){ AKTIVITE_SIL_SUBE = sinif; aktiviteRenderla(); return; }

  const supa = (typeof supaBaglantiAl === 'function') ? supaBaglantiAl() : null;
  if(!supa){
    if(typeof toast === 'function') toast('Bulut bağlantısı yok.', 'err');
    return;
  }
  AKTIVITE_SUBE_MESGUL = sinif;
  aktiviteRenderla();
  try{
    const { data, error } = await supa.rpc('admin_ogretmen_aktivite_sil_sinif', { p_sinif: sinif });
    if(error) throw error;
    const silinen = Number(data) || 0;
    if(typeof toast === 'function'){
      toast(silinen
        ? (sinif + ' şubesinin ' + silinen + ' kaydı silindi.')
        : (sinif + ' şubesinde silinecek kayıt yoktu.'), 'ok');
    }
    if(typeof logKaydet === 'function'){
      logKaydet('Öğretmen aktivite kaydı silindi', sinif + ' — ' + silinen + ' kayıt');
    }
    AKTIVITE_SUBE_MESGUL = '';
    AKTIVITE_SIL_SUBE = '';
    await aktiviteYukle(AKTIVITE_GUN);
    return;
  }catch(e){
    console.error('şube aktivitesi silinemedi', e);
    const kod = (e && e.code) || '';
    const metin = (e && e.message) || '';
    let aciklama;
    if(kod === 'PGRST202' || /could not find the function|does not exist/i.test(metin)){
      aciklama = 'Şube silme fonksiyonu bulunamadı. Supabase’te supabase-yeni-ozellikler.sql dosyasını çalıştırın.';
    }else if(kod === '42501' || /permission denied/i.test(metin)){
      aciklama = 'Yetki reddedildi. Oturumunuz düşmüş olabilir; çıkıp tekrar giriş yapın.';
    }else{
      aciklama = metin || 'Bilinmeyen hata.';
    }
    if(typeof toast === 'function') toast(aciklama, 'err');
  }finally{
    AKTIVITE_SUBE_MESGUL = '';
    AKTIVITE_SIL_SUBE = '';
    aktiviteRenderla();
  }
}
