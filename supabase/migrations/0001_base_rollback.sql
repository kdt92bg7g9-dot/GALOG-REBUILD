-- 0001~0005 전체 되돌리기 (0006 이 있으면 0006_records_rollback.sql 을 먼저) (새 서버 galog-rebuild 전용 — 운영 서버에서 실행 금지)
-- 표를 지우면 그 안의 기록도 모두 지워짐. 이용자 기록이 들어간 뒤에는 백업 없이 실행하지 않는다.
drop trigger if exists on_auth_user_created on auth.users;
drop function if exists public.accept_invite(text);
drop function if exists public.create_invite(uuid, text);
drop function if exists public.create_family(text, text, uuid);
drop table if exists public.migration_log, public.audit_logs, public.error_logs, public.care_subjects,
  public.invites, public.family_members, public.families, public.consents, public.profiles cascade;
drop function if exists public.touch_updated_at();
drop function if exists public.handle_new_user();
drop function if exists private.shares_family_with(uuid);
drop function if exists private.family_role(uuid);
drop function if exists private.is_family_member(uuid);
drop function if exists public.shares_family_with(uuid);
drop function if exists public.family_role(uuid);
drop function if exists public.is_family_member(uuid);
drop schema if exists private;
-- 0005 의 「앞으로 만들 표」 기준은 그대로 둬도 해가 없음(권한을 더 좁히는 설정)
