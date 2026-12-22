/* ============================================================
   EXCEL'DEN TOPLU KAYIT AKTARIMI
   Sütun/başlık doğrulaması js/validation.js'te tanımlıdır
   (EXCEL_BEKLENEN_BASLIKLAR, EXCEL_ZORUNLU_SUTUN_SAYISI, excelBasliklariDogrula).
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

function excelSablonIndir(){
  if(typeof XLSX === 'undefined'){ toast('Excel kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edin.','err'); return; }
  const basliklar = EXCEL_BEKLENEN_BASLIKLAR;
  const ornek1 = ["12345678901","Ahmet Yılmaz","01.05.2012","Sabah","Erkek","5551234567","Mehmet Yılmaz","Mühendis","Ayşe Yılmaz","Öğretmen","Yok","Türk","Hayır"];
  const ornek2 = ["98765432109","Elif Kaya","15.09.2013","Öğle","Kız","5339876543","Hasan Kaya","Esnaf","Fatma Kaya","Ev Hanımı","Yok","Türk","Evet"];
  const ws = XLSX.utils.aoa_to_sheet([basliklar, ornek1, ornek2]);
  ws['!cols'] = basliklar.map(()=>({wch:16}));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Öğrenciler");
  XLSX.writeFile(wb, "ogrenci_kayit_sablonu.xlsx");
}

function excelTarihCoz(deger){
  if(deger instanceof Date && !isNaN(deger)){
    return deger.toISOString().slice(0,10);
  }
  if(typeof deger === 'number'){
    const d = XLSX.SSF ? XLSX.SSF.parse_date_code(deger) : null;
    if(d) return d.y+'-'+String(d.m).padStart(2,'0')+'-'+String(d.d).padStart(2,'0');
  }
  const s = String(deger||'').trim();
  if(!s) return '';
  if(s.includes('.')){
    const p = s.split('.');
    if(p.length===3) return p[2].trim()+'-'+p[1].trim().padStart(2,'0')+'-'+p[0].trim().padStart(2,'0');
  }
  if(s.includes('/')){
    const p = s.split('/');
    if(p.length===3) return p[2].trim()+'-'+p[1].trim().padStart(2,'0')+'-'+p[0].trim().padStart(2,'0');
  }
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  return '';
}

/* Son yüklenen dosyadan çözümlenen, henüz kaydedilmemiş "önizleme" satırları.
   Kullanıcı "İçe Aktarmayı Onayla" demeden hiçbir kayıt OGRENCILER'a eklenmez. */
let EXCEL_ONIZLEME = null;


function excelSatirCoz(r, i){
  const tc = tcDuzenle(r[0]);
  const adsoyad = String(r[1]||'').trim();
  const dogumISO = excelTarihCoz(r[2]);
  // Türkçe karakter/büyük-küçük harf farkına duyarsız eşleştirme (SABAH, sabah, Sabah, ÖĞLE, ogle, Öğle... hepsi tanınır)
  const grupTemiz = temizMetin(r[3]);
  const grup = grupTemiz==='sabah' ? 'Sabah' : (grupTemiz==='ogle' ? 'Öğle' : String(r[3]||'').trim());
  const cinsiyetTemiz = temizMetin(r[4]);
  const cinsiyet = cinsiyetTemiz==='erkek' ? 'Erkek' : (cinsiyetTemiz==='kiz' ? 'Kız' : String(r[4]||'').trim());
  const telefon = telefonDuzenle(r[5]);
  const babaAdi = String(r[6]||'').trim();
  const babaMeslek = String(r[7]||'').trim();
  const anneAdi = String(r[8]||'').trim();
  const anneMeslek = String(r[9]||'').trim();
  const ozelDurum = String(r[10]||'').trim() || 'Yok';
  const uyrukStr = temizMetin(r[11]);
  const yabanci = uyrukStr.startsWith('yaban');
  // "4 Yaş Grubu" sütunu isteğe bağlıdır (13. sütun); dosyada yoksa varsayılan "Hayır" kabul edilir.
  const dortYasStr = temizMetin(r[12]);
  const dortYas = dortYasStr==='evet' || dortYasStr==='e' || dortYasStr==='var' || dortYasStr==='1' || dortYasStr==='dogru';
  const satirNo = i+1;

  const veri = { tc, adsoyad, dogumISO, grup, cinsiyet, telefon, babaAdi, babaMeslek, anneAdi, anneMeslek, ozelDurum, yabanci, dortYas, satirNo };
  let hata = '';
  if(!tc || !adsoyad || !dogumISO || (grup!=='Sabah' && grup!=='Öğle') || (cinsiyet!=='Erkek' && cinsiyet!=='Kız') || !telefon){
    hata = 'Zorunlu alan eksik veya Grup/Cinsiyet değeri hatalı (Grup: "Sabah" veya "Öğle", Cinsiyet: "Erkek" veya "Kız" olmalı)';
  } else if(!dogumTarihiDogrula(dogumISO)){
    hata = 'Doğum tarihi geçersiz: gelecekte bir tarih olamaz ve 20 yaşından büyük olamaz ('+dogumISO+')';
  } else if(!yabanci && !tcKimlikDogrula(tc)){
    hata = 'Geçersiz T.C. kimlik no ('+tc+')';
  } else if(!telefonDogrula(telefon)){
    hata = 'Geçersiz telefon numarası ('+telefon+')';
  } else if(OGRENCILER.some(o=>o.tc===tc)){
    hata = 'Bu T.C. zaten kayıtlı ('+tc+')';
  }
  return { veri, hata };
}

/* ---- Veri hazırlama: sayfadaki tüm satırları geçerli/geçersiz olarak ayrıştırır ---- */
function excelSatirlariAyristir(rows){
  const gecerli = [];
  const gecersiz = [];
  const tcTekrarKontrol = new Set();
  const kisiTekrarKontrol = new Set(); // "ad soyad|doğum tarihi" — aynı T.C. olmasa bile aynı kişi olabilir
  // Excel'den içe aktarılan öğrenciler her zaman aktif (yedek olmayan) kabul edilir;
  // bu yüzden kontenjan sınırı bu toplu işlem sırasında da adım adım takip edilir.
  const kontenjanSayaci = {
    Sabah: OGRENCILER.filter(o=>!o.yedek && o.grup==='Sabah').length,
    'Öğle': OGRENCILER.filter(o=>!o.yedek && o.grup==='Öğle').length
  };
  // 4 Yaş Grubu, Sabah/Öğle'den bağımsız ayrı bir kontenjana sahiptir (bkz. js/validation.js).
  let dortYasSayaci = OGRENCILER.filter(o=>!o.yedek && o.dortYas).length;

  for(let i=1; i<rows.length; i++){
    const r = rows[i];
    if(!r || r.length===0 || String(r[0]).trim()==='') continue;
    const {veri, hata} = excelSatirCoz(r, i);
    const kisiAnahtari = temizMetin(veri.adsoyad)+'|'+veri.dogumISO;

    if(!hata && veri.tc && tcTekrarKontrol.has(veri.tc)){
      gecersiz.push({...veri, hata:'Dosya içinde bu T.C. birden fazla kez geçiyor ('+veri.tc+')'});
      continue;
    }
    if(!hata && veri.adsoyad && veri.dogumISO && kisiTekrarKontrol.has(kisiAnahtari)){
      gecersiz.push({...veri, hata:'Dosya içinde aynı ad soyad ve doğum tarihiyle başka bir satır var — mükerrer kayıt olabilir'});
      continue;
    }
    if(!hata && veri.adsoyad && veri.dogumISO && OGRENCILER.some(o=>temizMetin(o.adSoyad)===temizMetin(veri.adsoyad) && o.dogumTarihi===veri.dogumISO)){
      gecersiz.push({...veri, hata:'Aynı ad soyad ve doğum tarihiyle kayıtlı bir öğrenci zaten var — mükerrer kayıt olabilir'});
      continue;
    }
    if(!hata && (veri.grup==='Sabah' || veri.grup==='Öğle')){
      const limit = veri.grup==='Sabah' ? (AYAR.kontenjanSabah||0) : (AYAR.kontenjanOgle||0);
      if(limit && kontenjanSayaci[veri.grup] >= limit){
        gecersiz.push({...veri, hata:veri.grup+' grubu kontenjanı dolu ('+limit+' kişi) — bu satır atlandı'});
        continue;
      }
    }
    if(!hata && veri.dortYas){
      const limitDY = AYAR.kontenjanDortYas||0;
      if(limitDY && dortYasSayaci >= limitDY){
        gecersiz.push({...veri, hata:'4 Yaş Grubu kontenjanı dolu ('+limitDY+' kişi) — bu satır atlandı'});
        continue;
      }
    }
    if(hata){ gecersiz.push({...veri, hata}); }
    else {
      tcTekrarKontrol.add(veri.tc); kisiTekrarKontrol.add(kisiAnahtari); gecerli.push(veri);
      if(veri.grup==='Sabah' || veri.grup==='Öğle') kontenjanSayaci[veri.grup]++;
      if(veri.dortYas) dortYasSayaci++;
    }
  }
  return { gecerli, gecersiz };
}

/* 1. ADIM — dosya yüklenince hiçbir şey kaydedilmez; yalnızca satır satır
   "kaydedilecek / atlanacak" simülasyonu çalıştırılıp önizleme tablosu gösterilir. */
/** Seçilen Excel dosyasını okur, başlık/satır doğrulaması yapar ve önizleme gösterir (henüz kaydetmez). */
function excelIceAktar(input){
  if(!yetkiVarMi('excelIceAktar')){ toast('Bu işlem için Yönetici yetkisi gereklidir.','err'); input.value=''; return; }
  const file = input.files[0];
  if(!file) return;
  if(typeof XLSX === 'undefined'){ toast('Excel kütüphanesi yüklenemedi. İnternet bağlantınızı kontrol edin.','err'); input.value=''; return; }
  const dosyaAdi = file.name;
  const reader = new FileReader();
  reader.onload = function(e){
    let sonucHTML = '';
    try{
      const data = new Uint8Array(e.target.result);
      const wb = XLSX.read(data, {type:'array', cellDates:true});
      const ws = wb.Sheets[wb.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json(ws, {header:1, defval:'', raw:true});

      const baslikHatasi = excelBasliklariDogrula(rows);
      if(baslikHatasi){
        sonucHTML = `<div class="msg err" style="display:block; white-space:pre-line;">⚠️ ${escapeHtml(baslikHatasi)}</div>`;
        EXCEL_ONIZLEME = null;
        document.getElementById('excelSonuc').innerHTML = sonucHTML;
        input.value = '';
        return;
      }

      const { gecerli, gecersiz } = excelSatirlariAyristir(rows);
      EXCEL_ONIZLEME = { gecerli, gecersiz, dosyaAdi };

      if(gecerli.length===0 && gecersiz.length===0){
        sonucHTML = `<div class="msg err" style="display:block;">Dosyada okunacak öğrenci satırı bulunamadı.</div>`;
      } else {
        sonucHTML = excelOnizlemeHTML();
      }
    }catch(err){
      sonucHTML = `<div class="msg err" style="display:block;">Dosya okunamadı: ${escapeHtml(err.message)}</div>`;
      EXCEL_ONIZLEME = null;
    }
    document.getElementById('excelSonuc').innerHTML = sonucHTML;
    input.value = '';
  };
  reader.readAsArrayBuffer(file);
}

/* Önizleme (simülasyon) tablosunu üretir: hangi öğrenciler eklenecek, hangileri
   hangi sebeple atlanacak — kayıt henüz gerçekleşmeden görünür. */
function excelOnizlemeHTML(){
  if(!EXCEL_ONIZLEME) return '';
  const {gecerli, gecersiz, dosyaAdi} = EXCEL_ONIZLEME;
  const satirlar = [
    ...gecerli.map(v=>({...v, durum:'ok'})),
    ...gecersiz.map(v=>({...v, durum:'err'}))
  ].sort((a,b)=>a.satirNo-b.satirNo);

  const satirHtml = satirlar.map(v=>`
    <tr class="${v.durum==='ok'?'':'excel-onizleme-hata-satir'}">
      <td>${v.satirNo}</td>
      <td>${v.durum==='ok' ? '<span class="pill ok">✔ Eklenecek</span>' : '<span class="pill no">✘ Atlanacak</span>'}</td>
      <td>${v.adsoyad ? escapeHtml(v.adsoyad) : '<span style="color:#B3382C">—</span>'}</td>
      <td class="mono">${v.tc || '—'}</td>
      <td>${v.grup || '—'}${v.dortYas ? ' <span class="pill" title="4 Yaş Grubu">🧒4Y</span>' : ''}</td>
      <td>${v.cinsiyet || '—'}</td>
      <td style="font-size:11.5px; color:${v.durum==='ok'?'var(--muted)':'var(--err)'};">${v.durum==='ok' ? 'Kayıt hazır' : escapeHtml(v.hata)}</td>
    </tr>`).join('');

  return `
    <div class="msg ok" style="display:block;">📄 <b>${escapeHtml(dosyaAdi)}</b> okundu — kayıt işlemi henüz yapılmadı. Aşağıda sonucun bir <b>simülasyonu / önizlemesi</b> gösteriliyor, kontrol edip onaylayın.</div>
    <div class="excel-onizleme-stat">
      <span class="pill ok">✔ ${gecerli.length} eklenecek</span>
      <span class="pill no">✘ ${gecersiz.length} atlanacak</span>
      <span class="pill">Toplam ${satirlar.length} satır</span>
    </div>
    <div class="table-wrap" style="max-height:320px; margin-top:10px;">
      <table>
        <thead><tr><th>Satır</th><th>Durum</th><th>Ad Soyad</th><th>T.C.</th><th>Grup</th><th>Cinsiyet</th><th>Not</th></tr></thead>
        <tbody>${satirHtml}</tbody>
      </table>
    </div>
    <div class="form-actions" style="justify-content:flex-start; margin-top:14px;">
      <button class="btn btn-gold" ${gecerli.length===0?'disabled':''} onclick="excelIceAktarOnayla()">✔ ${gecerli.length} Kaydı İçe Aktarmayı Onayla</button>
      <button class="btn btn-outline" onclick="excelOnizlemeIptal()">Vazgeç</button>
    </div>`;
}

/* 2. ADIM — kullanıcı önizlemeyi onaylayınca yalnızca "geçerli" satırlar gerçekten kaydedilir. */
/** Önizlemede onaylanan geçerli satırları gerçekten öğrenci listesine ekler ve loglar. */
function excelIceAktarOnayla(){
  if(!yetkiVarMi('excelIceAktar')){ toast('Bu işlem için Yönetici yetkisi gereklidir.','err'); return; }
  if(!EXCEL_ONIZLEME || !EXCEL_ONIZLEME.gecerli.length){ toast('Aktarılacak geçerli kayıt yok.','err'); return; }
  const {gecerli} = EXCEL_ONIZLEME;
  gecerli.forEach((veri,i)=>{
    OGRENCILER.push({
      id: uuidUret(),
      sira: OGRENCILER.length+1, tc:veri.tc, dogumTarihi:veri.dogumISO, grup:veri.grup, adSoyad: trBuyuk(veri.adsoyad), cinsiyet:veri.cinsiyet, telefon:veri.telefon,
      babaAdi: trBuyuk(veri.babaAdi), babaMeslek: trBuyuk(veri.babaMeslek), anneAdi: trBuyuk(veri.anneAdi), anneMeslek: trBuyuk(veri.anneMeslek),
      ozelDurum: trBuyuk(veri.ozelDurum), uyruk: veri.yabanci ? 'Yabancı' : 'Türk', yedek:false, dortYas: !!veri.dortYas,
      kimlikFoto:'', profilFoto:'', evrakTeslim:false, aidatYatir:false, kayitTarihi:new Date().toISOString(),
      // Kaydı kimin (hangi rolün) oluşturduğu — Excel toplu aktarımda, aktarımı onaylayan rol ve kaynak dosya belirtilir.
      ekleyenRol: 'Excel İçe Aktarım' + (typeof aktifRol === 'function' && aktifRol() ? ' ('+aktifRol()+')' : '')
    });
  });
  ogrencileriKaydet(OGRENCILER);
  const basarili = gecerli.length, atlandi = EXCEL_ONIZLEME.gecersiz.length;
  logKaydet('Excel aktarıldı', EXCEL_ONIZLEME.dosyaAdi+' — '+basarili+' öğrenci eklendi, '+atlandi+' satır atlandı.');
  document.getElementById('excelSonuc').innerHTML = `<div class="msg ${atlandi>0 ? 'err' : 'ok'}" style="display:block;">
    <b>${basarili}</b> öğrenci başarıyla eklendi.${atlandi>0 ? ' <b>'+atlandi+'</b> satır atlandı.' : ''}
  </div>`;
  toast(basarili+' öğrenci içe aktarıldı.');
  EXCEL_ONIZLEME = null;
  panelRenderla(); listeRenderla();
}
function excelOnizlemeIptal(){
  EXCEL_ONIZLEME = null;
  elBosalt(document.getElementById('excelSonuc'));
}

