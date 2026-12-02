import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { FamCtx, setLastFamily, acceptInvite, createFamily, errText, type Ctx, type Family, type Member, type Subject, type Rec, type AddPreset } from './lib/data'
import { Icon } from './ui/Icon'
import { Sheet, Skeleton, Failed, Empty } from './ui/kit'
import AddSheet from './screens/AddSheet'
import { Boundary } from './ui/Boundary'
import { RecordSheet } from './screens/Detail'
import Home from './screens/Home'
import Daily from './screens/Daily'
import FamilyScreen from './screens/Family'
import Memory from './screens/Memory'
import My from './screens/My'
import SubjectScreen from './screens/Subject'

// 주소(#/…)가 곧 화면 — 브라우저 뒤로 가기와 화면 안 「‹」가 같은 길로 돌아감
function readRoute(): string[] {
  const h = window.location.hash.replace(/^#\/?/, '')
  return h ? h.split('/') : ['home']
}

const INVITE_KEY = 'galog.invite'
const WALK_KEY = 'galog.walk'
type Walk = { sid: string; start: string }
function readWalk(): Walk | null { try { const w = JSON.parse(localStorage.getItem(WALK_KEY) ?? 'null'); return w && w.sid && w.start ? w : null } catch { return null } }

export default function Shell({ session }: { session: Session }) {
  const uid = session.user.id
  const [route, setRoute] = useState<string[]>(readRoute)
  const [families, setFamilies] = useState<Family[]>([])
  const [fid, setFid] = useState<string>('')
  const [members, setMembers] = useState<Member[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [myName, setMyName] = useState('')
  const [boot, setBoot] = useState<'load' | 'ok' | 'fail'>('load')
  const [ver, setVer] = useState(0)
  const [famVer, setFamVer] = useState(0)
  const [add, setAdd] = useState<AddPreset | null>(null)
  const [rec, setRec] = useState<Rec | null>(null)
  const [toastMsg, setToastMsg] = useState('')
  const [invite, setInvite] = useState<string>(() => sessionStorage.getItem(INVITE_KEY) ?? '')
  const tRef = useRef<number | undefined>(undefined)
  const [walk, setWalk] = useState<Walk | null>(readWalk)
  const [tick, setTick] = useState(0)
  useEffect(() => { if (!walk) return; const t = window.setInterval(() => setTick(x => x + 1), 15000); return () => window.clearInterval(t) }, [walk])

  useEffect(() => {
    const on = () => { setRoute(readRoute()); window.scrollTo({ top: 0 }) }
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  const toast = useCallback((m: string) => {
    setToastMsg(m); window.clearTimeout(tRef.current)
    tRef.current = window.setTimeout(() => setToastMsg(''), 2600)
  }, [])

  // 계정 · 가족 공간 목록
  const loadFamilies = useCallback(async () => {
    // 처음만 「불러오는 중」, 다시 불러올 때는 화면을 그대로 둠(깜박임 방지)
    setBoot(b => b === 'ok' ? b : 'load')
    const [p, f] = await Promise.all([
      supabase.from('profiles').select('display_name,last_family_id').eq('id', uid).maybeSingle(),
      supabase.from('families').select('id,name').order('created_at'),
    ])
    if (p.error || f.error) { setBoot('fail'); return }
    const list = (f.data ?? []) as Family[]
    setMyName(p.data?.display_name ?? session.user.email?.split('@')[0] ?? '')
    setFamilies(list)
    setFid(cur => list.some(x => x.id === cur) ? cur : (list.find(x => x.id === p.data?.last_family_id) ?? list[0])?.id ?? '')
    setBoot('ok')
  }, [uid, session.user.email])
  useEffect(() => { void loadFamilies() }, [loadFamilies, famVer])

  // 고른 가족 공간의 구성원 · 돌봄 대상
  useEffect(() => {
    if (!fid) return
    let alive = true
    void Promise.all([
      supabase.from('family_members').select('user_id,role,relation').eq('family_id', fid).is('left_at', null).order('joined_at'),
      supabase.from('care_subjects').select('id,kind,name,species,birth,sex,created_by').eq('family_id', fid).is('deleted_at', null).order('created_at'),
    ]).then(async ([m, s]) => {
      if (!alive) return
      const ms = (m.data ?? []) as { user_id: string; role: string; relation: string | null }[]
      const ids = ms.map(x => x.user_id)
      const pr = ids.length ? await supabase.from('profiles').select('id,display_name').in('id', ids) : { data: [] }
      const names = Object.fromEntries(((pr.data ?? []) as { id: string; display_name: string | null }[]).map(x => [x.id, x.display_name]))
      if (!alive) return
      setMembers(ms.map(x => ({ ...x, name: names[x.user_id] || x.relation || '구성원' })))
      setSubjects((s.data ?? []) as Subject[])
    })
    return () => { alive = false }
  }, [fid, ver])

  const fam = families.find(f => f.id === fid)
  const role = members.find(m => m.user_id === uid)?.role ?? 'viewer'

  const ctx: Ctx | null = useMemo(() => fam ? {
    uid, myName, families, fam, role, members, subjects, ver,
    refresh: () => setVer(v => v + 1),
    reloadFamily: () => setFamVer(v => v + 1),
    switchFamily: (id: string) => { setFid(id); void setLastFamily(uid, id); window.location.hash = '#/home' },
    toast,
    openAdd: (p?: AddPreset) => setAdd(p ?? {}),
    openRecord: (r: Rec) => setRec(r),
    go: (path: string) => { window.location.hash = '#/' + path },
    startWalk: (sid: string) => { const w = { sid, start: new Date().toISOString() }; localStorage.setItem(WALK_KEY, JSON.stringify(w)); setWalk(w); toast('산책을 시작했습니다') },
  } : null, [uid, myName, families, fam, role, members, subjects, ver, toast])

  if (boot === 'load') return <main className="center"><Skeleton rows={4} /></main>
  if (boot === 'fail') return <main className="center"><Failed retry={() => void loadFamilies()} /></main>

  if (invite) return <JoinInvite token={invite} done={(joined) => { sessionStorage.removeItem(INVITE_KEY); setInvite(''); if (joined) { setFid(joined); setFamVer(v => v + 1); toast('가족 공간에 참여했습니다') } }} />

  if (!ctx) return <NoFamily onMade={() => setFamVer(v => v + 1)} />

  const [r0, r1] = route
  const tab = r0 === 'daily' || r0 === 'family' || r0 === 'memory' || r0 === 'my' || r0 === 's' ? r0 : 'home'
  const navActive = tab === 's' ? 'family' : tab

  return (
    <FamCtx.Provider value={ctx}>
      <div className="app">
        <Boundary resetKey={route.join('/')}>
        {tab === 'home' && <Home />}
        {tab === 'daily' && <Daily tab={(r1 as 'log' | 'plan' | 'money') || 'log'} />}
        {tab === 'family' && <FamilyScreen />}
        {tab === 'memory' && <Memory tab={(r1 as 'past' | 'grow') || 'past'} />}
        {tab === 'my' && <My />}
        {tab === 's' && <SubjectScreen id={r1 ?? ''} />}
        </Boundary>

        {walk && (() => {
          const sub = subjects.find(x => x.id === walk.sid)
          const min = Math.max(1, Math.round((Date.now() - new Date(walk.start).getTime()) / 60000))
          void tick
          return (
            <div className="walkbar" role="status" data-testid="walkbar">
              <span className="wb-dot" /><b>{sub?.name ?? '산책'} 산책 중</b><span>{min}분</span>
              <button className="wb-end" onClick={() => { localStorage.removeItem(WALK_KEY); setWalk(null); setAdd({ tab: 'care', subjectId: walk.sid, kind: 'walk', num: String(min), at: walk.start }) }} data-testid="walk-end">끝내기</button>
              <button className="wb-x" aria-label="산책 기록 취소" onClick={() => { localStorage.removeItem(WALK_KEY); setWalk(null); toast('산책 시간을 지웠습니다') }}>×</button>
            </div>
          )
        })()}
        {toastMsg && <div className="toast" role="status" data-testid="toast">{toastMsg}</div>}

        <nav className="navbar" aria-label="하단 메뉴">
          <NavA to="home" active={navActive} icon="home" label="홈" />
          <NavA to="daily" active={navActive} icon="daily" label="일상" />
          <span className="nav-plus"><button onClick={() => setAdd({})} aria-label="기록 남기기" data-testid="plus"><Icon name="plus" size={26} stroke={2.2} /></button></span>
          <NavA to="family" active={navActive} icon="family" label="가족" />
          <NavA to="memory" active={navActive} icon="memory" label="추억" />
        </nav>

        <Boundary resetKey={add ? 'a' : rec ? 'r' : ''}>
        {add && <AddSheet preset={add} onClose={() => setAdd(null)} />}
        {rec && <RecordSheet rec={rec} onClose={() => setRec(null)} />}
        </Boundary>
      </div>
    </FamCtx.Provider>
  )
}

function NavA({ to, active, icon, label }: { to: string; active: string; icon: 'home' | 'daily' | 'family' | 'memory'; label: string }) {
  const on = active === to
  return (
    <a href={'#/' + to} className={'nav-a' + (on ? ' on' : '')} aria-current={on ? 'page' : undefined} data-testid={'nav-' + to}>
      <span className="nav-ic"><Icon name={icon} size={24} stroke={1.8} /></span>{label}
    </a>
  )
}

// 초대 링크로 들어온 경우: 바로 넣지 않고 무엇에 참여하는지 보여 준 뒤 본인이 「참여하기」를 눌러야 참여(초대 = 동의로 보지 않음)
function JoinInvite({ token, done }: { token: string; done: (fid: string | null) => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function join() {
    setBusy(true); setErr('')
    try { const f = await acceptInvite(token); done(f) } catch (e) { setErr(errText(e)); setBusy(false) }
  }
  return (
    <main className="center">
      <section className="card join" data-testid="join">
        <span className="logo" aria-hidden="true">家<span className="bar">|</span>LOG</span>
        <h1>가족 공간 초대</h1>
        <p className="sub">초대받은 가족 공간에 참여하시겠습니까?</p>
        <ul className="join-list">
          <li>참여하면 그 공간의 구성원이 함께 보기로 한 기록 · 일정 · 가계부를 볼 수 있습니다.</li>
          <li>내가 남기는 기록도 「함께 보는 사람」에 따라 구성원에게 보입니다.</li>
          <li>언제든 공간에서 나갈 수 있습니다.</li>
        </ul>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn-primary" disabled={busy} onClick={join} data-testid="join-yes">{busy ? '참여하는 중' : '참여하기'}</button>
        <button className="btn-line" onClick={() => done(null)}>나중에</button>
      </section>
    </main>
  )
}

function NoFamily({ onMade }: { onMade: () => void }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('우리 집')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function make() {
    if (!name.trim()) return
    setBusy(true); setErr('')
    try { await createFamily(name.trim()); onMade() } catch (e) { setErr(errText(e)); setBusy(false) }
  }
  return (
    <main className="center">
      <section className="card join">
        <span className="logo" aria-hidden="true">家<span className="bar">|</span>LOG</span>
        <Empty title="아직 가족 공간이 없습니다" desc="가족 공간을 만들면 기록 · 일정 · 가계부를 함께 모을 수 있습니다." />
        <button className="btn-primary" onClick={() => setOpen(true)}>가족 공간 만들기</button>
        <button className="btn-line" onClick={() => void supabase.auth.signOut()}>로그아웃</button>
      </section>
      {open && (
        <Sheet title="가족 공간 만들기" onClose={() => setOpen(false)}>
          <div className="form">
            <input className="input" value={name} maxLength={40} onChange={e => setName(e.target.value)} aria-label="가족 공간 이름" />
            {err && <p className="err" role="alert">{err}</p>}
            <button className="btn-primary" disabled={busy} onClick={make}>만들기</button>
          </div>
        </Sheet>
      )}
    </main>
  )
}

export { INVITE_KEY }
