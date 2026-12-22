/* ============================================================
   KİMLİK KARTI / TOPLU KİMLİK YAZDIRMA
   formatTarih() js/utils.js'te tanımlıdır.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/* ============================================================
   AÇILIR PENCERELER (kayıt dökümü, istatistik listesi, hata penceresi)
   Bu pencereler ayrı birer HTML belgesi olarak yazılır. Kendi viewport
   meta etiketleri olmadığı için mobil tarayıcılar bunları 980px genişlikte
   varsayıp sayfayı uzaktan gösteriyordu: yazılar okunamayacak kadar küçük
   kalıyor, düğmelere dokunmak için önce yakınlaştırmak gerekiyordu.
   Aşağıdaki başlık parçası her belgeye eklenir; belge telefonda gerçek
   genişlikte açılır, üst bar dikey diziye geçer, düğmeler parmakla
   dokunulabilir boyuta gelir ve geniş tablolar yatay kaydırılır.
   Masaüstünde (820px üstü) hiçbir kural devreye girmez.
============================================================ */
const YAZDIR_PENCERE_META = `<meta name="viewport" content="width=device-width, initial-scale=1">`;

/* Bu stil bloğu, belgenin KENDİ <style> etiketinden SONRA (head kapanışından
   hemen önce) yazılır; aksi halde aynı özgüllükteki masaüstü kuralları
   (ör. sabit padding, white-space:nowrap) sonradan geldiği için mobil
   kuralları eziyordu. */
const YAZDIR_PENCERE_MOBIL_CSS = `<style>
@media (max-width:820px){
  body{ font-size:15px; -webkit-text-size-adjust:100%; }
  .ust-bar, .basari-bar{ flex-direction:column; align-items:stretch; gap:10px; padding:12px 14px; }
  /* Üst bardaki başlık bloğu esnek bir hücre; min-width:auto taşıdığı için
     küçülemiyor ve uzun öğrenci adları barı ekranın dışına itiyordu. */
  .basari-bar .sol, .ust-bar > div{ min-width:0; }
  .basari-bar .sol > div, .ust-bar > div > *{ min-width:0; }
  /* Masaüstünde başlık tek satırda tutulur (white-space:nowrap); telefonda
     uzun öğrenci adları barı taşırdığı için satır sarmasına izin verilir. */
  .basari-bar h1, .ust-bar h1, .alt-metin{ min-width:0; white-space:normal; overflow-wrap:anywhere; }
  .ust-bar-butonlar, .basari-bar .sag, .basari-bar .butonlar{ display:flex; gap:8px; flex-wrap:wrap; }
  .btn{ flex:1 1 auto; min-height:44px; font-size:14px; padding:11px 14px; }
  .icerik-alan{ padding:14px 12px; }
  .tablo-kutu{ overflow-x:auto; -webkit-overflow-scrolling:touch; }
  .tablo-kutu table{ min-width:620px; }
  .kutu{ margin:14px; padding:22px 18px; max-width:none; }
  h1{ font-size:16px; }
}
</style>`;

/* ============================================================
   KONTROL PANELİ — İSTATİSTİK DETAYI
============================================================ */
/**
 * Bir istatistik anahtarına (ör. 'sabah', 'erkek') karşılık gelen öğrenci
 * listesini ve başlığı döner. Hem ekran üzerindeki detay penceresi
 * (istatistikDetayGoster) hem de Excel dışa aktarma (istatistikExcelIndir)
 * aynı filtreleme mantığını buradan kullanır.
 */
function istatistikListesiAl(anahtar){
  const aktif = OGRENCILER.filter(o=>!o.yedek);
  let liste = [], baslik = '';
  switch(anahtar){
    case 'toplam': liste = aktif; baslik = 'Toplam Öğrenci'; break;
    case 'sabah': liste = aktif.filter(o=>o.grup==='Sabah'); baslik = 'Sabah Grubu Öğrencileri'; break;
    case 'ogle': liste = aktif.filter(o=>o.grup==='Öğle'); baslik = 'Öğle Grubu Öğrencileri'; break;
    case 'erkek': liste = aktif.filter(o=>o.cinsiyet==='Erkek'); baslik = 'Erkek Öğrenciler'; break;
    case 'kiz': liste = aktif.filter(o=>o.cinsiyet==='Kız'); baslik = 'Kız Öğrenciler'; break;
    case 'evrakEksik': liste = aktif.filter(o=>!o.evrakTeslim); baslik = 'Evrağı Eksik Öğrenciler'; break;
    case 'aidatEksik': liste = aktif.filter(o=>!o.aidatYatir); baslik = 'Aidatı Eksik Öğrenciler'; break;
    case 'yedek': liste = OGRENCILER.filter(o=>o.yedek); baslik = 'Yedek Listesindeki Öğrenciler'; break;
    case 'ozelDurum': liste = aktif.filter(o=>{ const d=temizMetin(o.ozelDurum||''); return d!=='' && d!=='yok'; }); baslik = 'Özel Durumu Olan Öğrenciler'; break;
    case 'yabanci': liste = aktif.filter(o=>temizMetin(o.uyruk||'')==='yabanci'); baslik = 'Yabancı Uyruklu Öğrenciler'; break;
    case 'profilYok': liste = aktif.filter(o=>!o.profilFoto); baslik = 'Profil Fotoğrafı Eksik Öğrenciler'; break;
    case 'profilVar': liste = aktif.filter(o=>!!o.profilFoto); baslik = 'Profil Fotoğrafı Yüklü Öğrenciler'; break;
    case 'kimlikYok': liste = aktif.filter(o=>!o.kimlikFoto); baslik = 'Kimlik Fotoğrafı Eksik Öğrenciler'; break;
    /* Grup + cinsiyet kırılımları — panel/istatistik kartlarındaki küçük
       "kız / erkek" rozetlerine çift tıklandığında bu listeler açılır. */
    case 'sabahKiz': liste = aktif.filter(o=>o.grup==='Sabah'&&temizMetin(o.cinsiyet)==='kiz'); baslik = 'Sabah Grubu — Kız Öğrenciler'; break;
    case 'sabahErkek': liste = aktif.filter(o=>o.grup==='Sabah'&&temizMetin(o.cinsiyet)==='erkek'); baslik = 'Sabah Grubu — Erkek Öğrenciler'; break;
    case 'ogleKiz': liste = aktif.filter(o=>o.grup==='Öğle'&&temizMetin(o.cinsiyet)==='kiz'); baslik = 'Öğle Grubu — Kız Öğrenciler'; break;
    case 'ogleErkek': liste = aktif.filter(o=>o.grup==='Öğle'&&temizMetin(o.cinsiyet)==='erkek'); baslik = 'Öğle Grubu — Erkek Öğrenciler'; break;
    /* 4 Yaş Grubu: Sabah/Öğle'den bağımsız, ayrı kontenjanlı grup (bkz. js/validation.js). */
    case 'dortYas': liste = aktif.filter(o=>o.dortYas); baslik = '4 Yaş Grubu Öğrencileri'; break;
    case 'dortYasKiz': liste = aktif.filter(o=>o.dortYas&&temizMetin(o.cinsiyet)==='kiz'); baslik = '4 Yaş Grubu — Kız Öğrenciler'; break;
    case 'dortYasErkek': liste = aktif.filter(o=>o.dortYas&&temizMetin(o.cinsiyet)==='erkek'); baslik = '4 Yaş Grubu — Erkek Öğrenciler'; break;
    case 'dortYasSabah': liste = aktif.filter(o=>o.dortYas&&o.grup==='Sabah'); baslik = '4 Yaş Grubu — Sabah'; break;
    case 'dortYasOgle': liste = aktif.filter(o=>o.dortYas&&o.grup==='Öğle'); baslik = '4 Yaş Grubu — Öğle'; break;
    case 'dortYasProfilYok': liste = aktif.filter(o=>o.dortYas&&!o.profilFoto); baslik = '4 Yaş Grubu — Profil Fotoğrafı Eksik'; break;
    case 'dortYasYedek': liste = OGRENCILER.filter(o=>o.yedek&&o.dortYas); baslik = '4 Yaş Grubu — Yedek Listesi'; break;
    default: liste = aktif; baslik = 'Öğrenciler';
  }
  liste = liste.slice().sort((a,b)=>temizMetin(a.adSoyad).localeCompare(temizMetin(b.adSoyad),'tr'));
  return { liste, baslik };
}
function istatistikDetayGoster(anahtar){
  const { liste, baslik } = istatistikListesiAl(anahtar);

  const satirlar = liste.map((o,i)=>`
    <tr>
      <td>${i+1}</td>
      <td class="mono">${o.tc}</td>
      <td>${escapeHtml(o.adSoyad)}</td>
      <td>${formatTarih(o.dogumTarihi)}</td>
      <td><span class="rozet ${o.yedek?'sari':(o.grup==='Sabah'?'yesil':'mavi')}">${o.yedek?'Yedek · ':''}${o.grup||'—'}</span>${o.dortYas?' <span class="rozet sari" title="4 Yaş Grubu">4 Yaş</span>':''}</td>
      <td>${o.cinsiyet||'—'}</td>
      <td class="mono">${o.telefon||'—'}</td>
      <td>${o.evrakTeslim?'<span class="rozet yesil">Teslim</span>':'<span class="rozet kirmizi">Eksik</span>'}</td>
      <td>${o.aidatYatir?'<span class="rozet yesil">Yatırıldı</span>':'<span class="rozet kirmizi">Eksik</span>'}</td>
    </tr>`).join('');

  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
${YAZDIR_PENCERE_META}
<title>${escapeHtml(baslik)}</title>
<style>
  *{box-sizing:border-box;}
  html, body{height:100%; margin:0;}
  body{font-family:'Segoe UI',Arial,sans-serif; background:#EEF1F3; color:#22303F; display:flex; flex-direction:column;}
  .ust-bar{flex:0 0 auto; display:flex; align-items:center; justify-content:space-between; gap:14px;
    padding:16px 26px; background:linear-gradient(135deg,#1F7A6C,#164F45); color:#fff; box-shadow:0 2px 10px rgba(0,0,0,.12); flex-wrap:wrap;}
  .ust-bar h1{font-size:17px; margin:0;}
  .ust-bar .alt-metin{font-size:12.5px; opacity:.85; margin-top:2px;}
  .ust-bar-butonlar{display:flex; gap:8px; flex:0 0 auto;}
  .btn{border:none; border-radius:8px; padding:9px 18px; font-size:13px; font-weight:600; cursor:pointer; background:#fff; color:#164F45;}
  .btn.yesil{background:#2FA393; color:#fff;}
  .icerik-alan{flex:1 1 auto; overflow:auto; padding:22px 26px;}
  .tablo-kutu{background:#fff; border-radius:12px; box-shadow:0 4px 16px rgba(0,0,0,.06); overflow:hidden;}
  table{width:100%; border-collapse:collapse; font-size:13px;}
  thead th{background:#F4F8F7; color:#1F7A6C; text-align:left; padding:11px 14px; font-size:11px; text-transform:uppercase; letter-spacing:.04em; border-bottom:1px solid #E4E9EC; position:sticky; top:0;}
  tbody td{padding:9px 14px; border-bottom:1px solid #F1F3F5;}
  tbody tr:nth-child(even){background:#FAFBFC;}
  tbody tr:hover{background:#F3F8F7;}
  .mono{font-family:'Consolas',monospace;}
  .rozet{display:inline-block; padding:3px 9px; border-radius:99px; font-size:11px; font-weight:700;}
  .rozet.yesil{background:#E4F7EE; color:#1F9D5A;}
  .rozet.kirmizi{background:#FDEAEA; color:#B3382C;}
  .rozet.mavi{background:#E8F0FE; color:#1A56C4;}
  .rozet.sari{background:#FFF7E0; color:#8A6A00;}
  .bos{text-align:center; padding:60px 20px; color:#8592A0;}
</style>
${YAZDIR_PENCERE_MOBIL_CSS}
</head>
<body>
  <div class="ust-bar">
    <div>
      <h1>📊 ${escapeHtml(baslik)}</h1>
      <div class="alt-metin">${liste.length} kayıt listeleniyor</div>
    </div>
    <div class="ust-bar-butonlar">
      <button class="btn yesil" onclick="window.opener.istatistikExcelIndir('${anahtar}')">📥 Excel'e Aktar (.xls)</button>
      <button class="btn" onclick="window.close()">Kapat</button>
    </div>
  </div>
  <div class="icerik-alan">
    ${liste.length ? `
    <div class="tablo-kutu">
      <table>
        <thead><tr><th>#</th><th>T.C.</th><th>Ad Soyad</th><th>Doğum Tarihi</th><th>Grup</th><th>Cinsiyet</th><th>Telefon</th><th>Evrak</th><th>Aidat</th></tr></thead>
        <tbody>${satirlar}</tbody>
      </table>
    </div>` : `<div class="bos">Bu istatistiğe ait kayıt bulunamadı.</div>`}
  </div>
  <script>document.addEventListener('keydown',function(e){if(e.key==='Escape')window.close();});<\/script>
</body>
</html>`;
  const genislik = 980, yukseklik = 720;
  const sol = Math.max(0, Math.round((screen.width - genislik) / 2));
  const ust = Math.max(0, Math.round((screen.height - yukseklik) / 2));
  const pencere = window.open('', '_blank', 'width='+genislik+',height='+yukseklik+',left='+sol+',top='+ust+',scrollbars=yes');
  if(!pencere){ toast('Açılır pencere tarayıcı tarafından engellendi. Lütfen bu site için açılır pencerelere izin verin.', 'err'); return; }
  pencere.document.open();
  pencere.document.write(html);
  pencere.document.close();
  try{ pencere.focus(); }catch(e){}
}
/**
 * İstatistik detay penceresindeki "Excel'e Aktar" düğmesiyle çağrılır
 * (o pencere window.opener üzerinden bu fonksiyona erişir). Öğrenci
 * Listesi sayfasındaki Excel çıktısıyla aynı kurumsal/profesyonel
 * biçimlendirmeyi (koyu lacivert başlık satırı, zebra desenli satırlar,
 * TC/telefon/tarih hücreleri metin biçiminde) kullanır.
 */
function istatistikExcelIndir(anahtar){
  const { liste, baslik } = istatistikListesiAl(anahtar);
  if(!liste.length){ toast('Aktarılacak kayıt bulunamadı.','err'); return; }
  const basliklar = ["#","T.C.","Ad Soyad","Doğum Tarihi","Grup","Cinsiyet","Telefon","Evrak","Aidat"];
  const thStil = 'background:#101B33;color:#FFFFFF;font-weight:bold;border:1px solid #101B33;padding:6px 8px;text-align:left;';
  const tdStil = 'border:1px solid #B7B2A0;padding:5px 8px;';
  const metinStil = "mso-number-format:'\\@';"; // TC, telefon ve tarih metin olarak kalsın

  const satirlar = liste.map((o,i)=>{
    const zebra = i%2===1 ? 'background:#F3F0E6;' : 'background:#FFFFFF;';
    return `<tr>
      <td style="${tdStil}${zebra}">${i+1}</td>
      <td style="${tdStil}${zebra}${metinStil}">${o.tc}</td>
      <td style="${tdStil}${zebra}">${escapeHtml(o.adSoyad)}</td>
      <td style="${tdStil}${zebra}${metinStil}">${formatTarih(o.dogumTarihi)}</td>
      <td style="${tdStil}${zebra}">${(o.yedek?'Yedek · ':'')+(o.grup||'')+(o.dortYas?' · 4 Yaş':'')}</td>
      <td style="${tdStil}${zebra}">${o.cinsiyet||''}</td>
      <td style="${tdStil}${zebra}${metinStil}">${o.telefon||''}</td>
      <td style="${tdStil}${zebra}">${o.evrakTeslim?'Teslim':'Eksik'}</td>
      <td style="${tdStil}${zebra}">${o.aidatYatir?'Yatırıldı':'Eksik'}</td>
    </tr>`;
  }).join('');

  const sayfaAdi = escapeHtml(baslik).slice(0,31); // Excel sayfa adı 31 karakterle sınırlıdır
  const html = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
  <head><meta charset="UTF-8">${YAZDIR_PENCERE_META}
  <!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet>
  <x:Name>${sayfaAdi}</x:Name>
  <x:WorksheetOptions><x:DisplayGridlines/></x:WorksheetOptions>
  </x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
  ${YAZDIR_PENCERE_MOBIL_CSS}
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
  const dosyaAdiTemiz = temizMetin(baslik).replace(/[^a-z0-9]+/g,'_').replace(/^_+|_+$/g,'');
  a.download = (dosyaAdiTemiz||'istatistik')+'_'+new Date().toISOString().slice(0,10)+'.xls';
  a.click();
  URL.revokeObjectURL(url);
  toast(liste.length+' kayıt Excel dosyasına aktarıldı.');
}

/* ============================================================
   ÖĞRENCİ KAYIT DÖKÜMÜ (A5 - YATAY DÜZENLEME - 2 SÜTUN)
============================================================ */
function kayitDokumHTML(o){
  const logoSrc = guncelLogo();
  const logo = logoSrc ? `<img src="${logoSrc}" style="max-width:105px;max-height:105px;object-fit:contain;">` : '';
  const qr = AYAR.sosyalQR ? `<img src="${AYAR.sosyalQR}" style="width:105px;height:105px;object-fit:contain;">` : '';
  const veliMesaji = (AYAR.veliMesaji||'').trim() || 'Kaydınız başarıyla tamamlanmıştır. Hoş geldiniz.';
  const kayitZamani = o.kayitTarihi ? new Date(o.kayitTarihi).toLocaleString('tr-TR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}) : '';
  const kayitNo = 'KY-'+(o.id||'').replace(/[^0-9a-zA-Z]/g,'').slice(-8).toUpperCase();
  const satir = (k,v)=> `<tr><td class="k">${k}</td><td class="v">${v||'—'}</td></tr>`;
  const grupBasligi = (baslik)=> `<tr class="grup-baslik-satir"><td colspan="2">${baslik}</td></tr>`;
  
  return `
    <div class="dokum-ust-bant"></div>
    <div class="dokum-letterhead">
      <div class="dokum-logo">${logo}</div>
      <div class="dokum-kurum">
        <div class="ad">${escapeHtml(AYAR.kurumAdi)}</div>
        ${AYAR.egitimYili ? `<div class="alt egitim-yili">${escapeHtml(AYAR.egitimYili)}</div>` : ''}
        ${AYAR.adres ? `<div class="alt">${escapeHtml(AYAR.adres)}</div>` : ''}
        ${AYAR.telefon ? `<div class="alt">${escapeHtml(AYAR.telefon)}</div>` : ''}
      </div>
      <div class="dokum-qr">${qr}</div>
    </div>
    <div class="dokum-baslik-serit"><span>Öğrenci Kayıt Dökümü</span><span class="dokum-no">${kayitNo}</span></div>
    <div class="dokum-veli-mesaj">${escapeHtml(veliMesaji)}</div>
    
    <div class="dokum-bilgi-grid">
      <div class="dokum-tablo-wrapper">
        <table class="dokum-tablo">
          ${grupBasligi('Öğrenci Bilgileri')}
          ${satir('T.C. Kimlik No', o.tc)}
          ${satir('Ad Soyad', escapeHtml(o.adSoyad))}
          ${satir('Doğum Tarihi', formatTarih(o.dogumTarihi))}
          ${satir('Grup', (o.yedek?'Yedek · ':'')+o.grup+(o.dortYas?' · 4 Yaş Grubu':''))}
          ${satir('Cinsiyet', o.cinsiyet)}
          ${satir('Uyruk', o.uyruk)}
        </table>
      </div>
      <div class="dokum-tablo-wrapper">
        <table class="dokum-tablo">
          ${grupBasligi('Veli / Kayıt Bilgileri')}
          ${satir('Telefon', o.telefon)}
          ${satir('Baba Adı', escapeHtml(o.babaAdi))}
          ${satir('Anne Adı', escapeHtml(o.anneAdi))}
          ${satir('Özel Durum', escapeHtml(o.ozelDurum))}
          ${satir('Kayıt Tarihi', kayitZamani)}
        </table>
      </div>
    </div>
    
    <div class="dokum-footer">${escapeHtml(AYAR.kurumAdi)} · Öğrenci Kayıt ve Kimlik Sistemi · Belge No: ${kayitNo}</div>
  `;
}

function kayitBasariPenceresiAc(o){
  const icerik = kayitDokumHTML(o);
  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
${YAZDIR_PENCERE_META}
<title>Kayıt Başarılı — ${escapeHtml(o.adSoyad)}</title>
<style>
  *{box-sizing:border-box;}
  html, body{height:100%; margin:0;}
  body{font-family:'Segoe UI',Arial,sans-serif; background:#EEF1F3; color:#22303F; display:flex; flex-direction:column;}
  .basari-bar{flex:0 0 auto; display:flex; align-items:center; justify-content:space-between; gap:14px;
    padding:14px 22px; background:linear-gradient(135deg,#1F7A6C,#164F45); color:#fff; box-shadow:0 2px 10px rgba(0,0,0,.12); flex-wrap:wrap;}
  .basari-bar .sol{display:flex; align-items:center; gap:12px; min-width:0;}
  .basari-ikon{flex:0 0 auto; width:38px; height:38px; border-radius:50%; background:rgba(255,255,255,.18); display:flex; align-items:center; justify-content:center; font-size:19px; font-weight:700;}
  .basari-bar h1{font-size:15px; margin:0; white-space:nowrap;}
  .basari-bar .alt-metin{font-size:12px; opacity:.85; margin-top:1px;}
  .basari-butonlar{display:flex; gap:8px; flex:0 0 auto;}
  .btn{border:none; border-radius:8px; padding:9px 16px; font-size:13px; font-weight:600; cursor:pointer; white-space:nowrap;}
  .btn-gold{background:#fff; color:#164F45;}
  .btn-outline{background:rgba(255,255,255,.12); border:1px solid rgba(255,255,255,.4); color:#fff;}
  .onizleme-alan{flex:1 1 auto; overflow:auto; padding:22px; display:flex; justify-content:center;}
  
  .dokum-icerik{background:#fff; border-radius:4px; padding:0; box-shadow:0 6px 22px rgba(0,0,0,.12); width:100%; max-width:760px; height:fit-content; overflow:hidden;}
  
  .dokum-ust-bant{height:6px; background:linear-gradient(90deg,#1F7A6C,#2FA393,#1F7A6C);}
  .dokum-letterhead{display:flex; align-items:center; gap:12px; padding:16px 20px 12px; border-bottom:1px solid #E4E9EC;}
  .dokum-kurum{flex:1; min-width:0;}
  .dokum-kurum .ad{font-size:18px; font-weight:700; color:#122036;}
  .dokum-kurum .alt{font-size:12px; color:#5B6B7A; line-height:1.5;}
  .dokum-kurum .alt.egitim-yili{font-weight:700; color:#1F7A6C;}
  .dokum-baslik-serit{display:flex; align-items:center; justify-content:space-between; background:#F4F8F7; padding:8px 20px;
    font-size:11.5px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:#1F7A6C; border-bottom:1px solid #E4E9EC;}
  .dokum-baslik-serit .dokum-no{font-family:'Consolas',monospace; letter-spacing:0; font-weight:600; color:#8592A0; font-size:10.5px; text-transform:none;}
  .dokum-veli-mesaj{margin:14px 20px 4px; background:#FFF7E0; border-left:3px solid #E9CE6C; border-radius:0 8px 8px 0; padding:9px 13px; font-size:12px; color:#6B5300; white-space:pre-line;}
  
  .dokum-bilgi-grid { display: flex; gap: 16px; margin: 8px 20px; align-items: flex-start; }
  .dokum-tablo-wrapper { flex: 1; }
  
  .dokum-tablo{width:100%; border-collapse:collapse; font-size:12px;}
  .dokum-tablo .grup-baslik-satir td{padding:9px 0px 4px; font-size:10.5px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; color:#1F7A6C; border-bottom:2px solid #E4E9EC;}
  .dokum-tablo tr:not(.grup-baslik-satir){}
  .dokum-tablo tr:not(.grup-baslik-satir) td{padding:5px 6px; border-bottom:1px solid #F1F3F5;}
  .dokum-tablo td.k{color:#5B6B7A; width:38%; font-size: 11px;} 
  .dokum-tablo td.v{font-weight:600; color:#22303F;}
  .dokum-footer{margin-top:14px; padding:8px 20px 14px; text-align:center; font-size:9.5px; color:#8592A0; border-top:1px solid #F1F3F5;}
  
  @media print{
    @page{ size: 210mm 148mm landscape; margin: 0; }
    
    /* ZORUNLU ARKA PLAN RENKLERİ: Tarayıcının 'baskıda arkaplanları yok say' kuralını ezer */
    *{ -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; color-adjust:exact !important; }
    
    /* Spesifik olarak elemanlara arka plan rengini print esnasında yeniden atıyoruz */
    .dokum-ust-bant { background: linear-gradient(90deg,#1F7A6C,#2FA393,#1F7A6C) !important; }
    .dokum-veli-mesaj { background-color: #FFF7E0 !important; border-left: 3px solid #E9CE6C !important; }
    .dokum-baslik-serit { background-color: #F4F8F7 !important; }

    html, body{
      background:#fff !important; 
      margin: 0 !important;
      padding: 0 !important;
      width: 210mm !important; 
      height: 148mm !important; 
      overflow: hidden !important; 
    }
    .basari-bar{display:none !important;}
    .onizleme-alan{
      padding: 0 !important; 
      margin: 0 !important; 
      display: block !important; 
      width: 100% !important;
      height: 100% !important;
    }
    
    /* Footer'ın sığması için dikey padding (iç boşluk) ve margin'leri kıstık */
    .dokum-icerik{
      box-shadow: none !important; 
      border-radius: 0 !important; 
      width: 210mm !important; 
      height: 148mm !important;
      max-width: 210mm !important;
      margin: 0 !important;
      padding: 5mm 12mm !important; /* Dikey boşluklar (top/bottom) 8mm'den 5mm'ye düşürüldü */
      box-sizing: border-box !important;
    }
    
    .dokum-kurum .ad { font-size: 14.5pt !important; }
    .dokum-kurum .alt { font-size: 9.5pt !important; line-height: 1.3 !important; }
    
    /* Başlık ve Veli Mesajı Dikey Boşlukları daraltıldı */
    .dokum-baslik-serit { font-size: 10pt !important; padding: 2mm 5mm !important; margin-top: 1.5mm !important; }
    .dokum-veli-mesaj { font-size: 8.5pt !important; padding: 3mm 4mm !important; margin: 2mm 0 !important; line-height: 1.4 !important; }
    
    /* Izgara baskı sırasında da yan yana duracak ve dikey alan kazanacak */
    .dokum-bilgi-grid { margin: 1.5mm 0 !important; gap: 8mm !important; }
    .dokum-tablo { font-size: 8.5pt !important; width: 100% !important;}
    .dokum-tablo td { padding: 1mm 1mm !important; }
    .dokum-tablo .grup-baslik-satir td { font-size: 8pt !important; padding: 1.5mm 0 0.5mm !important; border-bottom: 1.5px solid #E4E9EC !important;}
    .dokum-tablo td.k { font-size: 7.5pt !important; }
    
    /* Footer Artık Görünecek! Marginler kısıldığı için alt tarafta güvenli bir şekilde yer alacak */
    .dokum-footer { font-size: 7.5pt !important; text-align: center !important; margin-top: 2mm !important; padding-top: 2mm !important; border-top: 1px solid #ddd !important; }
    
    .dokum-logo img { max-width: 22mm !important; max-height: 22mm !important; }
    .dokum-qr img { width: 20mm !important; height: 20mm !important; }
  }
</style>
${YAZDIR_PENCERE_MOBIL_CSS}
</head>
<body>
  <div class="basari-bar">
    <div class="sol">
      <div class="basari-ikon">&#10003;</div>
      <div>
        <h1>Kayıt Başarıyla Tamamlandı — ${escapeHtml(o.adSoyad)}</h1>
        <div class="alt-metin">${(o.yedek?'Yedek · ':'')+o.grup} Grubu · Aşağıda A5 kayıt dökümü önizlemesi</div>
      </div>
    </div>
    <div class="basari-butonlar">
      <button class="btn btn-gold" onclick="window.print()">🖨️ Yazdır / PDF Al</button>
      <button class="btn btn-outline" onclick="pencereKapat()">Kapat</button>
    </div>
  </div>
  <div class="onizleme-alan">
    <div class="dokum-icerik">${icerik}</div>
  </div>
<script>
  function pencereKapat(){
    try{ if(window.opener && !window.opener.closed && window.opener.sayfayaGit){ window.opener.sayfayaGit('liste'); } }catch(e){}
    window.close();
  }
  window.addEventListener('afterprint', function(){ pencereKapat(); });
  document.addEventListener('keydown', function(e){ if(e.key==='Escape') pencereKapat(); });
<\/script>
</body>
</html>`;
  const genislik = 840, yukseklik = 650;
  const sol = Math.max(0, Math.round((screen.width - genislik) / 2));
  const ust = Math.max(0, Math.round((screen.height - yukseklik) / 2));
  const pencere = window.open('', '_blank', 'width='+genislik+',height='+yukseklik+',left='+sol+',top='+ust+',scrollbars=yes');
  if(!pencere){
    toast('Açılır pencere tarayıcı tarafından engellendi. Lütfen bu site için açılır pencerelere izin verin.', 'err');
    sayfayaGit('liste');
    return;
  }
  pencere.document.open();
  pencere.document.write(html);
  pencere.document.close();
  try{ pencere.focus(); }catch(e){}
}

/**
 * "Öğrenci Kayıt Dökümü" belgesini, kayıt anında gösterilen başarı
 * penceresinden bağımsız olarak, istenildiği zaman (ör. Öğrenci
 * Listesi'nde bir kayda çift tıklanıp açılan bilgi kartından) yeniden
 * görüntüleyip yazdırabilmek için kullanılır. Belge içeriği/tasarımı
 * kayitDokumHTML() ile birebir aynıdır; yalnızca üst çubuk metni ve
 * kapatma davranışı (kayıt sayfasına yönlendirmeden sadece pencereyi
 * kapatır) farklıdır.
 */
function ogrenciKayitDokumuGoster(id){
  const o = OGRENCILER.find(x=>x.id===id);
  if(!o){ toast('Öğrenci bulunamadı.','err'); return; }
  const icerik = kayitDokumHTML(o);
  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
${YAZDIR_PENCERE_META}
<title>Öğrenci Kayıt Dökümü — ${escapeHtml(o.adSoyad)}</title>
<style>
  *{box-sizing:border-box;}
  html, body{height:100%; margin:0;}
  body{font-family:'Segoe UI',Arial,sans-serif; background:#EEF1F3; color:#22303F; display:flex; flex-direction:column;}
  .basari-bar{flex:0 0 auto; display:flex; align-items:center; justify-content:space-between; gap:14px;
    padding:14px 22px; background:linear-gradient(135deg,#1F7A6C,#164F45); color:#fff; box-shadow:0 2px 10px rgba(0,0,0,.12); flex-wrap:wrap;}
  .basari-bar .sol{display:flex; align-items:center; gap:12px; min-width:0;}
  .basari-ikon{flex:0 0 auto; width:38px; height:38px; border-radius:50%; background:rgba(255,255,255,.18); display:flex; align-items:center; justify-content:center; font-size:19px; font-weight:700;}
  .basari-bar h1{font-size:15px; margin:0; white-space:nowrap;}
  .basari-bar .alt-metin{font-size:12px; opacity:.85; margin-top:1px;}
  .basari-butonlar{display:flex; gap:8px; flex:0 0 auto;}
  .btn{border:none; border-radius:8px; padding:9px 16px; font-size:13px; font-weight:600; cursor:pointer; white-space:nowrap;}
  .btn-gold{background:#fff; color:#164F45;}
  .btn-outline{background:rgba(255,255,255,.12); border:1px solid rgba(255,255,255,.4); color:#fff;}
  .onizleme-alan{flex:1 1 auto; overflow:auto; padding:22px; display:flex; justify-content:center;}

  .dokum-icerik{background:#fff; border-radius:4px; padding:0; box-shadow:0 6px 22px rgba(0,0,0,.12); width:100%; max-width:760px; height:fit-content; overflow:hidden;}

  .dokum-ust-bant{height:6px; background:linear-gradient(90deg,#1F7A6C,#2FA393,#1F7A6C);}
  .dokum-letterhead{display:flex; align-items:center; gap:12px; padding:16px 20px 12px; border-bottom:1px solid #E4E9EC;}
  .dokum-kurum{flex:1; min-width:0;}
  .dokum-kurum .ad{font-size:18px; font-weight:700; color:#122036;}
  .dokum-kurum .alt{font-size:12px; color:#5B6B7A; line-height:1.5;}
  .dokum-kurum .alt.egitim-yili{font-weight:700; color:#1F7A6C;}
  .dokum-baslik-serit{display:flex; align-items:center; justify-content:space-between; background:#F4F8F7; padding:8px 20px;
    font-size:11.5px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:#1F7A6C; border-bottom:1px solid #E4E9EC;}
  .dokum-baslik-serit .dokum-no{font-family:'Consolas',monospace; letter-spacing:0; font-weight:600; color:#8592A0; font-size:10.5px; text-transform:none;}
  .dokum-veli-mesaj{margin:14px 20px 4px; background:#FFF7E0; border-left:3px solid #E9CE6C; border-radius:0 8px 8px 0; padding:9px 13px; font-size:12px; color:#6B5300; white-space:pre-line;}

  .dokum-bilgi-grid { display: flex; gap: 16px; margin: 8px 20px; align-items: flex-start; }
  .dokum-tablo-wrapper { flex: 1; }

  .dokum-tablo{width:100%; border-collapse:collapse; font-size:12px;}
  .dokum-tablo .grup-baslik-satir td{padding:9px 0px 4px; font-size:10.5px; font-weight:700; text-transform:uppercase; letter-spacing:.05em; color:#1F7A6C; border-bottom:2px solid #E4E9EC;}
  .dokum-tablo tr:not(.grup-baslik-satir){}
  .dokum-tablo tr:not(.grup-baslik-satir) td{padding:5px 6px; border-bottom:1px solid #F1F3F5;}
  .dokum-tablo td.k{color:#5B6B7A; width:38%; font-size: 11px;}
  .dokum-tablo td.v{font-weight:600; color:#22303F;}
  .dokum-footer{margin-top:14px; padding:8px 20px 14px; text-align:center; font-size:9.5px; color:#8592A0; border-top:1px solid #F1F3F5;}

  @media print{
    @page{ size: 210mm 148mm landscape; margin: 0; }
    *{ -webkit-print-color-adjust:exact !important; print-color-adjust:exact !important; color-adjust:exact !important; }
    .dokum-ust-bant { background: linear-gradient(90deg,#1F7A6C,#2FA393,#1F7A6C) !important; }
    .dokum-veli-mesaj { background-color: #FFF7E0 !important; border-left: 3px solid #E9CE6C !important; }
    .dokum-baslik-serit { background-color: #F4F8F7 !important; }
    html, body{
      background:#fff !important;
      margin: 0 !important;
      padding: 0 !important;
      width: 210mm !important;
      height: 148mm !important;
      overflow: hidden !important;
    }
    .basari-bar{display:none !important;}
    .onizleme-alan{
      padding: 0 !important;
      margin: 0 !important;
      display: block !important;
      width: 100% !important;
      height: 100% !important;
    }
    .dokum-icerik{
      box-shadow: none !important;
      border-radius: 0 !important;
      width: 210mm !important;
      height: 148mm !important;
      max-width: 210mm !important;
      margin: 0 !important;
      padding: 5mm 12mm !important;
      box-sizing: border-box !important;
    }
    .dokum-kurum .ad { font-size: 14.5pt !important; }
    .dokum-kurum .alt { font-size: 9.5pt !important; line-height: 1.3 !important; }
    .dokum-baslik-serit { font-size: 10pt !important; padding: 2mm 5mm !important; margin-top: 1.5mm !important; }
    .dokum-veli-mesaj { font-size: 8.5pt !important; padding: 3mm 4mm !important; margin: 2mm 0 !important; line-height: 1.4 !important; }
    .dokum-bilgi-grid { margin: 1.5mm 0 !important; gap: 8mm !important; }
    .dokum-tablo { font-size: 8.5pt !important; width: 100% !important;}
    .dokum-tablo td { padding: 1mm 1mm !important; }
    .dokum-tablo .grup-baslik-satir td { font-size: 8pt !important; padding: 1.5mm 0 0.5mm !important; border-bottom: 1.5px solid #E4E9EC !important;}
    .dokum-tablo td.k { font-size: 7.5pt !important; }
    .dokum-footer { font-size: 7.5pt !important; text-align: center !important; margin-top: 2mm !important; padding-top: 2mm !important; border-top: 1px solid #ddd !important; }
    .dokum-logo img { max-width: 22mm !important; max-height: 22mm !important; }
    .dokum-qr img { width: 20mm !important; height: 20mm !important; }
  }
</style>
${YAZDIR_PENCERE_MOBIL_CSS}
</head>
<body>
  <div class="basari-bar">
    <div class="sol">
      <div class="basari-ikon">📄</div>
      <div>
        <h1>Öğrenci Kayıt Dökümü — ${escapeHtml(o.adSoyad)}</h1>
        <div class="alt-metin">${(o.yedek?'Yedek · ':'')+o.grup} Grubu · A5 kayıt dökümü önizlemesi</div>
      </div>
    </div>
    <div class="basari-butonlar">
      <button class="btn btn-gold" onclick="window.print()">🖨️ Yazdır / PDF Al</button>
      <button class="btn btn-outline" onclick="window.close()">Kapat</button>
    </div>
  </div>
  <div class="onizleme-alan">
    <div class="dokum-icerik">${icerik}</div>
  </div>
  <script>document.addEventListener('keydown',function(e){if(e.key==='Escape')window.close();});<\/script>
</body>
</html>`;
  const genislik = 840, yukseklik = 650;
  const sol = Math.max(0, Math.round((screen.width - genislik) / 2));
  const ust = Math.max(0, Math.round((screen.height - yukseklik) / 2));
  const pencere = window.open('', '_blank', 'width='+genislik+',height='+yukseklik+',left='+sol+',top='+ust+',scrollbars=yes');
  if(!pencere){ toast('Açılır pencere tarayıcı tarafından engellendi. Lütfen bu site için açılır pencerelere izin verin.', 'err'); return; }
  pencere.document.open();
  pencere.document.write(html);
  pencere.document.close();
  try{ pencere.focus(); }catch(e){}
}
function kayitHataPenceresiAc(mesajlar){
  const liste = Array.isArray(mesajlar) ? mesajlar : [mesajlar];
  const maddeler = liste.map(m=>`<li>${escapeHtml(m)}</li>`).join('');
  const baslik = liste.length>1 ? liste.length+' Hata Bulundu' : 'Kayıt Yapılamadı';
  const html = `<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
${YAZDIR_PENCERE_META}
<title>Kayıt Yapılamadı</title>
<style>
  *{box-sizing:border-box;}
  body{font-family:'Segoe UI',Arial,sans-serif; background:#F3F5F7; margin:0; display:flex; align-items:center; justify-content:center; min-height:100vh;}
  .kutu{background:#fff; border-radius:16px; padding:28px 26px; max-width:420px; text-align:center; box-shadow:0 6px 24px rgba(0,0,0,.1);}
  .ikon{width:58px; height:58px; border-radius:50%; background:#FDEAEA; color:#B3382C; display:flex; align-items:center; justify-content:center; font-size:28px; margin:0 auto 14px; font-weight:700;}
  h1{font-size:16px; margin:0 0 10px; color:#B3382C;}
  ul{text-align:left; font-size:13px; color:#4A5560; line-height:1.7; margin:0; padding-left:20px;}
  ul li{margin-bottom:4px;}
  button{margin-top:18px; border:none; border-radius:9px; padding:10px 24px; background:#B3382C; color:#fff; font-weight:600; font-size:13px; cursor:pointer;}
</style>
${YAZDIR_PENCERE_MOBIL_CSS}
</head>
<body>
  <div class="kutu">
    <div class="ikon">!</div>
    <h1>${escapeHtml(baslik)}</h1>
    <ul>${maddeler}</ul>
    <button onclick="window.close()">Tamam</button>
  </div>
  <script>document.addEventListener('keydown',function(e){if(e.key==='Escape')window.close();});<\/script>
</body>
</html>`;
  const genislik = 460, yukseklik = 420;
  const sol = Math.max(0, Math.round((screen.width - genislik) / 2));
  const ust = Math.max(0, Math.round((screen.height - yukseklik) / 2));
  const pencere = window.open('', '_blank', 'width='+genislik+',height='+yukseklik+',left='+sol+',top='+ust);
  if(!pencere){ toast(liste.join(' '), 'err'); return; }
  pencere.document.open();
  pencere.document.write(html);
  pencere.document.close();
  try{ pencere.focus(); }catch(e){}
}

function guncelLogo(){
  if(AYAR.logo) return AYAR.logo;
  try{
    const a = JSON.parse(STORAGE.getItem(LS_KEY_SET));
    if(a && a.logo){ AYAR.logo = a.logo; return a.logo; }
  }catch(e){}
  return '';
}
function kimlikKartiHTML(o){
  const logoSrc = guncelLogo();
  const logo = logoSrc ? `<img src="${logoSrc}">` : 'LOGO';
  const foto = o.profilFoto;
  return `
    <div class="idcard">
      <div class="idcard-head">
        <div class="logo-circle">${logo}</div>
        <div class="inst"><b>${escapeHtml(AYAR.kurumAdi)}</b>${AYAR.egitimYili ? escapeHtml(AYAR.egitimYili)+' · ' : ''}Öğrenci Kimlik Kartı</div>
      </div>
      <div class="idcard-body">
        <div class="idcard-photo">${foto ? `<img src="${foto}">` : ''}</div>
        <div class="idcard-fields">
          <div class="row"><div class="k">Ad Soyad</div><div class="v">${escapeHtml(o.adSoyad)}</div></div>
          <div class="row"><div class="k">Doğum Tarihi</div><div class="v">${formatTarih(o.dogumTarihi)}</div></div>
          <div class="row"><div class="k">Baba Adı</div><div class="v">${escapeHtml(o.babaAdi)}</div></div>
          <div class="row"><div class="k">Anne Adı</div><div class="v">${escapeHtml(o.anneAdi)}</div></div>
          <div class="row"><div class="k">Telefon</div><div class="v mono">${o.telefon}</div></div>
        </div>
      </div>
      <div class="idcard-foot">${o.grup} Grubu · ${escapeHtml(AYAR.kurumAdi)}</div>
    </div>
  `;
}
function kimlikKartiGoster(o){
  const el = document.getElementById('kimlikSonuc');
  el.innerHTML = `
    <div class="tek-kimlik">${kimlikKartiHTML(o)}</div>
    <div class="no-print" style="margin-top:16px;"><button class="btn btn-gold" onclick="window.print()">Yazdır / PDF Kaydet</button></div>
  `;
}
function kimlikSecVeGoster(id){
  const o = OGRENCILER.find(x=>x.id===id);
  if(!o) return;
  kimlikOnerilerKapat();
  document.getElementById('kimlikTcAra').value = o.adSoyad;
  kimlikKartiGoster(o);
}
let KIMLIK_ONERI_INDEX = -1;
function kimlikCanliAra(){
  const el = document.getElementById('kimlikOneriler');
  const raw = document.getElementById('kimlikTcAra').value.trim();
  KIMLIK_ONERI_INDEX = -1;
  if(!raw){ kimlikOnerilerKapat(); return; }

  let sonuclar;
  if(/^\d+$/.test(raw)){
    sonuclar = OGRENCILER.filter(o=>o.tc.includes(raw));
  } else {
    const q = temizMetin(raw);
    sonuclar = OGRENCILER.filter(o=>temizMetin(o.adSoyad).includes(q));
  }
  sonuclar = sonuclar.slice().sort((a,b)=>temizMetin(a.adSoyad).localeCompare(temizMetin(b.adSoyad),'tr')).slice(0,10);

  if(!sonuclar.length){
    el.innerHTML = `<div class="kimlik-oneri-bos">Eşleşen öğrenci bulunamadı.</div>`;
    el.classList.add('show');
    return;
  }
  el.innerHTML = sonuclar.map(o=>`
    <div class="kimlik-oneri-item" data-id="${o.id}" onmousedown="event.preventDefault(); kimlikSecVeGoster('${o.id}')">
      <span class="adsoyad">${escapeHtml(o.adSoyad)}</span>
      <span class="detay">${o.yedek ? 'Yedek · '+o.grup : o.grup} · T.C. ${o.tc}</span>
    </div>`).join('');
  el.classList.add('show');
}
const kimlikCanliAraGecikmeli = debounce(kimlikCanliAra, 280);
function kimlikOneriVurgula(index){
  const el = document.getElementById('kimlikOneriler');
  const items = el ? el.querySelectorAll('.kimlik-oneri-item') : [];
  items.forEach(it=>it.classList.remove('aktif'));
  if(index>=0 && index<items.length){
    items[index].classList.add('aktif');
    items[index].scrollIntoView({block:'nearest'});
  }
  KIMLIK_ONERI_INDEX = index;
}
function kimlikOnerilerKapat(){
  const el = document.getElementById('kimlikOneriler');
  if(el){ el.classList.remove('show'); elBosalt(el); }
  KIMLIK_ONERI_INDEX = -1;
}
document.addEventListener('click', e=>{
  if(!e.target.closest('.idcard-search-wrap')) kimlikOnerilerKapat();
});
function kimlikAra(){
  kimlikOnerilerKapat();
  const raw = document.getElementById('kimlikTcAra').value.trim();
  const el = document.getElementById('kimlikSonuc');
  if(!raw){ el.innerHTML = `<div class="msg err" style="display:block;">Lütfen T.C. kimlik no veya ad soyad giriniz.</div>`; return; }

  let sonuclar;
  if(/^\d+$/.test(raw)){
    sonuclar = OGRENCILER.filter(o=>o.tc.includes(raw));
  } else {
    const q = temizMetin(raw);
    sonuclar = OGRENCILER.filter(o=>temizMetin(o.adSoyad).includes(q));
  }

  if(sonuclar.length===0){ el.innerHTML = `<div class="msg err" style="display:block;">Aradığınız kriterde öğrenci bulunamadı.</div>`; return; }

  if(sonuclar.length===1){ kimlikKartiGoster(sonuclar[0]); return; }

  el.innerHTML = `<div class="card no-print">
    <h3>Sonuçlar (${sonuclar.length})</h3>
    <div class="table-wrap" style="max-height:320px;">
      <table>
        <thead><tr><th>T.C.</th><th>Ad Soyad</th><th>Grup</th><th></th></tr></thead>
        <tbody>${sonuclar.map(o=>`
          <tr>
            <td class="mono">${o.tc}</td>
            <td>${escapeHtml(o.adSoyad)}</td>
            <td>${o.yedek ? 'Yedek · '+o.grup : o.grup}</td>
            <td><button class="btn btn-outline" style="padding:5px 10px;font-size:12px;" onclick="kimlikSecVeGoster('${o.id}')">Seç</button></td>
          </tr>`).join('')}</tbody>
      </table>
    </div>
  </div>`;
}
document.getElementById('kimlikTcAra').addEventListener('keydown', e=>{
  const oneriEl = document.getElementById('kimlikOneriler');
  const acik = oneriEl && oneriEl.classList.contains('show');
  const items = acik ? oneriEl.querySelectorAll('.kimlik-oneri-item') : [];
  if(e.key === 'ArrowDown'){
    if(items.length){ e.preventDefault(); kimlikOneriVurgula(Math.min(KIMLIK_ONERI_INDEX+1, items.length-1)); }
  } else if(e.key === 'ArrowUp'){
    if(items.length){ e.preventDefault(); kimlikOneriVurgula(Math.max(KIMLIK_ONERI_INDEX-1, 0)); }
  } else if(e.key === 'Enter'){
    if(items.length && KIMLIK_ONERI_INDEX>=0 && KIMLIK_ONERI_INDEX<items.length){
      e.preventDefault();
      kimlikSecVeGoster(items[KIMLIK_ONERI_INDEX].dataset.id);
    } else {
      kimlikAra();
    }
  } else if(e.key === 'Escape'){
    if(acik){ e.preventDefault(); e.stopPropagation(); kimlikOnerilerKapat(); }
  }
});

document.addEventListener('keydown', e=>{
  if(e.key !== 'Escape') return;
  if(document.getElementById('viewModalBg').classList.contains('show')){ viewModalKapat(); return; }
  if(document.getElementById('editModalBg').classList.contains('show')){ modalKapat(); return; }
  const kuraOzet = document.getElementById('kuraOzetModalBg');
  if(kuraOzet && kuraOzet.classList.contains('show')){ kuraOzetKapat(); return; }
  const kuraYazdirSec = document.getElementById('kuraYazdirSecModalBg');
  if(kuraYazdirSec && kuraYazdirSec.classList.contains('show')){ kuraYazdirSecKapat(); return; }
  const fotoSonuc = document.getElementById('fotoSonucModalBg');
  if(fotoSonuc && fotoSonuc.classList.contains('show')){ fotoSonucModalKapat(); return; }
  // Çekiliş/eşleştirme animasyonları: yalnızca animasyon bitip "Sonuçları Gör"
  // düğmesi göründüğünde ESC ile kapanır — animasyon devam ederken ESC'nin
  // yarıda kesmesi kafa karıştırıcı olurdu.
  const kuraAnim = document.getElementById('kuraAnimBg');
  const kuraAnimKapatBtn = document.getElementById('kuraAnimKapatBtn');
  if(kuraAnim && kuraAnim.classList.contains('show') && kuraAnimKapatBtn && kuraAnimKapatBtn.style.display !== 'none'){ kuraAnimKapat(); return; }
  const fotoAnim = document.getElementById('fotoAnimBg');
  const fotoAnimKapatBtn = document.getElementById('fotoAnimKapatBtn');
  if(fotoAnim && fotoAnim.classList.contains('show') && fotoAnimKapatBtn && fotoAnimKapatBtn.style.display !== 'none'){ fotoAnimKapat(); return; }
});

function topluRenderla(){
  const aktif = OGRENCILER.filter(o=>!o.yedek);
  const el = document.getElementById('topluAlan');
  if(aktif.length===0){ el.innerHTML = `<div class="empty-state"><div class="big">📭</div>Kayıtlı öğrenci bulunamadı.</div>`; return; }
  const grupSirasi = {'Sabah':0, 'Öğle':1};
  const siraliListe = aktif.slice().sort((a,b)=>{
    const g = (grupSirasi[a.grup] ?? 2) - (grupSirasi[b.grup] ?? 2);
    if(g !== 0) return g;
    return temizMetin(a.adSoyad).localeCompare(temizMetin(b.adSoyad), 'tr');
  });
  let html = '';
  const sayfaBasi = 8;
  for(let i=0; i<siraliListe.length; i+=sayfaBasi){
    const grup = siraliListe.slice(i, i+sayfaBasi);
    const sayfaNo = Math.floor(i/sayfaBasi)+1;
    html += `<div class="kimlik-print-page">
      <div class="print-page-label no-print">Sayfa ${sayfaNo} — ${grup.length} öğrenci</div>
      <div class="bulk-grid">${grup.map(o=>kimlikKartiHTML(o)).join('')}</div>
    </div>`;
  }
  el.innerHTML = html;
}
function topluYazdir(){ topluRenderla(); window.print(); }
