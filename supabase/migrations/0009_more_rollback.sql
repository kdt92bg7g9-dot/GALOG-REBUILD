-- 0009_more.sql 되돌리기 (새 서버 galog-rebuild 전용 — 운영 서버에서 실행 금지)
-- 표를 지우면 그 안의 기록도 모두 지워짐. 이용자 기록이 들어간 뒤에는 백업 없이 실행하지 않는다.
select cron.unschedule('galog-purge-trash');
drop function if exists private.purge_trash();
drop trigger if exists posts_notify on public.posts;
drop trigger if exists comments_notify on public.comments;
drop trigger if exists task_assignments_notify on public.task_assignments;
drop function if exists private.notify_fanout();
drop table if exists public.notifications;
drop policy if exists photos_obj_insert on storage.objects;
drop policy if exists photos_obj_select on storage.objects;
drop table if exists public.photos;
-- 저장소 photos 안의 파일은 저장소 화면에서 비운 뒤 지운다(직접 지우기 금지)
drop table if exists public.anniversaries;
drop table if exists public.comments;
drop table if exists public.posts;
drop function if exists public.set_task_day_done(uuid, date, boolean);
drop table if exists public.task_checks;
alter table public.tasks drop constraint if exists tasks_repeat_rule_shape;
