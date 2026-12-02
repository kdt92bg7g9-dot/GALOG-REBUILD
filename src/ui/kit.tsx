import { useEffect, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'
import type { Tone } from '../lib/format'

// 아래에서 올라오는 창(시안: 아래 메뉴 위까지만 덮고, 뒤 화면이 비침 · 닫기 늘 보임)
export function Sheet({ title, onClose, children, back, label, testid }: { title?: ReactNode; onClose: () => void; children: ReactNode; back?: () => void; label?: string; testid?: string }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', k)
    document.body.classList.add('sheet-open')
    return () => { window.removeEventListener('keydown', k); document.body.classList.remove('sheet-open') }
  }, [onClose])
  // 화면 맨 위(body)에 그림 — 머리줄처럼 흐림 효과가 있는 칸 안에 갇히지 않게
  return createPortal(
    <div className="sheet-wrap" data-testid={testid}>
      <button className="sheet-dim" aria-label="닫기" onClick={onClose} />
      <section className="sheet" role="dialog" aria-modal="true" aria-label={label ?? (typeof title === 'string' ? title : undefined)}>
        <span className="grip" aria-hidden="true" />
        {(
          <div className="sheet-head">
            {back && <button className="round" onClick={back} aria-label="뒤로"><Icon name="back" size={18} stroke={2.4} /></button>}
            <h2>{title}</h2>
            <button className="round" onClick={onClose} aria-label="닫기" data-testid="sheet-close"><Icon name="close" size={16} stroke={2.4} /></button>
          </div>
        )}
        {children}
      </section>
    </div>,
    document.body,
  )
}

export function Mark({ text, tone, size = 40 }: { text: string; tone: Tone; size?: number }) {
  return <span className="mark" style={{ width: size, height: size, background: tone.bg, color: tone.fg, fontSize: size * 0.38 }} aria-hidden="true">{text.slice(0, 1)}</span>
}

export function IconTile({ name, bg, fg, size = 40 }: { name: IconName; bg: string; fg: string; size?: number }) {
  return <span className="itile" style={{ width: size, height: size, background: bg, color: fg }} aria-hidden="true"><Icon name={name} size={size * 0.5} stroke={1.9} /></span>
}

// 진행 고리(시안 · 돌봄 대상)
export function Ring({ p, tone, text, size = 68 }: { p: number; tone: Tone; text: string; size?: number }) {
  const r = size / 2 - 3, c = 2 * Math.PI * r
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E7E3DB" strokeWidth="4" />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone.ring} strokeWidth="4" strokeLinecap="round"
        strokeDasharray={`${(c * Math.max(0, Math.min(1, p))).toFixed(1)} 999`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      <circle cx={size / 2} cy={size / 2} r={r - 6} fill={tone.bg} />
      <text x={size / 2} y={size / 2 + 6} textAnchor="middle" fontSize="17" fontWeight="800" fill={tone.fg} fontFamily="inherit">{text.slice(0, 1)}</text>
    </svg>
  )
}

export function Empty({ title, desc, action }: { title: string; desc?: string; action?: ReactNode }) {
  return <div className="empty"><b>{title}</b>{desc && <span>{desc}</span>}{action}</div>
}

export function Skeleton({ rows = 3, h = 56 }: { rows?: number; h?: number }) {
  return <div className="sk-list" aria-busy="true" aria-label="불러오는 중">{Array.from({ length: rows }, (_, i) => <div key={i} className="sk" style={{ height: h }} />)}</div>
}

export function Failed({ retry }: { retry: () => void }) {
  return <div className="empty"><b>불러오지 못했습니다</b><span>잠시 뒤 다시 시도하시길 바랍니다.</span><button className="btn-line" onClick={retry}>다시 불러오기</button></div>
}

export function Chips<T extends string>({ items, value, onChange, label, testid }: { items: { v: T; label: string }[]; value: T; onChange: (v: T) => void; label: string; testid?: string }) {
  return (
    <div className="chips" role="radiogroup" aria-label={label} data-testid={testid}>
      {items.map(it => (
        <button key={it.v} type="button" role="radio" aria-checked={value === it.v} className={'chip-b' + (value === it.v ? ' on' : '')} onClick={() => onChange(it.v)}>{it.label}</button>
      ))}
    </div>
  )
}

export function Seg<T extends string>({ items, value, onChange, label }: { items: { v: T; label: string; testid?: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="tablist" aria-label={label}>
      {items.map(it => (
        <button key={it.v} role="tab" aria-selected={value === it.v} className={value === it.v ? 'on' : ''} onClick={() => onChange(it.v)} data-testid={it.testid}>{it.label}</button>
      ))}
    </div>
  )
}

export function VisPick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="field-block">
      <span className="flabel">함께 보는 사람</span>
      <Chips label="함께 보는 사람" value={value} onChange={onChange} testid="vis"
        items={[{ v: 'family', label: '가족 모두' }, { v: 'guardians', label: '관리자만' }, { v: 'private', label: '나만' }]} />
    </div>
  )
}
