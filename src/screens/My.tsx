import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFam, updateMyName, errText, restoreRow, TRASH_TABLES, type TrashTable } from '../lib/data'
import { daysBetween, todayKey, dayKey, kindLabel, won, ago } from '../lib/format'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/kit'

export default function My() {
  const c = useFam()
  const [email, setEmail] = useState('')
  const [n, setN] = useState<{ recs: number; days: number } | null>(null)
  const [edit, setEdit] = useState(false)
  const [trash, setTrash] = useState(false)
  const [busyExp, setBusyExp] = useState(false)

  useEffect(() => {
    let alive = true
    void (async () => {
      const [{ data: u }, r, j] = await Promise.all([
        supabase.auth.getUser(),
        supabase.from('records').select('id', { count: 'exact', head: true }).eq('family_id', c.fam.id).eq('created_by', c.uid).is('deleted_at', null),
        supabase.from('family_members').select('joined_at').eq('family_id', c.fam.id).eq('user_id', c.uid).maybeSingle(),
      ])
      if (!alive) return
      setEmail(u.user?.email ?? '')
      const joined = (j.data as { joined_at: string } | null)?.joined_at
      setN({ recs: r.count ?? 0, days: joined ? daysBetween(dayKey(joined), todayKey()) + 1 : 0 })
    })()
    return () => { alive = false }
  }, [c.fam.id, c.uid, c.ver])

  return (
    <>
      <header className="top"><a href="#/home" className="round" aria-label="홈으로"><Icon name="back" size={18} stroke={2.4} /></a><h1 className="h1-in">MY</h1><span style={{ width: 44 }} /></header>
      <main className="page">
        <section className="card my-card" data-testid="my">
          <div className="my-top">
            <span className="mydot big">{(c.myName || '나').slice(0, 1)}</span>
            <div className="my-name"><b>{c.myName || '이름 없음'}</b><small>{email}</small></div>
            <button className="btn-pill line" onClick={() => setEdit(true)} data-testid="name-edit">수정</button>
          </div>
          <div className="my-stats">
            <div><b>{n?.recs ?? '–'}</b><small>남긴 기록</small></div>
            <div><b>{c.subjects.length}</b><small>돌봄 대상</small></div>
            <div><b>{n?.days ?? '–'}</b><small>함께한 날</small></div>
          </div>
        </section>
        <section className="card list-card">
          <button className="row-a" onClick={() => setTrash(true)} data-testid="trash-open"><Icon name="trash" size={18} /><span>휴지통<small>지운 기록은 30일 동안 되살릴 수 있습니다</small></span><Icon name="chevR" size={16} /></button>
          <button className="row-a" disabled={busyExp} onClick={async () => { setBusyExp(true); try { await exportMine(c.fam.id, c.fam.name, c.uid); c.toast('내 기록 파일을 내려받았습니다') } catch { c.toast('내려받지 못했습니다') } finally { setBusyExp(false) } }} data-testid="export"><Icon name="download" size={18} /><span>내 기록 내려받기<small>{busyExp ? '파일을 만드는 중' : '내가 남긴 기록을 파일(JSON)로'}</small></span></button>
          <a className="row-a" href="mailto:hello@galog.kr"><Icon name="mail" size={18} /><span>문의하기<small>hello@galog.kr</small></span><Icon name="chevR" size={16} /></a>
          <button className="row-a" onClick={() => void supabase.auth.signOut()} data-testid="logout"><Icon name="logout" size={18} /><span>로그아웃</span></button>
        </section>
        <p className="hint center-t">새 가록 시험판입니다. 약관 · 개인정보 처리방침과 회원 탈퇴는 정식으로 열 때 이 화면에 함께 생깁니다.</p>
      </main>
      {edit && <NameSheet onClose={() => setEdit(false)} />}
      {trash && <TrashSheet onClose={() => setTrash(false)} />}
    </>
  )
}

function NameSheet({ onClose }: { onClose: () => void }) {
  const c = useFam()
  const [name, setName] = useState(c.myName)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function save() {
    if (!name.trim()) { setErr('이름을 적으시길 바랍니다.'); return }
    setBusy(true)
    try { await updateMyName(c.uid, name.trim()); c.reloadFamily(); c.toast('이름을 바꿨습니다'); onClose() } catch (e) { setErr(errText(e)); setBusy(false) }
  }
  return (
    <Sheet title="내 이름" onClose={onClose}>
      <div className="form">
        <input className="input" value={name} maxLength={40} onChange={e => setName(e.target.value)} aria-label="이름" data-testid="name-input" />
        <span className="hint">가족 구성원에게 이 이름으로 보입니다.</span>
        {err && <p className="err" role="alert">{err}</p>}
        <button className="btn-primary" disabled={busy} onClick={save} data-testid="name-save">저장</button>
      </div>
    </Sheet>
  )
}

// 내가 남긴 기록을 파일로(이 가족 공간 · 이 기기에서 만들어 바로 저장 — 서버로 보내지 않음)
async function exportMine(fid: string, famName: string, uid: string) {
  const tables = ['records', 'events', 'tasks', 'money_entries', 'money_categories', 'posts', 'comments', 'anniversaries', 'care_subjects'] as const
  const out: Record<string, unknown> = { app: '가록', family: famName, exported_at: new Date().toISOString() }
  for (const t of tables) {
    const { data, error } = await supabase.from(t).select('*').eq('family_id', fid).eq('created_by', uid).limit(10000)
    if (error) throw error
    out[t] = data
  }
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `galog-my-records-${todayKey()}.json`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

type TItem = { table: TrashTable; id: string; label: string; title: string; deleted_at: string }
const TLABEL: Record<TrashTable, string> = { records: '기록', money_entries: '가계부', events: '일정', tasks: '할 일', posts: '소식', anniversaries: '기념일' }

function TrashSheet({ onClose }: { onClose: () => void }) {
  const c = useFam()
  const [items, setItems] = useState<TItem[] | null>(null)
  useEffect(() => {
    let alive = true
    void (async () => {
      const since = new Date(Date.now() - 30 * 86400000).toISOString()
      const rs = await Promise.all(TRASH_TABLES.map(t => supabase.from(t).select('*').eq('family_id', c.fam.id).not('deleted_at', 'is', null).gte('deleted_at', since).order('deleted_at', { ascending: false }).limit(100)))
      const list: TItem[] = []
      rs.forEach((r, i) => {
        const t = TRASH_TABLES[i]
        for (const x of (r.data ?? []) as Record<string, unknown>[]) {
          if (!x.deleted_at || isNaN(new Date(String(x.deleted_at)).getTime())) continue
          const title = t === 'records' ? kindLabel(String(x.kind)) + (x.value_text ? ' · ' + String(x.value_text).slice(0, 24) : '')
            : t === 'money_entries' ? won(Number(x.amount)) + (x.memo ? ' · ' + String(x.memo).slice(0, 20) : '')
              : t === 'posts' ? String(x.body).slice(0, 30) : String(x.title ?? '')
          list.push({ table: t, id: String(x.id), label: TLABEL[t], title, deleted_at: String(x.deleted_at) })
        }
      })
      list.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at))
      if (alive) setItems(list)
    })()
    return () => { alive = false }
  }, [c.fam.id, c.ver])
  async function restore(it: TItem) {
    try { await restoreRow(it.table, it.id); setItems(xs => (xs ?? []).filter(x => x.id !== it.id)); c.toast('되살렸습니다'); c.refresh() } catch (e) { c.toast(errText(e)) }
  }
  return (
    <Sheet title="휴지통" onClose={onClose} testid="trash-sheet">
      <span className="hint">내가 지운 것과(관리자는 가족 공간 전체) 지운 지 30일이 안 된 것만 보입니다. 30일이 지나면 저절로 완전히 지워집니다.</span>
      {items === null ? <p className="hint">불러오는 중</p> : items.length === 0 ? <p className="hint">휴지통이 비어 있습니다.</p> : (
        <div className="trash-list">
          {items.map(it => (
            <div key={it.table + it.id} className="trash-row" data-testid="trash-row">
              <span className="chip-t">{it.label}</span>
              <div><b>{it.title || '(내용 없음)'}</b><small>{ago(it.deleted_at)} 지움 · {Math.max(0, 30 - daysBetween(dayKey(it.deleted_at), todayKey()))}일 남음</small></div>
              <button className="btn-pill line" onClick={() => void restore(it)} data-testid="restore">되살리기</button>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  )
}
