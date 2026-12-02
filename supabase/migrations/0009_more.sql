-- 0009: 정기 할 일(날마다 체크) · 가족 소식 · 댓글 · 앱 안 알림 · 기념일 · 사진 · 휴지통 30일 비우기
-- 대상: galog-rebuild 전용. 되돌리기: 0009_more_rollback.sql
-- 원칙은 0006 과 같음: family_id · 보는 범위 · 휴지통(deleted_at) · 진짜 삭제 권한 없음 · 운영자 예외 없음
--  · 알림에는 기록 내용을 복사하지 않음(종류 · 누가 · 어떤 줄만) — 화면이 그 줄을 열 때 서버 규칙이 다시 확인
--  · 사진은 비공개 저장소 · 가족 번호 폴더 · 그 사진이 붙은 기록/소식을 볼 수 있는 사람만 열 수 있음

-- ── 일정 · 할 일 연결: 일정이 지워져도 붙은 할 일은 남김(일정 칸만 비움) ──
alter table public.tasks drop constraint tasks_family_id_event_id_fkey;
alter table public.tasks add constraint tasks_family_id_event_id_fkey
  foreign key (family_id, event_id) references public.events (family_id, id) on delete set null (event_id);
alter table public.money_entries drop constraint money_entries_family_id_event_id_fkey;
alter table public.money_entries add constraint money_entries_family_id_event_id_fkey
  foreign key (family_id, event_id) references public.events (family_id, id) on delete set null (event_id);

-- ── 정기 할 일: repeat_rule = 'daily' 또는 'weekly:1,3,5'(1=월 … 7=일) ──
alter table public.tasks add constraint tasks_repeat_rule_shape
  check (repeat_rule is null or repeat_rule = 'daily' or repeat_rule ~ '^weekly:[1-7](,[1-7]){0,6}$');

create table public.task_checks (
  task_id uuid not null,
  family_id uuid not null,
  day date not null,
  done_at timestamptz not null default now(),
  done_by uuid not null default auth.uid() references auth.users (id),
  primary key (task_id, day),
  foreign key (family_id, task_id) references public.tasks (family_id, id) on delete cascade
);
alter table public.task_checks enable row level security;
create policy task_checks_select on public.task_checks for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));
revoke all on public.task_checks from anon, authenticated;
grant select on public.task_checks to authenticated;

create or replace function public.set_task_day_done(p_task uuid, p_day date, p_done boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.tasks%rowtype;
begin
  select * into v from public.tasks where id = p_task and deleted_at is null;
  if not found or v.kind <> 'repeat' or not private.can_see(v.family_id, v.visibility, v.created_by)
     or not private.can_write(v.family_id) then raise exception 'not_allowed'; end if;
  if p_day > (now() at time zone 'Asia/Seoul')::date + 1 then raise exception 'bad_day'; end if;
  if p_done then
    insert into public.task_checks (task_id, family_id, day) values (p_task, v.family_id, p_day) on conflict do nothing;
  else
    delete from public.task_checks where task_id = p_task and day = p_day;
  end if;
end $$;
revoke all on function public.set_task_day_done(uuid, date, boolean) from public, anon;
grant execute on function public.set_task_day_done(uuid, date, boolean) to authenticated;

-- ── 가족 소식 · 댓글 ────────────────────────────
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  visibility text not null default 'family' check (visibility in ('family', 'guardians', 'private')),
  created_by uuid not null default auth.uid() references auth.users (id),
  client_req_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (family_id, id),
  unique (created_by, client_req_id)
);
create index posts_family_idx on public.posts (family_id, created_at desc) where deleted_at is null;

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  post_id uuid not null,
  body text not null check (char_length(body) between 1 and 1000),
  created_by uuid not null default auth.uid() references auth.users (id),
  client_req_id uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (created_by, client_req_id),
  foreign key (family_id, post_id) references public.posts (family_id, id) on delete cascade
);
create index comments_post_idx on public.comments (post_id, created_at) where deleted_at is null;

create trigger posts_touch before update on public.posts for each row execute function public.touch_updated_at();

alter table public.posts enable row level security;
alter table public.comments enable row level security;
create policy posts_select on public.posts for select to authenticated
  using (private.can_see(family_id, visibility, created_by)
         and (deleted_at is null or created_by = (select auth.uid()) or private.family_role(family_id) = 'admin'));
create policy posts_insert on public.posts for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid()) and deleted_at is null);
create policy posts_update on public.posts for update to authenticated
  using (private.can_edit(family_id, visibility, created_by)) with check (private.can_write(family_id));
create policy comments_select on public.comments for select to authenticated
  using (exists (select 1 from public.posts p where p.id = post_id and p.deleted_at is null)
         and (deleted_at is null or created_by = (select auth.uid())));
create policy comments_insert on public.comments for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid()) and deleted_at is null
              and exists (select 1 from public.posts p where p.id = post_id and p.deleted_at is null));
create policy comments_update on public.comments for update to authenticated
  using (created_by = (select auth.uid()) or private.family_role(family_id) = 'admin') with check (private.can_write(family_id));
revoke all on public.posts, public.comments from anon, authenticated;
grant select, insert on public.posts, public.comments to authenticated;
grant update (body, visibility, deleted_at) on public.posts to authenticated;
grant update (body, deleted_at) on public.comments to authenticated;

-- ── 기념일 ──────────────────────────────────────
create table public.anniversaries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  subject_id uuid,
  title text not null check (char_length(title) between 1 and 60),
  day date not null,
  yearly boolean not null default true,
  visibility text not null default 'family' check (visibility in ('family', 'guardians', 'private')),
  created_by uuid not null default auth.uid() references auth.users (id),
  client_req_id uuid,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (created_by, client_req_id),
  foreign key (family_id, subject_id) references public.care_subjects (family_id, id)
);
create index anniversaries_family_idx on public.anniversaries (family_id) where deleted_at is null;
alter table public.anniversaries enable row level security;
create policy anniversaries_select on public.anniversaries for select to authenticated
  using (private.can_see(family_id, visibility, created_by)
         and (deleted_at is null or created_by = (select auth.uid()) or private.family_role(family_id) = 'admin'));
create policy anniversaries_insert on public.anniversaries for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid()) and deleted_at is null);
create policy anniversaries_update on public.anniversaries for update to authenticated
  using (private.can_edit(family_id, visibility, created_by)) with check (private.can_write(family_id));
revoke all on public.anniversaries from anon, authenticated;
grant select, insert on public.anniversaries to authenticated;
grant update (subject_id, title, day, yearly, visibility, deleted_at) on public.anniversaries to authenticated;

-- ── 사진 ────────────────────────────────────────
-- 파일은 비공개 저장소 photos/<가족 번호>/<사진 번호>.jpg — 화면이 줄이고 위치 정보(EXIF)를 지운 뒤 올림
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  path text not null unique check (path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$'),
  record_id uuid,
  post_id uuid,
  subject_id uuid,
  width int check (width between 1 and 10000),
  height int check (height between 1 and 10000),
  visibility text not null default 'family' check (visibility in ('family', 'guardians', 'private')),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (split_part(path, '/', 1) = family_id::text),
  foreign key (family_id, record_id) references public.records (family_id, id) on delete cascade,
  foreign key (family_id, post_id) references public.posts (family_id, id) on delete cascade,
  foreign key (family_id, subject_id) references public.care_subjects (family_id, id)
);
create index photos_family_idx on public.photos (family_id, created_at desc) where deleted_at is null;
create index photos_record_idx on public.photos (record_id) where record_id is not null;
create index photos_post_idx on public.photos (post_id) where post_id is not null;
alter table public.photos enable row level security;
-- 사진은 「붙은 기록 · 소식」을 볼 수 있어야 보임(붙은 곳이 없으면 사진 자체의 보는 범위)
create policy photos_select on public.photos for select to authenticated
  using (private.can_see(family_id, visibility, created_by)
         and (record_id is null or exists (select 1 from public.records r where r.id = record_id and r.deleted_at is null))
         and (post_id is null or exists (select 1 from public.posts p where p.id = post_id and p.deleted_at is null))
         and (deleted_at is null or created_by = (select auth.uid())));
create policy photos_insert on public.photos for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid()) and deleted_at is null);
create policy photos_update on public.photos for update to authenticated
  using (private.can_edit(family_id, visibility, created_by)) with check (private.can_write(family_id));
revoke all on public.photos from anon, authenticated;
grant select, insert on public.photos to authenticated;
grant update (deleted_at, visibility) on public.photos to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

-- 올리기: 그 가족에 기록할 수 있는 사람이 자기 가족 폴더에만
create policy photos_obj_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and private.can_write((storage.foldername(name))[1]::uuid));
-- 열기: 사진 줄(photos)이 보이는 경우에만 — photos 의 서버 규칙을 그대로 따름
create policy photos_obj_select on storage.objects for select to authenticated
  using (bucket_id = 'photos' and exists (select 1 from public.photos p where p.path = name));

-- ── 앱 안 알림(받는 사람마다 한 줄 · 내용은 복사하지 않음) ──
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('post', 'comment', 'task_assigned')),
  ref_id uuid not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
alter table public.notifications enable row level security;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()) and private.is_family_member(family_id));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- 받는 사람: 그 줄을 볼 수 있는 현재 구성원(쓴 사람 제외)
create or replace function private.notify_fanout() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_vis text; v_owner uuid;
begin
  if tg_table_name = 'posts' then
    if new.visibility = 'private' then return new; end if;
    insert into public.notifications (family_id, user_id, actor_id, kind, ref_id)
    select new.family_id, m.user_id, new.created_by, 'post', new.id from public.family_members m
     where m.family_id = new.family_id and m.left_at is null and m.user_id <> new.created_by
       and (new.visibility = 'family' or m.role in ('admin', 'co_admin'));
  elsif tg_table_name = 'comments' then
    select p.visibility, p.created_by into v_vis, v_owner from public.posts p where p.id = new.post_id;
    insert into public.notifications (family_id, user_id, actor_id, kind, ref_id)
    select distinct new.family_id, u.uid, new.created_by, 'comment', new.post_id
      from (select v_owner as uid union select c.created_by from public.comments c where c.post_id = new.post_id and c.deleted_at is null) u
      join public.family_members m on m.family_id = new.family_id and m.user_id = u.uid and m.left_at is null
     where u.uid <> new.created_by
       and (v_vis = 'family' or u.uid = v_owner or (v_vis = 'guardians' and m.role in ('admin', 'co_admin')));
  elsif tg_table_name = 'task_assignments' then
    if new.user_id <> new.assigned_by then
      select t.visibility, t.created_by into v_vis, v_owner from public.tasks t where t.id = new.task_id;
      if v_vis = 'family' or new.user_id = v_owner
         or (v_vis = 'guardians' and exists (select 1 from public.family_members m where m.family_id = new.family_id
              and m.user_id = new.user_id and m.left_at is null and m.role in ('admin', 'co_admin'))) then
        insert into public.notifications (family_id, user_id, actor_id, kind, ref_id)
        values (new.family_id, new.user_id, new.assigned_by, 'task_assigned', new.task_id);
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function private.notify_fanout() from public, anon, authenticated;
create trigger posts_notify after insert on public.posts for each row execute function private.notify_fanout();
create trigger comments_notify after insert on public.comments for each row execute function private.notify_fanout();
create trigger task_assignments_notify after insert on public.task_assignments for each row execute function private.notify_fanout();

-- ── 휴지통 30일 비우기(매일 새벽 4시 한국 시간) ──
create extension if not exists pg_cron;
create or replace function private.purge_trash() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare n jsonb := '{}'::jsonb; c int; lim timestamptz := now() - interval '30 days';
begin
  delete from public.comments where deleted_at < lim; get diagnostics c = row_count; n := n || jsonb_build_object('comments', c);
  delete from public.posts where deleted_at < lim; get diagnostics c = row_count; n := n || jsonb_build_object('posts', c);
  delete from public.tasks where deleted_at < lim; get diagnostics c = row_count; n := n || jsonb_build_object('tasks', c);
  delete from public.money_entries where deleted_at < lim; get diagnostics c = row_count; n := n || jsonb_build_object('money', c);
  delete from public.records where deleted_at < lim; get diagnostics c = row_count; n := n || jsonb_build_object('records', c);
  delete from public.events where deleted_at < lim; get diagnostics c = row_count; n := n || jsonb_build_object('events', c);
  delete from public.anniversaries where deleted_at < lim; get diagnostics c = row_count; n := n || jsonb_build_object('anniversaries', c);
  -- 사진 줄은 남겨 둠(파일 지우기는 저장소 API 로만 가능 — 다음 차례), 오래된 알림(90일)은 지움
  delete from public.notifications where created_at < now() - interval '90 days'; get diagnostics c = row_count; n := n || jsonb_build_object('notifications', c);
  return n;
end $$;
revoke all on function private.purge_trash() from public, anon, authenticated;
select cron.schedule('galog-purge-trash', '0 19 * * *', 'select private.purge_trash()');
