-- Persistent, atomic quotas and single-use WhatsApp codes.
-- Only service_role may call these RPCs; clients cannot choose their own quota.
create schema if not exists private;

create table if not exists private.security_rate_limits (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  requests integer not null check (requests > 0),
  reset_at timestamptz not null
);
alter table private.security_rate_limits enable row level security;
revoke all on private.security_rate_limits from public, anon, authenticated;
create index if not exists security_rate_limits_reset_at_idx
  on private.security_rate_limits (reset_at);

create or replace function public.cd_check_rate_limit(
  p_key_hash text, p_limit integer, p_window_seconds integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  checked_at timestamptz := clock_timestamp();
  bucket private.security_rate_limits%rowtype;
begin
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$'
    or p_limit is null or p_limit < 1 or p_limit > 100000
    or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid rate limit parameters';
  end if;

  insert into private.security_rate_limits as current_bucket (key_hash, requests, reset_at)
  values (p_key_hash, 1, checked_at + make_interval(secs => p_window_seconds))
  on conflict (key_hash) do update
  set requests = case when current_bucket.reset_at <= checked_at then 1
    else least(current_bucket.requests + 1, p_limit + 1) end,
      reset_at = case when current_bucket.reset_at <= checked_at
        then checked_at + make_interval(secs => p_window_seconds)
        else current_bucket.reset_at end
  returning * into bucket;

  -- Bound retention and work per request. Raw IPs/phones are never persisted.
  delete from private.security_rate_limits
  where key_hash in (
    select key_hash from private.security_rate_limits
    where reset_at < checked_at - interval '1 day'
    order by reset_at limit 100
  );

  return jsonb_build_object(
    'allowed', bucket.requests <= p_limit,
    'retry_after', case when bucket.requests <= p_limit then 0
      else greatest(1, ceil(extract(epoch from bucket.reset_at - checked_at))::integer) end
  );
end;
$$;
revoke all on function public.cd_check_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.cd_check_rate_limit(text, integer, integer) to service_role;

create or replace function public.cd_consume_whatsapp_code(
  p_verification_id uuid, p_phone text, p_code_hash text, p_visitor_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  verification public.whatsapp_verifications%rowtype;
  checked_at timestamptz := clock_timestamp();
  matched boolean;
begin
  if p_code_hash is null or p_code_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('verified', false);
  end if;

  -- Lock before checking attempts/status so concurrent calls cannot reuse a code.
  select * into verification
  from public.whatsapp_verifications
  where id = p_verification_id and phone = p_phone
    and (p_visitor_id is null or visitor_id = p_visitor_id)
  for update;

  if not found or verification.status is distinct from 'pending'
    or coalesce(verification.attempts, 0) >= 5 then
    return jsonb_build_object('verified', false);
  end if;

  if verification.expires_at is null or verification.expires_at <= checked_at then
    update public.whatsapp_verifications set status = 'expired', code_hash = null
    where id = verification.id;
    return jsonb_build_object('verified', false);
  end if;

  matched := verification.code_hash is not null and verification.code_hash = p_code_hash;
  update public.whatsapp_verifications
  set attempts = coalesce(verification.attempts, 0) + 1,
      status = case when matched then 'verified'
        when coalesce(verification.attempts, 0) + 1 >= 5 then 'locked' else 'pending' end,
      verified_at = case when matched then checked_at else null end,
      code_hash = case when matched or coalesce(verification.attempts, 0) + 1 >= 5
        then null else code_hash end
  where id = verification.id;

  if matched then
    update public.contactos
    set phone_validation_status = 'verified', last_seen_at = checked_at
    where visitor_id = verification.visitor_id
      and regexp_replace(phone, '\D', '', 'g') = verification.phone;

    insert into public.visitor_profiles as profile (visitor_id, phone, last_seen_at, tags)
    values (verification.visitor_id, verification.phone, checked_at, array['whatsapp_verified'])
    on conflict (visitor_id) do update
    set phone = excluded.phone, last_seen_at = excluded.last_seen_at,
        tags = array(select distinct tag from unnest(coalesce(profile.tags, '{}'::text[]) || excluded.tags) as tag)
    where profile.phone is null or regexp_replace(profile.phone, '\D', '', 'g') = excluded.phone;
  end if;

  return jsonb_build_object('verified', matched);
end;
$$;
revoke all on function public.cd_consume_whatsapp_code(uuid, text, text, uuid) from public, anon, authenticated;
grant execute on function public.cd_consume_whatsapp_code(uuid, text, text, uuid) to service_role;
