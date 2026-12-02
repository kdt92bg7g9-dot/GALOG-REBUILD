# GALOG 신규 DB 설계 (STEP 5) + 시험 계정 기록 옮기기 설계

- 문서 버전: v0.1 (2026-12-02, 설계 초안 · 대표 검토 전 — **아무것도 실행하지 않았습니다**)
- 기준: docs/ux/03 기능 명세 · docs/ux/04 §4 관계도, 아키텍처 v1.0(Supabase 서울 · Postgres)
- 운영 DB 조사: 2026-12-02 읽기 전용 조회(건수 · 칸 이름만, 내용은 보지 않음)

## 1. 설계 원칙
1. **가족 공간이 모든 기록의 주인.** 기록 표는 모두 `family_id`를 갖고, 서버 규칙(RLS)은 「그 공간 구성원인가 + 공개 범위」로만 판단합니다.
2. **공개 범위 3단계**는 칸 하나(`visibility`: family · guardians · private)로 통일합니다.
3. **지우기는 휴지통**: `deleted_at` 칸. 30일 뒤 예약 작업이 완전 삭제합니다.
4. **JSON 덩어리 저장을 쓰지 않습니다.** 예전 가록은 반려동물 · 가계부를 큰 JSON 하나에 담았습니다(user_state.payload, account_sync_state.entries). 새 가록은 기록 한 줄 = 행 한 줄로 저장해, 권한 · 검색 · 합계를 서버가 계산합니다.
5. **위치 좌표는 저장하지 않습니다**(예전 원칙). 산책은 시간 · 거리 · 경로 그림 파일만 저장합니다.
6. **운영자는 기록 내용을 열람할 수 없습니다.** 관리용 함수는 건수 · 합계만 돌려줍니다(예외: 1:1 문의).
7. **요청 번호(`client_req_id`)** 칸으로 같은 저장을 두 번 받지 않습니다.

## 2. 표 목록 (예정)

> 2026-12-02 적용 완료: 계정 · 가족 · 돌봄 대상 · 운영(0001~0005), 기록 · 기록 메모 · 일정 · 할 일 · 담당 · 가계부 분류 · 가계부 내역(0006). 나머지(care_subject_details · profile_links · comments · reminders · files · photos · albums · anniversaries · posts · life_info · notifications · usage_stats)는 다음 차례.

| 묶음 | 표 | 주요 칸 | 비고 |
| --- | --- | --- | --- |
| 계정 | profiles | id(=auth uid), display_name, avatar_path, last_family_id, onboard_choice(jsonb: 나는 누구 · 돌볼 대상), created_at | |
| | consents | user_id, kind, version, agreed(bool), at, source(signup · invite · link) | 철회도 새 줄 |
| 가족 | families | id, name, created_by, created_at | 한 사람 최대 2개(함수에서 확인) |
| | family_members | family_id, user_id, role(admin · co_admin · member · viewer), relation(엄마 등), joined_at, left_at | |
| | invites | id, family_id, token_hash, role, created_by, expires_at, used_by, used_at, canceled_at | |
| 돌봄 | care_subjects | id, family_id, kind(child · pet · parent), name, birth, species, sex, avatar_path, linked_user_id, created_by | parent는 첫 오픈 「준비 중」 |
| | care_subject_details | subject_id, weight_kg, height_cm, allergies, conditions, neutered … | 민감정보 분리(권한 따로) |
| | profile_links | id, subject_id, token_hash, expires_at, used_by, used_at | 14세 확인 |
| 기록 | records | id, family_id, subject_id, kind(walk · meal · snack · med · temp · diaper · sleep · weight · groom · visit · vax · growth · water · pee · poop · behavior · memo …), at, ended_at, value_num, value_unit, value_text, meta(jsonb, 종류별 작은 값), visibility, created_by, deleted_at, client_req_id | 종류는 표 하나로 |
| | record_notes | id, record_id, body, at, created_by | 산책 중 특이사항 누적 |
| | comments · reactions | 대상 종류 + 대상 id | 기록 · 소식 공통 |
| 일정 · 할 일 | events | id, family_id, title, starts_at, ends_at, all_day, repeat_rule, who(subject/member), visibility | |
| | tasks | id, family_id, title, kind(once · repeat), due_at, repeat_rule, event_id, offset_minutes, anchor(before · morning_of · after), visibility, done_at, done_by | 붙은 할 일은 event_id + offset |
| | task_assignments · rotations | task_id, user_id / 요일별 담당 | |
| | reminders | id, target(task · event · anniversary · routine), target_id, fire_at, step, sent_at, canceled_at | 다시 알림 1 · 2 · 3 |
| 가계부 | money_categories | id, family_id, name, color, kind(expense · income), sort | 직접 만들기 |
| | money_entries | id, family_id, kind(expense · income · gift_out · gift_in), amount, category_id, memo, at, subject_id(선택), counterpart(경조사 상대), occasion(결혼 · 장례 · 돌 · 생일 · 기타), event_id(선택), visibility | 경조사 = 「주고받은 돈」 |
| 사진 · 추억 | files | id, family_id, path, mime, size, created_by | 비공개 저장소 |
| | photos · albums · album_photos | | |
| | anniversaries | id, family_id, title, date, repeat_yearly, pre_notify(int[]) | |
| 소식 · 정보 | posts | id, family_id, body, photo_ids, visibility, kind(normal · done_summary · weekly) | |
| | life_info | id, family_id, icon, color, title, body | |
| 알림 | notifications | id, user_id, family_id, kind, title, body, link, read_at, created_at | 30일 보관 |
| | notification_prefs · push_tokens | | |
| 맞춤 | usage_stats | user_id, family_id, key(종류 · 시간대), count, last_at | 숫자만 |
| 운영 | error_logs · audit_logs · support_chats · public_feed_items · migration_log | | |

권한 규칙(요약): 읽기 = 구성원 ∧ (visibility=family ∨ (guardians ∧ role∈admin/co_admin) ∨ (private ∧ created_by=나)) ∧ deleted_at is null. 쓰기 = 구성원 ∧ role≠viewer. 고치기 · 지우기 = created_by=나 ∨ role=admin.

## 3. 운영 가록 조사 결과 (시험 계정만)

- 반려동물 13마리 = 실제로는 이름 기준 6마리. 함께 돌보는 반려동물을 보호자마다 따로 가지고 있던 구조라 같은 아이가 여러 계정에 겹쳐 있고(3마리), 꺼 둔 아이가 2마리입니다. 옮길 때 하나로 합칩니다(2026-12-02 대표 결정: 「한 공간에 합쳐」 — 함께 돌보던 보호자들은 같은 가족 공간 구성원으로, 같은 아이는 한 마리로).
- 시험 계정: **관리자가 체크한 8명 + 최고관리자 1명 = 9개 계정** (ds_early_testers + user_roles super_admin, 겹침 0)
- 이 9개 계정의 기록이 실제로 있는 곳:

| 운영 위치 | 내용 | 건수(시험 계정) | 새 가록으로 |
| --- | --- | --- | --- |
| datasmith_pet.user_state.payload | 반려동물 · 기록(JSON) | 6계정: 반려동물 13 · 일반 기록 121 · 산책 65 · 행동 46 · 대변 41 · 투약 36 · 소변 34 · 병원 22 · 물 18 · 미용 16 · 성분 확인 16 · 접종 16 · 훈련 12 · 활동 10 · 몸무게 8 · 사료 6 · 약 목록 4 · 특이사항 4 | ✅ care_subjects · records |
| datasmith_pet.pets · pet_members | 서버용 반려동물 표 | 4 · 6 | ✅ 위 JSON과 짝 맞춰 중복 없이 |
| ds_walk_images | 산책 경로 그림 | 41 (2계정) | ✅ files (그림 파일만) |
| datasmith_asset.account_sync_state `book/*` | 가계부 기록 | 118 (2계정) | ✅ money_entries — **단, 닫힌 기능(store · 사업 공간) 표시가 있는 줄은 제외** |
| 같은 표 `prefs/*` | 가계부 설정(분류 · 공간 등) | 11 (2계정) | 일부 ✅ (분류만), 목표 · 할부 · 나눠 갚기 · 공간 설정 ❌ |
| 같은 표 `assets/*` · `disposals/*` · `tx/*` · `xp/*` | 자산 · 처분 · 거래 · 경험치 | 104 · 3 · 3 · 61 | ❌ 닫힌 기능(대표 지시) |
| ds_calendar_items | 일정 · 할 일 | 18 (3계정) | ✅ events · tasks |
| ds_proj · ds_proj_items | 계획 · 계획 할 일 | 2 · 22 (1계정) | ✅ tasks(한 번 하는 일) — 🔍 출산 준비 계획만 남겼던 규칙 확인 |
| ds_fam_rooms · ds_fam_members · ds_fam_posts · ds_fam_comments | 가족 공간 · 소식 | 3 · 5 · (조회 필요) | ✅ families · family_members · posts · comments |
| ds_baby_state | 육아 기록(JSON) | 1계정 | ✅ care_subjects(child) · records — 건강 · 아이 기록 |
| ds_me_avatar | 내 프로필 사진 | 2 | ✅ profiles.avatar |
| envelope_entries | 경조사(주고받은 돈) | 141 (2계정) | ✅ (2026-12-02 대표 승인) money_entries kind=gift_out · gift_in + 상대 이름 · 행사 종류 |
| biz_* · ds_credit_ledger · ds_titles_owned · ds_ws_* · wk_* · community_* · ds_chal · ds_diary · ds_fax | 사업 · 크레딧 · 칭호 · 공방 · 운동 · 커뮤니티 · 메모지 · 분석 보고서 | 다수 | ❌ 닫힌 · 종료 기능 |
| datasmith_notifications · prefs · 로그인 기기 · 접속 집계 등 | 알림 · 기록 외 운영 정보 | 다수 | ❌ 새로 쌓음 |

## 4. 옮기기 방식 (MIG-02)
1. 원칙: **운영 DB는 읽기만**. 운영에는 아무것도 쓰지 않고, 새 서버에만 씁니다. 일반 회원은 대상에서 빠집니다(MIG-03).
2. 계정: 시험 계정 9개만 새 서버 Auth에 같은 이메일 · 같은 로그인 방식으로 만듭니다(이메일 가입자는 비밀번호 해시 그대로 — 다시 가입 불필요). 🔍 Google 로그인은 새 서버에 같은 Google 앱 등록 필요.
3. 가족 공간: 운영 ds_fam_rooms가 있으면 그대로, 없으면 계정마다 「우리 집」 1개를 만들고 본인을 관리자로.
4. 반려동물: payload.pets → care_subjects(pet). 기록 배열(walks · logs · poops …) → records(kind별). tomb(지운 표시)에 있는 것은 옮기지 않음. 같은 반려동물을 여러 보호자가 함께 쓴 경우(pet_members) 한 가족 공간의 같은 대상으로 합침.
5. 가계부: book/* 각 줄 → money_entries. 닫힌 기능 표시 줄 제외. 분류 이름은 money_categories로.
6. 일정: ds_calendar_items(kind=할 일 → tasks, 나머지 → events).
7. 사진: Storage 파일을 새 서버 비공개 저장소로 복사, 경로만 바꿈.
8. 모든 옮김을 migration_log에 「원래 위치 · 원래 id → 새 id」로 남김 → 되돌리기 = 그 id들 지우기.
9. 순서: ① 대표님 계정 1개 리허설 → 화면에서 확인 → 되돌리기 시험 ② 나머지 8개 ③ 건수 비교표(옮기기 전 · 후) 보고.


### 4-1. 실제 옮기는 방법 (2026-12-02 구현)
- 새 서버 함수 `private.mig_import`(0007) — 옮기는 규칙 전부. 이용자 · 운영자 모두 부를 수 없음. 같은 기록 두 번 옮기지 않음. `private.mig_undo(묶음)` 으로 되돌림(계정 포함).
- 프로그램 `scripts/migrate/run.mjs` + GitHub Actions 「옮기기(시험 계정)」(손으로만 실행). 옛 서버는 읽기 전용 연결. 로그에는 건수 · 번호만(내용 · 이메일 · 비밀번호 해시 안 찍음). 기록 내용이 AI 대화를 거치지 않음.
- 보는 범위: 함께 돌보던 반려동물 기록 = family, 나머지(혼자 기록 · 가계부 · 주고받은 돈 · 일정 · 할 일 · 메모) = private.
- 옮기지 않음(이번): 위치 좌표, 사진(프로필 · 대변 · 접종 등 — files 표 다음 차례), 반려동물 상세(알러지 · 질환 · 몸무게 목표 — care_subject_details 다음 차례), 약 목록 · 사료 목록, 돌봄 체크(care), 결제 수단 · 예산 · 사업 공간(닫힌 기능), 금액 없는 경조사(물건만), 계획 자체(할 일만 옮김), 가족 소식 · 프로필 사진.
- 대표 계정 건수(옛, 2026-12-02 조회): 일정 12 · 경조사 139(금액 없음 12) · 계획 할 일 22 · 가계부 줄 46 · 반려동물 3 · 로그인 방식 이메일 · Google.

## 5. 테스터만 새 가록으로 보내기 (MIG-01)
- 운영 가록에 이미 있는 `datasmith-early.js`(ds_early_tester() 확인)를 그대로 씁니다. 로그인 직후 결과가 참이면 「새 가록으로 이동합니다」 한 줄 안내 후 새 주소로 보냅니다.
- 스위치: 운영 설정 값 하나(`NEW_GALOG_REDIRECT`)로 켜고 끔. 처음에는 꺼진 채 배포.
- 최고관리자(대표님)는 「예전 가록 그대로 보기」 링크를 남겨 둡니다(운영 관리를 위해).
- 앱(안드로이드 · iOS): 앱은 운영 주소를 열기 때문에 같은 스크립트로 함께 이동합니다. 🔍 새 주소가 앱 허용 주소 목록에 있어야 함(앱 새 판이 필요할 수 있음).

## 6. 확인 필요 (실행 전)
| # | 항목 | 이유 |
| --- | --- | --- |
| M1 | 서버 위치가 유럽(아일랜드) → 서울로 바뀜 | 처리방침의 보관 위치 · 국외 이전 항목 갱신, 테스터 안내 필요 (법률 검토) |
| M2 | 건강 · 아이 기록 옮기기 | 민감정보 — 테스터에게 「새 가록으로 옮깁니다」 안내 + 동의 화면을 새 가록 첫 로그인에 둘 것을 추천 |
| M3 | 경조사 기록 141건 | ✅ 결정(2026-12-02): 가계부 안 「주고받은 돈」으로 |
| M4 | 새 서버 · 새 주소 | 서버: 2026-12-02 대표 승인으로 생성 — galog-rebuild (legyxvczhuririydekhn, 서울 ap-northeast-2, 무료). 기본 표 9개 · 함수 3개 적용(migrations 0001~0005, 시험 19개 통과). 주소: https://galog-rebuild.itsgibum-a8f.workers.dev/ (Cloudflare Workers 주소, 2026-12-02 대표 확인) → M4 해결 |
| M5 | Google · Apple 로그인 | 새 서버에 같은 로그인 설정을 해야 테스터가 그대로 로그인 |
