-- Süper admin: "Kullanıcının gözünden gör" (SALT OKUNUR).
-- Supabase SQL Editor'da bir kez çalıştırın. Yalnızca yeni bir fonksiyon ekler; veri değiştirmez.
--
-- Yalnızca super_admin rolü çağırabilir (diğer herkes 'forbidden' hatası alır).
-- Seçilen kullanıcının panelde gördüğü bilgileri tek seferde döndürür:
-- profil + e-posta, test hakkı, testler (puan/ham kayıt yok), satın almalar,
-- uzman ise danışanlar ve davetler (davet bağlantısı / token VERİLMEZ).

create or replace function public.admin_view_user(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
begin
  if not public.is_super_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'profile', to_jsonb(p) || jsonb_build_object(
      'email', u.email,
      'last_sign_in_at', u.last_sign_in_at
    ),
    'tests', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id,
        'created_at', s.created_at,
        'participant_name', s.participant_name,
        'participant_age', s.participant_age,
        'profile_key', s.profile_key,
        'scenario_version', coalesce(s.metrics ->> 'scenarioVersion', 'v5'),
        'report_email_status', s.report_email_status,
        'report_email_to', s.report_email_to
      ) order by s.created_at desc)
      from public.test_sessions s
      where s.owner_id = p.id
    ), '[]'::jsonb),
    'individual_purchases', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
      from public.individual_test_purchases x
      where x.user_id = p.id
    ), '[]'::jsonb),
    'specialist_purchases', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.created_at desc)
      from public.specialist_test_purchases x
      where x.user_id = p.id
    ), '[]'::jsonb),
    'clients', coalesce((
      select jsonb_agg(to_jsonb(c) order by c.full_name)
      from public.specialist_clients c
      where c.specialist_id = p.id
    ), '[]'::jsonb),
    'invites', coalesce((
      select jsonb_agg((to_jsonb(i) - 'token') order by i.created_at desc)
      from public.test_invites i
      where i.psychologist_id = p.id
    ), '[]'::jsonb),
    'credit_history', coalesce((
      select jsonb_agg(to_jsonb(ct) order by ct.created_at desc)
      from (
        select * from public.credit_transactions t
        where t.user_id = p.id
        order by t.created_at desc
        limit 100
      ) ct
    ), '[]'::jsonb)
  )
  into v
  from public.profiles p
  left join auth.users u on u.id = p.id
  where p.id = p_user;

  if v is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

revoke all on function public.admin_view_user(uuid) from public, anon;
grant execute on function public.admin_view_user(uuid) to authenticated;
