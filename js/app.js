/* ============================================================
   APP — Uygulama başlangıcı ve Ayarlar sayfası eylemleri
   Ses motoru, toast, navigasyon ve DOM yardımcıları artık js/ui.js ve
   js/helpers.js içindedir. Bu dosya yalnızca (a) Ayarlar sayfasındaki
   kullanıcı eylemlerini (kurum bilgisi/şifre/dışa-içe aktar/tüm veriyi
   sil), (b) işlem geçmişi (log) görünümünü ve (c) uygulama başlangıç
   (bootstrap) kodunu içerir.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/* ============================================================
   AYARLAR
============================================================ */
/** Kurum adı/logosu ayarlarını kaydeder, ilgili başlıkları günceller ve işlemi loglar. */
function kurumKaydet(){
  AYAR.kurumAdi = document.getElementById('ayar_kurumadi').value.trim() || 'Öğrenci Kayıt Sistemi';
  const sabahEl = document.getElementById('ayar_kontenjanSabah');
  const ogleEl = document.getElementById('ayar_kontenjanOgle');
  AYAR.kontenjanSabah = sabahEl ? (parseInt(sabahEl.value, 10) || 0) : (AYAR.kontenjanSabah||0);
  AYAR.kontenjanOgle = ogleEl ? (parseInt(ogleEl.value, 10) || 0) : (AYAR.kontenjanOgle||0);
  const dortYasEl = document.getElementById('ayar_kontenjanDortYas');
  AYAR.kontenjanDortYas = dortYasEl ? (parseInt(dortYasEl.value, 10) || 0) : (AYAR.kontenjanDortYas||0);
  const adresEl = document.getElementById('ayar_adres');
  const telefonEl = document.getElementById('ayar_telefon');
  const veliMesajiEl = document.getElementById('ayar_veliMesaji');
  const egitimYiliEl = document.getElementById('ayar_egitimYili');
  const okulBaslamaEl = document.getElementById('ayar_okulBaslama');
  if(adresEl) AYAR.adres = adresEl.value.trim();
  if(telefonEl) AYAR.telefon = telefonEl.value.trim();
  if(veliMesajiEl) AYAR.veliMesaji = veliMesajiEl.value.trim();
  if(egitimYiliEl) AYAR.egitimYili = egitimYiliEl.value.trim();
  if(okulBaslamaEl) AYAR.okulBaslamaTarihi = okulBaslamaEl.value;
  ayarlariKaydet(AYAR);
  document.getElementById('topKurumAdi').textContent = AYAR.kurumAdi;
  document.getElementById('loginKurumAdi').textContent = AYAR.kurumAdi;
  const lva1 = document.getElementById('loginVisualKurumAdi'); if(lva1) lva1.textContent = AYAR.kurumAdi;
  topAltBaslikGuncelle();
  logKaydet('Ayarlar değiştirildi', 'Kurum bilgileri güncellendi (Kurum Adı: '+AYAR.kurumAdi+', Sabah Kontenjanı: '+(AYAR.kontenjanSabah||'sınırsız')+', Öğle Kontenjanı: '+(AYAR.kontenjanOgle||'sınırsız')+', Okul Başlama Tarihi: '+(AYAR.okulBaslamaTarihi||'belirtilmemiş')+')');
  if(typeof istatistikRenderla === 'function' && document.getElementById('page-istatistik').classList.contains('active')) istatistikRenderla();
  ayarMesaj('Kurum bilgileri kaydedildi.','ok');
  toast('Ayarlar güncellendi.');
}

/** Yönetici ve Kullanıcı rollerinin giriş şifrelerini kaydeder ve işlemi loglar (şifre değerleri asla loglanmaz).
    Bulut senkronizasyonu aktifse, oturum sahibinin KENDİ rolüne ait şifre buluttaki gerçek Supabase Auth
    hesabına da yansıtılır — Supabase güvenlik nedeniyle bir hesabın yalnızca kendi şifresini değiştirmesine
    izin verdiği için, DİĞER rolün bulut şifresi buradan değiştirilemez; bunun için Supabase panelinden
    ilgili kullanıcının şifresi elle güncellenmelidir. */
async function sifreKaydet(){
  const py = document.getElementById('ayar_sifreYonetici').value;
  const pk = document.getElementById('ayar_sifreKullanici').value;
  const suAnkiRol = typeof aktifRol === 'function' ? aktifRol() : null;
  if(py) AYAR.sifreYonetici = py;
  if(pk) AYAR.sifreKullanici = pk;
  ayarlariKaydet(AYAR);
  document.getElementById('ayar_sifreYonetici').value=''; document.getElementById('ayar_sifreKullanici').value='';
  logKaydet('Ayarlar değiştirildi', 'Giriş şifreleri güncellendi.');
  ayarMesaj('Şifreler güncellendi.','ok');

  if(typeof supabaseAktifMi === 'function' && supabaseAktifMi()){
    const kendiYeniSifre = suAnkiRol==='Yönetici' ? py : (suAnkiRol==='Kullanıcı' ? pk : '');
    if(kendiYeniSifre && typeof supabaseSifreGuncelle === 'function'){
      const sonuc = await supabaseSifreGuncelle(kendiYeniSifre);
      if(!sonuc.basarili && !sonuc.yapilandirilmadi){
        toast('Yerel şifre kaydedildi, ancak bulut hesabı güncellenemedi: '+sonuc.hata, 'err');
      }
    }
    const digerRolDegisti = suAnkiRol==='Yönetici' ? !!pk : (suAnkiRol==='Kullanıcı' ? !!py : (py||pk));
    if(digerRolDegisti){
      toast('Not: Diğer rolün bulut şifresini buradan değiştiremezsiniz — Supabase panelinden Authentication > Users bölümünde ilgili kullanıcının şifresini elle güncelleyin, yoksa o rol bulutla girişte eski şifreyi kullanmaya devam eder.');
    }
  }
}

/* ============================================================
   TAM SİSTEM YEDEĞİ — DIŞA / İÇE AKTARIM
   Eski dışa aktarım yalnızca ayarları, öğrencileri ve silinen kayıtları
   alıyordu; öğrenci fotoğrafları (IndexedDB), şube kurası sonucu, kura
   kısıtlamaları, şube öğretmenleri ve işlem geçmişi dosyaya hiç girmiyordu.
   Aşağıdaki fonksiyonlar uygulamanın TÜM kalıcı verisini tek bir .json
   dosyasında toplar ve aynı dosyadan eksiksiz geri yükler.
============================================================ */
const YEDEK_BICIMI = 'oks-tam-yedek';
const YEDEK_BICIM_SURUMU = 1;

/* Yedekten geri yükleme sürerken true olur. js/supabase-sync.js içindeki
   buluttan indirme (pull) fonksiyonu bu bayrağı kontrol eder ve bayrak
   açıkken HİÇBİR indirme yapmaz. Aksi hâlde şu ölümcül sıra oluşuyordu:
   yedek yerele yazılır → dosya seçme/onay penceresi kapanınca pencere
   "focus" olayı tetiklenir → buluttan (boş) veri indirilip yeni geri
   yüklenen kayıtların üzerine yazılır → 500 ms sonraki otomatik gönderim
   bu boş hâli buluta da yazar. Sonuç: yedek yüklenmiş görünür ama hiçbir
   şey geri gelmez. */
let YEDEK_GERI_YUKLENIYOR = false;

/**
 * Öğrenci fotoğraflarının tamamını toplar. Fotoğraflar localStorage'da değil,
 * IndexedDB'de 'foto_<id>_<alan>' anahtarlarıyla tutulur; bu yüzden silinmiş
 * kayıtların (geri alınabilir arşiv) fotoğrafları da buradan gelir. IndexedDB
 * kullanılamıyorsa bellekteki öğrenci nesnelerinden toplanır.
 */
async function fotograflariTopla(){
  const fotograflar = {};
  if(typeof IDB_STORAGE !== 'undefined' && IDB_STORAGE.desteklerMi()){
    try{ Object.assign(fotograflar, await IDB_STORAGE.onekeGoreOku('foto_')); }catch(e){}
  }
  // Yedek plan / tamamlayıcı: bellekteki kayıtlarda olup IndexedDB'den okunamayanlar
  OGRENCILER.forEach(o=>{
    if(o.kimlikFoto && !fotograflar['foto_'+o.id+'_kimlik']) fotograflar['foto_'+o.id+'_kimlik'] = o.kimlikFoto;
    if(o.profilFoto && !fotograflar['foto_'+o.id+'_profil']) fotograflar['foto_'+o.id+'_profil'] = o.profilFoto;
  });
  return fotograflar;
}

/** Öğrenci listesinin fotoğrafsız kopyası (fotoğraflar yedekte ayrı bölümde tutulur, iki kez yazılmasın). */
function ogrencileriFotografsizKopyala(liste){
  return (liste||[]).map(o=>{
    const kopya = Object.assign({}, o);
    delete kopya.kimlikFoto;
    delete kopya.profilFoto;
    return kopya;
  });
}

/** Uygulamanın tüm kalıcı verisini tek bir nesnede toplar. */
async function sistemYedegiOlustur(){
  let kura = null;
  try{ kura = JSON.parse(STORAGE.getItem(LS_KEY_KURA)); }catch(e){}
  return {
    bicim: YEDEK_BICIMI,
    bicimSurumu: YEDEK_BICIM_SURUMU,
    uygulamaSurumu: (typeof APP_VERSION !== 'undefined' ? APP_VERSION : ''),
    veriSurumu: (typeof DATABASE_VERSION !== 'undefined' ? DATABASE_VERSION : 1),
    olusturmaTarihi: new Date().toISOString(),
    kurumAdi: AYAR.kurumAdi || '',
    ayar: AYAR,                                  // kurum bilgileri, logo, kurum fotoğrafı, QR, kontenjanlar, şifreler
    ogrenciler: ogrencileriFotografsizKopyala(OGRENCILER),
    silinen: (typeof silinenleriYukle === 'function' ? silinenleriYukle() : []),
    fotograflar: await fotograflariTopla(),      // kimlik + profil fotoğrafları (silinmiş kayıtlar dahil)
    kura: kura,                                  // sabah/öğle/4 yaş şube kura sonuçları
    kuraKisit: (typeof kuraKisitYukle === 'function' ? kuraKisitYukle() : null),        // birlikte/ayrı/ata/hariç
    kuraOgretmen: (typeof kuraOgretmenYukle === 'function' ? kuraOgretmenYukle() : null), // şube başına öğretmen adları
    log: (typeof logListele === 'function' ? logListele() : [])                          // işlem geçmişi
  };
}

/** Yedeğin içeriğini "3 ayar · 128 öğrenci · 96 fotoğraf…" biçiminde özetler. */
function sistemYedegiOzeti(veri){
  const p = [];
  p.push((veri.ogrenciler||[]).length+' öğrenci');
  const fotoSayisi = Object.keys(veri.fotograflar||{}).length;
  if(fotoSayisi) p.push(fotoSayisi+' fotoğraf');
  if((veri.silinen||[]).length) p.push((veri.silinen||[]).length+' silinen kayıt');
  const k = veri.kura || {};
  const subeSayisi = (k.sabahSubeleri||[]).length + (k.ogleSubeleri||[]).length + (k.dortYasSubeleri||[]).length;
  if(subeSayisi) p.push(subeSayisi+' şube kurası');
  const kk = veri.kuraKisit || {};
  const kisitSayisi = (kk.birlikte||[]).length + (kk.ayri||[]).length + (kk.ata||[]).length + (kk.haric||[]).length;
  if(kisitSayisi) p.push(kisitSayisi+' kura kısıtlaması');
  if((veri.log||[]).length) p.push((veri.log||[]).length+' işlem kaydı');
  return p.join(' · ');
}

/** Tüm sistemi tek bir .json dosyası olarak indirir. */
async function veriDisaAktar(){
  try{
    toast('Yedek hazırlanıyor, fotoğraflar okunuyor…');
    const veri = await sistemYedegiOlustur();
    const metin = JSON.stringify(veri, null, 2);
    const blob = new Blob([metin], {type:'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const kurum = (AYAR.kurumAdi||'ogrenci_kayit').toLocaleLowerCase('tr-TR').replace(/[^a-z0-9ğüşıöç]+/gi,'_').replace(/^_+|_+$/g,'').slice(0,40);
    a.href = url;
    a.download = kurum+'_tam_yedek_'+new Date().toISOString().slice(0,10)+'.json';
    a.click();
    URL.revokeObjectURL(url);
    const mb = (metin.length/1024/1024).toFixed(2);
    logKaydet('Tam sistem yedeği alındı', sistemYedegiOzeti(veri)+' — '+mb+' MB');
    toast('Tam yedek indirildi ('+mb+' MB): '+sistemYedegiOzeti(veri));
  }catch(e){
    hataYonet(e, 'Yedek oluşturulamadı');
  }
}

/** Yedekteki fotoğrafları IndexedDB'ye yazar ve bellekteki öğrenci nesnelerine ekler. */
function fotograflariGeriYukle(fotograflar){
  if(!fotograflar) return;
  Object.keys(fotograflar).forEach(anahtar=>{
    const deger = fotograflar[anahtar];
    if(!deger) return;
    idbYaz(anahtar, deger);
    // 'foto_<id>_<alan>' → bellekteki kayda da uygula
    const ayrac = anahtar.lastIndexOf('_');
    const id = anahtar.slice(5, ayrac);
    const alan = anahtar.slice(ayrac+1);
    const o = OGRENCILER.find(x=>x.id===id);
    if(!o) return;
    if(alan==='kimlik') o.kimlikFoto = deger;
    if(alan==='profil') o.profilFoto = deger;
  });
}

/** Bir yedek nesnesindeki TÜM bölümleri uygular (tam geri yükleme). */
function sistemYedegiUygula(veri){
  const tamYedek = veri && veri.bicim === YEDEK_BICIMI;

  if(veri.ayar){ AYAR = veri.ayar; ayarlariKaydet(AYAR); }
  if(veri.ogrenciler){
    OGRENCILER = veri.ogrenciler.map(o=>Object.assign({kimlikFoto:'', profilFoto:''}, o));
    ogrencileriKaydet(OGRENCILER);
  }

  if(tamYedek){
    fotograflariGeriYukle(veri.fotograflar);
    if(veri.kura) kuraKaydet(veri.kura); else if(typeof kuraTemizleKaydet === 'function') kuraTemizleKaydet();
    if(veri.kuraKisit && typeof kuraKisitKaydet === 'function') kuraKisitKaydet(veri.kuraKisit);
    if(veri.kuraOgretmen && typeof kuraOgretmenKaydet === 'function') kuraOgretmenKaydet(veri.kuraOgretmen);
    if(veri.log && typeof logListesiniKaydet === 'function') logListesiniKaydet(veri.log);
  } else {
    /* Eski biçimli dosya (yalnızca ayar/öğrenci/silinen): fotoğraflar öğrenci
       kayıtlarının içinde geliyordu; oldukları gibi IndexedDB'ye taşınır. */
    OGRENCILER.forEach(o=>{
      if(o.kimlikFoto) fotografGuncelle(o.id, 'kimlik', o.kimlikFoto);
      if(o.profilFoto) fotografGuncelle(o.id, 'profil', o.profilFoto);
    });
  }

  if(veri.silinen) silinenleriKaydet(veri.silinen);

  girisSonrasiHazirla();
  if(typeof kuraGorunumuYenile === 'function') kuraGorunumuYenile();
  if(typeof kuraKisitSayfasiHazirla === 'function') kuraKisitSayfasiHazirla();
  if(typeof depolamaKullanimiGuncelle === 'function') depolamaKullanimiGuncelle();
  return tamYedek;
}

/** Seçilen .json yedeğini okur, içeriğini özetleyip onay ister ve uygular. */
function veriIceAktar(input){
  const file = input.files[0];
  if(!file) return;
  const reader = new FileReader();
  reader.onload = async function(e){
    let veri;
    try{ veri = JSON.parse(e.target.result); }
    catch(err){ toast('Dosya okunamadı: geçerli bir JSON yedeği değil.','err'); input.value=''; return; }
    if(!veri || (!veri.ogrenciler && !veri.ayar)){
      toast('Dosya bu uygulamanın yedeğine benzemiyor.','err'); input.value=''; return;
    }
    const tamYedek = veri.bicim === YEDEK_BICIMI;
    const ozet = tamYedek
      ? sistemYedegiOzeti(veri)
      : ((veri.ogrenciler||[]).length+' öğrenci (eski biçimli yedek — kura, kısıtlamalar ve işlem geçmişi içermiyor)');
    const tarih = veri.olusturmaTarihi ? ' ('+formatTarih(veri.olusturmaTarihi)+')' : '';
    if(!confirm('Bu yedek yüklenecek'+tarih+':\n\n'+ozet+'\n\nMEVCUT TÜM VERİLERİNİZİN ÜZERİNE YAZILACAK. Devam edilsin mi?')){
      input.value=''; return;
    }

    const bulutVar = (typeof supabaseAktifMi === 'function') && supabaseAktifMi();

    /* Geri yükleme boyunca buluttan indirme tamamen durdurulur: hem bayrak
       konur (devam eden bir çağrı varsa o da kendini iptal eder) hem de
       periyodik yoklama ve "pencere odaklanınca kontrol et" dinleyicisi
       kapatılır. Aksi hâlde bulut, yeni yüklenen verinin üzerine yazar. */
    YEDEK_GERI_YUKLENIYOR = true;
    if(bulutVar && typeof supabaseSenkronDurdur === 'function') supabaseSenkronDurdur();

    try{
      sistemYedegiUygula(veri);
      logKaydet('Yedekten geri yüklendi', (tamYedek ? 'Tam sistem yedeği' : 'Eski biçimli yedek')+' — '+ozet);
      toast('Yedek bu cihaza geri yüklendi: '+ozet);
    }catch(err){
      YEDEK_GERI_YUKLENIYOR = false;
      if(bulutVar && typeof senkronDinlemeyeBasla === 'function') senkronDinlemeyeBasla();
      hataYonet(err, 'Yedek geri yüklenemedi');
      input.value='';
      return;
    }

    /* Yerel geri yükleme bitti. Şimdi bu hâli buluta YAZIYORUZ; böylece bulut
       da güncellenir ve bir sonraki indirme yedeği silmez. Gönderim başarısız
       olursa senkronizasyon KAPALI bırakılır — veri, kullanıcı sorunu çözene
       kadar bu cihazda güvende kalır. */
    if(bulutVar && typeof supabaseTumVeriyiGonder === 'function'){
      toast('Bulut güncelleniyor, lütfen bekleyin…');
      let gonderildi = false;
      try{ gonderildi = await supabaseTumVeriyiGonder(); }catch(err){ console.error(err); }
      YEDEK_GERI_YUKLENIYOR = false;
      if(gonderildi){
        if(typeof senkronDinlemeyeBasla === 'function') senkronDinlemeyeBasla();
        logKaydet('Yedek buluta yazıldı', ozet);
        toast('Geri yükleme tamamlandı ve buluta yazıldı: '+ozet);
      }else{
        alert('Veriler bu cihaza geri yüklendi ANCAK buluta yazılamadı.\n\n'
          + 'Bulut senkronizasyonu şimdilik KAPALI tutuldu; verileriniz bu tarayıcıda duruyor.\n'
          + 'Sayfayı YENİLEMEYİN. Önce internet bağlantınızı kontrol edip Ayarlar > '
          + '"Şimdi Senkronize Et" düğmesine basın. Başarılı olursa her şey normale döner.');
        toast('Buluta yazılamadı — senkronizasyon kapalı tutuldu, sayfayı yenilemeyin.','err');
      }
    }else{
      YEDEK_GERI_YUKLENIYOR = false;
    }

    input.value='';
  };
  reader.readAsText(file);
}

/** Tüm öğrenci/silinen/kura verilerini kalıcı olarak sıfırlar (çift onaylıdır, geri alınamaz). */
function tumVeriSil(){
  if(!yetkiVarMi('ayarlar')){ toast('Bu işlem için Yönetici yetkisi gereklidir.','err'); return; }
  if(!confirm('TÜM veriler kalıcı olarak silinecek. Emin misiniz?')) return;
  if(!confirm('Bu işlem geri alınamaz. Yine de devam edilsin mi?')) return;
  OGRENCILER = [];
  ogrencileriKaydet(OGRENCILER);
  if(typeof IDB_STORAGE !== 'undefined') IDB_STORAGE.onekeGoreTemizle('foto_');
  silinenleriKaydet([]);
  kuraTemizleKaydet();
  // Kura kısıtlama listeleri artık var olmayan öğrencileri gösterecekti; onlar da sıfırlanır.
  if(typeof kuraKisitKaydet === 'function') kuraKisitKaydet({birlikte:[], ayri:[], ata:[], haric:[]});
  if(typeof kuraKisitGruplarRenderla === 'function') kuraKisitGruplarRenderla();
  if(typeof kuraAtaListeleriRenderla === 'function') kuraAtaListeleriRenderla();
  // Şube kuraları da temizlenir
  elBosalt(document.getElementById('kuraSonuc'));
  elBosalt(document.getElementById('kuraPrintArea'));
  document.getElementById('kuraYazdirBtn').style.display = 'none';
  document.getElementById('kuraTemizleBtn').style.display = 'none';
  document.getElementById('kuraOzetGosterBtn').style.display = 'none';
  document.getElementById('kura_sabah').value = 2;
  document.getElementById('kura_ogle').value = 2;
  kuraBilgiGuncelle();
  logKaydet('Tüm veriler sıfırlandı', 'Öğrenci kayıtları, silinen kayıtlar ve kura sonuçları kullanıcı tarafından tamamen temizlendi.');
  toast('Tüm öğrenci verileri ve şube kuraları sıfırlandı.');
  panelRenderla(); listeRenderla(); silinenlerRenderla();
  depolamaKullanimiGuncelle();
}

/**
 * Bu sürümden ÖNCE yüklenmiş logo/QR görselleri JPEG olarak kaydedilmişti
 * (şeffaflık desteklemez, baskıda arka planı siyah çıkarır — bkz. js/students.js
 * resimSikistir). Bu fonksiyon, halihazırda kayıtlı bir logo/QR varsa ve PNG
 * formatında OLMADIĞINI tespit ederse Ayarlar sayfasında bir uyarı gösterir;
 * çözüm basitçe görseli aynı düğmeyle tekrar yüklemektir (yeni yüklemeler
 * artık her zaman PNG olarak saklanır ve şeffaflığı korur).
 */
function eskiFormatLogoUyarisiGoster(){
  const logoUyari = document.getElementById('logoEskiFormatUyari');
  const qrUyari = document.getElementById('qrEskiFormatUyari');
  if(logoUyari) logoUyari.style.display = (AYAR.logo && !AYAR.logo.startsWith('data:image/png')) ? '' : 'none';
  if(qrUyari) qrUyari.style.display = (AYAR.sosyalQR && !AYAR.sosyalQR.startsWith('data:image/png')) ? '' : 'none';
}

/**
 * Bu uygulamanın kullandığı localStorage anahtarlarının (ayarlar, öğrenciler,
 * silinenler, kura, log, otomatik yedek) toplam yaklaşık boyutunu hesaplayıp
 * Ayarlar → Veri Yönetimi kartında gösterir. Tarayıcılar genelde site başına
 * ~5-10 MB ile sınırlıdır; bu, "depolama alanı doldu" hatası gelmeden ÖNCE
 * kullanıcıyı bilgilendirmek için eklenmiştir.
 */
function depolamaKullanimiGuncelle(){
  const aciklamaEl = document.getElementById('depolamaAciklama');
  if(aciklamaEl){
    const bulutAktif = typeof supabaseAktifMi === 'function' && supabaseAktifMi();
    aciklamaEl.textContent = bulutAktif
      ? 'Öğrenci fotoğrafları bu tarayıcının IndexedDB\'sinde (çok daha yüksek kotalı, ayrı bir depoda) tutulur; aşağıdaki oran yalnızca metin verilerini (kayıtlar, ayarlar, işlem geçmişi) kapsar. Bulut senkronizasyonu AKTİF: her kayıt otomatik olarak Supabase\'e de yedekleniyor, bu yüzden bu oran bir veri kaybı riski oluşturmaz.'
      : 'Öğrenci fotoğrafları bu tarayıcının IndexedDB\'sinde (çok daha yüksek kotalı, ayrı bir depoda) tutulur; aşağıdaki oran yalnızca metin verilerini (kayıtlar, ayarlar, işlem geçmişi) kapsar ve genellikle çok düşük kalır. Bulut senkronizasyonu yapılandırılmadığından tüm veriler yalnızca bu tarayıcıda saklanıyor.';
  }
  const el = document.getElementById('depolamaKullanimi');
  if(!el) return;
  try{
    const anahtarlar = [LS_KEY_SET, LS_KEY_STU, LS_KEY_DEL, LS_KEY_KURA, LS_KEY_LOG, LS_KEY_YEDEK];
    let toplamKarakter = 0;
    anahtarlar.forEach(k=>{
      const deger = STORAGE.getItem(k);
      if(deger) toplamKarakter += deger.length;
    });
    // localStorage UTF-16 karakter olarak tutar; kabaca 2 bayt/karakter ile tahmin edilir.
    const yaklasikMB = (toplamKarakter * 2) / (1024*1024);
    const yuzde = Math.min(100, Math.round((yaklasikMB/5)*100)); // en kısıtlayıcı yaygın sınır olan 5MB baz alınır
    let renk = 'var(--muted)';
    let uyari = '';
    if(yuzde >= 90){ renk = '#B3382C'; uyari = ' ⚠️ Depolama alanı dolmak üzere — yedek alıp eski kayıtları temizlemeyi düşünün.'; }
    else if(yuzde >= 70){ renk = '#C08A1E'; uyari = ' Depolama alanının önemli bir kısmı dolu.'; }
    el.style.color = renk;
    el.textContent = 'Kullanılan alan (metin verileri): yaklaşık '+yaklasikMB.toFixed(2)+' MB (tarayıcı sınırının ~%'+yuzde+'\'i)'+uyari;
  }catch(e){
    el.textContent = 'Kullanılan alan hesaplanamadı.';
  }
}



/* ============================================================
   İŞLEM GEÇMİŞİ (LOG) GÖRÜNÜMÜ
   Kayıt işlemleri js/storage.js içindeki logKaydet() ile tutulur; burada
   yalnızca Ayarlar sayfasındaki tabloya render edilir.
============================================================ */
/**
 * İşlem geçmişi (audit log) kayıtlarını Ayarlar sayfasındaki tabloya render eder.
 * Sürüm 3.0.0 öncesinde kaydedilmiş eski biçimli kayıtlarla (tek "tarih" ISO
 * alanı, "islem"/"aciklama" adları) geriye dönük uyumludur.
 */
// sekme kapanmadan hemen önce son bir yedek daha alınır

/* ============================================================
   İŞLEM GEÇMİŞİ (LOG) GÖRÜNÜMÜ
   Kayıt işlemleri js/storage.js içindeki logKaydet() ile tutulur; burada
   yalnızca Ayarlar sayfasındaki tabloya render edilir.
============================================================ */
/**
 * İşlem geçmişi (audit log) kayıtlarını Ayarlar sayfasındaki tabloya render eder.
 * Sürüm 3.0.0 öncesinde kaydedilmiş eski biçimli kayıtlarla (tek "tarih" ISO
 * alanı, "islem"/"aciklama" adları) geriye dönük uyumludur.
 */
function logRenderla(){
  const body = document.getElementById('logBody');
  if(!body) return;
  const gunluk = logListele().slice().reverse().slice(0, 100); // en yeni en üstte, en fazla 100 satır
  if(!gunluk.length){
    body.innerHTML = `<tr><td colspan="5"><div class="empty-state" style="padding:20px;"><div class="big">🕘</div>Henüz işlem kaydı yok.</div></td></tr>`;
    return;
  }
  body.innerHTML = gunluk.map(kayit=>{
    // Eski biçim: {tarih: ISO, islem, aciklama} — yeni biçim: {tarih, saat, islemTipi, detay}
    const eskiBicim = kayit.saat === undefined;
    const tarih = eskiBicim ? new Date(kayit.tarih).toLocaleDateString('tr-TR') : kayit.tarih;
    const saat = eskiBicim ? new Date(kayit.tarih).toLocaleTimeString('tr-TR') : kayit.saat;
    const islemTipi = kayit.islemTipi || kayit.islem || '';
    const detay = kayit.detay || kayit.aciklama || '';
    // detay/islemTipi alanları öğrenci ad-soyad gibi kullanıcı girdisi içerebilir
    // (ör. "Öğrenci eklendi" logunda), bu yüzden innerHTML'e basmadan önce
    // escapeHtml() ile kaçışlanır (aksi halde saklı XSS'e açık olurdu).
    return `
    <tr>
      <td class="mono" style="white-space:nowrap;">${escapeHtml(tarih)}</td>
      <td class="mono" style="white-space:nowrap;">${escapeHtml(saat)}</td>
      <td>${escapeHtml(kayit.kullanici||'—')}</td>
      <td>${escapeHtml(islemTipi)}</td>
      <td>${escapeHtml(detay)}</td>
    </tr>`;
  }).join('');
}

/* ============================================================
   BAŞLANGIÇ
============================================================ */
document.getElementById('loginKurumAdi').textContent = AYAR.kurumAdi;
{ const lva0 = document.getElementById('loginVisualKurumAdi'); if(lva0) lva0.textContent = AYAR.kurumAdi; }
document.getElementById('topSurum').textContent = 'v'+APP_VERSION;
document.getElementById('appFooter').textContent = AYAR.kurumAdi + ' · Öğrenci Kayıt ve Kimlik Sistemi · v'+APP_VERSION;
/** Açılış (giriş) ekranındaki logoyu günceller: Ayarlar'da bir kurum logosu
    yüklüyse onu gösterir; yoksa varsayılan görsel olduğu gibi kalır. */
function loginLogoGuncelle(){
  const img = document.getElementById('loginBadgeImg');
  if(img && AYAR.logo) img.src = AYAR.logo;
}
loginLogoGuncelle();
/** Giriş ekranındaki sağ panelde, kurum adının üstündeki çerçevede kurum
    fotoğrafını gösterir; Ayarlar → Kurum Bilgileri'nde bir fotoğraf yüklenmemişse
    yerine varsayılan bir okul simgesi (🏫) gösterilmeye devam eder. */
function loginKurumFotoGuncelle(){
  const img = document.getElementById('loginKurumFotoImg');
  const placeholder = document.getElementById('loginKurumFotoPlaceholder');
  if(!img) return;
  if(AYAR.kurumFoto){
    img.src = AYAR.kurumFoto;
    img.style.display = '';
    if(placeholder) placeholder.style.display = 'none';
  } else {
    img.style.display = 'none';
    if(placeholder) placeholder.style.display = '';
  }
}
loginKurumFotoGuncelle();

/* ============================================================
   MOBİL KENAR MENÜ (off-canvas drawer)
   Yalnızca dar ekranlarda hamburger düğmesiyle açılan kenar menüyü yönetir.
   Var olan hiçbir işlevi/ayarı DEĞİŞTİRMEZ; sadece .sidebar'ı açıp kapatan
   izole yardımcılardır (durum, body üzerindeki .mobil-menu-acik sınıfında tutulur).
============================================================ */
function mobilMenuAc(){ document.body.classList.add('mobil-menu-acik'); }
function mobilMenuKapat(){ document.body.classList.remove('mobil-menu-acik'); }
function mobilMenuToggle(){ document.body.classList.toggle('mobil-menu-acik'); }
(function(){
  const sb = document.querySelector('.sidebar');
  if(sb){
    // Bir menü öğesine (sayfaya) tıklanınca çekmece otomatik kapansın
    sb.addEventListener('click', function(e){
      const item = e.target.closest('.nav-item');
      if(item && !item.classList.contains('nav-item-parent')) mobilMenuKapat();
    });
  }
  // Esc ile kapat, geniş ekrana dönülünce güvenlik için kapat
  document.addEventListener('keydown', function(e){ if(e.key === 'Escape') mobilMenuKapat(); });
  window.addEventListener('resize', function(){ if(window.innerWidth > 900) mobilMenuKapat(); });
})();
