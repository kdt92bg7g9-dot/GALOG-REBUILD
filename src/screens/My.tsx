import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFam, updateMyName, errText } from '../lib/data'
import { daysBetween, todayKey, dayKey } from '../lib/format'
import { Icon } from '../ui/Icon'
import { Sheet } from '../ui/kit'

export default function My() {
  const c = useFam()
  const [email, setEmail] = useState('')
  const [n, setN] = useState<{ recs: number; days: number } | null>(null)
  const [edit, setEdit] = useState(false)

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
          <a className="row-a" href="mailto:hello@galog.kr"><Icon name="mail" size={18} /><span>문의하기<small>hello@galog.kr</small></span><Icon name="chevR" size={16} /></a>
          <button className="row-a" onClick={() => void supabase.auth.signOut()} data-testid="logout"><Icon name="logout" size={18} /><span>로그아웃</span></button>
        </section>
        <p className="hint center-t">새 가록 시험판입니다. 약관 · 개인정보 처리방침과 회원 탈퇴는 정식으로 열 때 이 화면에 함께 생깁니다.</p>
      </main>
      {edit && <NameSheet onClose={() => setEdit(false)} />}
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
