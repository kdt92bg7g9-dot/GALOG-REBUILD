import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import { KIND_LABEL, KIND_TONE, OCCASION, ago, dayKey, dayLabel, monthRange, recordSummary, thisMonth, timeLabel, won, dateShort } from './lib/format'

type Family = { id: string; name: string }
type Subject = { id: string; kind: string; name: string; species: string | null; birth: string | null }
type Rec = { id: string; subject_id: string | null; kind: string; at: string; ended_at: string | null; value_num: number | null; value_unit: string | null; value_text: string | null; meta: Record<string, unknown> | null; visibility: string }
type Money = { id: string; kind: string; amount: number; memo: string | null; at: string; counterpart: string | null; occasion: string | null; category_id: string | null; visibility: string }
type Cat = { id: string; name: string; kind: string }
type Ev = { id: string; title: string; memo: string | null; starts_at: string; ends_at: string | null; all_day: boolean; visibility: string }
type Task = { id: string; title: string; memo: string | null; due_at: string | null; done_at: string | null; visibility: string }

type Tab = 'home' | 'records' | 'money' | 'plan'
const TABS: { id: Tab; label: string }[] = [
  { id: 'home', label: '홈' }, { id: 'records', label: '기록' }, { id: 'money', label: '가계부' }, { id: 'plan', label: '일정' },
]
const PAGE = 40

function Badge({ kind }: { kind: string }) {
  const label = KIND_LABEL[kind] ?? kind
  return <span className={'kb tone-' + (KIND_TONE[kind] ?? 'gray')} aria-hidden="true">{label.slice(0, 1)}</span>
}

function Private({ v }: { v: string }) {
  if (v === 'private') return <span className="chip">나만</span>
  if (v === 'guardians') return <span className="chip">관리자만</span>
  return null
}

function Skeleton({ rows = 4 }: { rows?: number }) {
  return <div className="sk-list" aria-busy="true" aria-label="불러오는 중">{Array.from({ length: rows }, (_, i) => <div key={i} className="sk" />)}</div>
}

function Empty({ title, desc }: { title: string; desc: string }) {
  return <div className="empty"><b>{title}</b><span>{desc}</span></div>
}

function Failed({ retry }: { retry: () => void }) {
  return <div className="empty"><b>불러오지 못했습니다</b><span>잠시 뒤 다시 시도하시길 바랍니다.</span><button className="ghost" onClick={retry}>다시 불러오기</button></div>
}

function RecordRow({ r, subjectName }: { r: Rec; subjectName?: string }) {
  const summary = recordSummary(r)
  return (
    <li className="row" data-testid="record-row">
      <Badge kind={r.kind} />
      <div className="row-main">
        <div className="row-title">{KIND_LABEL[r.kind] ?? r.kind}{subjectName ? <span className="muted"> · {subjectName}</span> : null}<Private v={r.visibility} /></div>
        {summary && <div className="row-sub">{summary}</div>}
        {r.value_text && r.kind !== 'memo' && <div className="row-note">{r.value_text}</div>}
      </div>
      <time className="row-time">{timeLabel(r.at)}</time>
    </li>
  )
}

function groupByDay<T>(items: T[], at: (x: T) => string): [string, T[]][] {
  const m = new Map<string, T[]>()
  for (const it of items) { const k = dayKey(at(it)); const a = m.get(k); if (a) a.push(it); else m.set(k, [it]) }
  return [...m.entries()]
}

/* ── 홈 ─────────────────────────────────────── */
function HomeTab({ fam, subjects, go }: { fam: Family; subjects: Subject[]; go: (t: Tab, s?: string) => void }) {
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const [last, setLast] = useState<Record<string, Rec | undefined>>({})
  const [recent, setRecent] = useState<Rec[]>([])
  const [todayCnt, setTodayCnt] = useState(0)
  const [next, setNext] = useState<Ev | null>(null)
  const [openTasks, setOpenTasks] = useState(0)

  const load = useCallback(async () => {
    setState('load')
    try {
      const todayFrom = dayKey(new Date().toISOString()) + 'T00:00:00+09:00'
      const [rec, cnt, ev, tk, ...lasts] = await Promise.all([
        supabase.from('records').select('*').eq('family_id', fam.id).is('deleted_at', null).order('at', { ascending: false }).limit(6),
        supabase.from('records').select('id', { count: 'exact', head: true }).eq('family_id', fam.id).is('deleted_at', null).gte('at', todayFrom),
        supabase.from('events').select('*').eq('family_id', fam.id).is('deleted_at', null).gte('starts_at', todayFrom).order('starts_at').limit(1),
        supabase.from('tasks').select('id', { count: 'exact', head: true }).eq('family_id', fam.id).is('deleted_at', null).is('done_at', null),
        ...subjects.map(s => supabase.from('records').select('*').eq('subject_id', s.id).is('deleted_at', null).order('at', { ascending: false }).limit(1)),
      ])
      for (const r of [rec, cnt, ev, tk, ...lasts]) if (r.error) throw r.error
      setRecent((rec.data ?? []) as Rec[])
      setTodayCnt(cnt.count ?? 0)
      setNext(((ev.data ?? []) as Ev[])[0] ?? null)
      setOpenTasks(tk.count ?? 0)
      const map: Record<string, Rec | undefined> = {}
      subjects.forEach((s, i) => { map[s.id] = ((lasts[i].data ?? []) as Rec[])[0] })
      setLast(map)
      setState('ok')
    } catch { setState('fail') }
  }, [fam.id, subjects])

  useEffect(() => { void load() }, [load])

  const names = useMemo(() => Object.fromEntries(subjects.map(s => [s.id, s.name])), [subjects])

  return (
    <div className="stack">
      <section aria-label="오늘 요약" className="kpis">
        <button className="kpi" onClick={() => go('records')}><span>오늘 기록</span><b data-testid="kpi-today">{state === 'ok' ? todayCnt : '–'}</b></button>
        <button className="kpi" onClick={() => go('plan')}><span>남은 할 일</span><b>{state === 'ok' ? openTasks : '–'}</b></button>
        <button className="kpi wide" onClick={() => go('plan')}>
          <span>다가오는 일정</span>
          <b className="kpi-text">{state !== 'ok' ? '–' : next ? `${next.title}` : '없음'}</b>
          {state === 'ok' && next && <small>{dayLabel(next.starts_at)}{next.all_day ? '' : ' ' + timeLabel(next.starts_at)}</small>}
        </button>
      </section>

      <section className="card">
        <h2>돌봄 대상</h2>
        {subjects.length === 0 ? (
          <Empty title="아직 돌봄 대상이 없습니다" desc="옮겨 온 반려동물 · 아이가 여기에 보입니다." />
        ) : (
          <ul className="subjects" data-testid="subjects">
            {subjects.map(s => {
              const r = last[s.id]
              return (
                <li key={s.id}>
                  <button className="subject" onClick={() => go('records', s.id)}>
                    <span className="avatar" aria-hidden="true">{s.name.slice(0, 1)}</span>
                    <span className="subject-main">
                      <b>{s.name}</b>
                      <small>{state !== 'ok' ? '불러오는 중' : r ? `${KIND_LABEL[r.kind] ?? r.kind} · ${ago(r.at)}` : '기록 없음'}</small>
                    </span>
                    <span className="chev" aria-hidden="true">›</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <section className="card">
        <div className="card-head"><h2>최근 기록</h2><button className="link" onClick={() => go('records')}>전체 보기 ›</button></div>
        {state === 'load' ? <Skeleton rows={3} /> : state === 'fail' ? <Failed retry={load} /> : recent.length === 0 ? (
          <Empty title="아직 기록이 없습니다" desc="옮겨 온 기록이 여기에 보입니다." />
        ) : (
          <ul className="list">{recent.map(r => <RecordRow key={r.id} r={r} subjectName={r.subject_id ? names[r.subject_id] : undefined} />)}</ul>
        )}
      </section>
    </div>
  )
}

/* ── 기록 ───────────────────────────────────── */
function RecordsTab({ fam, subjects, focus, setFocus }: { fam: Family; subjects: Subject[]; focus: string; setFocus: (s: string) => void }) {
  const [items, setItems] = useState<Rec[]>([])
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const [more, setMore] = useState(false)
  const [kind, setKind] = useState('')
  const names = useMemo(() => Object.fromEntries(subjects.map(s => [s.id, s.name])), [subjects])

  const fetchPage = useCallback(async (from: number) => {
    let q = supabase.from('records').select('*').eq('family_id', fam.id).is('deleted_at', null)
    if (focus) q = q.eq('subject_id', focus)
    if (kind) q = q.eq('kind', kind)
    return q.order('at', { ascending: false }).range(from, from + PAGE - 1)
  }, [fam.id, focus, kind])

  const load = useCallback(async () => {
    setState('load')
    const { data, error } = await fetchPage(0)
    if (error) { setState('fail'); return }
    const d = (data ?? []) as Rec[]
    setItems(d); setMore(d.length === PAGE); setState('ok')
  }, [fetchPage])

  useEffect(() => { void load() }, [load])

  async function loadMore() {
    const { data, error } = await fetchPage(items.length)
    if (error) return
    const d = (data ?? []) as Rec[]
    setItems(x => [...x, ...d]); setMore(d.length === PAGE)
  }

  const kinds = ['walk', 'meal', 'snack', 'water', 'poop', 'pee', 'med', 'behavior', 'groom', 'visit', 'vax', 'weight', 'train', 'sign', 'scan', 'activity', 'memo']

  return (
    <div className="stack">
      <div className="chips" role="group" aria-label="돌봄 대상 고르기">
        <button className={'pill' + (focus === '' ? ' on' : '')} onClick={() => setFocus('')}>전체</button>
        {subjects.map(s => <button key={s.id} className={'pill' + (focus === s.id ? ' on' : '')} onClick={() => setFocus(s.id)}>{s.name}</button>)}
      </div>
      <label className="select">
        <span className="sr">기록 종류</span>
        <select value={kind} onChange={e => setKind(e.target.value)} data-testid="kind-filter">
          <option value="">모든 종류</option>
          {kinds.map(k => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
        </select>
      </label>
      <section className="card">
        {state === 'load' ? <Skeleton /> : state === 'fail' ? <Failed retry={load} /> : items.length === 0 ? (
          <Empty title="기록이 없습니다" desc="다른 대상이나 종류를 골라 보시길 바랍니다." />
        ) : (
          <>
            {groupByDay(items, r => r.at).map(([k, rs]) => (
              <div key={k} className="day">
                <h3 className="day-h">{dayLabel(rs[0].at)}</h3>
                <ul className="list">{rs.map(r => <RecordRow key={r.id} r={r} subjectName={!focus && r.subject_id ? names[r.subject_id] : undefined} />)}</ul>
              </div>
            ))}
            {more && <button className="ghost full" onClick={loadMore}>더 보기</button>}
          </>
        )}
      </section>
    </div>
  )
}

/* ── 가계부 ─────────────────────────────────── */
function MoneyTab({ fam }: { fam: Family }) {
  const [ym, setYm] = useState(thisMonth())
  const [mode, setMode] = useState<'book' | 'gift'>('book')
  const [items, setItems] = useState<Money[]>([])
  const [cats, setCats] = useState<Record<string, Cat>>({})
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const range = monthRange(ym.y, ym.m)

  const load = useCallback(async () => {
    setState('load')
    const kinds = mode === 'book' ? ['expense', 'income'] : ['gift_out', 'gift_in']
    let q = supabase.from('money_entries').select('*').eq('family_id', fam.id).is('deleted_at', null).in('kind', kinds)
    if (mode === 'book') q = q.gte('at', range.from).lt('at', range.to)
    const [m, c] = await Promise.all([
      q.order('at', { ascending: false }).limit(500),
      supabase.from('money_categories').select('id,name,kind').eq('family_id', fam.id),
    ])
    if (m.error || c.error) { setState('fail'); return }
    setItems((m.data ?? []) as Money[])
    setCats(Object.fromEntries(((c.data ?? []) as Cat[]).map(x => [x.id, x])))
    setState('ok')
  }, [fam.id, mode, range.from, range.to])

  useEffect(() => { void load() }, [load])

  const sum = (k: string) => items.filter(x => x.kind === k).reduce((a, x) => a + Number(x.amount), 0)
  const step = (d: number) => setYm(({ y, m }) => { const t = m + d; return t < 1 ? { y: y - 1, m: 12 } : t > 12 ? { y: y + 1, m: 1 } : { y, m: t } })

  return (
    <div className="stack">
      <div className="seg" role="tablist" aria-label="가계부 보기">
        <button role="tab" aria-selected={mode === 'book'} className={mode === 'book' ? 'on' : ''} onClick={() => setMode('book')}>지출 · 수입</button>
        <button role="tab" aria-selected={mode === 'gift'} className={mode === 'gift' ? 'on' : ''} onClick={() => setMode('gift')} data-testid="gift-tab">주고받은 돈</button>
      </div>

      {mode === 'book' && (
        <div className="month">
          <button className="icon" onClick={() => step(-1)} aria-label="지난달">‹</button>
          <b>{range.label}</b>
          <button className="icon" onClick={() => step(1)} aria-label="다음 달">›</button>
        </div>
      )}

      {state === 'ok' && (
        <section className="kpis">
          {mode === 'book' ? (<>
            <div className="kpi"><span>지출</span><b>{won(sum('expense'))}</b></div>
            <div className="kpi"><span>수입</span><b>{won(sum('income'))}</b></div>
          </>) : (<>
            <div className="kpi"><span>보낸 돈</span><b>{won(sum('gift_out'))}</b></div>
            <div className="kpi"><span>받은 돈</span><b>{won(sum('gift_in'))}</b></div>
          </>)}
        </section>
      )}

      <section className="card">
        {state === 'load' ? <Skeleton /> : state === 'fail' ? <Failed retry={load} /> : items.length === 0 ? (
          mode === 'book'
            ? <Empty title="이 달의 기록이 없습니다" desc="‹ 단추로 지난달을 볼 수 있습니다." />
            : <Empty title="주고받은 돈 기록이 없습니다" desc="옮겨 온 경조사 기록이 여기에 보입니다." />
        ) : (
          <ul className="list" data-testid="money-list">
            {items.map(x => {
              const out = x.kind === 'expense' || x.kind === 'gift_out'
              const title = mode === 'book'
                ? (x.category_id && cats[x.category_id]?.name) || (x.kind === 'income' ? '수입' : '지출')
                : `${x.counterpart || '이름 없음'}${x.occasion ? ' · ' + (OCCASION[x.occasion] ?? x.occasion) : ''}`
              return (
                <li key={x.id} className="row">
                  <span className={'kb ' + (out ? 'tone-warm' : 'tone-green')} aria-hidden="true">{out ? '−' : '+'}</span>
                  <div className="row-main">
                    <div className="row-title">{title}<Private v={x.visibility} /></div>
                    <div className="row-sub">{dateShort(x.at)}{x.memo ? ' · ' + x.memo : ''}</div>
                  </div>
                  <b className={'amt ' + (out ? 'out' : 'in')}>{out ? '−' : '+'}{won(Number(x.amount))}</b>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

/* ── 일정 · 할 일 ───────────────────────────── */
function PlanTab({ fam }: { fam: Family }) {
  const [mode, setMode] = useState<'events' | 'tasks'>('events')
  const [past, setPast] = useState(false)
  const [evs, setEvs] = useState<Ev[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')

  const load = useCallback(async () => {
    setState('load')
    const todayFrom = dayKey(new Date().toISOString()) + 'T00:00:00+09:00'
    let eq = supabase.from('events').select('*').eq('family_id', fam.id).is('deleted_at', null)
    eq = past ? eq.lt('starts_at', todayFrom).order('starts_at', { ascending: false }) : eq.gte('starts_at', todayFrom).order('starts_at')
    const [e, t] = await Promise.all([
      eq.limit(200),
      supabase.from('tasks').select('*').eq('family_id', fam.id).is('deleted_at', null).order('done_at', { ascending: true, nullsFirst: true }).order('due_at', { ascending: true, nullsFirst: false }).limit(300),
    ])
    if (e.error || t.error) { setState('fail'); return }
    setEvs((e.data ?? []) as Ev[]); setTasks((t.data ?? []) as Task[]); setState('ok')
  }, [fam.id, past])

  useEffect(() => { void load() }, [load])

  const open = tasks.filter(t => !t.done_at), done = tasks.filter(t => t.done_at)

  return (
    <div className="stack">
      <div className="seg" role="tablist" aria-label="일정 보기">
        <button role="tab" aria-selected={mode === 'events'} className={mode === 'events' ? 'on' : ''} onClick={() => setMode('events')}>일정</button>
        <button role="tab" aria-selected={mode === 'tasks'} className={mode === 'tasks' ? 'on' : ''} onClick={() => setMode('tasks')} data-testid="tasks-tab">할 일{state === 'ok' ? ` ${open.length}` : ''}</button>
      </div>
      {mode === 'events' && (
        <div className="chips">
          <button className={'pill' + (!past ? ' on' : '')} onClick={() => setPast(false)}>다가오는 일정</button>
          <button className={'pill' + (past ? ' on' : '')} onClick={() => setPast(true)} data-testid="past-events">지난 일정</button>
        </div>
      )}
      <section className="card">
        {state === 'load' ? <Skeleton /> : state === 'fail' ? <Failed retry={load} /> : mode === 'events' ? (
          evs.length === 0 ? <Empty title={past ? '지난 일정이 없습니다' : '다가오는 일정이 없습니다'} desc={past ? '' : '「지난 일정」에서 예전 일정을 볼 수 있습니다.'} /> : (
            groupByDay(evs, x => x.starts_at).map(([k, xs]) => (
              <div key={k} className="day">
                <h3 className="day-h">{dayLabel(xs[0].starts_at)}</h3>
                <ul className="list">{xs.map(x => (
                  <li key={x.id} className="row" data-testid="event-row">
                    <span className="kb tone-blue" aria-hidden="true">일</span>
                    <div className="row-main">
                      <div className="row-title">{x.title}<Private v={x.visibility} /></div>
                      {x.memo && <div className="row-note">{x.memo}</div>}
                    </div>
                    <time className="row-time">{x.all_day ? '하루 종일' : timeLabel(x.starts_at)}</time>
                  </li>
                ))}</ul>
              </div>
            ))
          )
        ) : tasks.length === 0 ? <Empty title="할 일이 없습니다" desc="옮겨 온 계획 할 일이 여기에 보입니다." /> : (
          <>
            <ul className="list">{open.map(t => <TaskRow key={t.id} t={t} />)}</ul>
            {done.length > 0 && (
              <details className="done">
                <summary>끝낸 일 {done.length}개</summary>
                <ul className="list">{done.map(t => <TaskRow key={t.id} t={t} />)}</ul>
              </details>
            )}
          </>
        )}
      </section>
    </div>
  )
}

function TaskRow({ t }: { t: Task }) {
  return (
    <li className={'row' + (t.done_at ? ' is-done' : '')} data-testid="task-row">
      <span className={'check' + (t.done_at ? ' on' : '')} aria-label={t.done_at ? '끝냄' : '남음'}>{t.done_at ? '✓' : ''}</span>
      <div className="row-main">
        <div className="row-title">{t.title}<Private v={t.visibility} /></div>
        {(t.memo || t.due_at) && <div className="row-sub">{[t.due_at ? dateShort(t.due_at) + '까지' : '', t.memo ?? ''].filter(Boolean).join(' · ')}</div>}
      </div>
    </li>
  )
}

/* ── 전체 틀 ────────────────────────────────── */
export default function Home({ session }: { session: Session }) {
  const [tab, setTab] = useState<Tab>('home')
  const [focus, setFocus] = useState('')
  const [fams, setFams] = useState<Family[]>([])
  const [fam, setFam] = useState<Family | null>(null)
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [name, setName] = useState('')
  const [state, setState] = useState<'load' | 'ok' | 'fail' | 'none'>('load')

  const boot = useCallback(async () => {
    setState('load')
    const [p, f] = await Promise.all([
      supabase.from('profiles').select('display_name,last_family_id').eq('id', session.user.id).maybeSingle(),
      supabase.from('families').select('id,name').order('created_at'),
    ])
    if (p.error || f.error) { setState('fail'); return }
    const list = (f.data ?? []) as Family[]
    setName(p.data?.display_name ?? '')
    setFams(list)
    if (!list.length) { setState('none'); return }
    const pick = list.find(x => x.id === p.data?.last_family_id) ?? list[0]
    setFam(pick)
    setState('ok')
  }, [session.user.id])

  useEffect(() => { void boot() }, [boot])

  useEffect(() => {
    if (!fam) return
    let alive = true
    void supabase.from('care_subjects').select('id,kind,name,species,birth').eq('family_id', fam.id).is('deleted_at', null).order('created_at')
      .then(({ data }) => { if (alive) setSubjects((data ?? []) as Subject[]) })
    return () => { alive = false }
  }, [fam])

  const go = (t: Tab, s?: string) => { setTab(t); if (s !== undefined) setFocus(s); window.scrollTo({ top: 0 }) }

  async function logout() { await supabase.auth.signOut() }

  return (
    <div className="app">
      <header className="top">
        <span className="logo sm" aria-hidden="true">家<span className="bar">|</span>LOG</span>
        <div className="top-mid">
          {fams.length > 1 ? (
            <select className="fam-pick" value={fam?.id ?? ''} onChange={e => { setFam(fams.find(x => x.id === e.target.value) ?? null); setFocus('') }} aria-label="가족 공간 고르기">
              {fams.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
            </select>
          ) : <b className="fam-name" data-testid="family-name">{fam?.name ?? ''}</b>}
        </div>
        <button className="ghost sm" onClick={logout} data-testid="logout">로그아웃</button>
      </header>

      <p className="notice" role="note">시험판입니다 · 지금은 옮겨 온 기록을 보기만 할 수 있습니다{name ? ` · ${name}님` : ''}</p>

      <main className="content">
        {state === 'load' && <Skeleton rows={5} />}
        {state === 'fail' && <Failed retry={boot} />}
        {state === 'none' && <Empty title="아직 가족 공간이 없습니다" desc="옮겨 온 기록이 없는 계정입니다. 문의: hello@galog.kr" />}
        {state === 'ok' && fam && (
          tab === 'home' ? <HomeTab fam={fam} subjects={subjects} go={go} />
            : tab === 'records' ? <RecordsTab fam={fam} subjects={subjects} focus={focus} setFocus={setFocus} />
              : tab === 'money' ? <MoneyTab fam={fam} />
                : <PlanTab fam={fam} />
        )}
      </main>

      <nav className="tabbar" aria-label="메뉴">
        {TABS.map(t => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} aria-current={tab === t.id ? 'page' : undefined} onClick={() => go(t.id)} data-testid={'tab-' + t.id}>
            <span className="dot" aria-hidden="true" />{t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
