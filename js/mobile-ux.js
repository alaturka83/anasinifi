/* ============================================================
   MOBİL KULLANIM İYİLEŞTİRMELERİ
   Öğrenci Kayıt ve Kimlik Sistemi

   Bu dosya TÜM diğer betiklerden SONRA yüklenir ve yalnızca dar
   ekranlarda (telefon) devreye girer. Hiçbir mevcut işlevi
   değiştirmez/kaldırmaz; üstüne ekleme yapar:

     1) Tablo hücrelerine sütun başlığını data-lbl olarak yazar.
        css/mobile.css bu etiketi kullanarak geniş tabloları
        telefonda okunabilir KARTLARA dönüştürür. Masaüstünde bu
        işlem hiç çalışmaz, tablolar aynen kalır.

     2) Öğrenci listesinde satıra TEK DOKUNUŞ ile bilgi penceresini
        açar. (Masaüstündeki çift tıklama davranışı aynen korunur;
        telefonda çift dokunmak zor ve sayfayı yakınlaştırıyordu.)

     3) Sayfa değiştirildiğinde ekranı en üste alır — aksi halde
        uzun bir listeden yeni sayfaya geçince sayfanın ortasında
        kalınıyordu.

     4) Açık çekmece menüde sola kaydırma hareketiyle menüyü kapatır.
============================================================ */
(function(){
  'use strict';

  var DAR_EKRAN = '(max-width:760px)';

  function darMi(){
    return window.matchMedia ? window.matchMedia(DAR_EKRAN).matches : (window.innerWidth <= 760);
  }

  /* ============================================================
     1) TABLO HÜCRELERİNE SÜTUN BAŞLIĞI (data-lbl)
     ============================================================ */

  /* Yalnızca kart görünümüne geçirilen tablolar. Diğer tablolar
     (doğum günleri, Excel önizleme, kura dökümü…) telefonda yatay
     kaydırmayla gösterildiği için etiketlenmez. */
  var KART_TABLOLARI = [
    '#page-liste .table-wrap table',
    '#page-silinenler .table-wrap table',
    '#page-islemGecmisi .table-wrap table',
    '#ogretmenKodSonuc .table-wrap table',
    '#sinifDagilimiIcerik table.sd-table'
  ];

  function tabloyuEtiketle(tablo){
    var basliklar = [];
    var thler = tablo.querySelectorAll('thead th');
    for(var i=0; i<thler.length; i++){
      basliklar.push((thler[i].textContent || '').replace(/\s+/g,' ').trim());
    }
    if(!basliklar.length) return;

    var satirlar = tablo.querySelectorAll('tbody > tr');
    for(var s=0; s<satirlar.length; s++){
      var hucreler = satirlar[s].children;
      // "Kayıt bulunamadı" gibi tek colspan'li satırlar etiketlenmez.
      if(hucreler.length < 2) continue;
      for(var h=0; h<hucreler.length && h<basliklar.length; h++){
        if(hucreler[h].getAttribute('data-lbl') !== basliklar[h]){
          hucreler[h].setAttribute('data-lbl', basliklar[h]);
        }
      }
    }
  }

  function tumTablolariEtiketle(){
    if(!darMi()) return;
    for(var i=0; i<KART_TABLOLARI.length; i++){
      var tablolar = document.querySelectorAll(KART_TABLOLARI[i]);
      for(var t=0; t<tablolar.length; t++) tabloyuEtiketle(tablolar[t]);
    }
  }

  // Aynı karede birden çok tetikleyici gelirse tek sefer çalıştır.
  var beklemedeMi = false;
  function etiketlemeyiPlanla(){
    if(beklemedeMi) return;
    beklemedeMi = true;
    (window.requestAnimationFrame || function(f){ setTimeout(f,16); })(function(){
      beklemedeMi = false;
      tumTablolariEtiketle();
    });
  }

  /* İçeriği JS ile yeniden basılan alanları izle. */
  function izle(id, derin){
    var el = document.getElementById(id);
    if(!el || !window.MutationObserver) return;
    new MutationObserver(etiketlemeyiPlanla)
      .observe(el, { childList:true, subtree: !!derin });
  }

  function izlemeyeBasla(){
    izle('listeBody', false);
    izle('silinenBody', false);
    izle('logBody', false);
    izle('ogretmenKodSonuc', true);
    izle('sinifDagilimiIcerik', true);
    etiketlemeyiPlanla();
  }

  /* ============================================================
     2) TEK DOKUNUŞLA ÇİFT TIKLAMA İŞLEVİ
     ------------------------------------------------------------
     Masaüstünde çok yerde "çift tıklayın" davranışı var: öğrenci
     listesi satırları, kontrol paneli ve istatistik kartları, kart
     içindeki kız/erkek rozetleri, fotoğraf galerisi… Telefonda çift
     dokunmak hem zor hem de tarayıcı bunu çoğu zaman "yakınlaştır"
     olarak yorumluyor.

     Dar ekranda tek dokunuş, öğenin KENDİ ondblclick kodunu doğrudan
     çalıştırır. Masaüstünde hiçbir kural devreye girmez.

     TANI KİPİ
     ---------
     Bu bölüm hiçbir hatayı sessizce yutmaz. Beklenmedik her durumda
     uygulamanın kendi bildirim çubuğuyla (toast) ekrana bir mesaj
     düşer. Böylece "hiç tepki yok" durumunda nerede takıldığı
     görülebilir. Sorun çözüldükten sonra AYRINTILI_TANI = false
     yapılarak bu mesajlar susturulur.
     ============================================================ */

  var AYRINTILI_TANI = true;

  function bildir(mesaj, tur){
    try{
      if(typeof window.toast === 'function'){ window.toast(mesaj, tur || 'err'); return; }
    }catch(e){}
    try{ console.log('[mobil] ' + mesaj); }catch(e){}
  }
  function tani(mesaj){ if(AYRINTILI_TANI) bildir(mesaj, 'err'); }

  /* Kendi işlevi olan öğeler: bunlara dokunulduğunda çift tıklama
     taklit edilmez, öğe kendi işini yapar. */
  var KENDI_ISLEVI = 'button, a, input, select, textarea, label, [onclick], [contenteditable="true"]';

  var sonHedef = null, sonZaman = 0;

  /* Öğenin ondblclick kodunu çalıştırır.
     ------------------------------------------------------------
     1. yol: öğenin ondblclick ÖZELLİĞİ (tarayıcının derlediği fonksiyon).
     2. yol: özellik yoksa/çalışmazsa, ondblclick ÖZNİTELİĞİNDEKİ metin
             new Function ile derlenip çalıştırılır.
     Not: daha önce sentetik bir dblclick OLAYI gönderiyorduk; document
     üzerindeki yakalama aşamasındaki bastırıcı kendi olayımızı da yutuyor
     ve hiçbir yerde tepki alınmıyordu. O bastırıcı tamamen kaldırıldı. */
  function ciftTiklamayiCalistir(oge){
    var sahteOlay = {
      type: 'dblclick', target: oge, currentTarget: oge,
      stopPropagation: function(){}, stopImmediatePropagation: function(){},
      preventDefault: function(){}, cancelBubble: false
    };

    var islev = null;
    try{ islev = oge.ondblclick; }catch(e){}

    if(typeof islev === 'function'){
      try{ islev.call(oge, sahteOlay); return true; }
      catch(hata){ tani('İşlev hatası: ' + (hata && hata.message ? hata.message : hata)); return true; }
    }

    // Yedek yol: özniteliği elle derle.
    var kod = '';
    try{ kod = oge.getAttribute('ondblclick') || ''; }catch(e){}
    if(!kod){ tani('Dokunuş algılandı ama öğede ondblclick kodu yok.'); return false; }
    try{
      /* jshint evil:true */
      (new Function('event', kod)).call(oge, sahteOlay);
      return true;
    }catch(hata){
      tani('Kod çalıştırılamadı: ' + (hata && hata.message ? hata.message : hata));
      return false;
    }
  }

  function tekDokunusKur(){
    document.addEventListener('click', function(e){
      if(!darMi()) return;
      var hedef = e.target;
      if(!hedef) return;
      if(!hedef.closest) hedef = hedef.parentElement;   // metin düğümü ihtimaline karşı
      if(!hedef || !hedef.closest) return;

      // En içteki çift tıklanabilir öğe (rozet, satır, kart…).
      var oge = hedef.closest('[ondblclick]');
      if(!oge) return;

      // Dokunulan nokta, öğenin İÇİNDE kendi işlevi olan bir şeyse karışma.
      var kendi = hedef.closest(KENDI_ISLEVI);
      if(kendi && kendi !== oge && oge.contains(kendi)) return;

      // Aynı öğe için çok kısa süre içinde ikinci kez tetikleme.
      var simdi = Date.now();
      if(oge === sonHedef && simdi - sonZaman < 900) return;
      sonHedef = oge; sonZaman = simdi;

      ciftTiklamayiCalistir(oge);
    }, false);

    /* Gerçek çift dokunuşta tarayıcı ayrıca kendi dblclick olayını da üretir;
       ilk dokunuşta işi zaten yaptığımız için bunu yutuyoruz.

       Bu dinleyici ARTIK GÜVENLİ: yukarıdaki yol hiç olay göndermiyor,
       öğenin fonksiyonunu doğrudan çağırıyor. Önceki sürümde sentetik bir
       dblclick GÖNDERİYORDUK ve bu yakalama (capture) dinleyicisi kendi
       olayımızı da yutuyordu — hiçbir yerde tepki alınmamasının sebebi
       buydu. */
    document.addEventListener('dblclick', function(e){
      if(!darMi()) return;
      if(!e.target || !e.target.closest) return;
      var oge = e.target.closest('[ondblclick]');
      if(oge && oge === sonHedef && Date.now() - sonZaman < 900){
        e.stopPropagation();
        e.preventDefault();
      }
    }, true);
  }

  /* ============================================================
     3) SAYFA DEĞİŞİNCE EN ÜSTE KAYDIR
     ============================================================ */
  function sayfaKaydirmaKur(){
    if(typeof window.sayfayaGit !== 'function') return;
    var asil = window.sayfayaGit;
    window.sayfayaGit = function(){
      var sonuc = asil.apply(this, arguments);
      if(darMi()){
        try{ window.scrollTo(0, 0); }catch(e){ document.documentElement.scrollTop = 0; }
      }
      return sonuc;
    };
  }

  /* ============================================================
     4) ÇEKMECE MENÜDE SOLA KAYDIRARAK KAPATMA
     ============================================================ */
  function menuKaydirmaKur(){
    var menu = document.querySelector('.sidebar');
    if(!menu) return;
    var baslangicX = 0, baslangicY = 0, izleniyor = false;

    menu.addEventListener('touchstart', function(e){
      if(!document.body.classList.contains('mobil-menu-acik')) return;
      if(e.touches.length !== 1) return;
      baslangicX = e.touches[0].clientX;
      baslangicY = e.touches[0].clientY;
      izleniyor = true;
    }, { passive:true });

    menu.addEventListener('touchend', function(e){
      if(!izleniyor) return;
      izleniyor = false;
      var dokunus = e.changedTouches && e.changedTouches[0];
      if(!dokunus) return;
      var dx = dokunus.clientX - baslangicX;
      var dy = Math.abs(dokunus.clientY - baslangicY);
      // Belirgin ve yatay bir sola kaydırma ise menüyü kapat.
      if(dx < -60 && dy < 70 && typeof window.mobilMenuKapat === 'function'){
        window.mobilMenuKapat();
      }
    }, { passive:true });
  }

  /* ============================================================
     BAŞLAT
     ============================================================ */
  function baslat(){
    /* Her adım ayrı ayrı korunur: biri hata verirse diğerleri yine kurulur.
       (Önceki sürümde izlemeyeBasla() bir hata verse tekDokunusKur() hiç
       çalışmayacaktı — "hiç tepki yok" bunun da belirtisi olabilirdi.) */
    function guvenli(ad, fn){
      try{ fn(); }
      catch(hata){ tani('Kurulum hatası (' + ad + '): ' + (hata && hata.message ? hata.message : hata)); }
    }
    guvenli('tek dokunuş', tekDokunusKur);   // en kritik olan önce kurulur
    guvenli('tablo etiketleme', izlemeyeBasla);
    guvenli('sayfa kaydırma', sayfaKaydirmaKur);
    guvenli('menü kaydırma', menuKaydirmaKur);

    // Ekran döndürüldüğünde / boyut değiştiğinde etiketleri tazele.
    window.addEventListener('resize', etiketlemeyiPlanla);
    window.addEventListener('orientationchange', etiketlemeyiPlanla);

    // Giriş yapıldığında uygulama kabuğu görünür olur; tabloları o an tazele.
    var kabuk = document.getElementById('appShell');
    if(kabuk && window.MutationObserver){
      new MutationObserver(etiketlemeyiPlanla)
        .observe(kabuk, { attributes:true, attributeFilter:['style'] });
    }
  }

  if(document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', baslat);
  } else {
    baslat();
  }
})();
