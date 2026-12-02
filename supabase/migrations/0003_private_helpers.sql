-- 0003: 권한 확인 도우미 함수를 바깥에서 부를 수 없는 private 묶음으로 옮김
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;
alter function public.is_family_member(uuid) set schema private;
alter function public.family_role(uuid) set schema private;
alter function public.shares_family_with(uuid) set schema private;
