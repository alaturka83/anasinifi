/* ============================================================
   ÖĞRENCİ YÖNETİMİ (foto yükleme, kayıt, panel, liste, toplu foto, arşiv, istatistik)
   Doğrulama kuralları js/validation.js'te, genel yardımcılar (temizMetin,
   escapeHtml, AY_ISIMLERI vb.) js/utils.js'tedir.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

let AKTIF_PROFIL_KIMLIK = {kimlikfoto:'', profilfoto:''}; 

/* Öğrenci (kimlik/profil) fotoğrafları için sıkıştırma ayarları — tek yerden
   ayarlanır. localStorage'ın tarayıcı başına sınırlı olması (genelde 5-10 MB)
   nedeniyle, kimlik kartı/vesikalık gibi zaten küçük basılan görseller için
   500px/%82 yerine 420px/%72 kullanılır: gözle fark edilmeyecek bir kalite
   kaybıyla öğrenci başına ortalama depolama alanını yaklaşık yarıya indirir,
   böylece "tarayıcı depolama alanı doldu" hatasına çok daha geç varılır. */
const FOTO_MAX_BOYUT = 420;
const FOTO_KALITE = 0.72;

/* ============================================================
   FOTO YÜKLEME (görseller otomatik küçültülüp sıkıştırılır)
============================================================ */
function resimSikistir(file, maxBoyut, kalite, format){
  return new Promise((resolve, reject)=>{
    if(!file.type || !file.type.startsWith('image/')){ reject(new Error('Geçersiz dosya türü')); return; }
    const reader = new FileReader();
    reader.onload = function(e){
      const img = new Image();
      img.onload = function(){
        let w = img.width, h = img.height;
        if(w > maxBoyut || h > maxBoyut){
          if(w >= h){ h = Math.round(h * maxBoyut / w); w = maxBoyut; }
          else { w = Math.round(w * maxBoyut / h); h = maxBoyut; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        // JPEG saydamlığı (alfa kanalını) desteklemez; tarayıcı saydam alanları
        // varsayılan olarak SİYAH dolgu ile dolduruyordu (logo/QR PNG'lerinde
        // arka planın siyah çıkması buradan kaynaklanıyordu). Saydamlığın
        // korunması istenen görseller (ör. logo, sosyal medya QR kodu) için
        // format='png' geçilerek PNG olarak dışa aktarılır; diğer tüm
        // görseller (öğrenci fotoğrafları) eskisi gibi sıkıştırılmış JPEG kalır.
        if(format === 'png'){ resolve(canvas.toDataURL('image/png')); return; }
        resolve(canvas.toDataURL('image/jpeg', kalite || 0.82));
      };
      img.onerror = ()=>reject(new Error('Görsel okunamadı'));
      img.src = e.target.result;
    };
    reader.onerror = ()=>reject(new Error('Dosya okunamadı'));
    reader.readAsDataURL(file);
  });
}
function fotoYukle(input, tip){
  const file = input.files[0];
  if(!file) return;
  resimSikistir(file, FOTO_MAX_BOYUT, FOTO_KALITE).then(dataUrl=>{
    AKTIF_PROFIL_KIMLIK[tip] = dataUrl;
    elGorselYaz(document.getElementById('box_'+tip), dataUrl);
  }).catch(()=>toast('Görsel yüklenemedi. Lütfen başka bir dosya deneyin.','err'));
}
/** Yeni Kayıt formunda henüz kaydedilmemiş, seçilmiş bir fotoğrafı kaldırır. */
function fotoKaldir(tip){
  AKTIF_PROFIL_KIMLIK[tip] = '';
  elMetinYaz(document.getElementById('box_'+tip), 'Fotoğraf yüklenmedi');
}
function logoYukle(input){
  const file = input.files[0];
  if(!file) return;
  resimSikistir(file, 320, 0.88, 'png').then(dataUrl=>{
    AYAR.logo = dataUrl;
    const ok = ayarlariKaydet(AYAR); // anında kaydet: sayfa/navigasyon farkı olmadan tüm kimlik kartlarında görünsün
    elGorselYaz(document.getElementById('box_logo'), dataUrl);
    topLogoGuncelle();
    if(typeof loginLogoGuncelle === 'function') loginLogoGuncelle();
    if(ok) toast('Logo yüklendi ve kaydedildi.');
  }).catch(()=>toast('Logo yüklenemedi. Lütfen başka bir görsel deneyin.','err'));
}
/** Ayarlar sayfasında yüklenen kurum fotoğrafını sıkıştırıp kaydeder; giriş
    ekranının sağ panelinde, kurum adının üstündeki çerçevede gösterilir. */
function kurumFotoYukle(input){
  const file = input.files[0];
  if(!file) return;
  resimSikistir(file, 480, 0.82).then(dataUrl=>{
    AYAR.kurumFoto = dataUrl;
    const ok = ayarlariKaydet(AYAR);
    elGorselYaz(document.getElementById('box_kurumfoto'), dataUrl);
    if(typeof loginKurumFotoGuncelle === 'function') loginKurumFotoGuncelle();
    if(ok) toast('Kurum fotoğrafı yüklendi ve kaydedildi.');
  }).catch(()=>toast('Fotoğraf yüklenemedi. Lütfen başka bir görsel deneyin.','err'));
}
/** Ayarlar sayfasında yüklenen sosyal medya QR görselini sıkıştırıp kaydeder;
    kayıt dökümü çıktısının üst köşesinde gösterilir (js/print.js). */
function sosyalQRYukle(input){
  const file = input.files[0];
  if(!file) return;
  resimSikistir(file, 320, 0.9, 'png').then(dataUrl=>{
    AYAR.sosyalQR = dataUrl;
    const ok = ayarlariKaydet(AYAR);
    elGorselYaz(document.getElementById('box_sosyalqr'), dataUrl);
    if(ok) toast('Sosyal medya QR kodu kaydedildi.');
  }).catch(()=>toast('QR görseli yüklenemedi. Lütfen başka bir görsel deneyin.','err'));
}

/* ============================================================
   T.C. KİMLİK NO — CANLI DOĞRULAMA
   Kullanıcı yazarken (hem Yeni Kayıt hem Düzenle formunda, her iki rol
   için de aynı şekilde) rakam olmayan karakterleri temizler; 11 hane
   tamamlanınca T.C. algoritmasına göre geçersizse anında kırmızı bir
   uyarı gösterir ve alanı kırmızı çerçeveli işaretler. Bu, kaydetme
   anındaki asıl doğrulamanın (yeniKayitFormVerisiDogrula /
   duzenlemeVerisiDogrula — js/validation.js) YERİNE değil, ONUN
   YANINDA erken/anlık bir geri bildirim sağlar; hatalı T.C. yine de
   yalnızca kaydetme anında kesin olarak reddedilir. "Yabancı uyruklu"
   işaretliyse T.C. algoritması uygulanmaz (yabancılar bu formatta
   numaraya sahip olmayabilir), bu yüzden checkbox değişince de
   yeniden kontrol edilir.
============================================================ */
function tcCanliKontrol(inputId, uyariId, yabanciId){
  const inputEl = document.getElementById(inputId);
  const uyariEl = document.getElementById(uyariId);
  if(!inputEl || !uyariEl) return;
  const temiz = tcDuzenle(inputEl.value).slice(0,11);
  if(temiz !== inputEl.value) inputEl.value = temiz;
  const yabanciEl = yabanciId ? document.getElementById(yabanciId) : null;
  const yabanciMi = yabanciEl && yabanciEl.checked;
  const gecersiz = temiz.length===11 && !yabanciMi && !tcKimlikDogrula(temiz);
  uyariEl.style.display = gecersiz ? '' : 'none';
  inputEl.classList.toggle('gecersiz-alan', gecersiz);
}

/* ============================================================
   YENİ KAYIT — CANLI ÖZET, İLERLEME ÇUBUĞU VE KLAVYE KISAYOLLARI
   Sağ taraftaki "Kayıt Özeti" kartını ve formun üstündeki ilerleme
   çubuğunu, kullanıcı yazdıkça anlık olarak günceller. Ayrıca sağdaki
   "Klavye Kısayolları" kartında gösterilen Ctrl+S (kaydet) ve Esc
   (temizle) kısayollarını gerçekten çalışır hale getirir.
============================================================ */
/** Bir özet satırının değerini ve "dolu" (yeşil tik) durumunu günceller. */
function ozetSatirYaz(id, deger){
  const el = document.getElementById('ozet_'+id);
  if(!el) return;
  const satir = el.closest('.ozet-satir');
  const doluMu = !!(deger && String(deger).trim());
  el.textContent = doluMu ? deger : '-';
  if(satir) satir.dataset.dolu = doluMu ? 'true' : 'false';
}
/** Kayıt Özeti kartını ve ilerleme çubuğunu formdaki güncel değerlere göre yeniden hesaplar. */
function kayitOzetGuncelle(){
  const kayitTarihiEl = document.getElementById('f_kayitTarihi');
  if(!kayitTarihiEl) return; // Yeni Kayıt sayfası henüz DOM'da değilse sessizce çık
  ozetSatirYaz('adsoyad', document.getElementById('f_adsoyad').value.trim());
  ozetSatirYaz('tc', document.getElementById('f_tc').value.trim());
  ozetSatirYaz('dogum', formatTarih(document.getElementById('f_dogum').value));
  ozetSatirYaz('grup', document.getElementById('f_grup').value);
  ozetSatirYaz('cinsiyet', document.getElementById('f_cinsiyet').value);
  ozetSatirYaz('uyruk', document.getElementById('f_yabanci').checked ? 'Yabancı' : 'Türk');
  ozetSatirYaz('telefon', document.getElementById('f_telefon').value.trim());
  ozetSatirYaz('babaadi', document.getElementById('f_babaadi').value.trim());
  ozetSatirYaz('babameslek', document.getElementById('f_babameslek').value.trim());
  ozetSatirYaz('anneadi', document.getElementById('f_anneadi').value.trim());
  ozetSatirYaz('annemeslek', document.getElementById('f_annemeslek').value.trim());
  ozetSatirYaz('ozeldurum', document.getElementById('f_ozeldurum').value.trim());
  ozetSatirYaz('kayittarihi', kayitTarihiEl.value);

  // İlerleme çubuğu: zorunlu (*) alanların kaçının doldurulduğunu gösterir.
  const zorunluAlanlar = ['f_tc','f_dogum','f_adsoyad','f_grup','f_cinsiyet','f_telefon','f_babaadi','f_babameslek','f_anneadi','f_annemeslek','f_ozeldurum'];
  const doluSayisi = zorunluAlanlar.filter(id=>{
    const el = document.getElementById(id);
    return el && el.value.trim();
  }).length;
  const yuzde = Math.round((doluSayisi / zorunluAlanlar.length) * 100);
  const dolguEl = document.getElementById('kayitIlerlemeDolgu');
  const metinEl = document.getElementById('kayitIlerlemeMetin');
  if(dolguEl) dolguEl.style.width = yuzde+'%';
  if(metinEl) metinEl.textContent = '%'+yuzde+' tamamlandı';
}
/* Sağdaki "Klavye Kısayolları" kartında gösterilen kısayolları gerçekten
   etkinleştirir — yalnızca Yeni Kayıt sayfası aktifken çalışır. */
document.addEventListener('keydown', function(e){
  const sayfa = document.getElementById('page-yenikayit');
  if(!sayfa || !sayfa.classList.contains('active')) return;
  if((e.ctrlKey || e.metaKey) && e.key.toLowerCase()==='s'){
    e.preventDefault();
    kaydetOgrenci();
  } else if(e.key === 'Escape'){
    formuTemizle();
  }
});
function formuTemizle(){
  ['f_tc','f_adsoyad','f_telefon','f_babaadi','f_babameslek','f_anneadi','f_annemeslek','f_ozeldurum','f_ozelNot','f_dogum'].forEach(id=>document.getElementById(id).value='');
  document.getElementById('f_grup').value='';
  document.getElementById('f_cinsiyet').value='';
  document.getElementById('f_yabanci').checked=false;
  document.getElementById('f_yedek').checked=false;
  if(document.getElementById('f_dortYas')) document.getElementById('f_dortYas').checked=false;
  if(document.getElementById('f_ekstraYedek')) document.getElementById('f_ekstraYedek').checked=false;
  if(document.getElementById('ekYedekSatiri')) document.getElementById('ekYedekSatiri').style.display='none';
  document.getElementById('f_kayitTarihi').value = new Date().toLocaleString('tr-TR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  AKTIF_PROFIL_KIMLIK = {kimlikfoto:'', profilfoto:''};
  document.getElementById('f_tcUyari').style.display='none';
  document.getElementById('f_tc').classList.remove('gecersiz-alan');
  elMetinYaz(document.getElementById('box_kimlikfoto'), 'Fotoğraf yüklenmedi');
  elMetinYaz(document.getElementById('box_profilfoto'), 'Fotoğraf yüklenmedi');
  document.getElementById('kayitMsg').className='msg';
  kayitOzetGuncelle();
}
function kayitMesaj(txt, tip){
  const el = document.getElementById('kayitMsg');
  el.textContent = txt; el.className = 'msg '+tip;
}
/* Kayıt Tarihi/Saati alanını (elle değiştirilmiş olsa bile) şu anki an ile
   yeniden doldurur — "↻ Şimdiye ayarla" bağlantısı tarafından çağrılır. */
function kayitTarihiSimdiyeAyarla(){
  const el = document.getElementById('f_kayitTarihi');
  if(!el) return;
  el.value = new Date().toLocaleString('tr-TR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
  kayitOzetGuncelle();
}
/* ---- Veri hazırlama: yeni kayıt formundaki alanları okur ---- */
function yeniKayitFormVerisiOku(){
  return {
    tc: tcDuzenle(document.getElementById('f_tc').value),
    dogum: document.getElementById('f_dogum').value,
    grup: document.getElementById('f_grup').value,
    adsoyad: document.getElementById('f_adsoyad').value.trim(),
    cinsiyet: document.getElementById('f_cinsiyet').value,
    telefon: telefonDuzenle(document.getElementById('f_telefon').value),
    babaadi: document.getElementById('f_babaadi').value.trim(),
    babameslek: document.getElementById('f_babameslek').value.trim(),
    anneadi: document.getElementById('f_anneadi').value.trim(),
    annemeslek: document.getElementById('f_annemeslek').value.trim(),
    ozeldurum: document.getElementById('f_ozeldurum').value.trim(),
    ozelnot: document.getElementById('f_ozelNot').value.trim(),
    kayittarihi: document.getElementById('f_kayitTarihi').value.trim(),
    yabanci: document.getElementById('f_yabanci').checked,
    yedek: document.getElementById('f_yedek').checked,
    ekstraYedek: document.getElementById('f_ekstraYedek') ? document.getElementById('f_ekstraYedek').checked : false,
    // 4 Yaş Grubu: Sabah/Öğle seçiminden BAĞIMSIZ ek bir işarettir (zaman dilimi
    // seçimi olduğu gibi kalır). İşaretli öğrenciler diğerlerinden ayrı, kendi
    // aralarında ve kendi öğretmenlerine göre kura ile dağıtılır — bkz. js/kura.js kuraCekDortYas().
    dortYas: document.getElementById('f_dortYas') ? document.getElementById('f_dortYas').checked : false
  };
}

/* Yeni kayıt formunda "Grubu" seçimi değişince, "diğer grubun yedek listesine de
   ekle" satırının görünürlüğünü ve etiketini günceller (ör. Sabah seçiliyse
   "Ayrıca Öğle yedek listesine de ekle" yazar). Kontenjan dolu olduğunda
   öğrenciyi bir gruba kaydedip aynı anda diğer grubun yedeğinde de
   bekletebilmek için kullanılır. */
function grupDegisti(){
  const grup = document.getElementById('f_grup').value;
  const satir = document.getElementById('ekYedekSatiri');
  if(!satir) return;
  if(grup==='Sabah' || grup==='Öğle'){
    const karsi = grup==='Sabah' ? 'Öğle' : 'Sabah';
    document.getElementById('f_ekstraYedekLabel').textContent = 'Ayrıca '+karsi+' grubunun yedek listesine de ekle';
    satir.style.display = '';
  } else {
    satir.style.display = 'none';
    document.getElementById('f_ekstraYedek').checked = false;
  }
}

/* ---- Kayıt: doğrulanmış veriden bir öğrenci nesnesi oluşturur ---- */
function yeniKayitNesnesiOlustur(v){
  const ozelTarih = v.kayittarihi ? kayitTarihiSaatiCoz(v.kayittarihi) : null;
  return {
    id: uuidUret(),
    sira: OGRENCILER.length+1,
    tc: v.tc, dogumTarihi: v.dogum, grup: v.grup, adSoyad: trBuyuk(v.adsoyad), cinsiyet: v.cinsiyet, telefon: v.telefon,
    babaAdi: trBuyuk(v.babaadi), babaMeslek: trBuyuk(v.babameslek), anneAdi: trBuyuk(v.anneadi), anneMeslek: trBuyuk(v.annemeslek),
    ozelDurum: trBuyuk(v.ozeldurum), ozelNot: trBuyukCokSatir(v.ozelnot), uyruk: v.yabanci ? 'Yabancı' : 'Türk', yedek: v.yedek,
    dortYas: !!v.dortYas,
    kimlikFoto: AKTIF_PROFIL_KIMLIK.kimlikfoto || '', profilFoto: AKTIF_PROFIL_KIMLIK.profilfoto || '',
    evrakTeslim: false, aidatYatir: false, kayitTarihi: (ozelTarih || new Date()).toISOString(),
    ekleyenRol: (typeof aktifRol === 'function' ? aktifRol() : null) || 'Bilinmiyor'
  };
}

/* ---- Orkestrasyon: oku -> doğrula -> kaydet -> ekranı güncelle ---- */
/** Yeni öğrenci kayıt formunu okur, doğrular, kaydeder ve ekranı/log'u günceller (orkestrasyon). */
function kaydetOgrenci(){
  const v = yeniKayitFormVerisiOku();

  const hatalar = yeniKayitFormVerisiDogrula(v);
  if(hatalar.length){ kayitHataPenceresiAc(hatalar); return; }

  const kayit = yeniKayitNesnesiOlustur(v);
  OGRENCILER.push(kayit);
  const ok = ogrencileriKaydet(OGRENCILER);
  if(!ok){ OGRENCILER.pop(); return; }
  fotografGuncelle(kayit.id, 'kimlik', kayit.kimlikFoto);
  fotografGuncelle(kayit.id, 'profil', kayit.profilFoto);
  logKaydet('Öğrenci eklendi', v.adsoyad+' (T.C. '+v.tc+')');

  if(v.ekstraYedek && !v.yedek && (v.grup==='Sabah' || v.grup==='Öğle')){
    const karsiGrup = v.grup==='Sabah' ? 'Öğle' : 'Sabah';
    const ekKayit = Object.assign({}, kayit, {
      id: uuidUret(),
      sira: OGRENCILER.length+1, grup: karsiGrup, yedek: true
    });
    OGRENCILER.push(ekKayit);
    ogrencileriKaydet(OGRENCILER);
    fotografGuncelle(ekKayit.id, 'kimlik', ekKayit.kimlikFoto);
    fotografGuncelle(ekKayit.id, 'profil', ekKayit.profilFoto);
    logKaydet('Yedek listeye eklendi', v.adsoyad+' (T.C. '+v.tc+') — '+karsiGrup+' grubu yedek listesine de eklendi.');
  }

  formuTemizle();
  panelRenderla();
  kayitBasariPenceresiAc(kayit);
}

/* ============================================================
   PANEL
============================================================ */
/* ---- Panel/istatistik kartlarındaki küçük "kız / erkek" alt rozetleri.
   Her rozet kendi başına çift tıklanabilir: ilgili alt listeyi (ör. yalnızca
   sabah grubundaki kızlar) ayrı bir pencerede açar. event.stopPropagation()
   ile üst karttaki çift tıklama tetiklenmez. */
function cinsiyetRozetleri(kizSayi, kizAnahtar, erkekSayi, erkekAnahtar){
  return `<div class="stat-alt">
      <span class="stat-chip kiz" ondblclick="event.stopPropagation(); istatistikDetayGoster('${kizAnahtar}')" title="Listeyi görmek için çift tıklayın">👧 ${kizSayi} kız</span>
      <span class="stat-chip erkek" ondblclick="event.stopPropagation(); istatistikDetayGoster('${erkekAnahtar}')" title="Listeyi görmek için çift tıklayın">👦 ${erkekSayi} erkek</span>
    </div>`;
}

/* ============================================================
   PANO KART ÜRETİCİLERİ
   Kontrol Paneli ve İstatistik Panosu aynı iki bileşeni paylaşır:
   "grup kartı" (mevcut + cinsiyet oranı + kontenjan doluluğu) ve
   "mini kart" (tek satırlık takip metriği). Böylece iki menü aynı
   görsel dili konuşur ve kart yükseklikleri hizalı kalır.
============================================================ */

/** Bir sayıyı toplama oranlayıp yüzde döner (sıfıra bölmeye karşı korumalı). */
function panoYuzde(deger, toplam){ return toplam > 0 ? Math.round((deger/toplam)*100) : 0; }

/**
 * Grup kartı (Toplam / Sabah / Öğle / 4 Yaş).
 * @param {object} c - {etiket, sayi, ikon, renk, bg, anahtar, kiz, erkek,
 *   kizAnahtar, erkekAnahtar, limit, not}
 */
function grupKartiHTML(c){
  const toplamCins = (c.kiz||0) + (c.erkek||0);
  const kizPct = panoYuzde(c.kiz||0, toplamCins);
  const cinsBloku = toplamCins ? `
      <div class="cins-olcu">
        <div class="cins-cubuk" title="${c.kiz} kız · ${c.erkek} erkek">
          <i class="kiz" style="width:${kizPct}%"></i><i class="erkek" style="width:${100-kizPct}%"></i>
        </div>
        <div class="cins-sayilar">
          <span class="kiz" ondblclick="event.stopPropagation(); istatistikDetayGoster('${c.kizAnahtar}')" title="Listeyi görmek için çift tıklayın">${c.kiz} kız</span>
          <span class="erkek" ondblclick="event.stopPropagation(); istatistikDetayGoster('${c.erkekAnahtar}')" title="Listeyi görmek için çift tıklayın">${c.erkek} erkek</span>
        </div>
      </div>` : '<div class="cins-olcu"><div class="cins-cubuk"></div><div class="cins-sayilar"><span style="color:var(--muted)">Kayıt yok</span></div></div>';

  let altBlok;
  if(c.limit){
    const pct = Math.min(100, panoYuzde(c.sayi, c.limit));
    const dolu = c.sayi >= c.limit;
    altBlok = `
      <div class="kontenjan-blok${dolu ? ' dolu' : ''}">
        <div class="kontenjan-cubuk"><i style="width:${pct}%"></i></div>
        <div class="kontenjan-metin"><span>Kontenjan</span><b>${c.sayi} / ${c.limit}</b></div>
      </div>`;
  } else {
    altBlok = `<div class="kontenjan-yok">${escapeHtml(c.not || 'Kontenjan sınırsız')}</div>`;
  }

  return `
    <div class="grup-kart" style="--kart-renk:${c.renk}; --kart-bg:${c.bg};"
         ondblclick="istatistikDetayGoster('${c.anahtar}')" title="Listeyi görmek için çift tıklayın">
      <div class="grup-kart-ust">
        <div>
          <div class="grup-kart-etiket">${c.etiket}</div>
          <div class="grup-kart-sayi">${c.sayi}</div>
        </div>
        <div class="grup-kart-ikon">${c.ikon}</div>
      </div>
      ${cinsBloku}
      ${altBlok}
    </div>`;
}

/**
 * Mini kart (tek satırlık takip metriği).
 * @param {object} c - {ikon, sayi, etiket, anahtar, rozet, rozetSinif, rozetAnahtar, metinMi}
 */
function miniKartHTML(c){
  const rozet = c.rozet
    ? `<span class="mini-rozet ${c.rozetSinif||''}"${c.rozetAnahtar ? ` ondblclick="event.stopPropagation(); istatistikDetayGoster('${c.rozetAnahtar}')" title="Listeyi görmek için çift tıklayın"` : ''}>${c.rozet}</span>`
    : '';
  const tiklama = c.anahtar
    ? ` ondblclick="istatistikDetayGoster('${c.anahtar}')" title="Listeyi görmek için çift tıklayın"`
    : '';
  return `
    <div class="mini-kart"${tiklama}>
      <div class="mini-ikon">${c.ikon}</div>
      <div class="mini-govde">
        <div class="mini-sayi${c.metinMi ? ' metin' : ''}">${c.sayi}</div>
        <div class="mini-etiket">${c.etiket}</div>
      </div>
      ${rozet}
    </div>`;
}

/** İki panoda da kullanılan bölüm sarmalayıcısı. */
function panoBolumHTML(baslik, ozet, gridSinif, icerik){
  return `
    <div class="pano-bolum">
      <div class="pano-bolum-baslik"><h4>${escapeHtml(baslik)}</h4><span>${escapeHtml(ozet||'')}</span></div>
      <div class="pano-grid ${gridSinif}">${icerik}</div>
    </div>`;
}

/** İki panonun da üst kısmında yer alan 4 grup kartını üretir. */
function panoGrupKartlariHTML(d){
  return [
    grupKartiHTML({etiket:'Toplam Öğrenci', sayi:d.toplam, ikon:'👥', renk:'var(--navy3)', bg:'#EDF1F7', anahtar:'toplam',
      kiz:d.kiz, erkek:d.erkek, kizAnahtar:'kiz', erkekAnahtar:'erkek', limit:0,
      not:d.yedek ? (d.yedek+' öğrenci yedek listesinde, mevcuda dahil değil') : 'Yedek listesi mevcuda dahil değil'}),
    grupKartiHTML({etiket:'Sabah Grubu', sayi:d.sabah, ikon:'☀️', renk:'#C9922A', bg:'#FBF3E3', anahtar:'sabah',
      kiz:d.sabahKiz, erkek:d.sabahErkek, kizAnahtar:'sabahKiz', erkekAnahtar:'sabahErkek', limit:d.limitSabah}),
    grupKartiHTML({etiket:'Öğle Grubu', sayi:d.ogle, ikon:'🌙', renk:'var(--gold)', bg:'#E6F2F0', anahtar:'ogle',
      kiz:d.ogleKiz, erkek:d.ogleErkek, kizAnahtar:'ogleKiz', erkekAnahtar:'ogleErkek', limit:d.limitOgle}),
    grupKartiHTML({etiket:'4 Yaş Grubu', sayi:d.dortYas, ikon:'🧒', renk:'#7A5AB8', bg:'#F1EDFA', anahtar:'dortYas',
      kiz:d.dortYasKiz, erkek:d.dortYasErkek, kizAnahtar:'dortYasKiz', erkekAnahtar:'dortYasErkek', limit:d.limitDortYas,
      not:'Sabah/Öğle kontenjanından bağımsız'})
  ].join('');
}

/* ---- Kart altındaki "Kontenjan: 16 / 20" satırı. Ayarlar'da o grup için bir
   kontenjan girilmemişse (0 = sınırsız) hiçbir şey gösterilmez; kontenjan
   dolduğunda satır uyarı rengine döner. ---- */
function kontenjanNotu(mevcut, limit){
  if(!limit) return '';
  const dolu = mevcut >= limit;
  return `<div class="stat-not${dolu ? ' dolu' : ''}" title="${dolu ? 'Kontenjan dolu' : 'Kalan kontenjan: '+(limit-mevcut)}">Kontenjan: ${mevcut} / ${limit}</div>`;
}

function panelRenderla(){
  const aktif = OGRENCILER.filter(o=>!o.yedek);
  const kizMi = o=>temizMetin(o.cinsiyet)==='kiz';
  const erkekMi = o=>temizMetin(o.cinsiyet)==='erkek';

  const sabahListe = aktif.filter(o=>o.grup==='Sabah');
  const ogleListe = aktif.filter(o=>o.grup==='Öğle');
  const dortYasListe = aktif.filter(o=>o.dortYas);

  const d = {
    toplam: aktif.length,
    kiz: aktif.filter(kizMi).length,
    erkek: aktif.filter(erkekMi).length,
    sabah: sabahListe.length,
    sabahKiz: sabahListe.filter(kizMi).length,
    sabahErkek: sabahListe.filter(erkekMi).length,
    ogle: ogleListe.length,
    ogleKiz: ogleListe.filter(kizMi).length,
    ogleErkek: ogleListe.filter(erkekMi).length,
    dortYas: dortYasListe.length,
    dortYasKiz: dortYasListe.filter(kizMi).length,
    dortYasErkek: dortYasListe.filter(erkekMi).length,
    yedek: OGRENCILER.filter(o=>o.yedek).length,
    limitSabah: (AYAR && AYAR.kontenjanSabah)||0,
    limitOgle: (AYAR && AYAR.kontenjanOgle)||0,
    limitDortYas: (AYAR && AYAR.kontenjanDortYas)||0
  };

  const evrakEksik = aktif.filter(o=>!o.evrakTeslim).length;
  const aidatEksik = aktif.filter(o=>!o.aidatYatir).length;
  const profilVar = aktif.filter(o=>!!o.profilFoto).length;
  const profilYok = d.toplam - profilVar;
  const profilYuzde = panoYuzde(profilVar, d.toplam);

  const miniler = [
    miniKartHTML({ikon:'👦', sayi:d.erkek, etiket:'Erkek Öğrenci', anahtar:'erkek',
      rozet:'%'+panoYuzde(d.erkek, d.toplam)}),
    miniKartHTML({ikon:'👧', sayi:d.kiz, etiket:'Kız Öğrenci', anahtar:'kiz',
      rozet:'%'+panoYuzde(d.kiz, d.toplam)}),
    miniKartHTML({ikon:'📷', sayi:profilVar, etiket:'Profil Fotoğrafı Yüklü', anahtar:'profilVar',
      rozet: profilYok ? profilYok+' eksik' : '%100 tamam', rozetSinif: profilYok ? 'uyari' : 'ok',
      rozetAnahtar: profilYok ? 'profilYok' : ''}),
    miniKartHTML({ikon:'📄', sayi:evrakEksik, etiket:'Evrağı Eksik', anahtar:'evrakEksik',
      rozet: evrakEksik ? '%'+panoYuzde(d.toplam-evrakEksik, d.toplam)+' teslim' : 'tamam',
      rozetSinif: evrakEksik ? '' : 'ok'}),
    miniKartHTML({ikon:'💳', sayi:aidatEksik, etiket:'Aidatı Eksik', anahtar:'aidatEksik',
      rozet: aidatEksik ? '%'+panoYuzde(d.toplam-aidatEksik, d.toplam)+' yatırıldı' : 'tamam',
      rozetSinif: aidatEksik ? '' : 'ok'}),
    miniKartHTML({ikon:'🗂️', sayi:d.yedek, etiket:'Yedek Listesi', anahtar:'yedek',
      rozet:'kontenjan dışı'})
  ].join('');

  const kontenjanToplam = d.limitSabah + d.limitOgle;
  const ozet = kontenjanToplam
    ? (d.sabah+d.ogle)+' / '+kontenjanToplam+' kontenjan dolu'
    : 'Kontenjan sınırı tanımlı değil';
  const bekleyen = evrakEksik + aidatEksik + profilYok;
  const takipOzeti = bekleyen
    ? bekleyen+' bekleyen işlem · fotoğrafların %'+profilYuzde+'\'i tamam'
    : 'Tüm kayıtlar eksiksiz';

  document.getElementById('panelStats').innerHTML =
    panoBolumHTML('Mevcut Dağılımı', ozet, 'pano-grid-grup', panoGrupKartlariHTML(d)) +
    panoBolumHTML('Takip', takipOzeti, 'pano-grid-mini', miniler);
}

/* ============================================================
   ÖĞRENCİ LİSTESİ
============================================================ */
function listeyiTemizle(){
  document.getElementById('aramaKutu').value='';
  document.getElementById('filtreGrup').value='';
  listeRenderla();
}
/* ---- Ekran güncelleme: tek bir öğrenci satırının HTML'ini üretir ---- */
function listeSatirHTML(o, idx){
  return `
    <tr ondblclick="bilgiGoster('${o.id}')" style="cursor:pointer;" title="Bilgileri görmek için çift tıklayın">
      <td>${idx+1}</td>
      <td>${o.profilFoto ? `<img class="thumb" src="${o.profilFoto}">` : `<div class="thumb" style="display:flex;align-items:center;justify-content:center;color:#999;">-</div>`}</td>
      <td class="mono">${o.tc}</td>
      <td>${escapeHtml(o.adSoyad)}</td>
      <td>${formatTarih(o.dogumTarihi)}</td>
      <td><span class="pill ${o.yedek ? 'yedek' : (o.grup==='Sabah'?'sabah':'ogle')}">${o.yedek ? 'Yedek · '+o.grup : o.grup}</span>${o.dortYas ? ' <span class="pill" title="4 Yaş Grubu">🧒4Y</span>' : ''}</td>
      <td>${o.cinsiyet}</td>
      <td class="mono">${o.telefon}</td>
      <td>${escapeHtml(o.babaAdi)}</td>
      <td>${escapeHtml(o.babaMeslek)}</td>
      <td>${escapeHtml(o.anneAdi)}</td>
      <td>${escapeHtml(o.anneMeslek)}</td>
      <td>${escapeHtml(o.ozelDurum)}</td>
      <td>${o.uyruk||''}</td>
      <td><span class="pill ${o.evrakTeslim?'ok':'no'}" style="cursor:pointer" onclick="toggleAlan('${o.id}','evrakTeslim',this)">${o.evrakTeslim?'Teslim':'Eksik'}</span></td>
      <td><span class="pill ${o.aidatYatir?'ok':'no'}" style="cursor:pointer" onclick="toggleAlan('${o.id}','aidatYatir',this)">${o.aidatYatir?'Yatırıldı':'Eksik'}</span></td>
      <td class="mono">${o.kayitTarihi ? new Date(o.kayitTarihi).toLocaleString('tr-TR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}) : ''}</td>
      <td>
        <button class="icon-btn" title="Düzenle" onclick="duzenleAc('${o.id}')">&#9998;</button>
        <button class="icon-btn" title="Kimlik" onclick="sayfayaGit('kimlik'); kimlikSekmeGoster('tekli'); document.getElementById('kimlikTcAra').value='${o.tc}'; kimlikAra();">&#128100;</button>
        <button class="icon-btn danger" title="Sil" onclick="ogrenciSil('${o.id}')">&#128465;</button>
      </td>
    </tr>
  `;
}
/* ---- Orkestrasyon: filtrelenmiş veriyi al, tabloyu güncelle ---- */
/** Filtrelenmiş öğrenci listesini tabloya render eder (orkestrasyon). */
function listeRenderla(){
  const list = filtreliListeAl();
  document.getElementById('listeSayac').textContent = list.length+' kayıt';
  const body = document.getElementById('listeBody');
  if(list.length===0){
    body.innerHTML = `<tr><td colspan="18"><div class="empty-state"><div class="big">📭</div>Kayıt bulunamadı.</div></td></tr>`;
    return;
  }
  body.innerHTML = list.map((o,idx)=>listeSatirHTML(o, idx)).join('');
}
const listeRenderlaGecikmeli = debounce(listeRenderla, 280);
document.getElementById('aramaKutu').addEventListener('keydown', e=>{
  if(e.key === 'Escape'){
    e.target.value = '';
    listeRenderla();
  }
});
function filtreliListeAl(){
  const q = temizMetin(document.getElementById('aramaKutu').value);
  const qtc = document.getElementById('aramaKutu').value.trim();
  const fgrup = document.getElementById('filtreGrup').value;
  let list = OGRENCILER.slice();
  if(fgrup === 'Yedek'){ list = list.filter(o=>o.yedek); }
  else if(fgrup === 'Sabah' || fgrup === 'Öğle'){ list = list.filter(o=>!o.yedek && o.grup===fgrup); }
  else if(!q){ list = list.filter(o=>!o.yedek); }
  // "Tüm Kayıtlar" seçiliyken bir arama metni girildiyse, yedek listesindeki
  // öğrenciler de arama sonuçlarına dahil edilir (aksi halde bir öğrenci
  // yedekteyse "Tüm Kayıtlar" + arama ile bulunamıyordu — kullanışsızdı).
  if(q){ list = list.filter(o=> temizMetin(o.adSoyad).includes(q) || o.tc.includes(qtc) ); }
  list.sort((a,b)=>(a.kayitTarihi||'').localeCompare(b.kayitTarihi||''));
  return list;
}
function listeYazdir(){
  const fgrup = document.getElementById('filtreGrup').value;
  const list = filtreliListeAl();

  const SAYFA_BASI = 25;
  const toplamSayfa = Math.max(1, Math.ceil(list.length / SAYFA_BASI));
  let sayfalarHTML = '';

  const basliklarHTML = `
    <tr style="background:#101B33; color:#fff;">
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">#</th>
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">T.C. Kimlik No</th>
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Ad Soyad</th>
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Grubu</th>
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Cinsiyet</th>
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Telefon</th>
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Baba Adı</th>
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Baba Mesleği</th>
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Anne Adı</th>
      <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Anne Mesleği</th>
    </tr>`;

  for(let p=0; p<toplamSayfa; p++){
    const parca = list.slice(p*SAYFA_BASI, (p+1)*SAYFA_BASI);
    const rows = parca.map((o,i)=>`
      <tr>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${p*SAYFA_BASI + i + 1}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;" class="mono">${o.tc}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${escapeHtml(o.adSoyad)}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${o.yedek ? 'Yedek · '+o.grup : o.grup}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${o.cinsiyet}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;" class="mono">${o.telefon}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${escapeHtml(o.babaAdi)}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${escapeHtml(o.babaMeslek)}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${escapeHtml(o.anneAdi)}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${escapeHtml(o.anneMeslek)}</td>
      </tr>`).join('') || `<tr><td colspan="10" style="text-align:center;padding:16px;border:1px solid #C9C4B4;">Kayıt bulunamadı.</td></tr>`;

    sayfalarHTML += `
    <div class="liste-print-sayfa" style="padding:10px 4px; ${p<toplamSayfa-1 ? 'page-break-after:always; break-after:page;' : ''}">
      <div style="display:flex; align-items:center; gap:12px; border-bottom:2px solid #101B33; padding-bottom:10px; margin-bottom:14px;">
        ${AYAR.logo ? `<img src="${AYAR.logo}" style="width:44px;height:44px;border-radius:50%;object-fit:cover;border:2px solid #C9A227;">` : ''}
        <div style="flex:1;">
          <div style="font-family:Georgia,serif; font-size:17px; color:#101B33; font-weight:bold;">${escapeHtml(AYAR.kurumAdi)}</div>
          <div style="font-size:11px; color:#6B7280;">Öğrenci Listesi — ${new Date().toLocaleDateString('tr-TR')} · ${list.length} kayıt${fgrup ? ' · '+fgrup+' Grubu' : ''}</div>
        </div>
        <div style="font-size:11px; color:#6B7280;">Sayfa ${p+1} / ${toplamSayfa}</div>
      </div>
      <table style="width:100%; border-collapse:collapse; font-size:11px;">
        <thead>${basliklarHTML}</thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  document.getElementById('listePrintArea').innerHTML = sayfalarHTML;
  window.print();
}
function listeExcelAktar(){
  const list = filtreliListeAl();
  if(list.length===0){ toast('Aktarılacak kayıt bulunamadı.','err'); return; }
  const basliklar = ["TC","Ad Soyad","Doğum Tarihi","Grup","Cinsiyet","Telefon","Baba Adı","Baba Mesleği","Anne Adı","Anne Mesleği","Özel Durum","Özel Not","Uyruk","Kaydı Yapan"];
  const thStil = 'background:#101B33;color:#FFFFFF;font-weight:bold;border:1px solid #101B33;padding:6px 8px;text-align:left;';
  const tdStil = 'border:1px solid #B7B2A0;padding:5px 8px;';
  const metinStil = "mso-number-format:'\\@';";

  const satirlar = list.map((o,i)=>{
    const zebra = i%2===1 ? 'background:#F3F0E6;' : 'background:#FFFFFF;';
    return `<tr>
      <td style="${tdStil}${zebra}${metinStil}">${o.tc}</td>
      <td style="${tdStil}${zebra}">${escapeHtml(o.adSoyad)}</td>
      <td style="${tdStil}${zebra}${metinStil}">${formatTarih(o.dogumTarihi)}</td>
      <td style="${tdStil}${zebra}">${o.grup}</td>
      <td style="${tdStil}${zebra}">${o.cinsiyet}</td>
      <td style="${tdStil}${zebra}${metinStil}">${o.telefon}</td>
      <td style="${tdStil}${zebra}">${escapeHtml(o.babaAdi)}</td>
      <td style="${tdStil}${zebra}">${escapeHtml(o.babaMeslek)}</td>
      <td style="${tdStil}${zebra}">${escapeHtml(o.anneAdi)}</td>
      <td style="${tdStil}${zebra}">${escapeHtml(o.anneMeslek)}</td>
      <td style="${tdStil}${zebra}">${escapeHtml(o.ozelDurum)}</td>
      <td style="${tdStil}${zebra}">${escapeHtml(o.ozelNot||'')}</td>
      <td style="${tdStil}${zebra}">${o.uyruk||''}</td>
      <td style="${tdStil}${zebra}">${escapeHtml(o.ekleyenRol||'')}</td>
    </tr>`;
  }).join('');

  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
  <head><meta charset="UTF-8">
  <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
  <x:Name>Öğrenci Listesi</x:Name>
  <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
  </x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
  </head>
  <body>
    <table border="1" style="border-collapse:collapse;font-family:Calibri,Arial,sans-serif;font-size:11pt;">
      <thead><tr>${basliklar.map(b=>`<th style="${thStil}">${b}</th>`).join('')}</tr></thead>
      <tbody>${satirlar}</tbody>
    </table>
  </body></html>`;

  const blob = new Blob(['\ufeff'+html], {type:'application/vnd.ms-excel;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'ogrenci_listesi_'+new Date().toISOString().slice(0,10)+'.xls';
  a.click();
  URL.revokeObjectURL(url);
  toast(list.length+' öğrenci Excel dosyasına aktarıldı.');
}

function toggleAlan(id, alan, el){
  const o = OGRENCILER.find(x=>x.id===id);
  if(!o) return;
  o[alan] = !o[alan];
  const kaydedildi = ogrencileriKaydet(OGRENCILER);
  if(!kaydedildi){ o[alan] = !o[alan]; return; }
  if(alan==='evrakTeslim'){
    logKaydet('Evrak durumu güncellendi', o.adSoyad+' (T.C. '+o.tc+') — '+(o.evrakTeslim ? 'Evrak teslim alındı' : 'Evrak eksik olarak işaretlendi'));
  } else if(alan==='aidatYatir'){
    logKaydet('Aidat durumu güncellendi', o.adSoyad+' (T.C. '+o.tc+') — '+(o.aidatYatir ? 'Aidat ödendi' : 'Aidat eksik olarak işaretlendi'));
  }
  if(el){
    const acik = o[alan];
    el.classList.toggle('ok', acik);
    el.classList.toggle('no', !acik);
    el.textContent = alan==='evrakTeslim' ? (acik?'Teslim':'Eksik') : (acik?'Yatırıldı':'Eksik');
  } else {
    listeRenderla();
  }
  panelRenderla();
}
let GORUNTULENEN_ID=null;
/** Bir öğrencinin tüm bilgilerini gösteren detay modalını açar. */
function bilgiGoster(id){
  const o = OGRENCILER.find(x=>x.id===id);
  if(!o) return;
  GORUNTULENEN_ID = id;
  const satir = (k,v)=>`<div><div class="k">${k}</div><div class="v">${(v!==undefined && v!==null && v!=='') ? escapeHtml(v) : '—'}</div></div>`;
  const bas = temizMetin(o.adSoyad||'').split(' ').filter(Boolean);
  const inisiyal = bas.length ? (bas[0][0]+((bas[bas.length-1]||'')[0]||'')).toUpperCase() : '?';
  document.getElementById('viewModalIcerik').innerHTML = `
    <div class="viewcard-head">
      <button class="viewcard-close" onclick="viewModalKapat()">&times;</button>
      <div class="viewcard-top">
        <div class="viewcard-photo">${o.profilFoto ? `<img src="${o.profilFoto}">` : inisiyal}</div>
        <div>
          <div class="viewcard-name">${escapeHtml(o.adSoyad)}</div>
          <div class="viewcard-sub">T.C. ${o.tc} · Kayıt No ${o.sira ?? '—'}</div>
          <div class="viewcard-badges">
            <span class="viewcard-badge gold">${o.yedek ? 'Yedek · '+o.grup : o.grup}</span>
            <span class="viewcard-badge">${o.cinsiyet}</span>
            ${o.dortYas ? '<span class="viewcard-badge gold">🧒 4 Yaş Grubu</span>' : ''}
            ${o.uyruk==='Yabancı' ? '<span class="viewcard-badge">Yabancı Uyruklu</span>' : ''}
            <span class="viewcard-badge tiklanir${o.evrakTeslim ? ' gold' : ''}" onclick="bilgiDurumDegistir('${o.id}','evrakTeslim')" title="Değiştirmek için dokunun">${o.evrakTeslim ? '✓ Evrak: Teslim' : '✕ Evrak: Eksik'}</span>
            <span class="viewcard-badge tiklanir${o.aidatYatir ? ' gold' : ''}" onclick="bilgiDurumDegistir('${o.id}','aidatYatir')" title="Değiştirmek için dokunun">${o.aidatYatir ? '✓ Aidat: Yatırıldı' : '✕ Aidat: Eksik'}</span>
          </div>
        </div>
      </div>
    </div>
    <div class="viewcard-body">
      ${o.kimlikFoto ? `<div class="viewcard-idphoto"><img src="${o.kimlikFoto}"></div>` : ''}
      <div class="viewsec">
        <div class="viewsec-title">Kişisel Bilgiler</div>
        <div class="view-grid">
          ${satir('Doğum Tarihi', formatTarih(o.dogumTarihi))}
          ${satir('Telefon', o.telefon)}
          ${satir('Uyruk', o.uyruk)}
          ${satir('Özel Durum', o.ozelDurum)}
        </div>
        ${o.ozelNot ? `<div class="view-grid" style="margin-top:12px;"><div class="full">${satir('Özel Not', o.ozelNot)}</div></div>` : ''}
      </div>
      <div class="viewsec">
        <div class="viewsec-title">Veli Bilgileri</div>
        <div class="view-grid">
          ${satir('Baba Adı', o.babaAdi)}
          ${satir('Baba Mesleği', o.babaMeslek)}
          ${satir('Anne Adı', o.anneAdi)}
          ${satir('Anne Mesleği', o.anneMeslek)}
        </div>
      </div>
      <div class="viewcard-meta">
        <div class="viewcard-meta-item">
          <span class="vm-k">Kayıt Tarihi</span>
          <span class="vm-v">${o.kayitTarihi ? formatTarih(o.kayitTarihi.slice(0,10)) : '—'}</span>
        </div>
        <div class="viewcard-meta-sep"></div>
        <div class="viewcard-meta-item">
          <span class="vm-k">Kaydı Yapan</span>
          <span class="vm-v">${o.ekleyenRol ? escapeHtml(o.ekleyenRol) : '—'}</span>
        </div>
      </div>
    </div>
    <div class="viewcard-foot">
      <button class="btn btn-danger" onclick="bilgiOgrenciSil('${o.id}')">🗑️ Sil</button>
      <button class="btn btn-outline" onclick="bilgiKimlikKartiAc('${o.id}')">🆔 Kimlik</button>
      <button class="btn btn-outline" onclick="ogrenciKayitDokumuGoster('${o.id}')">📄 Kayıt Dökümü</button>
      <button class="btn btn-outline" onclick="viewModalKapat()">Kapat</button>
      <button class="btn btn-gold" onclick="viewModaldenGuncelle('${o.id}')">✎ Güncelle</button>
    </div>
  `;
  document.getElementById('viewModalBg').classList.add('show');
}
/* Bilgi penceresindeki Evrak/Aidat rozetine dokununca durumu değiştirir ve
   pencereyi tazeler. Mobilde öğrenci listesi yalnızca ad soyad gösterdiği için
   bu iki işlem artık buradan yapılır. */
function bilgiDurumDegistir(id, alan){
  if(typeof toggleAlan !== 'function') return;
  toggleAlan(id, alan);
  bilgiGoster(id);
}
/* Bilgi penceresinden doğrudan kimlik kartı ekranına geçiş. */
function bilgiKimlikKartiAc(id){
  const o = OGRENCILER.find(x=>x.id===id);
  if(!o) return;
  viewModalKapat();
  setTimeout(function(){
    sayfayaGit('kimlik');
    if(typeof kimlikSekmeGoster === 'function') kimlikSekmeGoster('tekli');
    const kutu = document.getElementById('kimlikTcAra');
    if(kutu) kutu.value = o.tc;
    if(typeof kimlikAra === 'function') kimlikAra();
  }, 120);
}
/* Bilgi penceresinden silme (onay ekranı ogrenciSil içinde çıkar). */
function bilgiOgrenciSil(id){
  const oncekiSayi = OGRENCILER.length;
  ogrenciSil(id);
  if(OGRENCILER.length !== oncekiSayi) viewModalKapat();
}
function viewModalKapat(){ document.getElementById('viewModalBg').classList.remove('show'); GORUNTULENEN_ID=null; }
function viewModaldenGuncelle(id){
  const hedefId = id || GORUNTULENEN_ID;
  viewModalKapat();
  if(hedefId){
    setTimeout(function(){
      duzenleAc(hedefId);
    }, 120);
  }
}
let DUZENLENEN_ID=null;
let DUZENLE_FOTO = {kimlikfoto:null, profilfoto:null};
function duzenleAc(id){
  const o = OGRENCILER.find(x=>x.id===id);
  if(!o) return;
  DUZENLENEN_ID=id;
  DUZENLE_FOTO = {kimlikfoto:null, profilfoto:null};
  document.getElementById('editMsg').className='msg';
  document.getElementById('ed_tc').value=o.tc;
  document.getElementById('ed_dogum').value=o.dogumTarihi||'';
  document.getElementById('ed_adsoyad').value=o.adSoyad;
  document.getElementById('ed_cinsiyet').value=o.cinsiyet||'Erkek';
  document.getElementById('ed_grup').value=o.grup;
  document.getElementById('ed_telefon').value=o.telefon;
  document.getElementById('ed_yabanci').checked = (o.uyruk==='Yabancı');
  document.getElementById('ed_tcUyari').style.display='none';
  document.getElementById('ed_tc').classList.remove('gecersiz-alan');
  document.getElementById('ed_babaadi').value=o.babaAdi||'';
  document.getElementById('ed_babameslek').value=o.babaMeslek||'';
  document.getElementById('ed_anneadi').value=o.anneAdi||'';
  document.getElementById('ed_annemeslek').value=o.anneMeslek||'';
  document.getElementById('ed_ozeldurum').value=o.ozelDurum||'';
  document.getElementById('ed_ozelNot').value=o.ozelNot||'';
  document.getElementById('ed_yedek').checked = !!o.yedek;
  if(document.getElementById('ed_dortYas')) document.getElementById('ed_dortYas').checked = !!o.dortYas;
  if(o.kimlikFoto) elGorselYaz(document.getElementById('ed_box_kimlikfoto'), o.kimlikFoto);
  else elMetinYaz(document.getElementById('ed_box_kimlikfoto'), 'Fotoğraf yüklenmedi');
  if(o.profilFoto) elGorselYaz(document.getElementById('ed_box_profilfoto'), o.profilFoto);
  else elMetinYaz(document.getElementById('ed_box_profilfoto'), 'Fotoğraf yüklenmedi');
  document.getElementById('editModalBg').classList.add('show');
}
function fotoYukleDuzenle(input, tip){
  const file = input.files[0];
  if(!file) return;
  resimSikistir(file, FOTO_MAX_BOYUT, FOTO_KALITE).then(dataUrl=>{
    DUZENLE_FOTO[tip] = dataUrl;
    elGorselYaz(document.getElementById('ed_box_'+tip), dataUrl);
  }).catch(()=>toast('Görsel yüklenemedi. Lütfen başka bir dosya deneyin.','err'));
}
function fotoKaldirDuzenle(tip){
  DUZENLE_FOTO[tip] = '';
  elMetinYaz(document.getElementById('ed_box_'+tip), "Fotoğraf kaldırıldı — Kaydet'e basınca silinir");
}

/* ============================================================
   TOPLU FOTOĞRAF YÜKLEME (dosya adı = TC kimlik no)
============================================================ */
/** "Fotoğrafları Yükle" kartını aç/kapatır — yalnızca telefonda görsel
    etkisi var (bkz. css/mobile.css). Bu kart statik HTML olduğundan
    (Sınıf Dağılımı'nın aksine JS ile yeniden basılmadığından) durumu
    ayrıca saklamaya gerek yok; sınıf doğrudan DOM üzerinde değişir. */
function tfKartAcKapa(baslikEl){
  const kart = baslikEl.closest('.tf-yukle-kart');
  if(!kart) return;
  const acikMi = kart.classList.toggle('is-open');
  baslikEl.setAttribute('aria-expanded', acikMi ? 'true' : 'false');
}

function topluFotoYukle(input, alan){
  let dosyalar = Array.from(input.files || []);
  input.value = '';
  if(!dosyalar.length) return;
  const gorselDegil = dosyalar.filter(f=>!(f.type||'').startsWith('image/')).length;
  dosyalar = dosyalar.filter(f=>(f.type||'').startsWith('image/'));
  const sonucEl = document.getElementById('topluFotoSonuc');
  if(!dosyalar.length){ elMetinYaz(sonucEl, '⚠️ Seçimde görsel dosyası bulunamadı (jpg, png vb. bekleniyor).'); return; }
  elBosalt(sonucEl);
  fotoAnimBaslat(dosyalar, alan, gorselDegil);
}

/* ---- Toplu fotoğraf eşleştirme simülasyonu (kura çekiminden esinlenerek) ---- */
let FOTO_ANIM = null;
let FOTO_ANIM_SONUC = null;
function fotoAnimAdimSuresiHesapla(toplamAdim){
  return Math.max(55, Math.min(200, Math.round(8000/toplamAdim)));
}
function fotoAnimBaslat(dosyalar, alan, gorselDegil){
  const alanAdi = alan === 'profilFoto' ? 'Profil' : 'Kimlik';
  document.getElementById('fotoAnimBaslik').textContent = '📸 '+alanAdi+' Fotoğrafları Eşleştiriliyor…';
  elIsaretYaz(document.getElementById('fotoAnimOnizleme'), '—');
  document.getElementById('fotoAnimIsim').textContent = '—';
  document.getElementById('fotoAnimIsim').style.animationPlayState = 'running';
  elMetinYaz(document.getElementById('fotoAnimDurum'), '\u00A0');
  document.getElementById('fotoAnimBar').style.width = '0%';
  document.getElementById('fotoAnimSayac').textContent = '0 / '+dosyalar.length+' dosya işlendi';
  elBosalt(document.getElementById('fotoKonfeti'));
  document.getElementById('fotoAnimHizliBtn').style.display = 'inline-block';
  document.getElementById('fotoAnimKapatBtn').style.display = 'none';
  document.getElementById('fotoAnimBg').classList.add('show');
  animLogRenderla('fotoAnimLog', [], 'Eşleştirme başlıyor…');
  sesDurumGuncelle();
  sesAmbiyansBaslat();

  FOTO_ANIM = { dosyalar, alan, i:0, eslesen:0, eslesenListe:[], eslesmeyen:[], gorselDegil, hizli:false, timer:null, log:[], degisenler:[], baslangic:performance.now() };
  fotoAnimAdim();
}
async function fotoAnimAdim(){
  const st = FOTO_ANIM;
  if(!st) return;
  if(st.i >= st.dosyalar.length){ fotoAnimBitir(); return; }
  const f = st.dosyalar[st.i];
  const taban = f.name.replace(/\.[^.]+$/, '').trim();
  const tc = taban.replace(/\D/g, '');
  const esler = OGRENCILER.filter(x => x.tc === tc || x.tc === taban);
  const o = esler[0];

  let onizlemeUrl = null;
  try{ onizlemeUrl = URL.createObjectURL(f); }catch(e){}
  if(onizlemeUrl) elGorselYaz(document.getElementById('fotoAnimOnizleme'), onizlemeUrl);
  else elIsaretYaz(document.getElementById('fotoAnimOnizleme'), '—');
  document.getElementById('fotoAnimIsim').textContent = o ? o.adSoyad : f.name;
  if(o){
    elMetinYaz(document.getElementById('fotoAnimDurum'), '✅ Eşleşti · T.C. '+o.tc);
    document.getElementById('fotoAnimDurum').style.color = 'var(--gold-light)';
    if(!st.hizli) sesOnayDing();
  } else {
    elMetinYaz(document.getElementById('fotoAnimDurum'), '⚠️ Eşleşme bulunamadı');
    document.getElementById('fotoAnimDurum').style.color = '#ff9d8f';
    if(!st.hizli) sesUyariTon();
  }

  if(o){
    try{
      const dataUrl = await resimSikistir(f, FOTO_MAX_BOYUT, FOTO_KALITE);
      esler.forEach(ogr=>{
        const oncekiDeger = ogr[st.alan];
        ogr[st.alan] = dataUrl;
        st.degisenler.push({o:ogr, oncekiDeger});
      });
      st.eslesen++;
      st.eslesenListe.push({isim:o.adSoyad, tc:o.tc, foto:dataUrl});
      st.log.unshift({ikon:'✅', ad:o.adSoyad, hedef:'T.C. '+o.tc});
    }catch(e){
      st.eslesmeyen.push(f.name+' (okunamadı)');
      st.log.unshift({ikon:'⚠️', ad:f.name, hedef:'okunamadı'});
    }
  } else {
    st.eslesmeyen.push(f.name);
    st.log.unshift({ikon:'⚠️', ad:f.name, hedef:'eşleşmedi'});
  }
  if(st.log.length>5) st.log.length = 5;
  animLogRenderla('fotoAnimLog', st.log, 'Eşleştirme başlıyor…');

  st.i++;
  document.getElementById('fotoAnimBar').style.width = Math.round(st.i/st.dosyalar.length*100)+'%';
  const gecenSn = (performance.now()-st.baslangic)/1000;
  const kalanSn = st.i>0 ? (gecenSn/st.i)*(st.dosyalar.length-st.i) : 0;
  const kalanEtiket = st.i < st.dosyalar.length ? ' · Tahmini kalan: '+sureEtiketi(kalanSn) : '';
  document.getElementById('fotoAnimSayac').textContent = st.i+' / '+st.dosyalar.length+' dosya işlendi · '+st.eslesen+' eşleşti'+kalanEtiket;

  if(st.hizli){ fotoAnimAdim(); }
  else{ st.timer = setTimeout(fotoAnimAdim, fotoAnimAdimSuresiHesapla(st.dosyalar.length)); }
}
function fotoAnimHizliBitir(){
  const st = FOTO_ANIM;
  if(!st) return;
  if(st.timer) clearTimeout(st.timer);
  st.hizli = true;
  fotoAnimAdim();
}
function fotoAnimBitir(){
  const st = FOTO_ANIM;
  if(!st) return;
  if(st.timer) clearTimeout(st.timer);
  sesAmbiyansDurdur();
  sesFanfar();
  document.getElementById('fotoAnimBaslik').textContent = '🎉 Eşleştirme Tamamlandı!';
  elIsaretYaz(document.getElementById('fotoAnimOnizleme'), '✓');
  document.getElementById('fotoAnimIsim').textContent = st.eslesen+' fotoğraf başarıyla eşleştirildi';
  document.getElementById('fotoAnimIsim').style.animationPlayState = 'paused';
  elMetinYaz(document.getElementById('fotoAnimDurum'), '\u00A0');
  document.getElementById('fotoAnimHizliBtn').style.display = 'none';
  document.getElementById('fotoAnimKapatBtn').style.display = 'inline-block';
  
  const kutu = document.getElementById('fotoKonfeti');
  const semboller = ['🎉','🎊','⭐','✨','📸'];
  let k = '';
  for(let i=0;i<30;i++){
    k += `<span style="left:${Math.random()*96}%; animation-duration:${(1.4+Math.random()*1.8).toFixed(2)}s; animation-delay:${(Math.random()*0.9).toFixed(2)}s;">${semboller[Math.floor(Math.random()*semboller.length)]}</span>`;
  }
  kutu.innerHTML = k;

  let kaydedildi = true;
  if(st.eslesen > 0){
    kaydedildi = ogrencileriKaydet(OGRENCILER);
    if(kaydedildi){
      const idbAlan = st.alan === 'profilFoto' ? 'profil' : 'kimlik';
      st.degisenler.forEach(({o})=>{ fotografGuncelle(o.id, idbAlan, o[st.alan]); });
      listeRenderla(); panelRenderla();
    }
    else{
      st.degisenler.forEach(({o, oncekiDeger})=>{ o[st.alan] = oncekiDeger; });
    }
  }
  const alanAdi = st.alan === 'profilFoto' ? 'profil' : 'kimlik';
  if(kaydedildi && st.eslesen > 0){
    logKaydet('Fotoğraf değiştirildi', st.eslesen+' öğrencinin '+alanAdi+' fotoğrafı toplu yükleme ile güncellendi.');
  }
  let rapor;
  if(!kaydedildi){
    rapor = '❌ Fotoğraflar kaydedilemedi: tarayıcı depolama alanı doldu, hiçbir değişiklik uygulanmadı. '
      + 'Ayarlar → Veri Yönetimi sayfasından kullanılan alanı kontrol edin; '
      + 'ya daha az öğrenciyle daha küçük gruplar halinde tekrar deneyin ya da '
      + '"Dışa Aktar (.json)" ile yedek alıp eski/pasif kayıtları temizleyin.';
  } else {
    rapor = `✅ <b>${st.eslesen}</b> ${alanAdi} fotoğrafı öğrencilerle eşleştirilip kaydedildi.`;
    if(st.gorselDegil) rapor += `<br>ℹ️ ${st.gorselDegil} görsel olmayan dosya atlandı.`;
    if(st.eslesmeyen.length){
      rapor += `<br>⚠️ <b>${st.eslesmeyen.length}</b> dosya eşleştirilemedi (TC bulunamadı): <span class="mono">${st.eslesmeyen.slice(0,15).join(', ')}${st.eslesmeyen.length>15 ? ' … (+'+(st.eslesmeyen.length-15)+' dosya)' : ''}</span>`;
    }
  }
  FOTO_ANIM_SONUC = { rapor, hata: !!st.eslesmeyen.length || !kaydedildi, liste: st.eslesenListe, eslesmeyen: st.eslesmeyen, alan: st.alan };
}
function fotoAnimKapat(){
  document.getElementById('fotoAnimBg').classList.remove('show');
  const sonuc = FOTO_ANIM_SONUC;
  const eslesen = FOTO_ANIM ? FOTO_ANIM.eslesen : 0;
  const eslesmeyen = FOTO_ANIM ? FOTO_ANIM.eslesmeyen.length : 0;
  FOTO_ANIM = null; FOTO_ANIM_SONUC = null;
  if(sonuc){
    document.getElementById('topluFotoSonuc').innerHTML = sonuc.rapor;
    toast(eslesen+' fotoğraf yüklendi'+(eslesmeyen ? ', '+eslesmeyen+' dosya eşleşmedi.' : '.'), sonuc.hata ? 'err' : '');
    topluFotoGaleriRenderla();
    fotoSonucModalGoster(sonuc);
  }
}
function fotoSonucModalGoster(sonuc){
  const liste = sonuc.liste || [];
  const alanAdi = sonuc.alan === 'profilFoto' ? 'Profil' : 'Kimlik';
  document.getElementById('fotoSonucBaslik').textContent = '📸 '+alanAdi+' Yükleme Özeti — '+liste.length+' fotoğraf eşleşti';
  let html = '';
  if(liste.length){
    html += `<div class="foto-galeri-grid" style="margin-bottom:14px;">${liste.map(x=>`
      <div class="foto-galeri-item">
        <div class="fg-foto"><img src="${x.foto}"></div>
        <div class="fg-ad">${x.isim}</div>
      </div>`).join('')}</div>`;
  } else {
    html += `<div class="empty-state" style="padding:20px;"><div class="big">⚠️</div>Hiçbir fotoğraf eşleştirilemedi.</div>`;
  }
  if(sonuc.eslesmeyen && sonuc.eslesmeyen.length){
    html += `<div class="msg err" style="display:block;">⚠️ <b>${sonuc.eslesmeyen.length}</b> dosya eşleştirilemedi (TC bulunamadı): <span class="mono">${sonuc.eslesmeyen.slice(0,20).join(', ')}${sonuc.eslesmeyen.length>20?' … (+'+(sonuc.eslesmeyen.length-20)+' dosya)':''}</span></div>`;
  }
  document.getElementById('fotoSonucIcerik').innerHTML = html;
  document.getElementById('fotoSonucModalBg').classList.add('show');
}
function fotoSonucModalKapat(){
  document.getElementById('fotoSonucModalBg').classList.remove('show');
}
let TOPLU_FOTO_GALERI_TIP = 'profilFoto';
function topluFotoGaleriDegistir(tip){
  TOPLU_FOTO_GALERI_TIP = tip;
  document.querySelectorAll('#topluFotoTab .tab-btn').forEach(b=>b.classList.toggle('active', b.dataset.tip===tip));
  topluFotoGaleriRenderla();
}
function topluFotoGaleriRenderla(){
  const el = document.getElementById('topluFotoGaleri');
  if(!el) return;
  const tip = TOPLU_FOTO_GALERI_TIP;
  const bilgiEl = document.getElementById('topluFotoGaleriBilgi');
  const listeli = OGRENCILER.filter(o=>o[tip]).slice().sort((a,b)=>temizMetin(a.adSoyad).localeCompare(temizMetin(b.adSoyad),'tr'));
  if(bilgiEl) bilgiEl.textContent = listeli.length+' / '+OGRENCILER.length+' öğrencinin '+(tip==='profilFoto'?'profil':'kimlik')+' fotoğrafı yüklü';
  const silBtn = document.getElementById('topluFotoTumSilBtn');
  const indirBtn = document.getElementById('topluFotoDisaAktarBtn');

  if(silBtn){
    silBtn.textContent = '🗑️ Tümünü Sil'+(listeli.length ? ' ('+listeli.length+')' : '');
    silBtn.disabled = listeli.length===0;
    silBtn.classList.toggle('no-yetki', listeli.length===0);
  }
  if(indirBtn){
    indirBtn.textContent = '📥 İndir'+(listeli.length ? ' ('+listeli.length+')' : '');
    indirBtn.disabled = listeli.length===0;
    indirBtn.classList.toggle('no-yetki', listeli.length===0);
  }
  if(!listeli.length){ el.innerHTML = '<div class="empty-state" style="padding:24px 10px;"><div class="big">🖼️</div>Henüz fotoğraf yüklenmedi.</div>'; return; }
  el.innerHTML = listeli.map(o=>`
    <div class="foto-galeri-item" ondblclick="bilgiGoster('${o.id}')" style="cursor:pointer;" title="Öğrenci bilgilerini görmek için çift tıklayın">
      <div class="fg-foto"><img src="${o[tip]}"></div>
      <div class="fg-ad">${escapeHtml(o.adSoyad)}</div>
    </div>`).join('');
}
function topluFotoTumunuSil(){
  if(!yetkiVarMi('topluFoto')){ toast('Bu işlem için Yönetici yetkisi gereklidir.','err'); return; }
  const tip = TOPLU_FOTO_GALERI_TIP;
  const etiket = tip==='profilFoto' ? 'profil' : 'kimlik';
  const etkilenen = OGRENCILER.filter(o=>o[tip]);
  if(!etkilenen.length){ toast('Silinecek '+etiket+' fotoğrafı yok.'); return; }
  if(!confirm(etkilenen.length+' öğrencinin '+etiket+' fotoğrafı KALICI olarak silinecek (öğrenci kayıtlarının kendisi silinmez). Emin misiniz?')) return;
  if(!confirm('Bu işlem geri alınamaz. Yine de devam edilsin mi?')) return;
  etkilenen.forEach(o=>{ o[tip] = ''; });
  const kaydedildi = ogrencileriKaydet(OGRENCILER);
  if(!kaydedildi){
    etkilenen.forEach(o=>{ delete o[tip]; });
    return;
  }
  const idbAlan = tip === 'profilFoto' ? 'profil' : 'kimlik';
  etkilenen.forEach(o=>{ fotografGuncelle(o.id, idbAlan, ''); });
  logKaydet('Fotoğraf toplu silindi', etkilenen.length+' öğrencinin '+etiket+' fotoğrafı toplu olarak kaldırıldı.');
  toast(etkilenen.length+' '+etiket+' fotoğrafı silindi.');
  topluFotoGaleriRenderla();
  listeRenderla();
}

async function topluFotoDisaAktar() {
  const tip = TOPLU_FOTO_GALERI_TIP;
  const etiket = tip === 'profilFoto' ? 'Profil' : 'Kimlik';
  const listeli = OGRENCILER.filter(o => o[tip]);

  if (!listeli.length) { 
    toast('Dışa aktarılacak ' + etiket + ' fotoğrafı yok.', 'err'); 
    return; 
  }

  if (typeof JSZip === 'undefined') {
    toast('ZIP kütüphanesi bulunamadı. Lütfen internet bağlantınızı kontrol edin.', 'err');
    return;
  }

  if (!confirm(listeli.length + ' öğrencinin ' + etiket + ' fotoğrafı tek bir .zip dosyası olarak indirilecek. Devam edilsin mi?')) return;

  toast(listeli.length + ' fotoğraf ZIP dosyası olarak hazırlanıyor, lütfen bekleyin...', 'ok');

  try {
    const zip = new JSZip();
    const klasorAdi = "Ogrenciler_" + etiket + "_Fotograflari";
    const imgFolder = zip.folder(klasorAdi);

    for (let i = 0; i < listeli.length; i++) {
      const o = listeli[i];
      const dataUrl = o[tip];
      const base64Data = dataUrl.split(',')[1];
      const isPng = dataUrl.startsWith('data:image/png');
      const ext = isPng ? '.png' : '.jpg';
      const dosyaAdi = o.tc + ext;
      imgFolder.file(dosyaAdi, base64Data, {base64: true});
    }

    const content = await zip.generateAsync({type: "blob"});
    const url = URL.createObjectURL(content);

    const a = document.createElement('a');
    a.href = url;
    a.download = klasorAdi + '_' + new Date().toISOString().slice(0,10) + '.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    
    logKaydet('Fotoğraflar ZIP olarak aktarıldı', listeli.length + ' öğrencinin ' + etiket + ' fotoğrafı tek bir ZIP dosyası halinde indirildi.');
    toast('İndirme işlemi başarıyla tamamlandı.', 'ok');

  } catch (e) {
    console.error("ZIP oluşturma hatası:", e);
    toast('ZIP dosyası oluşturulurken bir hata meydana geldi.', 'err');
  }
}
function modalKapat(){ document.getElementById('editModalBg').classList.remove('show'); DUZENLENEN_ID=null; DUZENLE_FOTO={kimlikfoto:null, profilfoto:null}; }
function editMesaj(txt, tip){
  const el = document.getElementById('editMsg');
  el.textContent = txt; el.className = 'msg '+tip;
}
function duzenlemeFormVerisiOku(){
  return {
    tc: tcDuzenle(document.getElementById('ed_tc').value),
    dogum: document.getElementById('ed_dogum').value,
    adsoyad: document.getElementById('ed_adsoyad').value.trim(),
    cinsiyet: document.getElementById('ed_cinsiyet').value,
    grup: document.getElementById('ed_grup').value,
    tel: telefonDuzenle(document.getElementById('ed_telefon').value),
    yabanci: document.getElementById('ed_yabanci').checked,
    babaadi: document.getElementById('ed_babaadi').value.trim(),
    babameslek: document.getElementById('ed_babameslek').value.trim(),
    anneadi: document.getElementById('ed_anneadi').value.trim(),
    annemeslek: document.getElementById('ed_annemeslek').value.trim(),
    ozeldurum: document.getElementById('ed_ozeldurum').value.trim(),
    ozelnot: document.getElementById('ed_ozelNot').value.trim(),
    yedek: document.getElementById('ed_yedek').checked,
    dortYas: document.getElementById('ed_dortYas') ? document.getElementById('ed_dortYas').checked : false
  };
}

function duzenlemeVerisiniUygula(o, v){
  o.tc = v.tc;
  o.dogumTarihi = v.dogum;
  o.adSoyad = trBuyuk(v.adsoyad);
  o.cinsiyet = v.cinsiyet;
  o.grup = v.grup;
  o.telefon = v.tel;
  o.uyruk = v.yabanci ? 'Yabancı' : 'Türk';
  o.babaAdi = trBuyuk(v.babaadi);
  o.babaMeslek = trBuyuk(v.babameslek);
  o.anneAdi = trBuyuk(v.anneadi);
  o.anneMeslek = trBuyuk(v.annemeslek);
  o.ozelDurum = trBuyuk(v.ozeldurum);
  o.ozelNot = trBuyukCokSatir(v.ozelnot);
  o.yedek = v.yedek;
  o.dortYas = !!v.dortYas;
  if(DUZENLE_FOTO.kimlikfoto !== null) o.kimlikFoto = DUZENLE_FOTO.kimlikfoto;
  if(DUZENLE_FOTO.profilfoto !== null) o.profilFoto = DUZENLE_FOTO.profilfoto;
}

function duzenlemeKaydet(){
  const o = OGRENCILER.find(x=>x.id===DUZENLENEN_ID);
  if(!o) return;
  const v = duzenlemeFormVerisiOku();

  const hata = duzenlemeVerisiDogrula(v, o);
  if(hata) return editMesaj(hata, 'err');

  const fotoDegisti = DUZENLE_FOTO.kimlikfoto !== null || DUZENLE_FOTO.profilfoto !== null;
  duzenlemeVerisiniUygula(o, v);
  const esler = fotoDegisti ? OGRENCILER.filter(x=>x.tc===o.tc && x.id!==o.id) : [];
  esler.forEach(es=>{
    if(DUZENLE_FOTO.kimlikfoto !== null) es.kimlikFoto = o.kimlikFoto;
    if(DUZENLE_FOTO.profilfoto !== null) es.profilFoto = o.profilFoto;
  });
  ogrencileriKaydet(OGRENCILER);
  if(DUZENLE_FOTO.kimlikfoto !== null) fotografGuncelle(o.id, 'kimlik', o.kimlikFoto);
  if(DUZENLE_FOTO.profilfoto !== null) fotografGuncelle(o.id, 'profil', o.profilFoto);
  esler.forEach(es=>{
    if(DUZENLE_FOTO.kimlikfoto !== null) fotografGuncelle(es.id, 'kimlik', es.kimlikFoto);
    if(DUZENLE_FOTO.profilfoto !== null) fotografGuncelle(es.id, 'profil', es.profilFoto);
  });
  logKaydet('Öğrenci güncellendi', v.adsoyad+' (T.C. '+v.tc+')'+(fotoDegisti ? ' — fotoğraf değiştirildi' : '')+(esler.length ? ' (eşleşen '+esler.length+' kayıtta da fotoğraf güncellendi)' : ''));
  listeRenderla(); panelRenderla();
  toast('Kayıt güncellendi.');
  modalKapat();
}
function ogrenciSil(id){
  const o = OGRENCILER.find(x=>x.id===id);
  if(!o) return;
  if(!confirm('Aşağıdaki öğrenci silinsin mi?\n'+o.adSoyad+' - '+o.tc)) return;
  const silinenler = silinenleriYukle();
  silinenler.push(Object.assign({}, o, {silinmeTarihi:new Date().toISOString()}));
  silinenleriKaydet(silinenler);
  OGRENCILER = OGRENCILER.filter(x=>x.id!==id);
  ogrencileriKaydet(OGRENCILER);
  logKaydet('Öğrenci silindi', o.adSoyad+' (T.C. '+o.tc+')');
  listeRenderla(); panelRenderla();
  toastEylemli('Öğrenci silindi: '+o.adSoyad, 'Geri Al', ()=>{
    if(kaydiGeriAlUygula(id)) toast('Öğrenci kaydı geri alındı.');
  });
}

/* ============================================================
   SİLİNEN KAYITLAR (ARŞİV)
============================================================ */
function silinenlerRenderla(){
  const silinenler = silinenleriYukle();
  document.getElementById('silinenSayac').textContent = silinenler.length+' kayıt';
  const body = document.getElementById('silinenBody');
  if(silinenler.length===0){
    body.innerHTML = `<tr><td colspan="6"><div class="empty-state"><div class="big">🗑️</div>Silinmiş kayıt bulunmuyor.</div></td></tr>`;
    return;
  }
  const sirali = silinenler.slice().reverse();
  const kaliciSilYetkisi = yetkiVarMi('kaliciSil');
  body.innerHTML = sirali.map((o,idx)=>`
    <tr>
      <td>${idx+1}</td>
      <td class="mono">${o.tc}</td>
      <td>${escapeHtml(o.adSoyad)}</td>
      <td>${o.yedek ? 'Yedek · '+o.grup : o.grup}</td>
      <td>${o.silinmeTarihi ? new Date(o.silinmeTarihi).toLocaleString('tr-TR') : ''}</td>
      <td>
        <button class="btn btn-outline" style="padding:6px 12px;font-size:12px;" onclick="kaydiGeriAl('${o.id}')">Geri Al</button>
        ${kaliciSilYetkisi ? `<button class="btn btn-danger" style="padding:6px 12px;font-size:12px;" onclick="kaydiKaliciSil('${o.id}')">Kalıcı Sil</button>` : ''}
      </td>
    </tr>
  `).join('');
}
function kaydiGeriAlUygula(id){
  let silinenler = silinenleriYukle();
  const kayit = silinenler.find(x=>x.id===id);
  if(!kayit) return false;
  if(OGRENCILER.some(o=>o.tc===kayit.tc)){
    toast('Bu TC ile kayıtlı bir öğrenci zaten mevcut, geri alınamadı.','err');
    return false;
  }
  const geriGelecek = Object.assign({}, kayit);
  delete geriGelecek.silinmeTarihi;
  OGRENCILER.push(geriGelecek);
  ogrencileriKaydet(OGRENCILER);
  silinenler = silinenler.filter(x=>x.id!==id);
  silinenleriKaydet(silinenler);
  logKaydet('Öğrenci geri alındı', kayit.adSoyad+' (T.C. '+kayit.tc+')');
  listeRenderla(); panelRenderla(); silinenlerRenderla();
  return true;
}
function kaydiGeriAl(id){
  const silinenler = silinenleriYukle();
  const kayit = silinenler.find(x=>x.id===id);
  if(!kayit) return;
  if(!confirm(kayit.adSoyad+' isimli öğrenci kaydı geri alınsın mı?')) return;
  if(kaydiGeriAlUygula(id)) toast('Öğrenci kaydı geri alındı.');
}
function kaydiKaliciSil(id){
  if(!yetkiVarMi('kaliciSil')){ toast('Bu işlem için Yönetici yetkisi gereklidir.','err'); return; }
  if(!confirm('Bu kayıt kalıcı olarak silinecek ve geri alınamayacak. Emin misiniz?')) return;
  let silinenler = silinenleriYukle();
  const kayit = silinenler.find(x=>x.id===id);
  silinenler = silinenler.filter(x=>x.id!==id);
  silinenleriKaydet(silinenler);
  fotograflariSil(id);
  if(kayit) logKaydet('Kayıt kalıcı olarak silindi', kayit.adSoyad+' (T.C. '+kayit.tc+')');
  // Kalıcı silinen öğrenci, şube kurası kısıtlama listelerinde "(silinmiş kayıt)"
  // olarak kalmasın diye oradan da çıkarılır (bkz. js/kura.js).
  if(typeof kuraKisitlarindanOgrenciyiCikar === 'function') kuraKisitlarindanOgrenciyiCikar(id);
  silinenlerRenderla();
  toast('Kayıt kalıcı olarak silindi.');
}

function istatistikVerileriHesapla(){
  const aktif = OGRENCILER.filter(o=>!o.yedek);
  if(aktif.length===0) return { aktif };

  const erkekSabah = aktif.filter(o=>o.grup==='Sabah'&&temizMetin(o.cinsiyet)==='erkek').length;
  const kizSabah = aktif.filter(o=>o.grup==='Sabah'&&temizMetin(o.cinsiyet)==='kiz').length;
  const erkekOgle = aktif.filter(o=>o.grup==='Öğle'&&temizMetin(o.cinsiyet)==='erkek').length;
  const kizOgle = aktif.filter(o=>o.grup==='Öğle'&&temizMetin(o.cinsiyet)==='kiz').length;

  const ayVerisi = Array(12).fill(0);
  aktif.forEach(o=>{ const d = new Date(o.dogumTarihi); if(!isNaN(d)) ayVerisi[d.getMonth()]++; });
  const ayMax = Math.max(...ayVerisi, 1);

  const isimSayilari = {};
  aktif.forEach(o=>{
    const ilk = (o.adSoyad||'').split(' ')[0];
    if(!ilk) return;
    isimSayilari[ilk] = (isimSayilari[ilk]||0)+1;
  });
  const topIsim = Object.entries(isimSayilari).sort((a,b)=>b[1]-a[1]).slice(0,5);

  const uyrukSayilari = {};
  aktif.forEach(o=>{ uyrukSayilari[o.uyruk||'Belirtilmemiş'] = (uyrukSayilari[o.uyruk||'Belirtilmemiş']||0)+1; });

  const toplam = aktif.length;
  const erkekToplam = erkekSabah+erkekOgle, kizToplam = kizSabah+kizOgle;
  const evrakTeslim = aktif.filter(o=>o.evrakTeslim).length;
  const aidatYatirilan = aktif.filter(o=>o.aidatYatir).length;

  const simdi = yasReferansTarihi();
  const yaslar = [];
  const yasGruplari = {};
  const dogumYillari = {};
  aktif.forEach(o=>{
    const d = new Date(o.dogumTarihi);
    if(isNaN(d)) return;
    let yas = simdi.getFullYear() - d.getFullYear();
    const ayFark = simdi.getMonth() - d.getMonth();
    if(ayFark < 0 || (ayFark === 0 && simdi.getDate() < d.getDate())) yas--;
    yaslar.push(yas);
    yasGruplari[yas] = (yasGruplari[yas]||0)+1;
    dogumYillari[d.getFullYear()] = (dogumYillari[d.getFullYear()]||0)+1;
  });
  const ortYasAy = ogrenciYasOrtalamasiAy(aktif);
  const yasSirali = Object.entries(yasGruplari).sort((a,b)=>a[0]-b[0]);
  const yasMax = Math.max(...yasSirali.map(x=>x[1]), 1);
  const yilSirali = Object.entries(dogumYillari).sort((a,b)=>a[0]-b[0]);
  const yilMax = Math.max(...yilSirali.map(x=>x[1]), 1);

  const ozelliler = aktif.filter(o=>{ const d=temizMetin(o.ozelDurum||''); return d!=='' && d!=='yok'; });
  const ozelTurleri = {};
  ozelliler.forEach(o=>{ const t = trBuyuk(o.ozelDurum); ozelTurleri[t] = (ozelTurleri[t]||0)+1; });
  const ozelSirali = Object.entries(ozelTurleri).sort((a,b)=>b[1]-a[1]);
  const ozelMax = Math.max(...ozelSirali.map(x=>x[1]), 1);

  const babaMeslekleri = {}, anneMeslekleri = {};
  aktif.forEach(o=>{
    const bm = trBuyuk(o.babaMeslek||''); if(bm) babaMeslekleri[bm]=(babaMeslekleri[bm]||0)+1;
    const am = trBuyuk(o.anneMeslek||''); if(am) anneMeslekleri[am]=(anneMeslekleri[am]||0)+1;
  });
  const topBaba = Object.entries(babaMeslekleri).sort((a,b)=>b[1]-a[1]).slice(0,5);
  const topAnne = Object.entries(anneMeslekleri).sort((a,b)=>b[1]-a[1]).slice(0,5);

  const profilYok = aktif.filter(o=>!o.profilFoto).length;
  const kimlikFotoYok = aktif.filter(o=>!o.kimlikFoto).length;
  const yedekSayisi = OGRENCILER.filter(o=>o.yedek).length;
  const yabanciSayisi = aktif.filter(o=>temizMetin(o.uyruk||'')==='yabanci').length;

  const profilVar = toplam - profilYok;
  const profilYuzde = toplam ? Math.round((profilVar/toplam)*100) : 0;

  /* ---- 4 Yaş Grubu (Sabah/Öğle'den bağımsız, ayrı kontenjanlı grup) ---- */
  const dortYasListe = aktif.filter(o=>o.dortYas);
  const dyToplam = dortYasListe.length;
  const dyKiz = dortYasListe.filter(o=>temizMetin(o.cinsiyet)==='kiz').length;
  const dyErkek = dortYasListe.filter(o=>temizMetin(o.cinsiyet)==='erkek').length;
  const dySabah = dortYasListe.filter(o=>o.grup==='Sabah').length;
  const dyOgle = dortYasListe.filter(o=>o.grup==='Öğle').length;
  const dyYedek = OGRENCILER.filter(o=>o.yedek && o.dortYas).length;
  const dyProfilYok = dortYasListe.filter(o=>!o.profilFoto).length;
  const dyOrtYasAy = ogrenciYasOrtalamasiAy(dortYasListe);

  /* ---- Kontenjan doluluğu (0 = sınırsız) ---- */
  const limitSabah = AYAR.kontenjanSabah||0;
  const limitOgle = AYAR.kontenjanOgle||0;
  const limitDortYas = AYAR.kontenjanDortYas||0;

  const yasReferansEtiketi = AYAR.okulBaslamaTarihi
    ? ('Okul Başlama Tarihi: '+formatTarih(AYAR.okulBaslamaTarihi)+' itibarıyla')
    : 'bugün itibarıyla';

  return {
    aktif, erkekSabah, kizSabah, erkekOgle, kizOgle, ayVerisi, ayMax, topIsim, uyrukSayilari,
    toplam, erkekToplam, kizToplam, evrakTeslim, aidatYatirilan, ortYasAy, yasSirali, yasMax,
    yilSirali, yilMax, ozelliler, ozelSirali, ozelMax, topBaba, topAnne,
    profilYok, profilVar, profilYuzde, kimlikFotoYok, yedekSayisi, yabanciSayisi, yasReferansEtiketi,
    dyToplam, dyKiz, dyErkek, dySabah, dyOgle, dyYedek, dyProfilYok, dyOrtYasAy,
    limitSabah, limitOgle, limitDortYas
  };
}

function istatistikHTMLOlustur(v){
  const d = {
    toplam: v.toplam, kiz: v.kizToplam, erkek: v.erkekToplam,
    sabah: v.erkekSabah + v.kizSabah, sabahKiz: v.kizSabah, sabahErkek: v.erkekSabah,
    ogle: v.erkekOgle + v.kizOgle, ogleKiz: v.kizOgle, ogleErkek: v.erkekOgle,
    dortYas: v.dyToplam, dortYasKiz: v.dyKiz, dortYasErkek: v.dyErkek,
    yedek: v.yedekSayisi,
    limitSabah: v.limitSabah, limitOgle: v.limitOgle, limitDortYas: v.limitDortYas
  };

  const miniler = [
    miniKartHTML({ikon:'📅', sayi:yasAyEtiketi(v.ortYasAy), etiket:'Ortalama Yaş', metinMi:true}),
    miniKartHTML({ikon:'👦', sayi:v.erkekToplam, etiket:'Erkek Öğrenci', anahtar:'erkek', rozet:'%'+panoYuzde(v.erkekToplam, v.toplam)}),
    miniKartHTML({ikon:'👧', sayi:v.kizToplam, etiket:'Kız Öğrenci', anahtar:'kiz', rozet:'%'+panoYuzde(v.kizToplam, v.toplam)}),
    miniKartHTML({ikon:'⭐', sayi:v.ozelliler.length, etiket:'Özel Durumu Olan', anahtar:'ozelDurum', rozet:'%'+panoYuzde(v.ozelliler.length, v.toplam)}),
    miniKartHTML({ikon:'🌍', sayi:v.yabanciSayisi, etiket:'Yabancı Uyruklu', anahtar:'yabanci', rozet:'%'+panoYuzde(v.yabanciSayisi, v.toplam)}),
    miniKartHTML({ikon:'📷', sayi:v.profilYok, etiket:'Profil Fotoğrafı Eksik', anahtar:'profilYok',
      rozet: v.profilYok ? v.profilVar+' yüklü' : '%100 tamam', rozetSinif: v.profilYok ? 'uyari' : 'ok',
      rozetAnahtar: v.profilVar ? 'profilVar' : ''})
  ].join('');

  const kontenjanToplam = v.limitSabah + v.limitOgle;
  const ozet = kontenjanToplam
    ? (d.sabah+d.ogle)+' / '+kontenjanToplam+' kontenjan dolu'
    : 'Kontenjan sınırı tanımlı değil';

  return panoBolumHTML('Mevcut Dağılımı', ozet, 'pano-grid-grup', panoGrupKartlariHTML(d))
    + panoBolumHTML('Öğrenci Profili', escapeHtml(v.yasReferansEtiketi), 'pano-grid-mini', miniler)
    + `
    <div class="grid2">
      <div class="card">
        <h3>Grup / Cinsiyet Dağılımı</h3>
        ${barRow('Sabah - Erkek', v.erkekSabah, v.toplam)}
        ${barRow('Sabah - Kız', v.kizSabah, v.toplam)}
        ${barRow('Öğle - Erkek', v.erkekOgle, v.toplam)}
        ${barRow('Öğle - Kız', v.kizOgle, v.toplam)}
        ${barRow('4 Yaş - Erkek', v.dyErkek, v.toplam)}
        ${barRow('4 Yaş - Kız', v.dyKiz, v.toplam)}
        <h3 style="margin-top:18px;">Uyruk Dağılımı</h3>
        ${Object.entries(v.uyrukSayilari).map(([k,val])=>barRow(k,val,v.toplam)).join('')}
      </div>
      <div class="card">
        <h3>Yaş Dağılımı <span class="small" style="font-weight:400;">(${escapeHtml(v.yasReferansEtiketi)})</span></h3>
        ${v.yasSirali.length ? v.yasSirali.map(([yas,adet])=>barRow(yas+' yaş', adet, v.yasMax)).join('') : '<div class="small">Veri yok.</div>'}
        <h3 style="margin-top:18px;">Doğum Yılı Dağılımı</h3>
        ${v.yilSirali.length ? v.yilSirali.map(([yil,adet])=>barRow(yil, adet, v.yilMax)).join('') : '<div class="small">Veri yok.</div>'}
      </div>
    </div>
    <div class="grid2">
      <div class="card">
        <h3>4 Yaş Grubu</h3>
        ${v.dyToplam ? `
          ${barRow('Kız', v.dyKiz, v.dyToplam)}
          ${barRow('Erkek', v.dyErkek, v.dyToplam)}
          ${barRow('Sabah', v.dySabah, v.dyToplam)}
          ${barRow('Öğle', v.dyOgle, v.dyToplam)}
          <div class="stat-alt" style="margin-top:12px;">
            <span class="stat-chip">Ortalama yaş: ${yasAyEtiketi(v.dyOrtYasAy)}</span>
            <span class="stat-chip">Toplam içindeki payı: %${v.toplam ? Math.round((v.dyToplam/v.toplam)*100) : 0}</span>
            <span class="stat-chip ${v.dyProfilYok ? 'eksik' : 'tam'}" ondblclick="istatistikDetayGoster('dortYasProfilYok')" style="cursor:pointer;" title="Listeyi görmek için çift tıklayın">📷 ${v.dyProfilYok} fotoğraf eksik</span>
            <span class="stat-chip" ondblclick="istatistikDetayGoster('dortYasYedek')" style="cursor:pointer;" title="Listeyi görmek için çift tıklayın">Yedekte: ${v.dyYedek}</span>
          </div>
          <div class="small" style="margin-top:10px;">4 Yaş Grubu, Sabah/Öğle kontenjanından bağımsızdır; şube kuraları da ayrı çekilir.</div>
        ` : '<div class="small">4 Yaş Grubu işaretli öğrenci yok.</div>'}
      </div>
      <div class="card">
        <h3>Kontenjan Doluluğu</h3>
        ${v.limitSabah ? barRow('Sabah ('+(v.erkekSabah+v.kizSabah)+' / '+v.limitSabah+')', v.erkekSabah+v.kizSabah, v.limitSabah) : '<div class="small">Sabah grubu için kontenjan girilmemiş (sınırsız).</div>'}
        ${v.limitOgle ? barRow('Öğle ('+(v.erkekOgle+v.kizOgle)+' / '+v.limitOgle+')', v.erkekOgle+v.kizOgle, v.limitOgle) : '<div class="small">Öğle grubu için kontenjan girilmemiş (sınırsız).</div>'}
        ${v.limitDortYas ? barRow('4 Yaş ('+v.dyToplam+' / '+v.limitDortYas+')', v.dyToplam, v.limitDortYas) : '<div class="small">4 Yaş Grubu için kontenjan girilmemiş (sınırsız).</div>'}
        <div class="small" style="margin-top:10px;">💡 Kontenjanları Ayarlar → Grup Kontenjanları bölümünden değiştirebilirsiniz. Yedek listesindeki öğrenciler kontenjana sayılmaz.</div>
      </div>
    </div>
    <div class="grid2">
      <div class="card">
        <h3>Doğum Ayı Dağılımı</h3>
        ${AY_ISIMLERI.map((ay,i)=>barRow(ay, v.ayVerisi[i], v.ayMax)).join('')}
      </div>
      <div class="card">
        <h3>En Çok Tekrar Eden İlk 5 İsim</h3>
        ${v.topIsim.length ? v.topIsim.map(([isim,adet])=>barRow(isim, adet, v.topIsim[0][1])).join('') : '<div class="small">Veri yok.</div>'}
        <h3 style="margin-top:18px;">Özel Durum Türleri</h3>
        ${v.ozelSirali.length ? v.ozelSirali.map(([tur,adet])=>barRow(tur, adet, v.ozelMax)).join('') : '<div class="small">Özel durumu olan öğrenci yok.</div>'}
      </div>
    </div>
    <div class="grid2">
      <div class="card">
        <h3>Baba Meslekleri (İlk 5)</h3>
        ${v.topBaba.length ? v.topBaba.map(([m,adet])=>barRow(m, adet, v.topBaba[0][1])).join('') : '<div class="small">Veri yok.</div>'}
        <h3 style="margin-top:18px;">Anne Meslekleri (İlk 5)</h3>
        ${v.topAnne.length ? v.topAnne.map(([m,adet])=>barRow(m, adet, v.topAnne[0][1])).join('') : '<div class="small">Veri yok.</div>'}
      </div>
      <div class="card">
        <h3>Veri Tamlığı</h3>
        ${barRow('Profil Fotoğrafı Olan', v.toplam-v.profilYok, v.toplam)}
        ${barRow('Kimlik Fotoğrafı Olan', v.toplam-v.kimlikFotoYok, v.toplam)}
        ${barRow('Evrak Teslim', v.evrakTeslim, v.toplam)}
        ${barRow('Aidat Yatırılan', v.aidatYatirilan, v.toplam)}
        ${(v.profilYok||v.kimlikFotoYok) ? `<div class="small" style="margin-top:10px;">💡 Eksik fotoğrafları sol menüdeki Toplu Fotoğraf Yükleme ile dosya adı TC olacak şekilde topluca tamamlayabilirsiniz.</div>` : ''}
      </div>
    </div>
  `;
}

function istatistikRenderla(){
  const el = document.getElementById('istatistikAlan');
  const v = istatistikVerileriHesapla();
  if(v.aktif.length===0){ el.innerHTML = `<div class="empty-state"><div class="big">📊</div>Henüz öğrenci kaydı yok.</div>`; return; }
  el.innerHTML = istatistikHTMLOlustur(v);
}
function barRow(lbl, val, max){
  const pct = max>0 ? Math.round((val/max)*100) : 0;
  return `<div class="bar-row"><div class="lbl">${lbl}</div><div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div><div class="bar-val">${val}</div></div>`;
}