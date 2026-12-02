-- 0006: 기록 표 — 일상 기록 · 기록 메모 · 일정 · 할 일(담당) · 가계부(분류 · 내역, 주고받은 돈 포함)
-- 대상: galog-rebuild (legyxvczhuririydekhn, 서울) 전용. 되돌리기: 0006_records_rollback.sql
-- 원칙(db-design.md §1): 모든 기록은 family_id 를 가짐 / 보는 범위 visibility(family · guardians · private)
--   / 지우기는 deleted_at(휴지통) — 실제 삭제 권한 없음 / client_req_id 로 같은 저장 두 번 막기
--   / 위치 좌표 저장 안 함 / 운영자 예외 없음

-- ── 권한 확인 도우미(바깥에서 부를 수 없는 private 묶음) ──────────
create or replace function private.can_see(p_family uuid, p_vis text, p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_members m
    where m.family_id = p_family and m.user_id = auth.uid() and m.left_at is null
      and ( p_owner = auth.uid()
         or p_vis = 'family'
         or (p_vis = 'guardians' and m.role in ('admin', 'co_admin')) )
  );
$$;

create or replace function private.can_write(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.family_members m
    where m.family_id = p_family and m.user_id = auth.uid() and m.left_at is null
      and m.role in ('admin', 'co_admin', 'member')
  );
$$;

-- 고치기 · 휴지통 보내기: 만든 사람 또는 관리자(단, 볼 수 있는 기록만)
create or replace function private.can_edit(p_family uuid, p_vis text, p_owner uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select private.can_see(p_family, p_vis, p_owner)
     and (p_owner = auth.uid() or private.family_role(p_family) = 'admin')
     and private.can_write(p_family);
$$;

create or replace function private.user_in_family(p_family uuid, p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_members m
                 where m.family_id = p_family and m.user_id = p_user and m.left_at is null);
$$;

revoke all on function private.can_see(uuid, text, uuid), private.can_write(uuid),
  private.can_edit(uuid, text, uuid), private.user_in_family(uuid, uuid) from public, anon;
grant execute on function private.can_see(uuid, text, uuid), private.can_write(uuid),
  private.can_edit(uuid, text, uuid), private.user_in_family(uuid, uuid) to authenticated;

-- 다른 가족의 대상 · 일정 · 분류를 붙이지 못하게(가족 번호까지 같이 묶어 확인)
alter table public.care_subjects add constraint care_subjects_family_id_key unique (family_id, id);

-- ── 일상 기록 ───────────────────────────────────────
create table public.records (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  subject_id uuid,
  kind text not null check (kind ~ '^[a-z][a-z_]{1,23}$'),
  at timestamptz not null default now(),
  ended_at timestamptz,
  value_num numeric check (value_num is null or abs(value_num) < 1e12),
  value_unit text check (char_length(value_unit) <= 12),
  value_text text check (char_length(value_text) <= 2000),
  meta jsonb not null default '{}'::jsonb check (jsonb_typeof(meta) = 'object' and pg_column_size(meta) <= 8000),
  visibility text not null default 'family' check (visibility in ('family', 'guardians', 'private')),
  created_by uuid not null default auth.uid() references auth.users (id),
  client_req_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ended_at is null or ended_at >= at),
  unique (family_id, id),
  unique (created_by, client_req_id),
  foreign key (family_id, subject_id) references public.care_subjects (family_id, id)
);
create index records_family_at_idx on public.records (family_id, at desc) where deleted_at is null;
create index records_subject_idx on public.records (subject_id, kind, at desc) where deleted_at is null;

-- 기록에 덧붙이는 메모(산책 중 특이사항 등) — 보는 범위는 원래 기록을 따름
create table public.record_notes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null,
  record_id uuid not null,
  body text not null check (char_length(body) between 1 and 1000),
  at timestamptz not null default now(),
  created_by uuid not null default auth.uid() references auth.users (id),
  client_req_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (created_by, client_req_id),
  foreign key (family_id, record_id) references public.records (family_id, id) on delete cascade
);
create index record_notes_record_idx on public.record_notes (record_id, at) where deleted_at is null;

-- ── 일정 ────────────────────────────────────────────
create table public.events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  subject_id uuid,
  title text not null check (char_length(title) between 1 and 100),
  memo text check (char_length(memo) <= 2000),
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  repeat_rule text check (char_length(repeat_rule) <= 200),
  visibility text not null default 'family' check (visibility in ('family', 'guardians', 'private')),
  created_by uuid not null default auth.uid() references auth.users (id),
  client_req_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (ends_at is null or ends_at >= starts_at),
  unique (family_id, id),
  unique (created_by, client_req_id),
  foreign key (family_id, subject_id) references public.care_subjects (family_id, id)
);
create index events_family_start_idx on public.events (family_id, starts_at) where deleted_at is null;

-- ── 할 일 ───────────────────────────────────────────
-- 일정에 붙은 할 일: event_id + anchor(before · morning_of · after) + offset_minutes, 날짜는 일정 기준
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  subject_id uuid,
  title text not null check (char_length(title) between 1 and 100),
  memo text check (char_length(memo) <= 2000),
  kind text not null default 'once' check (kind in ('once', 'repeat')),
  due_at timestamptz,
  repeat_rule text check (char_length(repeat_rule) <= 200),
  event_id uuid,
  anchor text check (anchor in ('before', 'morning_of', 'after')),
  offset_minutes int check (offset_minutes between 0 and 525600),
  visibility text not null default 'family' check (visibility in ('family', 'guardians', 'private')),
  done_at timestamptz,
  done_by uuid references auth.users (id),
  created_by uuid not null default auth.uid() references auth.users (id),
  client_req_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (kind = 'once' or repeat_rule is not null),
  check (event_id is not null or anchor is null),
  unique (family_id, id),
  unique (created_by, client_req_id),
  foreign key (family_id, subject_id) references public.care_subjects (family_id, id),
  foreign key (family_id, event_id) references public.events (family_id, id)
);
create index tasks_family_due_idx on public.tasks (family_id, due_at) where deleted_at is null and done_at is null;
create index tasks_event_idx on public.tasks (event_id) where event_id is not null;

create table public.task_assignments (
  task_id uuid not null,
  family_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  assigned_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  primary key (task_id, user_id),
  foreign key (family_id, task_id) references public.tasks (family_id, id) on delete cascade
);
create index task_assignments_user_idx on public.task_assignments (user_id);

-- ── 가계부 ──────────────────────────────────────────
create table public.money_categories (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income')),
  name text not null check (char_length(name) between 1 and 20),
  color text check (color ~ '^#[0-9A-Fa-f]{6}$'),
  sort int not null default 0,
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (family_id, id)
);
create unique index money_categories_name_idx on public.money_categories (family_id, kind, name) where deleted_at is null;

-- 주고받은 돈(경조사) = kind gift_out(보냄) · gift_in(받음) + 상대 이름 · 행사 종류 (2026-12-02 대표 결정)
create table public.money_entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  kind text not null check (kind in ('expense', 'income', 'gift_out', 'gift_in')),
  amount bigint not null check (amount > 0 and amount < 1000000000000),
  currency text not null default 'KRW' check (currency ~ '^[A-Z]{3}$'),
  category_id uuid,
  memo text check (char_length(memo) <= 500),
  at timestamptz not null default now(),
  subject_id uuid,
  counterpart text check (char_length(counterpart) <= 40),
  occasion text check (occasion in ('wedding', 'funeral', 'first_birthday', 'birthday', 'other')),
  event_id uuid,
  visibility text not null default 'family' check (visibility in ('family', 'guardians', 'private')),
  created_by uuid not null default auth.uid() references auth.users (id),
  client_req_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  check (occasion is null or kind in ('gift_out', 'gift_in')),
  unique (created_by, client_req_id),
  foreign key (family_id, category_id) references public.money_categories (family_id, id),
  foreign key (family_id, subject_id) references public.care_subjects (family_id, id),
  foreign key (family_id, event_id) references public.events (family_id, id)
);
create index money_entries_family_at_idx on public.money_entries (family_id, at desc) where deleted_at is null;

-- ── 고친 시각 저절로 ─────────────────────────────────
create trigger records_touch before update on public.records for each row execute function public.touch_updated_at();
create trigger record_notes_touch before update on public.record_notes for each row execute function public.touch_updated_at();
create trigger events_touch before update on public.events for each row execute function public.touch_updated_at();
create trigger tasks_touch before update on public.tasks for each row execute function public.touch_updated_at();
create trigger money_entries_touch before update on public.money_entries for each row execute function public.touch_updated_at();

-- ── 서버 규칙(RLS) ──────────────────────────────────
alter table public.records enable row level security;
alter table public.record_notes enable row level security;
alter table public.events enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignments enable row level security;
alter table public.money_categories enable row level security;
alter table public.money_entries enable row level security;

-- 보기: 볼 수 있는 범위 + 휴지통 줄은 만든 사람 · 관리자만
create policy records_select on public.records for select to authenticated
  using (private.can_see(family_id, visibility, created_by)
         and (deleted_at is null or created_by = (select auth.uid()) or private.family_role(family_id) = 'admin'));
create policy records_insert on public.records for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid()) and deleted_at is null);
create policy records_update on public.records for update to authenticated
  using (private.can_edit(family_id, visibility, created_by))
  with check (private.can_write(family_id));

create policy events_select on public.events for select to authenticated
  using (private.can_see(family_id, visibility, created_by)
         and (deleted_at is null or created_by = (select auth.uid()) or private.family_role(family_id) = 'admin'));
create policy events_insert on public.events for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid()) and deleted_at is null);
create policy events_update on public.events for update to authenticated
  using (private.can_edit(family_id, visibility, created_by))
  with check (private.can_write(family_id));

create policy tasks_select on public.tasks for select to authenticated
  using (private.can_see(family_id, visibility, created_by)
         and (deleted_at is null or created_by = (select auth.uid()) or private.family_role(family_id) = 'admin'));
create policy tasks_insert on public.tasks for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid())
              and deleted_at is null and done_at is null and done_by is null);
create policy tasks_update on public.tasks for update to authenticated
  using (private.can_edit(family_id, visibility, created_by))
  with check (private.can_write(family_id));

create policy money_entries_select on public.money_entries for select to authenticated
  using (private.can_see(family_id, visibility, created_by)
         and (deleted_at is null or created_by = (select auth.uid()) or private.family_role(family_id) = 'admin'));
create policy money_entries_insert on public.money_entries for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid()) and deleted_at is null);
create policy money_entries_update on public.money_entries for update to authenticated
  using (private.can_edit(family_id, visibility, created_by))
  with check (private.can_write(family_id));

-- 분류: 구성원이면 보기, 기록할 수 있는 사람이 만들고 고침
create policy money_categories_select on public.money_categories for select to authenticated
  using (private.is_family_member(family_id));
create policy money_categories_insert on public.money_categories for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid()) and deleted_at is null);
create policy money_categories_update on public.money_categories for update to authenticated
  using (private.can_write(family_id)) with check (private.can_write(family_id));

-- 기록 메모: 원래 기록을 볼 수 있어야 보고 쓸 수 있음
create policy record_notes_select on public.record_notes for select to authenticated
  using (exists (select 1 from public.records r where r.id = record_id)
         and (deleted_at is null or created_by = (select auth.uid()) or private.family_role(family_id) = 'admin'));
create policy record_notes_insert on public.record_notes for insert to authenticated
  with check (private.can_write(family_id) and created_by = (select auth.uid()) and deleted_at is null
              and exists (select 1 from public.records r where r.id = record_id and r.deleted_at is null));
create policy record_notes_update on public.record_notes for update to authenticated
  using (exists (select 1 from public.records r where r.id = record_id)
         and (created_by = (select auth.uid()) or private.family_role(family_id) = 'admin'))
  with check (private.can_write(family_id));

-- 담당: 할 일을 볼 수 있으면 보기 / 할 일을 고칠 수 있는 사람이 같은 가족 구성원에게만 맡기고 뺌
create policy task_assignments_select on public.task_assignments for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id));
create policy task_assignments_insert on public.task_assignments for insert to authenticated
  with check (assigned_by = (select auth.uid())
              and private.user_in_family(family_id, user_id)
              and exists (select 1 from public.tasks t where t.id = task_id
                          and private.can_edit(t.family_id, t.visibility, t.created_by)));
create policy task_assignments_delete on public.task_assignments for delete to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id
                 and private.can_edit(t.family_id, t.visibility, t.created_by)));

-- ── 칸 단위 권한: 가족 번호 · 만든 사람 · 완료 표시는 직접 못 바꿈 ──
revoke all on public.records, public.record_notes, public.events, public.tasks,
  public.task_assignments, public.money_categories, public.money_entries from anon, authenticated;
grant select, insert on public.records, public.record_notes, public.events, public.tasks,
  public.task_assignments, public.money_categories, public.money_entries to authenticated;
grant delete on public.task_assignments to authenticated;
grant update (subject_id, kind, at, ended_at, value_num, value_unit, value_text, meta, visibility, deleted_at)
  on public.records to authenticated;
grant update (body, deleted_at) on public.record_notes to authenticated;
grant update (subject_id, title, memo, starts_at, ends_at, all_day, repeat_rule, visibility, deleted_at)
  on public.events to authenticated;
grant update (subject_id, title, memo, kind, due_at, repeat_rule, event_id, anchor, offset_minutes, visibility, deleted_at)
  on public.tasks to authenticated;
grant update (name, color, sort, deleted_at) on public.money_categories to authenticated;
grant update (kind, amount, currency, category_id, memo, at, subject_id, counterpart, occasion, event_id, visibility, deleted_at)
  on public.money_entries to authenticated;

-- ── 할 일 완료 · 되돌리기: 볼 수 있는 구성원(보기 전용 제외) 누구나, 함수로만 ──
create or replace function public.set_task_done(p_task uuid, p_done boolean default true)
returns void language plpgsql security definer set search_path = '' as $$
declare v public.tasks%rowtype;
begin
  select * into v from public.tasks where id = p_task and deleted_at is null for update;
  if not found or not private.can_see(v.family_id, v.visibility, v.created_by)
     or not private.can_write(v.family_id) then raise exception 'not_allowed'; end if;
  if p_done then
    update public.tasks set done_at = coalesce(done_at, now()), done_by = coalesce(done_by, auth.uid()) where id = p_task;
  else
    update public.tasks set done_at = null, done_by = null where id = p_task;
  end if;
end;
$$;
revoke all on function public.set_task_done(uuid, boolean) from public, anon;
grant execute on function public.set_task_done(uuid, boolean) to authenticated;
