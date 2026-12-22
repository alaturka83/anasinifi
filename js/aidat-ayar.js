/* ============================================================
   AİDAT KÖPRÜSÜ AYARLARI
   ------------------------------------------------------------
   ŞİFRE BURAYA YAZILMAZ: bu depo herkese açıktır.
   Köprü şifresi, kayıt sisteminin veritabanındaki "gizli_ayarlar"
   tablosunda durur (id = 'aidat_kopru_sifre'); yalnızca giriş yapmış
   yönetici/kullanıcı okuyabilir. Şifre değişirse orada güncelleyin.
============================================================ */

window.AIDAT_KOPRU = {
  /* Köprüyü tamamen kapatmak isterseniz false yapın. */
  aktif: false,   // KAPALI (22.12.2026): aidat programı kullanılmıyor. Açmak için true yapın.

  /* AİDAT projesinin bilgileri (kayıt sisteminin değil!) */
  url: 'https://zsajhyxzgraivmorenfq.supabase.co',
  anahtar: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpzYWpoeXh6Z3JhaXZtb3JlbmZxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODc5ODE0NzEsImV4cCI6MjEwMzU1NzQ3MX0.YzqxeH-1WREm_saSrnED2XKB2B_1D_IvbgXq5b7qSHo',

  /* 5-kopru.sql içindeki aidat_kopru_hesabi_mi() ile aynı olmalı */
  kopruEposta: 'kopruaidat@hotmail.com'
};
