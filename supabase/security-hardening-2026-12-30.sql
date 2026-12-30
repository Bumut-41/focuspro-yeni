-- 30.12.2026 — GÜVENLİK SIKILAŞTIRMA (tarama bulguları)
-- Tamamı tek işlemde; hata olursa hiçbiri uygulanmaz. Mevcut veriyi DEĞİŞTİRMEZ.
--
-- KRİTİK-1: Giriş yapmış herhangi bir kullanıcı tarayıcıdan kendi profilinde role='super_admin' ve
--           test_credits=99999 yapabiliyordu (profiles tablosunda tüm sütunlara UPDATE yetkisi + koruma yok).
-- KRİTİK-2: Kayıtta (auth.signUp) user_metadata.role = 'super_admin' gönderilerek yönetici hesabı açılabiliyordu.
-- KRİTİK-3: purchase_test_credits(p_amount) ödeme/yetki kontrolü olmadan herkese 500'e kadar kredi veriyordu.
-- ORTA: test_sessions doğrudan INSERT (krediyi atlayarak) ve UPDATE ile owner_id/taker_id değiştirilebiliyordu.
-- ORTA: Yönetici RPC'leri anonim rolle de çağrılabiliyordu (içeride kontrol var; derinlemesine savunma).
-- ORTA: Dosya kovalarında boyut/tür sınırı yoktu (uzman başvuru belgesi anonim yüklenebiliyor).

begin;

-- 1) Kayıtta rol yalnızca bireysel / uzman olabilir.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_role public.user_role;
  v_name text;
  v_birth date;
  v_completed boolean;
begin
  v_role := case
    when new.raw_user_meta_data->>'role' = 'psychologist' then 'psychologist'::public.user_role
    else 'individual'::public.user_role
  end;
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data->>'full_name'), ''),
    nullif(trim(new.raw_user_meta_data->>'name'), ''),
    split_part(coalesce(new.email, ''), '@', 1),
    'Kullanıcı'
  );
  v_birth := nullif(new.raw_user_meta_data->>'birth_date', '')::date;
  v_completed := v_birth is not null;

  insert into public.profiles (id, role, full_name, birth_date, test_credits, profile_completed)
  values (new.id, v_role, v_name, v_birth, 0, v_completed)
  on conflict (id) do update set
    full_name = excluded.full_name
  where public.profiles.profile_completed = false;

  return new;
end;
$function$;

-- 2) Profil koruması: istemciden (authenticated/anon) gelen güncellemede
--    test hakkı değişmez; rol yalnızca profil tamamlanırken bireysel/uzman seçilebilir.
--    Sunucu fonksiyonları (satın alma, admin kredi vb.) postgres olarak çalıştığı için etkilenmez.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if current_user in ('authenticated', 'anon') and not public.is_super_admin() then
    new.id := old.id;
    new.test_credits := old.test_credits;
    new.created_at := old.created_at;
    if new.role is distinct from old.role then
      if old.profile_completed = false
         and old.role in ('individual', 'psychologist')
         and new.role in ('individual', 'psychologist') then
        null; -- ilk profil tamamlamada rol seçimi serbest
      else
        new.role := old.role;
      end if;
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update
  before update on public.profiles
  for each row execute function public.guard_profile_update();

-- 3) Test kaydı koruması: istemciden kimlik/sahiplik/ham veri değiştirilemez (rapor/puan alanları serbest).
create or replace function public.guard_session_update()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    new.id := old.id;
    new.owner_id := old.owner_id;
    new.taker_id := old.taker_id;
    new.invite_id := old.invite_id;
    new.created_at := old.created_at;
    new.logs := old.logs;
    new.target := old.target;
    new.participant_name := old.participant_name;
    new.participant_age := old.participant_age;
    new.profile_key := old.profile_key;
  end if;
  return new;
end;
$function$;

drop trigger if exists guard_session_update on public.test_sessions;
create trigger guard_session_update
  before update on public.test_sessions
  for each row execute function public.guard_session_update();

-- Test kaydı yalnızca complete_test_session (kredi düşen sunucu fonksiyonu) ile oluşturulur.
revoke insert on public.test_sessions from anon, authenticated;

-- 4) Demo kredi fonksiyonu: yalnızca yönetici.
create or replace function public.purchase_test_credits(p_amount integer)
returns integer
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_new integer;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;
  if p_amount < 1 or p_amount > 500 then
    raise exception 'invalid_amount';
  end if;

  update public.profiles
  set test_credits = test_credits + p_amount
  where id = v_uid
  returning test_credits into v_new;

  insert into public.credit_transactions (user_id, delta, reason)
  values (v_uid, p_amount, 'purchase_demo');

  return v_new;
end;
$function$;

-- 5) Anonim (giriş yapmamış) rol bu fonksiyonları çağıramaz (giriş yapmış kullanıcılar etkilenmez).
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'accept_test_invite','admin_add_credits','admin_list_profiles','admin_set_user_role',
        'attach_session_press_timeline','complete_test_session','create_test_invite',
        'get_active_invite_for_user','get_individual_purchase_quota','purchase_individual_tests',
        'purchase_specialist_tests','purchase_test_credits','record_invite_email_status',
        'record_report_email_status','set_session_report_pdf','super_admin_delete_user',
        'super_admin_set_credits','admin_view_user','my_test_sessions'
      )
  loop
    execute format('revoke execute on function %s from public, anon', r.fn);
    execute format('grant execute on function %s to authenticated', r.fn);
  end loop;
end $$;

-- 6) Dosya kovası sınırları.
update storage.buckets
set file_size_limit = 10485760, -- 10 MB
    allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
where id = 'specialist-documents';

update storage.buckets
set file_size_limit = 26214400, -- 25 MB
    allowed_mime_types = array['application/pdf']
where id = 'reports';

commit;
