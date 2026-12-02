import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFam, trashAnniv, canEdit, canWrite, errText, type Rec, type Anniv } from '../lib/data'
import { PhotoGrid } from '../ui/Photos'
import { dday } from '../lib/format'
import { todayKey, addDays, dayStart, dayEnd, dayLabel, fmtDate, toneOf, dayKey } from '../lib/format'
import { Skeleton, Empty, Chips, Failed } from '../ui/kit'
import { TitleTop, Tabs } from './Top'
import { RecRow } from './Daily'

type T = 'past' | 'photos' | 'anniv' | 'grow'

export default function Memory({ tab }: { tab: T }) {
  const c = useFam()
  return (
    <>
      <TitleTop title="추억">
        <Tabs value={tab} onChange={v => c.go('memory/' + v)} items={[{ v: 'past', label: '그날' }, { v: 'photos', label: '사진' }, { v: 'anniv', label: '기념일' }, { v: 'grow', label: '성장' }]} />
      </TitleTop>
      <main className="page">{tab === 'past' ? <Past /> : tab === 'photos' ? <Album /> : tab === 'anniv' ? <Annivs /> : <Grow />}</main>
    </>
  )
}

function backKey(w: string): string {
  const t = todayKey()
  if (w === 'week') return addDays(t, -7)
  const [y, m, d] = t.split('-').map(Number)
  const dt = w === 'year' ? new Date(Date.UTC(y - 1, m - 1, d)) : new Date(Date.UTC(y, m - 2, d))
  return dt.toISOString().slice(0, 10)
}

function Past() {
  const c = useFam()
  const [w, setW] = useState<'year' | 'month' | 'week'>('year')
  const [recs, setRecs] = useState<Rec[]>([])
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const k = backKey(w)
  const load = useCallback(async () => {
    setState('load')
    const { data, error } = await supabase.from('records').select('*').eq('family_id', c.fam.id).is('deleted_at', null).gte('at', dayStart(k)).lt('at', dayEnd(k)).order('at').limit(200)
    if (error) { setState('fail'); return }
    setRecs((data ?? []) as Rec[]); setState('ok')
  }, [c.fam.id, k])
  useEffect(() => { void load() }, [load, c.ver])
  const label = { year: '1년 전 오늘', month: '한 달 전 오늘', week: '일주일 전 오늘' }[w]
  const who = [...new Set(recs.map(r => c.subjects.find(s => s.id === r.subject_id)?.name).filter(Boolean))]

  return (
    <div className="stack">
      <section className="memo-hero" data-testid="past-hero">
        <div className="mh-k">{label}</div>
        <div className="mh-t">{fmtDate(dayStart(k), { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })}</div>
        <div className="mh-s">{state !== 'ok' ? '' : recs.length ? `${who.length ? who.join(' · ') + ' · ' : ''}기록 ${recs.length}건` : '이날은 기록이 없습니다'}</div>
      </section>
      <Chips label="언제" value={w} onChange={setW} items={[{ v: 'year', label: '1년 전 오늘' }, { v: 'month', label: '한 달 전 오늘' }, { v: 'week', label: '일주일 전 오늘' }]} />
      <section className="card">
        {state === 'load' ? <Skeleton /> : state === 'fail' ? <Failed retry={load} /> : recs.length === 0
          ? <Empty title="이날은 기록이 없습니다" desc="다른 날을 골라 보시길 바랍니다. 기록이 쌓이면 그날을 다시 보여 드립니다." />
          : <><div className="card-h"><b>{dayLabel(k)}</b><span>{recs.length}건</span></div><div className="logs">{recs.map(r => <RecRow key={r.id} r={r} />)}</div></>}
      </section>
      <p className="hint center-t">병원 · 건강 기록은 「나만」 · 「관리자만」으로 남긴 것이라면 볼 수 있는 사람에게만 보입니다.</p>
    </div>
  )
}

function Grow() {
  const c = useFam()
  const [sid, setSid] = useState(c.subjects[0]?.id ?? '')
  const s = c.subjects.find(x => x.id === sid)
  const metrics = s?.kind === 'child' ? [{ v: 'height', label: '키', unit: 'cm' }, { v: 'weight', label: '몸무게', unit: 'kg' }] : [{ v: 'weight', label: '몸무게', unit: 'kg' }]
  const [metric, setMetric] = useState('weight')
  const mdef = metrics.find(m => m.v === metric) ?? metrics[0]
  const [pts, setPts] = useState<{ at: string; v: number }[]>([])
  const [state, setState] = useState<'load' | 'ok' | 'fail'>('load')
  const load = useCallback(async () => {
    if (!sid) { setState('ok'); return }
    setState('load')
    const { data, error } = await supabase.from('records').select('at,value_num').eq('subject_id', sid).eq('kind', mdef.v).is('deleted_at', null).not('value_num', 'is', null).order('at').limit(500)
    if (error) { setState('fail'); return }
    setPts(((data ?? []) as { at: string; value_num: number }[]).map(x => ({ at: x.at, v: Number(x.value_num) }))); setState('ok')
  }, [sid, mdef.v])
  useEffect(() => { void load() }, [load, c.ver])

  if (!c.subjects.length) return <Empty title="돌봄 대상이 없습니다" desc="가족 화면에서 아이나 반려동물을 추가하면 성장 기록을 모아 보여 드립니다." />
  const tone = toneOf(c.subjects, sid)
  const W = 320, H = 140
  const vs = pts.map(p => p.v); const lo = Math.min(...vs), hi = Math.max(...vs); const span = hi - lo || 1
  const x0 = pts.length ? new Date(pts[0].at).getTime() : 0, x1 = pts.length ? new Date(pts[pts.length - 1].at).getTime() : 1
  const xy = pts.map(p => [10 + (W - 20) * ((new Date(p.at).getTime() - x0) / ((x1 - x0) || 1)), 16 + (H - 32) * (1 - (p.v - lo) / span)])
  const last = pts[pts.length - 1], first = pts[0]
  const diff = last && first ? Math.round((last.v - first.v) * 100) / 100 : 0

  return (
    <div className="stack">
      <Chips label="누구" value={sid} onChange={v => { setSid(v); setMetric('weight') }} items={c.subjects.map(x => ({ v: x.id, label: x.name }))} />
      {metrics.length > 1 && <Chips label="무엇" value={metric} onChange={setMetric} items={metrics.map(m => ({ v: m.v, label: m.label }))} />}
      <section className="card" data-testid="grow">
        <div className="card-h"><b>{s?.name} · {mdef.label}</b><span>{pts.length ? `${fmtDate(pts[0].at, { year: 'numeric', month: 'numeric' })}부터` : ''}</span></div>
        {state === 'load' ? <Skeleton rows={1} h={140} /> : state === 'fail' ? <Failed retry={load} /> : pts.length === 0 ? <Empty title={`${mdef.label} 기록이 없습니다`} desc={`＋ 단추 → 돌봄 기록 → ${mdef.label}으로 남기면 여기에 그래프로 쌓입니다.`} /> : (<>
          <div className="big-num"><b>{last.v}</b><span>{mdef.unit}{pts.length > 1 ? ` · 처음보다 ${diff >= 0 ? '+' : ''}${diff}${mdef.unit}` : ''}</span></div>
          <svg className="line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${mdef.label} 변화 그래프`}>
            {pts.length > 1 && <polyline fill="none" stroke={tone.ring} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" points={xy.map(p => p.join(',')).join(' ')} />}
            {xy.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={i === xy.length - 1 ? 5 : 3} fill={i === xy.length - 1 ? tone.ring : '#fff'} stroke={tone.ring} strokeWidth="2" />)}
          </svg>
          <div className="tl-axis"><span>{fmtDate(first.at, { year: '2-digit', month: 'numeric', day: 'numeric' })}</span><span>{dayKey(last.at) === todayKey() ? '오늘' : fmtDate(last.at, { year: '2-digit', month: 'numeric', day: 'numeric' })}</span></div>
        </>)}
      </section>
    </div>
  )
}

/* ── 사진(앨범) ──────────────────────────────── */
function Album() {
  const c = useFam()
  const [rows, setRows] = useState<{ path: string; created_at: string }[] | null>(null)
  const load = useCallback(async () => {
    const { data } = await supabase.from('photos').select('path,created_at').eq('family_id', c.fam.id).is('deleted_at', null).order('created_at', { ascending: false }).limit(200)
    setRows((data ?? []) as { path: string; created_at: string }[])
  }, [c.fam.id])
  useEffect(() => { void load() }, [load, c.ver])
  if (rows === null) return <Skeleton rows={2} h={120} />
  if (!rows.length) return <Empty title="아직 사진이 없습니다" desc="돌봄 기록이나 가족 소식에 사진을 붙이면 여기에 모입니다." action={canWrite(c.role) ? <button className="btn-line" onClick={() => c.openAdd({ tab: 'post' })}>사진으로 소식 올리기</button> : undefined} />
  const months = new Map<string, string[]>()
  for (const r of rows) { const k = dayKey(r.created_at).slice(0, 7); months.set(k, [...(months.get(k) ?? []), r.path]) }
  return (
    <div className="stack" data-testid="album">
      {[...months.entries()].map(([k, ps]) => (
        <section key={k} className="card">
          <div className="card-h"><b>{Number(k.slice(0, 4))}년 {Number(k.slice(5))}월</b><span>{ps.length}장</span></div>
          <PhotoGrid paths={ps} />
        </section>
      ))}
    </div>
  )
}

/* ── 기념일 ──────────────────────────────────── */
function nextOf(a: Anniv): string {
  const t = todayKey()
  if (!a.yearly) return a.day
  const md = a.day.slice(5)
  const y = Number(t.slice(0, 4))
  const fix = (yy: number) => md === '02-29' && !(yy % 4 === 0 && (yy % 100 !== 0 || yy % 400 === 0)) ? `${yy}-02-28` : `${yy}-${md}`
  return fix(y) >= t ? fix(y) : fix(y + 1)
}
function Annivs() {
  const c = useFam()
  const [rows, setRows] = useState<Anniv[] | null>(null)
  const load = useCallback(async () => {
    const { data } = await supabase.from('anniversaries').select('*').eq('family_id', c.fam.id).is('deleted_at', null)
    setRows((data ?? []) as Anniv[])
  }, [c.fam.id])
  useEffect(() => { void load() }, [load, c.ver])
  if (rows === null) return <Skeleton rows={3} />
  const list = rows.map(a => ({ a, next: nextOf(a) })).sort((x, y) => x.next.localeCompare(y.next))
  const t = todayKey()
  return (
    <div className="stack">
      {canWrite(c.role) && <button className="btn-line" onClick={() => c.openAdd({ tab: 'anniv' })} data-testid="anniv-add">＋ 기념일 추가</button>}
      {list.length === 0 ? <Empty title="기념일이 없습니다" desc="생일 · 결혼기념일 · 처음 만난 날을 남기면 D-day 로 알려 드립니다." /> : (
        <section className="card" data-testid="annivs">
          {list.map(({ a, next }) => {
            const past = next < t
            const years = a.yearly ? Number(next.slice(0, 4)) - Number(a.day.slice(0, 4)) : 0
            return (
              <div key={a.id} className="anv" data-testid="anniv-row">
                <span className="anv-d"><b>{past ? '지남' : dday(next)}</b></span>
                <div className="anv-m"><b>{a.title}</b><small>{fmtDate(dayStart(next), { month: 'long', day: 'numeric', weekday: 'short' })}{a.yearly && years > 0 ? ` · ${years}주년` : ''}{a.subject_id ? ' · ' + (c.subjects.find(s => s.id === a.subject_id)?.name ?? '') : ''}{!a.yearly ? ' · 한 번' : ''}</small></div>
                {canEdit(c, a.created_by) && <AnvTrash id={a.id} />}
              </div>
            )
          })}
        </section>
      )}
      <p className="hint center-t">해마다 돌아오는 기념일은 지나면 다음 해 날짜로 저절로 넘어갑니다.</p>
    </div>
  )
}
function AnvTrash({ id }: { id: string }) {
  const c = useFam()
  const [sure, setSure] = useState(false)
  if (!sure) return <button className="x" aria-label="기념일 삭제" onClick={() => setSure(true)}>×</button>
  return <button className="x-sure" onClick={async () => { try { await trashAnniv(id); c.toast('휴지통으로 보냈습니다'); c.refresh() } catch (e) { c.toast(errText(e)) } }}>삭제</button>
}
