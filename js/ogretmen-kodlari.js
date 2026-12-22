/* ============================================================
   ÖĞRETMEN ERİŞİM KODLARI
   Ayarlar > Veri Yönetimi sekmesindeki "Öğretmen Erişim Kodları"
   kartını doldurur. Sınıf öğretmenleri, kendilerine verilen kodla
   ogretmen.html sayfasından YALNIZCA kendi şubelerinin listesini
   görebilir (salt-okunur; Excel/yazdırma/fotoğraflı liste alabilir).

   Şubeler artık Sınıf Dağılımı ekranından gelir: kaynak, kura sonucu
   değil öğrenci kayıtlarındaki "sinif" alanıdır. Bu yüzden kodlar da
   şube ADINA bağlıdır ("Anasınıfı/A") ve public.sube_kodlari tablosunda
   tutulur. Öğretmen aynı kodla girer, her zaman güncel listeyi görür;
   yalnızca yeni açılan şubelere kod üretilir.

   KOD VERMENİN İKİ YOLU VAR:
     • Rastgele  — "Rastgele Yenile" düğmesi, sistem kod üretir
                   (public.sube_kodu_yenile).
     • Elle      — "Elle Belirle" düğmesi, kodu siz yazarsınız
                   (public.sube_kodu_ata).
   Her ikisi de supabase-ogretmen-sinif-dagilimi.sql ile tanımlanır.
   Elle verilen kodlar yazdığınız hâliyle saklanır ama girişte
   büyük/küçük harf ayrımı yapılmaz.
============================================================ */

/* Öğretmen sayfasının adresi: bu uygulamayla aynı klasördeki ogretmen.html */
function ogretmenSayfaAdresi(){
  try{ return new URL('ogretmen.html', window.location.href).href; }
  catch(e){ return 'ogretmen.html'; }
}

/** Bir şube için öğretmene gönderilecek hazır mesaj metni. */
function ogretmenKodMesaji(satir){
  return 'Sınıf listeniz: ' + ogretmenSayfaAdresi() + '\n'
    + 'Şube: ' + satir.sube_adi + '\n'
    + 'Kod: ' + satir.kod;
}

/** Metni panoya kopyalar (eski tarayıcılarda yedek yöntemle). */
function ogretmenKodPanoyaKopyala(metin){
  const bitir = ()=>{ if(typeof toast === 'function') toast('Mesaj panoya kopyalandı.'); };
  if(navigator.clipboard && navigator.clipboard.writeText){
    navigator.clipboard.writeText(metin).then(bitir).catch(()=>ogretmenKodPanoyaKopyalaYedek(metin, bitir));
  } else {
    ogretmenKodPanoyaKopyalaYedek(metin, bitir);
  }
}
function ogretmenKodPanoyaKopyalaYedek(metin, bitir){
  const ta = document.createElement('textarea');
  ta.value = metin;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try{ document.execCommand('copy'); bitir(); }
  catch(e){ if(typeof toast === 'function') toast('Kopyalanamadı, kodu elle seçip kopyalayın.','err'); }
  document.body.removeChild(ta);
}

/* Son çekilen liste — kopyala/yenile düğmeleri buradan okur */
let OGRETMEN_KOD_LISTESI = [];
/* Elle kod girilen satırın sırası (-1 = hiçbiri düzenlenmiyor) */
let OGRETMEN_KOD_DUZENLENEN = -1;

/**
 * Kodları Supabase'ten getirir; kodu olmayan şubelere otomatik kod üretir
 * ve tabloyu ekrana basar. Ayarlar sayfasındaki düğme bunu çağırır.
 */
async function ogretmenKodlariGetir(){
  const kutu = document.getElementById('ogretmenKodSonuc');
  if(!kutu) return;

  if(typeof yetkiVarMi === 'function' && !yetkiVarMi('ayarlar')){
    kutu.innerHTML = '<div class="msg err" style="display:block;">Bu işlem için Yönetici yetkisi gereklidir.</div>';
    return;
  }
  if(typeof supabaseAktifMi !== 'function' || !supabaseAktifMi()){
    kutu.innerHTML = '<div class="msg err" style="display:block;">Bulut senkronizasyonu yapılandırılmadığı için kodlar okunamıyor.</div>';
    return;
  }
  const supa = supaBaglantiAl();
  kutu.innerHTML = '<p class="small" style="font-weight:600;">Kodlar hazırlanıyor…</p>';

  try{
    const { data, error } = await supa.rpc('sube_kodlari_tazele');
    if(error) throw error;
    OGRETMEN_KOD_LISTESI = data || [];
    OGRETMEN_KOD_DUZENLENEN = -1;
    ogretmenKodlariRenderla();
  }catch(e){
    console.error(e);
    kutu.innerHTML = '<div class="msg err" style="display:block;">Kodlar alınamadı: '
      + escapeHtml((e && e.message) || 'bilinmeyen hata')
      + '<br><span class="small">Supabase\'te <b>supabase-ogretmen-sinif-dagilimi.sql</b> dosyasını çalıştırdığınızdan emin olun.</span></div>';
  }
}

function ogretmenKodlariRenderla(){
  const kutu = document.getElementById('ogretmenKodSonuc');
  if(!kutu) return;

  if(!OGRETMEN_KOD_LISTESI.length){
    kutu.innerHTML = '<div class="msg err" style="display:block;">Henüz şube bulunamadı. Önce <b>Sınıf Dağılımı</b> sayfasından e-Okul sınıf listesini yükleyin ve bulut senkronizasyonunun tamamlanmasını bekleyin.</div>';
    return;
  }

  const yeniSayisi = OGRETMEN_KOD_LISTESI.filter(r=>r.durum==='YENİ').length;

  const satirlar = OGRETMEN_KOD_LISTESI.map((r,i)=>{
    const duzenleniyor = (OGRETMEN_KOD_DUZENLENEN === i);

    const kodHucresi = duzenleniyor
      ? `<input type="text" id="ogretmenKodInput" value="${escapeHtml(r.kod)}"
                maxlength="24" autocomplete="off" spellcheck="false"
                style="width:100%; min-width:130px; font-family:inherit; font-weight:700; letter-spacing:.04em;"
                onkeydown="ogretmenKodInputTus(event, ${i})">
         <div class="small" id="ogretmenKodUyari" style="margin-top:4px; color:var(--muted);">4–24 karakter · harf, rakam, . _ -</div>`
      : `<span class="mono" style="font-weight:800; letter-spacing:.04em;">${escapeHtml(r.kod)}</span>`;

    const islemHucresi = duzenleniyor
      ? `<button class="btn btn-gold" style="padding:5px 10px; font-size:12px;" onclick="ogretmenKodElleKaydet(${i})">Kaydet</button>
         <button class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="ogretmenKodElleVazgec()">Vazgeç</button>`
      : `<button class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="ogretmenKodKopyala(${i})">Mesajı Kopyala</button>
         <button class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="ogretmenKodElleBasla(${i})">Elle Belirle</button>
         <button class="btn btn-outline" style="padding:5px 10px; font-size:12px;" onclick="ogretmenKodYenile(${i})">Rastgele Yenile</button>`;

    return `
    <tr>
      <td>${escapeHtml(r.sube_adi)}</td>
      <td>${r.ogretmen_adi ? escapeHtml(r.ogretmen_adi) : '<span style="color:var(--muted)">—</span>'}</td>
      <td>${r.ogrenci_sayisi}</td>
      <td style="min-width:150px;">${kodHucresi}</td>
      <td>${r.durum==='YENİ' ? '<span class="pill ok">YENİ — ilet</span>' : '<span class="pill">mevcut</span>'}</td>
      <td style="white-space:nowrap;">${islemHucresi}</td>
    </tr>`;
  }).join('');

  kutu.innerHTML = `
    <div class="msg ok" style="display:block;">
      ${OGRETMEN_KOD_LISTESI.length} şube listelendi${yeniSayisi ? ' — <b>'+yeniSayisi+'</b> şubeye yeni kod üretildi, bunları öğretmenlerine iletin.' : '. Mevcut kodların hiçbiri değişmedi.'}
    </div>
    <p class="small">Öğretmen sayfası: <b>${escapeHtml(ogretmenSayfaAdresi())}</b></p>
    <p class="small"><b>Elle Belirle</b> ile kodu kendiniz yazabilir, <b>Rastgele Yenile</b> ile sisteme ürettirebilirsiniz. Girişte büyük/küçük harf ayrımı yapılmaz.</p>
    <div class="table-wrap" style="max-height:none; margin-top:10px;">
      <table>
        <thead><tr><th>Şube</th><th>Sınıf Öğretmeni</th><th>Mevcut</th><th>Kod</th><th>Durum</th><th>İşlem</th></tr></thead>
        <tbody>${satirlar}</tbody>
      </table>
    </div>`;

  if(OGRETMEN_KOD_DUZENLENEN >= 0){
    const inp = document.getElementById('ogretmenKodInput');
    if(inp){ inp.focus(); inp.select(); }
  }
}

function ogretmenKodKopyala(i){
  const r = OGRETMEN_KOD_LISTESI[i];
  if(!r) return;
  ogretmenKodPanoyaKopyala(ogretmenKodMesaji(r));
}

/* ============================================================
   ELLE KOD BELİRLEME
============================================================ */

/** Kodda izin verilen karakterler: harf (Türkçe dahil), rakam ve . _ - */
const OGRETMEN_KOD_DESENI = /^[A-Za-z0-9çğıöşüÇĞİÖŞÜ._-]+$/;

/** Satırı düzenleme moduna alır. */
function ogretmenKodElleBasla(i){
  if(typeof yetkiVarMi === 'function' && !yetkiVarMi('ayarlar')){
    if(typeof toast === 'function') toast('Bu işlem için Yönetici yetkisi gereklidir.','err');
    return;
  }
  OGRETMEN_KOD_DUZENLENEN = i;
  ogretmenKodlariRenderla();
}

/** Düzenlemeden çıkar, kodu değiştirmez. */
function ogretmenKodElleVazgec(){
  OGRETMEN_KOD_DUZENLENEN = -1;
  ogretmenKodlariRenderla();
}

/** Enter = kaydet, Esc = vazgeç. */
function ogretmenKodInputTus(e, i){
  if(e.key === 'Enter'){ e.preventDefault(); ogretmenKodElleKaydet(i); }
  else if(e.key === 'Escape'){ e.preventDefault(); ogretmenKodElleVazgec(); }
}

/** Girilen kodu tarayıcı tarafında kontrol eder; sorun varsa mesaj döndürür. */
function ogretmenKodDogrula(kod, i){
  const k = (kod || '').trim();
  if(!k) return 'Kod boş olamaz.';
  if(k.length < 4) return 'Kod en az 4 karakter olmalıdır.';
  if(k.length > 24) return 'Kod en fazla 24 karakter olabilir.';
  if(/\s/.test(k)) return 'Kod boşluk içeremez.';
  if(!OGRETMEN_KOD_DESENI.test(k)) return 'Kodda yalnızca harf, rakam ve . _ - kullanılabilir.';
  const kucuk = k.toLocaleLowerCase('tr');
  const cakisan = OGRETMEN_KOD_LISTESI.find((r,j)=> j !== i && (r.kod||'').toLocaleLowerCase('tr') === kucuk);
  if(cakisan) return '“' + cakisan.sube_adi + '” şubesi bu kodu kullanıyor, farklı bir kod yazın.';
  return '';
}

function ogretmenKodUyariGoster(metin){
  const el = document.getElementById('ogretmenKodUyari');
  if(el){
    el.textContent = metin;
    el.style.color = 'var(--danger, #c0392b)';
    el.style.fontWeight = '600';
  }
  if(typeof toast === 'function') toast(metin,'err');
}

/** Elle yazılan kodu Supabase'e kaydeder. */
async function ogretmenKodElleKaydet(i){
  const r = OGRETMEN_KOD_LISTESI[i];
  const inp = document.getElementById('ogretmenKodInput');
  if(!r || !inp) return;

  if(typeof yetkiVarMi === 'function' && !yetkiVarMi('ayarlar')){
    if(typeof toast === 'function') toast('Bu işlem için Yönetici yetkisi gereklidir.','err');
    return;
  }

  const kod = inp.value.trim();
  const hata = ogretmenKodDogrula(kod, i);
  if(hata){ ogretmenKodUyariGoster(hata); inp.focus(); return; }

  if(kod === r.kod){ ogretmenKodElleVazgec(); return; }

  if(!confirm(r.sube_adi + ' şubesinin kodu “' + kod + '” olarak değiştirilecek. Eski kod artık çalışmayacak, yeni kodu öğretmene iletmeniz gerekecek. Onaylıyor musunuz?')) return;

  try{
    const supa = supaBaglantiAl();
    const { data, error } = await supa.rpc('sube_kodu_ata', {
      p_sinif: r.sinif, p_kod: kod
    });
    if(error) throw error;
    r.kod = data || kod;
    r.durum = 'YENİ';
    OGRETMEN_KOD_DUZENLENEN = -1;
    ogretmenKodlariRenderla();
    if(typeof toast === 'function') toast('Kod kaydedildi: ' + r.kod);
    if(typeof logKaydet === 'function') logKaydet('Öğretmen kodu elle belirlendi', r.sube_adi);
  }catch(e){
    console.error(e);
    const m = (e && e.message) || '';
    if(/sube_kodu_ata/i.test(m) || (e && e.code === 'PGRST202')){
      ogretmenKodUyariGoster('Elle kod atama fonksiyonu bulunamadı. Supabase’te supabase-ogretmen-sinif-dagilimi.sql dosyasını çalıştırın.');
    } else {
      ogretmenKodUyariGoster(m || 'Kod kaydedilemedi.');
    }
  }
}

/** Tek bir şubenin kodunu sistemin ürettiği rastgele kodla değiştirir. */
async function ogretmenKodYenile(i){
  const r = OGRETMEN_KOD_LISTESI[i];
  if(!r) return;
  if(typeof yetkiVarMi === 'function' && !yetkiVarMi('ayarlar')){
    if(typeof toast === 'function') toast('Bu işlem için Yönetici yetkisi gereklidir.','err');
    return;
  }
  if(!confirm(r.sube_adi + ' şubesine rastgele yeni bir kod verilecek. Eski kod artık çalışmayacak, yeni kodu öğretmene iletmeniz gerekecek. Onaylıyor musunuz?')) return;

  try{
    const supa = supaBaglantiAl();
    const { data, error } = await supa.rpc('sube_kodu_yenile', { p_sinif: r.sinif });
    if(error) throw error;
    r.kod = data;
    r.durum = 'YENİ';
    OGRETMEN_KOD_DUZENLENEN = -1;
    ogretmenKodlariRenderla();
    if(typeof toast === 'function') toast('Yeni kod: ' + data);
    if(typeof logKaydet === 'function') logKaydet('Öğretmen kodu yenilendi', r.sube_adi);
  }catch(e){
    console.error(e);
    if(typeof toast === 'function') toast('Kod yenilenemedi.','err');
  }
}
