-- 0002: 고칠 수 있는 칸만 열고, 새 줄 넣기는 함수로만 (새 서버 galog-rebuild 전용)
revoke update on public.invites, public.families, public.profiles, public.care_subjects from anon, authenticated;
grant update (canceled_at) on public.invites to authenticated;
grant update (name) on public.families to authenticated;
grant update (display_name, avatar_path, last_family_id, onboard_choice) on public.profiles to authenticated;
grant update (kind, name, birth, species, sex, avatar_path, deleted_at) on public.care_subjects to authenticated;
revoke insert on public.profiles, public.families, public.family_members, public.invites from anon, authenticated;
revoke all on public.consents, public.care_subjects, public.error_logs from anon;
