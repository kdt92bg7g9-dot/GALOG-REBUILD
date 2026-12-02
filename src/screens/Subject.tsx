import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFam, updateSubject, errText, canWrite, type Rec, type Ev, type Subject } from '../lib/data'
import { todayKey, addDays, dayStart, dayEnd, dayKey, KINDS, KINDS_FOR, kindLabel, toneOf, SUBJECT_KIND, ageText, valueText, dateShort, dday, fmtDate } from '../lib/format'
import { Icon } from '../ui/Icon'
import { IconTile, Sheet, Skeleton, Empty, Chips } from '../ui/kit'
import { RecRow } from './Daily'

// 오늘 값을 「지난 7일 하루 평균」과 견줘 고리로(목표를 대신 정하지 않음)
const RINGS: Record<string, { kind: string; label: string; mode: 'sum' | 'count' }[]> = {
  pet: [{ kind: 'walk', label: '산책', mode: 'sum' }, { kind: 'meal', label: '식사', mode: 'count' }, { kind: 'med', label: '투약', mode: 'count' }],
  child: [{ kind: 'meal', label: '식사', mode: 'count' }, { kind: 'sleep', label: '수면', mode: 'sum' }, { kind: 'diaper', label: '기저귀', mode: 'count' }],
  parent: [{ kind: 'meal', label: '식사', mode: 'count' }, { kind: 'med', label: '투약', mode: 'count' }, { kind: 'temp', label: '체온', mode: 'count' }],
}

export default function SubjectScreen({ id }: { id: string }) {
  const c = useFam()
  const si = c.subjects.findIndex(s => s.id === id)
  const s = si >= 0 ? c.subjects[si] : null
  const [recent, setRecent] = useState<Rec[] | null>(null)
  const [week, setWeek] = useState<Rec[]>([])
  const [health, setHealth] = useState<Rec[]>([])
  const [evs, setEvs] = useState<Ev[]>([])
  const [weights, setWeights] = useState<{ at: string; v: number }[]>([])
  const [edit, setEdit] = useState(false)
  const t0 = todayKey()

  const load = useCallback(async () => {
    if (!s) return
    const [r, w, h, e, wt] = await Promise.all([
      supabase.from('records').select('*').eq('subject_id', s.id).is('deleted_at', null).order('at', { ascending: false }).limit(8),
      supabase.from('records').select('*').eq('subject_id', s.id).is('deleted_at', null).gte('at', dayStart(addDays(t0, -7))).lt('at', dayEnd(t0)),
      supabase.from('records').select('*').eq('subject_id', s.id).in('kind', ['visit', 'vax']).is('deleted_at', null).order('at', { ascending: false }).limit(4),
      supabase.from('events').select('*').eq('subject_id', s.id).is('deleted_at', null).gte('starts_at', dayStart(t0)).order('starts_at').limit(2),
      supabase.from('records').select('at,value_num').eq('subject_id', s.id).eq('kind', 'weight').is('deleted_at', null).not('value_num', 'is', null).gte('at', dayStart(addDays(t0, -183))).order('at'),
    ])
    setRecent((r.data ?? []) as Rec[]); setWeek((w.data ?? []) as Rec[]); setHealth((h.data ?? []) as Rec[]); setEvs((e.data ?? []) as Ev[])
    setWeights(((wt.data ?? []) as { at: string; value_num: number }[]).map(x => ({ at: x.at, v: Number(x.value_num) })))
  }, [s, t0])
  useEffect(() => { void load() }, [load, c.ver])

  if (!s) return (
    <main className="page"><a href="#/family" className="back-a"><Icon name="back" size={16} stroke={2.4} />가족</a>
      <Empty title="찾을 수 없는 돌봄 대상입니다" desc="지워졌거나 다른 가족 공간의 대상일 수 있습니다." /></main>
  )

  const tone = toneOf(c.subjects, s.id)
  const lastW = weights[weights.length - 1]
  const rings = (RINGS[s.kind] ?? RINGS.pet).map(r => {
    const of = (k: string) => week.filter(x => x.kind === r.kind && dayKey(x.at) === k)
    const val = (xs: Rec[]) => r.mode === 'sum' ? xs.reduce((a, x) => a + Number(x.value_num ?? 0), 0) : xs.length
    const today = val(of(t0))
    const avg = Array.from({ length: 7 }, (_, i) => val(of(addDays(t0, -(i + 1))))).reduce((a, x) => a + x, 0) / 7
    const unit = r.mode === 'sum' ? (KINDS[r.kind]?.unitLabel ?? '') : '번'
    return { ...r, text: r.mode === 'sum' && KINDS[r.kind]?.unit === 'min' ? valueText({ kind: r.kind, value_num: today, value_unit: 'min', value_text: null, meta: null }) || '0분' : today + unit, p: avg > 0 ? Math.min(1, today / avg) : today > 0 ? 1 : 0, sub: avg > 0 ? `평소 ${r.mode === 'sum' ? Math.round(avg) + unit : (Math.round(avg * 10) / 10) + unit}` : '평소 기록 없음' }
  })
  const C = 2 * Math.PI * 22
  const W = 300, H = 70
  const wv = weights.map(x => x.v); const lo = Math.min(...wv), hi = Math.max(...wv)
  const wpts = weights.map((x, i) => [10 + (W - 20) * (weights.length > 1 ? i / (weights.length - 1) : 0.5), 10 + (H - 20) * (1 - (x.v - lo) / ((hi - lo) || 1))])

  return (
    <main className="page">
      <section className="sub-head" style={{ background: tone.bg }}>
        <div className="sub-nav">
          <a href="#/family" className="back-a" data-testid="back"><Icon name="back" size={16} stroke={2.4} />가족</a>
          {canWrite(c.role) && <button className="round" onClick={() => setEdit(true)} aria-label={`${s.name} 프로필 수정`} data-testid="subject-edit"><Icon name="edit" size={16} /></button>}
        </div>
        <div className="sub-id">
          <span className="sub-photo" style={{ color: tone.fg }}><Icon name={s.kind === 'pet' ? 'paw' : 'kid'} size={34} stroke={1.6} /></span>
          <div><b data-testid="subject-title">{s.name}</b><small>{[SUBJECT_KIND[s.kind], ageText(s.birth), lastW ? lastW.v + 'kg' : ''].filter(Boolean).join(' · ')}</small>
            <small>함께 돌보는 사람 {c.members.length}명</small></div>
        </div>
        <div className="sub-rings">
          {rings.map(r => (
            <div key={r.kind} className="sring">
              <svg width="56" height="56" viewBox="0 0 56 56" role="img" aria-label={`오늘 ${r.label} ${r.text}`}><circle cx="28" cy="28" r="22" fill="none" stroke="rgba(255,255,255,0.8)" strokeWidth="6" /><circle cx="28" cy="28" r="22" fill="none" stroke={tone.ring} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(C * r.p).toFixed(1)} 200`} transform="rotate(-90 28 28)" /><text x="28" y="32" textAnchor="middle" fontSize="11" fontWeight="800" fill={tone.fg} fontFamily="inherit">{r.text.length > 6 ? r.text.slice(0, 6) : r.text}</text></svg>
              <b>{r.label}</b><small>{r.sub}</small>
            </div>
          ))}
        </div>
      </section>

      {canWrite(c.role) && (
        <section className="card">
          <b className="card-t">바로 기록</b>
          <div className="quick-grid">
            {KINDS_FOR[s.kind].map((k, i) => (
              <button key={k} className="quick" onClick={() => c.openAdd({ tab: 'care', subjectId: s.id, kind: k })} data-testid={'quick-' + k}>
                <IconTile name={KINDS[k].icon} bg={i < 4 ? tone.bg : '#F1EEE8'} fg={i < 4 ? tone.fg : '#5B616B'} size={40} />{kindLabel(k)}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-h"><b>건강 수첩</b><span>병원 · 접종 · 다가오는 일정</span></div>
        {evs.map(e => (
          <div key={e.id} className="hrow next-h"><span className="bar" /><div><b>{e.title}</b><small>{fmtDate(e.starts_at, { month: 'long', day: 'numeric', weekday: 'short' })}</small></div><b className="dd">{dday(dayKey(e.starts_at))}</b></div>
        ))}
        {health.map(h => <div key={h.id} className="hrow"><span className="dotc" /><span>{kindLabel(h.kind)}{h.value_text ? ' · ' + h.value_text.split('\n')[0].slice(0, 20) : ''}</span><small>{dateShort(h.at)}{h.value_num ? ' · ' + valueText(h) : ''}</small></div>)}
        {!evs.length && !health.length && <p className="hint">병원 · 접종 기록이 없습니다. 「바로 기록 → 병원」으로 남길 수 있습니다.</p>}
      </section>

      <section className="card">
        <div className="card-h"><b>몸무게</b><a href="#/memory/grow" className="link">최근 6개월 · 자세히 ›</a></div>
        {weights.length === 0 ? <p className="hint">몸무게 기록이 없습니다.</p> : (
          <svg className="line" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="최근 6개월 몸무게">
            {wpts.length > 1 && <polyline fill="none" stroke={tone.ring} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" points={wpts.map(p => p.join(',')).join(' ')} />}
            {wpts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3.5" fill="#fff" stroke={tone.ring} strokeWidth="2" />)}
          </svg>
        )}
      </section>

      <section className="card">
        <div className="card-h"><b>최근 기록</b><a href="#/daily/log" className="link">전체 ›</a></div>
        {recent === null ? <Skeleton /> : recent.length === 0 ? <p className="hint">아직 기록이 없습니다.</p> : <div className="logs">{recent.map(r => <RecRow key={r.id} r={r} showWho={false} />)}</div>}
      </section>
      {edit && <EditSubject s={s} onClose={() => setEdit(false)} />}
    </main>
  )
}

function EditSubject({ s, onClose }: { s: Subject; onClose: () => void }) {
  const c = useFam()
  const [name, setName] = useState(s.name)
  const [birth, setBirth] = useState(s.birth ?? '')
  const [species, setSpecies] = useState(s.species ?? '')
  const [sex, setSex] = useState(s.sex ?? 'unknown')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!name.trim()) { setErr('이름을 적으시길 바랍니다.'); return }
    setBusy(true)
    try { await updateSubject(s.id, { name: name.trim(), birth: birth || null, species: species.trim() || null, sex }); c.refresh(); c.toast('프로필을 고쳤습니다'); onClose() }
    catch (e) { setErr(errText(e)); setBusy(false) }
  }
  return (
    <Sheet title={`${s.name} 프로필`} onClose={onClose}>
      <div className="form">
        <label className="field-block"><span className="flabel">이름</span><input className="input" value={name} maxLength={40} onChange={e => setName(e.target.value)} /></label>
        <label className="field-block"><span className="flabel">{s.kind === 'pet' ? '생일 또는 함께한 날' : '생일'}</span><input className="input" type="date" value={birth} onChange={e => setBirth(e.target.value)} /></label>
        {s.kind === 'pet' && <label className="field-block"><span className="flabel">품종 · 종류</span><input className="input" value={species} maxLength={40} onChange={e => setSpecies(e.target.value)} placeholder="예: 믹스견" /></label>}
        <div className="field-block"><span className="flabel">성별</span><Chips label="성별" value={sex} onChange={setSex} items={[{ v: 'female', label: s.kind === 'pet' ? '암컷' : '여아' }, { v: 'male', label: s.kind === 'pet' ? '수컷' : '남아' }, { v: 'unknown', label: '적지 않음' }]} /></div>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn-primary" disabled={busy} onClick={save}>저장</button>
      </div>
    </Sheet>
  )
}
