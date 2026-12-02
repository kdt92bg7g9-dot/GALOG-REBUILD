import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { supabase } from '../lib/supabase'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/kit'
import { useFam, createFamily, errText, markAllRead, type Notif } from '../lib/data'
import { ago } from '../lib/format'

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
        <div className="top-r"><Bell /><MyDot /></div>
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

// 알림 종(시안: 머리줄 오른쪽) — 읽지 않은 수, 누르면 알림 목록
const NOTIF_TEXT: Record<string, string> = { post: '새 소식을 올렸습니다', comment: '소식에 댓글을 남겼습니다', task_assigned: '할 일을 맡겼습니다' }
export function Bell() {
  const c = useFam()
  const [items, setItems] = useState<Notif[]>([])
  const [open, setOpen] = useState(false)
  const load = useCallback(async () => {
    const { data } = await supabase.from('notifications').select('*').eq('family_id', c.fam.id).order('created_at', { ascending: false }).limit(50)
    setItems((data ?? []) as Notif[])
  }, [c.fam.id])
  useEffect(() => { void load() }, [load, c.ver])
  const unread = items.filter(n => !n.read_at)
  function openIt() {
    setOpen(true)
    const ids = unread.map(n => n.id)
    if (ids.length) void markAllRead(ids).then(() => setItems(xs => xs.map(x => ({ ...x, read_at: x.read_at ?? new Date().toISOString() }))))
  }
  const name = (u: string | null) => !u ? '예전 구성원' : u === c.uid ? '나' : c.members.find(m => m.user_id === u)?.name ?? '예전 구성원'
  return (
    <>
      <button className="bell" onClick={openIt} aria-label={`알림 ${unread.length}개`} data-testid="bell">
        <Icon name="bell" size={20} />{unread.length > 0 && <span className="bdg" data-testid="bell-count">{unread.length > 9 ? '9+' : unread.length}</span>}
      </button>
      {open && (
        <Sheet title="알림" onClose={() => setOpen(false)} testid="inbox">
          {items.length === 0 ? <p className="hint">새 알림이 없습니다. 가족이 소식을 올리거나 할 일을 맡기면 여기에 보입니다.</p> : (
            <div className="inbox">
              {items.map(n => (
                <a key={n.id} href={n.kind === 'task_assigned' ? '#/daily/plan' : '#/family'} className={'inb' + (n.read_at ? '' : ' new')} onClick={() => setOpen(false)}>
                  <span className="mark" style={{ width: 40, height: 40, background: '#EEEAF4', color: '#4E3A6E' }}>{name(n.actor_id).slice(0, 1)}</span>
                  <span className="inb-t"><b>{name(n.actor_id)}님이 {NOTIF_TEXT[n.kind] ?? ''}</b><small>{ago(n.created_at)}</small></span>
                </a>
              ))}
            </div>
          )}
        </Sheet>
      )}
    </>
  )
}
