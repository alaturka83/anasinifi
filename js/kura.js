/* ============================================================
   ŞUBE KURALARI
   karistir(), harfUret(), temizMetin() js/utils.js'te; escapeHtml(),
   gizliTC() js/validation.js ve js/utils.js'te; logKaydet(), STORAGE,
   idbYaz() js/storage.js'te; STATE js/state.js'te tanımlıdır.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/* ---- Öğrenci alanlarından türetilen küçük, saf (side-effect'siz) yardımcılar ----
   esitDagilimYap() içinde tekrar tekrar kullanıldığı için üst seviyeye taşındı;
   böylece hem fonksiyon kısalır hem de bu alan okumaları tek yerden yönetilir. */
function ogrenciIlkIsmi(o){ return temizMetin((o.adSoyad||'').trim().split(/\s+/)[0]||''); }
function ogrenciOzelDurumluMu(o){ const d = temizMetin(o.ozelDurum||''); return d !== '' && d !== 'yok'; }
function ogrenciYabanciMi(o){ return temizMetin(o.uyruk||'') === 'yabanci'; }
function ogrenciDogumAyi(o){ const d = new Date(o.dogumTarihi); return isNaN(d) ? -1 : d.getMonth(); }
function ogrenciCinsiyetTemiz(o){ return temizMetin(o.cinsiyet||'') || 'belirsiz'; }

/* ---- Veri hazırlama: kısıtlı/dengeyi bozabilecek öğrencileri (özel durum,
   yabancı uyruk, sık tekrar eden isim) önce işlenecek şekilde sıralar ---- */
function kuraIslemSirasiOlustur(ogrenciler){
  const isimFrek = {};
  ogrenciler.forEach(o=>{ const n = ogrenciIlkIsmi(o); isimFrek[n] = (isimFrek[n]||0)+1; });
  /* Aynı ada sahip öğrenciler ard arda işlenmelidir ki şubelere dağıtılabilsinler.
     Bunun için isimleri ALFABETİK sıralamak, çekilişin büyük bölümünü sabitler:
     gerçek bir sınıfta ilk adların çoğu en az iki kez tekrar ettiğinden liste
     neredeyse tamamen alfabetik hâle gelir ve her çekilişte aynı öğrenciler aynı
     sırada, dolayısıyla çoğunlukla aynı şubelere düşer. Bunun yerine isimlerin
     KENDİ ARALARINDAKİ sırası her çekilişte yeniden karıştırılır: aynı adlılar
     yine yan yana işlenir (dağıtım kalitesi korunur) ama hangi adın önce geleceği
     her seferinde değişir. */
  const isimSirasi = {};
  karistir(Object.keys(isimFrek)).forEach((isim, i)=>{ isimSirasi[isim] = i; });
  return karistir(ogrenciler).sort((a,b)=>{
    const oz = (ogrenciOzelDurumluMu(b)?1:0) - (ogrenciOzelDurumluMu(a)?1:0); if(oz) return oz;
    const uy = (ogrenciYabanciMi(b)?1:0) - (ogrenciYabanciMi(a)?1:0);         if(uy) return uy;
    const fa = isimFrek[ogrenciIlkIsmi(a)]||0, fb = isimFrek[ogrenciIlkIsmi(b)]||0;
    if(fb !== fa) return fb - fa;
    if(fa > 1){ const n = isimSirasi[ogrenciIlkIsmi(a)] - isimSirasi[ogrenciIlkIsmi(b)]; if(n) return n; }
    /* Buraya kadar eşit olan öğrenciler (özel durumu/yabancı uyruğu olmayan ve
       ismi tekrar etmeyen çoğunluk) KARIŞTIRILMIŞ sırada kalır: Array.sort
       kararlı olduğundan yukarıdaki karistir() sonucu korunur. Eskiden burada
       doğum ayına göre bir sıralama daha vardı; bu, çekilişlerin büyük bölümünü
       deterministik hâle getiriyordu. Doğum ayı dengesi zaten şube seçim
       skorunda (s.ay * 50) hesaba katılıyor. */
    return 0;
  });
}

/* ---- Bir öğrencinin hangi kura grubuna girdiği. 4 Yaş işaretli öğrenciler,
   Sabah/Öğle seçiminden BAĞIMSIZ olarak kendi kurasına girer. ---- */
function ogrenciKuraGrubu(o){ return (o && o.dortYas) ? 'DortYas' : ((o && o.grup) || ''); }
function kuraGrupEtiketi(g){ return g==='DortYas' ? '4 Yaş Grubu' : g; }

/* ---- Kayıt: tek bir öğrenci için en uygun şubeyi seçer. ---- */
function ogrenciIcinEnUygunSubeyiSec(o, say, yasakli){
  yasakli = yasakli || new Set();
  const c = ogrenciCinsiyetTemiz(o);
  let enAz = Infinity;
  say.forEach((s,i)=>{ if(yasakli.has(i)) return; enAz = Math.min(enAz, s.cins[c]||0); });
  if(enAz === Infinity) return -1;
  let adaylar = [];
  say.forEach((s,i)=>{ if(!yasakli.has(i) && (s.cins[c]||0) === enAz) adaylar.push(i); });
  adaylar = karistir(adaylar);

  let enIyi = adaylar[0], enIyiSkor = Infinity;
  adaylar.forEach(i=>{
    const s = say[i];
    let skor = 0;
    if(ogrenciOzelDurumluMu(o)) skor += s.ozel * 1000;
    if(ogrenciYabanciMi(o))     skor += s.yabanci * 300;
    skor += (s.isim[ogrenciIlkIsmi(o)]||0) * 500;
    skor += (s.ay[ogrenciDogumAyi(o)]||0) * 50;
    skor += s.toplam * 5;
    if(skor < enIyiSkor){ enIyiSkor = skor; enIyi = i; }
  });
  return enIyi;
}

/**
 * Öğrencileri dengeli dağıtım algoritmasıyla şubelere ayırır.
 * Kısıtlamalar şu sırayla uygulanır: (0) "ayrı olsun" ve "öğretmen hariç"
 * haritaları çıkarılır, (1) öğretmene atananlar yerleştirilir, (2) "birlikte
 * olsun" grupları — hariç tutulan şubelerden kaçınarak — yerleştirilir,
 * (3) kalanlar dengeli biçimde dağıtılır, (4) şube mevcutları eşitlenir.
 * Son adım, kısıtlamayla yeri sabitlenmiş öğrencilere DOKUNMAZ.
 */
function esitDagilimYap(ogrenciler, subeSayisi, kisit, ihlalRapor, grupAdi, harfBaslangic){
  harfBaslangic = harfBaslangic || 0;
  /* Geçersiz/negatif/26 üstü şube sayısı en az 1'e çekilir: aksi halde şube dizisi
     boş kalır ve TÜM öğrenciler sessizce kaybolurdu (çağıran taraf da ayrıca
     kuraSubeSayisiOku() ile sınırlandırır). */
  subeSayisi = Math.max(1, Math.min(26, parseInt(subeSayisi, 10) || 1));
  const subeler = Array.from({length:subeSayisi}, ()=>[]);
  if(!ogrenciler.length) return subeler;

  const say = subeler.map(()=>({ toplam:0, cins:{}, ay:{}, isim:{}, yabanci:0, ozel:0 }));
  kisit = kisit || {birlikte:[], ayri:[], ata:[], haric:[]};
  ihlalRapor = ihlalRapor || [];
  const ogrenciMap = {}; ogrenciler.forEach(o=>{ ogrenciMap[o.id] = o; });
  const yerlesimSube = {};
  /* Not/rapor metinlerinde doğru şube adı: 4 Yaş şubeleri "4 Yaş A" biçiminde
     adlandırılır, Sabah/Öğle şubeleri harf sırasına göre. */
  const subeEtiketi = i => grupAdi==='DortYas' ? dortYasHarfUret(i) : harfUret(harfBaslangic+i);

  /* Kısıtlama nedeniyle yeri SABİTLENMİŞ öğrenciler. Son dengeleme adımı
     bunları taşımaz — eskiden taşıyordu ve "öğretmene atandı" / "birlikte
     yerleştirildi" notları gerçeği yansıtmıyordu. */
  const kilitliIdler = new Set();

  function sayacGuncelle(o, subeIndex, yon){
    const s = say[subeIndex];
    const c = ogrenciCinsiyetTemiz(o);
    s.toplam += yon;
    s.cins[c] = (s.cins[c]||0) + yon;
    s.ay[ogrenciDogumAyi(o)] = (s.ay[ogrenciDogumAyi(o)]||0) + yon;
    s.isim[ogrenciIlkIsmi(o)] = (s.isim[ogrenciIlkIsmi(o)]||0) + yon;
    if(ogrenciYabanciMi(o)) s.yabanci += yon;
    if(ogrenciOzelDurumluMu(o)) s.ozel += yon;
  }
  function ogrenciYerlestir(o, subeIndex){
    subeler[subeIndex].push(o);
    yerlesimSube[o.id] = subeIndex;
    sayacGuncelle(o, subeIndex, +1);
  }

  const yerlesmisIdler = new Set();

  /* 0) "Ayrı olsun" ve "Öğretmen hariç" haritaları.
     ÖNEMLİ: Bu haritalar artık EN BAŞTA kuruluyor; eskiden "birlikte" ve
     "öğretmene ata" adımlarından SONRA kurulduğu için o adımlar hariç tutulan
     şubeleri görmüyordu. */
  const ayriPartner = {};
  (kisit.ayri||[]).forEach(grup=>{
    const buSettekiler = grup.ogrenciIdler.filter(id=>ogrenciMap[id]);
    if(buSettekiler.length < 2) return;
    buSettekiler.forEach(id=>{ ayriPartner[id] = (ayriPartner[id]||[]).concat(buSettekiler.filter(x=>x!==id)); });
  });
  const haricYasakli = {};
  (kisit.haric||[]).forEach(grup=>{
    if(grup.grup !== grupAdi || grup.subeIndex<0 || grup.subeIndex>=subeSayisi) return;
    grup.ogrenciIdler.forEach(id=>{
      if(!ogrenciMap[id]) return;
      if(!haricYasakli[id]) haricYasakli[id] = new Set();
      haricYasakli[id].add(grup.subeIndex);
    });
  });
  const haricSubeleri = id => haricYasakli[id] || new Set();

  /* 1) Öğretmene Ata — aynı öğrenci birden fazla atama kaydında geçiyorsa
     YALNIZCA İLKİ uygulanır (eskiden öğrenci iki şubede birden çıkıyordu). */
  (kisit.ata||[]).forEach(grup=>{
    if(grup.grup !== grupAdi || grup.subeIndex<0 || grup.subeIndex>=subeSayisi) return;
    const uyeler = grup.ogrenciIdler.map(id=>ogrenciMap[id]).filter(Boolean);
    if(!uyeler.length) return;
    const yeniUyeler = uyeler.filter(o=>!yerlesmisIdler.has(o.id));
    const zatenAtanmis = uyeler.filter(o=>yerlesmisIdler.has(o.id));
    if(zatenAtanmis.length){
      ihlalRapor.push('"'+zatenAtanmis.map(u=>u.adSoyad).join(', ')+'" daha önce başka bir atama kaydıyla yerleştirildiği için bu atama kaydı ('+subeEtiketi(grup.subeIndex)+' Şubesi'+(grup.ogretmenAdSnapshot?' — '+grup.ogretmenAdSnapshot:'')+') uygulanmadı.');
    }
    if(!yeniUyeler.length) return;
    yeniUyeler.forEach(o=>{ ogrenciYerlestir(o, grup.subeIndex); yerlesmisIdler.add(o.id); kilitliIdler.add(o.id); });
    ihlalRapor.push('"'+yeniUyeler.map(u=>u.adSoyad).join(', ')+'" öğretmene atama kısıtlaması nedeniyle '+subeEtiketi(grup.subeIndex)+' Şubesi'+(grup.ogretmenAdSnapshot?' ('+grup.ogretmenAdSnapshot+')':'')+'\'ne yerleştirildi.');
  });

  /* 2) Birlikte grupları */
  (kisit.birlikte||[]).forEach(grup=>{
    const uyeler = grup.ogrenciIdler.map(id=>ogrenciMap[id]).filter(Boolean);
    if(uyeler.length < 2) return;
    if(uyeler.length !== grup.ogrenciIdler.length){
      ihlalRapor.push('"'+uyeler.map(u=>u.adSoyad).join(', ')+'" birlikte grubundaki '+(grup.ogrenciIdler.length-uyeler.length)+' öğrenci farklı bir grupta (Sabah/Öğle/4 Yaş), yedekte veya silinmiş olduğu için kısıtlama yalnızca bu gruptakiler için uygulandı.');
    }
    const yerlesmemisUyeler = uyeler.filter(o=>!yerlesmisIdler.has(o.id));
    if(!yerlesmemisUyeler.length) return;

    /* Üyelerden biri "öğretmene ata" ile zaten yerleştirilmişse grup ona katılır.
       Birden fazla üye FARKLI şubelere atanmışsa bu kısıt çelişkilidir; ilki
       esas alınır ve durum rapora yazılır. */
    const sabitSubeler = [...new Set(uyeler.map(o=>yerlesimSube[o.id]).filter(i=>i!==undefined))];
    if(sabitSubeler.length > 1){
      ihlalRapor.push('"'+uyeler.map(u=>u.adSoyad).join(', ')+'" birlikte grubunun üyeleri farklı şubelere ('+sabitSubeler.map(i=>subeEtiketi(i)+' Şubesi').join(', ')+') atandığı için grup birlikte tutulamadı.');
    }

    let enIyi;
    if(sabitSubeler.length){
      enIyi = sabitSubeler[0];
    } else {
      /* Hariç tutulan şubelerden ve "ayrı olsun" partnerlerinin bulunduğu
         şubelerden kaçınılır; hiç uygun şube kalmazsa kısıt gevşetilip
         durum rapora yazılır. */
      const yasakli = new Set();
      yerlesmemisUyeler.forEach(o=>{
        haricSubeleri(o.id).forEach(i=>yasakli.add(i));
        (ayriPartner[o.id]||[]).forEach(pid=>{ if(yerlesimSube[pid]!==undefined) yasakli.add(yerlesimSube[pid]); });
      });
      let adaylar = [];
      for(let i=0;i<subeSayisi;i++){ if(!yasakli.has(i)) adaylar.push(i); }
      if(!adaylar.length){
        adaylar = Array.from({length:subeSayisi}, (_,i)=>i);
        ihlalRapor.push('"'+yerlesmemisUyeler.map(u=>u.adSoyad).join(', ')+'" için "birlikte olsun" ile "öğretmen hariç"/"ayrı olsun" kısıtlamaları çeliştiğinden birlikte tutulmaya öncelik verildi.');
      }
      let enIyiSkor = Infinity; enIyi = adaylar[0];
      adaylar.forEach(i=>{
        let skor = 0;
        yerlesmemisUyeler.forEach(o=>{
          const s = say[i];
          if(ogrenciOzelDurumluMu(o)) skor += s.ozel * 1000;
          if(ogrenciYabanciMi(o))     skor += s.yabanci * 300;
          skor += (s.isim[ogrenciIlkIsmi(o)]||0) * 500;
          skor += (s.ay[ogrenciDogumAyi(o)]||0) * 50;
        });
        skor += say[i].toplam * 5 * yerlesmemisUyeler.length;
        if(skor < enIyiSkor){ enIyiSkor = skor; enIyi = i; }
      });
    }
    yerlesmemisUyeler.forEach(o=>{ ogrenciYerlestir(o, enIyi); yerlesmisIdler.add(o.id); kilitliIdler.add(o.id); });
    uyeler.forEach(o=>kilitliIdler.add(o.id));
    if(uyeler.length > 1) ihlalRapor.push('"'+uyeler.map(u=>u.adSoyad).join(', ')+'" birlikte olacak şekilde '+subeEtiketi(enIyi)+' Şubesi\'ne yerleştirildi.');
  });

  /* 3) Geri kalan öğrenciler */
  const kalanlar = ogrenciler.filter(o=>!yerlesmisIdler.has(o.id));
  const sirali = kuraIslemSirasiOlustur(kalanlar);

  sirali.forEach(o=>{
    const yasakli = new Set((ayriPartner[o.id]||[]).map(id=>yerlesimSube[id]).filter(i=>i!==undefined));
    haricSubeleri(o.id).forEach(i=>yasakli.add(i));
    let enIyi = ogrenciIcinEnUygunSubeyiSec(o, say, yasakli);
    if(enIyi === -1){
      enIyi = ogrenciIcinEnUygunSubeyiSec(o, say);
      ihlalRapor.push(o.adSoyad+' için "ayrı olsun"/"öğretmen hariç" kısıtlaması, mevcut şube sayısı yetersiz kaldığından tam uygulanamadı.');
    }
    ogrenciYerlestir(o, enIyi);
  });

  /* 4) Son dengeleme — şube mevcutlarını eşitler.
     (a) Kısıtlamayla yeri sabitlenmiş öğrenciler taşınmaz,
     (b) hedef şube o öğrenci için "hariç" ise veya orada bir "ayrı olsun"
         partneri varsa taşınmaz,
     (c) cinsiyet koşulu artık "tek adımda tam eşitle" değil, "cinsiyet
         dengesini bozma" — eskiden 4 ve üzeri mevcut farkında hiçbir aday
         koşulu sağlayamadığı için dengeleme hiç çalışmıyordu. */
  (function subeTopluDengele(){
    if(subeSayisi < 2) return;
    let guvenlik = subeSayisi * ogrenciler.length * 2;
    while(guvenlik-- > 0){
      let maxI = 0, minI = 0;
      subeler.forEach((s,i)=>{
        if(s.length > subeler[maxI].length) maxI = i;
        if(s.length < subeler[minI].length) minI = i;
      });
      if(subeler[maxI].length - subeler[minI].length <= 1) break;

      const adayIdx = subeler[maxI].findIndex(o=>{
        if(kilitliIdler.has(o.id)) return false;
        if(haricSubeleri(o.id).has(minI)) return false;
        if((ayriPartner[o.id]||[]).some(pid=>yerlesimSube[pid] === minI)) return false;
        const c = ogrenciCinsiyetTemiz(o);
        const eskiFark = Math.abs((say[maxI].cins[c]||0) - (say[minI].cins[c]||0));
        const yeniFark = Math.abs(((say[maxI].cins[c]||0) - 1) - ((say[minI].cins[c]||0) + 1));
        return yeniFark <= Math.max(1, eskiFark);
      });
      if(adayIdx === -1) break;

      const [o] = subeler[maxI].splice(adayIdx, 1);
      sayacGuncelle(o, maxI, -1);
      subeler[minI].push(o);
      yerlesimSube[o.id] = minI;
      sayacGuncelle(o, minI, +1);
    }
    const fark = Math.max(...subeler.map(s=>s.length)) - Math.min(...subeler.map(s=>s.length));
    if(fark > 1){
      ihlalRapor.push('Şube mevcutları tam eşitlenemedi (en kalabalık ve en az kalabalık şube arasında '+fark+' kişi fark var); manuel kısıtlamalar (öğretmene ata / birlikte olsun / hariç tut) buna izin vermedi.');
    }
  })();

  subeler.forEach(s=>s.sort((a,b)=>a.adSoyad.localeCompare(b.adSoyad,'tr')));
  return subeler;
}

/* ============================================================
   KURA ÖNCESİ KISIT DENETİMİ
   esitDagilimYap() her grubu (Sabah / Öğle / 4 Yaş) ayrı ayrı işlediği için,
   bir grubun DIŞINDA kalan kısıtlamaları göremez ve sessizce atlar. Bu
   fonksiyon, çekilişten önce kısıt listesinin tamamını bir kez inceleyip
   uygulanamayacak veya çelişen kayıtları kullanıcıya not olarak bildirir.
   @param {object} kisit - kuraKisitYukle() çıktısı.
   @param {string[]} kapsam - bu çekilişte işlenen gruplar (ör. ['Sabah','Öğle']).
   @param {object} subeSayilari - grup adı → o an geçerli şube sayısı.
   @param {string[]} notlar - bulunan sorunların ekleneceği dizi.
============================================================ */
function kuraKisitlariDenetle(kisit, kapsam, subeSayilari, notlar){
  kisit = kisit || {birlikte:[], ayri:[], ata:[], haric:[]};
  const aktifMap = {};
  OGRENCILER.filter(o=>!o.yedek).forEach(o=>{ aktifMap[o.id] = o; });
  const adiyla = id => { const o = OGRENCILER.find(x=>x.id===id); return o ? o.adSoyad : '(silinmiş kayıt)'; };

  /* 1) "Birlikte olsun" / "Ayrı olsun" grupları farklı kura gruplarına yayılmışsa
     hiçbir çekilişte uygulanamaz — eskiden hiç uyarı verilmiyordu. */
  [['birlikte','Birlikte olsun'], ['ayri','Ayrı olsun']].forEach(([tip, etiket])=>{
    (kisit[tip]||[]).forEach(grup=>{
      const idler = grup.ogrenciIdler || [];
      const uyeler = idler.map(id=>aktifMap[id]).filter(Boolean);
      const gruplar = [...new Set(uyeler.map(ogrenciKuraGrubu))];
      if(!gruplar.some(g=>kapsam.includes(g))) return; // bu çekilişi ilgilendirmiyor
      const eksik = idler.length - uyeler.length;
      if(eksik){
        notlar.push('"'+idler.map(adiyla).join(', ')+'" — '+etiket+' grubundaki '+eksik+' öğrenci silinmiş veya yedek listesinde olduğundan kısıt eksik uygulandı.');
      }
      if(gruplar.length > 1){
        notlar.push('"'+uyeler.map(u=>u.adSoyad).join(', ')+'" — '+etiket+' grubunun üyeleri farklı kura gruplarında ('+gruplar.map(kuraGrupEtiketi).join(' / ')+') olduğu için bu kısıt UYGULANAMAZ; her grup kendi içinde ayrı kura ile dağıtılır.');
      } else if(uyeler.length < 2){
        notlar.push('"'+idler.map(adiyla).join(', ')+'" — '+etiket+' grubunda kuraya katılan yalnızca 1 öğrenci kaldığı için kısıt uygulanmadı.');
      }
    });
  });

  /* 2) Aynı öğrenciler hem "Birlikte" hem "Ayrı" listesinde mi? */
  (kisit.birlikte||[]).forEach(b=>{
    (kisit.ayri||[]).forEach(a=>{
      const ortak = (b.ogrenciIdler||[]).filter(id=>(a.ogrenciIdler||[]).includes(id) && aktifMap[id]);
      if(ortak.length >= 2 && ortak.some(id=>kapsam.includes(ogrenciKuraGrubu(aktifMap[id])))){
        notlar.push('"'+ortak.map(adiyla).join(', ')+'" hem "Birlikte olsun" hem "Ayrı olsun" listesinde; çelişen bu kısıtta "Birlikte olsun" uygulandı.');
      }
    });
  });

  /* 3) "Öğretmene Ata": şube sayısı dışında kalan ve mükerrer atamalar */
  const ataSube = {};
  (kisit.ata||[]).forEach(grup=>{
    if(!kapsam.includes(grup.grup)) return;
    const n = subeSayilari[grup.grup] || 0;
    const adlar = (grup.ogrenciIdler||[]).map(adiyla).join(', ');
    if(grup.subeIndex < 0 || grup.subeIndex >= n){
      notlar.push('"'+adlar+'" için yapılan öğretmene atama'+(grup.ogretmenAdSnapshot?' ('+grup.ogretmenAdSnapshot+')':'')+', seçilen şube şu anki '+kuraGrupEtiketi(grup.grup)+' şube sayısının ('+n+') dışında kaldığı için UYGULANMADI. Şube sayısını artırın veya atamayı yeniden yapın.');
      return;
    }
    (grup.ogrenciIdler||[]).forEach(id=>{
      if(!aktifMap[id]) return;
      if(ataSube[id] !== undefined && ataSube[id] !== grup.subeIndex){
        notlar.push(adiyla(id)+' birden fazla öğretmene atanmış; yalnızca ilk atama uygulandı. Gereksiz kaydı "Öğretmene Ata" listesinden kaldırın.');
      } else {
        ataSube[id] = grup.subeIndex;
      }
    });
  });

  /* 4) "Öğretmen Hariç": şube sayısı dışında kalanlar ve atama ile çelişenler */
  (kisit.haric||[]).forEach(grup=>{
    if(!kapsam.includes(grup.grup)) return;
    const n = subeSayilari[grup.grup] || 0;
    const adlar = (grup.ogrenciIdler||[]).map(adiyla).join(', ');
    if(grup.subeIndex < 0 || grup.subeIndex >= n){
      notlar.push('"'+adlar+'" için yapılan "öğretmen hariç" kaydı'+(grup.ogretmenAdSnapshot?' ('+grup.ogretmenAdSnapshot+')':'')+', seçilen şube şu anki '+kuraGrupEtiketi(grup.grup)+' şube sayısının ('+n+') dışında kaldığı için UYGULANMADI.');
      return;
    }
    (grup.ogrenciIdler||[]).forEach(id=>{
      if(!aktifMap[id]) return;
      if(ataSube[id] === grup.subeIndex){
        notlar.push(adiyla(id)+' aynı şubeye hem atanmış hem de o şubeden hariç tutulmuş; atama önceliklidir.');
      }
    });
  });
}

/* ---- Şube sayısı okuma: kutuya elle yazılan 0/negatif/26 üstü değerlerin
   öğrencilerin kaybolmasına veya harf sırasının bozulmasına yol açmaması için
   okurken sınırlandırılır ve kutuya düzeltilmiş hâli yazılır. ---- */
function kuraSubeSayisiOku(inputId){
  const el = document.getElementById(inputId);
  let v = parseInt(el && el.value, 10);
  if(!Number.isFinite(v)) v = 1;
  v = Math.max(1, Math.min(26, v));
  if(el && String(v) !== String(el.value)) el.value = v;
  return v;
}

/* ---- Şube Ayarları paneli ---- */
function subeDegistir(id, fark){
  const el = document.getElementById(id);
  let v = (parseInt(el.value)||1) + fark;
  v = Math.max(1, Math.min(26, v));
  el.value = v;
  kuraBilgiGuncelle();
}

/* ============================================================
   KAYITLI KURA SONUCUNU OKUMA VE TAZELEME
   Kura sonucu, çekildiği andaki öğrenci kayıtlarının bir kopyasını saklar.
   Aradan geçen sürede öğrenci silinebilir, adı düzeltilebilir, grubu
   değişebilir veya yeni kayıt eklenebilir. kuraOku(), saklanan kopyayı
   okurken her kaydı id'sinden güncel öğrenciyle eşleştirir; böylece hem
   ekranda/çıktıda güncel bilgi görünür hem de (localStorage'a yazılmayan)
   fotoğraflar resimli listede yeniden kullanılabilir. Karşılığı bulunmayan
   kayıtlar silinmiş sayılır ve "silinmisKayit" işaretiyle döner.
============================================================ */
function kuraSubeleriTazele(subeler, ogrenciIndeks){
  if(!Array.isArray(subeler)) return subeler;
  return subeler.map(liste => (liste||[]).map(o=>{
    if(!o || !o.id) return o;
    const guncel = ogrenciIndeks[o.id];
    return guncel ? guncel : Object.assign({}, o, {silinmisKayit:true});
  }));
}

/** Kayıtlı kura sonucunu okur ve güncel öğrenci kayıtlarıyla tazeler. Kura yoksa null döner. */
function kuraOku(){
  let k = null;
  try{ k = JSON.parse(STORAGE.getItem(LS_KEY_KURA)); }catch(e){}
  if(!k) return null;
  const indeks = {};
  OGRENCILER.forEach(o=>{ indeks[o.id] = o; });
  if(k.sabahSubeleri) k.sabahSubeleri = kuraSubeleriTazele(k.sabahSubeleri, indeks);
  if(k.ogleSubeleri) k.ogleSubeleri = kuraSubeleriTazele(k.ogleSubeleri, indeks);
  if(k.dortYasSubeleri) k.dortYasSubeleri = kuraSubeleriTazele(k.dortYasSubeleri, indeks);
  return k;
}

/**
 * Çekilmiş kura ile güncel öğrenci listesini karşılaştırıp bir "bu kura
 * güncel değil" uyarısı üretir (yoksa boş metin).
 * @param {Array} bolumler - [{liste: şubeDizisi, grup: 'Sabah'}] biçiminde.
 * @param {string} cekilmeTarihi - ISO tarih (varsa).
 */
function kuraTazelikUyarisiHTML(bolumler, cekilmeTarihi){
  const kuradakiIdler = new Set();
  let silinmis = 0, tasinmis = 0;
  const kapsam = [];
  bolumler.forEach(b=>{
    kapsam.push(b.grup);
    (b.liste||[]).forEach(sube=>(sube||[]).forEach(o=>{
      if(!o) return;
      kuradakiIdler.add(o.id);
      if(o.silinmisKayit){ silinmis++; return; }
      if(o.yedek || ogrenciKuraGrubu(o) !== b.grup) tasinmis++;
    }));
  });
  const yeni = OGRENCILER.filter(o=>!o.yedek && kapsam.includes(ogrenciKuraGrubu(o)) && !kuradakiIdler.has(o.id)).length;
  if(!silinmis && !tasinmis && !yeni) return '';
  const parcalar = [];
  if(yeni) parcalar.push(yeni+' yeni öğrenci bu kurada yer almıyor');
  if(silinmis) parcalar.push(silinmis+' öğrenci kayıtlardan silinmiş');
  if(tasinmis) parcalar.push(tasinmis+' öğrencinin grubu değişmiş veya yedeğe alınmış');
  const tarih = cekilmeTarihi ? (' ('+formatTarih(cekilmeTarihi)+' tarihinde çekildi)') : '';
  return `<div class="msg err" style="display:block; margin-bottom:14px;">
    ⚠️ <b>Bu kura sonucu güncel değil</b>${tarih}: ${parcalar.join(', ')}. Listeleri yazdırmadan önce kurayı yeniden çekmeniz önerilir.
  </div>`;
}

/* ============================================================
   KURA DÜĞMELERİNİN DURUMU — tek noktadan yönetim
   "Yazdır (Sınıf Bazında)" düğmesi hem Sabah/Öğle hem 4 Yaş kurasını
   bastığı için iki bölüm tarafından paylaşılır; bu yüzden görünürlüğü tek
   bir yerden hesaplanır. Eskiden görünürlük "k.sabahSubeleri var mı" gibi
   VARLIK kontrolüne bakıyordu; boş bir dizi ([]) de JavaScript'te "var"
   sayıldığından, kura temizlendikten sonra düğme ekranda kalabiliyordu.
   Artık dizi UZUNLUĞUNA bakılır ve 4 Yaş kurası temizlenince de güncellenir.
============================================================ */
function kuraDurumuOku(){
  const k = kuraOku();
  return {
    sabahVar: !!(k && (k.sabahSubeleri||[]).length),
    dortYasVar: !!(k && (k.dortYasSubeleri||[]).length)
  };
}

/** Paylaşılan "Yazdır (Sınıf Bazında)" düğmesini, yazdırılacak bir kura varsa gösterir. */
function kuraYazdirButonuGuncelle(){
  const btn = document.getElementById('kuraYazdirBtn');
  if(!btn) return;
  const d = kuraDurumuOku();
  btn.style.display = (d.sabahVar || d.dortYasVar) ? 'inline-block' : 'none';
  if(!d.sabahVar && !d.dortYasVar) elBosalt(document.getElementById('kuraPrintArea'));
}

/**
 * "Kurayı Çek" düğmelerini, o bölüm için çekilmiş bir kura varken kilitler:
 * yeni kura çekmeden önce mevcut sonucun bilinçli olarak temizlenmesi gerekir
 * (aksi halde çekilmiş ve belki de yazdırılmış bir dağılım farkında olmadan
 * eziliyordu). Rol kısıtı (Kullanıcı rolü) ayrıca korunur.
 */
function kuraCekButonDurumuGuncelle(){
  const d = kuraDurumuOku();
  const kisitli = (typeof rolKullanici === 'function') && rolKullanici();
  const ayarla = (id, kuraVar, mesaj)=>{
    const el = document.getElementById(id);
    if(!el) return;
    el.disabled = kisitli || kuraVar;
    el.classList.toggle('kura-kilitli', !kisitli && kuraVar);
    el.title = kisitli ? 'Bu işlem için Yönetici yetkisi gereklidir.' : (kuraVar ? mesaj : '');
  };
  ayarla('kuraCekBtn', d.sabahVar, 'Çekilmiş bir kura var. Yeni kura çekmek için önce "Kurayı Temizle" deyin.');
  ayarla('kuraDortYasCekBtn', d.dortYasVar, 'Çekilmiş bir 4 Yaş Grubu kurası var. Yeni kura çekmek için önce "4 Yaş Grubunu Temizle" deyin.');
}

function kuraGorunumuYenile(){
  const k = kuraOku();
  const temizleBtn = document.getElementById('kuraTemizleBtn');
  const ozetBtn = document.getElementById('kuraOzetGosterBtn');
  if(typeof kuraSubeSayisiGeriYukle === 'function') kuraSubeSayisiGeriYukle();
  if(k && (k.sabahSubeleri||[]).length){
    kuraSonucCiz(k.sabahSubeleri, k.ogleSubeleri);
    const ogr = typeof kuraOgretmenYukle === 'function' ? kuraOgretmenYukle() : {sabah:[], ogle:[]};
    if(!ogr.sabah.length) document.getElementById('kura_sabah').value = k.sabahSube;
    if(!ogr.ogle.length) document.getElementById('kura_ogle').value = k.ogleSube;
    if(temizleBtn) temizleBtn.style.display = 'inline-block';
    if(ozetBtn) ozetBtn.style.display = 'inline-block';
  } else {
    elBosalt(document.getElementById('kuraSonuc'));
    if(temizleBtn) temizleBtn.style.display = 'none';
    if(ozetBtn) ozetBtn.style.display = 'none';
  }
  kuraYazdirButonuGuncelle();
  kuraBilgiGuncelle();
  if(typeof kuraDortYasGorunumuYenile === 'function') kuraDortYasGorunumuYenile();
  kuraCekButonDurumuGuncelle();
}

/** "Mevcut Durum" ve "Şube Sayısı ve Öğretmen Adları" alt kartlarını
    aç/kapatır — yalnızca telefonda görsel etkisi var (bkz. css/mobile.css).
    Bu bölüm statik HTML'dir (yalnızca içindeki #kuraOzet gibi alanlar JS
    ile yeniden basılır, kart iskeleti değil); bu yüzden durumu ayrıca
    saklamaya gerek yok, sınıf doğrudan DOM üzerinde değişir. */
function kuraAltAcKapa(baslikEl){
  const blok = baslikEl.closest('.kura-alt-blok');
  if(!blok) return;
  const acikMi = blok.classList.toggle('is-open');
  baslikEl.setAttribute('aria-expanded', acikMi ? 'true' : 'false');
}

/** "Birlikte / Ayrı" ve "Öğretmene Ata / Hariç" sekmelerindeki her bir
    sütunu (Birlikte Olsun / Ayrı Olsun / Öğretmene Ata / Öğretmen Hariç
    Tut) aç/kapatır — yalnızca telefonda görsel etkisi var. Aynı sebeple
    (statik iskelet, yalnızca içerik JS ile yenilenir) durum doğrudan
    DOM'daki .is-open sınıfında tutulur. */
function kuraKolonAcKapa(baslikEl){
  const kolon = baslikEl.closest('.kura-kisit-kolon');
  if(!kolon) return;
  const acikMi = kolon.classList.toggle('is-open');
  baslikEl.setAttribute('aria-expanded', acikMi ? 'true' : 'false');
}

function kuraBilgiGuncelle(){
  const aktif = OGRENCILER.filter(o=>!o.yedek);
  const sabah = aktif.filter(o=>o.grup==='Sabah' && !o.dortYas);
  const ogle  = aktif.filter(o=>o.grup==='Öğle' && !o.dortYas);
  const cinsSay = list => ({
    e: list.filter(o=>temizMetin(o.cinsiyet)==='erkek').length,
    k: list.filter(o=>temizMetin(o.cinsiyet)==='kiz').length,
    oz: list.filter(o=>{ const d=temizMetin(o.ozelDurum||''); return d!=='' && d!=='yok'; }).length,
    yb: list.filter(o=>temizMetin(o.uyruk||'')==='yabanci').length
  });
  const s = cinsSay(sabah), g = cinsSay(ogle);
  const ozet = document.getElementById('kuraOzet');
  if(ozet){
    ozet.innerHTML = `
      <div class="kura-ozet-kutu"><div class="ico">☀️</div><div><div class="buyuk">${sabah.length}</div><div class="alt">Sabah Öğrencisi</div><div class="detay">${s.e} erkek · ${s.k} kız · ${s.oz} özel · ${s.yb} yabancı</div></div></div>
      <div class="kura-ozet-kutu"><div class="ico">🌙</div><div><div class="buyuk">${ogle.length}</div><div class="alt">Öğle Öğrencisi</div><div class="detay">${g.e} erkek · ${g.k} kız · ${g.oz} özel · ${g.yb} yabancı</div></div></div>
      <div class="kura-ozet-kutu"><div class="ico">👥</div><div><div class="buyuk">${aktif.length}</div><div class="alt">Toplam (Yedek Hariç)</div><div class="detay">Yedekler kuraya katılmaz</div></div></div>
    `;
  }
  const nSabah = Math.max(1, parseInt(document.getElementById('kura_sabah').value)||1);
  const nOgle  = Math.max(1, parseInt(document.getElementById('kura_ogle').value)||1);
  const aralik = (adet, n) => {
    if(adet===0) return 'öğrenci yok';
    const alt = Math.floor(adet/n), ust = Math.ceil(adet/n);
    return alt===ust ? `şube başına ${alt} öğrenci` : `şube başına ${alt}–${ust} öğrenci`;
  };
  const sb = document.getElementById('kuraSabahBilgi');
  const ob = document.getElementById('kuraOgleBilgi');
  /* Şube adları A–Z harfleriyle verildiğinden sabah+öğle toplamı 26'yı aşamaz;
     aşarsa harf üretimi bozulur, bu yüzden kullanıcı çekilişten önce uyarılır. */
  const harfTasmasi = (nSabah + nOgle) > 26;
  if(sb) sb.textContent = nSabah+' şube ('+Array.from({length:nSabah},(_,i)=>harfUret(i)).join(', ')+') → '+aralik(sabah.length, nSabah);
  if(ob) ob.textContent = harfTasmasi
    ? '⚠️ Sabah ve öğle şubelerinin toplamı en fazla 26 olabilir (şu an '+(nSabah+nOgle)+').'
    : nOgle+' şube ('+Array.from({length:nOgle},(_,i)=>harfUret(nSabah+i)).join(', ')+') → '+aralik(ogle.length, nOgle);
  if(typeof kuraOgretmenAlanlariRenderla === 'function') kuraOgretmenAlanlariRenderla();
  if(typeof kuraDortYasBilgiGuncelle === 'function') kuraDortYasBilgiGuncelle();
}

function kuraTemizle(){
  if(!yetkiVarMi('kuraCek')){ toast('Bu işlem için Yönetici yetkisi gereklidir.','err'); return; }
  if(!confirm('Çekilmiş kura sonucu silinsin mi? Öğrenci kayıtlarınız etkilenmez.')) return;
  const mevcut = STATE.kura;
  if(mevcut && (mevcut.dortYasSubeleri && mevcut.dortYasSubeleri.length)){
    const kalan = {dortYasSubeleri: mevcut.dortYasSubeleri, dortYasSube: mevcut.dortYasSube, dortYasKisitNotlari: mevcut.dortYasKisitNotlari};
    STATE.kura = kalan;
    kuraKaydet(kalan);
  } else {
    kuraTemizleKaydet();
  }
  kuraGorunumuYenile();
  toast('Kura sonucu temizlendi.');
}

function kuraCek(){
  if(!yetkiVarMi('kuraCek')){ toast('Bu işlem için Yönetici yetkisi gereklidir.','err'); return; }
  if(kuraDurumuOku().sabahVar){
    toast('Zaten çekilmiş bir kura var. Yeni kura çekmeden önce "🗑️ Kurayı Temizle" ile mevcut sonucu silin.','err');
    return;
  }
  if(!confirm('Sınıf Kuralarını Çekmek İster Misiniz?')) return;
  const sabahSube = kuraSubeSayisiOku('kura_sabah');
  const ogleSube = kuraSubeSayisiOku('kura_ogle');
  /* Öğle şubelerinin harfleri sabah şubelerinin devamından gider (A, B → C, D...);
     toplam 26'yı aşarsa harf üretimi bozulacağı için baştan engellenir. */
  if(sabahSube + ogleSube > 26){
    toast('Sabah ve öğle şubelerinin toplamı en fazla 26 olabilir (şube adları A–Z harfleriyle verilir). Şu an '+(sabahSube+ogleSube)+' şube seçili.','err');
    return;
  }
  const aktif = OGRENCILER.filter(o=>!o.yedek);
  if(aktif.length===0){ toast('Kuraya katılacak öğrenci yok.','err'); return; }
  const sabahciList = aktif.filter(o=>o.grup==='Sabah' && !o.dortYas);
  const oglenciList = aktif.filter(o=>o.grup==='Öğle' && !o.dortYas);
  if(sabahciList.length===0 && oglenciList.length===0){
    toast('Kuraya katılacak Sabah/Öğle öğrencisi yok — aktif öğrencilerin tamamı 4 Yaş Grubu\'nda. Bunun için "4 Yaş Grubu Kurası"nı kullanın.','err');
    return;
  }
  const kisit = kuraKisitYukle();
  const kisitNotlari = [];
  kuraKisitlariDenetle(kisit, ['Sabah','Öğle'], {Sabah: sabahSube, 'Öğle': ogleSube}, kisitNotlari);
  const sabahSubeleri = esitDagilimYap(sabahciList, sabahSube, kisit, kisitNotlari, 'Sabah', 0);
  const ogleSubeleri = esitDagilimYap(oglenciList, ogleSube, kisit, kisitNotlari, 'Öğle', sabahSube);
  const mevcut = STATE.kura || {};
  STATE.kura = {...mevcut, sabahSubeleri, ogleSubeleri, sabahSube, ogleSube, kisitNotlari, cekilmeTarihi: new Date().toISOString()};
  if(!kuraKaydet(STATE.kura)) return;
  logKaydet('Kura çekildi', sabahSube+' sabah şubesi, '+ogleSube+' öğle şubesi — '+(sabahciList.length+oglenciList.length)+' öğrenci yerleştirildi.'+(kisitNotlari.length ? ' ('+kisitNotlari.length+' manuel kısıtlama notu var.)' : ''));
  kuraAnimasyonBaslat(sabahSubeleri, ogleSubeleri, sabahSube);
}

function kuraSonucGoster(sabahSubeleri, ogleSubeleri){
  kuraSonucCiz(sabahSubeleri, ogleSubeleri);
  document.getElementById('kuraYazdirBtn').style.display='inline-block';
  document.getElementById('kuraTemizleBtn').style.display='inline-block';
  document.getElementById('kuraOzetGosterBtn').style.display='inline-block';
  kuraBilgiGuncelle();
  kuraCekButonDurumuGuncelle();
}

function kuraOzetTekrarGoster(){
  try{
    const k = kuraOku();
    if(!k || !k.sabahSubeleri){ toast('Gösterilecek bir kura sonucu yok.','err'); return; }
    kuraOzetGoster(k.sabahSubeleri, k.ogleSubeleri, k.kisitNotlari || []);
  }catch(e){ toast('Kura özeti okunamadı.','err'); }
}

function kuraDortYasOzetTekrarGoster(){
  try{
    const k = kuraOku();
    if(!k || !k.dortYasSubeleri || !k.dortYasSubeleri.length){ toast('Gösterilecek bir 4 Yaş Grubu kura sonucu yok.','err'); return; }
    kuraDortYasOzetGoster(k.dortYasSubeleri, k.dortYasKisitNotlari || []);
  }catch(e){ toast('4 Yaş Grubu kura özeti okunamadı.','err'); }
}

/* ---- Kura çekim simülasyonu ---- */
let KURA_ANIM = null;
let KURA_HIZ = 50;

function kuraHizCarpaniHesapla(v){
  const t = Math.max(0, Math.min(1, (v-1)/99));
  return 3.0 * Math.pow(0.12/3.0, t);
}
function kuraHizEtiketiHesapla(v){
  if(v<=10) return 'Çok Yavaş';
  if(v<=30) return 'Yavaş';
  if(v<=45) return 'Yavaş-Orta';
  if(v<=55) return 'Normal';
  if(v<=70) return 'Hızlı';
  if(v<=90) return 'Çok Hızlı';
  return 'Maksimum Hız';
}
function kuraHizGuncelle(v){
  KURA_HIZ = parseInt(v) || 50;
  const el = document.getElementById('kuraHizDeger');
  if(el) el.textContent = kuraHizEtiketiHesapla(KURA_HIZ);
}
function kuraAdimSuresiHesapla(toplamAdim){
  const taban = Math.max(45, Math.min(160, Math.round(9000/toplamAdim)));
  return Math.max(6, Math.round(taban * kuraHizCarpaniHesapla(KURA_HIZ)));
}
function kuraAnimasyonBaslat(sabahSubeleri, ogleSubeleri, sabahSube){
  const adimlar = [];
  sabahSubeleri.forEach((ogr,i)=> ogr.forEach(o=> adimlar.push({ad:o.adSoyad, cip:'sabah_'+i, etiket:harfUret(i)+' Şubesi (Sabah)'})));
  ogleSubeleri.forEach((ogr,i)=> ogr.forEach(o=> adimlar.push({ad:o.adSoyad, cip:'ogle_'+i, etiket:harfUret(sabahSube+i)+' Şubesi (Öğle)'})));
  for(let i=adimlar.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [adimlar[i],adimlar[j]]=[adimlar[j],adimlar[i]]; }

  const cipler = document.getElementById('kuraAnimSubeler');
  let cipHtml = '';
  sabahSubeleri.forEach((_,i)=> cipHtml += `<div class="kura-anim-cip" id="cip_sabah_${i}"><div class="cip-ad">${harfUret(i)} · Sabah</div><div class="cip-sayi" id="cipsayi_sabah_${i}">0</div></div>`);
  ogleSubeleri.forEach((_,i)=> cipHtml += `<div class="kura-anim-cip" id="cip_ogle_${i}"><div class="cip-ad">${harfUret(sabahSube+i)} · Öğle</div><div class="cip-sayi" id="cipsayi_ogle_${i}">0</div></div>`);
  cipler.innerHTML = cipHtml;

  document.getElementById('kuraAnimBaslik').textContent = '🎲 Kura Çekiliyor…';
  document.getElementById('kuraAnimIsim').textContent = '—';
  document.getElementById('kuraAnimIsim').style.animationPlayState = 'running';
  elMetinYaz(document.getElementById('kuraAnimHedef'), '\u00A0');
  document.getElementById('kuraAnimBar').style.width = '0%';
  document.getElementById('kuraAnimSayac').textContent = '0 / '+adimlar.length+' öğrenci yerleşti';
  elBosalt(document.getElementById('kuraKonfeti'));
  document.getElementById('kuraAnimHizliBtn').style.display = 'inline-block';
  document.getElementById('kuraAnimKapatBtn').style.display = 'none';
  document.getElementById('kuraHizSlider').value = 50;
  kuraHizGuncelle(50);
  document.getElementById('kuraAnimBg').classList.add('show');
  animLogRenderla('kuraAnimLog', [], 'Çekiliş başlıyor…');
  sesDurumGuncelle();
  sesAmbiyansBaslat();

  KURA_ANIM = { adimlar, i:0, sayilar:{}, sabahSubeleri, ogleSubeleri, timer:null, log:[], baslangic:performance.now(), tur:'esas' };
  kuraAnimAdimIsle();
}

function kuraAnimAdimIsle(){
  const st = KURA_ANIM;
  if(!st) return;
  if(st.i >= st.adimlar.length){ kuraAnimBitir(); return; }
  const a = st.adimlar[st.i];
  st.sayilar[a.cip] = (st.sayilar[a.cip]||0)+1;
  document.getElementById('kuraAnimIsim').textContent = a.ad;
  document.getElementById('kuraAnimHedef').textContent = '→ '+a.etiket;
  const sayiEl = document.getElementById('cipsayi_'+a.cip);
  if(sayiEl) sayiEl.textContent = st.sayilar[a.cip];
  document.querySelectorAll('.kura-anim-cip.vurgu').forEach(c=>c.classList.remove('vurgu'));
  const cipEl = document.getElementById('cip_'+a.cip);
  if(cipEl) cipEl.classList.add('vurgu');
  st.i++;
  st.log.unshift({ikon:'✅', ad:a.ad, hedef:a.etiket});
  if(st.log.length>5) st.log.length = 5;
  animLogRenderla('kuraAnimLog', st.log, 'Çekiliş başlıyor…');
  document.getElementById('kuraAnimBar').style.width = Math.round(st.i/st.adimlar.length*100)+'%';
  const gecenSn = (performance.now()-st.baslangic)/1000;
  const kalanSn = st.i>0 ? (gecenSn/st.i)*(st.adimlar.length-st.i) : 0;
  const kalanEtiket = st.i < st.adimlar.length ? ' · Tahmini kalan: '+sureEtiketi(kalanSn) : '';
  document.getElementById('kuraAnimSayac').textContent = st.i+' / '+st.adimlar.length+' öğrenci yerleşti'+kalanEtiket;
  sesTik();
  st.timer = setTimeout(kuraAnimAdimIsle, kuraAdimSuresiHesapla(st.adimlar.length));
}

function kuraAnimasyonBaslatDortYas(dortYasSubeleri){
  const adimlar = [];
  dortYasSubeleri.forEach((ogr,i)=> ogr.forEach(o=> adimlar.push({ad:o.adSoyad, cip:'dortyas_'+i, etiket:dortYasHarfUret(i)+' Şubesi (4 Yaş Grubu)'})));
  for(let i=adimlar.length-1;i>0;i--){ const j=Math.floor(Math.random()*(i+1)); [adimlar[i],adimlar[j]]=[adimlar[j],adimlar[i]]; }

  const cipler = document.getElementById('kuraAnimSubeler');
  let cipHtml = '';
  dortYasSubeleri.forEach((_,i)=> cipHtml += `<div class="kura-anim-cip" id="cip_dortyas_${i}"><div class="cip-ad">${dortYasHarfUret(i)}</div><div class="cip-sayi" id="cipsayi_dortyas_${i}">0</div></div>`);
  cipler.innerHTML = cipHtml;

  document.getElementById('kuraAnimBaslik').textContent = '🎲 4 Yaş Grubu Kurası Çekiliyor…';
  document.getElementById('kuraAnimIsim').textContent = '—';
  document.getElementById('kuraAnimIsim').style.animationPlayState = 'running';
  elMetinYaz(document.getElementById('kuraAnimHedef'), '\u00A0');
  document.getElementById('kuraAnimBar').style.width = '0%';
  document.getElementById('kuraAnimSayac').textContent = '0 / '+adimlar.length+' öğrenci yerleşti';
  elBosalt(document.getElementById('kuraKonfeti'));
  document.getElementById('kuraAnimHizliBtn').style.display = 'inline-block';
  document.getElementById('kuraAnimKapatBtn').style.display = 'none';
  document.getElementById('kuraHizSlider').value = 50;
  kuraHizGuncelle(50);
  document.getElementById('kuraAnimBg').classList.add('show');
  animLogRenderla('kuraAnimLog', [], 'Çekiliş başlıyor…');
  sesDurumGuncelle();
  sesAmbiyansBaslat();

  KURA_ANIM = { adimlar, i:0, sayilar:{}, dortYasSubeleri, timer:null, log:[], baslangic:performance.now(), tur:'dortyas' };
  kuraAnimAdimIsle();
}

function kuraAnimHizliBitir(){
  const st = KURA_ANIM;
  if(!st) return;
  if(st.timer) clearTimeout(st.timer);
  for(; st.i < st.adimlar.length; st.i++){
    const a = st.adimlar[st.i];
    st.sayilar[a.cip] = (st.sayilar[a.cip]||0)+1;
    const sayiEl = document.getElementById('cipsayi_'+a.cip);
    if(sayiEl) sayiEl.textContent = st.sayilar[a.cip];
  }
  document.getElementById('kuraAnimBar').style.width = '100%';
  document.getElementById('kuraAnimSayac').textContent = st.adimlar.length+' / '+st.adimlar.length+' öğrenci yerleşti';
  kuraAnimBitir();
}

function kuraAnimBitir(){
  const st = KURA_ANIM;
  if(!st) return;
  if(st.timer) clearTimeout(st.timer);
  sesAmbiyansDurdur();
  sesFanfar();
  document.querySelectorAll('.kura-anim-cip.vurgu').forEach(c=>c.classList.remove('vurgu'));
  document.getElementById('kuraAnimBaslik').textContent = '🎉 Kura Tamamlandı!';
  document.getElementById('kuraAnimIsim').textContent = 'Tüm öğrenciler şubelerine yerleşti';
  document.getElementById('kuraAnimIsim').style.animationPlayState = 'paused';
  elMetinYaz(document.getElementById('kuraAnimHedef'), '\u00A0');
  document.getElementById('kuraAnimHizliBtn').style.display = 'none';
  document.getElementById('kuraAnimKapatBtn').style.display = 'inline-block';

  const kutu = document.getElementById('kuraKonfeti');
  const semboller = ['🎉','🎊','⭐','✨','🎈'];
  let k = '';
  for(let i=0;i<36;i++){
    k += `<span style="left:${Math.random()*96}%; animation-duration:${(1.4+Math.random()*1.8).toFixed(2)}s; animation-delay:${(Math.random()*0.9).toFixed(2)}s;">${semboller[Math.floor(Math.random()*semboller.length)]}</span>`;
  }
  kutu.innerHTML = k;

  if(st.tur === 'dortyas'){
    kuraDortYasSonucCiz(st.dortYasSubeleri);
    /* 4 Yaş kurası çekilir çekilmez ilgili düğmeler görünür/kilitli hâle gelsin
       (eskiden bunlar ancak sayfa yenilenince güncelleniyordu). */
    const dyTemizle = document.getElementById('kuraDortYasTemizleBtn');
    const dyOzet = document.getElementById('kuraDortYasOzetGosterBtn');
    if(dyTemizle) dyTemizle.style.display = 'inline-block';
    if(dyOzet) dyOzet.style.display = 'inline-block';
    kuraYazdirButonuGuncelle();
    kuraCekButonDurumuGuncelle();
  }
  else kuraSonucGoster(st.sabahSubeleri, st.ogleSubeleri);
}

function kuraAnimKapat(){
  document.getElementById('kuraAnimBg').classList.remove('show');
  const st = KURA_ANIM;
  KURA_ANIM = null;
  if(!st) return;
  setTimeout(function(){
    if(st.tur === 'dortyas') kuraDortYasOzetGoster(st.dortYasSubeleri, (STATE.kura && STATE.kura.dortYasKisitNotlari) || []);
    else kuraOzetGoster(st.sabahSubeleri, st.ogleSubeleri, (STATE.kura && STATE.kura.kisitNotlari) || []);
  }, 120);
}

/* ---- Kura sonuç özeti (profesyonel özet pop-up) ---- */
function subeYasOrtalamasiAy(ogrenciler){
  return ogrenciYasOrtalamasiAy(ogrenciler);
}

function ortalamaYasEtiketi(ortAy){
  return yasAyEtiketi(ortAy);
}

/** Çekilen kuranın özet istatistiklerini ve şube kartlarını modal içinde gösterir. */
function kuraOzetGoster(sabahSubeleri, ogleSubeleri, kisitNotlari){
  const tumSubeler = [
    ...sabahSubeleri.map((ogrenciler,i)=>({harf:harfUret(i), grup:'Sabah', ogrenciler})),
    ...ogleSubeleri.map((ogrenciler,i)=>({harf:harfUret(sabahSubeleri.length+i), grup:'Öğle', ogrenciler}))
  ];
  const toplam = tumSubeler.reduce((s,x)=>s+x.ogrenciler.length,0);
  const erkekToplam = tumSubeler.reduce((s,x)=>s+x.ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='erkek').length,0);
  const kizToplam = toplam - erkekToplam;
  const tumOgrenciler = tumSubeler.reduce((acc,x)=>acc.concat(x.ogrenciler), []);
  const genelOrtAy = ogrenciYasOrtalamasiAy(tumOgrenciler);

  const altBaslikEl = document.getElementById('kuraOzetAltBaslik');
  if(altBaslikEl){
    altBaslikEl.textContent = toplam+' öğrenci · '+sabahSubeleri.length+' sabah, '+ogleSubeleri.length+' öğle şubesi · '+new Date().toLocaleDateString('tr-TR');
  }

  const notlarHtml = (kisitNotlari && kisitNotlari.length) ? `
    <div class="kura-ozet-notlar">
      <div class="kura-ozet-notlar-baslik">📌 Manuel Kısıtlama Notları (${kisitNotlari.length})</div>
      <ul>${kisitNotlari.map(n=>`<li>${escapeHtml(n)}</li>`).join('')}</ul>
    </div>` : '';

  const statHtml = `
    <div class="kura-ozet-stat-grid">
      <div class="stat-card"><div class="stat-ico">👥</div><div class="num">${toplam}</div><div class="lbl">Toplam Öğrenci</div></div>
      <div class="stat-card"><div class="stat-ico">🌅</div><div class="num">${sabahSubeleri.length}</div><div class="lbl">Sabah Şubesi</div></div>
      <div class="stat-card"><div class="stat-ico">🌇</div><div class="num">${ogleSubeleri.length}</div><div class="lbl">Öğle Şubesi</div></div>
      <div class="stat-card"><div class="stat-ico">⚖️</div><div class="num">${erkekToplam}/${kizToplam}</div><div class="lbl">Erkek / Kız</div></div>
      <div class="stat-card" title="İstatistik Panosu'ndaki Ortalama Yaş ile aynı hesaplama (tüm şubeler birlikte)"><div class="stat-ico">📅</div><div class="num" style="font-size:15px;">${ortalamaYasEtiketi(genelOrtAy)}</div><div class="lbl">Genel Ort. Yaş</div></div>
    </div>`;

  const legendHtml = `<div class="kura-ozet-legend">
    <span><i style="background:var(--gold);"></i>Sabah Grubu Şubeleri</span>
    <span><i style="background:var(--navy3);"></i>Öğle Grubu Şubeleri</span>
  </div>`;

  function subeGrupHtml(subeler, grupAdi, harfBaslangic){
    if(!subeler.length) return '';
    const kartlar = subeler.map((ogrenciler,i)=>{
      const harf = harfUret(harfBaslangic+i);
      const erkek = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='erkek').length;
      const kiz = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='kiz').length;
      const ozel = ogrenciler.filter(o=>{ const d=temizMetin(o.ozelDurum||''); return d!=='' && d!=='yok'; }).length;
      const yabanci = ogrenciler.filter(o=>temizMetin(o.uyruk||'')==='yabanci').length;
      const erkekPct = ogrenciler.length ? Math.round(erkek/ogrenciler.length*100) : 0;
      const ortAy = subeYasOrtalamasiAy(ogrenciler);
      const grpSinif = grupAdi==='Sabah' ? 'grp-sabah' : 'grp-ogle';
      return `<div class="sube-ozet-kart ${grpSinif}">
        <h4><span>${harf} Şubesi</span><span class="pill ${grupAdi==='Sabah'?'sabah':'ogle'}">${grupAdi}</span></h4>
        <div class="gov">
          <div class="bar-row" style="margin-bottom:8px;">
            <div class="lbl" style="width:68px; font-size:13px;">Erkek/Kız</div>
            <div class="bar-track" style="height:14px;"><div class="bar-fill" style="width:${erkekPct}%"></div></div>
            <div class="bar-val" style="width:auto; font-size:14px;">${erkek}/${kiz}</div>
          </div>
          <div style="font-size:13px; color:var(--muted); display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
            <span>👥 ${ogrenciler.length} öğrenci</span><span>📅 Ort. Yaş: ${ortalamaYasEtiketi(ortAy)}</span><span>⭐ ${ozel} özel · 🌍 ${yabanci} yabancı</span>
          </div>
        </div>
      </div>`;
    }).join('');
    return `<div class="sube-ozet-grup-baslik">${grupAdi} Grubu Şubeleri (${subeler.length})</div>
      <div class="sube-ozet-grid-tek-sira" style="--sube-sayisi:${subeler.length};">${kartlar}</div>`;
  }
  const subeHtml = subeGrupHtml(sabahSubeleri, 'Sabah', 0) + subeGrupHtml(ogleSubeleri, 'Öğle', sabahSubeleri.length);

  document.getElementById('kuraOzetIcerik').innerHTML = notlarHtml + statHtml + legendHtml + subeHtml;
  document.getElementById('kuraOzetModalBg').classList.add('show');
}

function kuraOzetKapat(){
  document.getElementById('kuraOzetModalBg').classList.remove('show');
}

function kuraOzetYazdirVeKapat(){
  document.getElementById('kuraOzetModalBg').classList.remove('show');
  toast('Şube kuraları çekildi.');
  kuraYazdir();
}

function kuraDortYasOzetGoster(dortYasSubeleri, kisitNotlari){
  const toplam = dortYasSubeleri.reduce((s,x)=>s+x.length,0);
  const erkekToplam = dortYasSubeleri.reduce((s,x)=>s+x.filter(o=>temizMetin(o.cinsiyet)==='erkek').length,0);
  const kizToplam = toplam - erkekToplam;
  const tumOgrenciler = dortYasSubeleri.reduce((acc,x)=>acc.concat(x), []);
  const genelOrtAy = ogrenciYasOrtalamasiAy(tumOgrenciler);

  const altBaslikEl = document.getElementById('kuraOzetAltBaslik');
  if(altBaslikEl){
    altBaslikEl.textContent = toplam+' öğrenci · '+dortYasSubeleri.length+' şube (4 Yaş Grubu) · '+new Date().toLocaleDateString('tr-TR');
  }

  const notlarHtml = (kisitNotlari && kisitNotlari.length) ? `
    <div class="kura-ozet-notlar">
      <div class="kura-ozet-notlar-baslik">📌 Manuel Kısıtlama Notları (${kisitNotlari.length})</div>
      <ul>${kisitNotlari.map(n=>`<li>${escapeHtml(n)}</li>`).join('')}</ul>
    </div>` : '';

  const statHtml = `
    <div class="kura-ozet-stat-grid">
      <div class="stat-card"><div class="stat-ico">🧒</div><div class="num">${toplam}</div><div class="lbl">4 Yaş Grubu Öğrencisi</div></div>
      <div class="stat-card"><div class="stat-ico">🏷️</div><div class="num">${dortYasSubeleri.length}</div><div class="lbl">Şube</div></div>
      <div class="stat-card"><div class="stat-ico">⚖️</div><div class="num">${erkekToplam}/${kizToplam}</div><div class="lbl">Erkek / Kız</div></div>
      <div class="stat-card" title="İstatistik Panosu'ndaki Ortalama Yaş ile aynı hesaplama"><div class="stat-ico">📅</div><div class="num" style="font-size:15px;">${ortalamaYasEtiketi(genelOrtAy)}</div><div class="lbl">Genel Ort. Yaş</div></div>
    </div>`;

  const legendHtml = `<div class="kura-ozet-legend">
    <span><i style="background:#B08900;"></i>4 Yaş Grubu Şubeleri</span>
  </div>`;

  const kartlar = dortYasSubeleri.map((ogrenciler,i)=>{
    const erkek = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='erkek').length;
    const kiz = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='kiz').length;
    const ozel = ogrenciler.filter(o=>{ const d=temizMetin(o.ozelDurum||''); return d!=='' && d!=='yok'; }).length;
    const yabanci = ogrenciler.filter(o=>temizMetin(o.uyruk||'')==='yabanci').length;
    const erkekPct = ogrenciler.length ? Math.round(erkek/ogrenciler.length*100) : 0;
    const ortAy = subeYasOrtalamasiAy(ogrenciler);
    return `<div class="sube-ozet-kart grp-dortyas">
      <h4><span>${dortYasHarfUret(i)} Şubesi</span><span class="pill gold">4 Yaş Grubu</span></h4>
      <div class="gov">
        <div class="bar-row" style="margin-bottom:8px;">
          <div class="lbl" style="width:68px; font-size:13px;">Erkek/Kız</div>
          <div class="bar-track" style="height:14px;"><div class="bar-fill" style="width:${erkekPct}%"></div></div>
          <div class="bar-val" style="width:auto; font-size:14px;">${erkek}/${kiz}</div>
        </div>
        <div style="font-size:13px; color:var(--muted); display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px;">
          <span>👥 ${ogrenciler.length} öğrenci</span><span>📅 Ort. Yaş: ${ortalamaYasEtiketi(ortAy)}</span><span>⭐ ${ozel} özel · 🌍 ${yabanci} yabancı</span>
        </div>
      </div>
    </div>`;
  }).join('');
  const subeHtml = `<div class="sube-ozet-grup-baslik">4 Yaş Grubu Şubeleri (${dortYasSubeleri.length})</div>
    <div class="sube-ozet-grid-tek-sira" style="--sube-sayisi:${dortYasSubeleri.length};">${kartlar}</div>`;

  document.getElementById('kuraOzetIcerik').innerHTML = notlarHtml + statHtml + legendHtml + subeHtml;
  document.getElementById('kuraOzetModalBg').classList.add('show');
}

function kuraSonucCiz(sabahSubeleri, ogleSubeleri){
  const el = document.getElementById('kuraSonuc');
  // Eski/yarım kayıtlarda öğle şubeleri hiç bulunmayabilir; boş dizi ile güvenceye alınır.
  sabahSubeleri = sabahSubeleri || [];
  ogleSubeleri = ogleSubeleri || [];
  let html = kuraTazelikUyarisiHTML(
    [{liste:sabahSubeleri, grup:'Sabah'}, {liste:ogleSubeleri, grup:'Öğle'}],
    STATE.kura && STATE.kura.cekilmeTarihi
  );
  function bolumYaz(baslik, subeler, harfBaslangic){
    let h = `<h3 style="margin:18px 0 10px; color:var(--navy);">${baslik} Grubu</h3>`;
    subeler.forEach((ogrenciler, i)=>{
      const erkek = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='erkek').length;
      const kiz = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='kiz').length;
      const ozel = ogrenciler.filter(o=>{ const d=temizMetin(o.ozelDurum||''); return d!=='' && d!=='yok'; }).length;
      const yabanci = ogrenciler.filter(o=>temizMetin(o.uyruk||'')==='yabanci').length;
      h += `<div class="sube-block">
        <h4>${harfUret(harfBaslangic+i)} Şubesi <span>${ogrenciler.length} öğrenci · ${erkek} erkek · ${kiz} kız · ${ozel} özel durum · ${yabanci} yabancı</span></h4>
        <table><thead><tr><th>Sıra</th><th>TC</th><th>Ad Soyad</th><th>Cinsiyet</th><th>Doğum Tarihi</th><th>Uyruk</th><th>Özel Durum</th></tr></thead>
        <tbody>${ogrenciler.map((o,j)=>`<tr><td>${j+1}</td><td class="mono">${o.tc}</td><td>${escapeHtml(o.adSoyad)}${o.silinmisKayit ? ' <span class="pill no" title="Bu öğrenci kura çekildikten sonra silindi">silinmiş kayıt</span>' : ''}</td><td>${o.cinsiyet}</td><td>${formatTarih(o.dogumTarihi)}</td><td>${o.uyruk||''}</td><td>${escapeHtml(o.ozelDurum)}</td></tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:#999;">Öğrenci yok</td></tr>'}</tbody>
        </table></div>`;
    });
    return h;
  }
  html += bolumYaz('Sabah', sabahSubeleri, 0);
  html += bolumYaz('Öğle', ogleSubeleri, sabahSubeleri.length);
  el.innerHTML = `<div class="card">${html}</div>`;
}

(function kuraOncekiYukle(){
  try{
    /* STATE.kura, DEPOLANMIŞ hâli tutar (kuraOku() ile tazelenmiş kopyayı değil);
       böylece kuraTemizle() gibi yeniden kaydeden işlemler veriyi olduğu gibi korur. */
    const k = JSON.parse(STORAGE.getItem(LS_KEY_KURA));
    STATE.kura = k || null;
    document.addEventListener('DOMContentLoaded', kuraGorunumuYenile);
  }catch(e){}
})();

/* ============================================================
   ŞUBE KURASI — YAZDIRMA BİÇİMİ SEÇİMİ
============================================================ */
function kuraYazdirSecGoster(){
  const k = kuraOku();
  if(!k || (!k.sabahSubeleri && !k.dortYasSubeleri)){ toast('Önce kurayı çekmelisiniz.','err'); return; }
  const bg = document.getElementById('kuraYazdirSecModalBg');
  if(bg) bg.classList.add('show');
}
function kuraYazdirSecKapat(){
  const bg = document.getElementById('kuraYazdirSecModalBg');
  if(bg) bg.classList.remove('show');
}

function sinifYazdirBaslikHTML(baslik, ogrenciler, ogretmenAdi){
  const erkek = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='erkek').length;
  const kiz = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='kiz').length;
  const ozel = ogrenciler.filter(o=>{ const d=temizMetin(o.ozelDurum||''); return d!=='' && d!=='yok'; }).length;
  const yabanci = ogrenciler.filter(o=>temizMetin(o.uyruk||'')==='yabanci').length;
  return `
      <div style="display:flex; align-items:center; gap:12px; border-bottom:2px solid #101B33; padding-bottom:10px; margin-bottom:14px;">
        ${AYAR.logo ? `<img src="${AYAR.logo}" style="width:66px;height:66px;border-radius:50%;object-fit:cover;border:2px solid #C9A227;">` : ''}
        <div style="flex:1;">
          <div style="font-family:Georgia,serif; font-size:17px; color:#101B33; font-weight:bold;">${escapeHtml(AYAR.kurumAdi)}</div>
          <div style="font-size:12px; color:#101B33; font-weight:600; margin-top:2px;">${escapeHtml(baslik)}</div>
          ${ogretmenAdi ? `<div style="font-family:Georgia,serif; font-style:italic; font-size:12.5px; color:#1F7A6C; font-weight:700; margin-top:2px;">Sınıf Öğretmeni: ${escapeHtml(ogretmenAdi)}</div>` : ''}
          <div style="display:flex; justify-content:space-between; align-items:baseline; gap:10px; margin-top:1px;">
            <span style="font-size:11px; color:#6B7280;">${ogrenciler.length} öğrenci · ${erkek} erkek · ${kiz} kız · ${ozel} özel durum · ${yabanci} yabancı</span>
            <span style="font-size:11px; color:#6B7280; white-space:nowrap;">${new Date().toLocaleDateString('tr-TR')}</span>
          </div>
        </div>
      </div>`;
}

function kuraYazdir(){
  const k = kuraOku();
  if(!k || (!k.sabahSubeleri && !k.dortYasSubeleri)){ toast('Önce kurayı çekmelisiniz.','err'); return; }

  function sinifSayfasi(baslik, ogrenciler, sonMu, ogretmenAdi){
    const rows = ogrenciler.map((o,j)=>`
      <tr>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${j+1}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;" class="mono">${o.tc}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${escapeHtml(o.adSoyad)}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${o.cinsiyet}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${formatTarih(o.dogumTarihi)}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${o.uyruk||''}</td>
        <td style="border:1px solid #C9C4B4; padding:5px 7px;">${escapeHtml(o.ozelDurum)}</td>
      </tr>`).join('') || '<tr><td colspan="7" style="text-align:center;padding:16px;border:1px solid #C9C4B4;">Öğrenci yok</td></tr>';
    return `
    <div style="padding:10px 4px; ${sonMu ? '' : 'page-break-after:always; break-after:page;'}">
      ${sinifYazdirBaslikHTML(baslik, ogrenciler, ogretmenAdi)}
      <table style="width:100%; border-collapse:collapse; font-size:11px;">
        <thead>
          <tr style="background:#101B33; color:#fff;">
            <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Sıra</th>
            <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">T.C. Kimlik No</th>
            <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Ad Soyad</th>
            <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Cinsiyet</th>
            <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Doğum Tarihi</th>
            <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Uyruk</th>
            <th style="padding:6px 7px; text-align:left; border:1px solid #101B33;">Özel Durum</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
  }

  const sabah = k.sabahSubeleri || [], ogle = k.ogleSubeleri || [], dortYas = k.dortYasSubeleri || [];
  const ogretmenler = kuraOgretmenYukle();
  const toplamSayfa = sabah.length + ogle.length + dortYas.length;
  let html = '', sayfaNo = 0;
  sabah.forEach((ogr,i)=>{ sayfaNo++; html += sinifSayfasi('Sabah Grubu — '+harfUret(i)+' Şubesi', ogr, sayfaNo===toplamSayfa, ogretmenler.sabah[i]); });
  ogle.forEach((ogr,i)=>{ sayfaNo++; html += sinifSayfasi('Öğle Grubu — '+harfUret(sabah.length+i)+' Şubesi', ogr, sayfaNo===toplamSayfa, ogretmenler.ogle[i]); });
  dortYas.forEach((ogr,i)=>{ sayfaNo++; html += sinifSayfasi('4 Yaş Grubu — '+dortYasHarfUret(i)+' Şubesi', ogr, sayfaNo===toplamSayfa, (ogretmenler.dortyas||[])[i]); });

  document.getElementById('kuraPrintArea').innerHTML = html;
  window.print();
}

/* ============================================================
   ŞUBE KURASI — RESİMLİ (FOTOĞRAFLI) LİSTE YAZDIRMA
============================================================ */
function kuraResimliGridOlc(gap){
  gap = gap || 2.2;
  const sayfaW = 198 - 10;
  const sayfaH = 283;
  const baslikYuksekligi = 33;
  const altbilgiYuksekligi = 8;
  const dikeyPadding = 8;
  const gridH = sayfaH - baslikYuksekligi - altbilgiYuksekligi - dikeyPadding;
  const kolon = 6;
  const satir = Math.ceil(KURA_RESIMLI_SAYFA_KAPASITE/kolon);
  const hucreW = (sayfaW - gap*(kolon-1)) / kolon;
  const hucreH = (gridH - gap*(satir-1)) / satir;
  return { kolon, satir, hucreW, hucreH };
}

function kuraResimliKartHTML(o, sira, fotoWMm, fotoHMm, adFontMm){
  const erkekMi = ogrenciCinsiyetTemiz(o)==='erkek';
  const kizMi = ogrenciCinsiyetTemiz(o)==='kiz';
  const cinsRenk = erkekMi ? '#2F6FE0' : (kizMi ? '#D6389E' : '#9AA3AE');
  const cinsBg = erkekMi ? '#EAF1FE' : (kizMi ? '#FCEAF6' : '#F1F2F4');
  const foto = o.profilFoto;
  const numBoyut = Math.max(4.2, adFontMm*1.55);
  return `
  <div style="position:relative; height:100%; box-sizing:border-box; border:0.22mm solid #E2DFCB; border-radius:2.2mm; background:#fff; box-shadow:0 0.5mm 1.4mm rgba(16,27,51,.10); overflow:hidden; display:flex; flex-direction:column; align-items:center;">
    <div style="width:100%; height:1.4mm; background:${cinsRenk}; flex-shrink:0;"></div>
    <div style="position:absolute; top:1.9mm; left:1.9mm; width:${numBoyut.toFixed(2)}mm; height:${numBoyut.toFixed(2)}mm; border-radius:50%; background:#101B33; border:0.3mm solid #C9A227; color:#fff; font-weight:700; font-size:${(numBoyut*0.52).toFixed(2)}mm; display:flex; align-items:center; justify-content:center; z-index:2; box-shadow:0 0.3mm 0.6mm rgba(0,0,0,.25);">${sira}</div>
    <div style="flex:1; min-height:0; width:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; padding:1.8mm 1.6mm 0;">
      <div style="width:${fotoWMm.toFixed(2)}mm; height:${fotoHMm.toFixed(2)}mm; border-radius:0.8mm; overflow:hidden; background:${cinsBg}; border:0.4mm solid ${cinsRenk}; box-sizing:border-box; flex-shrink:0;">
        ${foto
          ? `<img src="${foto}" style="width:100%; height:100%; object-fit:cover; display:block;">`
          : `<div style="width:100%; height:100%; display:flex; align-items:center; justify-content:center; font-size:${(fotoWMm*0.5).toFixed(2)}mm;">🧑</div>`}
      </div>
    </div>
    <div style="width:100%; padding:1.2mm 1.4mm 1.6mm; text-align:center; flex-shrink:0; box-sizing:border-box;">
      <div style="font-size:${adFontMm.toFixed(2)}mm; font-weight:700; color:#101B33; line-height:1.15; overflow:hidden; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical;">${escapeHtml(o.adSoyad)}</div>
    </div>
  </div>`;
}

function sinifResimliBaslikHTML(baslik, ogrenciler, ogretmenAdi){
  const erkek = ogrenciler.filter(o=>ogrenciCinsiyetTemiz(o)==='erkek').length;
  const kiz = ogrenciler.filter(o=>ogrenciCinsiyetTemiz(o)==='kiz').length;
  const ozel = ogrenciler.filter(o=>ogrenciOzelDurumluMu(o)).length;
  const yabanci = ogrenciler.filter(o=>ogrenciYabanciMi(o)).length;
  const rozet = (ico, deger, etiket, bg, fg)=> `<span style="display:inline-flex; align-items:center; gap:1.1mm; background:${bg}; color:${fg}; font-size:2.5mm; font-weight:700; padding:0.9mm 2.6mm; border-radius:5mm; white-space:nowrap;">${ico} ${deger} ${etiket}</span>`;
  return `
  <div style="background:#fff; padding:3.4mm 5mm; display:flex; align-items:flex-start; gap:4mm; border-bottom:0.4mm solid #E2DFCB;">
    ${AYAR.logo ? `<img src="${AYAR.logo}" style="width:14mm; height:14mm; border-radius:50%; object-fit:cover; border:0.5mm solid #C9A227; flex-shrink:0;">` : ''}
    <div style="flex:1; min-width:0;">
      <div style="font-family:Georgia,serif; font-size:4.2mm; color:#101B33; font-weight:bold; line-height:1.15;">${escapeHtml(AYAR.kurumAdi)}</div>
      <div style="font-size:2.9mm; color:#946B00; font-weight:700; margin-top:0.6mm;">${escapeHtml(baslik)}</div>
      ${ogretmenAdi ? `<div style="font-family:Georgia,serif; font-style:italic; font-size:2.7mm; color:#2F7A6B; font-weight:700; margin-top:0.5mm;">Sınıf Öğretmeni: ${escapeHtml(ogretmenAdi)}</div>` : ''}
      <div style="display:flex; flex-wrap:wrap; gap:1.6mm; margin-top:2mm;">
        ${rozet('👥', ogrenciler.length, 'Öğrenci', '#F1F2F4', '#101B33')}
        ${rozet('♂', erkek, 'Erkek', '#EAF1FE', '#2F6FE0')}
        ${rozet('♀', kiz, 'Kız', '#FCEAF6', '#D6389E')}
        ${ozel ? rozet('⭐', ozel, 'Özel Durum', '#FBF3DC', '#946B00') : ''}
        ${yabanci ? rozet('🌍', yabanci, 'Yabancı', '#E4F5F1', '#2F7A6B') : ''}
      </div>
    </div>
    <div style="text-align:right; flex-shrink:0;">
      <div style="font-size:2.3mm; color:#6B7280; font-weight:600;">${new Date().toLocaleDateString('tr-TR')}</div>
      <div style="font-size:2mm; color:#9CA3AF; margin-top:0.8mm; letter-spacing:.05em; text-transform:uppercase;">Fotoğraflı Sınıf Listesi</div>
    </div>
  </div>
  <div style="height:0.6mm; background:linear-gradient(90deg,#C9A227,#E9C866 50%,#C9A227);"></div>`;
}

function sinifResimliAltBilgiHTML(baslik){
  return `
  <div style="height:0.6mm; background:#C9A227; flex-shrink:0;"></div>
  <div style="display:flex; align-items:center; justify-content:space-between; gap:4mm; padding:2mm 5mm; background:#F7F5EC; flex-shrink:0;">
    <div style="font-size:2.3mm; color:#6B7280; font-weight:600; white-space:nowrap;">${escapeHtml(AYAR.kurumAdi)} · ${escapeHtml(baslik)}</div>
    <div style="font-size:2.3mm; color:#374151; font-weight:600; white-space:nowrap; display:flex; align-items:center;">Sınıf Öğretmeni İmza:<span style="display:inline-block; width:34mm; border-bottom:0.3mm solid #9CA3AF; margin-left:1.6mm;">&nbsp;</span></div>
    <div style="font-size:2.1mm; color:#9CA3AF; white-space:nowrap;">Basım: ${new Date().toLocaleDateString('tr-TR')}</div>
  </div>`;
}

const KURA_RESIMLI_SAYFA_KAPASITE = 30;

function sinifResimliSayfa(baslik, ogrenciler, sonMu, ogretmenAdi){
  const parcalar = [];
  for(let i=0;i<ogrenciler.length;i+=KURA_RESIMLI_SAYFA_KAPASITE) parcalar.push(ogrenciler.slice(i, i+KURA_RESIMLI_SAYFA_KAPASITE));
  if(!parcalar.length) parcalar.push([]);
  return parcalar.map((sayfaOgrencileri, pIdx)=>{
    const coklaSayfa = parcalar.length>1;
    const sayfaBaslik = coklaSayfa ? baslik+' — '+(pIdx+1)+'/'+parcalar.length+'. Sayfa' : baslik;
    const sonSayfaMi = sonMu && pIdx===parcalar.length-1;
    return sinifResimliTekSayfa(sayfaBaslik, ogrenciler, sayfaOgrencileri, pIdx*KURA_RESIMLI_SAYFA_KAPASITE, sonSayfaMi, ogretmenAdi);
  }).join('');
}

function sinifResimliTekSayfa(baslik, tumOgrenciler, sayfaOgrencileri, sairaBaslangic, sonMu, ogretmenAdi){
  const gap = 2.2;
  const { kolon, hucreW, hucreH } = kuraResimliGridOlc(gap);
  const VESIKALIK_ORAN = 3/4;
  const BUYUTME_ORANI = 1.2;
  const maxFotoW = hucreW*0.62*BUYUTME_ORANI, maxFotoH = hucreH*0.52*BUYUTME_ORANI;
  let fotoWMm = Math.min(maxFotoW, maxFotoH*VESIKALIK_ORAN);
  fotoWMm = Math.max(7, fotoWMm);
  const fotoHMm = fotoWMm/VESIKALIK_ORAN;
  const adFontMm = Math.max(2.0, Math.min(3.1, hucreW*0.088));
  const kartlarHtml = sayfaOgrencileri.length
    ? sayfaOgrencileri.map((o,i)=>kuraResimliKartHTML(o, sairaBaslangic+i+1, fotoWMm, fotoHMm, adFontMm)).join('')
    : '<div style="grid-column:1/-1; text-align:center; color:#999; padding:40px 0;">Öğrenci yok</div>';
  return `
  <div style="width:100%; height:283mm; box-sizing:border-box; display:flex; flex-direction:column; overflow:hidden; page-break-inside:avoid; break-inside:avoid; ${sonMu ? '' : 'page-break-after:always; break-after:page;'}">
    ${sinifResimliBaslikHTML(baslik, tumOgrenciler, ogretmenAdi)}
    <div style="flex:1; min-height:0; display:grid; grid-template-columns:repeat(${kolon},1fr); grid-auto-rows:${hucreH.toFixed(2)}mm; align-content:flex-start; gap:${gap}mm; padding:4mm 5mm; box-sizing:border-box; background:#FBFAF6;">
      ${kartlarHtml}
    </div>
    ${sinifResimliAltBilgiHTML(baslik)}
  </div>`;
}

function kuraYazdirResimliListe(){
  const k = kuraOku();
  if(!k || (!k.sabahSubeleri && !k.dortYasSubeleri)){ toast('Önce kurayı çekmelisiniz.','err'); return; }

  const sabah = k.sabahSubeleri || [], ogle = k.ogleSubeleri || [], dortYas = k.dortYasSubeleri || [];
  const ogretmenler = kuraOgretmenYukle();
  const toplamSayfa = sabah.length + ogle.length + dortYas.length;
  let html = '', sayfaNo = 0;
  sabah.forEach((ogr,i)=>{ sayfaNo++; html += sinifResimliSayfa('Sabah Grubu — '+harfUret(i)+' Şubesi', ogr, sayfaNo===toplamSayfa, ogretmenler.sabah[i]); });
  ogle.forEach((ogr,i)=>{ sayfaNo++; html += sinifResimliSayfa('Öğle Grubu — '+harfUret(sabah.length+i)+' Şubesi', ogr, sayfaNo===toplamSayfa, ogretmenler.ogle[i]); });
  dortYas.forEach((ogr,i)=>{ sayfaNo++; html += sinifResimliSayfa('4 Yaş Grubu — '+dortYasHarfUret(i)+' Şubesi', ogr, sayfaNo===toplamSayfa, (ogretmenler.dortyas||[])[i]); });

  document.getElementById('kuraPrintArea').innerHTML = html;
  window.print();
}

/* ============================================================
   ŞUBE KURASI — MANUEL KISITLAMA ARAYÜZÜ ("Birlikte" / "Ayrı")
============================================================ */
let KURA_KISIT_SECILI = { birlikte: [], ayri: [] };

function kuraKisitSayfasiHazirla(){
  KURA_KISIT_SECILI = { birlikte: [], ayri: [] };
  kuraKisitSeciliRenderla('birlikte');
  kuraKisitSeciliRenderla('ayri');
  kuraKisitGruplarRenderla();
  if(typeof kuraSubeSayisiGeriYukle === 'function') kuraSubeSayisiGeriYukle();
  if(typeof kuraOgretmenAlanlariRenderla === 'function') kuraOgretmenAlanlariRenderla();
  if(typeof kuraDortYasOgretmenAlanlariRenderla === 'function') kuraDortYasOgretmenAlanlariRenderla();
  if(typeof kuraAtaHedefSecenekleriDoldur === 'function') kuraAtaHedefSecenekleriDoldur();
  if(typeof kuraAtaListeleriRenderla === 'function') kuraAtaListeleriRenderla();
}

function kuraKisitCanliAra(tip){
  const inputId = tip==='birlikte' ? 'kuraKisitAraBirlikte' : 'kuraKisitAraAyri';
  const oneriId = tip==='birlikte' ? 'kuraKisitOnerilerBirlikte' : 'kuraKisitOnerilerAyri';
  const inputEl = document.getElementById(inputId);
  const el = document.getElementById(oneriId);
  if(!inputEl || !el) return;
  const raw = inputEl.value.trim();
  if(!raw){ el.classList.remove('show'); elBosalt(el); return; }
  const q = temizMetin(raw);
  const secili = KURA_KISIT_SECILI[tip];
  let sonuclar = OGRENCILER.filter(o=>!o.yedek && temizMetin(o.adSoyad).includes(q) && !secili.includes(o.id));
  sonuclar = sonuclar.slice().sort((a,b)=>temizMetin(a.adSoyad).localeCompare(temizMetin(b.adSoyad),'tr')).slice(0,8);
  if(!sonuclar.length){
    el.innerHTML = `<div class="kimlik-oneri-bos">Eşleşen öğrenci bulunamadı.</div>`;
    el.classList.add('show');
    return;
  }
  el.innerHTML = sonuclar.map(o=>`
    <div class="kimlik-oneri-item" data-id="${o.id}" onmousedown="event.preventDefault(); kuraKisitOgrenciSec('${tip}','${o.id}')">
      <span class="adsoyad">${escapeHtml(o.adSoyad)}</span>
      <span class="detay">${kuraGrupEtiketi(ogrenciKuraGrubu(o))} · T.C. ${gizliTC(o.tc)}</span>
    </div>`).join('');
  el.classList.add('show');
}
const kuraKisitCanliAraBirlikteGecikmeli = debounce(()=>kuraKisitCanliAra('birlikte'), 250);
const kuraKisitCanliAraAyriGecikmeli = debounce(()=>kuraKisitCanliAra('ayri'), 250);

function kuraKisitCanliAraGecikmeli(tip){
  if(tip==='birlikte') kuraKisitCanliAraBirlikteGecikmeli();
  else kuraKisitCanliAraAyriGecikmeli();
}

function kuraKisitOgrenciSec(tip, id){
  if(!KURA_KISIT_SECILI[tip].includes(id)) KURA_KISIT_SECILI[tip].push(id);
  /* Kura her grubu (Sabah / Öğle / 4 Yaş) kendi içinde çektiği için, farklı
     gruplardaki öğrenciler için kurulan "birlikte/ayrı" kısıtı hiçbir zaman
     uygulanamaz. Kullanıcı bunu grubu tamamladıktan sonra değil, seçim
     anında görsün. */
  const secilenGruplar = [...new Set(KURA_KISIT_SECILI[tip]
    .map(sid=>OGRENCILER.find(x=>x.id===sid))
    .filter(Boolean)
    .map(ogrenciKuraGrubu))];
  if(secilenGruplar.length > 1){
    toast('Seçtiğiniz öğrenciler farklı kura gruplarında ('+secilenGruplar.map(kuraGrupEtiketi).join(' / ')+'). Her grup kendi içinde ayrı kura ile dağıtıldığı için bu kısıtlama uygulanamaz.','err');
  }
  const inputId = tip==='birlikte' ? 'kuraKisitAraBirlikte' : 'kuraKisitAraAyri';
  const inputEl = document.getElementById(inputId);
  if(inputEl) inputEl.value = '';
  const oneriEl = document.getElementById(tip==='birlikte' ? 'kuraKisitOnerilerBirlikte' : 'kuraKisitOnerilerAyri');
  if(oneriEl){ oneriEl.classList.remove('show'); elBosalt(oneriEl); }
  kuraKisitSeciliRenderla(tip);
}
function kuraKisitOgrenciCikar(tip, id){
  KURA_KISIT_SECILI[tip] = KURA_KISIT_SECILI[tip].filter(x=>x!==id);
  kuraKisitSeciliRenderla(tip);
}

function kuraKisitSeciliRenderla(tip){
  const el = document.getElementById(tip==='birlikte' ? 'kuraKisitSeciliBirlikte' : 'kuraKisitSeciliAyri');
  if(!el) return;
  const idler = KURA_KISIT_SECILI[tip];
  if(!idler.length){ el.innerHTML = `<span class="kura-kisit-ipucu">Yukarıdan öğrenci arayıp seçin (en az 2 kişi).</span>`; return; }
  el.innerHTML = idler.map(id=>{
    const o = OGRENCILER.find(x=>x.id===id);
    const ad = o ? escapeHtml(o.adSoyad) : '(silinmiş kayıt)';
    return `<span class="kura-kisit-chip">${ad}<button type="button" onclick="kuraKisitOgrenciCikar('${tip}','${id}')" aria-label="Listeden çıkar">&times;</button></span>`;
  }).join('');
  if(typeof yetkileriUygula === 'function') yetkileriUygula();
}

/**
 * Kalıcı olarak silinen bir öğrenciyi tüm kısıtlama listelerinden çıkarır;
 * geride "(silinmiş kayıt)" satırları kalmaz. Öğrenci listeden çıkınca 2 kişilik
 * bir grup tek kişiye düşerse o grup tamamen kaldırılır (anlamı kalmaz).
 * js/students.js → kaydiKaliciSil() tarafından çağrılır.
 */
function kuraKisitlarindanOgrenciyiCikar(ogrenciId){
  const k = kuraKisitYukle();
  let degisti = false;
  ['birlikte','ayri','ata','haric'].forEach(tip=>{
    const yeniListe = [];
    (k[tip]||[]).forEach(grup=>{
      const idler = (grup.ogrenciIdler||[]).filter(id=>id!==ogrenciId);
      if(idler.length !== (grup.ogrenciIdler||[]).length) degisti = true;
      const enAz = (tip==='birlikte' || tip==='ayri') ? 2 : 1;
      if(idler.length >= enAz) yeniListe.push(Object.assign({}, grup, {ogrenciIdler: idler}));
      else if(idler.length !== (grup.ogrenciIdler||[]).length) degisti = true;
    });
    k[tip] = yeniListe;
  });
  if(!degisti) return;
  kuraKisitKaydet(k);
  if(typeof kuraKisitGruplarRenderla === 'function') kuraKisitGruplarRenderla();
  if(typeof kuraAtaListeleriRenderla === 'function') kuraAtaListeleriRenderla();
}

function kuraKisitGrupEkle(tip){
  const idler = KURA_KISIT_SECILI[tip];
  if(idler.length < 2){ toast('Bir grup için en az 2 öğrenci seçmelisiniz.','err'); return; }
  const k = kuraKisitYukle();
  k[tip].push({ id: uuidUret(), ogrenciIdler: idler.slice() });
  kuraKisitKaydet(k);
  KURA_KISIT_SECILI[tip] = [];
  kuraKisitSeciliRenderla(tip);
  kuraKisitGruplarRenderla();
  toast((tip==='birlikte' ? 'Birlikte' : 'Ayrı')+' grubu eklendi. Bir sonraki kura çekilişinde uygulanacak.');
}

function kuraKisitGrupSil(tip, grupId){
  if(!confirm('Bu grup kaldırılsın mı? Zaten çekilmiş bir kura varsa etkilenmez, yalnızca bir sonraki çekilişi etkiler.')) return;
  const k = kuraKisitYukle();
  k[tip] = k[tip].filter(g=>g.id!==grupId);
  kuraKisitKaydet(k);
  kuraKisitGruplarRenderla();
  toast('Grup kaldırıldı.');
}

function kuraKisitListesiTemizle(tip){
  const k = kuraKisitYukle();
  if(!k[tip] || !k[tip].length){ toast('Bu liste zaten boş.'); return; }
  const adlar = { birlikte:'Birlikte Olsun', ayri:'Ayrı Olsun', ata:'Öğretmene Ata', haric:'Öğretmen Hariç Tut' };
  if(!confirm('"'+(adlar[tip]||tip)+'" listesindeki TÜM kayıtlar ('+k[tip].length+' adet) kaldırılsın mı?')) return;
  k[tip] = [];
  kuraKisitKaydet(k);
  if(tip==='birlikte' || tip==='ayri') kuraKisitGruplarRenderla();
  else kuraAtaListeleriRenderla();
  toast('Liste temizlendi.');
}

function kuraKisitGruplarRenderla(){
  const k = kuraKisitYukle();
  const yaz = (tip, elId)=>{
    const el = document.getElementById(elId);
    if(!el) return;
    if(!k[tip].length){ el.innerHTML = `<div class="kura-kisit-bos">Henüz grup eklenmedi.</div>`; return; }
    el.innerHTML = k[tip].map(g=>{
      const adlar = g.ogrenciIdler.map(id=>{
        const o = OGRENCILER.find(x=>x.id===id);
        return o ? escapeHtml(o.adSoyad) : '(silinmiş kayıt)';
      }).join(' + ');
      return `<div class="kura-kisit-grup-satir"><span>${adlar}</span><button type="button" class="kura-kisit-grup-sil" onclick="kuraKisitGrupSil('${tip}','${g.id}')">Kaldır</button></div>`;
    }).join('');
  };
  yaz('birlikte', 'kuraKisitGruplarBirlikte');
  yaz('ayri', 'kuraKisitGruplarAyri');
  if(typeof yetkileriUygula === 'function') yetkileriUygula();
}

document.addEventListener('click', e=>{
  if(!e.target.closest('#kuraKisitAraBirlikte') && !e.target.closest('#kuraKisitOnerilerBirlikte')){
    const el = document.getElementById('kuraKisitOnerilerBirlikte'); if(el) el.classList.remove('show');
  }
  if(!e.target.closest('#kuraKisitAraAyri') && !e.target.closest('#kuraKisitOnerilerAyri')){
    const el = document.getElementById('kuraKisitOnerilerAyri'); if(el) el.classList.remove('show');
  }
});

/* ============================================================
   ŞUBE KURASI — ŞUBE BAŞINA ÖĞRETMEN ADLARI
============================================================ */
function kuraSubeSayisiGeriYukle(){
  const o = kuraOgretmenYukle();
  const nSabahEl = document.getElementById('kura_sabah');
  const nOgleEl = document.getElementById('kura_ogle');
  const nDortYasEl = document.getElementById('kura_dortyas');
  if(nSabahEl && o.sabah.length) nSabahEl.value = o.sabah.length;
  if(nOgleEl && o.ogle.length) nOgleEl.value = o.ogle.length;
  if(nDortYasEl && o.dortyas && o.dortyas.length) nDortYasEl.value = o.dortyas.length;
}

function kuraOgretmenAlanlariRenderla(){
  const nSabahEl = document.getElementById('kura_sabah');
  const nOgleEl = document.getElementById('kura_ogle');
  if(!nSabahEl || !nOgleEl) return;
  const nSabah = Math.max(1, parseInt(nSabahEl.value)||1);
  const nOgle  = Math.max(1, parseInt(nOgleEl.value)||1);
  const o = kuraOgretmenYukle();
  if(o.sabah.length !== nSabah || o.ogle.length !== nOgle){
    while(o.sabah.length < nSabah) o.sabah.push('');
    o.sabah.length = nSabah;
    while(o.ogle.length < nOgle) o.ogle.push('');
    o.ogle.length = nOgle;
    kuraOgretmenKaydet(o);
  }
  const yaz = (tip, n, elId, harfBaslangic)=>{
    const el = document.getElementById(elId);
    if(!el) return;
    let liste = [];
    for(let i=0;i<n;i++){
      liste.push(`<div class="kura-ogretmen-satir">
        <span class="kura-ogretmen-harf">${harfUret(harfBaslangic+i)} Şubesi</span>
        <input type="text" value="${escapeHtml(o[tip][i]||'')}" placeholder="Öğretmen adı..." oninput="kuraOgretmenGuncelle('${tip}',${i},this.value)">
      </div>`);
    }
    el.innerHTML = liste.join('');
  };
  yaz('sabah', nSabah, 'kuraOgretmenSabahAlan', 0);
  yaz('ogle', nOgle, 'kuraOgretmenOgleAlan', nSabah);
  if(typeof yetkileriUygula === 'function') yetkileriUygula();
}

function kuraOgretmenGuncelle(tip, index, deger){
  const o = kuraOgretmenYukle();
  o[tip][index] = deger;
  kuraOgretmenKaydet(o);
}

function kuraOgretmenSecenekleriHTML(){
  const o = kuraOgretmenYukle();
  const nSabah = o.sabah.length;
  let html = '';
  o.sabah.forEach((ad,i)=>{ html += `<option value="Sabah|${i}">${harfUret(i)} Şubesi (Sabah) — ${escapeHtml(ad||'İsimsiz öğretmen')}</option>`; });
  o.ogle.forEach((ad,i)=>{ html += `<option value="Öğle|${i}">${harfUret(nSabah+i)} Şubesi (Öğle) — ${escapeHtml(ad||'İsimsiz öğretmen')}</option>`; });
  (o.dortyas||[]).forEach((ad,i)=>{ html += `<option value="DortYas|${i}">${dortYasHarfUret(i)} Şubesi (4 Yaş Grubu) — ${escapeHtml(ad||'İsimsiz öğretmen')}</option>`; });
  return html;
}

/* ============================================================
   ŞUBE KURASI — "ÖĞRETMENE ATA" / "ÖĞRETMEN HARİÇ" ARAYÜZÜ
============================================================ */
let KURA_ATA_HEDEF = { ata: null, haric: null };
let KURA_ATA_SECILI = { ata: [], haric: [] };

function kuraAtaHedefSecenekleriDoldur(){
  const html = kuraOgretmenSecenekleriHTML();
  const selAta = document.getElementById('kuraAtaOgretmenSec');
  const selHaric = document.getElementById('kuraHaricOgretmenSec');
  if(selAta) selAta.innerHTML = '<option value="">Öğretmen seçin…</option>' + html;
  if(selHaric) selHaric.innerHTML = '<option value="">Öğretmen seçin…</option>' + html;
}

function kuraAtaOgretmenDegisti(tip){
  const selId = tip==='ata' ? 'kuraAtaOgretmenSec' : 'kuraHaricOgretmenSec';
  const sel = document.getElementById(selId);
  const val = sel ? sel.value : '';
  if(!val){ KURA_ATA_HEDEF[tip] = null; }
  else{
    const [grup, idxStr] = val.split('|');
    const idx = parseInt(idxStr,10);
    const o = kuraOgretmenYukle();
    const ad = grup==='Sabah' ? o.sabah[idx] : (grup==='Öğle' ? o.ogle[idx] : (o.dortyas||[])[idx]);
    KURA_ATA_HEDEF[tip] = { grup, subeIndex: idx, ad: ad||'' };
  }
  KURA_ATA_SECILI[tip] = [];
  kuraAtaSeciliRenderla(tip);
  const inputEl = document.getElementById(tip==='ata' ? 'kuraAtaAra' : 'kuraHaricAra');
  if(inputEl) inputEl.value = '';
}

function kuraAtaCanliAra(tip){
  const inputId = tip==='ata' ? 'kuraAtaAra' : 'kuraHaricAra';
  const oneriId = tip==='ata' ? 'kuraAtaOneriler' : 'kuraHaricOneriler';
  const inputEl = document.getElementById(inputId);
  const el = document.getElementById(oneriId);
  if(!inputEl || !el) return;
  const hedef = KURA_ATA_HEDEF[tip];
  if(!hedef){ el.innerHTML = `<div class="kimlik-oneri-bos">Önce yukarıdan bir öğretmen seçin.</div>`; el.classList.add('show'); return; }
  const raw = inputEl.value.trim();
  if(!raw){ el.classList.remove('show'); elBosalt(el); return; }
  const q = temizMetin(raw);
  const secili = KURA_ATA_SECILI[tip];
  let sonuclar = OGRENCILER.filter(o=>!o.yedek && !!o.dortYas === (hedef.grup==='DortYas') && (hedef.grup==='DortYas' ? true : o.grup===hedef.grup) && temizMetin(o.adSoyad).includes(q) && !secili.includes(o.id));
  sonuclar = sonuclar.slice().sort((a,b)=>temizMetin(a.adSoyad).localeCompare(temizMetin(b.adSoyad),'tr')).slice(0,8);
  if(!sonuclar.length){
    el.innerHTML = `<div class="kimlik-oneri-bos">Eşleşen öğrenci bulunamadı (yalnızca ${hedef.grup==='DortYas' ? '4 Yaş Grubu' : hedef.grup} gösterilir).</div>`;
    el.classList.add('show');
    return;
  }
  el.innerHTML = sonuclar.map(o=>`
    <div class="kimlik-oneri-item" data-id="${o.id}" onmousedown="event.preventDefault(); kuraAtaOgrenciSec('${tip}','${o.id}')">
      <span class="adsoyad">${escapeHtml(o.adSoyad)}</span>
      <span class="detay">${o.grup}${o.dortYas ? ' · 4Y' : ''} · T.C. ${gizliTC(o.tc)}</span>
    </div>`).join('');
  el.classList.add('show');
}
const kuraAtaCanliAraGecikmeliFnAta = debounce(()=>kuraAtaCanliAra('ata'), 250);
const kuraAtaCanliAraGecikmeliFnHaric = debounce(()=>kuraAtaCanliAra('haric'), 250);

function kuraAtaCanliAraGecikmeli(tip){
  if(tip==='ata') kuraAtaCanliAraGecikmeliFnAta();
  else kuraAtaCanliAraGecikmeliFnHaric();
}
function kuraAtaOgrenciSec(tip, id){
  if(!KURA_ATA_SECILI[tip].includes(id)) KURA_ATA_SECILI[tip].push(id);
  const inputEl = document.getElementById(tip==='ata' ? 'kuraAtaAra' : 'kuraHaricAra');
  if(inputEl) inputEl.value = '';
  const oneriEl = document.getElementById(tip==='ata' ? 'kuraAtaOneriler' : 'kuraHaricOneriler');
  if(oneriEl){ oneriEl.classList.remove('show'); elBosalt(oneriEl); }
  kuraAtaSeciliRenderla(tip);
}
function kuraAtaOgrenciCikar(tip, id){
  KURA_ATA_SECILI[tip] = KURA_ATA_SECILI[tip].filter(x=>x!==id);
  kuraAtaSeciliRenderla(tip);
}
function kuraAtaSeciliRenderla(tip){
  const el = document.getElementById(tip==='ata' ? 'kuraAtaSecili' : 'kuraHaricSecili');
  if(!el) return;
  const idler = KURA_ATA_SECILI[tip];
  if(!idler.length){
    el.innerHTML = `<span class="kura-kisit-ipucu">${KURA_ATA_HEDEF[tip] ? 'Öğrenci arayıp seçin.' : 'Önce yukarıdan bir öğretmen seçin.'}</span>`;
    return;
  }
  el.innerHTML = idler.map(id=>{
    const o = OGRENCILER.find(x=>x.id===id);
    const ad = o ? escapeHtml(o.adSoyad) : '(silinmiş kayıt)';
    return `<span class="kura-kisit-chip">${ad}<button type="button" onclick="kuraAtaOgrenciCikar('${tip}','${id}')" aria-label="Listeden çıkar">&times;</button></span>`;
  }).join('');
  if(typeof yetkileriUygula === 'function') yetkileriUygula();
}

function kuraAtaGrupEkle(tip){
  const hedef = KURA_ATA_HEDEF[tip];
  const idler = KURA_ATA_SECILI[tip];
  if(!hedef){ toast('Önce bir öğretmen seçmelisiniz.','err'); return; }
  if(!idler.length){ toast('En az 1 öğrenci seçmelisiniz.','err'); return; }
  const k = kuraKisitYukle();
  k[tip].push({
    id: uuidUret(), ogrenciIdler: idler.slice(), grup: hedef.grup, subeIndex: hedef.subeIndex,
    ogretmenAdSnapshot: hedef.ad || ('İsimsiz '+harfUret(hedef.subeIndex)+' Şubesi')
  });
  kuraKisitKaydet(k);
  KURA_ATA_SECILI[tip] = [];
  kuraAtaSeciliRenderla(tip);
  kuraAtaListeleriRenderla();
  toast((tip==='ata' ? 'Öğretmene atama' : 'Öğretmen hariç tutma')+' kaydedildi. Bir sonraki kura çekilişinde uygulanacak.');
}
function kuraAtaGrupSil(tip, grupId){
  if(!confirm('Bu kayıt kaldırılsın mı?')) return;
  const k = kuraKisitYukle();
  k[tip] = k[tip].filter(g=>g.id!==grupId);
  kuraKisitKaydet(k);
  kuraAtaListeleriRenderla();
  toast('Kayıt kaldırıldı.');
}

function kuraAtaListeleriRenderla(){
  const k = kuraKisitYukle();
  const o = kuraOgretmenYukle();
  const nSabah = o.sabah.length;
  const harfIcin = (grup, idx)=> grup==='Sabah' ? harfUret(idx) : (grup==='Öğle' ? harfUret(nSabah+idx) : dortYasHarfUret(idx));
  const grupEtiket = (grup)=> grup==='DortYas' ? '4 Yaş Grubu' : grup;
  const yaz = (tip, elId, ok)=>{
    const el = document.getElementById(elId);
    if(!el) return;
    if(!k[tip].length){ el.innerHTML = `<div class="kura-kisit-bos">Henüz kayıt eklenmedi.</div>`; return; }
    el.innerHTML = k[tip].map(g=>{
      const adlar = g.ogrenciIdler.map(id=>{
        const o2 = OGRENCILER.find(x=>x.id===id);
        return o2 ? escapeHtml(o2.adSoyad) : '(silinmiş kayıt)';
      }).join(', ');
      return `<div class="kura-kisit-grup-satir"><span>${adlar} <b>${ok}</b> ${harfIcin(g.grup,g.subeIndex)} Şubesi (${grupEtiket(g.grup)}) — ${escapeHtml(g.ogretmenAdSnapshot||'')}</span><button type="button" class="kura-kisit-grup-sil" onclick="kuraAtaGrupSil('${tip}','${g.id}')">Kaldır</button></div>`;
    }).join('');
  };
  yaz('ata', 'kuraAtaListesi', '→');
  yaz('haric', 'kuraHaricListesi', '✕');
  if(typeof yetkileriUygula === 'function') yetkileriUygula();
}

/* ============================================================
   4 YAŞ GRUBU KURASI
============================================================ */
function kuraDortYasOgretmenAlanlariRenderla(){
  const nEl = document.getElementById('kura_dortyas');
  const el = document.getElementById('kuraOgretmenDortYasAlan');
  if(!nEl || !el) return;
  const n = Math.max(1, parseInt(nEl.value)||1);
  const o = kuraOgretmenYukle();
  if(!Array.isArray(o.dortyas)) o.dortyas = [];
  if(o.dortyas.length !== n){
    while(o.dortyas.length < n) o.dortyas.push('');
    o.dortyas.length = n;
    kuraOgretmenKaydet(o);
  }
  let liste = [];
  for(let i=0;i<n;i++){
    liste.push(`<div class="kura-ogretmen-satir">
      <span class="kura-ogretmen-harf">${dortYasHarfUret(i)} Şubesi</span>
      <input type="text" value="${escapeHtml(o.dortyas[i]||'')}" placeholder="Öğretmen adı..." oninput="kuraOgretmenGuncelle('dortyas',${i},this.value)">
    </div>`);
  }
  el.innerHTML = liste.join('');
  if(typeof yetkileriUygula === 'function') yetkileriUygula();
}

function kuraDortYasBilgiGuncelle(){
  const aktif = OGRENCILER.filter(o=>!o.yedek && o.dortYas);
  const ozetEl = document.getElementById('kuraDortYasOzet');
  if(ozetEl){
    const cinsSay = list => ({
      e: list.filter(o=>temizMetin(o.cinsiyet)==='erkek').length,
      k: list.filter(o=>temizMetin(o.cinsiyet)==='kiz').length,
      oz: list.filter(o=>{ const d=temizMetin(o.ozelDurum||''); return d!=='' && d!=='yok'; }).length,
      yb: list.filter(o=>temizMetin(o.uyruk||'')==='yabanci').length
    });
    const s = cinsSay(aktif);
    ozetEl.innerHTML = `<div class="kura-ozet-kutu"><div class="ico">🧒</div><div><div class="buyuk">${aktif.length}</div><div class="alt">4 Yaş Grubu Öğrencisi</div><div class="detay">${s.e} erkek · ${s.k} kız · ${s.oz} özel · ${s.yb} yabancı</div></div></div>`;
  }
  const nEl = document.getElementById('kura_dortyas');
  const n = Math.max(1, parseInt(nEl && nEl.value)||1);
  const aralik = (adet, nn) => {
    if(adet===0) return 'öğrenci yok';
    const alt = Math.floor(adet/nn), ust = Math.ceil(adet/nn);
    return alt===ust ? `şube başına ${alt} öğrenci` : `şube başına ${alt}–${ust} öğrenci`;
  };
  const bilgiEl = document.getElementById('kuraDortYasBilgi');
  if(bilgiEl) bilgiEl.textContent = n+' şube ('+Array.from({length:n},(_,i)=>dortYasHarfUret(i)).join(', ')+') → '+aralik(aktif.length, n);
  kuraDortYasOgretmenAlanlariRenderla();
}

function kuraCekDortYas(){
  if(!yetkiVarMi('kuraCek')){ toast('Bu işlem için Yönetici yetkisi gereklidir.','err'); return; }
  if(kuraDurumuOku().dortYasVar){
    toast('Zaten çekilmiş bir 4 Yaş Grubu kurası var. Yeni kura çekmeden önce "🗑️ 4 Yaş Grubunu Temizle" ile mevcut sonucu silin.','err');
    return;
  }
  if(!confirm('4 Yaş Grubu Kurasını Çekmek İster Misiniz?')) return;
  const subeSayisi = kuraSubeSayisiOku('kura_dortyas');
  const liste = OGRENCILER.filter(o=>!o.yedek && o.dortYas);
  if(liste.length===0){ toast('4 Yaş Grubu kurasına katılacak öğrenci yok.','err'); return; }
  const kisit = kuraKisitYukle();
  const kisitNotlari = [];
  kuraKisitlariDenetle(kisit, ['DortYas'], {DortYas: subeSayisi}, kisitNotlari);
  const dortYasSubeleri = esitDagilimYap(liste, subeSayisi, kisit, kisitNotlari, 'DortYas', 0);
  const mevcut = STATE.kura || {};
  STATE.kura = {...mevcut, dortYasSubeleri, dortYasSube: subeSayisi, dortYasKisitNotlari: kisitNotlari, dortYasCekilmeTarihi: new Date().toISOString()};
  if(!kuraKaydet(STATE.kura)) return;
  logKaydet('4 Yaş Grubu kurası çekildi', subeSayisi+' şube — '+liste.length+' öğrenci yerleştirildi.'+(kisitNotlari.length ? ' ('+kisitNotlari.length+' manuel kısıtlama notu var.)' : ''));
  kuraAnimasyonBaslatDortYas(dortYasSubeleri);
}

function kuraDortYasSonucCiz(dortYasSubeleri){
  const el = document.getElementById('kuraDortYasSonuc');
  if(!el) return;
  if(!dortYasSubeleri || !dortYasSubeleri.length){ elBosalt(el); return; }
  const ogretmenler = kuraOgretmenYukle();
  let h = kuraTazelikUyarisiHTML(
    [{liste:dortYasSubeleri, grup:'DortYas'}],
    STATE.kura && STATE.kura.dortYasCekilmeTarihi
  ) + `<h3 style="margin:18px 0 10px; color:var(--navy);">4 Yaş Grubu</h3>`;
  dortYasSubeleri.forEach((ogrenciler, i)=>{
    const erkek = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='erkek').length;
    const kiz = ogrenciler.filter(o=>temizMetin(o.cinsiyet)==='kiz').length;
    const ozel = ogrenciler.filter(o=>{ const d=temizMetin(o.ozelDurum||''); return d!=='' && d!=='yok'; }).length;
    const yabanci = ogrenciler.filter(o=>temizMetin(o.uyruk||'')==='yabanci').length;
    const ogretmenAdi = (ogretmenler.dortyas||[])[i];
    h += `<div class="sube-block">
      <h4>${dortYasHarfUret(i)} Şubesi${ogretmenAdi ? ' — '+escapeHtml(ogretmenAdi) : ''} <span>${ogrenciler.length} öğrenci · ${erkek} erkek · ${kiz} kız · ${ozel} özel durum · ${yabanci} yabancı</span></h4>
      <table><thead><tr><th>Sıra</th><th>TC</th><th>Ad Soyad</th><th>Cinsiyet</th><th>Doğum Tarihi</th><th>Uyruk</th><th>Özel Durum</th></tr></thead>
      <tbody>${ogrenciler.map((o,j)=>`<tr><td>${j+1}</td><td class="mono">${o.tc}</td><td>${escapeHtml(o.adSoyad)}${o.silinmisKayit ? ' <span class="pill no" title="Bu öğrenci kura çekildikten sonra silindi">silinmiş kayıt</span>' : ''}</td><td>${o.cinsiyet}</td><td>${formatTarih(o.dogumTarihi)}</td><td>${o.uyruk||''}</td><td>${escapeHtml(o.ozelDurum)}</td></tr>`).join('') || '<tr><td colspan="7" style="text-align:center;color:#999;">Öğrenci yok</td></tr>'}</tbody>
      </table></div>`;
  });
  el.innerHTML = `<div class="card">${h}</div>`;
}

function kuraDortYasGorunumuYenile(){
  const k = kuraOku();
  const temizleBtn = document.getElementById('kuraDortYasTemizleBtn');
  const ozetBtn = document.getElementById('kuraDortYasOzetGosterBtn');
  if(k && k.dortYasSubeleri && k.dortYasSubeleri.length){
    kuraDortYasSonucCiz(k.dortYasSubeleri);
    const o = kuraOgretmenYukle();
    if(!(o.dortyas && o.dortyas.length) && document.getElementById('kura_dortyas')) document.getElementById('kura_dortyas').value = k.dortYasSube;
    if(temizleBtn) temizleBtn.style.display = 'inline-block';
    if(ozetBtn) ozetBtn.style.display = 'inline-block';
  } else {
    elBosalt(document.getElementById('kuraDortYasSonuc'));
    if(temizleBtn) temizleBtn.style.display = 'none';
    if(ozetBtn) ozetBtn.style.display = 'none';
  }
  kuraYazdirButonuGuncelle();
  kuraDortYasBilgiGuncelle();
  kuraCekButonDurumuGuncelle();
}

function kuraTemizleDortYas(){
  if(!yetkiVarMi('kuraCek')){ toast('Bu işlem için Yönetici yetkisi gereklidir.','err'); return; }
  if(!confirm('4 Yaş Grubu kura sonucu silinsin mi? Öğrenci kayıtlarınız etkilenmez.')) return;
  const mevcut = STATE.kura;
  if(mevcut && mevcut.sabahSubeleri){
    const kalan = {sabahSubeleri: mevcut.sabahSubeleri, ogleSubeleri: mevcut.ogleSubeleri, sabahSube: mevcut.sabahSube, ogleSube: mevcut.ogleSube, kisitNotlari: mevcut.kisitNotlari};
    STATE.kura = kalan;
    kuraKaydet(kalan);
  } else {
    kuraTemizleKaydet();
  }
  /* Yalnızca 4 Yaş bölümünü değil, paylaşılan "Yazdır" düğmesini de
     kapsayan tam yenileme yapılır. */
  kuraGorunumuYenile();
  toast('4 Yaş Grubu kura sonucu temizlendi.');
}

/* ============================================================
   ŞUBE KURASI — SEKME (TAB) GEÇİŞİ
============================================================ */
function kuraSekmeGoster(sekme){
  document.querySelectorAll('#page-kura .ayarlar-subnav-item').forEach(b=>b.classList.toggle('active', b.dataset.sekme===sekme));
  document.querySelectorAll('#page-kura .ayarlar-sekme').forEach(s=>{
    s.style.display = (s.id === 'kuraSekme-'+sekme) ? '' : 'none';
  });
  if(sekme==='atahric'){
    kuraAtaHedefSecenekleriDoldur();
    kuraAtaListeleriRenderla();
  }
}