-- 0006_records.sql 되돌리기 (새 서버 galog-rebuild 전용 — 운영 서버에서 실행 금지)
-- 표를 지우면 그 안의 기록도 모두 지워짐. 이용자 기록이 들어간 뒤에는 백업 없이 실행하지 않는다.
drop function if exists public.set_task_done(uuid, boolean);
drop table if exists public.money_entries, public.money_categories, public.task_assignments,
  public.tasks, public.events, public.record_notes, public.records cascade;
alter table public.care_subjects drop constraint if exists care_subjects_family_id_key;
drop function if exists private.user_in_family(uuid, uuid);
drop function if exists private.can_edit(uuid, text, uuid);
drop function if exists private.can_write(uuid);
drop function if exists private.can_see(uuid, text, uuid);
