import { useState, type ReactNode } from 'react'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/kit'
import { useFam, createFamily, errText } from '../lib/data'

// 오른쪽 위 MY 동그라미(시안: 보라 · 내 이름 첫 글자)
export function MyDot() {
  const c = useFam()
  return <a href="#/my" className="mydot" aria-label="MY · 내 정보" data-testid="mydot">{(c.myName || '나').slice(0, 1)}</a>
}

// 홈 머리줄: 가족 공간 이름 ⌄ (누르면 공간 바꾸기 · 초대 · 새 공간)
export function HomeTop() {
  const c = useFam()
  const [open, setOpen] = useState(false)
  const [mk, setMk] = useState(false)
  return (
    <>
      <header className="top">
        <button className="fam-switch" onClick={() => setOpen(!open)} aria-expanded={open} data-testid="family-name">
          <span>{c.fam.name}</span><Icon name="chevDown" size={16} stroke={2.4} />
        </button>
        <MyDot />
      </header>
      {open && (
        <div className="sp-menu" data-testid="family-menu">
          {c.families.map(f => (
            <button key={f.id} className={'sp-row' + (f.id === c.fam.id ? ' on' : '')} onClick={() => { setOpen(false); if (f.id !== c.fam.id) c.switchFamily(f.id) }}>
              <span className="sp-dot" /><b>{f.name}</b>{f.id === c.fam.id && <small>{c.members.length}명</small>}
            </button>
          ))}
          <a className="sp-link green" href="#/family" onClick={() => setOpen(false)}>＋ 구성원 초대</a>
          <button className="sp-link" onClick={() => { setOpen(false); setMk(true) }}>＋ 새 가족 공간</button>
        </div>
      )}
      {mk && <NewFamilySheet onClose={() => setMk(false)} />}
    </>
  )
}

export function NewFamilySheet({ onClose }: { onClose: () => void }) {
  const c = useFam()
  const [name, setName] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function make() {
    if (!name.trim()) { setErr('공간 이름을 적으시길 바랍니다.'); return }
    setBusy(true); setErr('')
    try { const id = await createFamily(name.trim()); c.reloadFamily(); c.switchFamily(id); c.toast('새 가족 공간을 만들었습니다'); onClose() }
    catch (e) { setErr(errText(e)); setBusy(false) }
  }
  return (
    <Sheet title="새 가족 공간" onClose={onClose}>
      <div className="form">
        <input className="input" placeholder="공간 이름 (예: 본가)" value={name} maxLength={40} onChange={e => setName(e.target.value)} aria-label="공간 이름" />
        <span className="hint">가족 공간은 한 사람당 2개까지 만들거나 참여할 수 있습니다.</span>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn-primary" disabled={busy} onClick={make}>만들기</button>
      </div>
    </Sheet>
  )
}

// 다른 탭 머리줄: 큰 제목 + MY
export function TitleTop({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="top col">
      <div className="top-row"><h1>{title}</h1><MyDot /></div>
      {children}
    </header>
  )
}

// 탭 안 고르기(시안: 검은 알약)
export function Tabs<T extends string>({ items, value, onChange }: { items: { v: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="pilltabs" role="tablist">
      {items.map(it => <button key={it.v} role="tab" aria-selected={it.v === value} className={it.v === value ? 'on' : ''} onClick={() => onChange(it.v)} data-testid={'tab-' + it.v}>{it.label}</button>)}
    </div>
  )
}
