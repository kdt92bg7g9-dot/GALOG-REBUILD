-- 0007_migration_fns.sql 되돌리기 (함수만 지움. 옮긴 기록을 되돌리려면 먼저 select private.mig_undo('<묶음 이름>'))
drop function if exists private.mig_undo(text);
drop function if exists private.mig_import(jsonb, text);
drop function if exists private.mig_meta(jsonb, text);
drop function if exists private.mig_log(text, text, text, text, uuid, uuid);
drop function if exists private.mig_seen(text, text);
drop function if exists private.mig_ts(text);
