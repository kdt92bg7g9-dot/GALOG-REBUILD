// 새 가록 화면 자동 시험 (GitHub Actions 「화면 시험」에서만)
// 1) 새 서버에 임시 시험 계정 + 가짜 기록을 만든다(비밀번호는 실행마다 새로 만들고 로그에 찍지 않음)
// 2) 실제 브라우저(Chromium)로 로그인해서 화면마다 확인한다 — 320px 폭에서 가로로 넘치지 않는지까지
// 3) 끝나면 성공 · 실패와 상관없이 임시 계정과 기록을 모두 지운다
// 이용자 기록은 읽지도 바꾸지도 않는다(임시 계정은 자기 가족 공간만 볼 수 있음 — 서버 규칙으로 확인).
import pg from 'pg'
import crypto from 'node:crypto'
import { chromium } from 'playwright'
import { createClient } from '@supabase/supabase-js'

const BASE = process.env.BASE_URL || 'http://localhost:4173'
const REF = 'legyxvczhuririydekhn'
const HOSTS = ['aws-1-ap-northeast-2.pooler.supabase.com', 'aws-0-ap-northeast-2.pooler.supabase.com']
const PW = process.env.NEW_DB_PASSWORD
if (!PW) { console.error('중단: NEW_DB_PASSWORD 없음'); process.exit(1) }
const safeErr = (e) => `${e.code || ''} ${String(e.message || e).split('\n')[0]}`.slice(0, 300)

const results = []
const ok = (name, cond, extra = '') => { results.push({ name, pass: !!cond }); console.log(`${cond ? '통과' : '실패'} · ${name}${extra ? ' — ' + extra : ''}`) }

async function connect() {
  for (const h of HOSTS) {
    const c = new pg.Client({ connectionString: `postgresql://postgres.${REF}:${encodeURIComponent(PW.trim())}@${h}:5432/postgres`, ssl: { rejectUnauthorized: false } })
    try { await c.connect(); return c } catch { try { await c.end() } catch {} }
  }
  throw new Error('새 서버 연결 실패')
}

const uid = crypto.randomUUID()
const email = `e2e-${uid.slice(0, 8)}@example.invalid`
const pass = crypto.randomBytes(18).toString('base64url')
const FAM = '시험 가족 ' + uid.slice(0, 4)
const PET = '시험강아지'
const uid2 = crypto.randomUUID()
// 작은 진짜 그림 파일(PNG 64×48) — 사진 올리기 시험용
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAAAwCAIAAAAuKetIAAAAWElEQVR4Xu3RAQkAIQAEQbU/fA0jGE8+xSLMJLhj53f2eNl6efzPgZoCNQVqCtQUqClQU6CmQE2BmgI1BWoK1BSoKVBToKZATYGaAjUFagrUFKgpUFOgdgHmfQJPtLMoNwAAAABJRU5ErkJggg==', 'base64')

async function seed(db) {
  await db.query('begin')
  await db.query(`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, extensions.crypt($3, extensions.gen_salt('bf')), now(),
      '{"provider":"email","providers":["email"]}', '{"name":"시험"}', now(), now(), '', '', '', '', '', '')`, [uid, email, pass])
  await db.query(`insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
    values ($1::text, $2::uuid, jsonb_build_object('sub', $1::text, 'email', $3::text, 'email_verified', true), 'email', now(), now())`, [uid, uid, email])
  const fid = (await db.query(`insert into public.families (name, created_by) values ($1, $2) returning id`, [FAM, uid])).rows[0].id
  await db.query(`insert into public.family_members (family_id, user_id, role) values ($1, $2, 'admin')`, [fid, uid])
  await db.query(`update public.profiles set last_family_id = $1 where id = $2`, [fid, uid])
  const sid = (await db.query(`insert into public.care_subjects (family_id, kind, name, species, created_by) values ($1, 'pet', $2, 'dog', $3) returning id`, [fid, PET, uid])).rows[0].id
  await db.query(`insert into public.records (family_id, subject_id, kind, at, value_num, value_unit, meta, created_by) values
      ($1, $2, 'walk', now() - interval '1 minute', 30, 'min', '{"distanceKm":1.2}', $3),
      ($1, $2, 'meal', now() - interval '1 day', 50, 'g', '{"name":"시험 사료"}', $3)`, [fid, sid, uid])
  await db.query(`insert into public.records (family_id, kind, at, value_text, visibility, created_by) values ($1, 'memo', now() - interval '2 days', '시험 메모', 'private', $2)`, [fid, uid])
  await db.query(`insert into public.money_entries (family_id, kind, amount, at, visibility, created_by) values ($1, 'income', 1000, now() - interval '400 days', 'family', $2)`, [fid, uid])
  const cat = (await db.query(`insert into public.money_categories (family_id, kind, name, created_by) values ($1, 'expense', '식비', $2) returning id`, [fid, uid])).rows[0].id
  await db.query(`insert into public.money_entries (family_id, kind, amount, category_id, at, visibility, created_by) values ($1, 'expense', 12000, $2, now(), 'private', $3)`, [fid, cat, uid])
  await db.query(`insert into public.money_entries (family_id, kind, amount, counterpart, occasion, at, visibility, created_by) values ($1, 'gift_out', 100000, '홍○○', 'wedding', now() - interval '40 days', 'private', $2)`, [fid, uid])
  await db.query(`insert into public.events (family_id, title, starts_at, visibility, created_by) values ($1, '시험 병원', now() + interval '1 day', 'private', $2)`, [fid, uid])
  await db.query(`insert into public.tasks (family_id, title, visibility, created_by) values ($1, '시험 할 일', 'private', $2)`, [fid, uid])
  await db.query(`insert into public.tasks (family_id, title, visibility, created_by, done_at, done_by) values ($1, '끝낸 할 일', 'private', $2, now(), $2)`, [fid, uid])
  await db.query(`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, null, now(), '{"provider":"email","providers":["email"]}', '{"name":"시험짝"}', now(), now(), '', '', '', '', '', '')`, [uid2, `e2e-${uid2.slice(0, 8)}@example.invalid`])
  await db.query(`insert into public.family_members (family_id, user_id, role) values ($1, $2, 'member')`, [fid, uid2])
  await db.query(`insert into public.posts (family_id, body, created_by) values ($1, '짝이 올린 시험 소식', $2)`, [fid, uid2])
  await db.query('commit')
  return fid
}

async function cleanupFiles() {
  try {
    const sb = createClient('https://legyxvczhuririydekhn.supabase.co', 'sb_publishable_3fRrdw9xz8yfiEjtkbEhTA_3dxFjk4Y', { auth: { persistSession: false } })
    const { error } = await sb.auth.signInWithPassword({ email, password: pass })
    if (error) { console.log('사진 파일 정리: 로그인 실패'); return }
    const fams = (await sb.from('families').select('id')).data ?? []
    let n = 0
    for (const f of fams) {
      const { data } = await sb.storage.from('photos').list(f.id, { limit: 100 })
      const paths = (data ?? []).map(x => `${f.id}/${x.name}`)
      if (paths.length) { const r = await sb.storage.from('photos').remove(paths); n += r.data?.length ?? 0 }
    }
    console.log(`사진 파일 정리 — ${n}개 지움`)
    await sb.auth.signOut()
  } catch (e) { console.log('사진 파일 정리 실패:', safeErr(e)) }
}

async function cleanup(db) {
  try { await db.query('rollback') } catch {}
  await cleanupFiles()
  try {
    await db.query('begin')
    const fams = (await db.query('select id from public.families where created_by = $1', [uid])).rows.map(r => r.id)
    for (const t of ['tasks', 'money_entries', 'events', 'records', 'money_categories', 'care_subjects']) {
      await db.query(`delete from public.${t} where family_id = any($1)`, [fams])
    }
    await db.query('delete from public.families where id = any($1)', [fams])
    await db.query('delete from auth.users where id = any($1)', [[uid, uid2]])
    await db.query('commit')
    const left = (await db.query('select count(*)::int n from auth.users where id = any($1)', [[uid, uid2]])).rows[0].n
    console.log(left === 0 ? '정리 완료 — 임시 계정 · 기록 모두 지움' : '정리 실패 — 임시 계정이 남음')
  } catch (e) { try { await db.query('rollback') } catch {} ; console.log('정리 실패:', safeErr(e)) }
}

async function noHScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
}

const SCREENS = [['홈', '#/home'], ['일상 · 기록', '#/daily/log'], ['일상 · 일정', '#/daily/plan'], ['일상 · 가계부', '#/daily/money'], ['가족', '#/family'], ['추억 · 그날', '#/memory/past'], ['추억 · 사진', '#/memory/photos'], ['추억 · 기념일', '#/memory/anniv'], ['성장', '#/memory/grow'], ['MY', '#/my']]

async function login(page, P, wrong) {
  await page.goto(BASE, { waitUntil: 'networkidle' })
  ok(P('로그인 화면이 열림'), await page.getByTestId('login').isVisible())
  ok(P('로그인 화면 가로 넘침 없음'), await noHScroll(page))
  if (wrong) {
    await page.getByTestId('login').click()
    ok(P('빈칸 로그인 → 안내 글'), (await page.getByTestId('login-error').textContent())?.includes('모두 입력'))
    await page.getByTestId('email').fill(email)
    await page.getByTestId('password').fill('wrong-password-123')
    await page.getByTestId('login').click()
    await page.getByTestId('login-error').waitFor({ timeout: 15000 })
    ok(P('틀린 비밀번호 → 「맞지 않습니다」'), (await page.getByTestId('login-error').textContent())?.includes('맞지 않습니다'))
  }
  await page.getByTestId('email').fill(email)
  await page.getByTestId('password').fill(pass)
  await page.getByTestId('login').click()
  await page.getByTestId('family-name').waitFor({ timeout: 20000 })
  ok(P('로그인 성공 · 내 가족 공간만 보임'), (await page.getByTestId('family-name').textContent())?.includes(FAM))
}

// 알림 글: 앞 알림이 아직 떠 있을 수 있어, 기대한 글이 나올 때까지 기다림
async function toast(page, text) {
  return page.waitForFunction(t => document.querySelector('[data-testid=toast]')?.textContent?.includes(t), text, { timeout: 15000 }).then(() => true).catch(() => false)
}

async function flows(page, P) {
  // 홈: 초록 카드 할 일 2개(남은 1 · 끝낸 1) → 체크하면 「모두 마쳤습니다」
  await page.getByTestId('hero').waitFor({ timeout: 15000 })
  ok(P('홈: 반려동물 고리'), (await page.getByTestId('subject').first().textContent())?.includes(PET))
  ok(P('홈: 오늘 할 일 2개'), (await page.getByTestId('todo').count()) === 2)
  const saved = page.waitForResponse(r => r.url().includes('/rpc/set_task_done'), { timeout: 15000 })
  await page.getByTestId('todo').filter({ hasText: '시험 할 일' }).click()
  ok(P('할 일 체크 저장 응답 정상'), (await saved).ok())
  await page.waitForFunction(() => document.querySelector('[data-testid=hero]')?.textContent?.includes('모두 마쳤습니다'), null, { timeout: 15000 }).catch(() => {})
  ok(P('홈: 할 일 체크 → 모두 마침'), (await page.getByTestId('hero').textContent())?.includes('모두 마쳤습니다'))
  await page.reload({ waitUntil: 'networkidle' }); await page.getByTestId('hero').waitFor()
  ok(P('홈: 체크가 서버에 저장됨(새로 고침 뒤에도)'), (await page.getByTestId('hero').textContent())?.includes('모두 마쳤습니다'))

  // ＋ → 돌봄 기록 → 산책 25분 저장
  await page.getByTestId('plus').click()
  await page.getByTestId('add-care').click()
  await page.getByTestId('care-form').getByRole('radio', { name: PET }).click()
  await page.getByTestId('care-kind').getByRole('radio', { name: '산책' }).click()
  await page.getByTestId('care-num').fill('25')
  await page.getByTestId('care-memo').fill('시험 산책 메모')
  await page.getByTestId('save').click()
  ok(P('돌봄 기록 저장 → 「저장했습니다」'), await toast(page, '저장했습니다'))
  await page.goto(BASE + '/#/daily/log'); await page.getByTestId('record-row').first().waitFor({ timeout: 15000 })
  const rows = page.getByTestId('record-row')
  ok(P('일상: 오늘 기록 2건(원래 1 + 새로 1)'), (await rows.count()) === 2)
  const mine = rows.filter({ hasText: '25분' })
  ok(P('일상: 새 산책 25분 보임'), (await mine.count()) === 1)

  // 상세 → 수정 → 휴지통
  await mine.click()
  await page.getByTestId('record-sheet').waitFor()
  await page.getByTestId('edit').click()
  await page.getByTestId('edit-num').fill('35')
  await page.getByTestId('edit-save').click()
  ok(P('기록 수정 → 「고쳤습니다」'), await toast(page, '고쳤습니다'))
  await page.waitForFunction(() => [...document.querySelectorAll('[data-testid=record-row]')].some(e => e.textContent.includes('35분')), null, { timeout: 15000 }).catch(() => {})
  ok(P('수정한 값 35분 보임'), (await page.getByTestId('record-row').filter({ hasText: '35분' }).count()) === 1)
  await page.getByTestId('record-row').filter({ hasText: '35분' }).click()
  await page.getByTestId('trash').click()
  await page.getByTestId('trash-confirm').click()
  ok(P('삭제 → 휴지통 안내'), await toast(page, '휴지통'))
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=record-row]').length === 1, null, { timeout: 15000 }).catch(() => {})
  ok(P('휴지통 보낸 기록은 목록에서 빠짐'), (await page.getByTestId('record-row').count()) === 1)

  // ＋ → 가계부 → 5,000원 지출
  await page.getByTestId('plus').click()
  await page.getByTestId('add-money').click()
  for (const k of ['5', '0', '0', '0']) await page.getByTestId('key-' + k).click()
  ok(P('가계부: 숫자판 5,000원'), (await page.getByTestId('amount').textContent()) === '5,000원')
  await page.getByTestId('save').click()
  ok(P('가계부 저장'), await toast(page, '저장했습니다'))
  await page.goto(BASE + '/#/daily/money'); await page.getByTestId('sum-out').waitFor({ timeout: 15000 })
  await page.waitForFunction(() => document.querySelector('[data-testid=sum-out]')?.textContent === '17,000원', null, { timeout: 15000 }).catch(() => {})
  ok(P('가계부: 이달 지출 17,000원(12,000 + 5,000)'), (await page.getByTestId('sum-out').textContent()) === '17,000원')
  await page.getByTestId('gift-tab').click()
  ok(P('주고받은 돈: 결혼 100,000원'), await page.waitForFunction(() => { const t = document.querySelector('[data-testid=money-list]')?.textContent ?? ''; return t.includes('100,000원') && t.includes('결혼') }, null, { timeout: 15000 }).then(() => true).catch(() => false))

  // ＋ → 일정(+ 붙는 할 일)
  await page.getByTestId('plus').click()
  await page.getByTestId('add-plan').click()
  await page.getByTestId('plan-title').fill('시험 새 일정')
  await page.getByTestId('plan-time').fill('23:30')
  await page.getByPlaceholder('예: 진료 수첩 챙기기').fill('시험 준비물')
  await page.getByRole('button', { name: '붙이기' }).click()
  await page.getByTestId('save').click()
  ok(P('일정 저장'), await toast(page, '저장했습니다'))
  await page.goto(BASE + '/#/daily/plan'); await page.getByTestId('event-row').first().waitFor({ timeout: 15000 })
  ok(P('일정: 새 일정 보임'), (await page.getByTestId('event-row').filter({ hasText: '시험 새 일정' }).count()) === 1)
  ok(P('할 일: 일정에 붙은 할 일 보임'), (await page.getByTestId('task-row').filter({ hasText: '시험 준비물' }).count()) === 1)

  // ＋ → 할 일 → 홈 초록 카드에 나옴
  await page.getByTestId('plus').click()
  await page.getByTestId('add-todo').click()
  await page.getByTestId('todo-title').fill('시험 새 할 일')
  await page.getByTestId('save').click()
  ok(P('할 일 저장'), await toast(page, '저장했습니다'))
  await page.goto(BASE + '/#/home'); await page.getByTestId('hero').waitFor()
  await page.waitForFunction(() => document.querySelector('[data-testid=hero]')?.textContent?.includes('시험 새 할 일'), null, { timeout: 15000 }).catch(() => {})
  ok(P('홈: 새 할 일 보임'), (await page.getByTestId('hero').textContent())?.includes('시험 새 할 일'))

  // 돌봄 대상 추가 → 상세 화면 → 뒤로
  await page.getByTestId('subject-add').click()
  await page.getByTestId('subject-name').fill('시험고양이')
  await page.getByTestId('subject-save').click()
  await page.getByTestId('subject-title').waitFor({ timeout: 15000 })
  ok(P('돌봄 대상 추가 → 바로 상세 화면'), (await page.getByTestId('subject-title').textContent()) === '시험고양이')
  ok(P('상세: 가로 넘침 없음'), await noHScroll(page))
  await page.getByTestId('back').click()
  await page.getByTestId('members').waitFor({ timeout: 15000 })
  ok(P('상세 「‹ 가족」 → 가족 화면'), page.url().includes('#/family'))

  // 가족: 초대 링크 만들기
  await page.getByTestId('invite').click()
  await page.getByTestId('invite-make').click()
  await page.getByTestId('invite-link').waitFor({ timeout: 15000 })
  ok(P('초대 링크 생성'), /\?invite=[0-9a-f]{48}/.test((await page.getByTestId('invite-link').textContent()) ?? ''))
  await page.getByTestId('sheet-close').click()

  // 알림 종: 짝이 올린 소식 알림 1 → 열면 읽음
  await page.goto(BASE + '/#/home'); await page.getByTestId('bell').waitFor()
  await page.waitForFunction(() => !!document.querySelector('[data-testid=bell-count]'), null, { timeout: 15000 }).catch(() => {})
  ok(P('알림 종: 읽지 않은 알림 1'), (await page.getByTestId('bell-count').textContent().catch(() => '')) === '1')
  await page.getByTestId('bell').click(); await page.getByTestId('inbox').waitFor()
  ok(P('알림 목록: 「새 소식을 올렸습니다」'), (await page.getByTestId('inbox').textContent())?.includes('새 소식을 올렸습니다'))
  await page.getByTestId('sheet-close').click()
  await page.waitForFunction(() => !document.querySelector('[data-testid=bell-count]'), null, { timeout: 15000 }).catch(() => {})
  ok(P('알림을 열면 읽음 처리'), (await page.getByTestId('bell-count').count()) === 0)

  // 정기 할 일(매일) → 홈 초록 카드 → 오늘 체크 저장
  await page.getByTestId('plus').click(); await page.getByTestId('add-todo').click()
  await page.getByTestId('todo-title').fill('시험 매일 할 일')
  await page.getByTestId('todo-rep').getByRole('radio', { name: '매일' }).click()
  await page.getByTestId('save').click()
  ok(P('정기 할 일 저장'), await toast(page, '저장했습니다'))
  const rtodo = page.getByTestId('todo').filter({ hasText: '시험 매일 할 일' })
  await rtodo.waitFor({ timeout: 15000 })
  ok(P('홈: 정기 할 일 「정기」 표시'), (await rtodo.textContent())?.includes('정기'))
  const dsave = page.waitForResponse(r => r.url().includes('/rpc/set_task_day_done'), { timeout: 15000 })
  await rtodo.click()
  ok(P('정기 할 일 오늘 체크 저장'), (await dsave).ok())
  await page.goto(BASE + '/#/daily/plan'); await page.getByTestId('repeat-tasks').waitFor({ timeout: 15000 })
  ok(P('일상: 정기 할 일 오늘 1/1'), (await page.getByTestId('repeat-tasks').textContent())?.includes('오늘 1/1'))

  // 가족 소식 + 사진 올리기 → 가족 화면 · 사진 열림 → 댓글
  await page.getByTestId('plus').click(); await page.getByTestId('add-post').click()
  await page.getByTestId('post-body').fill('시험 소식입니다')
  await page.getByTestId('photo-input').setInputFiles({ name: 'test.png', mimeType: 'image/png', buffer: PNG })
  await page.getByTestId('save').click()
  ok(P('소식 + 사진 올리기'), await toast(page, '소식을 올렸습니다'))
  await page.goto(BASE + '/#/family'); await page.getByTestId('post').first().waitFor({ timeout: 15000 })
  const mypost = page.getByTestId('post').filter({ hasText: '시험 소식입니다' })
  ok(P('가족: 내 소식 보임'), (await mypost.count()) === 1)
  ok(P('가족: 짝의 소식도 보임'), (await page.getByTestId('post').filter({ hasText: '짝이 올린 시험 소식' }).count()) === 1)
  ok(P('사진이 실제로 열림(비공개 주소)'), await page.waitForFunction(() => { const i = document.querySelector('[data-testid=post] [data-testid=photo-grid] img'); return !!i && i.complete && i.naturalWidth > 0 }, null, { timeout: 20000 }).then(() => true).catch(() => false))
  await mypost.click(); await page.getByTestId('post-sheet').waitFor()
  await page.getByTestId('comment-input').fill('시험 댓글')
  await page.getByTestId('comment-send').click()
  await page.getByTestId('comment').first().waitFor({ timeout: 15000 })
  ok(P('댓글 남기기'), (await page.getByTestId('comment').filter({ hasText: '시험 댓글' }).count()) === 1)
  await page.getByTestId('sheet-close').click()

  // 추억: 사진 모아 보기 · 기념일
  await page.goto(BASE + '/#/memory/photos'); await page.getByTestId('album').waitFor({ timeout: 15000 })
  ok(P('추억: 사진 앨범에 1장 이상'), (await page.locator('[data-testid=album] .pcell').count()) >= 1)
  await page.goto(BASE + '/#/memory/anniv'); await page.getByTestId('anniv-add').click()
  await page.getByTestId('anniv-title').fill('시험 기념일')
  await page.getByTestId('anniv-day').fill('2020-01-15')
  await page.getByTestId('save').click()
  ok(P('기념일 저장'), await toast(page, '저장했습니다'))
  await page.getByTestId('anniv-row').first().waitFor({ timeout: 15000 })
  ok(P('기념일: D-day · 주년 보임'), /D-\d+|오늘/.test((await page.getByTestId('anniv-row').first().textContent()) ?? '') && ((await page.getByTestId('anniv-row').first().textContent()) ?? '').includes('주년'))

  // 산책 타이머: 시작 → 아래 띠 → 끝내기 → 시간이 채워진 기록 창 → 저장
  await page.goto(BASE + '/#/home'); await page.getByTestId('plus').click(); await page.getByTestId('add-care').click()
  await page.getByTestId('care-form').getByRole('radio', { name: PET }).click()
  await page.getByTestId('care-kind').getByRole('radio', { name: '산책' }).click()
  await page.getByTestId('walk-start').click()
  await page.getByTestId('walkbar').waitFor({ timeout: 15000 })
  ok(P('산책 타이머: 「산책 중」 띠'), (await page.getByTestId('walkbar').textContent())?.includes('산책 중'))
  await page.reload({ waitUntil: 'networkidle' })
  ok(P('산책 타이머: 새로 고침해도 이어짐'), await page.getByTestId('walkbar').isVisible({ timeout: 15000 }).catch(() => false))
  await page.getByTestId('walk-end').click()
  await page.getByTestId('care-num').waitFor()
  ok(P('끝내기 → 산책 시간이 채워짐(1분 이상)'), Number(await page.getByTestId('care-num').inputValue()) >= 1)
  await page.getByTestId('save').click()
  ok(P('타이머 산책 저장'), await toast(page, '저장했습니다'))

  // 휴지통: 아까 지운 기록 되살리기
  await page.goto(BASE + '/#/my'); await page.getByTestId('trash-open').click()
  await page.getByTestId('trash-row').first().waitFor({ timeout: 15000 })
  ok(P('휴지통: 지운 기록 보임'), (await page.getByTestId('trash-row').count()) >= 1)
  await page.getByTestId('restore').first().click()
  ok(P('휴지통: 되살리기'), await toast(page, '되살렸습니다'))
  await page.getByTestId('sheet-close').click()

  // 내 기록 내려받기
  const dl = page.waitForEvent('download', { timeout: 15000 })
  await page.getByTestId('export').click()
  const file = await dl
  ok(P('내 기록 내려받기(JSON 파일)'), file.suggestedFilename().startsWith('galog-my-records-') && file.suggestedFilename().endsWith('.json'))

  // MY: 이름 바꾸기
  await page.goto(BASE + '/#/my'); await page.getByTestId('name-edit').click()
  await page.getByTestId('name-input').fill('시험이름')
  await page.getByTestId('name-save').click()
  ok(P('MY: 이름 저장'), await toast(page, '이름을 바꿨습니다'))
}

async function main() {
  const db = await connect()
  let browser
  try {
    await seed(db)
    browser = await chromium.launch()
    for (const vp of [{ width: 402, height: 874, name: '402px(휴대폰)', full: true }, { width: 320, height: 640, name: '320px(작은 휴대폰)' }, { width: 1280, height: 800, name: '1280px(PC)' }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: 'ko-KR', timezoneId: 'Asia/Seoul', acceptDownloads: true })
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', e => errors.push(String(e.message).slice(0, 120)))
      // 틀린 비밀번호 시험에서 서버가 돌려주는 400 은 예상한 것이라 빼고 센다
      page.on('console', m => { if (m.type() === 'error' && !/status of 400/.test(m.text())) errors.push(m.text().slice(0, 120)) })
      const P = (s) => `[${vp.name}] ${s}`
      await login(page, P, !!vp.full)
      if (vp.full) {
        try { await flows(page, P) } catch (e) {
          // 멈춘 자리 알리기(기록 내용이 아니라 화면 구조만)
          const info = await page.evaluate(() => ({ url: location.hash, ids: [...document.querySelectorAll('[data-testid]')].filter(e => e.offsetParent !== null).map(e => e.getAttribute('data-testid')).slice(0, 40), sheets: [...document.querySelectorAll('.sheet-head h2')].map(e => e.textContent), err: [...document.querySelectorAll('.err')].map(e => e.textContent) })).catch(() => ({}))
          ok(P('흐름 시험 도중 멈춤'), false, safeErr(e) + ' | ' + JSON.stringify(info))
        }
      }
      for (const [n, h] of SCREENS) {
        await page.goto(BASE + '/' + h); await page.waitForLoadState('networkidle'); await page.waitForTimeout(300)
        ok(P(n + ' 가로 넘침 없음'), await noHScroll(page))
      }
      await page.goto(BASE + '/#/my'); await page.getByTestId('logout').click()
      await page.getByTestId('login').waitFor({ timeout: 15000 })
      ok(P('로그아웃 → 로그인 화면'), await page.getByTestId('login').isVisible())
      ok(P('화면 오류 0건'), errors.length === 0, errors.join(' | '))
      await ctx.close()
    }
  } finally {
    if (browser) await browser.close()
    await cleanup(db)
    await db.end()
  }
  const fail = results.filter(r => !r.pass).length
  console.log(`결과: ${results.length - fail}/${results.length} 통과`)
  if (fail) process.exitCode = 1
}

main().catch(e => { console.error('중단:', safeErr(e)); process.exitCode = 1 })
