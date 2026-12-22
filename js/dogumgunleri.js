/* ============================================================
   DOĞUM GÜNÜ PANOSU (okul geneli)
   Kayıtlı tüm öğrencilerin doğum günlerini tek ekranda toplar:
     • Bu hafta (7 gün) kutlanacaklar,
     • Ay ay bütün yıl,
   ve seçili görünümü yazdırılabilir bir liste olarak çıkarır.

   Veri kaynağı yereldeki OGRENCILER dizisidir; şube bilgisi varsa
   kura sonucundan (STATE.kura) eşleştirilir. Yedek (bekleme
   listesi) öğrenciler panoya alınmaz.
============================================================ */

let DGP_GORUNUM = 'hafta';                  // 'hafta' | 'ay' | 'yil'
let DGP_AY = new Date().getMonth();
let DGP_ARAMA = '';
let DGP_DUZEN = 'kart';                     // 'kart' | 'tablo'

/* ------------------------------ hesaplama ------------------------------ */

/** "2019-09-05" biçimini saat farkından etkilenmeden ayrıştırır. */
function dgpTarihCoz(v){
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
  if(m) return new Date(+m[1], +m[2]-1, +m[3]);
  const d = new Date(v);
  return isNaN(d) ? null : d;
}

/** Öğrenci id'sinden şube adına eşleme (kura çekilmişse). */
function dgpSubeHaritasi(){
  const harita = {};
  const k = STATE.kura;
  if(!k) return harita;
  const ogretmenler = (typeof kuraOgretmenYukle === 'function' ? kuraOgretmenYukle() : {}) || {};
  const ekle = (liste, etiketFn, ogrDizi) => {
    (liste || []).forEach((sube, i) => {
      const ad = etiketFn(i);
      const ogretmen = (ogrDizi || [])[i] || '';
      (sube || []).forEach(o => { if(o && o.id) harita[o.id] = { sube: ad, ogretmen }; });
    });
  };
  const sabahSayisi = (k.sabahSubeleri || []).length;
  ekle(k.sabahSubeleri,   i => harfUret(i) + ' Şubesi',               ogretmenler.sabah);
  ekle(k.ogleSubeleri,    i => harfUret(sabahSayisi + i) + ' Şubesi', ogretmenler.ogle);
  ekle(k.dortYasSubeleri, i => dortYasHarfUret(i) + ' Şubesi',        ogretmenler.dortyas);
  return harita;
}

/**
 * Panonun temel verisi: her öğrenci için bir sonraki doğum gününe kalan gün,
 * o gün gireceği yaş, gün/ay bilgisi ve varsa şubesi.
 */
function dgpVeri(){
  const bugun = new Date(); bugun.setHours(0,0,0,0);
  const harita = dgpSubeHaritasi();
  const liste = [];
  (OGRENCILER || []).filter(o => !o.yedek).forEach(o => {
    const d = dgpTarihCoz(o.dogumTarihi);
    if(!d) return;
    let yil = bugun.getFullYear();
    let gun = new Date(yil, d.getMonth(), d.getDate()); gun.setHours(0,0,0,0);
    if(gun < bugun){ yil += 1; gun = new Date(yil, d.getMonth(), d.getDate()); gun.setHours(0,0,0,0); }
    const bilgi = harita[o.id] || {};
    liste.push({
      ogrenci: o,
      kalan: Math.round((gun - bugun) / 86400000),
      yas: yil - d.getFullYear(),
      ay: d.getMonth(),
      gun: d.getDate(),
      tarih: String(d.getDate()).padStart(2,'0') + '.' + String(d.getMonth()+1).padStart(2,'0'),
      sube: bilgi.sube || '',
      ogretmen: bilgi.ogretmen || ''
    });
  });
  return liste;
}

function dgpAyAdi(i){ return new Date(2000, i, 1).toLocaleDateString('tr-TR', { month:'long' }); }
function dgpAyKisa(i){ return dgpAyAdi(i).slice(0,3); }

function dgpRozet(k){
  if(k.kalan === 0) return '<span class="dgp-rozet bugun">🎂 Bugün</span>';
  if(k.kalan === 1) return '<span class="dgp-rozet yakin">Yarın</span>';
  if(k.kalan <= 7)  return '<span class="dgp-rozet yakin">'+k.kalan+' gün</span>';
  if(k.kalan <= 30) return '<span class="dgp-rozet orta">'+k.kalan+' gün</span>';
  return '<span class="dgp-rozet">'+k.kalan+' gün</span>';
}

/* ------------------------------ ekran ------------------------------ */

function dgpGorunumSec(hangi){ DGP_GORUNUM = hangi; dogumGunuRenderla(); }
function dgpAySec(i){ DGP_AY = parseInt(i,10); DGP_GORUNUM = 'ay'; dogumGunuRenderla(); }
function dgpDuzenSec(d){ DGP_DUZEN = d; dogumGunuRenderla(); }
function dgpAra(deger){
  DGP_ARAMA = deger || '';
  dogumGunuRenderla();
  const el = document.getElementById('dgpArama');   // yeniden çizimde imleç kaybolmasın
  if(el){ el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
}

/** Seçili görünümdeki kayıtlar (arama süzgeci uygulanmış). */
function dgpSecili(veri){
  let liste;
  if(DGP_GORUNUM === 'hafta')    liste = veri.filter(k => k.kalan <= 7).sort((a,b)=>a.kalan-b.kalan);
  else if(DGP_GORUNUM === 'ay')  liste = veri.filter(k => k.ay === DGP_AY).sort((a,b)=>a.gun-b.gun);
  else                           liste = veri.slice().sort((a,b)=> a.ay-b.ay || a.gun-b.gun);

  const q = temizMetin(DGP_ARAMA).trim();
  if(!q) return liste;
  const uygun = m => temizMetin(m || '').includes(q);
  return liste.filter(k => uygun(k.ogrenci.adSoyad) || uygun(k.sube) || uygun(k.ogretmen));
}

/* ------------------------------ parçalar ------------------------------ */
function dgpKartHTML(k){
  const o = k.ogrenci;
  const bas = (o.adSoyad || '?').trim().charAt(0).toLocaleUpperCase('tr-TR');
  return `
    <div class="dgp-kart${k.kalan===0 ? ' bugun' : ''}">
      <div class="dgp-avatar">${o.profilFoto
        ? `<img src="${escapeHtml(o.profilFoto)}" alt="">`
        : `<span>${escapeHtml(bas)}</span>`}</div>
      <div class="dgp-bilgi">
        <div class="dgp-ad">${escapeHtml(o.adSoyad || '')}</div>
        <div class="dgp-alt"><b>${escapeHtml(k.tarih)}</b> · ${k.yas} yaşına giriyor</div>
        <div class="dgp-alt2">
          ${o.grup ? `<span class="pill ${o.grup==='Sabah'?'sabah':'ogle'}">${escapeHtml(o.grup)}</span>` : ''}
          ${k.sube ? `<span class="dgp-sube">${escapeHtml(k.sube)}${k.ogretmen ? ' · '+escapeHtml(k.ogretmen) : ''}</span>` : ''}
        </div>
      </div>
      ${dgpRozet(k)}
    </div>`;
}

function dgpTabloHTML(liste, yilGorunumu){
  let govde = '';
  let sonAy = null;
  liste.forEach(k => {
    if(yilGorunumu && k.ay !== sonAy){
      sonAy = k.ay;
      const sayi = liste.filter(x=>x.ay===k.ay).length;
      govde += `<tr class="dgp-ay-satir"><td colspan="6">${escapeHtml(dgpAyAdi(k.ay))} · ${sayi} kutlama</td></tr>`;
    }
    govde += `
      <tr>
        <td class="mono" style="white-space:nowrap;">${escapeHtml(k.tarih)}</td>
        <td><b>${escapeHtml(k.ogrenci.adSoyad || '')}</b></td>
        <td style="white-space:nowrap;">${k.yas}</td>
        <td>${k.ogrenci.grup ? '<span class="pill '+(k.ogrenci.grup==='Sabah'?'sabah':'ogle')+'">'+escapeHtml(k.ogrenci.grup)+'</span>' : ''}</td>
        <td>${k.sube ? escapeHtml(k.sube) + (k.ogretmen ? ' — ' + escapeHtml(k.ogretmen) : '') : '<span style="color:var(--muted)">—</span>'}</td>
        <td style="white-space:nowrap;">${dgpRozet(k)}</td>
      </tr>`;
  });
  return `
    <div class="table-wrap" style="max-height:none;">
      <table>
        <thead><tr><th>Tarih</th><th>Ad Soyad</th><th>Yaş</th><th>Grup</th><th>Şube</th><th>Kalan</th></tr></thead>
        <tbody>${govde}</tbody>
      </table>
    </div>`;
}

/* ------------------------------ ekran ------------------------------ */
function dogumGunuRenderla(){
  const kutu = document.getElementById('dogumGunuAlan');
  if(!kutu) return;
  kutu.classList.add('no-print');

  const veri = dgpVeri();
  const tarihsiz = (OGRENCILER || []).filter(o => !o.yedek && !dgpTarihCoz(o.dogumTarihi)).length;

  if(!veri.length){
    kutu.innerHTML = `<div class="empty-state"><div class="big">🎂</div>Doğum tarihi kayıtlı öğrenci yok.
      ${tarihsiz ? '<div class="small" style="margin-top:6px;">'+tarihsiz+' öğrencinin doğum tarihi boş.</div>' : ''}</div>`;
    return;
  }

  const bugunkuler = veri.filter(k => k.kalan === 0);
  const buHafta    = veri.filter(k => k.kalan <= 7);
  const buAyIndeks = new Date().getMonth();

  /* 1) Bugün kutlananlar — en üstte vurgulu şerit */
  const bugunSerit = bugunkuler.length ? `
    <div class="dgp-bugun">
      <div class="dgp-bugun-bas">
        <span class="dgp-bugun-ikon">🎂</span>
        <div>
          <b>Bugün ${bugunkuler.length} öğrencinin doğum günü</b>
          <span class="small">Sınıf öğretmenleri de kendi panellerinde bu bilgiyi görüyor.</span>
        </div>
      </div>
      <div class="dgp-bugun-liste">
        ${bugunkuler.map(k=>`<span class="dgp-bugun-kisi">${escapeHtml(k.ogrenci.adSoyad || '')}
          <b>${k.yas} yaş</b>${k.sube ? ' · '+escapeHtml(k.sube) : ''}</span>`).join('')}
      </div>
    </div>` : '';

  /* 2) Takvim şeridi — 12 ay, her ayın kutlama sayısıyla */
  const enKalabalik = Math.max(1, ...Array.from({length:12}, (_,i)=> veri.filter(k=>k.ay===i).length));
  const aylar = Array.from({length:12}, (_,i)=>{
    const sayi = veri.filter(k=>k.ay===i).length;
    const secili = (DGP_GORUNUM==='ay' && DGP_AY===i);
    const yukseklik = Math.round((sayi/enKalabalik)*100);
    return `<button type="button" class="dgp-ay${secili?' secili':''}${i===buAyIndeks?' simdiki':''}"
              onclick="dgpAySec(${i})" title="${escapeHtml(dgpAyAdi(i))} — ${sayi} kutlama">
              <span class="dgp-ay-cubuk"><i style="height:${yukseklik}%"></i></span>
              <span class="dgp-ay-ad">${escapeHtml(dgpAyKisa(i))}</span>
              <span class="dgp-ay-sayi">${sayi}</span>
            </button>`;
  }).join('');

  /* 3) Araç çubuğu: görünüm + arama + düzen + yazdır */
  const arac = `
    <div class="dgp-arac">
      <div class="ayarlar-subnav" style="margin:0;">
        <button type="button" class="ayarlar-subnav-item ${DGP_GORUNUM==='hafta'?'active':''}" onclick="dgpGorunumSec('hafta')">🎉 Bu Hafta (${buHafta.length})</button>
        <button type="button" class="ayarlar-subnav-item ${DGP_GORUNUM==='ay'?'active':''}" onclick="dgpGorunumSec('ay')">📅 ${escapeHtml(dgpAyAdi(DGP_AY))}</button>
        <button type="button" class="ayarlar-subnav-item ${DGP_GORUNUM==='yil'?'active':''}" onclick="dgpGorunumSec('yil')">🗓️ Tüm Yıl (${veri.length})</button>
      </div>
      <input type="search" id="dgpArama" class="dgp-arama" placeholder="Öğrenci, şube veya öğretmen ara…"
             value="${escapeHtml(DGP_ARAMA)}" oninput="dgpAra(this.value)">
      <div class="dgp-arac-sag">
        <div class="dgp-duzen">
          <button type="button" class="${DGP_DUZEN==='kart'?'aktif':''}" onclick="dgpDuzenSec('kart')" title="Kart görünümü">▦</button>
          <button type="button" class="${DGP_DUZEN==='tablo'?'aktif':''}" onclick="dgpDuzenSec('tablo')" title="Tablo görünümü">☰</button>
        </div>
        <button class="btn btn-outline" onclick="dogumGunuYazdir()">🖨️ Yazdır</button>
      </div>
    </div>`;

  /* 4) Seçili görünümün listesi */
  const liste = dgpSecili(veri);
  const baslik = DGP_GORUNUM==='hafta' ? 'Önümüzdeki 7 gün'
               : DGP_GORUNUM==='ay'    ? dgpAyAdi(DGP_AY) + ' ayı'
               :                          'Tüm yıl — ay ay';

  let govde;
  if(!liste.length){
    govde = `<div class="empty-state" style="padding:30px 16px;"><div class="big">📭</div>
      ${DGP_ARAMA ? 'Aramanıza uyan kayıt yok.' : 'Bu görünümde doğum günü yok.'}</div>`;
  } else if(DGP_DUZEN==='tablo' || DGP_GORUNUM==='yil'){
    govde = dgpTabloHTML(liste, DGP_GORUNUM==='yil');
  } else {
    govde = '<div class="dgp-izgara">' + liste.map(dgpKartHTML).join('') + '</div>';
  }

  kutu.innerHTML = bugunSerit
    + `<div class="dgp-takvim">${aylar}</div>`
    + arac
    + `<div class="dgp-baslik">${escapeHtml(baslik)}<span>${liste.length} öğrenci</span></div>`
    + govde
    + (tarihsiz ? `<p class="small" style="margin-top:12px;">${tarihsiz} öğrencinin doğum tarihi kayıtlı değil; panoda görünmezler.</p>` : '');
}

/** Sol menüdeki rozet: bugün doğum günü olan öğrenci sayısı. */
function dogumRozetGuncelle(){
  const rozet = document.getElementById('dogumRozet');
  if(!rozet) return;
  let n = 0;
  try{ n = dgpVeri().filter(k => k.kalan === 0).length; }catch(e){}
  rozet.textContent = n;
  rozet.style.display = n ? '' : 'none';
}

/* ------------------------------ yazdırma ------------------------------ */
function dogumGunuYazdir(){
  const veri = dgpVeri();
  const liste = dgpSecili(veri);
  if(!liste.length){ if(typeof toast === 'function') toast('Yazdırılacak kayıt yok.','err'); return; }

  const baslik = DGP_GORUNUM==='hafta' ? 'Önümüzdeki 7 Gün'
               : DGP_GORUNUM==='ay'    ? dgpAyAdi(DGP_AY) + ' Ayı'
               :                          'Tüm Yıl';
  const hucre = 'border:1px solid #C9C4B4; padding:5px 7px; font-size:11px;';
  const bas   = 'border:1px solid #0B1420; padding:6px 7px; text-align:left; font-size:11px; background:#0B1420; color:#fff;';

  let sonAy = null;
  const satirlar = liste.map(k=>{
    let ek = '';
    if(DGP_GORUNUM==='yil' && k.ay !== sonAy){
      sonAy = k.ay;
      ek = `<tr><td colspan="5" style="${hucre} background:#EFEADA; font-weight:bold;">${escapeHtml(dgpAyAdi(k.ay))}</td></tr>`;
    }
    return ek + `
      <tr>
        <td style="${hucre}">${escapeHtml(k.tarih)}</td>
        <td style="${hucre}"><b>${escapeHtml(k.ogrenci.adSoyad||'')}</b></td>
        <td style="${hucre}">${k.yas}</td>
        <td style="${hucre}">${escapeHtml(k.ogrenci.grup||'')}</td>
        <td style="${hucre}">${escapeHtml(k.sube || '')}${k.ogretmen ? ' — '+escapeHtml(k.ogretmen) : ''}</td>
      </tr>`;
  }).join('');

  const html = `
    <div style="padding:10mm 8mm;">
      <div style="border-bottom:2px solid #0B1420; padding-bottom:8px; margin-bottom:12px;">
        <div style="font-size:16px; font-weight:bold; color:#0B1420;">${escapeHtml(AYAR.kurumAdi||'')}</div>
        <div style="font-size:12px; font-weight:600; margin-top:2px;">Doğum Günü Listesi — ${escapeHtml(baslik)}</div>
        <div style="font-size:11px; color:#64748B; margin-top:2px;">${liste.length} öğrenci · ${new Date().toLocaleDateString('tr-TR')}</div>
      </div>
      <table style="width:100%; border-collapse:collapse;">
        <thead>
          <tr>
            <th style="${bas} width:60px;">Tarih</th>
            <th style="${bas}">Ad Soyad</th>
            <th style="${bas} width:44px;">Yaş</th>
            <th style="${bas} width:60px;">Grup</th>
            <th style="${bas}">Şube</th>
          </tr>
        </thead>
        <tbody>${satirlar}</tbody>
      </table>
    </div>`;

  const alan = document.getElementById('dogumGunuPrintArea');
  if(!alan) return;
  alan.innerHTML = html;
  window.print();
}
