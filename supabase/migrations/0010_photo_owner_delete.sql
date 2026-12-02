-- 0010: 사진 파일은 올린 사람만 지울 수 있음(사진 빼기 · 시험 정리용). 다른 사람의 파일은 못 지움.
-- 되돌리기: drop policy if exists photos_obj_delete on storage.objects;
create policy photos_obj_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and owner_id = (select auth.uid())::text);
