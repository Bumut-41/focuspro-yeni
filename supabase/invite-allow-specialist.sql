-- 29.12.2026 — Uzman hesapları da davetle test çözebilir ("uzman da uzmana test atayabilsin").
-- Önce: yalnızca role = 'individual' kabul edebiliyordu (invite_individual_only).
-- Şimdi: 'individual' VEYA 'psychologist' kabul edebilir. Admin / super_admin hâlâ kabul edemez.
-- get_active_invite_for_user DEĞİŞMEDİ: e-postaya gelen davetin girişte OTOMATİK bağlanması yalnızca
-- bireyselde kalır; uzman daveti yalnızca davet bağlantısıyla (token) kabul eder. Böylece uzmanın kendi
-- danışanına başlattığı test yanlışlıkla davet testine dönüşmez.
-- Geri almak: aşağıdaki koşulu "role <> 'individual'" yapın (eski hâl).

create or replace function public.accept_test_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_uid uuid := auth.uid();
  v_inv public.test_invites%rowtype;
  v_user_email text;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  select * into v_inv from public.test_invites where token = p_token for update;
  if not found then
    raise exception 'invite_not_found';
  end if;

  if v_inv.expires_at < now() and v_inv.status in ('pending', 'accepted') then
    update public.test_invites set status = 'expired' where id = v_inv.id;
    raise exception 'invite_expired';
  end if;

  if v_inv.status = 'completed' then
    raise exception 'invite_already_used';
  end if;

  if v_inv.status = 'cancelled' then
    raise exception 'invite_cancelled';
  end if;

  if v_inv.status = 'expired' then
    raise exception 'invite_expired';
  end if;

  select lower(email) into v_user_email from auth.users where id = v_uid;
  if v_user_email is distinct from v_inv.recipient_email then
    raise exception 'email_mismatch';
  end if;

  -- Bireysel ve uzman hesaplar davet kabul edebilir; admin hesapları edemez.
  if exists (select 1 from public.profiles where id = v_uid and role not in ('individual', 'psychologist')) then
    raise exception 'invite_individual_only';
  end if;

  if v_inv.taker_id is not null and v_inv.taker_id <> v_uid then
    raise exception 'invite_taken';
  end if;

  if v_inv.status = 'accepted' and v_inv.taker_id = v_uid then
    return jsonb_build_object('ok', true, 'invite_id', v_inv.id);
  end if;

  if v_inv.status <> 'pending' then
    raise exception 'invite_invalid_status';
  end if;

  update public.test_invites
  set status = 'accepted', taker_id = v_uid, accepted_at = coalesce(accepted_at, now())
  where id = v_inv.id;

  return jsonb_build_object('ok', true, 'invite_id', v_inv.id);
end;
$function$;
