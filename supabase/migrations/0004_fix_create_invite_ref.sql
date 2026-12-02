-- 0004: 0003 으로 옮긴 도우미 함수를 create_invite 가 새 자리에서 부르게 고침
create or replace function public.create_invite(p_family uuid, p_role text default 'member')
returns text language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  if coalesce(private.family_role(p_family), '') not in ('admin', 'co_admin') then raise exception 'not_allowed'; end if;
  if p_role not in ('co_admin', 'member', 'viewer') then raise exception 'bad_role'; end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.invites (family_id, token_hash, role, created_by)
  values (p_family, encode(extensions.digest(v_token, 'sha256'), 'hex'), p_role, auth.uid());
  insert into public.audit_logs (family_id, actor_id, action, detail) values (p_family, auth.uid(), 'invite.create', jsonb_build_object('role', p_role));
  return v_token;
end;
$$;
