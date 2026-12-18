-- Apply after the operational schema to make login throttling atomic and
-- admin-session logout revocable across server instances.

create table if not exists public.admin_sessions (
  session_id_hash text primary key check (session_id_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists admin_sessions_expiry_idx on public.admin_sessions (expires_at);
alter table public.admin_sessions enable row level security;
revoke all on public.admin_sessions from public, anon, authenticated, service_role;

create or replace function public.admin_login_rate_limit(p_ip_digest text, p_action text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare attempt_row public.admin_login_attempts%rowtype;
begin
  delete from public.admin_login_attempts
    where updated_at < now() - interval '7 days'
      and (locked_until is null or locked_until <= now());
  if p_action is null or p_action not in ('attempt', 'success')
     or p_ip_digest is null or p_ip_digest !~ '^[0-9a-f]{64}$' then
    raise exception 'INVALID_LOGIN_RATE_LIMIT_INPUT';
  end if;
  if p_action = 'success' then
    delete from public.admin_login_attempts where ip_digest = p_ip_digest;
    return true;
  end if;

  insert into public.admin_login_attempts (ip_digest) values (p_ip_digest) on conflict (ip_digest) do nothing;
  select * into attempt_row from public.admin_login_attempts where ip_digest = p_ip_digest for update;
  if attempt_row.window_started_at < now() - interval '15 minutes' then
    update public.admin_login_attempts
      set attempts = 0, window_started_at = now(), locked_until = null, updated_at = now()
      where ip_digest = p_ip_digest
      returning * into attempt_row;
  end if;
  if attempt_row.locked_until is not null and attempt_row.locked_until > now() then return false; end if;
  if attempt_row.attempts >= 5 then
    update public.admin_login_attempts
      set locked_until = coalesce(locked_until, now() + interval '15 minutes'), updated_at = now()
      where ip_digest = p_ip_digest;
    return false;
  end if;

  update public.admin_login_attempts
    set attempts = attempts + 1,
        locked_until = case when attempts + 1 >= 5 then now() + interval '15 minutes' else null end,
        updated_at = now()
    where ip_digest = p_ip_digest;
  return true;
end;
$$;

create or replace function public.create_admin_session(p_session_id_hash text, p_expires_at timestamptz)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id_hash is null or p_session_id_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at is null or p_expires_at <= now()
     or p_expires_at > now() + interval '8 hours 1 minute' then
    raise exception 'INVALID_ADMIN_SESSION';
  end if;
  delete from public.admin_sessions
    where expires_at <= now() or revoked_at < now() - interval '7 days';
  insert into public.admin_sessions (session_id_hash, expires_at)
  values (p_session_id_hash, p_expires_at);
end;
$$;

create or replace function public.admin_session_is_valid(p_session_id_hash text)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id_hash is null or p_session_id_hash !~ '^[0-9a-f]{64}$' then return false; end if;
  return exists (
    select 1 from public.admin_sessions
    where session_id_hash = p_session_id_hash
      and expires_at > now()
      and revoked_at is null
  );
end;
$$;

create or replace function public.revoke_admin_session(p_session_id_hash text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if p_session_id_hash is null or p_session_id_hash !~ '^[0-9a-f]{64}$' then return; end if;
  update public.admin_sessions set revoked_at = now()
    where session_id_hash = p_session_id_hash and revoked_at is null;
end;
$$;

revoke all on function public.admin_login_rate_limit(text, text) from public, anon, authenticated;
revoke all on function public.create_admin_session(text, timestamptz) from public, anon, authenticated;
revoke all on function public.admin_session_is_valid(text) from public, anon, authenticated;
revoke all on function public.revoke_admin_session(text) from public, anon, authenticated;
grant execute on function public.admin_login_rate_limit(text, text) to service_role;
grant execute on function public.create_admin_session(text, timestamptz) to service_role;
grant execute on function public.admin_session_is_valid(text) to service_role;
grant execute on function public.revoke_admin_session(text) to service_role;
