-- 0011: 옮기기 함수에 「다른 사람의 가족 공간에 구성원으로 넣고 옮기기」 추가(함께 돌보던 반려동물을 한 공간에)
--  · b.join_family 가 있으면 그 공간에 구성원(member)으로 넣고 그 공간으로 옮김 → 같은 반려동물 · 같은 기록은 이미 있는 것과 합쳐짐(두 번 들어가지 않음)
--  · 되돌리기(mig_undo)는 넣은 구성원 줄도 함께 뺌
do $mig$
declare d text;
begin
  d := pg_get_functiondef('private.mig_import(jsonb,text)'::regprocedure);
  if position('join_family' in d) > 0 then return; end if;
  d := replace(d,
$o$  select m.family_id into fid from public.family_members m
   where m.user_id = uid and m.role = 'admin' and m.left_at is null order by m.joined_at limit 1;$o$,
$n$  if b ? 'join_family' and exists (select 1 from public.families f where f.id = (b->>'join_family')::uuid) then
    fid := (b->>'join_family')::uuid;
    if not exists (select 1 from public.family_members m where m.family_id = fid and m.user_id = uid and m.left_at is null) then
      insert into public.family_members (family_id, user_id, role) values (fid, uid, 'member')
        on conflict (family_id, user_id) do update set left_at = null;
      update public.profiles set last_family_id = fid where id = uid and last_family_id is null;
      perform private.mig_log(p_batch, 'family_join', uid::text, 'family_members', fid, uid);
      n := n || '{"family_join":1}';
    end if;
  end if;
  if fid is null then
  select m.family_id into fid from public.family_members m
   where m.user_id = uid and m.role = 'admin' and m.left_at is null order by m.joined_at limit 1;
  end if;$n$);
  if position('join_family' in d) = 0 then raise exception 'mig_patch_failed'; end if;
  execute d;
end $mig$;

create or replace function private.mig_undo(p_batch text) returns jsonb
language plpgsql set search_path = '' as $$
declare n jsonb := '{}'::jsonb; c int; tb text;
begin
  foreach tb in array array['tasks', 'money_entries', 'records', 'events', 'money_categories', 'care_subjects', 'family_members', 'families', 'auth_users'] loop
    if tb = 'auth_users' then
      delete from auth.users where id::text in (select target_id from public.migration_log where batch = p_batch and target_table = tb);
    elsif tb = 'family_members' then
      delete from public.family_members fm using public.migration_log l
       where l.batch = p_batch and l.target_table = 'family_members' and fm.family_id::text = l.target_id and fm.user_id = l.user_id;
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
revoke all on function private.mig_undo(text) from public, anon, authenticated;
