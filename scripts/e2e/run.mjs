// 새 가록 화면 자동 시험 (GitHub Actions 「화면 시험」에서만)
// 1) 새 서버에 임시 시험 계정 + 가짜 기록을 만든다(비밀번호는 실행마다 새로 만들고 로그에 찍지 않음)
// 2) 실제 브라우저(Chromium)로 로그인해서 화면마다 확인한다 — 320px 폭에서 가로로 넘치지 않는지까지
// 3) 끝나면 성공 · 실패와 상관없이 임시 계정과 기록을 모두 지운다
// 이용자 기록은 읽지도 바꾸지도 않는다(임시 계정은 자기 가족 공간만 볼 수 있음 — 서버 규칙으로 확인).
import pg from 'pg'
import crypto from 'node:crypto'
import { chromium } from 'playwright'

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
      ($1, $2, 'walk', now() - interval '10 minutes', 30, 'min', '{"distanceKm":1.2}', $3),
      ($1, $2, 'meal', now() - interval '1 day', 50, 'g', '{"name":"시험 사료"}', $3)`, [fid, sid, uid])
  await db.query(`insert into public.records (family_id, kind, at, value_text, visibility, created_by) values ($1, 'memo', now() - interval '2 days', '시험 메모', 'private', $2)`, [fid, uid])
  const cat = (await db.query(`insert into public.money_categories (family_id, kind, name, created_by) values ($1, 'expense', '식비', $2) returning id`, [fid, uid])).rows[0].id
  await db.query(`insert into public.money_entries (family_id, kind, amount, category_id, at, visibility, created_by) values ($1, 'expense', 12000, $2, now(), 'private', $3)`, [fid, cat, uid])
  await db.query(`insert into public.money_entries (family_id, kind, amount, counterpart, occasion, at, visibility, created_by) values ($1, 'gift_out', 100000, '홍○○', 'wedding', now() - interval '40 days', 'private', $2)`, [fid, uid])
  await db.query(`insert into public.events (family_id, title, starts_at, visibility, created_by) values ($1, '시험 병원', now() + interval '1 day', 'private', $2)`, [fid, uid])
  await db.query(`insert into public.tasks (family_id, title, visibility, created_by) values ($1, '시험 할 일', 'private', $2)`, [fid, uid])
  await db.query(`insert into public.tasks (family_id, title, visibility, created_by, done_at, done_by) values ($1, '끝낸 할 일', 'private', $2, now(), $2)`, [fid, uid])
  await db.query('commit')
  return fid
}

async function cleanup(db) {
  try { await db.query('rollback') } catch {}
  try {
    await db.query('begin')
    const fams = (await db.query('select id from public.families where created_by = $1', [uid])).rows.map(r => r.id)
    for (const t of ['tasks', 'money_entries', 'events', 'records', 'money_categories', 'care_subjects']) {
      await db.query(`delete from public.${t} where family_id = any($1)`, [fams])
    }
    await db.query('delete from public.families where id = any($1)', [fams])
    await db.query('delete from auth.users where id = $1', [uid])
    await db.query('commit')
    const left = (await db.query('select count(*)::int n from auth.users where id = $1', [uid])).rows[0].n
    console.log(left === 0 ? '정리 완료 — 임시 계정 · 기록 모두 지움' : '정리 실패 — 임시 계정이 남음')
  } catch (e) { try { await db.query('rollback') } catch {} ; console.log('정리 실패:', safeErr(e)) }
}

async function noHScroll(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
}

async function main() {
  const db = await connect()
  let browser
  try {
    await seed(db)
    browser = await chromium.launch()
    for (const vp of [{ width: 320, height: 640, name: '320px(작은 휴대폰)' }, { width: 402, height: 874, name: '402px(휴대폰)' }, { width: 1280, height: 800, name: '1280px(PC)' }]) {
      const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' })
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', e => errors.push(String(e.message).slice(0, 120)))
      // 틀린 비밀번호 시험에서 서버가 돌려주는 400 은 예상한 것이라 빼고 센다
      page.on('console', m => { if (m.type() === 'error' && !/status of 400/.test(m.text())) errors.push(m.text().slice(0, 120)) })
      const P = (s) => `[${vp.name}] ${s}`

      await page.goto(BASE, { waitUntil: 'networkidle' })
      ok(P('로그인 화면이 열림'), await page.getByTestId('login').isVisible())
      ok(P('로그인 화면 가로 넘침 없음'), await noHScroll(page))

      if (vp.width === 320) {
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
      ok(P('로그인 성공 · 가족 이름 보임'), (await page.getByTestId('family-name').textContent()) === FAM)
      await page.getByTestId('subjects').waitFor({ timeout: 15000 })
      ok(P('홈: 반려동물 보임'), (await page.getByTestId('subjects').textContent())?.includes(PET))
      await page.waitForFunction(() => document.querySelector('[data-testid="kpi-today"]')?.textContent !== '–', null, { timeout: 15000 })
      ok(P('홈: 오늘 기록 1건'), (await page.getByTestId('kpi-today').textContent()) === '1')
      ok(P('홈: 최근 기록 3건'), (await page.getByTestId('record-row').count()) === 3)
      ok(P('홈 가로 넘침 없음'), await noHScroll(page))

      await page.getByTestId('tab-records').click()
      await page.getByTestId('record-row').first().waitFor()
      ok(P('기록: 3건'), (await page.getByTestId('record-row').count()) === 3)
      ok(P('기록: 「나만」 표시'), (await page.locator('.chip', { hasText: '나만' }).count()) >= 1)
      await page.getByTestId('kind-filter').selectOption('walk')
      await page.waitForFunction(() => document.querySelectorAll('[data-testid="record-row"]').length === 1, null, { timeout: 15000 }).catch(() => {})
      ok(P('기록: 산책만 고르면 1건'), (await page.getByTestId('record-row').count()) === 1)
      ok(P('기록: 산책 요약 「30분 · 1.2km」'), (await page.getByTestId('record-row').first().textContent())?.includes('30분 · 1.2km'))
      ok(P('기록 가로 넘침 없음'), await noHScroll(page))

      await page.getByTestId('tab-money').click()
      await page.getByTestId('money-list').waitFor({ timeout: 15000 })
      ok(P('가계부: 이번 달 지출 12,000원'), (await page.getByTestId('money-list').textContent())?.includes('12,000원'))
      await page.getByTestId('gift-tab').click()
      await page.waitForFunction(() => document.querySelector('[data-testid="money-list"]')?.textContent?.includes('100,000원'), null, { timeout: 15000 }).catch(() => {})
      ok(P('주고받은 돈: 보낸 100,000원 · 결혼'), (await page.getByTestId('money-list').textContent())?.includes('결혼'))
      ok(P('가계부 가로 넘침 없음'), await noHScroll(page))

      await page.getByTestId('tab-plan').click()
      await page.getByTestId('event-row').first().waitFor({ timeout: 15000 })
      ok(P('일정: 내일 「시험 병원」'), (await page.getByTestId('event-row').first().textContent())?.includes('시험 병원'))
      await page.getByTestId('tasks-tab').click()
      await page.getByTestId('task-row').first().waitFor()
      ok(P('할 일: 남은 1 · 끝낸 1(접힘)'), (await page.locator('.list > [data-testid="task-row"]').count()) >= 1 && (await page.locator('details.done summary').textContent())?.includes('1개'))
      ok(P('일정 가로 넘침 없음'), await noHScroll(page))

      await page.reload({ waitUntil: 'networkidle' })
      ok(P('새로 고침해도 로그인 유지'), await page.getByTestId('family-name').isVisible({ timeout: 15000 }).catch(() => false))

      await page.getByTestId('logout').click()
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
