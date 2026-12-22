/* ============================================================
   AYARLAR SAYFASI — KART AÇ/KAPA (yalnızca mobilde görsel etkisi var)
   768px ve üstünde css/ayarlar-tasarim.css gövdeyi her zaman
   görünür tutar; bu fonksiyon yalnızca .is-open sınıfını değiştirir.
   Aynı anda tek kart açık kalır — Ayarlar sayfası telefonda uzun
   uzun kaydırmak yerine başlığa dokunarak gezilebilsin diye.
============================================================ */
function aysetKartAcKapa(id){
  var kart = document.querySelector('.ayset-card[data-kart="' + id + '"]');
  if(!kart) return;
  var acikMi = kart.classList.contains('is-open');
  document.querySelectorAll('.ayset-card.is-open').forEach(function(k){
    k.classList.remove('is-open');
    var btn = k.querySelector('.ayset-head');
    if(btn) btn.setAttribute('aria-expanded', 'false');
  });
  if(!acikMi){
    kart.classList.add('is-open');
    var kendiBtn = kart.querySelector('.ayset-head');
    if(kendiBtn) kendiBtn.setAttribute('aria-expanded', 'true');
  }
}
