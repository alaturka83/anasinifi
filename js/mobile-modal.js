/* ============================================================
   MOBİL: POPUP/MENÜ KAPATMA DÜZELTMELERİ
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.

   Bu dosya Android/mobil tarayıcılarda popup'ların ve kenar menünün
   "kapatılamaz" görünmesine yol açan asıl nedeni çözer: uygulama bir
   popup açtığında tarayıcı geçmişine (history) hiçbir kayıt eklemiyordu.
   Bu yüzden kullanıcı Android'in doğal refleksiyle GERİ TUŞUNA / GERİ
   KAYDIRMA HAREKETİNE bastığında ya hiçbir şey olmuyor ya da tüm
   uygulamadan çıkılıyordu — popup'ı kapatmanın tek yolu küçük bir ×
   butonunu bulup dokunmaktı.

   Bu dosya, her popup/menü açıldığında geçmişe bir adım ekler ve geri
   tuşuna (popstate) basıldığında o popup'ı olağan kapatma fonksiyonuyla
   kapatır — böylece geri tuşu artık beklendiği gibi çalışır.

   Ayrıca: (a) bazı popup'larda eksik olan "dışına dokunarak kapatma"
   davranışını ekler, (b) adres çubuğunun açılıp kapanmasıyla değişen
   gerçek görünür yüksekliği (--oks-vh) hesaplar (style.css bunu popup
   yüksekliği için kullanır, aksi halde "Kapat" butonu ekranın dışında
   kalabiliyordu).
============================================================ */
(function(){

  function elGetir(id){ return document.getElementById(id); }

  /* Her katman: hangi elementin/durumun "açık" sayıldığını (acikMi) ve
     olağan kapatma fonksiyonunu (kapat) tanımlar. Elemanlar sayfa henüz
     tam yüklenmemiş olabileceğinden fonksiyon içinde tembel (lazy)
     okunur, referans olarak saklanmaz. */
  var KATMANLAR = [
    { id:'viewModalBg', acikMi:function(){ var el=elGetir('viewModalBg'); return !!el && el.classList.contains('show'); },
      kapat:function(){ if(typeof viewModalKapat==='function') viewModalKapat(); } },
    { id:'editModalBg', acikMi:function(){ var el=elGetir('editModalBg'); return !!el && el.classList.contains('show'); },
      kapat:function(){ if(typeof modalKapat==='function') modalKapat(); } },
    { id:'kuraOzetModalBg', acikMi:function(){ var el=elGetir('kuraOzetModalBg'); return !!el && el.classList.contains('show'); },
      kapat:function(){ if(typeof kuraOzetKapat==='function') kuraOzetKapat(); } },
    { id:'kuraYazdirSecModalBg', acikMi:function(){ var el=elGetir('kuraYazdirSecModalBg'); return !!el && el.classList.contains('show'); },
      kapat:function(){ if(typeof kuraYazdirSecKapat==='function') kuraYazdirSecKapat(); } },
    { id:'fotoSonucModalBg', acikMi:function(){ var el=elGetir('fotoSonucModalBg'); return !!el && el.classList.contains('show'); },
      kapat:function(){ if(typeof fotoSonucModalKapat==='function') fotoSonucModalKapat(); } },
    { id:'kuraAnimBg', acikMi:function(){
        var el=elGetir('kuraAnimBg'); if(!el || !el.classList.contains('show')) return false;
        var btn = elGetir('kuraAnimKapatBtn');
        return !!(btn && btn.style.display !== 'none'); // animasyon bitmeden geri tuşu kesmesin
      }, kapat:function(){ if(typeof kuraAnimKapat==='function') kuraAnimKapat(); } },
    { id:'fotoAnimBg', acikMi:function(){
        var el=elGetir('fotoAnimBg'); if(!el || !el.classList.contains('show')) return false;
        var btn = elGetir('fotoAnimKapatBtn');
        return !!(btn && btn.style.display !== 'none');
      }, kapat:function(){ if(typeof fotoAnimKapat==='function') fotoAnimKapat(); } },
    { id:'mobilMenu', acikMi:function(){ return document.body.classList.contains('mobil-menu-acik'); },
      kapat:function(){ if(typeof mobilMenuKapat==='function') mobilMenuKapat(); } }
  ];

  var GERI_ILE_KAPATILIYOR = false; // popstate işlenirken tekrar pushState yapılmasın diye
  var ACIK_ID_YIGINI = [];          // şu an "geçmişe eklenmiş" açık katman id'leri (sırayla)

  function govdeKilitle(kilitli){
    document.body.classList.toggle('oks-popup-acik', kilitli);
  }

  function katmanAcildi(katman){
    if(ACIK_ID_YIGINI.indexOf(katman.id) !== -1) return;
    ACIK_ID_YIGINI.push(katman.id);
    if(!GERI_ILE_KAPATILIYOR){
      try{ history.pushState({oksKatman:katman.id}, '', location.href); }catch(e){}
    }
    govdeKilitle(true);
  }
  function katmanKapandi(katman){
    var idx = ACIK_ID_YIGINI.indexOf(katman.id);
    if(idx === -1) return;
    ACIK_ID_YIGINI.splice(idx,1);
    // Kullanıcı × / Kapat butonuyla ya da dışına dokunarak kapattıysa,
    // bu katman için eklediğimiz geçmiş kaydını da geri alalım — aksi
    // halde geri tuşuna bir kez daha basmak gerekirdi.
    if(!GERI_ILE_KAPATILIYOR){
      try{ history.back(); }catch(e){}
    }
    if(ACIK_ID_YIGINI.length === 0) govdeKilitle(false);
  }

  // Her katımın açık/kapalı durumunu class/style değişikliklerinde izle.
  KATMANLAR.forEach(function(katman){
    var onceki = katman.acikMi();
    if(onceki) katmanAcildi(katman);
    var gozlemHedefi = katman.id === 'mobilMenu' ? document.body : elGetir(katman.id);
    if(!gozlemHedefi) return;
    new MutationObserver(function(){
      var simdi = katman.acikMi();
      if(simdi !== onceki){
        onceki = simdi;
        if(simdi) katmanAcildi(katman); else katmanKapandi(katman);
      }
    }).observe(gozlemHedefi, {attributes:true, attributeFilter:['class','style'], subtree:true});
  });

  // Android/mobil GERİ TUŞU veya geri kaydırma hareketi: en üstteki açık
  // katmanı kapat, sayfadan/ uygulamadan çıkma.
  window.addEventListener('popstate', function(){
    if(ACIK_ID_YIGINI.length === 0) return; // açık popup yoksa normal geri davranışı
    GERI_ILE_KAPATILIYOR = true;
    var sonId = ACIK_ID_YIGINI[ACIK_ID_YIGINI.length - 1];
    var katman = KATMANLAR.filter(function(k){ return k.id === sonId; })[0];
    if(katman) katman.kapat();
    var idx = ACIK_ID_YIGINI.indexOf(sonId);
    if(idx !== -1) ACIK_ID_YIGINI.splice(idx,1);
    if(ACIK_ID_YIGINI.length === 0) govdeKilitle(false);
    GERI_ILE_KAPATILIYOR = false;
  });

  // ---- Dışına dokunarak kapatma: bazı popup'larda eksikti, ekleniyor ----
  // (index.html'de zaten onmousedown ile tanımlı olanlara dokunulmuyor;
  // burada yalnızca güvenlik amaçlı ikinci bir "click" dinleyicisi ekleniyor,
  // aynı elemana iki kez kapatma çağrısı yapmak zararsızdır.)
  ['viewModalBg','editModalBg','kuraOzetModalBg','kuraYazdirSecModalBg','fotoSonucModalBg'].forEach(function(id){
    var el = elGetir(id);
    var katman = KATMANLAR.filter(function(k){ return k.id === id; })[0];
    if(!el || !katman) return;
    el.addEventListener('click', function(e){ if(e.target === el) katman.kapat(); });
  });

  // ---- Gerçek görünür viewport yüksekliği (Android/iOS adres çubuğu sorunu) ----
  // 100vh, adres çubuğu görünürken ekranda GÖRÜNMEYEN bir alanı da sayabiliyor;
  // bu da popup içindeki "Kapat"/"Vazgeç" gibi butonların ekranın dışında,
  // erişilemez kalmasına yol açıyordu. --oks-vh her zaman gerçek görünür
  // yüksekliğin 1/100'ünü tutar (style.css bunu .modal/.viewcard için kullanır).
  function vhGuncelle(){
    document.documentElement.style.setProperty('--oks-vh', (window.innerHeight * 0.01) + 'px');
  }
  vhGuncelle();
  window.addEventListener('resize', vhGuncelle);
  window.addEventListener('orientationchange', vhGuncelle);
  if(window.visualViewport){
    window.visualViewport.addEventListener('resize', vhGuncelle);
  }
})();
