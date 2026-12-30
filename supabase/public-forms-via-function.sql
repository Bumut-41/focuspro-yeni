-- 30.12.2026 — Robot koruması SON ADIM: herkese açık formlar artık yalnızca "submit-public-form"
-- edge fonksiyonundan (Turnstile doğrulamalı) kayıt ekleyebilir. Tarayıcıdan doğrudan ekleme kapatılır.
-- ÖNCE: submit-public-form fonksiyonu yayında ve formlar test edilmiş olmalı.
begin;
drop policy if exists "public insert contact messages" on public.contact_messages;
drop policy if exists "public insert corporate applications" on public.corporate_applications;
drop policy if exists "public insert specialist applications" on public.specialist_applications;
revoke insert on public.contact_messages, public.corporate_applications, public.specialist_applications from anon, authenticated;
commit;
-- Geri almak için: contact-messages.sql / corporate-applications.sql / specialist-applications.sql içindeki
-- "public insert ..." politikalarını yeniden çalıştırın.
