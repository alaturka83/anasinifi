/* ============================================================
   HELPERS — Basit DOM yardımcı fonksiyonları
   Sık güncellenen tek-öğe durumlar için innerHTML yerine
   createElement/replaceChildren/textContent kullanan yardımcılar.
   Karmaşık tablo/kart şablonları (liste, kimlik kartı, kura sonucu vb.)
   bilinçli olarak innerHTML ile kalır — bunları burada güvenli biçimde
   yeniden yazmak, kapsamlı bir davranış değişikliği gerektirir ve bu
   refactoring'in "davranışı değiştirme" kuralı dışına çıkardı.
   Öğrenci Kayıt ve Kimlik Sistemi — modüler mimariye ayrıştırılmıştır.
============================================================ */
/* Genel amaçlı debounce yardımcısı js/storage.js içinde tanımlıdır (erken yüklenir),
   böylece students.js/print.js gibi dosyalar sayfa yüklenirken hemen kullanabilir. */

/* ============================================================
   DOM YARDIMCILARI
   Basit/sık güncellenen tek-öğe durumlar için innerHTML yerine
   createElement/replaceChildren/textContent kullanan yardımcılar.
   Karmaşık tablo/kart şablonları (liste, kimlik kartı, kura sonucu vb.)
   bilinçli olarak innerHTML ile kalır — bunları burada güvenli biçimde
   yeniden yazmak, kapsamlı bir değişiklik gerektirir.
============================================================ */
function elBosalt(el){ if(el) el.replaceChildren(); }

function elMetinYaz(el, metin){ if(el) el.textContent = metin; }

function elGorselYaz(el, src, alt){
  if(!el) return;
  const img = document.createElement('img');
  img.src = src;
  if(alt) img.alt = alt;
  el.replaceChildren(img);
}

function elIsaretYaz(el, metin){
  // Küçük bir işaret/span metni (ör. "—", "✓") gösterir; stil sınıfı gerekmediği için textContent yeterlidir.
  if(el) el.textContent = metin;
}

/**
 * Bir textarea/input'a yazılırken metni CAPS LOCK durumundan bağımsız olarak
 * anında büyük harfe çevirir (Türkçe kurallarına uygun: i→İ, ı→I). "Özel Not"
 * alanında kullanılır. Boşluk/satır sonu KIRPILMAZ/DÜZENLENMEZ — bu yalnızca
 * harf büyütme yapar, kullanıcı hâlâ serbestçe yazabilir; nihai kırpma/temizlik
 * (trBuyukCokSatir) kayıt anında zaten uygulanır. İmleç konumu korunur.
 */
function anlikBuyukHarfeCevir(el){
  if(!el) return;
  try{
    const basStart = el.selectionStart, basEnd = el.selectionEnd;
    const yeni = el.value.toLocaleUpperCase('tr-TR');
    if(yeni !== el.value){
      el.value = yeni;
      if(Number.isInteger(basStart) && Number.isInteger(basEnd) && basStart>=0 && basEnd>=0){
        el.setSelectionRange(basStart, basEnd);
      }
    }
  }catch(e){ /* seçim aralığı ayarlanamasa bile büyük harfe çevirme zaten uygulandı; sessiz geç */ }
}

