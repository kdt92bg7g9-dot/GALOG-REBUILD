-- 0008: 새 가록 가입 잠시 닫기(약관 · 처리방침 · 동의 화면 전까지). 옮겨 온 계정의 로그인은 그대로.
-- 가입 서비스(supabase_auth_admin)가 새 계정을 넣으려 하면 막고, 옮기기 프로그램(postgres)은 통과.
-- 되돌리기(가입 열기): 0008_signup_closed_rollback.sql
create or replace function private.block_public_signup() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'supabase_auth_admin' then
    raise exception 'signup_closed';
  end if;
  return new;
end $$;
revoke all on function private.block_public_signup() from public, anon, authenticated;
create trigger block_public_signup before insert on auth.users
  for each row execute function private.block_public_signup();
