import { useEffect, useMemo, useState } from 'react'
import { Sheet, Chips, VisPick, IconTile } from '../ui/kit'
import { Icon, type IconName } from '../ui/Icon'
import { PhotoPicker } from '../ui/Photos'
import { uploadPhoto } from '../lib/photos'
import { KINDS, KINDS_FOR, kindLabel, toneOf, todayKey, addDays, weekdayOf, fromLocalInput, toLocalInput, OCCASION, won, dayStart } from '../lib/format'
import { useFam, addRecord, addEvent, addTask, addMoney, addCategory, addRepeatTask, addPost, addAnniv, errText, canWrite, type AddPreset, type Cat } from '../lib/data'
import { supabase } from '../lib/supabase'

type Tab = 'care' | 'plan' | 'todo' | 'money' | 'post' | 'anniv'
const KINDS_MENU: { v: Tab; label: string; icon: IconName; bg: string; fg: string; desc: string }[] = [
  { v: 'care', label: '돌봄 기록', icon: 'heart', bg: '#E6F0EC', fg: '#2F6F5E', desc: '산책 · 식사 · 투약 · 몸무게' },
  { v: 'plan', label: '일정', icon: 'calendar', bg: '#E3ECF5', fg: '#2A4A6E', desc: '병원 · 모임 · 기념일' },
  { v: 'todo', label: '할 일', icon: 'todo', bg: '#F1EEE8', fg: '#5B616B', desc: '가족에게 나눠 맡기기' },
  { v: 'money', label: '가계부', icon: 'money', bg: '#FBEFE6', fg: '#B4562C', desc: '지출 · 수입 · 주고받은 돈' },
  { v: 'post', label: '가족 소식', icon: 'memory', bg: '#EEEAF4', fg: '#6A5891', desc: '사진 · 오늘 있었던 일' },
  { v: 'anniv', label: '기념일', icon: 'star', bg: '#FDF3DC', fg: '#9A7414', desc: '생일 · 기념일 · 해마다' },
]

export default function AddSheet({ preset, onClose }: { preset: AddPreset; onClose: () => void }) {
  const c = useFam()
  const [tab, setTab] = useState<Tab | null>(preset.tab ?? (preset.subjectId || preset.kind ? 'care' : null))
  const title = tab ? KINDS_MENU.find(k => k.v === tab)!.label : '무엇을 남길까요?'

  if (!canWrite(c.role)) {
    return (
      <Sheet title="기록 남기기" onClose={onClose}>
        <p className="hint">보기 전용 구성원은 기록을 남길 수 없습니다. 관리자에게 권한을 요청하시길 바랍니다.</p>
      </Sheet>
    )
  }

  return (
    <Sheet title={title} onClose={onClose} back={tab && !preset.tab && !preset.subjectId ? () => setTab(null) : undefined} testid="add-sheet">
      {!tab && (
        <div className="kind-grid">
          {KINDS_MENU.map(k => (
            <button key={k.v} className="kind-card" onClick={() => setTab(k.v)} data-testid={'add-' + k.v}>
              <IconTile name={k.icon} bg={k.bg} fg={k.fg} size={44} />
              <b>{k.label}</b><span>{k.desc}</span>
            </button>
          ))}
        </div>
      )}
      {tab === 'care' && <CareForm preset={preset} done={onClose} />}
      {tab === 'plan' && <PlanForm done={onClose} />}
      {tab === 'todo' && <TodoForm done={onClose} />}
      {tab === 'money' && <MoneyForm done={onClose} />}
      {tab === 'post' && <PostForm done={onClose} />}
      {tab === 'anniv' && <AnnivForm done={onClose} />}
    </Sheet>
  )
}

function useSave(done: () => void) {
  const c = useFam()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function run(fn: () => Promise<unknown>, msg = '저장했습니다') {
    if (busy) return
    setErr(''); setBusy(true)
    try { await fn(); c.toast(msg); c.refresh(); done() }
    catch (e) { setErr(errText(e)) }
    finally { setBusy(false) }
  }
  return { busy, err, setErr, run }
}

function WhenField({ value, onChange }: { value: string; onChange: (iso: string) => void }) {
  const [edit, setEdit] = useState(false)
  return (
    <div className="field-block">
      <span className="flabel">언제</span>
      {edit ? (
        <input className="input" type="datetime-local" value={toLocalInput(value)} onChange={e => e.target.value && onChange(fromLocalInput(e.target.value))} aria-label="날짜와 시간" />
      ) : (
        <button type="button" className="when" onClick={() => setEdit(true)}><Icon name="clock" size={16} />지금 <span>바꾸기 ›</span></button>
      )}
    </div>
  )
}

/* ── 돌봄 기록 ───────────────────────────────── */
function CareForm({ preset, done }: { preset: AddPreset; done: () => void }) {
  const c = useFam()
  const [sid, setSid] = useState<string>(preset.subjectId ?? c.subjects[0]?.id ?? '')
  const subject = c.subjects.find(s => s.id === sid)
  const kinds = KINDS_FOR[subject?.kind ?? 'none']
  const [kind, setKind] = useState<string>(preset.kind && kinds.includes(preset.kind) ? preset.kind : kinds[0])
  const def = KINDS[kind]
  const [num, setNum] = useState(preset.num ?? '')
  const [memo, setMemo] = useState('')
  const [at, setAt] = useState(preset.at ?? new Date().toISOString())
  const [vis, setVis] = useState('family')
  const [files, setFiles] = useState<File[]>([])
  const { busy, err, setErr, run } = useSave(done)

  useEffect(() => { if (!kinds.includes(kind)) setKind(kinds[0]) }, [sid]) // eslint-disable-line react-hooks/exhaustive-deps

  function save() {
    const v = num.trim() === '' ? null : Number(num)
    if (v != null && (!isFinite(v) || v < 0)) { setErr('숫자를 확인하시길 바랍니다.'); return }
    if (kind === 'memo' && !memo.trim()) { setErr('메모를 적으시길 바랍니다.'); return }
    void run(async () => {
      const r = await addRecord(c.fam.id, {
        subject_id: subject ? subject.id : null, kind, at,
        value_num: def.unit ? v : null, value_unit: def.unit && v != null ? def.unit : null,
        value_text: memo.trim() || null, visibility: vis,
      })
      for (const f of files) await uploadPhoto(c.fam.id, f, { record_id: r.id, subject_id: subject?.id }, vis)
    })
  }

  return (
    <div className="form" data-testid="care-form">
      <div className="who-row" role="radiogroup" aria-label="누구의 기록">
        {c.subjects.map(s => {
          const t = toneOf(c.subjects, s.id)
          return (
            <button key={s.id} role="radio" aria-checked={sid === s.id} className={'who' + (sid === s.id ? ' on' : '')} onClick={() => setSid(s.id)}>
              <span className="mark" style={{ background: t.bg, color: t.fg }}>{s.name.slice(0, 1)}</span>{s.name}
            </button>
          )
        })}
        <button role="radio" aria-checked={sid === ''} className={'who' + (sid === '' ? ' on' : '')} onClick={() => setSid('')}>
          <span className="mark" style={{ background: '#F1EEE8', color: '#5B616B' }}>나</span>나
        </button>
      </div>
      <Chips label="기록 종류" value={kind} onChange={v => { setKind(v); setNum('') }} testid="care-kind" items={kinds.map(k => ({ v: k, label: kindLabel(k) }))} />
      {def.unit && (
        <div className="field-block">
          <span className="flabel">{def.label}{def.unitLabel ? ` (${def.unitLabel})` : ''}</span>
          <div className="num-row">
            <input className="input big" type="number" inputMode="decimal" step={def.step ?? '1'} min="0" value={num} onChange={e => setNum(e.target.value)} placeholder="0" aria-label={def.label + ' 숫자'} data-testid="care-num" />
            {def.unitLabel && <span className="unit">{def.unitLabel}</span>}
          </div>
          {def.quick && <div className="chips">{def.quick.map(q => <button key={q} type="button" className={'chip-b' + (num === String(q) ? ' on' : '')} onClick={() => setNum(String(q))}>{q}{def.unitLabel}</button>)}</div>}
        </div>
      )}
      {kind === 'walk' && subject && !preset.num && (
        <button type="button" className="timer-start" onClick={() => { c.startWalk(subject.id); done() }} data-testid="walk-start">
          <Icon name="timer" size={18} />지금 산책 시작 <span>끝나면 시간이 저절로 채워집니다</span>
        </button>
      )}
      <label className="field-block">
        <span className="flabel">{kind === 'memo' ? '메모' : '메모 (선택)'}</span>
        <textarea className="input area" rows={2} maxLength={2000} value={memo} onChange={e => setMemo(e.target.value)} placeholder={kind === 'walk' ? '산책 중 특이사항' : '남길 말'} data-testid="care-memo" />
      </label>
      <PhotoPicker files={files} onChange={setFiles} />
      <WhenField value={at} onChange={setAt} />
      <VisPick value={vis} onChange={setVis} />
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn-primary" disabled={busy} onClick={save} data-testid="save">{busy ? (files.length ? '사진 올리는 중' : '저장하는 중') : '저장'}</button>
    </div>
  )
}

/* ── 일정 (+ 붙는 할 일) ────────────────────── */
type Att = { title: string; off: 'eve' | 'morning' | 'hour' }
const OFFS: { v: Att['off']; label: string }[] = [{ v: 'eve', label: '전날' }, { v: 'morning', label: '당일 아침' }, { v: 'hour', label: '1시간 전' }]

function PlanForm({ done }: { done: () => void }) {
  const c = useFam()
  const t0 = todayKey()
  const friday = addDays(t0, (4 - weekdayOf(t0) + 7) % 7 || 7)
  const [title, setTitle] = useState('')
  const [dayPick, setDayPick] = useState<'today' | 'tomorrow' | 'fri' | 'pick'>('today')
  const [date, setDate] = useState(t0)
  const [time, setTime] = useState('')
  const [who, setWho] = useState('')
  const [atts, setAtts] = useState<Att[]>([])
  const [draft, setDraft] = useState('')
  const [vis, setVis] = useState('family')
  const { busy, err, setErr, run } = useSave(done)

  const day = dayPick === 'today' ? t0 : dayPick === 'tomorrow' ? addDays(t0, 1) : dayPick === 'fri' ? friday : date

  function save() {
    if (!title.trim()) { setErr('일정 이름을 적으시길 바랍니다.'); return }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) { setErr('날짜를 고르시길 바랍니다.'); return }
    const allDay = !time
    const starts = allDay ? dayStart(day) : new Date(`${day}T${time}:00+09:00`).toISOString()
    void run(async () => {
      const ev = await addEvent(c.fam.id, { title: title.trim(), starts_at: starts, all_day: allDay, subject_id: who || null, memo: null, visibility: vis })
      for (const a of atts) {
        const due = a.off === 'eve' ? new Date(`${addDays(day, -1)}T20:00:00+09:00`).toISOString()
          : a.off === 'morning' ? new Date(`${day}T08:00:00+09:00`).toISOString()
            : new Date(new Date(starts).getTime() - 3600000).toISOString()
        await addTask(c.fam.id, { title: a.title, due_at: due, event_id: ev.id, anchor: a.off === 'morning' ? 'morning_of' : 'before', offset_minutes: a.off === 'eve' ? 1440 : a.off === 'hour' ? 60 : 0, visibility: vis })
      }
    })
  }

  return (
    <div className="form" data-testid="plan-form">
      <input className="input" placeholder="무슨 일정인가요?" value={title} maxLength={100} onChange={e => setTitle(e.target.value)} aria-label="일정 이름" data-testid="plan-title" />
      <div className="field-block">
        <span className="flabel">언제</span>
        <Chips label="날짜" value={dayPick} onChange={setDayPick} items={[{ v: 'today', label: '오늘' }, { v: 'tomorrow', label: '내일' }, { v: 'fri', label: '이번 주 금요일' }, { v: 'pick', label: '날짜 고르기' }]} />
        <div className="two">
          {dayPick === 'pick' && <label className="mini"><span>날짜</span><input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>}
          <label className="mini"><span>시간 (선택)</span><input className="input" type="time" value={time} onChange={e => setTime(e.target.value)} data-testid="plan-time" /></label>
        </div>
      </div>
      {c.subjects.length > 0 && (
        <div className="field-block">
          <span className="flabel">누구 일정인가요</span>
          <Chips label="누구 일정" value={who} onChange={setWho} items={[...c.subjects.map(s => ({ v: s.id, label: s.name })), { v: '', label: '온 가족' }]} />
        </div>
      )}
      <div className="attach">
        <div className="attach-h"><Icon name="link" size={16} /><b>이 일정에 할 일 붙이기 <small>(선택)</small></b><span>{atts.length}개</span></div>
        {atts.map((a, i) => (
          <div key={i} className="att">
            <div className="att-top"><b>{a.title}</b><button className="x" onClick={() => setAtts(atts.filter((_, j) => j !== i))} aria-label="빼기">×</button></div>
            <Chips label="언제 할까요" value={a.off} onChange={v => setAtts(atts.map((x, j) => j === i ? { ...x, off: v } : x))} items={OFFS} />
          </div>
        ))}
        <div className="att-add">
          <input className="input" placeholder="예: 진료 수첩 챙기기" value={draft} maxLength={100} onChange={e => setDraft(e.target.value)} aria-label="붙일 할 일" />
          <button className="btn-dark" onClick={() => { if (draft.trim()) { setAtts([...atts, { title: draft.trim(), off: 'morning' }]); setDraft('') } }}>붙이기</button>
        </div>
        <span className="hint">붙인 할 일은 가족 할 일 목록에도 함께 보입니다.</span>
      </div>
      <VisPick value={vis} onChange={setVis} />
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn-primary" disabled={busy} onClick={save} data-testid="save">{busy ? '저장하는 중' : '일정 저장'}</button>
    </div>
  )
}

/* ── 할 일 ───────────────────────────────────── */
function TodoForm({ done }: { done: () => void }) {
  const c = useFam()
  const t0 = todayKey()
  const [title, setTitle] = useState('')
  const [who, setWho] = useState('later')
  const [rep, setRep] = useState<'once' | 'daily' | 'weekly'>('once')
  const [days, setDays] = useState<number[]>([weekdayOf(t0) + 1])
  const [due, setDue] = useState<'today' | 'tomorrow' | 'week' | 'pick' | 'none'>('today')
  const [date, setDate] = useState(t0)
  const [vis, setVis] = useState('family')
  const { busy, err, setErr, run } = useSave(done)

  function dueIso(): string | null {
    const k = due === 'today' ? t0 : due === 'tomorrow' ? addDays(t0, 1) : due === 'week' ? addDays(t0, 6 - weekdayOf(t0)) : due === 'pick' ? date : null
    return k ? new Date(`${k}T21:00:00+09:00`).toISOString() : null
  }
  function save() {
    if (!title.trim()) { setErr('할 일을 적으시길 바랍니다.'); return }
    const as = who === 'later' ? [] : [who]
    if (rep === 'weekly' && !days.length) { setErr('요일을 하나 이상 고르시길 바랍니다.'); return }
    if (rep !== 'once') { void run(() => addRepeatTask(c.fam.id, { title: title.trim(), repeat_rule: rep === 'daily' ? 'daily' : 'weekly:' + [...days].sort().join(','), visibility: vis }, as)); return }
    void run(() => addTask(c.fam.id, { title: title.trim(), due_at: dueIso(), visibility: vis }, as))
  }
  return (
    <div className="form" data-testid="todo-form">
      <input className="input" placeholder="무엇을 해야 하나요?" value={title} maxLength={100} onChange={e => setTitle(e.target.value)} aria-label="할 일" data-testid="todo-title" />
      <div className="field-block">
        <span className="flabel">누가 할까요</span>
        <Chips label="누가" value={who} onChange={setWho} items={[...c.members.map(m => ({ v: m.user_id, label: m.user_id === c.uid ? '나' : m.name })), { v: 'later', label: '나중에 정하기' }]} />
      </div>
      <div className="field-block">
        <span className="flabel">얼마나 자주</span>
        <Chips label="반복" value={rep} onChange={setRep} testid="todo-rep" items={[{ v: 'once', label: '한 번' }, { v: 'daily', label: '매일' }, { v: 'weekly', label: '요일마다' }]} />
        {rep === 'weekly' && <div className="chips">{['월', '화', '수', '목', '금', '토', '일'].map((d, i) => <button key={d} type="button" className={'chip-b day' + (days.includes(i + 1) ? ' on' : '')} aria-pressed={days.includes(i + 1)} onClick={() => setDays(days.includes(i + 1) ? days.filter(x => x !== i + 1) : [...days, i + 1])}>{d}</button>)}</div>}
        {rep !== 'once' && <span className="hint">날마다 따로 체크합니다. 체크는 그날 하루만 남습니다.</span>}
      </div>
      {rep === 'once' && <div className="field-block">
        <span className="flabel">언제까지</span>
        <Chips label="기한" value={due} onChange={setDue} items={[{ v: 'today', label: '오늘까지' }, { v: 'tomorrow', label: '내일까지' }, { v: 'week', label: '이번 주까지' }, { v: 'pick', label: '날짜 고르기' }, { v: 'none', label: '기한 없음' }]} />
        {due === 'pick' && <input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="기한 날짜" />}
      </div>}
      <VisPick value={vis} onChange={setVis} />
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn-primary" disabled={busy} onClick={save} data-testid="save">{busy ? '저장하는 중' : '할 일 저장'}</button>
    </div>
  )
}

/* ── 가계부 ──────────────────────────────────── */
type IO = 'expense' | 'income' | 'gift_out' | 'gift_in'
const TINTS = ['#2F6F5E', '#E07A3F', '#8C7AAE', '#5B7FA6', '#C9A227']

function MoneyForm({ done }: { done: () => void }) {
  const c = useFam()
  const [io, setIo] = useState<IO>('expense')
  const [amt, setAmt] = useState('')
  const [memo, setMemo] = useState('')
  const [cats, setCats] = useState<Cat[]>([])
  const [cat, setCat] = useState('')
  const [recent, setRecent] = useState<string[]>([])
  const [catOpen, setCatOpen] = useState(false)
  const [catName, setCatName] = useState('')
  const [tint, setTint] = useState(TINTS[0])
  const [who, setWho] = useState('')
  const [occ, setOcc] = useState('wedding')
  const [day, setDay] = useState<'today' | 'yesterday' | 'pick'>('today')
  const [date, setDate] = useState(todayKey())
  const [vis, setVis] = useState('family')
  const { busy, err, setErr, run } = useSave(done)
  const gift = io === 'gift_out' || io === 'gift_in'
  const ckind = io === 'income' ? 'income' : 'expense'

  useEffect(() => {
    let alive = true
    void Promise.all([
      supabase.from('money_categories').select('id,name,kind,color').eq('family_id', c.fam.id).is('deleted_at', null).order('sort').order('name'),
      supabase.from('money_entries').select('memo').eq('family_id', c.fam.id).eq('created_by', c.uid).not('memo', 'is', null).order('at', { ascending: false }).limit(30),
    ]).then(([a, b]) => {
      if (!alive) return
      setCats((a.data ?? []) as Cat[])
      setRecent([...new Set(((b.data ?? []) as { memo: string }[]).map(x => x.memo.trim()).filter(Boolean))].slice(0, 4))
    })
    return () => { alive = false }
  }, [c.fam.id, c.uid])

  const shown = useMemo(() => cats.filter(x => x.kind === ckind), [cats, ckind])
  const n = Number(amt || '0')
  const key = (k: string) => setAmt(a => k === '⌫' ? a.slice(0, -1) : (a + k).replace(/^0+/, '').slice(0, 11))

  async function makeCat() {
    const name = catName.trim()
    if (!name) return
    try {
      const x = await addCategory(c.fam.id, c.uid, ckind, name, tint)
      setCats([...cats, x]); setCat(x.id); setCatOpen(false); setCatName('')
    } catch (e) { setErr(errText(e)) }
  }
  function save() {
    if (!(n > 0)) { setErr('금액을 입력하시길 바랍니다.'); return }
    const k = day === 'today' ? todayKey() : day === 'yesterday' ? addDays(todayKey(), -1) : date
    const at = k === todayKey() ? new Date().toISOString() : new Date(`${k}T12:00:00+09:00`).toISOString()
    void run(() => addMoney(c.fam.id, {
      kind: io, amount: n, category_id: gift ? null : (cat || null), memo: memo.trim() || null, at,
      counterpart: gift ? (who.trim() || null) : null, occasion: gift ? occ : null, visibility: vis,
    }))
  }

  return (
    <div className="form" data-testid="money-form">
      <Chips label="종류" value={io} onChange={v => { setIo(v); setCat('') }} testid="money-io" items={[{ v: 'expense', label: '지출' }, { v: 'income', label: '수입' }, { v: 'gift_out', label: '보낸 돈' }, { v: 'gift_in', label: '받은 돈' }]} />
      <div className="amount" aria-live="polite"><span>{io === 'income' ? '수입' : io === 'expense' ? '지출' : io === 'gift_out' ? '보낸 돈' : '받은 돈'}</span><b data-testid="amount">{n ? won(n) : '0원'}</b></div>
      <div className="keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '00', '0', '⌫'].map(k => (
          <button key={k} type="button" onClick={() => key(k)} aria-label={k === '⌫' ? '지우기' : k} data-testid={'key-' + k}>{k}</button>
        ))}
      </div>
      {gift ? (<>
        <input className="input" placeholder="상대 이름" value={who} maxLength={40} onChange={e => setWho(e.target.value)} aria-label="상대 이름" />
        <Chips label="행사" value={occ} onChange={setOcc} items={Object.entries(OCCASION).map(([v, label]) => ({ v, label }))} />
      </>) : (
        <div className="field-block">
          <span className="flabel">분류</span>
          <div className="chips">
            {shown.map(x => <button key={x.id} type="button" className={'chip-b' + (cat === x.id ? ' on' : '')} onClick={() => setCat(cat === x.id ? '' : x.id)}>
              <span className="dot" style={{ background: x.color ?? '#C9C3B8' }} />{x.name}</button>)}
            <button type="button" className="chip-b dashed" onClick={() => setCatOpen(!catOpen)} aria-label="분류 추가">＋ 추가</button>
          </div>
          {catOpen && (
            <div className="cat-new">
              <div className="att-add"><input className="input" placeholder="새 분류 이름" value={catName} maxLength={20} onChange={e => setCatName(e.target.value)} aria-label="새 분류 이름" /><button className="btn-dark" onClick={makeCat}>만들기</button></div>
              <div className="tints">{TINTS.map(t => <button key={t} type="button" aria-label="색 고르기" className={'tint' + (tint === t ? ' on' : '')} style={{ background: t }} onClick={() => setTint(t)} />)}</div>
            </div>
          )}
        </div>
      )}
      <div className="field-block">
        <input className="input" placeholder="내용 (선택)" value={memo} maxLength={500} onChange={e => setMemo(e.target.value)} aria-label="내용" />
        {recent.length > 0 && <div className="chips"><span className="flabel">최근</span>{recent.map(r => <button key={r} type="button" className="chip-b" onClick={() => setMemo(r)}>{r}</button>)}</div>}
      </div>
      <div className="field-block">
        <span className="flabel">날짜</span>
        <Chips label="날짜" value={day} onChange={setDay} items={[{ v: 'today', label: '오늘' }, { v: 'yesterday', label: '어제' }, { v: 'pick', label: '날짜 고르기' }]} />
        {day === 'pick' && <input className="input" type="date" value={date} onChange={e => setDate(e.target.value)} aria-label="날짜" />}
      </div>
      <VisPick value={vis} onChange={setVis} />
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn-primary" disabled={busy} onClick={save} data-testid="save">{busy ? '저장하는 중' : '가계부에 저장'}</button>
    </div>
  )
}

/* ── 가족 소식 ───────────────────────────────── */
function PostForm({ done }: { done: () => void }) {
  const c = useFam()
  const [body, setBody] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [vis, setVis] = useState('family')
  const { busy, err, setErr, run } = useSave(done)
  function save() {
    if (!body.trim()) { setErr('소식을 적으시길 바랍니다.'); return }
    void run(async () => {
      const p = await addPost(c.fam.id, body.trim(), vis)
      for (const f of files) await uploadPhoto(c.fam.id, f, { post_id: p.id }, vis)
    }, '소식을 올렸습니다')
  }
  return (
    <div className="form" data-testid="post-form">
      <textarea className="input area" rows={4} maxLength={2000} value={body} onChange={e => setBody(e.target.value)} placeholder="오늘 있었던 일을 가족에게 알려 주세요" aria-label="소식" data-testid="post-body" />
      <PhotoPicker files={files} onChange={setFiles} />
      <VisPick value={vis} onChange={setVis} />
      <span className="hint">함께 보는 사람에게 앱 안 알림이 갑니다.</span>
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn-primary" disabled={busy} onClick={save} data-testid="save">{busy ? (files.length ? '사진 올리는 중' : '올리는 중') : '소식 올리기'}</button>
    </div>
  )
}

/* ── 기념일 ──────────────────────────────────── */
function AnnivForm({ done }: { done: () => void }) {
  const c = useFam()
  const [title, setTitle] = useState('')
  const [day, setDay] = useState('')
  const [yearly, setYearly] = useState<'y' | 'n'>('y')
  const [who, setWho] = useState('')
  const [vis, setVis] = useState('family')
  const { busy, err, setErr, run } = useSave(done)
  function save() {
    if (!title.trim()) { setErr('기념일 이름을 적으시길 바랍니다.'); return }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) { setErr('날짜를 고르시길 바랍니다.'); return }
    void run(() => addAnniv(c.fam.id, { title: title.trim(), day, yearly: yearly === 'y', subject_id: who || null, visibility: vis }))
  }
  return (
    <div className="form" data-testid="anniv-form">
      <input className="input" placeholder="예: 결혼기념일 · 처음 만난 날" value={title} maxLength={60} onChange={e => setTitle(e.target.value)} aria-label="기념일 이름" data-testid="anniv-title" />
      <label className="field-block"><span className="flabel">날짜</span><input className="input" type="date" value={day} onChange={e => setDay(e.target.value)} data-testid="anniv-day" /></label>
      <Chips label="반복" value={yearly} onChange={setYearly} items={[{ v: 'y', label: '해마다' }, { v: 'n', label: '한 번' }]} />
      {c.subjects.length > 0 && <div className="field-block"><span className="flabel">누구의 기념일</span><Chips label="누구" value={who} onChange={setWho} items={[...c.subjects.map(s => ({ v: s.id, label: s.name })), { v: '', label: '온 가족' }]} /></div>}
      <VisPick value={vis} onChange={setVis} />
      {err && <p className="err" role="alert">{err}</p>}
      <button className="btn-primary" disabled={busy} onClick={save} data-testid="save">{busy ? '저장하는 중' : '기념일 저장'}</button>
    </div>
  )
}
