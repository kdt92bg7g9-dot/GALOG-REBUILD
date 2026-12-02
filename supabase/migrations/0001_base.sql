-- GALOG 신규 서버 1차 기본 표 (계정 · 가족 · 돌봄 대상 · 운영 기록)
-- 대상: galog-rebuild (legyxvczhuririydekhn, 서울). 운영 가록(rnyfvhttbqkuaixotloc)과 무관.
-- 되돌리기: 0001_base_rollback.sql
-- 원칙: 보는 범위는 서버 규칙(RLS)으로만 판단 / 운영자도 기록 내용 열람 불가(관리자 예외 없음)

create extension if not exists pgcrypto with schema extensions;

-- ── 계정 ─────────────────────────────────────────────
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 40),
  avatar_path text,
  last_family_id uuid,
  onboard_choice jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.consents (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (char_length(kind) <= 60),
  version text not null check (char_length(version) <= 40),
  agreed boolean not null,
  source text not null default 'signup' check (source in ('signup', 'invite', 'link', 'settings', 'migration')),
  at timestamptz not null default now()
);
create index consents_user_idx on public.consents (user_id, kind, at desc);

-- ── 가족 ─────────────────────────────────────────────
create table public.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  created_by uuid not null references auth.users (id),
  client_req_id uuid,
  created_at timestamptz not null default now(),
  unique (created_by, client_req_id)
);

create table public.family_members (
  family_id uuid not null references public.families (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'co_admin', 'member', 'viewer')),
  relation text check (char_length(relation) <= 20),
  joined_at timestamptz not null default now(),
  left_at timestamptz,
  primary key (family_id, user_id)
);
create index family_members_user_idx on public.family_members (user_id) where left_at is null;

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  token_hash text not null unique,
  role text not null default 'member' check (role in ('co_admin', 'member', 'viewer')),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users (id),
  used_at timestamptz,
  canceled_at timestamptz
);
create index invites_family_idx on public.invites (family_id);

-- ── 돌봄 대상 ────────────────────────────────────────
create table public.care_subjects (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references public.families (id) on delete cascade,
  kind text not null check (kind in ('child', 'pet', 'parent')),
  name text not null check (char_length(name) between 1 and 40),
  birth date,
  species text check (char_length(species) <= 40),
  sex text check (sex in ('female', 'male', 'unknown')),
  avatar_path text,
  linked_user_id uuid references auth.users (id),
  created_by uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index care_subjects_family_idx on public.care_subjects (family_id) where deleted_at is null;

-- ── 운영 기록 ────────────────────────────────────────
create table public.error_logs (
  id bigint generated always as identity primary key,
  user_id uuid default auth.uid(),
  place text check (char_length(place) <= 200),
  message text check (char_length(message) <= 2000),
  detail jsonb,
  created_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  family_id uuid,
  actor_id uuid,
  action text not null,
  target text,
  detail jsonb,
  created_at timestamptz not null default now()
);

create table public.migration_log (
  id bigint generated always as identity primary key,
  batch text not null,
  source text not null,
  source_id text,
  target_table text not null,
  target_id text not null,
  user_id uuid,
  created_at timestamptz not null default now()
);

-- ── 도우미 함수 (권한 판단) ──────────────────────────
create or replace function public.is_family_member(p_family uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_members m
                 where m.family_id = p_family and m.user_id = auth.uid() and m.left_at is null);
$$;

create or replace function public.family_role(p_family uuid)
returns text language sql stable security definer set search_path = '' as $$
  select m.role from public.family_members m
  where m.family_id = p_family and m.user_id = auth.uid() and m.left_at is null;
$$;

create or replace function public.shares_family_with(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.family_members a
                 join public.family_members b on b.family_id = a.family_id
                 where a.user_id = auth.uid() and a.left_at is null
                   and b.user_id = p_user and b.left_at is null);
$$;

-- 가입하면 프로필 행을 자동으로 만듦
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), 40))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at = now(); return new; end;
$$;
create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger care_subjects_touch before update on public.care_subjects for each row execute function public.touch_updated_at();

-- ── 서버 함수 (여러 표를 한 번에, 권한 확인 포함) ────
-- 가족 공간 만들기: 한 사람 최대 2개, 같은 요청 번호면 이미 만든 것을 돌려줌
create or replace function public.create_family(p_name text, p_relation text default null, p_req uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_id uuid; v_cnt int;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if p_req is not null then
    select f.id into v_id from public.families f where f.created_by = v_uid and f.client_req_id = p_req;
    if v_id is not null then return v_id; end if;
  end if;
  select count(*) into v_cnt from public.family_members m where m.user_id = v_uid and m.left_at is null;
  if v_cnt >= 2 then raise exception 'family_limit'; end if;
  insert into public.families (name, created_by, client_req_id) values (trim(p_name), v_uid, p_req) returning id into v_id;
  insert into public.family_members (family_id, user_id, role, relation) values (v_id, v_uid, 'admin', p_relation);
  update public.profiles set last_family_id = v_id where id = v_uid;
  insert into public.audit_logs (family_id, actor_id, action) values (v_id, v_uid, 'family.create');
  return v_id;
end;
$$;

-- 초대 링크 만들기: 관리자 · 공동 관리자만, 원문 토큰은 돌려주기만 하고 저장하지 않음(해시만 저장)
create or replace function public.create_invite(p_family uuid, p_role text default 'member')
returns text language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  if coalesce(public.family_role(p_family), '') not in ('admin', 'co_admin') then raise exception 'not_allowed'; end if;
  if p_role not in ('co_admin', 'member', 'viewer') then raise exception 'bad_role'; end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.invites (family_id, token_hash, role, created_by)
  values (p_family, encode(extensions.digest(v_token, 'sha256'), 'hex'), p_role, auth.uid());
  insert into public.audit_logs (family_id, actor_id, action, detail) values (p_family, auth.uid(), 'invite.create', jsonb_build_object('role', p_role));
  return v_token;
end;
$$;

-- 초대 받기: 유효한 토큰만, 2개 제한, 이미 구성원이면 그대로 돌려줌
create or replace function public.accept_invite(p_token text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_inv public.invites%rowtype; v_cnt int;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  select * into v_inv from public.invites i
  where i.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex') for update;
  if not found or v_inv.canceled_at is not null or v_inv.expires_at < now() then raise exception 'invite_invalid'; end if;
  if exists (select 1 from public.family_members m where m.family_id = v_inv.family_id and m.user_id = v_uid and m.left_at is null) then
    return v_inv.family_id;
  end if;
  if v_inv.used_at is not null then raise exception 'invite_used'; end if;
  select count(*) into v_cnt from public.family_members m where m.user_id = v_uid and m.left_at is null;
  if v_cnt >= 2 then raise exception 'family_limit'; end if;
  insert into public.family_members (family_id, user_id, role) values (v_inv.family_id, v_uid, v_inv.role)
    on conflict (family_id, user_id) do update set left_at = null, role = excluded.role, joined_at = now();
  update public.invites set used_by = v_uid, used_at = now() where id = v_inv.id;
  update public.profiles set last_family_id = v_inv.family_id where id = v_uid and last_family_id is null;
  insert into public.audit_logs (family_id, actor_id, action) values (v_inv.family_id, v_uid, 'invite.accept');
  return v_inv.family_id;
end;
$$;

revoke all on function public.create_family(text, text, uuid), public.create_invite(uuid, text), public.accept_invite(text),
  public.is_family_member(uuid), public.family_role(uuid), public.shares_family_with(uuid) from public, anon;
grant execute on function public.create_family(text, text, uuid), public.create_invite(uuid, text), public.accept_invite(text),
  public.is_family_member(uuid), public.family_role(uuid), public.shares_family_with(uuid) to authenticated;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ── 서버 규칙 (RLS) ──────────────────────────────────
alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.families enable row level security;
alter table public.family_members enable row level security;
alter table public.invites enable row level security;
alter table public.care_subjects enable row level security;
alter table public.error_logs enable row level security;
alter table public.audit_logs enable row level security;
alter table public.migration_log enable row level security;

create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.shares_family_with(id));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy consents_select on public.consents for select to authenticated using (user_id = (select auth.uid()));
create policy consents_insert on public.consents for insert to authenticated with check (user_id = (select auth.uid()));

create policy families_select on public.families for select to authenticated using (public.is_family_member(id));
create policy families_update on public.families for update to authenticated
  using (public.family_role(id) = 'admin') with check (public.family_role(id) = 'admin');

create policy family_members_select on public.family_members for select to authenticated using (public.is_family_member(family_id));

create policy invites_select on public.invites for select to authenticated
  using (public.family_role(family_id) in ('admin', 'co_admin'));
create policy invites_cancel on public.invites for update to authenticated
  using (public.family_role(family_id) in ('admin', 'co_admin')) with check (public.family_role(family_id) in ('admin', 'co_admin'));

create policy care_subjects_select on public.care_subjects for select to authenticated
  using (public.is_family_member(family_id) and deleted_at is null);
create policy care_subjects_insert on public.care_subjects for insert to authenticated
  with check (public.family_role(family_id) in ('admin', 'co_admin', 'member') and created_by = (select auth.uid()));
create policy care_subjects_update on public.care_subjects for update to authenticated
  using (public.is_family_member(family_id) and (created_by = (select auth.uid()) or public.family_role(family_id) = 'admin'))
  with check (public.is_family_member(family_id));

create policy error_logs_insert on public.error_logs for insert to authenticated
  with check (user_id is null or user_id = (select auth.uid()));
-- audit_logs, migration_log: 정책 없음 = 화면에서 읽기 · 쓰기 불가(서버 함수와 관리 작업만)

revoke all on public.audit_logs, public.migration_log from anon, authenticated;
revoke delete on public.profiles, public.families, public.family_members, public.invites, public.care_subjects, public.consents from anon, authenticated;
