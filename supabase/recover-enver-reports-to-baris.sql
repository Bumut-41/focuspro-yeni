-- 29.12.2026 — Enver Bayatlı hesabından yanlışlıkla silinen testlerin SAKLI PDF raporlarını
-- Barış Umut'un UZMAN hesabına (baris.umut@eren.k12.tr) "Kurtarılan rapor" olarak bağlar.
-- Ham veri (basış kayıtları) yok → rapor yeniden üretilemez; saklı PDF açılır (metrics.recovered = true).
-- PDF dosyaları yerinde kalır (reports/<Enver id>/...). Hiçbir dosya silinmez/taşınmaz.
-- Enver Bey'in panelinde GÖRÜNMEZ (kayıt sahibi Barış Umut uzman hesabı).

begin;

-- 1) Kayıt sahibinin saklı PDF'ini okuyabilmesi (dosya başka klasörde olsa bile).
drop policy if exists reports_session_owner_select on storage.objects;
create policy reports_session_owner_select on storage.objects
  for select using (
    bucket_id = 'reports'
    and exists (
      select 1 from public.test_sessions s
      where s.owner_id = auth.uid()
        and (s.pdf_path = storage.objects.name or s.admin_pdf_path = storage.objects.name)
    )
  );

-- 2) Kurtarılan kayıtlar (dosya adı = eski test kimliği; aynı kimlik korunur).
insert into public.test_sessions (id, owner_id, participant_name, profile_key, logs, metrics, target, pdf_path, admin_pdf_path, created_at)
select
  split_part(split_part(o.name, '/', 2), '.pdf', 1)::uuid,
  'bd532a77-d822-4364-a8ce-2bdc4173fd8d'::uuid,
  'Kurtarılan rapor — ' || to_char(o.created_at at time zone 'Europe/Istanbul', 'DD.MM.YYYY HH24:MI'),
  'recovered',  -- yaş grubu bilinmiyor; arayüzde "Bilinmiyor (kurtarılan)" görünür
  '[]'::jsonb,
  jsonb_build_object('recovered', true, 'recoveredAt', now(), 'recoveredFrom', 'Enver Bayatlı (385a4272)', 'scenarioVersion', 'v5'),
  '{}'::jsonb,
  o.name,
  (select a.name from storage.objects a
     where a.bucket_id = 'reports' and a.name = replace(o.name, '.pdf', '-admin.pdf')),
  o.created_at
from storage.objects o
where o.bucket_id = 'reports'
  and o.name like '385a4272-3bc9-4481-ad61-28e82568b06e/%'
  and o.name not like '%-admin.pdf'
  and not exists (
    select 1 from public.test_sessions x
    where x.id = split_part(split_part(o.name, '/', 2), '.pdf', 1)::uuid
  );

commit;
