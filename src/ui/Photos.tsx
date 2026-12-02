import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { photoUrls } from '../lib/photos'
import { Icon } from './Icon'

// 사진 고르기(올리기 전 미리 보기 · 빼기). 실제 올리기는 저장할 때
export function PhotoPicker({ files, onChange, max = 4 }: { files: File[]; onChange: (f: File[]) => void; max?: number }) {
  const ref = useRef<HTMLInputElement>(null)
  const [urls, setUrls] = useState<string[]>([])
  useEffect(() => {
    const u = files.map(f => URL.createObjectURL(f)); setUrls(u)
    return () => u.forEach(x => URL.revokeObjectURL(x))
  }, [files])
  return (
    <div className="field-block">
      <span className="flabel">사진 (선택 · {max}장까지)</span>
      <div className="pick-row">
        {urls.map((u, i) => (
          <div key={u} className="pick-th">
            <img src={u} alt={`고른 사진 ${i + 1}`} />
            <button type="button" className="pick-x" onClick={() => onChange(files.filter((_, j) => j !== i))} aria-label="사진 빼기">×</button>
          </div>
        ))}
        {files.length < max && (
          <button type="button" className="pick-add" onClick={() => ref.current?.click()} data-testid="photo-add">
            <Icon name="memory" size={22} /><span>사진</span>
          </button>
        )}
      </div>
      <input ref={ref} type="file" accept="image/*" multiple hidden data-testid="photo-input"
        onChange={e => { const add = [...(e.target.files ?? [])].filter(f => f.type.startsWith('image/')); onChange([...files, ...add].slice(0, max)); e.target.value = '' }} />
      <span className="hint">사진은 줄여서 올리고, 사진 속 위치 정보는 지웁니다.</span>
    </div>
  )
}

// 비공개 사진 보여 주기(누르면 크게)
export function PhotoGrid({ paths, size = 'md' }: { paths: string[]; size?: 'sm' | 'md' }) {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [big, setBig] = useState<string | null>(null)
  const key = paths.join('|')
  useEffect(() => {
    let alive = true
    if (paths.length) void photoUrls(paths).then(u => { if (alive) setUrls(u) })
    return () => { alive = false }
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!paths.length) return null
  return (
    <>
      <div className={'pgrid ' + size} data-testid="photo-grid">
        {paths.map(p => (
          <button key={p} type="button" className="pcell" onClick={e => { e.stopPropagation(); if (urls[p]) setBig(urls[p]) }} aria-label="사진 크게 보기">
            {urls[p] ? <img src={urls[p]} alt="" loading="lazy" /> : <span className="sk" />}
          </button>
        ))}
      </div>
      {big && createPortal(
        <div className="lightbox" role="dialog" aria-label="사진" onClick={() => setBig(null)}>
          <img src={big} alt="" />
          <button className="round lb-x" aria-label="닫기" onClick={() => setBig(null)}><Icon name="close" size={16} stroke={2.4} /></button>
        </div>,
        document.body,
      )}
    </>
  )
}
