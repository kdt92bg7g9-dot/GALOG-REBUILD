import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFam, setTaskDone, setTaskDayDone, repeatsOn, repeatLabel, trashEvent, trashTask, canWrite, canEdit, errText, type Rec, type Ev, type Task, type Money, type Cat } from '../lib/data'
import { todayKey, addDays, dayStart, dayEnd, dayLabel, dayKey, hhmm, timeLabel, kindLabel, kindIcon, valueText, recordSummary, toneOf, monthRange, thisMonth, weekdayOf, WD, won, OCCASION, dateShort, fmtDate } from '../lib/format'
import { Icon } from '../ui/Icon'
import { IconTile, Skeleton, Failed, Empty, Seg, Sheet } from '../ui/kit'
import { TitleTop, Tabs } from './Top'
import { MoneySheet } from './Detail'

type T = 'log' | 'plan' | 'money'

export default function Daily({ tab }: { tab: T }) {
  const c = useFam()
  return (
    <>
      <TitleTop title="일상">
        <Tabs value={tab} onChange={v => c.go('daily/' + v)} items={[{ v: 'log', label: '기록' }, { v: 'plan', label: '일정' }, { v: 'money', label: '가계부' }]} />
      </TitleTop>
      <main className="page">
        {tab === 'log' && <LogTab />}
        {tab === 'plan' && <PlanTab />}
        {tab === 'money' && <MoneyTab />}
      </main>
    </>
  )
}

/* ── 기록 ─────────────────────────────────────── */
export function RecRow({ r, showWho = true }: { r: Rec; showWho?: boolean }) {
  const c = useFam()
  const si = c.subjects.findIndex(s => s.id === r.subject_id)
  const s = si >= 0 ? c.subjects[si] : null
  const tone = toneOf(c.subjects, r.subject_id)
  const author = r.created_by === c.uid ? '나' : c.members.find(m => m.user_id === r.created_by)?.name ?? ''
  const sum = recordSummary(r)
  return (
    <button className="log" onClick={() => c.openRecord(r)} data-testid="record-row">
      <span className="log-time">{hhmm(r.at)}</span>
      <IconTile name={kindIcon(r.kind)} bg={tone.bg} fg={tone.fg} size={36} />
      <span className="log-main">
        <b>{kindLabel(r.kind)}{r.visibility !== 'family' && <span className="vis">{r.visibility === 'private' ? '나만' : '관리자만'}</span>}</b>
        <small>{[showWho ? (s?.name ?? '') : '', author, sum].filter(Boolean).join(' · ')}{r.kind === 'memo' && r.value_text ? (sum ? ' · ' : '') + r.value_text.split('\n')[0] : ''}</small>
      </span>
      <b className="log-val">{valueText(r)}</b>
    </button>
  )
}

function LogTab() {
  const c = useFam()
  const [day, setDay] = useState(todayKey())
  const [recs, setRecs] = useState<Rec[]>([])
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const load = useCallback(async () => {
    setState('load')
    const { data, error } = await supabase.from('records').select('*').eq('family_id', c.fam.id).is('deleted_at', null)
      .gte('at', dayStart(day)).lt('at', dayEnd(day)).order('at', { ascending: false }).limit(300)
    if (error) { setState('fail'); return }
    setRecs((data ?? []) as Rec[]); setState('ok')
  }, [c.fam.id, day])
  useEffect(() => { void load() }, [load, c.ver])

  const isToday = day === todayKey()
  const pos = (iso: string) => { const [h, m] = hhmm(iso).split(':').map(Number); return ((h * 60 + m) / 1440) * 100 }
  const legend = c.subjects.filter(s => recs.some(r => r.subject_id === s.id))

  return (
    <div className="stack">
      <div className="daynav">
        <button className="round" onClick={() => setDay(addDays(day, -1))} aria-label="전날" data-testid="prev-day"><Icon name="back" size={18} stroke={2.4} /></button>
        <b>{dayLabel(day)}</b>
        <button className="round flip" onClick={() => setDay(addDays(day, 1))} disabled={isToday} aria-label="다음 날"><Icon name="back" size={18} stroke={2.4} /></button>
      </div>
      <section className="card">
        <div className="card-h"><b>{isToday ? '오늘 하루' : '그날 하루'}</b><span>기록 {recs.length}</span></div>
        <div className="timeline" aria-hidden="true">
          {recs.map(r => {
            const tone = r.subject_id ? toneOf(c.subjects, r.subject_id) : { ring: '#8C7AAE' }
            return <i key={r.id} style={{ left: pos(r.at) + '%', background: tone.ring }} />
          })}
        </div>
        <div className="tl-axis"><span>0시</span><span>6시</span><span>12시</span><span>18시</span><span>24시</span></div>
        {legend.length > 0 && <div className="legend">{legend.map(s => { return <span key={s.id}><i style={{ background: toneOf(c.subjects, s.id).ring }} />{s.name}</span> })}</div>}
      </section>
      <section className="card">
        {state === 'load' ? <Skeleton /> : state === 'fail' ? <Failed retry={load} /> : recs.length === 0
          ? <Empty title={isToday ? '오늘 기록이 아직 없습니다' : '이날 기록이 없습니다'} desc={isToday ? '아래 ＋ 단추로 첫 기록을 남겨 보시길 바랍니다.' : '‹ 단추로 다른 날을 볼 수 있습니다.'} />
          : <div className="logs">{recs.map(r => <RecRow key={r.id} r={r} />)}</div>}
      </section>
    </div>
  )
}

/* ── 일정 · 할 일 ───────────────────────────── */
function PlanTab() {
  const c = useFam()
  const [ym, setYm] = useState(thisMonth())
  const [evs, setEvs] = useState<Ev[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const [sel, setSel] = useState<Ev | null>(null)
  const r = monthRange(ym.y, ym.m)

  const load = useCallback(async () => {
    setState('load')
    const [e, t, a, ck] = await Promise.all([
      supabase.from('events').select('*').eq('family_id', c.fam.id).is('deleted_at', null).gte('starts_at', r.from).lt('starts_at', r.to).order('starts_at'),
      supabase.from('tasks').select('*').eq('family_id', c.fam.id).is('deleted_at', null).order('done_at', { ascending: true, nullsFirst: true }).order('due_at', { ascending: true, nullsFirst: false }).limit(300),
      supabase.from('task_assignments').select('task_id,user_id').eq('family_id', c.fam.id),
      supabase.from('task_checks').select('task_id,done_at').eq('family_id', c.fam.id).eq('day', todayKey()),
    ])
    if (e.error || t.error || a.error || ck.error) { setState('fail'); return }
    const checked = new Map(((ck.data ?? []) as { task_id: string; done_at: string }[]).map(x => [x.task_id, x.done_at]))
    const as: Record<string, string[]> = {}
    for (const x of (a.data ?? []) as { task_id: string; user_id: string }[]) (as[x.task_id] ??= []).push(x.user_id)
    setEvs((e.data ?? []) as Ev[]); setTasks(((t.data ?? []) as Task[]).map(x => ({ ...x, assignees: as[x.id] ?? [], ...(x.kind === 'repeat' ? { done_at: checked.get(x.id) ?? null } : {}) }))); setState('ok')
  }, [c.fam.id, r.from, r.to])
  useEffect(() => { void load() }, [load, c.ver])

  const step = (d: number) => setYm(({ y, m }) => { const t = m + d; return t < 1 ? { y: y - 1, m: 12 } : t > 12 ? { y: y + 1, m: 1 } : { y, m: t } })
  const lead = weekdayOf(r.first)
  const t0 = todayKey()
  const cells = Array.from({ length: Math.ceil((lead + r.days) / 7) * 7 }, (_, i) => { const n = i - lead + 1; return n >= 1 && n <= r.days ? n : 0 })
  const evDays = useMemo(() => { const m: Record<number, number> = {}; for (const e of evs) { const n = Number(dayKey(e.starts_at).slice(8)); m[n] = (m[n] ?? 0) + 1 } return m }, [evs])
  const reps = tasks.filter(t => t.kind === 'repeat')
  const once = tasks.filter(t => t.kind !== 'repeat')
  const open = once.filter(t => !t.done_at), done = once.filter(t => t.done_at)

  async function toggle(t: Task) {
    if (!canWrite(c.role)) { c.toast('보기 전용 구성원은 체크할 수 없습니다'); return }
    setTasks(ts => ts.map(x => x.id === t.id ? { ...x, done_at: x.done_at ? null : new Date().toISOString() } : x))
    try { if (t.kind === 'repeat') await setTaskDayDone(t.id, todayKey(), !t.done_at); else await setTaskDone(t.id, !t.done_at); c.refresh() } catch (e) { c.toast(errText(e)); void load() }
  }

  return (
    <div className="stack">
      <section className="card">
        <div className="card-h">
          <button className="round" onClick={() => step(-1)} aria-label="지난달"><Icon name="back" size={18} stroke={2.4} /></button>
          <b>{r.label}</b>
          <button className="round flip" onClick={() => step(1)} aria-label="다음 달"><Icon name="back" size={18} stroke={2.4} /></button>
        </div>
        <div className="cal-w">{WD.map(w => <span key={w}>{w}</span>)}</div>
        <div className="cal">
          {cells.map((n, i) => {
            const k = n ? `${r.first.slice(0, 8)}${String(n).padStart(2, '0')}` : ''
            return <div key={i} className={'cal-d' + (k === t0 ? ' today' : '') + (i % 7 === 6 ? ' sun' : '')}><span>{n || ''}</span>{n > 0 && evDays[n] ? <i /> : null}</div>
          })}
        </div>
      </section>

      <section className="card">
        <div className="card-h"><b>{ym.m}월 일정</b><span>{evs.length}개</span></div>
        {state === 'load' ? <Skeleton /> : state === 'fail' ? <Failed retry={load} /> : evs.length === 0 ? <Empty title="이달 일정이 없습니다" desc="＋ 단추 → 일정으로 남길 수 있습니다." /> : (
          <div className="ev-list">
            {evs.map(e => (
              <button key={e.id} className="ev" onClick={() => setSel(e)} data-testid="event-row">
                <span className="ev-d"><small>{fmtDate(e.starts_at, { weekday: 'short' })}</small><b>{Number(dayKey(e.starts_at).slice(8))}</b></span>
                <span className="ev-bar" style={{ background: dayKey(e.starts_at) < t0 ? '#C9C3B8' : '#2F6F5E' }} />
                <span className="ev-main"><b>{e.title}</b><small>{e.all_day ? '하루 종일' : timeLabel(e.starts_at)}{e.subject_id ? ' · ' + (c.subjects.find(s => s.id === e.subject_id)?.name ?? '') : ' · 온 가족'}</small></span>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="card" data-testid="tasks">
        <div className="card-h"><b>할 일</b><span>남은 {open.length}</span></div>
        {state !== 'ok' ? null : tasks.length === 0 ? <Empty title="할 일이 없습니다" desc="＋ 단추 → 할 일로 가족에게 나눠 맡길 수 있습니다." /> : (<>
          <div className="tasks">{open.map(t => <TaskRow key={t.id} t={t} toggle={toggle} />)}</div>
          {done.length > 0 && <details className="done"><summary>끝낸 일 {done.length}개</summary><div className="tasks">{done.map(t => <TaskRow key={t.id} t={t} toggle={toggle} />)}</div></details>}
        </>)}
      </section>
      {reps.length > 0 && (
        <section className="card" data-testid="repeat-tasks">
          <div className="card-h"><b>정기 할 일</b><span>오늘 {reps.filter(t => repeatsOn(t.repeat_rule ?? null, todayKey(), weekdayOf(todayKey())) && t.done_at).length}/{reps.filter(t => repeatsOn(t.repeat_rule ?? null, todayKey(), weekdayOf(todayKey()))).length}</span></div>
          <div className="tasks">{reps.map(t => <TaskRow key={t.id} t={t} toggle={toggle} today={repeatsOn(t.repeat_rule ?? null, todayKey(), weekdayOf(todayKey()))} />)}</div>
        </section>
      )}
      {sel && <EventSheet e={sel} tasks={tasks.filter(t => t.event_id === sel.id)} onClose={() => setSel(null)} />}
    </div>
  )
}

function TaskRow({ t, toggle, today = true }: { t: Task; toggle: (t: Task) => void; today?: boolean }) {
  const c = useFam()
  const who = (t.assignees ?? []).map(u => u === c.uid ? '나' : c.members.find(m => m.user_id === u)?.name ?? '').filter(Boolean)
  const late = t.due_at && !t.done_at && dayKey(t.due_at) < todayKey()
  return (
    <div className={'task' + (t.done_at ? ' is-done' : '')} data-testid="task-row">
      <button className={'tcheck2' + (t.done_at ? ' on' : '')} disabled={!today} onClick={() => toggle(t)} aria-label={t.done_at ? t.title + ' 끝냄 취소' : t.title + ' 끝냄'} aria-pressed={!!t.done_at}><Icon name="check" size={13} stroke={3.5} /></button>
      <div className="task-main">
        <b>{t.title}</b>
        <small>{[t.kind === 'repeat' ? repeatLabel(t.repeat_rule ?? null) + (today ? '' : ' · 오늘은 쉬는 날') : '', t.due_at ? dateShort(t.due_at) + '까지' : '', who.length ? who.join(' · ') : '', t.event_id ? '일정에 붙음' : ''].filter(Boolean).join(' · ')}{late && <span className="late-t"> · 지남</span>}</small>
      </div>
      {canEdit(c, t.created_by) && <TaskTrash id={t.id} />}
    </div>
  )
}

function TaskTrash({ id }: { id: string }) {
  const c = useFam()
  const [sure, setSure] = useState(false)
  if (!sure) return <button className="x" onClick={() => setSure(true)} aria-label="할 일 삭제">×</button>
  return <button className="x-sure" onClick={async () => { try { await trashTask(id); c.toast('휴지통으로 보냈습니다'); c.refresh() } catch (e) { c.toast(errText(e)) } }}>삭제</button>
}

function EventSheet({ e, tasks, onClose }: { e: Ev; tasks: Task[]; onClose: () => void }) {
  const c = useFam()
  const [sure, setSure] = useState(false)
  return (
    <Sheet title={e.title} onClose={onClose} testid="event-sheet">
      <div className="det-rows">
        <div><span>언제</span><b>{fmtDate(e.starts_at, { month: 'long', day: 'numeric', weekday: 'short' })} {e.all_day ? '하루 종일' : timeLabel(e.starts_at)}</b></div>
        <div><span>누구</span><b>{e.subject_id ? c.subjects.find(s => s.id === e.subject_id)?.name : '온 가족'}</b></div>
      </div>
      {e.memo && <div className="det-memo"><span>메모</span><p>{e.memo}</p></div>}
      {tasks.length > 0 && <div className="det-memo"><span>붙은 할 일</span>{tasks.map(t => <p key={t.id}>{t.done_at ? '✓ ' : '· '}{t.title}{t.due_at ? ` (${dateShort(t.due_at)})` : ''}</p>)}</div>}
      {canEdit(c, e.created_by) && (sure
        ? <button className="btn-danger" onClick={async () => { try { await trashEvent(e.id); c.toast('휴지통으로 보냈습니다'); c.refresh(); onClose() } catch (er) { c.toast(errText(er)) } }}>휴지통으로 보내기</button>
        : <button className="btn-line" onClick={() => setSure(true)}>일정 삭제</button>)}
    </Sheet>
  )
}

/* ── 가계부 ──────────────────────────────────── */
const PIE = ['#2F6F5E', '#8FB8A8', '#E07A3F', '#C9C3B8', '#8C7AAE']

function MoneyTab() {
  const c = useFam()
  const [ym, setYm] = useState(thisMonth())
  const [mode, setMode] = useState<'book' | 'gift'>('book')
  const [items, setItems] = useState<Money[]>([])
  const [year, setYear] = useState<number[]>([])
  const [cats, setCats] = useState<Record<string, Cat>>({})
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const [sel, setSel] = useState<Money | null>(null)
  const r = monthRange(ym.y, ym.m)

  const load = useCallback(async () => {
    setState('load')
    const kinds = mode === 'book' ? ['expense', 'income'] : ['gift_out', 'gift_in']
    let q = supabase.from('money_entries').select('*').eq('family_id', c.fam.id).is('deleted_at', null).in('kind', kinds)
    if (mode === 'book') q = q.gte('at', r.from).lt('at', r.to)
    const [m, ct, yr] = await Promise.all([
      q.order('at', { ascending: false }).limit(1000),
      supabase.from('money_categories').select('id,name,kind,color').eq('family_id', c.fam.id),
      supabase.from('money_entries').select('amount,at').eq('family_id', c.fam.id).is('deleted_at', null).eq('kind', 'expense').gte('at', `${ym.y}-01-01T00:00:00+09:00`).lt('at', `${ym.y + 1}-01-01T00:00:00+09:00`),
    ])
    if (m.error || ct.error || yr.error) { setState('fail'); return }
    setItems((m.data ?? []) as Money[])
    setCats(Object.fromEntries(((ct.data ?? []) as Cat[]).map(x => [x.id, x])))
    const ys = Array(12).fill(0) as number[]
    for (const x of (yr.data ?? []) as { amount: number; at: string }[]) ys[Number(dayKey(x.at).slice(5, 7)) - 1] += Number(x.amount)
    setYear(ys); setState('ok')
  }, [c.fam.id, mode, r.from, r.to, ym.y])
  useEffect(() => { void load() }, [load, c.ver])

  const step = (d: number) => setYm(({ y, m }) => { const t = m + d; return t < 1 ? { y: y - 1, m: 12 } : t > 12 ? { y: y + 1, m: 1 } : { y, m: t } })
  const out = items.filter(x => x.kind === 'expense' || x.kind === 'gift_out').reduce((a, x) => a + Number(x.amount), 0)
  const inn = items.filter(x => x.kind === 'income' || x.kind === 'gift_in').reduce((a, x) => a + Number(x.amount), 0)
  const byCat: Record<string, number> = {}
  for (const x of items) if (x.kind === 'expense') { const k = (x.category_id && cats[x.category_id]?.name) || '기타'; byCat[k] = (byCat[k] ?? 0) + Number(x.amount) }
  const shares = Object.entries(byCat).sort((a, b) => b[1] - a[1])
  const pie = [...shares.slice(0, 4), ...(shares.length > 4 ? [['그 밖', shares.slice(4).reduce((a, x) => a + x[1], 0)] as [string, number]] : [])]
  const C = 2 * Math.PI * 52; let acc = 0
  const maxY = Math.max(1, ...year)
  const days = (() => { const m = new Map<string, Money[]>(); for (const x of items) { const k = dayKey(x.at); m.set(k, [...(m.get(k) ?? []), x]) } return [...m.entries()] })()

  return (
    <div className="stack">
      <Seg label="가계부 보기" value={mode} onChange={setMode} items={[{ v: 'book', label: '지출 · 수입' }, { v: 'gift', label: '주고받은 돈', testid: 'gift-tab' }]} />
      {mode === 'book' && (
        <div className="daynav">
          <button className="round" onClick={() => step(-1)} aria-label="지난달"><Icon name="back" size={18} stroke={2.4} /></button>
          <b>{r.label}</b>
          <button className="round flip" onClick={() => step(1)} aria-label="다음 달"><Icon name="back" size={18} stroke={2.4} /></button>
        </div>
      )}
      {state === 'load' ? <Skeleton rows={3} h={90} /> : state === 'fail' ? <Failed retry={load} /> : (<>
        <section className="kpis2">
          <div><span>{mode === 'book' ? '지출' : '보낸 돈'}</span><b data-testid="sum-out">{won(out)}</b></div>
          <div><span>{mode === 'book' ? '수입' : '받은 돈'}</span><b className="in">{won(inn)}</b></div>
        </section>
        {mode === 'book' && out > 0 && (
          <section className="card donut-card">
            <svg width="124" height="124" viewBox="0 0 124 124" role="img" aria-label="분류별 지출 비중">
              <circle cx="62" cy="62" r="52" fill="none" stroke="#EFECE6" strokeWidth="16" />
              {pie.map(([n, v], i) => { const len = C * v / out; const el = <circle key={n} cx="62" cy="62" r="52" fill="none" stroke={PIE[i]} strokeWidth="16" strokeDasharray={`${Math.max(0, len - 3).toFixed(1)} ${C.toFixed(1)}`} strokeDashoffset={(-acc).toFixed(1)} transform="rotate(-90 62 62)" />; acc += len; return el })}
            </svg>
            <div className="donut-legend">{pie.map(([n, v], i) => <div key={n}><i style={{ background: PIE[i] }} /><span>{n}</span><b>{Math.round(v / out * 100)}%</b></div>)}</div>
          </section>
        )}
        {mode === 'book' && (
          <section className="card">
            <div className="card-h"><b>{ym.y} 한 해 지출</b><span>합계 {won(year.reduce((a, x) => a + x, 0))}</span></div>
            <div className="ybars" aria-hidden="true">{year.map((v, i) => <i key={i} style={{ height: Math.max(4, Math.round(v / maxY * 72)) + 'px', background: i + 1 === ym.m ? '#2F6F5E' : '#D6E5DF' }} />)}</div>
            <div className="tl-axis"><span>1월</span><span>6월</span><span>12월</span></div>
          </section>
        )}
        <section className="card">
          <div className="card-h"><b>{mode === 'book' ? `${ym.m}월 내역` : '주고받은 돈 전체'}</b><span>{items.length}건</span></div>
          {items.length === 0 ? <Empty title={mode === 'book' ? '이달 내역이 없습니다' : '주고받은 돈 기록이 없습니다'} desc="＋ 단추 → 가계부로 남길 수 있습니다." /> : (
            <div className="txs" data-testid="money-list">
              {days.map(([k, xs]) => (
                <div key={k}>
                  <span className="tx-day">{fmtDate(dayStart(k), { month: 'long', day: 'numeric', weekday: 'short' })}</span>
                  {xs.map(x => {
                    const minus = x.kind === 'expense' || x.kind === 'gift_out'
                    const cat = x.category_id ? cats[x.category_id] : undefined
                    const title = x.kind.startsWith('gift') ? `${x.counterpart || '이름 없음'}` : (x.memo || cat?.name || (x.kind === 'income' ? '수입' : '지출'))
                    const sub = x.kind.startsWith('gift') ? [x.occasion ? OCCASION[x.occasion] : '', x.kind === 'gift_out' ? '보냄' : '받음', x.memo ?? ''].filter(Boolean).join(' · ') : [cat?.name ?? '', x.created_by === c.uid ? '나' : c.members.find(m => m.user_id === x.created_by)?.name ?? ''].filter(Boolean).join(' · ')
                    return (
                      <button key={x.id} className="tx" onClick={() => setSel(x)} data-testid="money-row">
                        <span className="mark" style={{ width: 36, height: 36, background: minus ? '#FBEFE6' : '#E6F0EC', color: minus ? '#B4562C' : '#2F6F5E', fontSize: 13 }}>{(cat?.name || title).slice(0, 1)}</span>
                        <span className="log-main"><b>{title}{x.visibility !== 'family' && <span className="vis">{x.visibility === 'private' ? '나만' : '관리자만'}</span>}</b><small>{sub}</small></span>
                        <b className={'log-val' + (minus ? '' : ' in')}>{minus ? '' : '+'}{won(Number(x.amount))}</b>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          )}
        </section>
      </>)}
      {sel && <MoneySheet m={sel} cats={cats} onClose={() => setSel(null)} />}
    </div>
  )
}

