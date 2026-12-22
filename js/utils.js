/* ============================================================
   UTILS — Genel amaçlı, saf (side-effect'siz) yardımcı fonksiyonlar
   DOM'a veya uygulama durumuna (STATE) dokunmaz; herhangi bir modülden
   bağımsız olarak kullanılabilir. Diğer tüm modüller bu dosyaya
   bağımlı olabilir; bu dosya hiçbir modüle bağımlı değildir.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */

/* ============================================================
   GÜVENLİK: HTML KAÇIŞ (ESCAPE) YARDIMCISI
   Uygulama, öğrenci ad/soyad, veli adı/mesleği, özel durum gibi serbest metin
   alanlarını innerHTML ile ekrana basar. Bu alanlar kullanıcı girdisi
   olduğundan, birisi "Ad Soyad" gibi bir alana `<img src=x onerror=...>`
   türünden bir değer girerse tarayıcıda çalıştırılabilir (stored XSS).
   escapeHtml(), bu tür değerleri ekrana basmadan önce zararsız hale getirir.
   Kural: innerHTML şablonlarına eklenen HER kullanıcı girdisi bu fonksiyondan
   geçirilmelidir (TC kimlik no ve sistem tarafından üretilen id'ler zaten
   yalnızca rakam/sabit değer olduğundan kapsam dışıdır).
============================================================ */
/* Türkçe kurallara uygun büyük harf dönüşümü (i→İ, ı→I dahil). Ayrıca baş/son boşlukları
   ve kelimeler arasındaki fazla boşlukları (ör. "Ahmet   Yılmaz") otomatik temizler. */
/* ============================================================
   GÜVENLİK: HTML KAÇIŞ (ESCAPE) YARDIMCISI
   Uygulama, öğrenci ad/soyad, veli adı/mesleği, özel durum gibi serbest metin
   alanlarını innerHTML ile ekrana basar. Bu alanlar kullanıcı girdisi
   olduğundan, birisi "Ad Soyad" gibi bir alana `<img src=x onerror=...>`
   türünden bir değer girerse tarayıcıda çalıştırılabilir (stored XSS).
   escapeHtml(), bu tür değerleri ekrana basmadan önce zararsız hale getirir.
   Kural: innerHTML şablonlarına eklenen HER kullanıcı girdisi bu fonksiyondan
   geçirilmelidir (TC kimlik no ve sistem tarafından üretilen id'ler zaten
   yalnızca rakam/sabit değer olduğundan kapsam dışıdır). ============================================================ */
/**
 * Bir metni, HTML içine güvenle gömülebilecek şekilde kaçışlar (XSS koruması).
 * @param {any} deger - Kaçışlanacak değer (string olmayanlar string'e çevrilir).
 * @returns {string} HTML-güvenli metin.
 */
function escapeHtml(deger){
  return String(deger===undefined || deger===null ? '' : deger)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function trBuyuk(s){ return (s||'').toString().replace(/\s+/g,' ').trim().toLocaleUpperCase('tr-TR'); }

/* trBuyuk() tek satırlık alanlar (Ad Soyad, Baba Adı, vb.) için tasarlanmıştır ve
   TÜM boşlukları (satır sonları dahil) tek boşluğa indirger. "Özel Not" gibi
   çok satırlı bir alanda bu, kullanıcının bilerek girdiği satır sonlarını
   silerdi. Bu fonksiyon satır sonlarını KORUYARAK büyük harfe çevirir. */
function trBuyukCokSatir(s){
  return (s||'').toString()
    .split('\n')
    .map(satir => satir.replace(/[ \t]+/g,' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n') // 3+ ardışık boş satırı 1 boş satıra indirger
    .trim()
    .toLocaleUpperCase('tr-TR');
}

/* Standart bir UUID v4 üretir. Yerelde oluşturulan her yeni öğrenci/silinen
   kayıt id'si bu formatı kullanır — hem yerel bir anahtar olarak çalışır
   hem de (bulut senkronizasyonu etkinleştirildiğinde) Supabase'teki "uuid"
   birincil anahtar sütunlarıyla doğrudan uyumludur. Böylece aynı kayıt
   tekrar tekrar senkronize edildiğinde bulutta mükerrer satır oluşmaz. */
function uuidUret(){
  if(typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  // Eski tarayıcılar için basit UUID v4 polyfill'i
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c=>{
    const r = Math.random()*16|0;
    const v = c==='x' ? r : (r&0x3|0x8);
    return v.toString(16);
  });
}

/* Türkçe karakterlere duyarlı arama/karşılaştırma normalizasyonu: büyük/küçük
   harf, aksan ve Türkçe'ye özgü harfleri sadeleştirir (ör. arama kutularında). */
function temizMetin(s){
  // Türkçe büyük/küçük harf dönüşümlerine tam uyumlu normalizasyon (İ/ı/I/i, Ğ/ğ, Ü/ü, Ş/ş, Ö/ö, Ç/ç ve aksanlı harfler)
  s = (s||'').toString();
  s = s.replace(/İ/g,'i').replace(/I/g,'i').replace(/ı/g,'i');
  s = s.toLocaleLowerCase('tr-TR');
  s = s.normalize('NFD').replace(/[\u0300-\u036f]/g,''); // aksan/şapka işaretlerini temizle (â, î, û...)
  return s.replace(/ç/g,'c').replace(/ğ/g,'g').replace(/ö/g,'o')
          .replace(/ş/g,'s').replace(/ü/g,'u').trim();
}

function formatTarih(iso){
  if(!iso) return '';
  const d = new Date(iso);
  if(isNaN(d)) return iso;
  return d.toLocaleDateString('tr-TR');
}

/* Bir diziyi yerinde bozmadan rastgele karıştırır (Fisher-Yates). */
/* ============================================================
   ŞUBE KURALARI
   Öğrenci Kayıt ve Kimlik Sistemi — script.js dosyasından ayrıştırılmıştır.
============================================================ */

/* ============================================================
   ŞUBE KURALARI
============================================================ */
function karistir(arr){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){
    const j = Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}

/* Şube indeksini harfe çevirir (0->A, 1->B, ...). */
function harfUret(i){ return String.fromCharCode(65+i); }
/* 4 Yaş Grubu şubeleri, Sabah/Öğle'nin harf sırasına dahil DEĞİLDİR (tamamen
   ayrı/bağımsız bir sınıf kategorisi); kendi başlarına "4 Yaş A", "4 Yaş B"... diye adlandırılır. */
function dortYasHarfUret(i){ return '4 Yaş '+harfUret(i); }

/* Saniyeyi "12 sn" / "1 dk 05 sn" biçiminde okunaklı bir süreye çevirir */
function sureEtiketi(saniye){
  saniye = Math.max(0, saniye);
  if(saniye < 1) return '1 sn';
  if(saniye < 60) return Math.round(saniye)+' sn';
  const dk = Math.floor(saniye/60), sn = Math.round(saniye%60);
  return dk+' dk '+(sn<10?'0':'')+sn+' sn';
}

/* ============================================================
   AY İSİMLERİ (istatistik sayfasında kullanılır)
============================================================ */
/* ============================================================
   İSTATİSTİK
============================================================ */
const AY_ISIMLERI = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];

/* ============================================================
   DEBOUNCE
============================================================ */
/* Genel amaçlı debounce: verilen fonksiyonu, art arda çağrılar arasında en az
   `gecikme` ms geçmeden çalıştırmaz. Arama kutuları gibi her tuş vuruşunda
   filtreleme yapan yerlerde performansı artırmak için kullanılır.
   Erken (ilk sırada) yüklenir ki diğer dosyalar sayfa açılışında hemen kullanabilsin. */
function debounce(fn, gecikme){
  let zamanlayici = null;
  return function(...args){
    clearTimeout(zamanlayici);
    zamanlayici = setTimeout(()=>fn.apply(this, args), gecikme);
  };
}
