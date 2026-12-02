-- 0005: 기본으로 열려 있던 권한 닫기 (2026-12-02 재시험에서 발견)
-- 로그인하지 않은 방문자(anon): 표에 아무 권한도 없음
revoke all on all tables in schema public from anon;
-- 로그인한 사람: 표 통째로 비우기 · 트리거 · 참조 권한 없음
revoke truncate, references, trigger on all tables in schema public from authenticated;
-- 구성원 표는 직접 바꾸지 않음(함수로만)
revoke update on public.family_members from authenticated;
-- 오류 기록은 남기기만
revoke select, update, delete on public.error_logs from authenticated;
-- 앞으로 만들 표에도 같은 기준
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke truncate, references, trigger on tables from authenticated;
alter default privileges in schema public revoke all on functions from anon;
-- 함수: 방문자는 못 부름
revoke execute on all functions in schema public from anon, public;
grant execute on function public.create_family(text, text, uuid), public.create_invite(uuid, text), public.accept_invite(text) to authenticated;
