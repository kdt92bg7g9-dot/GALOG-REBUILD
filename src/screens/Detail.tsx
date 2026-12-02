import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { PhotoGrid } from '../ui/Photos'
import { Sheet, VisPick, IconTile } from '../ui/kit'
import { KINDS, kindLabel, kindIcon, valueText, recordSummary, dateFull, timeLabel, toLocalInput, fromLocalInput, VIS_LABEL, won, OCCASION, toneOf } from '../lib/format'
import { useFam, canEdit, updateRecord, trashRecord, updateMoney, trashMoney, errText, type Rec, type Money, type Cat } from '../lib/data'

function useAct(onClose: () => void) {
  const c = useFam()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function run(fn: () => Promise<unknown>, msg: string) {
    if (busy) return
    setBusy(true); setErr('')
    try { await fn(); c.toast(msg); c.refresh(); onClose() } catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }
  return { busy, err, setErr, run }
}

// 지우기는 두 번 눌러야 · 휴지통으로만(30일 보관)
function TrashButton({ onTrash, busy }: { onTrash: () => void; busy: boolean }) {
  const [sure, setSure] = useState(false)
  return sure
    ? <button className="btn-danger" disabled={busy} onClick={onTrash} data-testid="trash-confirm">휴지통으로 보내기</button>
    : <button className="btn-line" onClick={() => setSure(true)} data-testid="trash">삭제</button>
}

export function RecordSheet({ rec, onClose }: { rec: Rec; onClose: () => void }) {
  const c = useFam()
  const [edit, setEdit] = useState(false)
  const def = KINDS[rec.kind]
  const [num, setNum] = useState(rec.value_num == null ? '' : String(rec.value_num))
  const [memo, setMemo] = useState(rec.value_text ?? '')
  const [at, setAt] = useState(rec.at)
  const [vis, setVis] = useState(rec.visibility)
  const { busy, err, setErr, run } = useAct(onClose)
  const si = c.subjects.findIndex(s => s.id === rec.subject_id)
  const subject = si >= 0 ? c.subjects[si] : null
  const tone = toneOf(c.subjects, rec.subject_id)
  const author = c.members.find(m => m.user_id === rec.created_by)?.name ?? '예전 구성원'
  const mine = canEdit(c, rec.created_by)
  const val = valueText(rec)
  const sum = recordSummary(rec)
  const [paths, setPaths] = useState<string[]>([])
  useEffect(() => { void supabase.from('photos').select('path').eq('record_id', rec.id).is('deleted_at', null).order('created_at').then(({ data }) => setPaths(((data ?? []) as { path: string }[]).map(x => x.path))) }, [rec.id])

  function save() {
    const v = num.trim() === '' ? null : Number(num)
    if (v != null && (!isFinite(v) || v < 0)) { setErr('숫자를 확인하시길 바랍니다.'); return }
    void run(() => updateRecord(rec.id, {
      at, visibility: vis, value_text: memo.trim() || null,
      ...(def?.unit ? { value_num: v, value_unit: v != null ? def.unit : null } : {}),
    }), '고쳤습니다')
  }

  return (
    <Sheet label="기록 상세" onClose={onClose} testid="record-sheet">
      <div className="det-head">
        <IconTile name={kindIcon(rec.kind)} bg={tone.bg} fg={tone.fg} size={44} />
        <div className="det-title"><b>{kindLabel(rec.kind)}</b><span>{subject ? subject.name : '나'}{sum ? ' · ' + sum : ''}</span></div>
      </div>
      {!edit ? (<>
        {val && <b className="det-val" data-testid="det-val">{val}</b>}
        <div className="det-rows">
          <div><span>언제</span><b>{dateFull(rec.at)} {timeLabel(rec.at)}</b></div>
          <div><span>누가 남김</span><b>{rec.created_by === c.uid ? '나' : author}</b></div>
          <div><span>함께 보는 사람</span><b>{VIS_LABEL[rec.visibility] ?? rec.visibility}</b></div>
        </div>
        {rec.value_text && <div className="det-memo"><span>메모</span><p>{rec.value_text}</p></div>}
        <PhotoGrid paths={paths} />
        {err && <p className="err" role="alert">{err}</p>}
        {mine && (
          <div className="two-btn">
            <TrashButton busy={busy} onTrash={() => void run(() => trashRecord(rec.id), '휴지통으로 보냈습니다. 30일 동안 보관됩니다.')} />
            <button className="btn-dark" onClick={() => setEdit(true)} data-testid="edit">수정</button>
          </div>
        )}
      </>) : (
        <div className="form">
          {def?.unit && (
            <label className="field-block"><span className="flabel">{def.label} ({def.unitLabel})</span>
              <input className="input big" type="number" inputMode="decimal" step={def.step ?? '1'} min="0" value={num} onChange={e => setNum(e.target.value)} data-testid="edit-num" /></label>
          )}
          <label className="field-block"><span className="flabel">메모</span>
            <textarea className="input area" rows={3} maxLength={2000} value={memo} onChange={e => setMemo(e.target.value)} data-testid="edit-memo" /></label>
          <label className="field-block"><span className="flabel">언제</span>
            <input className="input" type="datetime-local" value={toLocalInput(at)} onChange={e => e.target.value && setAt(fromLocalInput(e.target.value))} /></label>
          <VisPick value={vis} onChange={setVis} />
          {err && <p className="err" role="alert">{err}</p>}
          <div className="two-btn">
            <button className="btn-line" onClick={() => setEdit(false)}>취소</button>
            <button className="btn-primary" disabled={busy} onClick={save} data-testid="edit-save">저장</button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

export function MoneySheet({ m, cats, onClose }: { m: Money; cats: Record<string, Cat>; onClose: () => void }) {
  const c = useFam()
  const [edit, setEdit] = useState(false)
  const [amt, setAmt] = useState(String(m.amount))
  const [memo, setMemo] = useState(m.memo ?? '')
  const [vis, setVis] = useState(m.visibility)
  const { busy, err, setErr, run } = useAct(onClose)
  const gift = m.kind === 'gift_out' || m.kind === 'gift_in'
  const title = gift ? `${m.counterpart || '이름 없음'}${m.occasion ? ' · ' + (OCCASION[m.occasion] ?? '') : ''}` : (m.category_id && cats[m.category_id]?.name) || (m.kind === 'income' ? '수입' : '지출')
  const kindName = { expense: '지출', income: '수입', gift_out: '보낸 돈', gift_in: '받은 돈' }[m.kind] ?? ''
  const author = m.created_by === c.uid ? '나' : c.members.find(x => x.user_id === m.created_by)?.name ?? '예전 구성원'

  function save() {
    const n = Number(amt)
    if (!(n > 0)) { setErr('금액을 확인하시길 바랍니다.'); return }
    void run(() => updateMoney(m.id, { amount: Math.round(n), memo: memo.trim() || null, visibility: vis }), '고쳤습니다')
  }
  return (
    <Sheet label="가계부 상세" onClose={onClose} testid="money-sheet">
      <div className="det-head">
        <span className="mark" style={{ width: 44, height: 44, background: m.kind === 'income' || m.kind === 'gift_in' ? '#E6F0EC' : '#FBEFE6', color: m.kind === 'income' || m.kind === 'gift_in' ? '#2F6F5E' : '#B4562C' }}>{title.slice(0, 1)}</span>
        <div className="det-title"><b>{title}</b><span>{kindName}</span></div>
      </div>
      {!edit ? (<>
        <b className="det-val">{won(Number(m.amount))}</b>
        <div className="det-rows">
          <div><span>언제</span><b>{dateFull(m.at)}</b></div>
          <div><span>누가 남김</span><b>{author}</b></div>
          <div><span>함께 보는 사람</span><b>{VIS_LABEL[m.visibility]}</b></div>
        </div>
        {m.memo && <div className="det-memo"><span>메모</span><p>{m.memo}</p></div>}
        {err && <p className="err" role="alert">{err}</p>}
        {canEdit(c, m.created_by) && (
          <div className="two-btn">
            <TrashButton busy={busy} onTrash={() => void run(() => trashMoney(m.id), '휴지통으로 보냈습니다. 30일 동안 보관됩니다.')} />
            <button className="btn-dark" onClick={() => setEdit(true)}>수정</button>
          </div>
        )}
      </>) : (
        <div className="form">
          <label className="field-block"><span className="flabel">금액 (원)</span><input className="input big" type="number" inputMode="numeric" min="1" value={amt} onChange={e => setAmt(e.target.value)} /></label>
          <label className="field-block"><span className="flabel">메모</span><input className="input" maxLength={500} value={memo} onChange={e => setMemo(e.target.value)} /></label>
          <VisPick value={vis} onChange={setVis} />
          {err && <p className="err" role="alert">{err}</p>}
          <div className="two-btn"><button className="btn-line" onClick={() => setEdit(false)}>취소</button><button className="btn-primary" disabled={busy} onClick={save}>저장</button></div>
        </div>
      )}
    </Sheet>
  )
}
