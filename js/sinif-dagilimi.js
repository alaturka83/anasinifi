/* ============================================================
   SINIF DAĞILIMI — e-Okul PDF / MEB Excel içe aktarma + şube dökümü
   ------------------------------------------------------------
   Akış: "Liste Yükle" → açıklama penceresi → dosya seçimi → sütun/önizleme
   penceresi → onay. Kaynaklar:
     • e-Okul "Öğrenci İşleri → Yazdır" toplu sınıf listesi PDF'i — tek
       dosyada birden çok şube olabilir; şube adı ve "Sınıf Öğretmeni:"
       satırı her sayfanın başlığından okunur. Anasınıfı/Okul Öncesi
       başlıkları da ("Anasınıfı / A Şubesi") tanınır.
     • MEB kura sonucu Excel (.xlsx/.xls) dosyaları.
   Çıktılar: Excel dökümü (şube başına ayrı sayfa) ve yazdırılabilir/PDF
   sınıf listesi (A4, kurum logolu antet, imza yerli — standart tablo veya
   Şube Kuraları'ndaki "Resimli Liste" ile aynı fotoğraflı kart görünümü,
   bkz. sdYazdirResimli). TC numaraları maskelenir.

   Bu ekran öğrenci kayıtlarına ÜÇ yeni alan yazar: sinif, sinifOgretmeni,
   okulNo. Şube Kuraları (js/kura.js) sonuçlarına DOKUNMAZ — kura kendi
   deposunda (LS_KEY_KURA) durmaya devam eder; bu ekran e-Okul'daki resmî
   şube bilgisini öğrenci kaydının üzerine işler.

   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/* pdf.js işçi dosyası (e-Okul PDF sınıf listelerini okumak için). */
(function sdPdfIsciAyarla(){
  if(window.pdfjsLib && window.pdfjsLib.GlobalWorkerOptions){
    window.pdfjsLib.GlobalWorkerOptions.workerSrc =
      window.PDFJS_WORKER_SRC || 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/legacy/build/pdf.worker.min.js';
  }
})();

/* Stil desteği olan Excel kütüphanesi. index.html içinde xlsx-js-style
   ayrı bir global (XLSX_STYLE) olarak yüklenir; yüklenemezse uygulamanın
   kendi vendor kütüphanesine düşülür (dosya yine oluşur, yalnızca hücre
   renkleri/çerçeveleri uygulanmaz). */
function sdExcelKutuphanesi(){ return window.XLSX_STYLE || window.XLSX || null; }

/* ============================================================
   YARDIMCILAR — ayrıştırma ve normalleştirme
============================================================ */
const SD_UTIL = {
  /** Başlık eşleştirme anahtarı: "T.C. Kimlik No" → "tckimlikno" */
  slug(s){
    return temizMetin(s).replace(/[^a-z0-9]/g,'');
  },
  /** İsim eşleştirme anahtarı: büyük/küçük harf ve Türkçe karakter farkını yok sayar. */
  isimAnahtari(s){
    return temizMetin(s).replace(/[^a-z0-9]+/g,' ').trim();
  },
  /**
   * "1A", "1-A", "2. Sınıf / A Şubesi", "Anasınıfı A", "A" → "1/A", "2/A",
   * "Anasınıfı/A". Şube harfi bulunamazsa metin olduğu gibi döner.
   * Bu uygulama bir anaokulu/anasınıfı sistemi olduğundan, sınıf düzeyi
   * okunamayan tek harfli değerler "Anasınıfı" kabul edilir.
   */
  sinifNormalle(ham){
    if(ham==null) return '';
    const s = String(ham).trim().toLocaleUpperCase('tr-TR');
    if(!s) return '';
    const duz = temizMetin(s).replace(/\s+/g,'');
    const anaMi = duz.includes('anasinif') || duz.includes('okuloncesi');
    const jetonlar = s.replace(/[\/\\\-.,]/g,' ').split(/\s+/).filter(Boolean);
    let duzey='', sube='';
    jetonlar.forEach(t=>{
      const birlesik = t.match(/^(\d+)([A-ZÇĞİÖŞÜ])$/);
      if(birlesik){
        if(!duzey) duzey = birlesik[1];
        if(!sube)  sube  = birlesik[2];
        return;
      }
      if(!duzey && /^\d+$/.test(t)) duzey = t;
      if(!sube  && /^[A-ZÇĞİÖŞÜ]$/.test(t)) sube = t;
    });
    if(anaMi) duzey = 'Anasınıfı';
    if(sube) return (duzey || 'Anasınıfı')+'/'+sube;
    return s;
  },
  /** Bir metni, onclick="fn('...')" gibi HTML özniteliği içindeki TEK TIRNAKLI
      bir JavaScript dizesine güvenle gömülebilecek şekilde kaçışlar.
      escapeHtml() tek başına yetmez: ' karakterini &#39; yapar, tarayıcı bunu
      öznitelik değerinde tekrar ' olarak çözer ve JS dizesi bölünür. */
  jsDize(s){
    return String(s==null ? '' : s)
      .replace(/\\/g,'\\\\').replace(/'/g,"\\'")
      .replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  },
  hucre(satir, i){
    if(i==null || i<0 || !satir) return '';
    const v = satir[i];
    if(v==null) return '';
    if(v instanceof Date) return v;
    return String(v).trim();
  },
  bosEsleme(){
    return { tc:-1, adSoyad:-1, ad:-1, soyad:-1, sinif:-1, sinifDuzey:-1, sube:-1,
             ogretmen:-1, okulNo:-1, cinsiyet:-1, dogum:-1, telefon:-1 };
  },
  /** Başlık satırındaki sütun adlarından otomatik eşleme çıkarır. */
  otoEsleme(basliklar){
    const m = SD_UTIL.bosEsleme();
    const koy = (k,i)=>{ if(m[k]===-1) m[k]=i; };
    (basliklar||[]).forEach((h,i)=>{
      const s = SD_UTIL.slug(h);
      if(!s) return;
      if(s==='tc' || s.includes('tckimlik') || s.includes('kimlikno') || s.includes('tcno')) return koy('tc', i);
      if(s.includes('ogretmen')) return koy('ogretmen', i);
      if(s.includes('sinif') && s.includes('sube')) return koy('sinif', i);
      if(s==='sube' || s.includes('subeadi') || s.includes('subesi')) return koy('sube', i);
      if(s.includes('sinif')) return koy('sinifDuzey', i);
      if(s.includes('adsoyad') || s.includes('adisoyadi') || s==='isim' || s==='ogrenci') return koy('adSoyad', i);
      if(s==='ad' || s==='adi' || s==='ogrenciadi') return koy('ad', i);
      if(s==='soyad' || s==='soyadi' || s==='ogrencisoyadi') return koy('soyad', i);
      if((s.includes('okulno') || s.includes('ogrencino') || s.includes('numara')) && !s.includes('sira')) return koy('okulNo', i);
      if(s.includes('cinsiyet')) return koy('cinsiyet', i);
      if(s.includes('dogum')) return koy('dogum', i);
      if(s.includes('telefon') || s.includes('cep') || s.includes('gsm')) return koy('telefon', i);
    });
    return m;
  },
  /** İlk 15 satır içinde en çok sütunu tanınan satırı başlık kabul eder. */
  baslikSatiriBul(matris){
    let enIyi=0, enIyiPuan=0;
    const sinir = Math.min(matris.length, 15);
    for(let i=0;i<sinir;i++){
      const e = SD_UTIL.otoEsleme(matris[i]);
      const puan = Object.keys(e).filter(k=>e[k]>=0).length;
      if(puan>enIyiPuan){ enIyiPuan=puan; enIyi=i; }
    }
    return enIyi;
  },
  sutunEtiketi(i){
    let n=i, out='';
    do{ out = String.fromCharCode(65 + n%26) + out; n = Math.floor(n/26)-1; }while(n>=0);
    return out;
  },
  /** Excel sayfa adında kullanılamayan karakterleri temizler ("1/A" → "1-A"). */
  sayfaAdi(ham){
    return String(ham||'Sayfa').replace(/[\\\/\?\*\[\]:]/g,'-').slice(0,31);
  },

  /* ------------------------------------------------------------
     e-OKUL PDF SINIF LİSTESİ OKUYUCU
     e-Okul çıktısında Türkçe harfler ayrı metin parçaları olarak gelir
     ("AM" + "İ" + "NE"); bu yüzden parçalar önce x konumuna göre hücrelere
     birleştirilir, sonra sütun başlıklarının x konumuna göre yerleştirilir.
     ------------------------------------------------------------ */
  pdfIcerikSatirlari(textContent){
    const parcalar = (textContent.items||[])
      .filter(i=>i.str && i.str.trim()!=='')
      .map(i=>({ s:i.str, x:i.transform[4], y:i.transform[5], w:i.width||0 }));
    if(!parcalar.length) return { sinif:'', ogretmen:'', baslik:null, satirlar:[] };

    const satirlar = [];
    parcalar.forEach(p=>{
      let L = satirlar.find(l=>Math.abs(l.y - p.y) < 3);
      if(!L){ L = { y:p.y, parcalar:[] }; satirlar.push(L); }
      L.parcalar.push(p);
    });
    satirlar.sort((a,b)=>b.y-a.y);
    satirlar.forEach(l=>l.parcalar.sort((a,b)=>a.x-b.x));

    const hucrelestir = satir=>{
      const hucreler = [];
      let aktif=null, bitisX=0;
      satir.parcalar.forEach(p=>{
        const bosluk = aktif ? p.x - bitisX : Infinity;
        if(!aktif || bosluk > 5){ aktif = { x:p.x, metin:p.s }; hucreler.push(aktif); }
        else { aktif.metin += (bosluk > 0.8 ? ' ' : '') + p.s; }
        bitisX = p.x + p.w;
      });
      return hucreler.map(h=>({ x:h.x, metin:h.metin.replace(/\s+/g,' ').trim() })).filter(h=>h.metin);
    };
    const hucreliSatirlar = satirlar.map(hucrelestir);

    /* Şube başlığı: "2. Sınıf / A Şubesi ..." veya "Anasınıfı / A Şubesi ..." */
    let sinif = '';
    for(const hucreler of hucreliSatirlar){
      const B = hucreler.map(h=>h.metin).join(' ').toLocaleUpperCase('tr-TR');
      let m = B.match(/(\d+)\s*[.\/-]?\s*SINIF\S*\s*[\/-]?\s*([A-ZÇĞİÖŞÜ])\s*Ş?UBES/);
      if(m){ sinif = m[1]+'/'+m[2]; break; }
      m = B.match(/ANA\s*SINIF\S*\s*[\/-]?\s*([A-ZÇĞİÖŞÜ])\s*Ş?UBES/)
       || B.match(/OKUL\s*ÖNCES\S*\s*[\/-]?\s*([A-ZÇĞİÖŞÜ])\s*Ş?UBES/);
      if(m){ sinif = 'Anasınıfı/'+m[1]; break; }
    }

    /* "Sınıf Öğretmeni: AHMET YILMAZ" — etiketin sağındaki hücre(ler) */
    let ogretmen = '';
    for(const hucreler of hucreliSatirlar){
      const i = hucreler.findIndex(h=>/Ö[ğg]retmen/i.test(h.metin));
      if(i < 0) continue;
      const sonrasi = hucreler[i].metin.split(':').slice(1).join(':').trim();
      if(sonrasi){ ogretmen = sonrasi; break; }
      const parcalar2 = [];
      for(let k=i+1;k<hucreler.length;k++){
        if(/Ba[şs]kan|Müdür|Yrd/i.test(hucreler[k].metin)) break;
        parcalar2.push(hucreler[k].metin);
      }
      ogretmen = parcalar2.join(' ').replace(/^:\s*/,'').trim();
      break;
    }

    const baslikMi = hucreler=>{
      const t = hucreler.map(h=>SD_UTIL.slug(h.metin)).join('|');
      return t.includes('cinsiyet') && (t.includes('soyad') || t.includes('adi'));
    };
    const bIdx = hucreliSatirlar.findIndex(baslikMi);
    if(bIdx < 0) return { sinif, ogretmen, baslik:null, satirlar:[] };

    const cipalar = hucreliSatirlar[bIdx];
    const cikti = [];
    for(let i=bIdx+1;i<hucreliSatirlar.length;i++){
      const hucreler = hucreliSatirlar[i];
      if(!hucreler.length) continue;
      const birlesik = hucreler.map(h=>h.metin).join(' ');
      if(/Öğrenci Sayısı|Sayfa|e-?okul/i.test(birlesik)) continue;
      if(!/^\s*\d+$/.test(hucreler[0].metin)) continue; // veri satırları S.No ile başlar
      const satir = new Array(cipalar.length).fill('');
      hucreler.forEach(h=>{
        let enIyi=0, enIyiFark=Infinity;
        cipalar.forEach((c,ci)=>{
          const fark = Math.abs(h.x - c.x);
          if(fark < enIyiFark){ enIyiFark = fark; enIyi = ci; }
        });
        satir[enIyi] = satir[enIyi] ? satir[enIyi]+' '+h.metin : h.metin;
      });
      cikti.push(satir);
    }
    return { sinif, ogretmen, baslik:cipalar.map(c=>c.metin), satirlar:cikti };
  },

  dosyaAdindanSinif(ad){
    const m = String(ad||'').match(/(\d+)\s*[\/\-_ ]\s*([A-ZÇĞİÖŞÜa-zçğıöşü])(?![A-Za-zÇĞİÖŞÜçğıöşü])/);
    return m ? m[1]+'/'+m[2].toLocaleUpperCase('tr-TR') : '';
  },

  /** Seçilen bütün PDF'leri tek bir tabloya (matris) çevirir; böylece Excel
      yükleme ile aynı önizleme/eşleştirme akışı kullanılabilir. */
  async pdfDosyalariniOku(dosyalar){
    const lib = window.pdfjsLib;
    if(!lib) throw new Error('PDF okuyucu (pdf.js) yüklenemedi. Sayfayı yenileyin.');
    const BASLIK = ['TC Kimlik No','Öğrenci No','Adı','Soyadı','Cinsiyeti','Doğum Tarihi','Sınıf/Şube','Sınıf Öğretmeni'];
    const matris = [BASLIK];
    for(const dosya of dosyalar){
      const arabellek = await dosya.arrayBuffer();
      const belge = await lib.getDocument({ data:new Uint8Array(arabellek) }).promise;
      /* Bir şubenin listesi birden çok sayfaya taşarsa ve devam sayfasında
         başlık tekrarlanmazsa, son okunan şube geçerli sayılır. */
      let sonSinif='', sonOgretmen='';
      for(let p=1; p<=belge.numPages; p++){
        const sayfa = await belge.getPage(p);
        const cozum = SD_UTIL.pdfIcerikSatirlari(await sayfa.getTextContent());
        if(!cozum.baslik || !cozum.satirlar.length) continue;
        const snf = cozum.sinif || sonSinif || SD_UTIL.dosyaAdindanSinif(dosya.name);
        if(snf) sonSinif = snf;
        const ogr = cozum.ogretmen || (cozum.sinif ? '' : sonOgretmen);
        if(ogr) sonOgretmen = ogr;
        const idx = {};
        cozum.baslik.forEach((h,i)=>{
          const s = SD_UTIL.slug(h);
          if(s==='tc' || s.includes('tckimlik') || s.includes('kimlikno')) idx.tc = i;
          else if(s.includes('ogrencino') || s.includes('okulno')) idx.no = i;
          else if(s==='adi' || s==='ad') idx.ad = i;
          else if(s==='soyadi' || s==='soyad') idx.soyad = i;
          else if(s.includes('cinsiyet')) idx.cinsiyet = i;
          else if(s.includes('dogum')) idx.dogum = i;
        });
        const al = (r,k)=> idx[k]===undefined ? '' : (r[idx[k]] || '');
        cozum.satirlar.forEach(r=>{
          matris.push([ al(r,'tc'), al(r,'no'), al(r,'ad'), al(r,'soyad'),
                        al(r,'cinsiyet'), al(r,'dogum'), snf, ogr ]);
        });
      }
    }
    return { ad: dosyalar.length===1 ? dosyalar[0].name : (dosyalar.length+' PDF dosyası'), matris };
  }
};

/* ============================================================
   MODÜL DURUMU
============================================================ */
const SD = {
  sayfalar: null,      // yüklenen dosyadan çözümlenen sayfalar [{ad, matris}]
  sayfaIndex: 0,
  baslikSatiri: 0,
  esleme: SD_UTIL.bosEsleme(),
  onizleme: null,
  eslemeGoster: false,
  yeniEkle: false,     // sistemde olmayanları yeni kayıt olarak ekle (varsayılan KAPALI)
  yeniGrup: 'Sabah',   // yeni eklenecek kayıtların grubu (bu uygulamada zorunlu alan)
  filtre: 'tumu',
  arama: '',
  mesgul: false,
  /* Üstteki iki kartın (Araçlar / Özet) telefonda açık mı kapalı mı olduğu.
     Bütün ekran her filtre/arama değişiminde innerHTML ile yeniden basıldığı
     için bu bayrak burada, SD durumunda tutulur — yoksa her tuş vuruşunda
     kart kendiliğinden kapanırdı. Varsayılan KAPALI: telefonda sayfa açılır
     açılmaz şube kutucukları ve tablo görünsün, araç/özet dokunulunca gelsin. */
  aracAcik: false,
  ozetAcik: false,
  yazdirTip: 'standart'  // Sınıf Listesi (PDF) penceresinde seçili çıktı türü: 'standart' | 'resimli'
};

/* ============================================================
   ANA EKRAN
============================================================ */
/** Sınıf Dağılımı sayfasının tamamını (istatistikler, şube kutuları, tablo) çizer. */
function sinifDagilimiRenderla(){
  const kap = document.getElementById('sinifDagilimiIcerik');
  if(!kap) return;

  const gruplar = sdGruplar();
  const atanmamis = OGRENCILER.filter(o=>!o.sinif);
  const toplamlar = {
    kiz: OGRENCILER.filter(o=>temizMetin(o.cinsiyet)==='kiz').length,
    erkek: OGRENCILER.filter(o=>temizMetin(o.cinsiyet)==='erkek').length,
    yedek: OGRENCILER.filter(o=>o.yedek).length
  };
  const atanan = OGRENCILER.length - atanmamis.length;
  const ortalama = gruplar.length ? (atanan/gruplar.length).toFixed(1).replace('.',',') : '0';

  if(!gruplar.length){
    kap.innerHTML = sdAracCubuguHTML() + `
      <div class="sd-panel sd-empty">
        <p class="sd-empty-title">Henüz şube ataması yok</p>
        <p class="sd-empty-text">
          <b>Liste Yükle</b> ile e-Okul'dan aldığınız <b>Sınıf Listesi PDF</b>'lerini seçin —
          bütün şubeler tek dosyada olabilir, ayrı dosyaları da aynı anda işaretleyebilirsiniz.
          Şube adı (&ldquo;Anasınıfı / A Şubesi&rdquo;) ve öğrenci numaraları PDF başlığından okunur;
          öğrenciler T.C. kimlik numarası, o olmazsa ad soyad ile sistemdeki kayıtlarla eşleştirilir.
          MEB kura sonucu Excel (.xlsx) dosyaları da yüklenebilir.
        </p>
      </div>`;
    return;
  }

  const filtreli = sdFiltreliListe();
  const sinifAdlari = gruplar.map(g=>g.ad);

  kap.innerHTML = sdAracCubuguHTML() + `
    <div class="sd-panel sd-ozet-panel${SD.ozetAcik ? ' is-open' : ''}">
      <button type="button" class="sd-ozet-head" onclick="sdOzetAcKapa()" aria-expanded="${SD.ozetAcik ? 'true' : 'false'}">
        <span class="sd-ozet-head-ico">📊</span>
        <span class="sd-ozet-head-metin">Özet <b>${gruplar.length} şube · ${atanan} öğrenci</b></span>
        <span class="sd-ozet-caret">▸</span>
      </button>
      <div class="sd-stats">
        <span class="sd-stat"><span class="sd-stat-label">Şube</span><span class="sd-stat-value">${gruplar.length}</span></span>
        <span class="sd-stat"><span class="sd-stat-label">Atanan öğrenci</span><span class="sd-stat-value">${atanan}</span></span>
        <span class="sd-stat"><span class="sd-stat-label">Şube ortalaması</span><span class="sd-stat-value">${ortalama}</span></span>
        <span class="sd-stat"><span class="sd-stat-label">Kız / Erkek</span><span class="sd-stat-value"><span class="sd-c-k">${toplamlar.kiz}</span><span class="sd-dim"> / </span><span class="sd-c-e">${toplamlar.erkek}</span></span></span>
        ${toplamlar.yedek ? `<span class="sd-stat"><span class="sd-stat-label">Yedek kayıt</span><span class="sd-stat-value">${toplamlar.yedek}</span></span>` : ''}
      </div>

      <div class="sd-grid">
        <div class="sd-tile sd-tile-all${SD.filtre==='tumu'?' is-active':''}" role="button" tabindex="0"
             onclick="sdFiltreDegistir('tumu')" onkeydown="sdKutuKlavye(event,'tumu')">
          <span class="sd-tile-top"><span class="sd-name">Tümü</span><span class="sd-count">${OGRENCILER.length}</span></span>
          <span class="sd-sub"><span class="sd-k"><i></i>${toplamlar.kiz}</span><span class="sd-e"><i></i>${toplamlar.erkek}</span></span>
          <span class="sd-bar"><i style="width:${OGRENCILER.length ? Math.round(toplamlar.kiz/OGRENCILER.length*100) : 0}%"></i></span>
        </div>
        ${gruplar.map(g=>`
        <div class="sd-tile${SD.filtre===g.ad?' is-active':''}" role="button" tabindex="0"
             title="${escapeHtml(g.ad+(g.ogretmen?' — '+g.ogretmen:'')+' · '+g.toplam+' öğrenci · '+g.kiz+' kız, '+g.erkek+' erkek')}"
             onclick="sdFiltreDegistir('${SD_UTIL.jsDize(g.ad)}')" onkeydown="sdKutuKlavye(event,'${SD_UTIL.jsDize(g.ad)}')">
          <span class="sd-tile-top"><span class="sd-name">${escapeHtml(g.ad)}</span><span class="sd-count">${g.toplam}</span></span>
          <button type="button" class="sd-teacher" title="Sınıf öğretmenini düzenle"
                  onclick="event.stopPropagation(); sdOgretmenDuzenle('${SD_UTIL.jsDize(g.ad)}')">
            <span class="${g.ogretmen?'':'sd-teacher-empty'}">${escapeHtml(g.ogretmen || 'öğretmen girilmedi')}</span><small>✎</small>
          </button>
          <span class="sd-sub">
            <span class="sd-k"><i></i>${g.kiz}</span>
            <span class="sd-e"><i></i>${g.erkek}</span>
            ${g.yedek ? `<span class="sd-y">Yedek ${g.yedek}</span>` : ''}
          </span>
          <span class="sd-bar"><i style="width:${g.toplam ? Math.round(g.kiz/g.toplam*100) : 0}%"></i></span>
        </div>`).join('')}
        ${atanmamis.length ? `
        <div class="sd-tile sd-tile-warn${SD.filtre==='yok'?' is-active':''}" role="button" tabindex="0"
             onclick="sdFiltreDegistir('yok')" onkeydown="sdKutuKlavye(event,'yok')">
          <span class="sd-tile-top"><span class="sd-name">Atanmamış</span><span class="sd-count">${atanmamis.length}</span></span>
          <span class="sd-sub">şubesi belli değil</span>
          <span class="sd-bar"><i style="width:100%"></i></span>
        </div>` : ''}
      </div>

      <div class="sd-tools">
        <span class="sd-search">
          <input type="text" id="sdArama" placeholder="T.C. kimlik veya ad soyad ile ara"
                 value="${escapeHtml(SD.arama)}" oninput="sdAramaDegisti(this.value)">
        </span>
        <span class="sd-tools-info">
          ${SD.filtre==='tumu' ? 'Tüm şubeler' : (SD.filtre==='yok' ? 'Şubesi atanmamış' : escapeHtml(SD.filtre)+' şubesi')}
          <span class="sd-dim"> · </span>${filtreli.length} kayıt
        </span>
        ${(SD.filtre!=='tumu' || SD.arama) ? `<button type="button" class="sd-clear" onclick="sdFiltreTemizle()">filtreyi temizle</button>` : ''}
      </div>
    </div>

    <div class="sd-panel">
      <div class="sd-tablewrap">
        <table class="sd-table">
          <thead><tr>
            <th class="sd-w-no">#</th><th>T.C. Kimlik No</th><th>Ad Soyad</th>
            <th class="sd-w-sm">Okul No</th><th class="sd-w-sm">Cinsiyet</th>
            <th>Veli Telefonu</th><th class="sd-right sd-w-md">Şube</th>
          </tr></thead>
          <tbody>
            ${filtreli.length===0
              ? `<tr><td colspan="7" class="sd-empty-row">${OGRENCILER.length===0 ? 'Sistemde öğrenci kaydı bulunmuyor.' : 'Bu filtreye uygun kayıt bulunamadı.'}</td></tr>`
              : filtreli.map((o,i)=>`
              <tr>
                <td class="sd-dim">${i+1}</td>
                <td class="mono">${o.tc ? escapeHtml(o.tc) : '<span class="sd-dim">—</span>'}</td>
                <td class="sd-strong">${escapeHtml(o.adSoyad)}${o.yedek ? ' <span class="sd-dim">(yedek)</span>' : ''}</td>
                <td class="sd-dim">${escapeHtml(o.okulNo || '—')}</td>
                <td>${escapeHtml(o.cinsiyet || '')}</td>
                <td class="mono">${o.telefon ? escapeHtml(o.telefon) : '<span class="sd-dim">—</span>'}</td>
                <td class="sd-right">
                  <select class="sd-select${o.sinif ? '' : ' sd-select-empty'}" onchange="sdSinifSecildi('${o.id}', this.value)">
                    <option value=""${o.sinif ? '' : ' selected'}>Atanmamış</option>
                    ${sinifAdlari.map(ad=>`<option value="${escapeHtml(ad)}"${o.sinif===ad?' selected':''}>${escapeHtml(ad)}</option>`).join('')}
                    <option value="__yeni__">Yeni şube ekle…</option>
                  </select>
                </td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

/** Sayfanın üstündeki eylem şeridi (Liste Yükle / Excel / PDF / Temizle).
    Masaüstünde açıklama + düğmeler her zaman görünür. Telefonda ise
    Ayarlar sayfasındaki kart akordeonuyla aynı dili konuşur: yalnızca
    başlık satırı (.sd-arac-head) görünür, gövde SD.aracAcik açık olana
    kadar gizli kalır — üstte kalıcı yer kaplayan 4 düğme + açıklama
    metni artık tek satırlık bir "Araçlar" şeridine iniyor. */
function sdAracCubuguHTML(){
  return `
    <div class="sd-panel sd-arac-cubugu no-print${SD.aracAcik ? ' is-open' : ''}">
      <button type="button" class="sd-arac-head" onclick="sdAracAcKapa()" aria-expanded="${SD.aracAcik ? 'true' : 'false'}">
        <span class="sd-arac-head-ico">🛠️</span>
        <span class="sd-arac-head-metin">Araçlar <span class="sd-dim">· Liste Yükle / Aktar / Yazdır</span></span>
        <span class="sd-arac-caret">▸</span>
      </button>
      <div class="sd-arac-body">
        <p class="small sd-arac-metin">e-Okul sınıf listesi (PDF) ya da kura sonucu (Excel) yükleyin; şubeler sistemdeki kayıtlarla eşleştirilsin. Şube Kuraları sonucunu değiştirmez.</p>
        <div class="sd-arac-butonlar">
          <button class="btn btn-gold sd-arac-ana" onclick="sdYuklemeBilgisiAc()" ${SD.mesgul?'disabled':''}>📤 ${SD.mesgul?'Okunuyor…':'Liste Yükle (PDF / Excel)'}</button>
          <input type="file" id="sdDosyaInput" accept=".pdf,.xlsx,.xls" multiple style="display:none" onchange="sdDosyaSecildi(this)">
          <button class="btn btn-outline" onclick="sdExceleAktar()">📥 Excel'e Aktar</button>
          <button class="btn btn-outline" onclick="sdYazdirSecAc()">🖨️ Sınıf Listesi (PDF)</button>
          <button class="btn btn-danger sd-arac-temizle" onclick="sdAtamalariTemizle()">🗑️ Temizle</button>
        </div>
      </div>
    </div>`;
}

/** Araçlar / Özet kartlarını açar-kapatır (yalnızca telefonda görsel etkisi
    var — bkz. css/sinif-dagilimi.css). Ekran her seferinde yeniden basıldığı
    için durum SD nesnesinde saklanır, ardından tam render tetiklenir. */
function sdAracAcKapa(){ SD.aracAcik = !SD.aracAcik; sinifDagilimiRenderla(); }
function sdOzetAcKapa(){ SD.ozetAcik = !SD.ozetAcik; sinifDagilimiRenderla(); }

/** Şubeleri, her birinin öğrenci listesi ve sayımlarıyla birlikte döner. */
function sdGruplar(){
  const adlar = Array.from(new Set(OGRENCILER.filter(o=>o.sinif).map(o=>o.sinif)))
    .sort((a,b)=>a.localeCompare(b,'tr'));
  return adlar.map(ad=>{
    const liste = OGRENCILER.filter(o=>o.sinif===ad)
      .sort((a,b)=>temizMetin(a.adSoyad).localeCompare(temizMetin(b.adSoyad),'tr'));
    return {
      ad, liste,
      ogretmen: (liste.find(o=>o.sinifOgretmeni)||{}).sinifOgretmeni || '',
      toplam: liste.length,
      kiz: liste.filter(o=>temizMetin(o.cinsiyet)==='kiz').length,
      erkek: liste.filter(o=>temizMetin(o.cinsiyet)==='erkek').length,
      yedek: liste.filter(o=>o.yedek).length,
      yabanci: liste.filter(o=>temizMetin(o.uyruk)==='yabanci').length,
      telefonlu: liste.filter(o=>o.telefon && o.telefon.length>=10).length
    };
  });
}

function sdFiltreliListe(){
  const q = temizMetin(SD.arama);
  const qtc = SD.arama.replace(/\D/g,'');
  let liste = OGRENCILER.filter(o=>{
    if(!q) return true;
    return temizMetin(o.adSoyad).includes(q) || (qtc && String(o.tc||'').includes(qtc));
  });
  if(SD.filtre==='yok') liste = liste.filter(o=>!o.sinif);
  else if(SD.filtre!=='tumu') liste = liste.filter(o=>o.sinif===SD.filtre);
  return liste.sort((a,b)=>{
    const sa = a.sinif || 'ZZZ', sb = b.sinif || 'ZZZ';
    if(sa!==sb) return sa.localeCompare(sb,'tr');
    return temizMetin(a.adSoyad).localeCompare(temizMetin(b.adSoyad),'tr');
  });
}

function sdFiltreDegistir(deger){
  SD.filtre = (SD.filtre===deger && deger!=='tumu') ? 'tumu' : deger;
  sinifDagilimiRenderla();
}
function sdKutuKlavye(e, deger){
  if(e.key==='Enter' || e.key===' '){ e.preventDefault(); sdFiltreDegistir(deger); }
}
function sdFiltreTemizle(){ SD.filtre='tumu'; SD.arama=''; sinifDagilimiRenderla(); }
function sdAramaDegisti(deger){
  SD.arama = deger;
  const odakliydi = document.activeElement === document.getElementById('sdArama');
  sinifDagilimiRenderla();
  /* Ekran yeniden çizildiği için arama kutusu DOM'dan gitti; imleci geri koy. */
  if(odakliydi){
    const el = document.getElementById('sdArama');
    if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
  }
}

/* ============================================================
   ELLE ŞUBE / ÖĞRETMEN DÜZENLEME
============================================================ */
function sdSinifSecildi(id, deger){
  const o = OGRENCILER.find(x=>x.id===id);
  if(!o) return;
  let sinif = deger;
  if(deger==='__yeni__'){
    const ham = prompt('Yeni şube adı (örn: Anasınıfı/D)');
    if(!ham){ sinifDagilimiRenderla(); return; }
    sinif = SD_UTIL.sinifNormalle(ham);
    if(!sinif){ sinifDagilimiRenderla(); return; }
  }
  const eski = o.sinif || '';
  o.sinif = sinif || '';
  if(!o.sinif) o.sinifOgretmeni = '';
  else {
    /* Yeni şubeye taşınan öğrenci, o şubenin öğretmenini devralır. */
    const hedef = OGRENCILER.find(x=>x.sinif===o.sinif && x.sinifOgretmeni && x.id!==o.id);
    o.sinifOgretmeni = hedef ? hedef.sinifOgretmeni : '';
  }
  if(!ogrencileriKaydet(OGRENCILER)){ o.sinif = eski; return; }
  logKaydet('Şube ataması değiştirildi', o.adSoyad+' (T.C. '+o.tc+') — '+(eski||'Atanmamış')+' → '+(o.sinif||'Atanmamış'));
  sinifDagilimiRenderla();
}

function sdOgretmenDuzenle(sinif){
  const mevcut = (OGRENCILER.find(o=>o.sinif===sinif && o.sinifOgretmeni)||{}).sinifOgretmeni || '';
  const ham = prompt(sinif+' şubesinin sınıf öğretmeni', mevcut);
  if(ham===null) return;
  const ad = trBuyuk(ham);
  if(ad===mevcut) return;
  const hedefler = OGRENCILER.filter(o=>o.sinif===sinif);
  if(!hedefler.length) return;
  hedefler.forEach(o=>{ o.sinifOgretmeni = ad; });
  if(!ogrencileriKaydet(OGRENCILER)) return;
  logKaydet('Sınıf öğretmeni güncellendi', sinif+' — '+(ad || '(temizlendi)'));
  toast(ad ? sinif+' şubesinin öğretmeni "'+ad+'" olarak kaydedildi.' : sinif+' şubesinin öğretmen bilgisi temizlendi.', 'ok');
  sinifDagilimiRenderla();
}

function sdAtamalariTemizle(){
  const etkilenen = OGRENCILER.filter(o=>o.sinif || o.sinifOgretmeni || o.okulNo);
  if(!etkilenen.length){ toast('Temizlenecek şube ataması yok.','err'); return; }
  if(!confirm('Tüm öğrencilerin ŞUBE, SINIF ÖĞRETMENİ ve OKUL NO bilgisi silinecek.\n\n'
    + 'Öğrenci kayıtları silinmez, Şube Kuraları sonucu etkilenmez — yalnızca bu ekrandan yapılan '
    + etkilenen.length + ' atama sıfırlanır.\n\nOnaylıyor musunuz?')) return;
  etkilenen.forEach(o=>{ o.sinif=''; o.sinifOgretmeni=''; o.okulNo=''; });
  if(!ogrencileriKaydet(OGRENCILER)) return;
  logKaydet('Sınıf atamaları temizlendi', etkilenen.length+' kaydın şube/öğretmen/okul no bilgisi sıfırlandı');
  toast('Sınıf atamaları temizlendi.','ok');
  SD.filtre='tumu';
  sinifDagilimiRenderla();
}

/* ============================================================
   İÇE AKTARMA — 1) bilgilendirme, 2) dosya okuma
============================================================ */
function sdPencereAl(id){
  let bg = document.getElementById(id);
  if(bg) return bg;
  bg = document.createElement('div');
  bg.id = id;
  bg.className = 'sd-modal-bg';
  bg.addEventListener('click', e=>{ if(e.target===bg) bg.classList.remove('show'); });
  document.body.appendChild(bg);
  return bg;
}
function sdPencereKapat(id){
  const bg = document.getElementById(id);
  if(bg) bg.classList.remove('show');
}

function sdYuklemeBilgisiAc(){
  const bg = sdPencereAl('sdBilgiModalBg');
  bg.innerHTML = `
    <div class="sd-modal">
      <div class="sd-modal-head">
        <div><h3>Liste Yükle</h3><p>Dosyayı seçmeden önce lütfen okuyun.</p></div>
        <button type="button" class="sd-modal-close" onclick="sdPencereKapat('sdBilgiModalBg')">&times;</button>
      </div>
      <div class="sd-modal-body">
        <p class="sd-info-lead">
          e-Okul sisteminden <b>Öğrenci İşleri → Yazdır</b> menüsünden indirdiğiniz
          <b>toplu sınıf listesini</b> yükleyiniz.
        </p>
        <p class="sd-info-note">
          Bütün şubeler tek PDF içinde olabilir; ayrı dosyalar hâlindeyse hepsini aynı anda
          seçebilirsiniz. Şube adı ve sınıf öğretmeni her sayfanın başlığından okunur
          (&ldquo;Anasınıfı / A Şubesi&rdquo; ve &ldquo;1. Sınıf / A Şubesi&rdquo; biçimlerinin ikisi de tanınır).
          MEB kura sonucu Excel (.xlsx) dosyaları da yüklenebilir.
        </p>
      </div>
      <div class="sd-modal-foot" style="justify-content:flex-end;">
        <button class="btn btn-outline" onclick="sdPencereKapat('sdBilgiModalBg')">Vazgeç</button>
        <button class="btn btn-gold" onclick="sdPencereKapat('sdBilgiModalBg'); document.getElementById('sdDosyaInput').click();">Dosya Seç</button>
      </div>
    </div>`;
  bg.classList.add('show');
}

function sdExcelOku(dosya){
  return new Promise((resolve, reject)=>{
    const okuyucu = new FileReader();
    okuyucu.onerror = ()=>reject(new Error('Dosya okunamadı.'));
    okuyucu.onload = evt=>{
      try{
        const XL = window.XLSX;
        const wb = XL.read(new Uint8Array(evt.target.result), { type:'array', cellDates:true });
        resolve(wb.SheetNames.map(ad=>({
          ad,
          matris: XL.utils.sheet_to_json(wb.Sheets[ad], { header:1, raw:true, defval:'' })
        })).filter(s=>s.matris.length>0));
      }catch(e){ reject(e); }
    };
    okuyucu.readAsArrayBuffer(dosya);
  });
}

async function sdDosyaSecildi(input){
  const dosyalar = Array.from(input.files||[]);
  input.value = '';
  if(!dosyalar.length) return;
  const pdfler = dosyalar.filter(f=>/\.pdf$/i.test(f.name));
  const exceller = dosyalar.filter(f=>/\.xlsx?$/i.test(f.name));

  SD.mesgul = true; sinifDagilimiRenderla();
  try{
    if(pdfler.length){
      const sayfa = await SD_UTIL.pdfDosyalariniOku(pdfler);
      if(sayfa.matris.length < 2){
        toast('PDF içinde sınıf listesi tablosu bulunamadı. e-Okul "Sınıf Listesi" çıktısı olduğundan emin olun.','err');
      } else {
        SD.sayfalar = [sayfa];
        sdOnizlemeAc();
      }
    } else if(exceller.length){
      if(typeof XLSX === 'undefined'){ toast('Excel kütüphanesi yüklenemedi. Sayfayı yenileyin.','err'); return; }
      const cozum = await sdExcelOku(exceller[0]);
      if(!cozum.length) toast('Dosyada okunabilir bir sayfa bulunamadı.','err');
      else { SD.sayfalar = cozum; sdOnizlemeAc(); }
    } else {
      toast('Yalnızca .pdf, .xlsx veya .xls dosyaları yüklenebilir.','err');
    }
  }catch(e){
    console.error(e);
    toast('Dosya okunurken hata oluştu: '+(e.message||'bilinmeyen hata'),'err');
  }finally{
    SD.mesgul = false;
    sinifDagilimiRenderla();
  }
}

/* ============================================================
   İÇE AKTARMA — 3) önizleme ve eşleştirme
============================================================ */
function sdOnizlemeAc(){
  SD.sayfaIndex = 0;
  SD.eslemeGoster = false;
  SD.yeniEkle = false;
  sdSayfaDegisti(0);
}

function sdSayfaDegisti(index){
  SD.sayfaIndex = parseInt(index,10) || 0;
  const matris = sdAktifMatris();
  SD.baslikSatiri = SD_UTIL.baslikSatiriBul(matris);
  SD.esleme = SD_UTIL.otoEsleme(matris[SD.baslikSatiri]);
  sdOnizlemeCiz();
}
function sdAktifMatris(){
  return (SD.sayfalar && SD.sayfalar[SD.sayfaIndex] ? SD.sayfalar[SD.sayfaIndex].matris : []) || [];
}
function sdBaslikSatiriDegisti(deger){
  SD.baslikSatiri = parseInt(deger,10) || 0;
  SD.esleme = SD_UTIL.otoEsleme(sdAktifMatris()[SD.baslikSatiri]);
  sdOnizlemeCiz();
}
function sdEslemeDegisti(alan, deger){
  SD.esleme[alan] = parseInt(deger,10);
  sdOnizlemeCiz();
}
function sdEslemeGosterToggle(){
  SD.eslemeGoster = !SD.eslemeGoster;
  sdOnizlemeCiz();
}
function sdYeniEkleToggle(acik){
  SD.yeniEkle = !!acik;
  sdOnizlemeCiz();
}
function sdYeniGrupDegisti(deger){
  SD.yeniGrup = deger;
  sdOnizlemeCiz();
}

/**
 * Seçili sayfayı, seçili başlık satırı ve sütun eşlemesiyle satır satır çözer;
 * her satırı sistemdeki kayıtlarla eşleştirip durum (eşleşti / yeni / atlandı)
 * ve gerekçe üretir. Hiçbir şey kaydedilmez — yalnızca önizleme verisi döner.
 */
function sdOnizlemeHesapla(){
  const matris = sdAktifMatris();
  const satirlar = [];
  let eslesen=0, yeni=0, atlanan=0;

  /* EŞLEŞTİRME YALNIZCA ASİL KAYITLAR ÜZERİNDEN YAPILIR.
     Bu uygulamada aynı çocuk iki ayrı kayıt olarak bulunabilir: bir grupta
     asil, diğer grupta yedek (bkz. "Ayrıca ... yedek listesine de ekle").
     Yedek kayıtlar arama havuzuna alınsaydı, aynı T.C. iki kez bulunduğu için
     şube bilgisi yanlışlıkla yedek kaydın üzerine yazılabilirdi. Bu yüzden
     havuz yalnızca asil (yedek olmayan) kayıtlardan kurulur. */
  const asiller = OGRENCILER.filter(o=>!o.yedek);
  const tcIle = new Map();
  const isimIle = new Map();
  asiller.forEach(o=>{
    const tc = String(o.tc||'').trim();
    if(tc) tcIle.set(tc, o);
    const k = SD_UTIL.isimAnahtari(o.adSoyad);
    if(!k) return;
    if(!isimIle.has(k)) isimIle.set(k, []);
    isimIle.get(k).push(o);
  });
  /* Yalnızca yedek listesinde bulunan öğrenciler: bunlar "yeni kayıt" sayılıp
     mükerrer bir kayıt oluşturulmasın diye ayrıca aranır ve gerekçesiyle
     birlikte atlanır. */
  const yedekler = OGRENCILER.filter(o=>o.yedek);
  const yedekteVarMi = (tc,k)=> yedekler.some(x =>
    (tc && String(x.tc||'').trim()===tc) || (k && SD_UTIL.isimAnahtari(x.adSoyad)===k));
  /* Silinen (arşivlenmiş) kayıtlar: uygulamanın her yerinde olduğu gibi
     depodan taze okunur — arşivdeki kayıtlar düz öğrenci nesneleridir. */
  const silinenler = (typeof silinenleriYukle === 'function' ? silinenleriYukle() : (STATE.silinenler||[]));
  const silinendeVarMi = (tc,k)=> silinenler.some(x =>
    (tc && String(x.tc||'').trim()===tc) || (k && SD_UTIL.isimAnahtari(x.adSoyad)===k));

  const kullanilanIdler = new Set();
  const gorulenAnahtarlar = new Set();

  for(let i=SD.baslikSatiri+1; i<matris.length; i++){
    const r = matris[i];
    if(!r || r.every(h=>h==null || String(h).trim()==='')) continue;

    const tc = String(SD_UTIL.hucre(r, SD.esleme.tc) || '').replace(/\D/g,'');
    let ad = String(SD_UTIL.hucre(r, SD.esleme.adSoyad) || '').trim();
    if(!ad){
      const a = String(SD_UTIL.hucre(r, SD.esleme.ad) || '').trim();
      const s = String(SD_UTIL.hucre(r, SD.esleme.soyad) || '').trim();
      ad = (a+' '+s).trim();
    }
    ad = trBuyuk(ad);

    let hamSinif = SD_UTIL.hucre(r, SD.esleme.sinif);
    if(!hamSinif){
      const d = SD_UTIL.hucre(r, SD.esleme.sinifDuzey);
      const s = SD_UTIL.hucre(r, SD.esleme.sube);
      hamSinif = (d+' '+s).trim();
    }
    const sinif = SD_UTIL.sinifNormalle(hamSinif);
    const okulNo = String(SD_UTIL.hucre(r, SD.esleme.okulNo) || '').replace(/\D/g,'');
    const cinsHam = String(SD_UTIL.hucre(r, SD.esleme.cinsiyet) || '').trim();
    const cinsiyet = temizMetin(cinsHam).startsWith('k') ? 'Kız' : (cinsHam ? 'Erkek' : '');
    const dogum = SD.esleme.dogum>=0 ? excelTarihCoz(SD_UTIL.hucre(r, SD.esleme.dogum)) : '';
    const telefon = telefonDuzenle(SD_UTIL.hucre(r, SD.esleme.telefon));
    const ogretmen = trBuyuk(String(SD_UTIL.hucre(r, SD.esleme.ogretmen) || '').trim());
    const anahtar = SD_UTIL.isimAnahtari(ad);

    const satir = { satirNo:i+1, tc, adSoyad:ad, sinif, okulNo, cinsiyet, dogum, telefon, ogretmen };

    if(!ad){ satir.durum='atla'; satir.gerekce='Ad Soyad okunamadı'; }
    else if(!sinif){ satir.durum='atla'; satir.gerekce='Şube bilgisi okunamadı'; }
    else {
      const tekilAnahtar = tc || anahtar;
      if(gorulenAnahtarlar.has(tekilAnahtar)){
        satir.durum='atla'; satir.gerekce='Dosyada tekrar eden satır';
      } else {
        gorulenAnahtarlar.add(tekilAnahtar);
        let hedef = tc ? tcIle.get(tc) : null;
        let nasil = hedef ? 'T.C. ile' : '';
        if(!hedef){
          const adaylar = isimIle.get(anahtar) || [];
          if(adaylar.length===1){ hedef = adaylar[0]; nasil = 'Ad soyad ile'; }
          else if(adaylar.length>1){
            satir.durum='atla'; satir.gerekce='Aynı isimde birden fazla kayıt var — elle atayın';
          }
        }
        if(!satir.durum){
          if(hedef && kullanilanIdler.has(hedef.id)){
            satir.durum='atla'; satir.gerekce='Bu kayda zaten atama yapıldı';
          } else if(hedef){
            kullanilanIdler.add(hedef.id);
            satir.durum='eslesti';
            satir.gerekce = nasil;
            satir.hedefId = hedef.id;
          } else if(yedekteVarMi(tc, anahtar)){
            satir.durum='atla'; satir.gerekce='Yalnızca yedek listesinde kayıtlı — önce asil kayda alın';
          } else if(silinendeVarMi(tc, anahtar)){
            satir.durum='atla'; satir.gerekce='"Silinen Kayıtlar" listesinde — önce geri alın';
          } else {
            satir.durum='yeni'; satir.gerekce='Sistemde kayıtlı değil';
          }
        }
      }
    }

    if(satir.durum==='eslesti') eslesen++;
    else if(satir.durum==='yeni') yeni++;
    else atlanan++;
    satirlar.push(satir);
  }

  const sayimlar = {}, ogretmenler = {};
  satirlar.forEach(s=>{
    if(s.durum==='atla' || !s.sinif) return;
    sayimlar[s.sinif] = (sayimlar[s.sinif]||0)+1;
    if(s.ogretmen && !ogretmenler[s.sinif]) ogretmenler[s.sinif] = s.ogretmen;
  });
  const subeler = Object.keys(sayimlar).sort((a,b)=>a.localeCompare(b,'tr'))
    .map(ad=>({ ad, sayi:sayimlar[ad], ogretmen:ogretmenler[ad]||'' }));

  return { satirlar, eslesen, yeni, atlanan, subeler };
}

const SD_ESLEME_ALANLARI = [
  { anahtar:'tc',         etiket:'T.C. Kimlik No' },
  { anahtar:'adSoyad',    etiket:'Ad Soyad (tek sütun)' },
  { anahtar:'ad',         etiket:'Adı (ayrı sütunsa)' },
  { anahtar:'soyad',      etiket:'Soyadı (ayrı sütunsa)' },
  { anahtar:'sinif',      etiket:'Sınıf/Şube (tek sütun)' },
  { anahtar:'sinifDuzey', etiket:'Sınıf (ayrı sütunsa)' },
  { anahtar:'sube',       etiket:'Şube (ayrı sütunsa)' },
  { anahtar:'ogretmen',   etiket:'Sınıf Öğretmeni' },
  { anahtar:'okulNo',     etiket:'Okul No' },
  { anahtar:'cinsiyet',   etiket:'Cinsiyet' },
  { anahtar:'dogum',      etiket:'Doğum Tarihi' },
  { anahtar:'telefon',    etiket:'Veli Telefonu' }
];

function sdOnizlemeCiz(){
  const matris = sdAktifMatris();
  SD.onizleme = sdOnizlemeHesapla();
  const p = SD.onizleme;
  const sutunSayisi = matris.reduce((m,r)=>Math.max(m,(r||[]).length), 0);
  const basliklar = matris[SD.baslikSatiri] || [];
  const uygulanacak = p.eslesen + (SD.yeniEkle ? p.yeni : 0);

  const bg = sdPencereAl('sdOnizlemeModalBg');
  bg.innerHTML = `
    <div class="sd-modal sd-modal-genis">
      <div class="sd-modal-head">
        <div>
          <h3>İçe Aktarma Önizlemesi</h3>
          <p>${escapeHtml((SD.sayfalar[SD.sayfaIndex]||{}).ad || '')} · ${Math.max(0, matris.length - SD.baslikSatiri - 1)} veri satırı okundu</p>
        </div>
        <button type="button" class="sd-modal-close" onclick="sdOnizlemeIptal()">&times;</button>
      </div>

      <div class="sd-onizleme-ust">
        ${SD.sayfalar.length>1 ? `
          <label style="font-size:12px;font-weight:700;color:var(--muted);">Sayfa
            <select onchange="sdSayfaDegisti(this.value)" style="margin-left:6px;padding:5px 8px;border:1px solid var(--line);border-radius:8px;">
              ${SD.sayfalar.map((s,i)=>`<option value="${i}"${i===SD.sayfaIndex?' selected':''}>${escapeHtml(s.ad)}</option>`).join('')}
            </select>
          </label>` : ''}
        <label style="font-size:12px;font-weight:700;color:var(--muted);">Başlık satırı
          <select onchange="sdBaslikSatiriDegisti(this.value)" style="margin-left:6px;padding:5px 8px;border:1px solid var(--line);border-radius:8px;">
            ${matris.slice(0, Math.min(matris.length,15)).map((r,i)=>
              `<option value="${i}"${i===SD.baslikSatiri?' selected':''}>${i+1}. satır — ${escapeHtml((r||[]).slice(0,4).join(' | ')).slice(0,60)}</option>`).join('')}
          </select>
        </label>
        <span class="sd-rozet sd-rozet-ok">${p.eslesen} eşleşti</span>
        <span class="sd-rozet sd-rozet-yeni">${p.yeni} yeni</span>
        <span class="sd-rozet sd-rozet-atla">${p.atlanan} atlandı</span>
        <span style="font-size:11px;font-weight:700;color:var(--muted);">Eşleştirme yalnızca asil kayıtlar üzerinde yapılır.</span>
        <button type="button" class="sd-clear" onclick="sdEslemeGosterToggle()">${SD.eslemeGoster?'sütun eşlemesini gizle':'sütun eşlemesini düzenle'}</button>
      </div>

      ${SD.eslemeGoster ? `
      <div class="sd-esleme-grid">
        ${SD_ESLEME_ALANLARI.map(a=>`
          <label>${escapeHtml(a.etiket)}
            <select onchange="sdEslemeDegisti('${a.anahtar}', this.value)">
              <option value="-1"${SD.esleme[a.anahtar]===-1?' selected':''}>— yok —</option>
              ${Array.from({length:sutunSayisi}).map((_,i)=>
                `<option value="${i}"${SD.esleme[a.anahtar]===i?' selected':''}>${SD_UTIL.sutunEtiketi(i)} · ${escapeHtml(String(basliklar[i]||'').slice(0,24))}</option>`).join('')}
            </select>
          </label>`).join('')}
      </div>` : ''}

      ${p.subeler.length ? `
      <div class="sd-subeler">
        <span style="font-size:11px;font-weight:800;text-transform:uppercase;color:var(--muted);align-self:center;">Okunan şubeler (${p.subeler.length})</span>
        ${p.subeler.map(s=>`<span class="sd-sube-etiket">${escapeHtml(s.ad)} <span>· ${s.sayi}${s.ogretmen?' · '+escapeHtml(s.ogretmen):''}</span></span>`).join('')}
      </div>` : ''}

      <div class="sd-modal-body" style="padding:0;">
        ${p.satirlar.length===0
          ? `<p style="text-align:center;padding:48px 20px;color:var(--muted);">Bu ayarlarla okunabilen satır yok. Başlık satırını veya sütun eşlemesini değiştirin.</p>`
          : `<table class="sd-onizleme-tablo">
              <thead><tr><th>Satır</th><th>T.C.</th><th>Ad Soyad</th><th>Şube</th><th>Okul No</th><th>Durum</th><th>Açıklama</th></tr></thead>
              <tbody>
                ${p.satirlar.map(s=>`
                  <tr class="${s.durum==='atla'?'sd-satir-atla':''}">
                    <td class="sd-dim">${s.satirNo}</td>
                    <td class="mono">${escapeHtml(s.tc||'-')}</td>
                    <td class="sd-strong">${escapeHtml(s.adSoyad||'-')}</td>
                    <td style="font-weight:800;color:var(--gold);">${escapeHtml(s.sinif||'-')}</td>
                    <td class="sd-dim">${escapeHtml(s.okulNo||'-')}</td>
                    <td>${s.durum==='eslesti'
                      ? '<span class="sd-durum sd-durum-ok">Eşleşti</span>'
                      : (s.durum==='yeni' ? '<span class="sd-durum sd-durum-yeni">Yeni</span>'
                                          : '<span class="sd-durum sd-durum-atla">Atlandı</span>')}</td>
                    <td class="sd-dim">${escapeHtml(s.gerekce||'')}</td>
                  </tr>`).join('')}
              </tbody>
            </table>`}
      </div>

      <div class="sd-modal-foot">
        <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;font-size:13px;">
          <label style="display:flex;align-items:center;gap:7px;cursor:pointer;font-weight:600;">
            <input type="checkbox" ${SD.yeniEkle?'checked':''} onchange="sdYeniEkleToggle(this.checked)">
            Sistemde olmayanları yeni kayıt olarak ekle
          </label>
          ${SD.yeniEkle ? `
            <label style="display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:var(--muted);">
              Grubu:
              <select onchange="sdYeniGrupDegisti(this.value)" style="padding:5px 8px;border:1px solid var(--line);border-radius:8px;">
                <option value="Sabah"${SD.yeniGrup==='Sabah'?' selected':''}>Sabah</option>
                <option value="Öğle"${SD.yeniGrup==='Öğle'?' selected':''}>Öğle</option>
                <option value="4 Yaş"${SD.yeniGrup==='4 Yaş'?' selected':''}>4 Yaş Grubu</option>
              </select>
            </label>` : ''}
        </div>
        <div style="display:flex;gap:8px;">
          <button class="btn btn-outline" onclick="sdOnizlemeIptal()">İptal Et</button>
          <button class="btn btn-gold" ${uygulanacak===0?'disabled':''} onclick="sdIceAktarUygula()">${uygulanacak} Kaydı İşle</button>
        </div>
      </div>
    </div>`;
  bg.classList.add('show');
}

function sdOnizlemeIptal(){
  SD.sayfalar = null;
  SD.onizleme = null;
  sdPencereKapat('sdOnizlemeModalBg');
}

/**
 * Önizlemedeki "eşleşti" satırlarını mevcut kayıtlara işler, "yeni" satırları
 * (kutucuk işaretliyse) yeni öğrenci olarak ekler. Eşleşen kayıtlarda BOŞ olan
 * alanlar listeden tamamlanır; dolu alanlara dokunulmaz.
 */
function sdIceAktarUygula(){
  const p = SD.onizleme;
  if(!p) return;
  const oncekiKopya = OGRENCILER.map(o=>Object.assign({},o));
  let guncellenen = 0;
  const yeniler = [];

  p.satirlar.forEach(s=>{
    if(s.durum==='eslesti'){
      const o = OGRENCILER.find(x=>x.id===s.hedefId);
      if(!o) return;
      o.sinif = s.sinif;
      o.sinifOgretmeni = s.ogretmen || o.sinifOgretmeni || '';
      o.okulNo = s.okulNo || o.okulNo || '';
      /* Boş alanları e-Okul listesinden tamamla; dolu olanlara dokunma. */
      if(!o.telefon && s.telefon) o.telefon = s.telefon;
      if(!o.cinsiyet && s.cinsiyet) o.cinsiyet = s.cinsiyet;
      if(!o.dogumTarihi && s.dogum) o.dogumTarihi = s.dogum;
      guncellenen++;
    } else if(s.durum==='yeni' && SD.yeniEkle){
      yeniler.push({
        id: uuidUret(),
        sira: OGRENCILER.length + yeniler.length + 1,
        tc: s.tc || '',
        adSoyad: s.adSoyad,
        dogumTarihi: s.dogum || '',
        grup: SD.yeniGrup==='4 Yaş' ? 'Sabah' : SD.yeniGrup,
        cinsiyet: s.cinsiyet || 'Erkek',
        telefon: s.telefon || '',
        babaAdi:'', babaMeslek:'', anneAdi:'', anneMeslek:'',
        ozelDurum:'YOK', ozelNot:'',
        uyruk:'Türk',
        dortYas: SD.yeniGrup==='4 Yaş',
        yedek:false,
        kimlikFoto:'', profilFoto:'',
        evrakTeslim:false, aidatYatir:false,
        kayitTarihi: new Date().toISOString(),
        ekleyenRol:'e-Okul Sınıf Listesi İçe Aktarımı',
        sinif: s.sinif,
        sinifOgretmeni: s.ogretmen || '',
        okulNo: s.okulNo || ''
      });
    }
  });

  if(yeniler.length) OGRENCILER.push(...yeniler);
  if(!ogrencileriKaydet(OGRENCILER)){
    OGRENCILER = oncekiKopya;   // depolama dolu vb. — bellekteki değişiklikleri geri al
    return;
  }

  const parcalar = [];
  if(guncellenen) parcalar.push(guncellenen+' öğrencinin şubesi kaydedildi');
  if(yeniler.length) parcalar.push(yeniler.length+' yeni kayıt eklendi');
  logKaydet('Sınıf dağılımı içe aktarıldı', parcalar.join(', ')+' ('+p.subeler.length+' şube)');
  toast(parcalar.join(', ')+'.','ok');

  sdOnizlemeIptal();
  if(typeof listeRenderla === 'function' && document.getElementById('page-liste').classList.contains('active')) listeRenderla();
  sinifDagilimiRenderla();
}

/* ============================================================
   EXCEL DÖKÜMÜ
   Özet + her şube için ayrı sayfa + tüm öğrenciler + atanmamışlar.
============================================================ */
function sdStilliSayfa(baslik, basliklar, satirlar, vurgu, solNot){
  const XL = sdExcelKutuphanesi();
  const cerceve = {
    top:{style:'thin',color:{rgb:'DCE1E8'}}, bottom:{style:'thin',color:{rgb:'DCE1E8'}},
    left:{style:'thin',color:{rgb:'DCE1E8'}}, right:{style:'thin',color:{rgb:'DCE1E8'}}
  };
  const baslikStil = { font:{bold:true,color:{rgb:'FFFFFF'},sz:14}, fill:{fgColor:{rgb:'0B1420'}},
                       alignment:{horizontal:'center',vertical:'center'}, border:cerceve };
  const sutunStil  = { font:{bold:true,color:{rgb:'FFFFFF'},sz:11}, fill:{fgColor:{rgb: vurgu || '1F7A6C'}},
                       alignment:{horizontal:'center',vertical:'center'}, border:cerceve };
  const cift = { font:{color:{rgb:'182233'},sz:11}, fill:{fgColor:{rgb:'F4F6F9'}},
                 alignment:{horizontal:'center',vertical:'center'}, border:cerceve };
  const tek  = { font:{color:{rgb:'182233'},sz:11}, fill:{fgColor:{rgb:'FFFFFF'}},
                 alignment:{horizontal:'center',vertical:'center'}, border:cerceve };
  const tarihStil = { font:{italic:true,color:{rgb:'64748B'},sz:11}, alignment:{horizontal:'right',vertical:'center'} };
  const notStil   = { font:{bold:true,color:{rgb:'1F7A6C'},sz:11}, alignment:{horizontal:'left',vertical:'center'} };

  const n = basliklar.length;
  const tumSatir = hucre=>{ const r=[hucre]; for(let i=1;i<n;i++) r.push(''); return r; };
  const ayrim = Math.max(1, n-3);
  const bilgiSatiri = [];
  for(let i=0;i<n;i++){
    if(i===0) bilgiSatiri.push({ v: solNot||'', t:'s', s:notStil });
    else if(i===ayrim) bilgiSatiri.push({ v:'Oluşturulma Tarihi: '+new Date().toLocaleDateString('tr-TR'), t:'s', s:tarihStil });
    else bilgiSatiri.push('');
  }

  const veri = [
    tumSatir({ v:baslik, t:'s', s:baslikStil }),
    bilgiSatiri,
    [],
    basliklar.map(h=>({ v:h.etiket, t:'s', s:sutunStil }))
  ];
  satirlar.forEach((satir, i)=>{
    const taban = i%2===0 ? cift : tek;
    veri.push(basliklar.map(h=>{
      const d = h.deger(satir, i);
      const sayiMi = typeof d === 'number';
      const stil = h.hiza==='sol'
        ? Object.assign({}, taban, { alignment:{horizontal:'left',vertical:'center'}, font:Object.assign({}, taban.font, {bold:true}) })
        : taban;
      return { v: d==null ? '' : d, t: sayiMi ? 'n' : 's', s: stil };
    }));
  });

  const ws = XL.utils.aoa_to_sheet(veri);
  ws['!merges'] = [
    { s:{r:0,c:0}, e:{r:0,c:n-1} },
    { s:{r:1,c:0}, e:{r:1,c:ayrim-1} },
    { s:{r:1,c:ayrim}, e:{r:1,c:n-1} }
  ];
  ws['!cols'] = basliklar.map(h=>({ wch: h.genislik || 14 }));
  for(let c=1;c<n;c++){
    const adres = XL.utils.encode_cell({ r:0, c });
    if(!ws[adres]) ws[adres] = { t:'s', v:'', s:baslikStil };
  }
  return ws;
}

function sdExceleAktar(){
  const XL = sdExcelKutuphanesi();
  if(!XL){ toast('Excel kütüphanesi yüklenemedi. Sayfayı yenileyin.','err'); return; }
  const gruplar = sdGruplar();
  if(!gruplar.length){ toast('Henüz sınıfı atanmış öğrenci yok.','err'); return; }
  const atanmamis = OGRENCILER.filter(o=>!o.sinif);
  const wb = XL.utils.book_new();

  /* 1) Özet */
  const ozetBasliklari = [
    { etiket:'Şube', genislik:14, hiza:'sol', deger:g=>g.ad },
    { etiket:'Sınıf Öğretmeni', genislik:26, hiza:'sol', deger:g=>g.ogretmen || '-' },
    { etiket:'Mevcut', genislik:10, deger:g=>g.toplam },
    { etiket:'Kız', genislik:8, deger:g=>g.kiz },
    { etiket:'Erkek', genislik:8, deger:g=>g.erkek },
    { etiket:'Yedek', genislik:9, deger:g=>g.yedek },
    { etiket:'Yabancı Uyruklu', genislik:16, deger:g=>g.yabanci },
    { etiket:'Telefonu Olan', genislik:14, deger:g=>g.telefonlu }
  ];
  const topla = k => gruplar.reduce((a,g)=>a+g[k], 0);
  const ozetSatirlari = gruplar.concat([{
    ad:'TOPLAM', ogretmen:'', toplam:topla('toplam'), kiz:topla('kiz'), erkek:topla('erkek'),
    yedek:topla('yedek'), yabanci:topla('yabanci'), telefonlu:topla('telefonlu')
  }]);
  XL.utils.book_append_sheet(wb, sdStilliSayfa('SINIF DAĞILIMI — ÖZET', ozetBasliklari, ozetSatirlari), 'Özet');

  /* 2) Her şube için ayrı sayfa */
  const listeBasliklari = [
    { etiket:'Sıra No', genislik:8, deger:(o,i)=>i+1 },
    { etiket:'Okul No', genislik:10, deger:o=>o.okulNo || '-' },
    { etiket:'T.C. Kimlik No', genislik:16, deger:o=>gizliTC(o.tc) || '-' },
    { etiket:'Ad Soyad', genislik:30, hiza:'sol', deger:o=>o.adSoyad },
    { etiket:'Cinsiyet', genislik:10, deger:o=>o.cinsiyet || '-' },
    { etiket:'Uyruk', genislik:12, deger:o=>o.uyruk || 'Türk' },
    { etiket:'Doğum Tarihi', genislik:14, deger:o=>formatTarih(o.dogumTarihi) },
    { etiket:'Veli Telefonu', genislik:16, deger:o=>o.telefon || '-' },
    { etiket:'Grup', genislik:10, deger:o=>o.dortYas ? '4 Yaş' : (o.grup||'-') }
  ];
  gruplar.forEach(g=>{
    XL.utils.book_append_sheet(wb,
      sdStilliSayfa(g.ad+' SINIF LİSTESİ', listeBasliklari, g.liste, 'C0392B',
        g.ogretmen ? 'Sınıf Öğretmeni: '+g.ogretmen : ''),
      SD_UTIL.sayfaAdi(g.ad));
  });

  /* 3) Tüm öğrenciler tek sayfada */
  const tumBasliklar = [
    { etiket:'Şube', genislik:14, deger:o=>o.sinif || '-' },
    { etiket:'Sınıf Öğretmeni', genislik:26, hiza:'sol', deger:o=>o.sinifOgretmeni || '-' }
  ].concat(listeBasliklari.slice(1));
  const tumSatirlar = OGRENCILER.slice().sort((a,b)=>{
    const sa = a.sinif || 'ZZZ', sb = b.sinif || 'ZZZ';
    if(sa!==sb) return sa.localeCompare(sb,'tr');
    return temizMetin(a.adSoyad).localeCompare(temizMetin(b.adSoyad),'tr');
  });
  XL.utils.book_append_sheet(wb, sdStilliSayfa('TÜM ÖĞRENCİLER — ŞUBE DÖKÜMÜ', tumBasliklar, tumSatirlar), 'Tüm Öğrenciler');

  /* 4) Sınıfı atanmamışlar */
  if(atanmamis.length){
    XL.utils.book_append_sheet(wb,
      sdStilliSayfa('SINIFI ATANMAMIŞ ÖĞRENCİLER', listeBasliklari, atanmamis, 'C0392B'),
      'Atanmamış');
  }

  XL.writeFile(wb, 'Sinif_Dagilimi.xlsx');
  logKaydet('Sınıf dağılımı Excel\'e aktarıldı', gruplar.length+' şube, '+OGRENCILER.length+' kayıt');
  if(!window.XLSX_STYLE) toast('Excel oluşturuldu (biçimlendirme kütüphanesi yüklenemediği için renksiz).','ok');
}

/* ============================================================
   YAZDIRILABİLİR SINIF LİSTESİ (A4 / PDF olarak kaydet)
============================================================ */
function sdYazdirSecAc(){
  const gruplar = sdGruplar();
  if(!gruplar.length){ toast('Önce şube ataması yapın.','err'); return; }
  const atanan = OGRENCILER.filter(o=>o.sinif).length;
  const resimliMi = SD.yazdirTip==='resimli';
  const bg = sdPencereAl('sdYazdirModalBg');
  bg.innerHTML = `
    <div class="sd-modal">
      <div class="sd-modal-head">
        <div><h3>Sınıf Listesi (PDF)</h3><p>Yazdırma penceresi açılır; &ldquo;Hedef&rdquo; olarak <b>PDF olarak kaydet</b> seçin.</p></div>
        <button type="button" class="sd-modal-close" onclick="sdPencereKapat('sdYazdirModalBg')">&times;</button>
      </div>
      <div class="sd-modal-body">
        <div class="sd-tip-toggle">
          <button type="button" class="sd-tip-btn${resimliMi?'':' active'}" onclick="sdYazdirTipSec('standart')">📋 Standart</button>
          <button type="button" class="sd-tip-btn${resimliMi?' active':''}" onclick="sdYazdirTipSec('resimli')">🖼️ Resimli</button>
        </div>
        <button type="button" class="sd-pick-item sd-pick-all" onclick="sdYazdir('tumu')">
          <b>Tüm Şubeler</b><span class="sd-pick-sub">${gruplar.length} şube · ${atanan} öğrenci</span>
        </button>
        ${gruplar.map(g=>`
          <button type="button" class="sd-pick-item" onclick="sdYazdir('${SD_UTIL.jsDize(g.ad)}')">
            <b>${escapeHtml(g.ad)}</b>
            <span class="sd-pick-sub">${g.toplam} öğrenci${g.ogretmen?' · '+escapeHtml(g.ogretmen):''}</span>
          </button>`).join('')}
      </div>
      <div class="sd-modal-foot" style="justify-content:flex-start;">
        <span style="font-size:11.5px;color:var(--muted);">${resimliMi
          ? 'Öğrenci profil fotoğrafları kart hâlinde basılır; her şube ayrı sayfa(lar)a bölünür.'
          : 'Her şube ayrı sayfaya basılır; altta sınıf öğretmeni ve okul müdürü imza yeri bulunur.'}</span>
      </div>
    </div>`;
  bg.classList.add('show');
}

/** Sınıf Listesi penceresindeki Standart/Resimli seçicisi; seçim SD içinde
    tutulur, pencere açıkken yalnızca üst kısmı değil tamamı yeniden basılır
    (basit ve tutarlı — pencere zaten hafif bir yapı). */
function sdYazdirTipSec(tip){
  SD.yazdirTip = tip;
  sdYazdirSecAc();
}

function sdSinifSayfasiHTML(g, sonMu){
  const satirlar = g.liste.map((o,i)=>`
      <tr>
        <td class="c num">${i+1}</td>
        <td class="c">${escapeHtml(o.okulNo || '-')}</td>
        <td class="c mono">${escapeHtml(gizliTC(o.tc) || '-')}</td>
        <td class="nm">${escapeHtml(o.adSoyad)}</td>
        <td class="c">${escapeHtml(o.cinsiyet || '-')}</td>
        <td class="c">${escapeHtml(formatTarih(o.dogumTarihi))}</td>
        <td class="c mono">${escapeHtml(o.telefon || '-')}</td>
      </tr>`).join('');
  const logo = (AYAR.logo && /^(data:image\/|https?:)/.test(AYAR.logo)) ? AYAR.logo : '';
  return `
    <section class="page ${sonMu ? '' : 'brk'}">
      <header class="hd">
        ${logo ? `<img class="hd-logo" src="${logo}" alt="">` : ''}
        <div class="hd-text">
          <div class="hd-kurum">T.C. Millî Eğitim Bakanlığı</div>
          <div class="hd-okul">${escapeHtml(AYAR.kurumAdi||'')}${AYAR.egitimYili?' · '+escapeHtml(AYAR.egitimYili):''}</div>
          <h1>${escapeHtml(g.ad)} Sınıf Listesi</h1>
        </div>
        ${logo ? '<span class="hd-logo hd-logo-ghost"></span>' : ''}
      </header>
      <div class="meta">
        <span><b>Sınıf Öğretmeni:</b> ${escapeHtml(g.ogretmen || '..............................')}</span>
        <span><b>Mevcut:</b> ${g.toplam} (${g.kiz} kız / ${g.erkek} erkek)</span>
        <span><b>Tarih:</b> ${new Date().toLocaleDateString('tr-TR')}</span>
      </div>
      <table>
        <thead><tr>
          <th class="w-no">S.No</th><th class="w-okul">Okul No</th><th class="w-tc">T.C. Kimlik No</th>
          <th>Ad Soyad</th><th class="w-cins">Cinsiyeti</th><th class="w-dt">Doğum Tarihi</th>
          <th class="w-tel">Veli Telefonu</th>
        </tr></thead>
        <tbody>${satirlar || '<tr><td colspan="7" class="c">Bu şubede öğrenci bulunmuyor.</td></tr>'}</tbody>
      </table>
      <div class="sign">
        <div><span class="line"></span>Sınıf Öğretmeni<br><b>${escapeHtml(g.ogretmen || '')}</b></div>
        <div><span class="line"></span>Okul Müdürü</div>
      </div>
    </section>`;
}

function sdYazdir(hangi){
  if(SD.yazdirTip==='resimli'){ sdYazdirResimli(hangi); return; }
  const gruplar = sdGruplar();
  const secilen = hangi==='tumu' ? gruplar : gruplar.filter(g=>g.ad===hangi);
  if(!secilen.length){ toast('Yazdırılacak şube bulunamadı.','err'); return; }
  sdPencereKapat('sdYazdirModalBg');

  const css = `
    /* Kenar boşluğu SIFIR: tarayıcının kendi üst/alt bilgisini (tarih, sayfa
       adı, adres) bastırır. Boşluk sayfanın kendi iç dolgusuyla verilir. */
    @page{size:A4 portrait;margin:0;}
    *{box-sizing:border-box;}
    body{margin:0;font-family:'Segoe UI',system-ui,Arial,sans-serif;color:#182233;background:#fff;}
    .page{padding:12mm 10mm;page-break-inside:auto;}
    .brk{page-break-after:always;break-after:page;}
    .hd{display:flex;align-items:center;gap:12px;padding-bottom:7px;border-bottom:2px solid #0B1420;}
    .hd-text{flex:1;text-align:center;}
    .hd-logo{width:56px;height:56px;object-fit:contain;flex:none;}
    .hd-logo-ghost{visibility:hidden;}
    .hd-kurum{font-size:9.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#64748B;}
    .hd-okul{margin-top:2px;font-size:12px;font-weight:800;color:#182233;}
    h1{margin:4px 0 0;font-family:Georgia,serif;font-size:16px;font-weight:700;color:#0B1420;}
    .meta{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;margin:7px 0 6px;font-size:9.5px;}
    .meta b{color:#64748B;font-weight:700;}
    table{width:100%;border-collapse:collapse;font-size:9.5px;table-layout:fixed;}
    thead{display:table-header-group;}
    th,td{border:1px solid #D3D8E0;padding:3px 5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;height:17px;}
    th{background:#0B1420;color:#fff;font-size:8.5px;font-weight:800;text-transform:uppercase;
       letter-spacing:.03em;text-align:left;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
    tbody tr:nth-child(even){background:#F4F6F9;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
    tr{page-break-inside:avoid;}
    .c{text-align:center;} .num{color:#64748B;font-weight:700;} .nm{font-weight:700;}
    .mono{font-family:Consolas,monospace;font-size:9px;}
    .w-no{width:7%;}.w-okul{width:10%;}.w-tc{width:16%;}.w-cins{width:10%;}.w-dt{width:13%;}.w-tel{width:15%;}
    .sign{display:flex;justify-content:space-around;margin-top:26px;font-size:9.5px;text-align:center;page-break-inside:avoid;}
    .sign .line{display:block;width:150px;border-top:1px solid #182233;margin:0 auto 4px;}
  `;
  /* Chrome kaydederken belge başlığını dosya adı olarak önerir. */
  const baslik = hangi==='tumu' ? 'Sinif-Listeleri' : String(hangi).replace(/[\\/]/g,'-')+'-Sinif-Listesi';
  const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">
    <title>${escapeHtml(baslik)}</title><style>${css}</style></head><body>
    ${secilen.map((g,i)=>sdSinifSayfasiHTML(g, i===secilen.length-1)).join('')}
    </body></html>`;

  const pencere = window.open('', '_blank');
  if(!pencere){ toast('Açılır pencere tarayıcı tarafından engellendi. Lütfen bu site için açılır pencerelere izin verin.','err'); return; }
  pencere.document.open();
  pencere.document.write(html);
  pencere.document.close();
  try{ pencere.focus(); }catch(e){}
  setTimeout(()=>{ try{ pencere.print(); }catch(e){} }, 600);
}

/* ============================================================
   YAZDIRILABİLİR SINIF LİSTESİ — RESİMLİ (FOTOĞRAFLI) KART GÖRÜNÜMÜ
   Öğretmenlerin Şube Kuraları ekranındaki "Resimli Liste" çıktısıyla aynı
   kart/ızgara üretimini kullanır (bkz. js/kura.js — sinifResimliSayfa ve
   yardımcıları); burada kura değil, bu ekranın kendi şube gruplarını
   (sdGruplar) besler.

   NOT: İlk sürüm #kuraPrintArea + window.print() kullanıyordu — ama o alan
   "Şube Kuraları" sekmesinin (#page-kura) içinde ve o sekme aktif değilken
   .page{display:none} ile gizli kalıyor; .print-only kuralı yalnızca kendi
   üzerine display:block uyguluyor, gizli üst öğeyi görünür yapmıyor. Sonuçta
   Sınıf Dağılımı ekranındayken yazdırma, boş/gizli kura alanı yerine
   ekrandaki Sınıf Dağılımı sayfasını basıyordu. Bunun yerine standart
   listeyle (sdYazdir) AYNI YÖNTEM kullanılıyor: kendi başına, ayrı bir
   pencerede — hangi sekmede olunursa olunsun doğru çalışır.
============================================================ */
function sdYazdirResimli(hangi){
  const gruplar = sdGruplar();
  const secilen = hangi==='tumu' ? gruplar : gruplar.filter(g=>g.ad===hangi);
  if(!secilen.length){ toast('Yazdırılacak şube bulunamadı.','err'); return; }
  sdPencereKapat('sdYazdirModalBg');

  const css = `
    @page{size:A4 portrait;margin:6mm;}
    *{box-sizing:border-box;}
    body{margin:0;font-family:'Segoe UI',system-ui,Arial,sans-serif;color:#182233;background:#fff;}
  `;
  const baslik = (hangi==='tumu' ? 'Sinif-Listeleri' : String(hangi).replace(/[\\/]/g,'-')+'-Sinif-Listesi') + '-Resimli';
  const html = `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8">
    <title>${escapeHtml(baslik)}</title><style>${css}</style></head><body>
    ${secilen.map((g,i)=>sinifResimliSayfa(g.ad, g.liste, i===secilen.length-1, g.ogretmen)).join('')}
    </body></html>`;

  const pencere = window.open('', '_blank');
  if(!pencere){ toast('Açılır pencere tarayıcı tarafından engellendi. Lütfen bu site için açılır pencerelere izin verin.','err'); return; }
  pencere.document.open();
  pencere.document.write(html);
  pencere.document.close();
  try{ pencere.focus(); }catch(e){}
  setTimeout(()=>{ try{ pencere.print(); }catch(e){} }, 600);
}
