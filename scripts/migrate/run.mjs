// 옛 가록 → 새 가록 옮기기 (MIG-01~03, 시험 계정 전용)
// 실행: GitHub Actions 「옮기기(시험 계정)」에서만. 비밀값 LEGACY_DB_URL · NEW_DB_URL 은 GitHub 비밀값에만 둔다.
// 원칙
//  · 옛 서버 연결은 「읽기 전용」으로 연다 — 옛 서버에는 한 글자도 쓰지 않는다.
//  · 기록 내용 · 이메일 · 비밀번호 해시는 로그에 찍지 않는다. 찍는 것은 건수와 번호(uuid)뿐.
//  · 대상은 최고관리자(owner) 또는 관리자가 체크한 시험 계정(ds_early_testers) + 최고관리자(testers)뿐. 일반 회원은 절대 대상이 아니다.
//  · 새 서버 쪽 옮기기 규칙은 supabase/migrations/0007_migration_fns.sql(private.mig_import)에 있다.
import pg from 'pg';

const MODE = process.env.MODE || 'dry';          // dry: 건수만 / run: 옮기기 / undo: 되돌리기
const WHO = process.env.WHO || 'owner';          // owner | testers
const BATCH = (process.env.BATCH || '').trim();
const CONFIRM = process.env.CONFIRM || '';
// 동의한 시험 계정만 옮길 때: 계정 번호 앞 8자리를 쉼표로(예: ab12cd34,ef56ab78). 비우면 대상 전체
// JOIN=owner: 대표와 반려동물을 함께 돌보던 사람은 대표의 가족 공간에 구성원으로 넣고 옮김(같은 반려동물 · 같은 기록은 합쳐짐)
const JOIN = process.env.JOIN || ''
const ONLY = (process.env.ONLY || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);

const die = (m) => { console.error('중단: ' + m); process.exit(1); };
if (!['dry', 'run', 'undo'].includes(MODE)) die('MODE 는 dry · run · undo 중 하나');
if (!['owner', 'testers'].includes(WHO)) die('WHO 는 owner · testers 중 하나');
if (!/^[a-z0-9-]{3,40}$/.test(BATCH)) die('BATCH 이름은 소문자 · 숫자 · - 로 3~40자');
if (WHO === 'testers' && MODE === 'run' && CONFIRM !== 'YES-TESTERS') die('시험 계정 전체를 옮기려면 CONFIRM=YES-TESTERS');
if (!process.env.LEGACY_DB_URL) die('비밀값 LEGACY_DB_URL 이 없습니다');
if (!process.env.NEW_DB_URL && !process.env.NEW_DB_PASSWORD) die('비밀값 NEW_DB_URL 또는 NEW_DB_PASSWORD 가 없습니다');
// 새 서버(galog-rebuild, 서울) — 주소 비밀값이 없으면 비밀번호만으로 공용 연결 주소 후보를 차례로 시도
const NEW_REF = 'legyxvczhuririydekhn';
const NEW_HOSTS = ['aws-1-ap-northeast-2.pooler.supabase.com', 'aws-0-ap-northeast-2.pooler.supabase.com'];

// 오류 메시지에는 줄 내용(DETAIL)이 섞일 수 있어 코드와 첫 줄만 남긴다
const safeErr = (e) => `${e.code || ''} ${String(e.message || e).split('\n')[0]}`.slice(0, 200);
const ssl = { rejectUnauthorized: false }; // 연결은 암호화됨. 서버 인증서 확인은 생략(Supabase 자체 인증 기관) — 개선 대상
// 비밀번호를 따로 넣은 경우(NEW_DB_PASSWORD · LEGACY_DB_PASSWORD): 주소 속 비밀번호를 그것으로 바꿔 씀 — 주소를 손으로 고치다 틀리는 일을 막음
const withPw = (url, pw) => { if (!pw) return url; const u = new URL(url); u.password = encodeURIComponent(pw.trim()); return u.toString(); };
const legacy = new pg.Client({ connectionString: withPw(process.env.LEGACY_DB_URL, process.env.LEGACY_DB_PASSWORD), ssl });
let neu = null;

async function main() {
  try { await legacy.connect(); } catch (e) { die('옛 서버(LEGACY_DB_URL) 연결 실패 — ' + safeErr(e)); }
  console.log('옛 서버 연결됨');
  const cands = process.env.NEW_DB_URL
    ? [withPw(process.env.NEW_DB_URL, process.env.NEW_DB_PASSWORD)]
    : NEW_HOSTS.map(h => `postgresql://postgres.${NEW_REF}:${encodeURIComponent(process.env.NEW_DB_PASSWORD.trim())}@${h}:5432/postgres`);
  let lastErr = null;
  for (const [i, cs] of cands.entries()) {
    const c = new pg.Client({ connectionString: cs, ssl });
    try { await c.connect(); neu = c; console.log('새 서버 연결됨' + (cands.length > 1 ? ` (후보 ${i + 1})` : '')); break; }
    catch (e) { lastErr = e; console.log(`새 서버 후보 ${i + 1} 실패 — ${safeErr(e)}`); try { await c.end(); } catch {} }
  }
  if (!neu) die('새 서버 연결 실패 — ' + safeErr(lastErr));
  await legacy.query('set session characteristics as transaction read only'); // 옛 서버: 읽기만
  const ro = (await legacy.query('show default_transaction_read_only')).rows[0].default_transaction_read_only;
  if (ro !== 'on') die('옛 서버 읽기 전용 설정 실패');

  if (MODE === 'undo') {
    const r = await neu.query('select private.mig_undo($1) n', [BATCH]);
    console.log('되돌리기', BATCH, JSON.stringify(r.rows[0].n));
    return;
  }

  // 대상 계정: 최고관리자 + (testers 이면) 시험 계정
  const who = (await legacy.query(
    `select user_id from public.user_roles where role = 'super_admin'
     ${WHO === 'testers' ? 'union select user_id from public.ds_early_testers' : ''}`)).rows.map(r => r.user_id)
    .filter(u => !ONLY.length || ONLY.includes(u.slice(0, 8)));
  console.log(`대상 계정 ${who.length}개 (${WHO}) · 방식 ${MODE} · 묶음 ${BATCH}${JOIN ? ' · 함께 돌본 사람은 대표 가족 공간으로' : ''}`);
  const owner = (await legacy.query(`select user_id from public.user_roles where role = 'super_admin' limit 1`)).rows[0]?.user_id;
  const ownerFam = JOIN === 'owner' && owner ? (await neu.query('select id from public.families where created_by = $1 order by created_at limit 1', [owner])).rows[0]?.id : null;
  if (JOIN === 'owner' && !ownerFam) die('대표 계정의 가족 공간이 새 서버에 없습니다(대표 계정을 먼저 옮기시길 바랍니다)');

  const total = {};
  for (const uid of who) {
    const short = uid.slice(0, 8);
    try {
      const b = await bundle(uid);
      if (ownerFam && uid !== owner && b.partners.includes(owner)) b.join_family = ownerFam;
      const before = legacyCounts(b);
      if (b.join_family) before.join = '대표 가족 공간';
      if (MODE === 'dry') { console.log(short, '옛 기록 건수', JSON.stringify(before)); add(total, before); continue; }
      await neu.query('begin');
      await ensureUser(uid);
      const r = await neu.query('select private.mig_import($1::jsonb, $2) n', [JSON.stringify(b), BATCH]);
      await neu.query('commit');
      const n = r.rows[0].n; delete n.family_id;
      console.log(short, '옛', JSON.stringify(before), '→ 옮김', JSON.stringify(n));
      add(total, n);
    } catch (e) {
      try { await neu.query('rollback'); } catch {}
      console.log(short, '실패(이 계정은 아무것도 옮기지 않음):', safeErr(e));
      total.failed_accounts = (total.failed_accounts || 0) + 1;
    }
  }
  console.log('합계', JSON.stringify(total));
}

const add = (t, n) => { for (const [k, v] of Object.entries(n)) if (typeof v === 'number') t[k] = (t[k] || 0) + v; };

// 옛 서버에서 한 계정의 해당 기록만 모음(닫힌 기능 표는 읽지 않음)
async function bundle(uid) {
  const one = async (sql) => (await legacy.query(sql, [uid])).rows;
  const pet = (await one('select payload from datasmith_pet.user_state where user_id = $1'))[0]?.payload || {};
  const entries = (await one('select entries from datasmith_asset.account_sync_state where user_id = $1'))[0]?.entries || {};
  const book = Object.entries(entries).filter(([k]) => k.startsWith('book/')).map(([, v]) => v);
  const cal = await one('select id, day::text, at_time, end_time, kind, title, body, place, url, share from public.ds_calendar_items where user_id = $1');
  const env = await one('select id, direction, kind, event_date::text, person, relation, amount, gift, gift_label, memo, created_at from public.envelope_entries where user_id = $1');
  const proj = await one('select id, title from public.ds_proj where user_id = $1');
  const proj_items = await one('select i.id, i.proj_id, i.title, i.due_on::text, i.done, i.done_at, i.updated_at from public.ds_proj_items i join public.ds_proj p on p.id = i.proj_id where p.user_id = $1');
  const fam = (await one('select name from public.ds_fam_rooms where owner_id = $1 order by created_at limit 1'))[0]?.name || null;
  // 함께 돌보던 반려동물: 같은 반려동물(pet_members)이나 「함께 쓰기 · 반려동물」로 이어진 사람의 기록에도 같은 아이가 있으면 가족 공개
  const partners = (await one(`
    select distinct m2.user_id u from datasmith_pet.pet_members m1 join datasmith_pet.pet_members m2 on m2.pet_id = m1.pet_id and m2.user_id <> m1.user_id where m1.user_id = $1
    union
    select distinct case when l.user_a = $1 then l.user_b else l.user_a end from public.ds_links l
      join public.ds_link_shares s on s.link_id = l.id and s.service_key = 'pet' and s.enabled
     where l.status = 'accepted' and $1 in (l.user_a, l.user_b)`)).map(r => r.u);
  const keyOf = (p) => `${String(p?.name || '').trim().toLowerCase()}|${String(p?.species || '').trim().toLowerCase()}`;
  const mine = new Set((pet.pets || []).map(keyOf));
  const shared = new Set();
  if (partners.length) {
    const rows = (await legacy.query('select payload->\'pets\' pets from datasmith_pet.user_state where user_id = any($1)', [partners])).rows;
    for (const r of rows) for (const p of (r.pets || [])) { const k = keyOf(p); if (mine.has(k)) shared.add(k); }
  }
  return { user_id: uid, family_name: fam, pet, pet_shared: [...shared], partners, book, cal, env, proj, proj_items };
}

// 비교용 옛 건수(새 쪽과 같은 기준: 지운 것 · 닫힌 기능 포함 전 원래 건수)
function legacyCounts(b) {
  const arrs = ['logs', 'walks', 'acts', 'behaviors', 'poops', 'pees', 'medLogs', 'waters', 'grooms', 'scans', 'vax', 'visits', 'trains', 'weights', 'signs'];
  const p = b.pet || {}; let rec = 0;
  for (const pet of (p.pets || [])) {
    const src = pet.id === p.activePetId ? p : (p.store || {})[pet.id] || {};
    for (const a of arrs) rec += Array.isArray(src[a]) ? src[a].length : 0;
  }
  return { pets: (p.pets || []).length, pet_records: rec, book: b.book.length, gifts: b.env.length, calendar: b.cal.length, plan_items: b.proj_items.length };
}

// 새 서버에 같은 번호 · 같은 이메일 · 같은 로그인 방식으로 계정을 만듦(비밀번호는 해시를 서버끼리 그대로 옮김 — 로그에 안 찍음)
async function ensureUser(uid) {
  const has = (await neu.query('select 1 from auth.users where id = $1', [uid])).rowCount;
  if (has) return;
  const u = (await legacy.query(`select id, email, encrypted_password, email_confirmed_at, created_at,
      jsonb_build_object('name', coalesce(raw_user_meta_data->>'name', raw_user_meta_data->>'full_name')) meta
    from auth.users where id = $1`, [uid])).rows[0];
  if (!u) throw new Error('legacy_user_missing');
  const ids = (await legacy.query('select provider_id, provider, identity_data, created_at from auth.identities where user_id = $1', [uid])).rows;
  const providers = [...new Set(ids.map(i => i.provider))];
  const app = { provider: providers[0] || 'email', providers: providers.length ? providers : ['email'] };
  await neu.query(`insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
      confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', $2, $3, $4,
      $5, $6, $7, now(), '', '', '', '', '', '')`,
    [u.id, u.email, u.encrypted_password, u.email_confirmed_at, app, u.meta, u.created_at]);
  for (const i of ids) {
    await neu.query(`insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
      values ($1, $2, $3, $4, $5, now()) on conflict do nothing`, [i.provider_id, uid, i.identity_data, i.provider, i.created_at]);
  }
  await neu.query(`insert into public.migration_log (batch, source, source_id, target_table, target_id, user_id)
    values ($1, 'auth_user', $2::text, 'auth_users', $2::text, $3::uuid)`, [BATCH, uid, uid]);
}

main().catch(e => { console.error('중단:', safeErr(e)); process.exitCode = 1; })
  .finally(async () => { try { await legacy.end(); } catch {} try { if (neu) await neu.end(); } catch {} });
