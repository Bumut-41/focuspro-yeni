-- Kullanıcı paneli (TEST SÜRÜMÜ) — bireysel kullanıcının KENDİ testlerinin özet listesi.
-- Supabase SQL Editor'da bir kez çalıştırın. Canlı siteyi etkilemez (yalnızca yeni fonksiyon ekler).
--
-- Neden fonksiyon? test_sessions okuma izni bilinçli olarak yalnızca yöneticide
-- (admin-only-session-read.sql). Bu fonksiyon o kuralı GEVŞETMEZ: kullanıcıya yalnızca kendi
-- testlerinin tarih / katılımcı / tür bilgisini verir — puan, ham kayıt (logs), PDF yolu VERMEZ.

create or replace function public.my_test_sessions()
returns table (
  id uuid,
  created_at timestamptz,
  participant_name text,
  participant_age integer,
  profile_key text,
  scenario_version text
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.id,
    s.created_at,
    s.participant_name,
    s.participant_age,
    s.profile_key,
    coalesce(s.metrics ->> 'scenarioVersion', 'v5') as scenario_version
  from public.test_sessions s
  where s.owner_id = auth.uid()
  order by s.created_at desc
  limit 200;
$$;

revoke all on function public.my_test_sessions() from public, anon;
grant execute on function public.my_test_sessions() to authenticated;
