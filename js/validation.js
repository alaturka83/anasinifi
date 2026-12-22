/* ============================================================
   VALIDATION — Girdi doğrulama ve normalizasyon kuralları
   TC kimlik no, telefon, doğum tarihi, form ve Excel içe aktarma
   doğrulamaları tek bir yerde toplanır. DOM'a dokunmaz (form/DOM
   okuma işleri ilgili modüllerde — students.js/excel.js — kalır);
   yalnızca zaten okunmuş veriyi doğrular.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/* ============================================================
   TEMEL DOĞRULAMA FONKSİYONLARI (VBA mantığı korunarak)
============================================================ */
// form içinde geçici foto tutucu
/* ============================================================
   DOĞRULAMA FONKSİYONLARI (VBA mantığı korunarak)
============================================================ */
function tcKimlikDogrula(tc){
  if(!tc || tc.length!==11 || !/^\d{11}$/.test(tc)) return false;
  if(tc[0]==='0') return false;
  let tek=0, cift=0;
  for(let i=0;i<9;i+=2) tek += parseInt(tc[i]);
  for(let i=1;i<8;i+=2) cift += parseInt(tc[i]);
  const onuncu = ((tek*7 - cift)%10 + 10)%10;
  if(onuncu !== parseInt(tc[9])) return false;
  let toplamIlk10=0;
  for(let i=0;i<10;i++) toplamIlk10 += parseInt(tc[i]);
  const onbir = toplamIlk10 % 10;
  if(onbir !== parseInt(tc[10])) return false;
  return true;
}

const OPERATOR_KODLARI = ["501","505","506","507","551","552","553","554","555","556","557","558","559","561",
  "530","531","532","533","534","535","536","537","538","539","540","541","542","543","544","545","546","547","548","549","550"];

function telefonDogrula(tel){
  if(!tel || tel.length!==10 || !/^\d{10}$/.test(tel)) return false;
  if(tel[0]==='0') return false;
  return OPERATOR_KODLARI.includes(tel.substring(0,3));
}

function gizliTC(tc){ return tc && tc.length===11 ? tc.substring(0,3)+'*****'+tc.substring(8) : tc; }

/* ---- Otomatik düzenleme: T.C. kimlik no'daki boşluk/tire gibi karakterleri temizler ---- */
function tcDuzenle(ham){
  return String(ham||'').replace(/\D/g,'').trim();
}

/* ---- Otomatik düzenleme: telefon numarasını boşluk/parantez/tireden arındırır,
   başındaki 0'ı kaldırır (ör. "0555 123 45 67" veya "(555) 123-4567" → "5551234567") ---- */
/* ---- Otomatik düzenleme: telefon numarasını boşluk/parantez/tireden arındırır,
   başındaki 0'ı kaldırır (ör. "0555 123 45 67" veya "(555) 123-4567" → "5551234567") ---- */
function telefonDuzenle(ham){
  let t = String(ham||'').replace(/\D/g,'');
  if(t.length===11 && t[0]==='0') t = t.substring(1);
  return t;
}

/* ---- Doğrulama: doğum tarihinin mantıksal olarak geçerli olup olmadığını kontrol eder.
   Gelecekte bir tarih ya da 20 yaşından büyük bir tarih, ilkokul öğrencisi için anlamsızdır. */
/* ---- Doğrulama: doğum tarihinin mantıksal olarak geçerli olup olmadığını kontrol eder.
   Gelecekte bir tarih ya da 20 yaşından büyük bir tarih, ilkokul öğrencisi için anlamsızdır. */
function dogumTarihiDogrula(iso){
  if(!iso) return false;
  const d = new Date(iso);
  if(isNaN(d)) return false;
  const simdi = new Date();
  if(d > simdi) return false;
  const enEskiGecerliTarih = new Date(simdi.getFullYear()-20, simdi.getMonth(), simdi.getDate());
  if(d < enEskiGecerliTarih) return false;
  return true;
}

/* ============================================================
   KAYIT TARİHİ/SAATİ — manuel düzenleme desteği
   Yeni Öğrenci Kayıt formundaki "Kayıt Tarihi/Saati" alanı sayfa açılışında
   otomatik doldurulur (bkz. js/students.js formuTemizle / js/login.js
   girisSonrasiHazirla), ancak artık salt-okunur değildir — kullanıcı isterse
   elle "GG.AA.YYYY SS:DD" biçiminde farklı bir tarih/saat girebilir (örn.
   önceden yapılmış bir kaydı geriye dönük işlerken). Bu fonksiyon o metni
   çözümleyip bir Date nesnesine çevirir; format/değer geçersizse null döner.
   @param {string} metin - Kullanıcının girdiği "GG.AA.YYYY SS:DD" metni.
   @returns {Date|null}
*/
function kayitTarihiSaatiCoz(metin){
  const s = String(metin||'').trim();
  const m = s.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{1,2})$/);
  if(!m) return null;
  const gun = parseInt(m[1],10), ay = parseInt(m[2],10), yil = parseInt(m[3],10),
        saat = parseInt(m[4],10), dakika = parseInt(m[5],10);
  if(ay<1 || ay>12 || gun<1 || gun>31 || saat>23 || dakika>59) return null;
  const d = new Date(yil, ay-1, gun, saat, dakika, 0, 0);
  // new Date() taşan gün/ay değerlerini (ör. 31.02) sessizce bir sonraki aya
  // kaydırır; bunu geçersiz sayıp reddediyoruz.
  if(isNaN(d) || d.getFullYear()!==yil || d.getMonth()!==ay-1 || d.getDate()!==gun) return null;
  return d;
}

/* ============================================================
   GRUP KONTENJANI KONTROLÜ
   Ayarlar sayfasında sabah/öğle grupları için girilen kontenjan (kapasite)
   sayısı — 0 veya boş bırakılırsa sınırsız kabul edilir. Yalnızca AKTİF
   (yedek olmayan) öğrenciler kontenjana sayılır; yedek listesindekiler
   kontenjanı etkilemez.
============================================================ */
/**
 * Bir grubun kontenjanının dolu olup olmadığını kontrol eder.
 * @param {string} grup - 'Sabah' veya 'Öğle'.
 * @param {string} [excludeId] - Düzenleme sırasında, sayıma dahil edilmeyecek mevcut öğrencinin id'si.
 * @returns {boolean} Kontenjan doluysa true.
 */
function kontenjanDoluMu(grup, excludeId){
  const limit = grup==='Sabah' ? (AYAR.kontenjanSabah||0) : (AYAR.kontenjanOgle||0);
  if(!limit) return false; // 0 = sınırsız
  const mevcut = OGRENCILER.filter(o=>!o.yedek && o.grup===grup && o.id!==excludeId).length;
  return mevcut >= limit;
}
/** Bir grubun kontenjan/mevcut sayısını döner (uyarı mesajlarında kullanılır). */
function kontenjanBilgisi(grup){
  const limit = grup==='Sabah' ? (AYAR.kontenjanSabah||0) : (AYAR.kontenjanOgle||0);
  const mevcut = OGRENCILER.filter(o=>!o.yedek && o.grup===grup).length;
  return { limit, mevcut };
}

/* ============================================================
   4 YAŞ GRUBU KONTENJANI
   4 Yaş Grubu, Sabah/Öğle seçiminden BAĞIMSIZ ayrı bir kontenjana sahiptir
   (bir öğrenci hem "Sabah" hem "4 Yaş Grubu" işaretli olabilir). Bu yüzden
   sayım grup alanına değil, doğrudan dortYas bayrağına bakar.
============================================================ */
/** 4 Yaş Grubu kontenjanının dolu olup olmadığını kontrol eder. */
function kontenjanDortYasDoluMu(excludeId){
  const limit = AYAR.kontenjanDortYas||0;
  if(!limit) return false; // 0 = sınırsız
  const mevcut = OGRENCILER.filter(o=>!o.yedek && o.dortYas && o.id!==excludeId).length;
  return mevcut >= limit;
}
/** 4 Yaş Grubu kontenjan/mevcut sayısını döner (uyarı mesajlarında kullanılır). */
function kontenjanDortYasBilgisi(){
  const limit = AYAR.kontenjanDortYas||0;
  const mevcut = OGRENCILER.filter(o=>!o.yedek && o.dortYas).length;
  return { limit, mevcut };
}

/* ============================================================
   FORM DOĞRULAMA (öğrenci ekleme/düzenleme)
============================================================ */
/* ---- Doğrulama: yeni kayıt form verisini kontrol eder, TÜM hataları bir dizi olarak döner (yoksa boş dizi).
   Eskiden ilk hatada duruyordu; artık kayıt hata pop-up'ında hepsi aynı anda alt alta gösterilebilsin diye
   bulunan her hata listeye eklenir. */
function yeniKayitFormVerisiDogrula(v){
  const hatalar = [];
  if(!v.tc) hatalar.push('TC Kimlik Numarası boş bırakılamaz!');
  if(!v.dogum) hatalar.push('Doğum Tarihi boş bırakılamaz!');
  if(!v.grup) hatalar.push('Grubu seçmelisiniz!');
  if(!v.adsoyad) hatalar.push('Ad Soyad boş bırakılamaz!');
  if(!v.cinsiyet) hatalar.push('Cinsiyet seçmelisiniz!');
  if(!v.telefon) hatalar.push('Telefon Numarası boş bırakılamaz!');
  if(!v.babaadi) hatalar.push('Baba Adı boş bırakılamaz!');
  if(!v.babameslek) hatalar.push('Baba Mesleği boş bırakılamaz!');
  if(!v.anneadi) hatalar.push('Anne Adı boş bırakılamaz!');
  if(!v.annemeslek) hatalar.push('Anne Mesleği boş bırakılamaz!');
  if(!v.ozeldurum) hatalar.push('Özel Durumu belirtmelisiniz! (Yoksa "Yok" yazınız)');
  if(v.kayittarihi && !kayitTarihiSaatiCoz(v.kayittarihi)) hatalar.push('Kayıt Tarihi/Saati geçersiz! Doğru format: GG.AA.YYYY SS:DD (örn. 18.08.2026 14:23)');
  if(v.dogum && !dogumTarihiDogrula(v.dogum)) hatalar.push('Doğum tarihi geçersiz: gelecekte bir tarih olamaz ve 20 yaşından büyük olamaz.');
  if(v.tc && !v.yabanci && !tcKimlikDogrula(v.tc)) hatalar.push('Geçersiz TC Kimlik Numarası! Lütfen doğru bir TC giriniz.');
  if(v.telefon && !telefonDogrula(v.telefon)) hatalar.push('Geçersiz telefon numarası! 10 haneli, başında 0 olmayan, geçerli operatör koduyla başlayan bir numara giriniz.');
  if(v.tc && !v.yedek && OGRENCILER.some(o=>o.tc===v.tc)) hatalar.push('Bu TC ile kayıtlı bir öğrenci zaten var!');
  if(v.grup && !v.yedek && kontenjanDoluMu(v.grup)){
    const b = kontenjanBilgisi(v.grup);
    hatalar.push(v.grup+' grubu kontenjanı dolu ('+b.mevcut+' / '+b.limit+'). Bu öğrenciyi "Yedek listesine kaydet" seçeneğiyle yedek listesine ekleyebilirsiniz.');
  }
  if(v.dortYas && !v.yedek && kontenjanDortYasDoluMu()){
    const b = kontenjanDortYasBilgisi();
    hatalar.push('4 Yaş Grubu kontenjanı dolu ('+b.mevcut+' / '+b.limit+'). Bu öğrenciyi "Yedek listesine kaydet" seçeneğiyle yedek listesine ekleyebilirsiniz.');
  }
  return hatalar;
}

/* ---- Doğrulama: düzenleme verisini kontrol eder, hata varsa mesaj metnini döner (yoksa null) ---- */
function duzenlemeVerisiDogrula(v, o){
  if(!v.tc) return 'TC Kimlik Numarası boş bırakılamaz!';
  if(!v.dogum) return 'Doğum Tarihi boş bırakılamaz!';
  if(!v.adsoyad) return 'Ad Soyad boş bırakılamaz!';
  if(!v.tel) return 'Telefon boş bırakılamaz!';
  if(!v.ozeldurum) return 'Özel Durumu belirtmelisiniz! (Yoksa "Yok" yazınız)';
  if(!dogumTarihiDogrula(v.dogum)) return 'Doğum tarihi geçersiz: gelecekte bir tarih olamaz ve 20 yaşından büyük olamaz.';
  if(!v.yabanci && !tcKimlikDogrula(v.tc)) return 'Geçersiz TC Kimlik Numarası!';
  if(!telefonDogrula(v.tel)) return 'Geçersiz telefon numarası! 10 haneli, başında 0 olmayan bir numara giriniz.';
  /* Aynı TC ile kayıtlı başka kayıt(lar) var mı? Normalde bu bir mükerrer
     kayıttır ve engellenir. TEK istisna: sabah/öğle kontenjanı dolduğunda,
     aynı öğrencinin bir grupta ASİL, diğer grupta bilerek YEDEK olarak iki
     ayrı kayıtla tutulduğu geçerli "çift" durumu (bkz. yeniKayitFormVerisiDogrula
     — yeni kayıt sırasında v.yedek=true iken bu aynı TC kontrolü zaten atlanır).
     Böyle geçerli bir çiftin GÜNCELLENEBİLMESİ için: aynı TC'ye sahip tam olarak
     TEK başka kayıt olmalı ve o kaydın yedek durumu, bu kaydın (formdan gelen)
     yedek durumundan FARKLI olmalı (biri asil, biri yedek). Aksi halde — iki
     asil, iki yedek veya birden fazla eşleşme — geçerli bir çift değildir ve
     mükerrer kayıt olarak engellenir (ör. önceden sadece yedekte kayıtlıyken
     sonradan tekrar aynı TC ile ayrı bir kayıt oluşturulmaya çalışılması). */
  const ayniTcDigerKayitlar = OGRENCILER.filter(x=>x.tc===v.tc && x.id!==o.id);
  if(ayniTcDigerKayitlar.length){
    const gecerliAsilYedekCifti = ayniTcDigerKayitlar.length===1 && !!ayniTcDigerKayitlar[0].yedek !== !!v.yedek;
    if(!gecerliAsilYedekCifti) return 'Bu TC ile kayıtlı başka bir öğrenci var!';
  }
  if(!v.yedek && kontenjanDoluMu(v.grup, o.id)){
    const b = kontenjanBilgisi(v.grup);
    return v.grup+' grubu kontenjanı dolu ('+b.mevcut+' / '+b.limit+'). Bu kaydı yedek olarak işaretleyebilir veya diğer gruba alabilirsiniz.';
  }
  if(v.dortYas && !v.yedek && kontenjanDortYasDoluMu(o.id)){
    const b = kontenjanDortYasBilgisi();
    return '4 Yaş Grubu kontenjanı dolu ('+b.mevcut+' / '+b.limit+'). Bu kaydı yedek olarak işaretleyebilirsiniz.';
  }
  return null;
}

/* ============================================================
   EXCEL İÇE AKTARMA DOĞRULAMASI
   Beklenen sütun başlıkları — hem indirilen şablonda hem de içe aktarma
   doğrulamasında tek bir yerden kullanılır.
============================================================ */
/* ============================================================
   EXCEL'DEN TOPLU KAYIT AKTARIMI
   Öğrenci Kayıt ve Kimlik Sistemi — script.js dosyasından ayrıştırılmıştır.
============================================================ */

/* ============================================================
   EXCEL'DEN TOPLU KAYIT AKTARIMI
============================================================ */
/* Beklenen sütun başlıkları — hem indirilen şablonda hem de içe aktarma
   doğrulamasında (excelBasliklariDogrula) tek bir yerden kullanılır. */
const EXCEL_BEKLENEN_BASLIKLAR = ["TC","Ad Soyad","Doğum Tarihi","Grup","Cinsiyet","Telefon","Baba Adı","Baba Mesleği","Anne Adı","Anne Mesleği","Özel Durum","Uyruk","4 Yaş Grubu"];

const EXCEL_ZORUNLU_SUTUN_SAYISI = 6;

/* ---- Doğrulama: dosyanın sütun sayısını ve başlık satırını kontrol eder.
   Eksik sütun veya yanlış/tanınmayan başlık varsa açıklayıcı bir hata metni döner (yoksa null). ---- */
/* ---- Doğrulama: dosyanın sütun sayısını ve başlık satırını kontrol eder.
   Eksik sütun veya yanlış/tanınmayan başlık varsa açıklayıcı bir hata metni döner (yoksa null). ---- */
function excelBasliklariDogrula(rows){
  if(!rows || !rows.length) return 'Dosyada hiç satır bulunamadı.';
  const baslikSatiri = rows[0] || [];
  if(baslikSatiri.length < EXCEL_ZORUNLU_SUTUN_SAYISI){
    return 'Dosyada en az '+EXCEL_ZORUNLU_SUTUN_SAYISI+' sütun bekleniyor (TC, Ad Soyad, Doğum Tarihi, Grup, Cinsiyet, Telefon), ancak yalnızca '+baslikSatiri.length+' sütun bulundu. Lütfen "Şablon İndir" ile doğru formatı kullanın.';
  }
  const hatali = [];
  EXCEL_BEKLENEN_BASLIKLAR.slice(0, EXCEL_ZORUNLU_SUTUN_SAYISI).forEach((beklenen, idx)=>{
    const gelen = temizMetin(baslikSatiri[idx]);
    if(gelen !== temizMetin(beklenen)) hatali.push(idx+1+'. sütun: "'+beklenen+'" bekleniyordu, "'+(baslikSatiri[idx]||'(boş)')+'" bulundu');
  });
  if(hatali.length){
    return 'Sütun başlıkları beklenen şablonla uyuşmuyor:\n'+hatali.join('\n')+'\nLütfen "Şablon İndir" ile doğru formatı kullanın.';
  }
  return null;
}
