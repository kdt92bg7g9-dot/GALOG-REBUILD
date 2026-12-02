-- 가입 다시 열기 (약관 · 처리방침 · 동의 화면이 준비된 뒤에만)
drop trigger if exists block_public_signup on auth.users;
drop function if exists private.block_public_signup();
