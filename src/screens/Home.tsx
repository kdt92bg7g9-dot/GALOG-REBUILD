import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFam, setTaskDone, setTaskDayDone, repeatsOn, addSubject, errText, canWrite, type Task, type Ev, type Money, type Cat } from '../lib/data'
import { todayKey, addDays, dayStart, dayEnd, weekdayOf, WD, dayKey, dday, fmtDate, timeLabel, won, monthRange, thisMonth, toneOf, SUBJECT_KIND } from '../lib/format'
import { Icon } from '../ui/Icon'
import { Ring, Sheet, Skeleton, Failed } from '../ui/kit'
import { HomeTop } from './Top'

type Data = {
  todos: Task[]
  todayBySubject: Record<string, number>
  weekEvents: Ev[]
  next: Ev | null
  month: Money[]
  cats: Record<string, Cat>
  weekRecs: string[]
  last: { walks: number; recs: number; doneP: number | null }
}

const PIE = ['#2F6F5E', '#E07A3F', '#8FB8A8', '#C9C3B8']

export default function Home() {
  const c = useFam()
  const [d, setD] = useState<Data | null>(null)
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const [newOpen, setNewOpen] = useState(false)
  const t0 = todayKey()
  const mon = addDays(t0, -weekdayOf(t0))
  const fid = c.fam.id

  const load = useCallback(async () => {
    try {
      const { y, m } = thisMonth(); const mr = monthRange(y, m)
      const lastMon = addDays(mon, -7)
      const [tk, recT, ev, nx, mo, ct, wr, lw, lt, rp, ck] = await Promise.all([
        supabase.from('tasks').select('*').eq('family_id', fid).eq('kind', 'once').is('deleted_at', null)
          // (기한 없음 또는 오늘까지) 그리고 (아직 안 함 또는 오늘 끝냄) — 값은 따옴표로 감쌈(PostgREST 규칙)
          .or(`and(or(due_at.is.null,due_at.lt."${new Date(dayEnd(t0)).toISOString()}"),or(done_at.is.null,done_at.gte."${new Date(dayStart(t0)).toISOString()}"))`)
          .order('due_at', { ascending: true, nullsFirst: false }).limit(6),
        supabase.from('records').select('subject_id').eq('family_id', fid).is('deleted_at', null).gte('at', dayStart(t0)).lt('at', dayEnd(t0)),
        supabase.from('events').select('*').eq('family_id', fid).is('deleted_at', null).gte('starts_at', dayStart(mon)).lt('starts_at', dayStart(addDays(mon, 7))),
        supabase.from('events').select('*').eq('family_id', fid).is('deleted_at', null).gte('starts_at', dayStart(t0)).order('starts_at').limit(1),
        supabase.from('money_entries').select('*').eq('family_id', fid).is('deleted_at', null).eq('kind', 'expense').gte('at', mr.from).lt('at', mr.to),
        supabase.from('money_categories').select('id,name,kind,color').eq('family_id', fid),
        supabase.from('records').select('at').eq('family_id', fid).is('deleted_at', null).gte('at', dayStart(mon)).lt('at', dayStart(addDays(mon, 7))),
        supabase.from('records').select('kind').eq('family_id', fid).is('deleted_at', null).gte('at', dayStart(lastMon)).lt('at', dayStart(mon)),
        supabase.from('tasks').select('done_at').eq('family_id', fid).is('deleted_at', null).gte('due_at', dayStart(lastMon)).lt('due_at', dayStart(mon)),
        supabase.from('tasks').select('*').eq('family_id', fid).eq('kind', 'repeat').is('deleted_at', null).order('created_at'),
        supabase.from('task_checks').select('task_id,done_at').eq('family_id', fid).eq('day', t0),
      ])
      for (const r of [tk, recT, ev, nx, mo, ct, wr, lw, lt, rp, ck]) if (r.error) throw r.error
      // 정기 할 일: 오늘 해당하는 것만, 오늘 체크한 것은 끝낸 것으로
      const checked = new Map(((ck.data ?? []) as { task_id: string; done_at: string }[]).map(x => [x.task_id, x.done_at]))
      const reps = ((rp.data ?? []) as Task[]).filter(t => repeatsOn(t.repeat_rule ?? null, t0, weekdayOf(t0))).map(t => ({ ...t, done_at: checked.get(t.id) ?? null }))
      const by: Record<string, number> = {}
      for (const r of (recT.data ?? []) as { subject_id: string | null }[]) if (r.subject_id) by[r.subject_id] = (by[r.subject_id] ?? 0) + 1
      const lwr = (lw.data ?? []) as { kind: string }[]
      const ltk = (lt.data ?? []) as { done_at: string | null }[]
      setD({
        todos: [...reps, ...(tk.data ?? []) as Task[]], todayBySubject: by, weekEvents: (ev.data ?? []) as Ev[], next: ((nx.data ?? []) as Ev[])[0] ?? null,
        month: (mo.data ?? []) as Money[], cats: Object.fromEntries(((ct.data ?? []) as Cat[]).map(x => [x.id, x])),
        weekRecs: ((wr.data ?? []) as { at: string }[]).map(x => dayKey(x.at)),
        last: { walks: lwr.filter(x => x.kind === 'walk').length, recs: lwr.length, doneP: ltk.length ? Math.round(ltk.filter(x => x.done_at).length / ltk.length * 100) : null },
      })
      setState('ok')
    } catch { setState('fail') }
  }, [fid, t0, mon])

  useEffect(() => { void load() }, [load, c.ver])

  async function toggle(t: Task) {
    if (!canWrite(c.role)) { c.toast('보기 전용 구성원은 체크할 수 없습니다'); return }
    // 화면을 먼저 바꾸고(빠르게), 실패하면 되돌림
    setD(x => x && { ...x, todos: x.todos.map(y => y.id === t.id ? { ...y, done_at: y.done_at ? null : new Date().toISOString() } : y) })
    try { if (t.kind === 'repeat') await setTaskDayDone(t.id, t0, !t.done_at); else await setTaskDone(t.id, !t.done_at) } catch (e) { c.toast(errText(e)); void load() }
  }

  const todos = d?.todos ?? []
  const doneN = todos.filter(t => t.done_at).length
  const allDone = todos.length > 0 && doneN === todos.length
  const C = 2 * Math.PI * 34
  const total = (d?.month ?? []).reduce((a, x) => a + Number(x.amount), 0)

  // 분류별 비중(위 3개 + 나머지)
  const byCat: Record<string, number> = {}
  for (const x of d?.month ?? []) { const k = (x.category_id && d?.cats[x.category_id]?.name) || '기타'; byCat[k] = (byCat[k] ?? 0) + Number(x.amount) }
  const shares = Object.entries(byCat).sort((a, b) => b[1] - a[1])
  const top = shares.slice(0, 3); const rest = shares.slice(3).reduce((a, x) => a + x[1], 0)
  const parts = [...top, ...(rest ? [['그 밖', rest] as [string, number]] : [])]
  const CC = 2 * Math.PI * 38
  let acc = 0

  const weekCount = WD.map((_, i) => (d?.weekRecs ?? []).filter(k => k === addDays(mon, i)).length)
  const maxW = Math.max(1, ...weekCount)

  return (
    <>
      <HomeTop />
      <main className="page">
        {state === 'fail' ? <Failed retry={load} /> : state === 'load' ? <Skeleton rows={4} h={120} /> : (<>
          <section className={'hero' + (allDone ? ' done' : '')} data-testid="hero">
            <div className="hero-top">
              <div className="hero-txt">
                <div className="hero-date">{fmtDate(dayStart(t0), { month: 'long', day: 'numeric', weekday: 'long' })}</div>
                {todos.length === 0 ? <div className="hero-big">오늘 할 일이<br />없습니다</div>
                  : allDone ? <><div className="hero-big rise">오늘 할 일을<br />모두 마쳤습니다</div><div className="hero-badge rise">오늘의 목표 달성</div></>
                    : <div className="hero-big">할 일<br />{todos.length - doneN}개 남았습니다</div>}
              </div>
              {todos.length > 0 && (
                <svg className={allDone ? 'pulse' : ''} width="84" height="84" viewBox="0 0 84 84" role="img" aria-label={`할 일 ${todos.length}개 중 ${doneN}개 완료`}>
                  <circle cx="42" cy="42" r="34" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="9" />
                  <circle cx="42" cy="42" r="34" fill="none" stroke="#fff" strokeWidth="9" strokeLinecap="round" strokeDasharray={`${(C * doneN / todos.length).toFixed(1)} 400`} transform="rotate(-90 42 42)" />
                  <text x="42" y="48" textAnchor="middle" fontSize="18" fontWeight="800" fill="#fff" fontFamily="inherit">{doneN}/{todos.length}</text>
                </svg>
              )}
            </div>
            <div className="hero-list">
              {todos.map(t => (
                <button key={t.id} className={'todo' + (t.done_at ? ' is-done' : '')} onClick={() => void toggle(t)} data-testid="todo" aria-pressed={!!t.done_at}>
                  <span className="tcheck"><Icon name="check" size={12} stroke={4} /></span>
                  <span className="ttxt">{t.title}</span>
                  {t.kind === 'repeat' && <small className="late">정기</small>}
                  {t.due_at && !t.done_at && dayKey(t.due_at) < t0 && <small className="late">지남</small>}
                </button>
              ))}
              {canWrite(c.role) && <button className="hero-add" onClick={() => c.openAdd({ tab: 'todo' })} data-testid="hero-add"><Icon name="plus" size={16} stroke={2.4} />할 일 추가</button>}
            </div>
          </section>

          <section className="care-row" aria-label="돌봄 대상">
            {c.subjects.map(s => {
              const tone = toneOf(c.subjects, s.id); const n = d?.todayBySubject[s.id] ?? 0
              return (
                <a key={s.id} href={'#/s/' + s.id} className="care-a" data-testid="subject">
                  <Ring p={Math.min(1, n / 4)} tone={tone} text={s.name} />
                  <b>{s.name}</b><small>{n ? `오늘 ${n}` : '오늘 기록 없음'}</small>
                </a>
              )
            })}
            {canWrite(c.role) && (
              <button className="care-a" onClick={() => setNewOpen(true)} aria-label="돌봄 대상 추가" data-testid="subject-add">
                <span className="care-plus"><Icon name="plus" size={24} stroke={2.2} /></span><b>추가</b><small>돌봄 대상</small>
              </button>
            )}
          </section>

          <a href="#/daily/plan" className="card week" data-testid="week">
            <div className="week-grid">
              {WD.map((w, i) => {
                const k = addDays(mon, i); const has = (d?.weekEvents ?? []).some(e => dayKey(e.starts_at) === k); const today = k === t0
                return <div key={w} className="wd"><span>{w}</span><b className={today ? 'today' : ''}>{Number(k.slice(8))}</b><i style={{ background: has ? (today ? '#E07A3F' : '#8FB8A8') : 'transparent' }} /></div>
              })}
            </div>
            {d?.next ? (
              <div className="next">
                <span className="bar" />
                <div><b>{d.next.title}</b><small>{fmtDate(d.next.starts_at, { weekday: 'short' })} {d.next.all_day ? '하루 종일' : timeLabel(d.next.starts_at)}</small></div>
                <b className="dd">{dday(dayKey(d.next.starts_at))}</b>
              </div>
            ) : <div className="next empty-next">다가오는 일정이 없습니다</div>}
          </a>

          <div className="grid2">
            <a href="#/daily/money" className="card tile" data-testid="money-tile">
              <svg width="96" height="96" viewBox="0 0 96 96" role="img" aria-label={`이번 달 지출 ${won(total)}`}>
                <circle cx="48" cy="48" r="38" fill="none" stroke="#EFECE6" strokeWidth="12" />
                {total > 0 && parts.map(([name, v], i) => {
                  const len = CC * v / total; const el = <circle key={name} cx="48" cy="48" r="38" fill="none" stroke={PIE[i]} strokeWidth="12" strokeDasharray={`${Math.max(0, len - 2).toFixed(1)} ${CC.toFixed(1)}`} strokeDashoffset={(-acc).toFixed(1)} transform="rotate(-90 48 48)" />
                  acc += len; return el
                })}
                <text x="48" y="54" textAnchor="middle" fontSize="15" fontWeight="800" fill="#1F2328" fontFamily="inherit">{top[0] ? Math.round(top[0][1] / total * 100) + '%' : '0'}</text>
              </svg>
              <span>{thisMonth().m}월 지출{top[0] ? ` · ${top[0][0]}` : ''}</span><b>{won(total)}</b>
            </a>
            <a href="#/daily/log" className="card tile" data-testid="week-tile">
              <div className="mini-bars" aria-hidden="true">
                {weekCount.map((n, i) => <div key={i}><i style={{ height: Math.max(4, Math.round(n / maxW * 64)) + 'px', background: addDays(mon, i) === t0 ? '#2F6F5E' : '#D6E5DF' }} /><span>{WD[i]}</span></div>)}
              </div>
              <span>이번 주 기록</span><b>{weekCount.reduce((a, x) => a + x, 0)}건</b>
            </a>
          </div>

          <div className="summary" data-testid="last-week">
            <span className="sum-ic"><Icon name="chart" size={20} /></span>
            <div><b>지난주 {c.fam.name} 요약</b><small>산책 {d?.last.walks ?? 0}번 · 기록 {d?.last.recs ?? 0}건{d?.last.doneP != null ? ` · 할 일 ${d.last.doneP}%` : ''}</small></div>
          </div>
        </>)}
      </main>
      {newOpen && <NewSubjectSheet onClose={() => setNewOpen(false)} />}
    </>
  )
}

export function NewSubjectSheet({ onClose }: { onClose: () => void }) {
  const c = useFam()
  const [kind, setKind] = useState<'child' | 'pet'>('pet')
  const [name, setName] = useState('')
  const [birth, setBirth] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const types = [
    { v: 'child' as const, label: '아이', icon: 'kid' as const, bg: '#E6F0EC', fg: '#2F6F5E', ph: '이름 (예: 하윤)', date: '생일' },
    { v: 'pet' as const, label: '반려동물', icon: 'paw' as const, bg: '#FBEFE6', fg: '#B4562C', ph: '이름 (예: 보리)', date: '생일 또는 함께한 날' },
  ]
  const t = types.find(x => x.v === kind)!
  async function save() {
    if (!name.trim()) { setErr('이름을 적으시길 바랍니다.'); return }
    setBusy(true); setErr('')
    try {
      const s = await addSubject(c.fam.id, c.uid, { kind, name: name.trim(), birth: birth || null })
      c.refresh(); c.toast(`${s.name}을(를) 추가했습니다`); onClose(); c.go('s/' + s.id)
    } catch (e) { setErr(errText(e)); setBusy(false) }
  }
  return (
    <Sheet title="누구를 함께 돌볼까요?" onClose={onClose} testid="subject-sheet">
      <div className="form">
        <div className="type-grid">
          {types.map(x => (
            <button key={x.v} className={'type-card' + (kind === x.v ? ' on' : '')} style={kind === x.v ? { background: x.bg, boxShadow: '0 0 0 2px ' + x.fg } : undefined} onClick={() => setKind(x.v)} aria-pressed={kind === x.v}>
              <span className="itile" style={{ background: '#fff', color: x.fg, width: 42, height: 42 }}><Icon name={x.icon} size={22} stroke={1.9} /></span>{x.label}
            </button>
          ))}
        </div>
        <label className="field-block"><span className="flabel">이름</span><input className="input" placeholder={t.ph} value={name} maxLength={40} onChange={e => setName(e.target.value)} data-testid="subject-name" /></label>
        <label className="field-block"><span className="flabel">{t.date} (선택)</span><input className="input" type="date" value={birth} onChange={e => setBirth(e.target.value)} /></label>
        <span className="hint">사진 · 몸무게 같은 나머지는 상세 화면에서 천천히 채우면 됩니다. {SUBJECT_KIND.parent}은 준비 중입니다.</span>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn-primary" disabled={busy} onClick={save} data-testid="subject-save">추가하고 바로 보기</button>
      </div>
    </Sheet>
  )
}
