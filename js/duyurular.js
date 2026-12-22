/* ============================================================
   İDAREDEN DUYURULAR (yönetici tarafı)
   ------------------------------------------------------------
   Yöneticinin öğretmen panellerine duyuru göndermesini sağlar.
   Duyuru, öğretmen sınıf listesini açtığında bir kez pencere
   olarak çıkar; sonra öğretmenin "Duyurular" sekmesinde
   tarih–saatiyle arşivlenir.

   Görülme takibi: öğretmen "Okudum" dediğinde şube adı ve saat
   kaydedilir; burada "9/12 şube gördü" olarak gösterilir ve
   görmeyen şubeler tek tek listelenir.

   Veriler public.duyurular ve public.duyuru_okunma
   tablolarındadır (supabase/supabase-yeni-ozellikler.sql).
   Tablolara yalnızca giriş yapmış yönetici erişebilir; öğretmen
   tarafı yalnızca SECURITY DEFINER fonksiyonlarla okur/yazar.
============================================================ */

let DUYURULAR = [];
let DUYURU_OKUNMALAR = {};      // { duyuruId: [{sinif, ogretmenAdi, gorulmeTarihi}] }
let DUYURU_YUKLENIYOR = false;
let DUYURU_KURULUM_HATA = '';
let DUYURU_FORM_ACIK = false;
let DUYURU_DUZENLENEN = null;   // düzenlenen duyurunun id'si (yoksa yeni)
let DUYURU_ACIK_OKUNMA = null;  // görülme dökümü açık olan duyuru id'si
let DUYURU_FORM = { baslik:'', metin:'', duzey:'bilgi', tumSubeler:true, hedefler:[], sonTarih:'' };

/* ------------------------------ yardımcılar ------------------------------ */

/** Öğrenci kayıtlarından şube adlarını çıkarır (Türkçe sıralı). */
function duyuruSubeListesi(){
  try{
    return Array.from(new Set((OGRENCILER || [])
        .filter(o => o.sinif && !o.yedek).map(o => String(o.sinif).trim())))
      .filter(Boolean)
      .sort((a,b)=> a.localeCompare(b, 'tr'));
  }catch(e){ return []; }
}

function duyuruTarihYaz(iso){
  if(!iso) return '';
  const d = new Date(iso);
  if(isNaN(d)) return '';
  const p = n => String(n).padStart(2,'0');
  return `${p(d.getDate())}.${p(d.getMonth()+1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
function duyuruDuzeyAdi(d){
  return d === 'onemli' ? 'ÖNEMLİ' : (d === 'guncelleme' ? 'GÜNCELLEME' : 'BİLGİ');
}

/* ------------------------------ veri ------------------------------ */

async function duyurulariGetir(sessiz){
  const supa = (typeof supaBaglantiAl === 'function') ? supaBaglantiAl() : null;
  if(!supa) return;
  if(!sessiz) DUYURU_YUKLENIYOR = true;
  try{
    const [d, o] = await Promise.all([
      supa.from('duyurular').select('*').order('olusturma_tarihi', { ascending:false }).limit(200),
      supa.from('duyuru_okunma').select('*').order('gorulme_tarihi', { ascending:true }).limit(3000)
    ]);
    if(d.error) throw d.error;
    DUYURULAR = d.data || [];
    DUYURU_OKUNMALAR = {};
    if(!o.error){
      (o.data || []).forEach(r=>{
        (DUYURU_OKUNMALAR[r.duyuru_id] = DUYURU_OKUNMALAR[r.duyuru_id] || []).push({
          sinif: r.sinif || '', ogretmenAdi: r.ogretmen_adi || '', gorulmeTarihi: r.gorulme_tarihi || ''
        });
      });
    }
    DUYURU_KURULUM_HATA = '';
  }catch(e){
    console.error('Duyurular alınamadı:', e);
    DUYURU_KURULUM_HATA = (e && e.message) ? e.message : 'Duyurular alınamadı.';
    DUYURULAR = [];
  }finally{
    DUYURU_YUKLENIYOR = false;
    duyurulariRenderla();
    if(typeof iletiBolumRozetleri === 'function') iletiBolumRozetleri();
  }
}

/* ------------------------------ form ------------------------------ */

function duyuruFormSifirla(){
  DUYURU_FORM = { baslik:'', metin:'', duzey:'bilgi', tumSubeler:true, hedefler:[], sonTarih:'' };
  DUYURU_DUZENLENEN = null;
}
function duyuruFormAc(){
  duyuruFormSifirla();
  DUYURU_FORM_ACIK = true;
  duyurulariRenderla();
}
function duyuruFormKapat(){
  DUYURU_FORM_ACIK = false;
  duyuruFormSifirla();
  duyurulariRenderla();
}
function duyuruDuzenle(id){
  const d = DUYURULAR.find(x=>x.id===id);
  if(!d) return;
  const hedef = Array.isArray(d.hedef_siniflar) ? d.hedef_siniflar : [];
  DUYURU_FORM = {
    baslik: d.baslik || '',
    metin: d.metin || '',
    duzey: d.duzey || 'bilgi',
    tumSubeler: !hedef.length,
    hedefler: hedef.slice(),
    sonTarih: d.son_tarih ? String(d.son_tarih).slice(0,10) : ''
  };
  DUYURU_DUZENLENEN = id;
  DUYURU_FORM_ACIK = true;
  duyurulariRenderla();
}

/* Form alanları yazılırken durum saklanır; render sırasında kaybolmasın. */
function duyuruFormDegisti(alan, deger){
  if(alan === 'tumSubeler') DUYURU_FORM.tumSubeler = !!deger;
  else DUYURU_FORM[alan] = deger;
  if(alan === 'metin'){
    const s = document.getElementById('duyuruSayac');
    if(s) s.textContent = String(deger || '').length + ' / 3000';
  }
}
function duyuruDuzeySec(d){
  DUYURU_FORM.duzey = d;
  document.querySelectorAll('.duyuru-duzey-btn').forEach(b=>{
    b.classList.toggle('active', b.getAttribute('data-duzey') === d);
  });
}
function duyuruTumSubelerDegisti(acik){
  DUYURU_FORM.tumSubeler = !!acik;
  const kutu = document.getElementById('duyuruSubeKutu');
  if(kutu) kutu.style.display = acik ? 'none' : '';
}
function duyuruHedefDegisti(sube, secili){
  const i = DUYURU_FORM.hedefler.indexOf(sube);
  if(secili && i === -1) DUYURU_FORM.hedefler.push(sube);
  if(!secili && i !== -1) DUYURU_FORM.hedefler.splice(i,1);
}

async function duyuruKaydet(){
  const baslik = (document.getElementById('duyuruBaslikGiris') || {}).value || '';
  const metin  = (document.getElementById('duyuruMetinGiris')  || {}).value || '';
  const sonTarih = (document.getElementById('duyuruSonTarih')  || {}).value || '';
  DUYURU_FORM.baslik = baslik; DUYURU_FORM.metin = metin; DUYURU_FORM.sonTarih = sonTarih;

  if(baslik.trim().length < 3) return toast('Duyuru başlığını yazın.', 'err');
  if(metin.trim().length < 5)  return toast('Duyuru metnini yazın.', 'err');
  if(!DUYURU_FORM.tumSubeler && !DUYURU_FORM.hedefler.length)
    return toast('En az bir şube seçin ya da "Tüm şubeler"i işaretleyin.', 'err');

  const supa = supaBaglantiAl();
  if(!supa) return;

  const satir = {
    baslik: baslik.trim(),
    metin: metin.trim(),
    duzey: DUYURU_FORM.duzey || 'bilgi',
    hedef_siniflar: DUYURU_FORM.tumSubeler ? null : DUYURU_FORM.hedefler.slice(),
    /* Gün sonuna kadar geçerli olsun: o gün 23:59'a kadar pencere olarak çıkar. */
    son_tarih: sonTarih ? new Date(sonTarih + 'T23:59:59').toISOString() : null,
    guncelleme_tarihi: new Date().toISOString()
  };

  const btn = document.getElementById('duyuruKaydetBtn');
  if(btn){ btn.disabled = true; btn.textContent = 'Kaydediliyor…'; }
  try{
    if(DUYURU_DUZENLENEN){
      const { error } = await supa.from('duyurular').update(satir).eq('id', DUYURU_DUZENLENEN);
      if(error) throw error;
      toast('Duyuru güncellendi.');
    }else{
      const { error } = await supa.from('duyurular').insert(satir);
      if(error) throw error;
      toast('Duyuru yayınlandı. Öğretmenler panellerini açtığında görecek.');
    }
    if(typeof logKaydet === 'function'){
      logKaydet('Duyuru', (DUYURU_DUZENLENEN ? 'Güncellendi: ' : 'Yayınlandı: ') + satir.baslik);
    }
    DUYURU_FORM_ACIK = false;
    duyuruFormSifirla();
    duyurulariGetir(true);
  }catch(e){
    console.error(e);
    toast('Kaydedilemedi: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
    if(btn){ btn.disabled = false; btn.textContent = 'Duyuruyu Yayınla'; }
  }
}

async function duyuruYayinDegistir(id){
  const d = DUYURULAR.find(x=>x.id===id);
  if(!d) return;
  const supa = supaBaglantiAl();
  if(!supa) return;
  try{
    const { error } = await supa.from('duyurular')
      .update({ yayinda: !d.yayinda, guncelleme_tarihi: new Date().toISOString() })
      .eq('id', id);
    if(error) throw error;
    d.yayinda = !d.yayinda;
    duyurulariRenderla();
    toast(d.yayinda ? 'Duyuru yeniden yayında.' : 'Duyuru yayından kaldırıldı.');
  }catch(e){
    console.error(e);
    toast('İşlem yapılamadı: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
  }
}

async function duyuruSil(id){
  const d = DUYURULAR.find(x=>x.id===id);
  if(!d) return;
  if(!confirm('"' + (d.baslik||'') + '" başlıklı duyuru kalıcı olarak silinecek. '
    + 'Öğretmenlerin arşivinden de kalkar. Bu işlem geri alınamaz.\n\nSilinsin mi?')) return;
  const supa = supaBaglantiAl();
  if(!supa) return;
  try{
    const { error } = await supa.from('duyurular').delete().eq('id', id);
    if(error) throw error;
    DUYURULAR = DUYURULAR.filter(x=>x.id!==id);
    duyurulariRenderla();
    toast('Duyuru silindi.');
    if(typeof logKaydet === 'function') logKaydet('Duyuru', 'Silindi: ' + (d.baslik||''));
  }catch(e){
    console.error(e);
    toast('Silinemedi: ' + ((e && e.message) || 'bağlantı hatası'), 'err');
  }
}

function duyuruOkunmaAc(id){
  DUYURU_ACIK_OKUNMA = (DUYURU_ACIK_OKUNMA === id) ? null : id;
  duyurulariRenderla();
}

/* ------------------------------ görünüm ------------------------------ */

function duyuruFormHTML(){
  const subeler = duyuruSubeListesi();
  const f = DUYURU_FORM;
  const duzeyBtn = (id, etiket) => `
    <button type="button" class="ayarlar-subnav-item duyuru-duzey-btn ${f.duzey===id?'active':''}"
            data-duzey="${id}" onclick="duyuruDuzeySec('${id}')">${etiket}</button>`;

  return `
    <div class="duyuru-form">
      <h3 style="margin:0 0 12px;">${DUYURU_DUZENLENEN ? 'Duyuruyu Düzenle' : 'Yeni Duyuru'}</h3>

      <label class="duyuru-etiket" for="duyuruBaslikGiris">Başlık</label>
      <input type="text" id="duyuruBaslikGiris" maxlength="120" value="${escapeHtml(f.baslik)}"
             placeholder="Örn. Sisteme yeni özellik eklendi">

      <label class="duyuru-etiket" for="duyuruMetinGiris">Duyuru metni</label>
      <textarea id="duyuruMetinGiris" rows="5" maxlength="3000"
                oninput="duyuruFormDegisti('metin', this.value)"
                placeholder="Öğretmenlerin ekranında görünecek metni yazın…">${escapeHtml(f.metin)}</textarea>
      <div class="duyuru-sayac" id="duyuruSayac">${f.metin.length} / 3000</div>

      <label class="duyuru-etiket">Önem düzeyi</label>
      <div class="ayarlar-subnav no-print" style="margin-bottom:4px;">
        ${duzeyBtn('bilgi','ℹ️ Bilgi')}${duzeyBtn('guncelleme','✨ Güncelleme')}${duzeyBtn('onemli','❗ Önemli')}
      </div>

      <label class="duyuru-etiket">Kimlere gidecek?</label>
      <label class="duyuru-onay">
        <input type="checkbox" ${f.tumSubeler?'checked':''}
               onchange="duyuruTumSubelerDegisti(this.checked)"> Tüm şubeler
      </label>
      <div id="duyuruSubeKutu" class="duyuru-sube-kutu" style="${f.tumSubeler?'display:none;':''}">
        ${subeler.length
          ? subeler.map(s=>`
              <label class="duyuru-sube">
                <input type="checkbox" ${f.hedefler.includes(s)?'checked':''}
                       onchange="duyuruHedefDegisti('${escapeHtml(s)}', this.checked)"> ${escapeHtml(s)}
              </label>`).join('')
          : '<span class="small">Henüz şube tanımlı değil. Önce öğrencilere şube atayın.</span>'}
      </div>

      <label class="duyuru-etiket" for="duyuruSonTarih">Son geçerlilik tarihi (isteğe bağlı)</label>
      <input type="date" id="duyuruSonTarih" value="${escapeHtml(f.sonTarih)}">
      <div class="small" style="margin-top:6px;">Bu tarihten sonra duyuru pencere olarak çıkmaz;
        öğretmenin arşivinde kalır. Boş bırakırsanız süresiz geçerlidir.</div>

      <div class="duyuru-form-islem">
        <button class="btn btn-gold" id="duyuruKaydetBtn" onclick="duyuruKaydet()">
          ${DUYURU_DUZENLENEN ? 'Değişiklikleri Kaydet' : 'Duyuruyu Yayınla'}</button>
        <button class="btn btn-outline" onclick="duyuruFormKapat()">Vazgeç</button>
      </div>
    </div>`;
}

function duyurulariRenderla(){
  const kutu = document.getElementById('duyuruIcerik');
  if(!kutu) return;

  const subeler = duyuruSubeListesi();

  const arac = `
    <div class="ileti-arac">
      <span class="small" style="flex:1; font-weight:600;">
        ${DUYURULAR.length
          ? (DUYURULAR.filter(x=>x.yayinda).length + ' duyuru yayında · '
             + DUYURULAR.filter(x=>!x.yayinda).length + ' duyuru yayında değil')
          : 'Henüz duyuru yok.'}</span>
      <div class="ileti-arac-btn">
        <button class="btn btn-outline" style="padding:6px 12px; font-size:12px;"
                onclick="duyurulariGetir(false)">🔄 Yenile</button>
        ${DUYURU_FORM_ACIK ? '' : `<button class="btn btn-gold" style="padding:6px 12px; font-size:12px;"
                onclick="duyuruFormAc()">✏️ Yeni Duyuru</button>`}
      </div>
    </div>`;

  const kurulum = DUYURU_KURULUM_HATA ? `
    <div class="msg msg-err" style="margin-bottom:12px;">
      <b>Duyuru sistemi veritabanında kurulu değil.</b><br>
      Supabase panelinde SQL Editor'ı açıp depodaki
      <b>supabase/supabase-yeni-ozellikler.sql</b> dosyasını çalıştırın.
      Sunucu mesajı: ${escapeHtml(DUYURU_KURULUM_HATA)}
    </div>` : '';

  const form = DUYURU_FORM_ACIK ? duyuruFormHTML() : '';

  if(DUYURU_YUKLENIYOR && !DUYURULAR.length){
    kutu.innerHTML = arac + kurulum + form
      + '<p class="small" style="font-weight:600;">Duyurular yükleniyor…</p>';
    return;
  }

  if(!DUYURULAR.length){
    kutu.innerHTML = arac + kurulum + form + (DUYURU_KURULUM_HATA ? '' : `
      <div class="empty-state" style="padding:34px 16px;">
        <div class="big">📢</div>
        Henüz duyuru yayınlamadınız.
        <div class="small" style="margin-top:6px;">“Yeni Duyuru” ile sistem güncellemelerini,
          toplantı çağrılarını ya da hatırlatmaları öğretmenlere iletebilirsiniz.</div>
      </div>`);
    return;
  }

  const kartlar = DUYURULAR.map(d=>{
    const hedef = (Array.isArray(d.hedef_siniflar) && d.hedef_siniflar.length)
      ? d.hedef_siniflar : subeler;
    const gorenler = DUYURU_OKUNMALAR[d.id] || [];
    const gorenAd = gorenler.map(g=>g.sinif);
    const gormeyenler = hedef.filter(s=>gorenAd.indexOf(s) === -1);
    const acik = DUYURU_ACIK_OKUNMA === d.id;
    const duzey = d.duzey || 'bilgi';

    return `
      <div class="duyuru-kart duzey-${escapeHtml(duzey)}${d.yayinda ? '' : ' kapali'}">
        <div class="duyuru-bas">
          <span class="duyuru-rozet r-${escapeHtml(duzey)}">${duyuruDuzeyAdi(duzey)}</span>
          <span class="duyuru-baslik">${escapeHtml(d.baslik || '')}</span>
          ${d.yayinda ? '' : '<span class="pill">YAYINDA DEĞİL</span>'}
          <span class="ileti-tarih">${escapeHtml(duyuruTarihYaz(d.olusturma_tarihi))}</span>
        </div>
        <p class="ileti-metin">${escapeHtml(d.metin || '')}</p>
        <div class="duyuru-bilgi">
          <span>🎯 ${hedef === subeler && !(d.hedef_siniflar||[]).length
            ? 'Tüm şubeler' : escapeHtml(hedef.join(', '))}</span>
          ${d.son_tarih ? `<span>⏳ ${escapeHtml(duyuruTarihYaz(d.son_tarih).slice(0,10))} tarihine kadar</span>` : ''}
        </div>
        <button class="duyuru-okunma ${gormeyenler.length ? '' : 'tamam'}"
                onclick="duyuruOkunmaAc('${escapeHtml(d.id)}')">
          👁 ${gorenler.length}/${hedef.length} şube gördü
          <span style="margin-left:auto; font-size:10px;">${acik ? '▲' : '▼'}</span>
        </button>
        ${acik ? `
          <div class="duyuru-okunma-kutu">
            ${gorenler.length
              ? gorenler.map(g=>`
                  <div class="duyuru-okunma-satir">
                    <b>${escapeHtml(g.sinif)}</b>
                    <span class="small">${escapeHtml(g.ogretmenAdi || '')}</span>
                    <span class="ileti-tarih">${escapeHtml(duyuruTarihYaz(g.gorulmeTarihi))}</span>
                  </div>`).join('')
              : '<span class="small">Henüz kimse görmedi.</span>'}
            ${gormeyenler.length
              ? `<div class="duyuru-gormeyen">Görmeyenler: ${escapeHtml(gormeyenler.join(', '))}</div>`
              : ''}
          </div>` : ''}
        <div class="ileti-islem">
          <button class="btn btn-outline" style="padding:5px 10px; font-size:12px;"
                  onclick="duyuruDuzenle('${escapeHtml(d.id)}')">✏️ Düzenle</button>
          <button class="btn btn-outline" style="padding:5px 10px; font-size:12px;"
                  onclick="duyuruYayinDegistir('${escapeHtml(d.id)}')">
            ${d.yayinda ? 'Yayından Kaldır' : 'Yeniden Yayınla'}</button>
          <button class="btn btn-outline ileti-sil-btn" style="padding:5px 10px; font-size:12px;"
                  onclick="duyuruSil('${escapeHtml(d.id)}')">Sil</button>
        </div>
      </div>`;
  }).join('');

  kutu.innerHTML = arac + kurulum + form + '<div class="ileti-liste">' + kartlar + '</div>';
}
