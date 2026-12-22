/* ============================================================
   MOBİL BELGE KATMANI
   Öğrenci Kayıt ve Kimlik Sistemi

   SORUN
   -----
   Uygulama beş yerde ayrı bir HTML belgesini window.open('', '_blank',
   'width=…,height=…') ile açıyor:

     • js/print.js  → istatistikDetayGoster()      (kontrol paneli / istatistik
                                                    kartlarına çift tıklama)
     • js/print.js  → kayitDokumGoster()           (kayıt başarı penceresi)
     • js/print.js  → ogrenciKayitDokumuGoster()   (kayıt dökümü)
     • js/print.js  → kayitHataPenceresiAc()       (hata penceresi)
     • js/sinif-dagilimi.js → sdYazdir()           (sınıf listesi yazdırma)

   Masaüstünde bu, ortalanmış küçük bir pencere olarak açılır ve sorunsuz
   çalışır. Telefonda ise tarayıcı bunu "about:blank" adresli yeni bir sekme
   olarak açar; belge document.write ile SONRADAN yazıldığı için sayfanın
   düzen genişliği (layout viewport) daha o an, boş belge için, sabitlenmiş
   olur. Sonradan eklenen <meta name="viewport"> etiketi artık dikkate
   alınmaz. Sonuç: içerik ekranın sol üst köşesinde minicik bir kutuya
   sıkışır — kullanıcının gönderdiği ekran görüntüsündeki manzara budur.

   ÇÖZÜM
   -----
   Telefonda window.open'ı hiç kullanmıyoruz. Bu dosya window.open'ı sarmalar:
   dar ekranda ve YALNIZCA boş adresle ("" / about:blank) çağrıldığında,
   gerçek pencere yerine bir "sahte pencere" nesnesi döndürür. Bu nesnenin
   document.open / write / close / focus / print / close davranışları
   gerçeğiyle birebir aynıdır; ama belge, uygulamanın kendi içinde açılan
   tam ekran bir katmandaki iframe'e yazılır.

   Böylece:
     • ÇAĞIRAN DOSYALARIN HİÇBİRİ DEĞİŞMEZ  → hiçbir özellik bozulmaz.
     • Masaüstü davranışı %100 aynı kalır    → 820px üstünde bu dosya
       window.open'a hiç karışmaz.
     • Belge içindeki window.close(), window.opener.<fonksiyon>() ve
       window.print() çağrıları iframe içine enjekte edilen küçük bir
       köprü betiğiyle çalışmaya devam eder.
     • Android geri tuşu / geri kaydırma katmanı kapatır.

   İKİ GÖSTERİM BİÇİMİ
   -------------------
   1) Belgede <meta name="viewport"> varsa (print.js'in ürettiği duyarlı
      belgeler) → iframe cihaz genişliğinde açılır, belgenin kendi mobil
      CSS'i devreye girer.
   2) Yoksa (sdYazdir'ın ürettiği saf A4 baskı belgesi) → belge 800px
      genişlikte oluşturulup ekrana sığacak şekilde ölçeklenir; yani gerçek
      bir "baskı önizlemesi" gibi görünür.

   Üst çubuktaki ⧉ düğmesi belgeyi gerçek bir sekmede (blob: adresiyle)
   açar; böylece tarayıcının kendi Yazdır / PDF / Paylaş menüsü de her
   zaman elde kalır.
============================================================ */
(function () {
  'use strict';

  /* Bu genişliğin altında uygulama içi katman kullanılır. Üstünde
     tarayıcının kendi penceresi açılır (masaüstü davranışı korunur). */
  var DAR_EKRAN_PX = 820;

  /* Hiçbir hata sessiz kalmasın: sorun çıkarsa uygulamanın kendi bildirim
     çubuğuna düşsün. Sorun çözülünce false yapılabilir. */
  var AYRINTILI_TANI = true;

  function bildir(mesaj) {
    try { if (typeof toast === 'function') { toast(mesaj, 'err'); return; } } catch (e) {}
    try { console.log('[mobil-belge] ' + mesaj); } catch (e) {}
  }
  function tani(mesaj) { if (AYRINTILI_TANI) bildir(mesaj); }
  function hataMetni(h) { return (h && h.message) ? h.message : String(h); }

  function darMi() {
    try {
      return window.matchMedia('(max-width:' + DAR_EKRAN_PX + 'px)').matches;
    } catch (e) {
      return window.innerWidth <= DAR_EKRAN_PX;
    }
  }

  /* ============================================================
     STİLLER — tek sefer, bu dosyanın içinden enjekte edilir.
     (Böylece özellik tek dosyada toplanır; mevcut CSS dosyalarına
     dokunulmaz.)
  ============================================================ */
  var STIL = ''
    + '.oks-belge-katman{position:fixed;inset:0;z-index:12000;display:flex;flex-direction:column;'
    + 'background:#EEF1F3;opacity:0;transform:translateY(14px);'
    + 'transition:opacity .18s ease,transform .18s ease;}'
    + '.oks-belge-katman.acik{opacity:1;transform:none;}'

    + '.oks-belge-bar{flex:0 0 auto;display:flex;align-items:center;gap:6px;'
    + 'padding:calc(env(safe-area-inset-top,0px) + 8px) 8px 8px;'
    + 'background:linear-gradient(135deg,#1F7A6C,#164F45);color:#fff;'
    + 'box-shadow:0 2px 10px rgba(0,0,0,.18);}'
    + '.oks-belge-baslik{flex:1 1 auto;min-width:0;font:600 15px/1.3 "Segoe UI",system-ui,Arial,sans-serif;'
    + 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;padding:0 4px;}'
    + '.oks-belge-bar button{flex:0 0 auto;min-width:44px;height:44px;border:none;border-radius:11px;'
    + 'background:rgba(255,255,255,.16);color:#fff;font-size:17px;font-weight:700;cursor:pointer;'
    + '-webkit-tap-highlight-color:transparent;display:flex;align-items:center;justify-content:center;}'
    + '.oks-belge-bar button:active{background:rgba(255,255,255,.32);}'

    + '.oks-belge-govde{flex:1 1 auto;position:relative;overflow:auto;'
    + '-webkit-overflow-scrolling:touch;padding-bottom:env(safe-area-inset-bottom,0px);}'
    + '.oks-belge-govde iframe{display:block;border:0;background:#EEF1F3;}'
    + '.oks-belge-govde.tam iframe{width:100%;height:100%;}'
    + '.oks-belge-govde.olcekli{background:#5C6670;padding:10px 0;}'
    + '.oks-belge-govde.olcekli .oks-belge-sarmal{margin:0 auto;position:relative;overflow:hidden;'
    + 'background:#fff;box-shadow:0 6px 22px rgba(0,0,0,.28);border-radius:4px;}'
    + '.oks-belge-govde.olcekli iframe{transform-origin:0 0;background:#fff;}'

    + '.oks-belge-yukleniyor{position:absolute;inset:0;display:flex;align-items:center;'
    + 'justify-content:center;font:500 14px/1.4 "Segoe UI",system-ui,Arial,sans-serif;color:#5C6670;}'

    + 'body.oks-belge-acik{overflow:hidden !important;}'

    /* Yatay kullanımda üst çubuk incelsin, belgeye daha çok yer kalsın. */
    + '@media (max-height:480px) and (orientation:landscape){'
    + '.oks-belge-bar{padding-top:calc(env(safe-area-inset-top,0px) + 4px);padding-bottom:4px;}'
    + '.oks-belge-bar button{height:38px;min-width:38px;}}';

  var stilEklendi = false;
  function stilKur() {
    if (stilEklendi) return;
    stilEklendi = true;
    var s = document.createElement('style');
    s.id = 'oksBelgeStil';
    s.textContent = STIL;
    (document.head || document.documentElement).appendChild(s);
  }

  /* ============================================================
     KÖPRÜ BETİĞİ — iframe'in İÇİNE enjekte edilir.
     Belgedeki mevcut window.close() / window.opener.x() / window.print()
     çağrılarının aynen çalışmasını sağlar. Belgenin kendi kodu hiç
     değişmez.
  ============================================================ */
  var KOPRU = '<script>(function(){try{'
    + 'var K=window.parent&&window.parent.__oksBelge;if(!K)return;'
    + 'try{window.opener=window.parent;}catch(e){}'
    + 'window.close=function(){try{K.kapat(window);}catch(e){}};'
    + 'window.print=function(){try{K.yazdir(window);}catch(e){}};'
    + 'document.addEventListener("keydown",function(e){if(e.key==="Escape")window.close();});'
    + '}catch(e){}})();<\/script>';

  var VIEWPORT_META = '<meta name="viewport" content="width=device-width, initial-scale=1">';

  /** Köprü betiğini (ve gerekiyorsa viewport etiketini) belgeye yerleştirir. */
  function belgeyiHazirla(html, viewportVar) {
    var ek = (viewportVar ? '' : VIEWPORT_META) + KOPRU;
    var i = html.search(/<\/head\s*>/i);
    if (i !== -1) return html.slice(0, i) + ek + html.slice(i);
    i = html.search(/<body[^>]*>/i);
    if (i !== -1) {
      var j = html.indexOf('>', i) + 1;
      return html.slice(0, j) + ek + html.slice(j);
    }
    return ek + html;
  }

  function baslikAl(html) {
    var m = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (!m) return 'Belge';
    var d = document.createElement('textarea');
    d.innerHTML = m[1];
    return (d.value || 'Belge').replace(/\s+/g, ' ').trim();
  }

  /* ============================================================
     KATMAN YIĞINI + GERİ TUŞU
  ============================================================ */
  var YIGIN = [];              // açık katmanlar (en sonuncusu en üstte)
  var GERI_ILE_KAPANIYOR = false;
  var BEKLENEN_POP = 0;        // × ile kapatırken kendi geri adımımız

  function govdeKilidi() {
    document.body.classList.toggle('oks-belge-acik', YIGIN.length > 0);
  }

  /* ÖNEMLİ: bu dosya index.html'de js/mobile-modal.js'ten ÖNCE yüklenir.
     Böylece bu popstate dinleyicisi önce çalışır ve bize ait bir geri
     adımını stopImmediatePropagation() ile tüketebilir. Aksi halde bir
     belgeyi kapatmak, altındaki bilgi kartını da (mobile-modal.js kendi
     yığınını gördüğü için) kapatırdı. */
  window.addEventListener('popstate', function (e) {
    if (YIGIN.length) {
      if (e && e.stopImmediatePropagation) e.stopImmediatePropagation();
      GERI_ILE_KAPANIYOR = true;
      try { YIGIN[YIGIN.length - 1].kapat(); } catch (hata) {}
      GERI_ILE_KAPANIYOR = false;
      return;
    }
    if (BEKLENEN_POP > 0) {
      BEKLENEN_POP--;
      if (e && e.stopImmediatePropagation) e.stopImmediatePropagation();
    }
  }, false);

  /* ============================================================
     SAHTE PENCERE
  ============================================================ */
  function SahtePencere() {
    var self = this;
    self._parcalar = [];
    self._katman = null;
    self._iframe = null;
    self._html = '';
    self._blobUrl = '';
    self._yuklendi = false;
    self._yazdirBekliyor = false;
    self.closed = false;

    self.document = {
      open: function () { self._parcalar = []; return self.document; },
      write: function (metin) { self._parcalar.push(String(metin)); },
      writeln: function (metin) { self._parcalar.push(String(metin) + '\n'); },
      close: function () {
        try {
          self._goster();
        } catch (hata) {
          /* Katman açılamadıysa hiçbir şey göstermemektense eski (çirkin ama
             çalışan) yönteme düş: gerçek bir pencere aç ve belgeyi oraya yaz. */
          tani('Belge katmanı açılamadı: ' + hataMetni(hata));
          self._eskiYontemleAc();
        }
      }
    };
  }

  /** Son çare: tarayıcının kendi penceresini aç ve belgeyi oraya yaz.
      (Telefonda görünümü bozuk olur ama içerik erişilebilir kalır.) */
  SahtePencere.prototype._eskiYontemleAc = function () {
    try {
      var p = asilOpen('', '_blank');
      if (!p) { bildir('Açılır pencere engellendi. Tarayıcı ayarlarından bu siteye izin verin.'); return; }
      p.document.open();
      p.document.write(this._parcalar.join(''));
      p.document.close();
    } catch (e) {
      bildir('Belge açılamadı: ' + hataMetni(e));
    }
  };

  SahtePencere.prototype.focus = function () {};
  SahtePencere.prototype.blur = function () {};

  SahtePencere.prototype.print = function () {
    if (!this._iframe) return;
    if (!this._yuklendi) { this._yazdirBekliyor = true; return; }
    yazdirIframe(this._iframe);
  };

  SahtePencere.prototype.close = function () { this.kapat(); };

  SahtePencere.prototype.kapat = function () {
    var self = this;
    if (self.closed) return;
    self.closed = true;

    var i = YIGIN.indexOf(self);
    if (i !== -1) YIGIN.splice(i, 1);

    if (self._katman) {
      self._katman.classList.remove('acik');
      var el = self._katman;
      setTimeout(function () { if (el && el.parentNode) el.parentNode.removeChild(el); }, 200);
      self._katman = null;
    }
    govdeKilidi();

    /* Katmanı × ile kapattıysak, açılışta eklediğimiz geçmiş adımını da geri
       alalım — aksi halde kullanıcının bir kez fazladan geri tuşuna basması
       gerekirdi. Bu geri adımı bize aittir; popstate dinleyicisi onu tüketir. */
    if (!GERI_ILE_KAPANIYOR) {
      BEKLENEN_POP++;
      try { history.back(); } catch (e) { BEKLENEN_POP--; }
    }
  };

  SahtePencere.prototype._goster = function () {
    var self = this;
    var hamHtml = self._parcalar.join('');
    if (!hamHtml) return;

    stilKur();

    var viewportVar = /<meta[^>]+name\s*=\s*["']?viewport/i.test(hamHtml);
    self._html = belgeyiHazirla(hamHtml, viewportVar);

    /* ---- Katman iskeleti ---- */
    var katman = document.createElement('div');
    katman.className = 'oks-belge-katman';
    katman.setAttribute('role', 'dialog');
    katman.setAttribute('aria-modal', 'true');

    var bar = document.createElement('div');
    bar.className = 'oks-belge-bar';

    var baslik = document.createElement('div');
    baslik.className = 'oks-belge-baslik';
    baslik.textContent = baslikAl(hamHtml);

    var sekmeBtn = document.createElement('button');
    sekmeBtn.type = 'button';
    sekmeBtn.innerHTML = '&#8599;';
    sekmeBtn.title = 'Yeni sekmede aç (yazdır / PDF / paylaş)';
    sekmeBtn.setAttribute('aria-label', 'Yeni sekmede aç');
    sekmeBtn.onclick = function () { self._sekmedeAc(); };

    var kapatBtn = document.createElement('button');
    kapatBtn.type = 'button';
    kapatBtn.innerHTML = '&#10005;';
    kapatBtn.title = 'Kapat';
    kapatBtn.setAttribute('aria-label', 'Kapat');
    kapatBtn.onclick = function () { self.kapat(); };

    bar.appendChild(baslik);
    bar.appendChild(sekmeBtn);
    bar.appendChild(kapatBtn);

    var govde = document.createElement('div');
    govde.className = 'oks-belge-govde ' + (viewportVar ? 'tam' : 'olcekli');

    var bekle = document.createElement('div');
    bekle.className = 'oks-belge-yukleniyor';
    bekle.textContent = 'Belge hazırlanıyor…';
    govde.appendChild(bekle);

    var iframe = document.createElement('iframe');
    iframe.setAttribute('title', baslik.textContent);
    self._iframe = iframe;

    if (viewportVar) {
      govde.appendChild(iframe);
    } else {
      var sarmal = document.createElement('div');
      sarmal.className = 'oks-belge-sarmal';
      sarmal.appendChild(iframe);
      govde.appendChild(sarmal);
      self._sarmal = sarmal;
    }

    katman.appendChild(bar);
    katman.appendChild(govde);
    document.body.appendChild(katman);
    self._katman = katman;

    iframe.addEventListener('load', function () {
      self._yuklendi = true;
      if (bekle.parentNode) bekle.parentNode.removeChild(bekle);
      if (!viewportVar) self._olceklendir();
      if (self._yazdirBekliyor) { self._yazdirBekliyor = false; yazdirIframe(iframe); }
    });

    /* srcdoc, aynı kaynak (same-origin) sayıldığı için köprü betiği
       window.parent'a erişebilir. */
    iframe.setAttribute('srcdoc', self._html);

    /* srcdoc'u desteklemeyen bir görünümde belge hiç yüklenmez ve ekranda
       "hazırlanıyor" yazısı asılı kalırdı; bunu sessiz bırakmıyoruz. */
    setTimeout(function () {
      if (!self.closed && !self._yuklendi) {
        bekle.textContent = 'Belge yüklenemedi. Üstteki ↗ düğmesiyle yeni sekmede açmayı deneyin.';
        tani('Belge iframe içinde yüklenemedi (srcdoc desteklenmiyor olabilir).');
      }
    }, 5000);

    YIGIN.push(self);
    govdeKilidi();
    try { history.pushState({ oksBelge: 1 }, '', location.href); } catch (e) {}

    requestAnimationFrame(function () { katman.classList.add('acik'); });
  };

  /** Viewport etiketi olmayan (saf baskı) belgeleri ekrana sığacak biçimde
      ölçekler — gerçek bir baskı önizlemesi gibi görünür. */
  SahtePencere.prototype._olceklendir = function () {
    var iframe = this._iframe, sarmal = this._sarmal;
    if (!iframe || !sarmal) return;

    var TASARIM_GENISLIK = 800;

    /* Yüksekliği ÖNCE genişliği sabitleyip sonra ölçüyoruz: iframe varsayılan
       300px genişlikte açıldığı için, önce ölçseydik belge dar sütuna sarar ve
       gerçekte olduğundan çok daha uzun görünürdü. */
    iframe.style.width = TASARIM_GENISLIK + 'px';
    iframe.style.height = 'auto';

    var yukseklik = 1120;
    try {
      var d = iframe.contentDocument;
      /* Yeniden akışı zorla, sonra ölç. */
      void d.documentElement.offsetHeight;
      yukseklik = Math.max(
        d.documentElement.scrollHeight,
        d.body ? d.body.scrollHeight : 0,
        400
      );
    } catch (e) {}

    var kullanilabilir = sarmal.parentNode.clientWidth - 16;
    var olcek = Math.min(1, kullanilabilir / TASARIM_GENISLIK);

    iframe.style.height = yukseklik + 'px';
    iframe.style.transform = 'scale(' + olcek + ')';
    sarmal.style.width = Math.round(TASARIM_GENISLIK * olcek) + 'px';
    sarmal.style.height = Math.round(yukseklik * olcek) + 'px';
  };

  /* Ekran döndürüldüğünde / boyut değiştiğinde ölçekli önizlemeyi tazele. */
  function olcekleriTazele() {
    for (var i = 0; i < YIGIN.length; i++) {
      if (YIGIN[i]._sarmal && YIGIN[i]._yuklendi) YIGIN[i]._olceklendir();
    }
  }
  window.addEventListener('resize', olcekleriTazele);
  window.addEventListener('orientationchange', function () { setTimeout(olcekleriTazele, 250); });

  /** Belgeyi gerçek bir sekmede açar: tarayıcının kendi Yazdır / PDF /
      Paylaş menüsü böylece her zaman erişilebilir kalır. */
  SahtePencere.prototype._sekmedeAc = function () {
    try {
      if (!this._blobUrl) {
        this._blobUrl = URL.createObjectURL(new Blob([this._html], { type: 'text/html' }));
      }
      /* Gerçek adres verildiği için aşağıdaki sarmalayıcı araya girmez. */
      window.open(this._blobUrl, '_blank');
    } catch (e) {
      if (typeof toast === 'function') toast('Belge yeni sekmede açılamadı.', 'err');
    }
  };

  function yazdirIframe(iframe) {
    try {
      iframe.contentWindow.focus();
      iframe.contentWindow.print();
    } catch (e) {
      if (typeof toast === 'function') {
        toast('Yazdırma başlatılamadı. Üstteki ↗ düğmesiyle belgeyi yeni sekmede açıp yazdırabilirsiniz.', 'err');
      }
    }
  }

  /* ============================================================
     DIŞ ARAYÜZ — iframe içindeki köprü betiği buraya seslenir.
  ============================================================ */
  window.__oksBelge = {
    kapat: function (icPencere) {
      for (var i = YIGIN.length - 1; i >= 0; i--) {
        var p = YIGIN[i];
        if (!icPencere || (p._iframe && p._iframe.contentWindow === icPencere)) { p.kapat(); return; }
      }
      if (YIGIN.length) YIGIN[YIGIN.length - 1].kapat();
    },
    yazdir: function (icPencere) {
      for (var i = YIGIN.length - 1; i >= 0; i--) {
        var p = YIGIN[i];
        if (!icPencere || (p._iframe && p._iframe.contentWindow === icPencere)) { p.print(); return; }
      }
    },
    /* Test / hata ayıklama için: mobil katman şu an devrede mi? */
    etkinMi: darMi
  };

  /* ============================================================
     window.open SARMALAYICISI
     Yalnızca (a) dar ekranda ve (b) boş adresle çağrıldığında devreye
     girer. Diğer tüm durumlarda tarayıcının kendi window.open'ı çalışır.
  ============================================================ */
  var asilOpen = window.open;

  window.open = function (url, ad, ozellikler) {
    var bosMu = (url === undefined || url === null || url === '' || String(url) === 'about:blank');
    if (bosMu && darMi()) return new SahtePencere();
    return asilOpen.apply(window, arguments);
  };
})();
