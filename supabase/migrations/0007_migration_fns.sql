-- 0007: 옛 가록 → 새 가록 옮기기 함수 (시험 계정 전용, MIG-02)
-- 대상: galog-rebuild 전용. 되돌리기: 0007_migration_fns_rollback.sql (함수만 지움 — 옮긴 기록 되돌리기는 private.mig_undo)
-- 원칙
--  · 옛 서버는 읽기만. 이 함수는 새 서버에만 쓴다.
--  · 이용자 · 운영자 모두 부를 수 없음(private, 실행 권한 없음) — 옮기기 프로그램이 서버 관리자 연결로만 부름.
--  · 기록 내용은 이 대화나 로그에 남기지 않음 — 함수는 건수만 돌려줌.
--  · 보는 범위: 옛 서비스에서 함께 보던 반려동물 기록만 family, 나머지는 모두 private(나만) — 옮기면서 새로 남에게 보이지 않게.
--  · 위치 좌표 · 큰 사진 칸은 옮기지 않음(사진은 다음 차례). 그 밖의 칸은 meta 에 그대로 남겨 잃는 정보가 없게.
--  · 같은 기록을 두 번 옮기지 않음(migration_log 로 확인) — 다시 돌려도 안전.

create or replace function private.mig_ts(p text) returns timestamptz
language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p = '' then return null; end if;
  if p ~ '^\d{4}-\d{2}-\d{2}$' then return (p::date + time '12:00') at time zone 'Asia/Seoul'; end if;
  return p::timestamptz;
exception when others then return null;
end $$;

create or replace function private.mig_seen(p_source text, p_id text) returns uuid
language sql stable set search_path = '' as $$
  select target_id::uuid from public.migration_log where source = p_source and source_id = p_id order by id limit 1;
$$;

create or replace function private.mig_log(p_batch text, p_source text, p_id text, p_table text, p_target uuid, p_user uuid)
returns void language sql set search_path = '' as $$
  insert into public.migration_log (batch, source, source_id, target_table, target_id, user_id)
  values (p_batch, p_source, p_id, p_table, p_target::text, p_user);
$$;

-- meta 정리: 식별 칸 · 사진 · 위치 · 큰 칸 빼기
create or replace function private.mig_meta(x jsonb, p_arr text) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) || jsonb_build_object('legacy', p_arr)
  from jsonb_each(x) e(k, v)
  where k not in ('id', '_by', '_u', 'by', 'photo', 'photos', 'img', 'image', 'path', 'route', 'points', 'coords',
                  'track', 'line', 'lat', 'lng', 'lon', 'latlng', 'geo', 'pos', 'gpsPath')
    and pg_column_size(v) <= 2000;
$$;

create or replace function private.mig_import(b jsonb, p_batch text) returns jsonb
language plpgsql set search_path = '' as $$
declare
  uid uuid := (b->>'user_id')::uuid;
  fid uuid; n jsonb := '{}'::jsonb;
  p jsonb := coalesce(b->'pet', '{}'::jsonb);
  tomb jsonb := coalesce(p->'tomb', '{}'::jsonb);
  dlk jsonb := coalesce(p->'deletedLogKeys', '[]'::jsonb);
  shared jsonb := coalesce(b->'pet_shared', '[]'::jsonb);
  pet jsonb; x jsonb; v jsonb; arr text; src jsonb; pkey text; sid uuid; tid uuid; rid uuid;
  k text; t timestamptz; t2 timestamptz; num numeric; unit text; author uuid; vis text; cat_name text; cat_id uuid;
  arrs text[] := array['logs','walks','acts','behaviors','poops','pees','medLogs','waters','grooms','scans','vax','visits','trains','weights','signs'];
  expl jsonb := '{"food":"식비","cafe":"카페·간식","transport":"교통","housing":"주거·관리","living":"생활용품","health":"의료·건강","education":"교육","leisure":"문화·여가","beauty":"의류·미용","event":"경조사","baby":"육아","pet":"반려동물","saving":"저축","bizexp":"사업 경비","etc":"기타","salary":"급여","side":"부수입","biz":"사업소득","allowance":"용돈","finance":"이자·배당","support":"지원금·수당","etc_in":"기타 수입"}';
begin
  if uid is null or not exists (select 1 from auth.users where id = uid) then raise exception 'mig_no_user'; end if;

  -- ① 가족 공간: 이미 관리자인 공간이 있으면 그것, 없으면 새로
  select m.family_id into fid from public.family_members m
   where m.user_id = uid and m.role = 'admin' and m.left_at is null order by m.joined_at limit 1;
  if fid is null then
    insert into public.families (name, created_by) values (left(coalesce(nullif(trim(b->>'family_name'), ''), '우리 집'), 40), uid) returning id into fid;
    insert into public.family_members (family_id, user_id, role) values (fid, uid, 'admin');
    update public.profiles set last_family_id = fid where id = uid and last_family_id is null;
    perform private.mig_log(p_batch, 'family', uid::text, 'families', fid, uid);
    n := n || '{"family_new":1}';
  end if;

  -- ② 반려동물 + 기록
  for pet in select * from jsonb_array_elements(coalesce(p->'pets', '[]'::jsonb)) loop
    if jsonb_typeof(pet) <> 'object' or coalesce(trim(pet->>'name'), '') = '' then continue; end if;
    if tomb ? ('pets:' || (pet->>'id')) then n := jsonb_set(n, '{pet_skipped_deleted}', to_jsonb(coalesce((n->>'pet_skipped_deleted')::int, 0) + 1)); continue; end if;
    pkey := lower(trim(pet->>'name')) || '|' || lower(coalesce(trim(pet->>'species'), ''));
    sid := private.mig_seen('pet_subject', fid::text || ':' || pkey);
    if sid is null then
      insert into public.care_subjects (family_id, kind, name, birth, species, sex, created_by)
      values (fid, 'pet', left(trim(pet->>'name'), 40),
              case when pet->>'birth' ~ '^\d{4}-\d{2}-\d{2}$' then (pet->>'birth')::date end,
              left(nullif(trim(coalesce(pet->>'breed', pet->>'species')), ''), 40),
              case lower(coalesce(pet->>'sex', '')) when 'female' then 'female' when 'f' then 'female' when '암컷' then 'female' when '여아' then 'female'
                                                    when 'male' then 'male' when 'm' then 'male' when '수컷' then 'male' when '남아' then 'male' else 'unknown' end,
              uid)
      returning id into sid;
      perform private.mig_log(p_batch, 'pet_subject', fid::text || ':' || pkey, 'care_subjects', sid, uid);
      n := jsonb_set(n, '{pets}', to_jsonb(coalesce((n->>'pets')::int, 0) + 1));
    else
      n := jsonb_set(n, '{pets_merged}', to_jsonb(coalesce((n->>'pets_merged')::int, 0) + 1));
    end if;
    vis := case when shared ? pkey then 'family' else 'private' end;
    -- 보고 있던 아이는 맨 위 칸, 나머지는 store[아이 번호] 칸
    src := case when pet->>'id' = p->>'activePetId' then p else coalesce(p->'store'->(pet->>'id'), '{}'::jsonb) end;
    foreach arr in array arrs loop
      for x in select * from jsonb_array_elements(case when jsonb_typeof(src->arr) = 'array' then src->arr else '[]'::jsonb end) loop
        if jsonb_typeof(x) <> 'object' then continue; end if;
        if tomb ? (arr || ':' || coalesce(x->>'id', '')) or (arr = 'logs' and dlk ? coalesce(x->>'id', '')) then
          n := jsonb_set(n, '{rec_skipped_deleted}', to_jsonb(coalesce((n->>'rec_skipped_deleted')::int, 0) + 1)); continue; end if;
        if private.mig_seen('pet:' || arr, sid::text || ':' || coalesce(x->>'id', md5(x::text))) is not null then
          n := jsonb_set(n, '{rec_already}', to_jsonb(coalesce((n->>'rec_already')::int, 0) + 1)); continue; end if;
        t := private.mig_ts(coalesce(x->>'ts', x->>'start', x->>'date'));
        if t is null then n := jsonb_set(n, '{rec_skipped_no_time}', to_jsonb(coalesce((n->>'rec_skipped_no_time')::int, 0) + 1)); continue; end if;
        k := case arr when 'logs' then case x->>'type' when '간식' then 'snack' else 'meal' end
                      when 'walks' then 'walk' when 'acts' then case x->>'type' when '미용' then 'groom' else 'activity' end
                      when 'behaviors' then 'behavior' when 'poops' then 'poop' when 'pees' then 'pee' when 'medLogs' then 'med'
                      when 'waters' then 'water' when 'grooms' then 'groom' when 'scans' then 'scan' when 'vax' then 'vax'
                      when 'visits' then 'visit' when 'trains' then 'train' when 'weights' then 'weight' else 'sign' end;
        num := null; unit := null;
        begin
          case arr
            when 'walks' then num := (x->>'durationMin')::numeric; unit := 'min';
            when 'acts' then num := (x->>'durationMin')::numeric; unit := 'min';
            when 'trains' then num := (x->>'mins')::numeric; unit := 'min';
            when 'waters' then num := (x->>'ml')::numeric; unit := 'ml';
            when 'weights' then num := (x->>'kg')::numeric; unit := 'kg';
            when 'logs' then num := (x->>'grams')::numeric; unit := 'g';
            when 'visits' then num := (x->>'cost')::numeric; unit := 'KRW';
            when 'grooms' then num := (x->>'cost')::numeric; unit := 'KRW';
            else null;
          end case;
        exception when others then num := null; end;
        if num is null then unit := null; end if;
        t2 := case when arr = 'walks' then private.mig_ts(x->>'end') end;
        if t2 is not null and t2 < t then t2 := null; end if;
        author := case when coalesce(x->>'_by', '') ~ '^[0-9a-f-]{36}$' and exists (select 1 from auth.users where id = (x->>'_by')::uuid)
                       then (x->>'_by')::uuid else uid end;
        insert into public.records (family_id, subject_id, kind, at, ended_at, value_num, value_unit, value_text, meta, visibility, created_by, created_at)
        values (fid, sid, k, t, t2, num, unit, left(coalesce(nullif(x->>'note', ''), nullif(x->>'memo', '')), 2000),
                private.mig_meta(x, arr) || case when author = uid and coalesce(x->>'_by', uid::text) <> uid::text then '{"other_author":true}'::jsonb else '{}'::jsonb end,
                vis, author, t)
        returning id into rid;
        perform private.mig_log(p_batch, 'pet:' || arr, sid::text || ':' || coalesce(x->>'id', md5(x::text)), 'records', rid, uid);
        n := jsonb_set(n, '{records}', to_jsonb(coalesce((n->>'records')::int, 0) + 1));
      end loop;
    end loop;
  end loop;

  -- ③ 가계부(book): 닫힌 기능(사업 공간 store · 예산 spacebudget) · 지운 줄 · 0원 제외, 결제 수단은 옮기지 않음(닫힌 기능)
  for v in select * from jsonb_array_elements(coalesce(b->'book', '[]'::jsonb)) loop
    x := v->'value';
    if coalesce((v->>'deleted')::boolean, false) or x is null or jsonb_typeof(x) <> 'object'
       or x->>'type' is distinct from 'entry' or x->>'space' = 'store' or x->>'kind' not in ('expense', 'income') then
      n := jsonb_set(n, '{book_skipped}', to_jsonb(coalesce((n->>'book_skipped')::int, 0) + 1)); continue; end if;
    if private.mig_seen('book', uid::text || ':' || (x->>'id')) is not null then continue; end if;
    begin num := round((x->>'amount')::numeric); exception when others then num := null; end;
    t := private.mig_ts(x->>'date');
    if num is null or num <= 0 or t is null then n := jsonb_set(n, '{book_skipped}', to_jsonb(coalesce((n->>'book_skipped')::int, 0) + 1)); continue; end if;
    cat_id := null;
    cat_name := left(coalesce(expl->>(x->>'category'), nullif(trim(x->>'category'), '')), 20);
    if cat_name is not null then
      select id into cat_id from public.money_categories where family_id = fid and kind = x->>'kind' and name = cat_name and deleted_at is null;
      if cat_id is null then
        insert into public.money_categories (family_id, kind, name, created_by) values (fid, x->>'kind', cat_name, uid) returning id into cat_id;
        perform private.mig_log(p_batch, 'book_category', fid::text || ':' || (x->>'kind') || ':' || cat_name, 'money_categories', cat_id, uid);
      end if;
    end if;
    insert into public.money_entries (family_id, kind, amount, category_id, memo, at, visibility, created_by)
    values (fid, x->>'kind', num, cat_id, left(nullif(x->>'memo', ''), 500), t, 'private', uid) returning id into tid;
    perform private.mig_log(p_batch, 'book', uid::text || ':' || (x->>'id'), 'money_entries', tid, uid);
    n := jsonb_set(n, '{money}', to_jsonb(coalesce((n->>'money')::int, 0) + 1));
  end loop;

  -- ④ 경조사(envelope) → 주고받은 돈. 금액 없는 줄(물건만 준 경우)은 옮기지 않고 건수만 셈
  for x in select * from jsonb_array_elements(coalesce(b->'env', '[]'::jsonb)) loop
    if private.mig_seen('envelope', x->>'id') is not null then continue; end if;
    begin num := round((x->>'amount')::numeric); exception when others then num := null; end;
    if num is null or num <= 0 then n := jsonb_set(n, '{gift_skipped_no_amount}', to_jsonb(coalesce((n->>'gift_skipped_no_amount')::int, 0) + 1)); continue; end if;
    t := coalesce(private.mig_ts(x->>'event_date'), private.mig_ts(x->>'created_at'), now());
    insert into public.money_entries (family_id, kind, amount, memo, at, counterpart, occasion, visibility, created_by)
    values (fid, case x->>'direction' when 'out' then 'gift_out' else 'gift_in' end, num,
            left(nullif(concat_ws(' · ', nullif(x->>'relation', ''), nullif(coalesce(x->>'gift_label', x->>'gift'), ''), nullif(x->>'memo', '')), ''), 500),
            t, left(nullif(trim(x->>'person'), ''), 40),
            case x->>'kind' when 'wedding' then 'wedding' when 'funeral' then 'funeral' when 'baby' then 'first_birthday' when 'birthday' then 'birthday' else 'other' end,
            'private', uid) returning id into tid;
    perform private.mig_log(p_batch, 'envelope', x->>'id', 'money_entries', tid, uid);
    n := jsonb_set(n, '{gifts}', to_jsonb(coalesce((n->>'gifts')::int, 0) + 1));
  end loop;

  -- ⑤ 캘린더: 일정 → events, 메모 → records(memo)
  for x in select * from jsonb_array_elements(coalesce(b->'cal', '[]'::jsonb)) loop
    if private.mig_seen('calendar', x->>'id') is not null then continue; end if;
    if coalesce(x->>'day', '') !~ '^\d{4}-\d{2}-\d{2}$' then
      n := jsonb_set(n, '{cal_skipped_no_day}', to_jsonb(coalesce((n->>'cal_skipped_no_day')::int, 0) + 1)); continue; end if;
    if x->>'kind' = 'memo' then
      insert into public.records (family_id, kind, at, value_text, meta, visibility, created_by)
      values (fid, 'memo', coalesce(private.mig_ts(x->>'day'), now()),
              left(nullif(concat_ws(E'\n', nullif(x->>'title', ''), nullif(x->>'body', '')), ''), 2000),
              '{"legacy":"calendar_memo"}', 'private', uid) returning id into tid;
      perform private.mig_log(p_batch, 'calendar', x->>'id', 'records', tid, uid);
      n := jsonb_set(n, '{memos}', to_jsonb(coalesce((n->>'memos')::int, 0) + 1));
    else
      t := case when x->>'at_time' ~ '^\d{1,2}:\d{2}$' then ((x->>'day')::date + (x->>'at_time')::time) at time zone 'Asia/Seoul'
                else ((x->>'day')::date + time '00:00') at time zone 'Asia/Seoul' end;
      t2 := case when x->>'end_time' ~ '^\d{1,2}:\d{2}$' then ((x->>'day')::date + (x->>'end_time')::time) at time zone 'Asia/Seoul' end;
      if t2 is not null and t2 < t then t2 := null; end if;
      insert into public.events (family_id, title, memo, starts_at, ends_at, all_day, visibility, created_by)
      values (fid, left(coalesce(nullif(trim(x->>'title'), ''), '일정'), 100),
              left(nullif(concat_ws(E'\n', nullif(x->>'place', ''), nullif(x->>'body', ''), nullif(x->>'url', '')), ''), 2000),
              t, t2, not coalesce(x->>'at_time' ~ '^\d{1,2}:\d{2}$', false), 'private', uid) returning id into tid;
      perform private.mig_log(p_batch, 'calendar', x->>'id', 'events', tid, uid);
      n := jsonb_set(n, '{events}', to_jsonb(coalesce((n->>'events')::int, 0) + 1));
    end if;
  end loop;

  -- ⑥ 계획 할 일 → tasks(한 번 하는 일). 계획 이름은 메모로
  for x in select * from jsonb_array_elements(coalesce(b->'proj_items', '[]'::jsonb)) loop
    if private.mig_seen('proj_item', x->>'id') is not null then continue; end if;
    insert into public.tasks (family_id, title, memo, kind, due_at, visibility, done_at, done_by, created_by)
    values (fid, left(coalesce(nullif(trim(x->>'title'), ''), '할 일'), 100),
            left((select pj->>'title' from jsonb_array_elements(coalesce(b->'proj', '[]'::jsonb)) pj where pj->>'id' = x->>'proj_id' limit 1), 2000),
            'once', private.mig_ts(x->>'due_on'), 'private',
            case when coalesce((x->>'done')::boolean, false) then coalesce(private.mig_ts(x->>'done_at'), private.mig_ts(x->>'updated_at'), now()) end,
            case when coalesce((x->>'done')::boolean, false) then uid end, uid) returning id into tid;
    perform private.mig_log(p_batch, 'proj_item', x->>'id', 'tasks', tid, uid);
    n := jsonb_set(n, '{tasks}', to_jsonb(coalesce((n->>'tasks')::int, 0) + 1));
  end loop;

  return n || jsonb_build_object('family_id', fid);
end $$;

-- 되돌리기: 한 묶음(batch)으로 옮긴 것을 거꾸로 지움(계정 포함). 다른 묶음이 같은 반려동물을 쓰면 막힘 → 나중 묶음부터 되돌림
create or replace function private.mig_undo(p_batch text) returns jsonb
language plpgsql set search_path = '' as $$
declare n jsonb := '{}'::jsonb; c int; tb text;
begin
  foreach tb in array array['tasks', 'money_entries', 'records', 'events', 'money_categories', 'care_subjects', 'families', 'auth_users'] loop
    if tb = 'auth_users' then
      delete from auth.users where id::text in (select target_id from public.migration_log where batch = p_batch and target_table = tb);
    else
      execute format('delete from public.%I where id::text in (select target_id from public.migration_log where batch = $1 and target_table = $2)', tb)
        using p_batch, tb;
    end if;
    get diagnostics c = row_count;
    n := n || jsonb_build_object(tb, c);
  end loop;
  delete from public.migration_log where batch = p_batch;
  return n;
end $$;

revoke all on function private.mig_ts(text), private.mig_seen(text, text), private.mig_log(text, text, text, text, uuid, uuid),
  private.mig_meta(jsonb, text), private.mig_import(jsonb, text), private.mig_undo(text) from public, anon, authenticated;
