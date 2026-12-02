import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useFam, createInvite, errText, canWrite } from '../lib/data'
import { todayKey, addDays, dayStart, dayEnd, dayKey, WD, weekdayOf, toneOf, SUBJECT_KIND, ageText, TONES } from '../lib/format'
import { Icon } from '../ui/Icon'
import { IconTile, Sheet, Chips, Skeleton } from '../ui/kit'
import { MyDot, NewFamilySheet } from './Top'
import { NewSubjectSheet } from './Home'
import { NewsSection } from './News'

const ROLE: Record<string, string> = { admin: '관리자', co_admin: '공동 관리자', member: '구성원', viewer: '보기 전용' }
const PTONES = [TONES.purple, TONES.blue, TONES.green, TONES.orange]

type Stat = { bars: number[]; big: string; bigLabel: string }

export default function FamilyScreen() {
  const c = useFam()
  const [inv, setInv] = useState(false)
  const [mk, setMk] = useState(false)
  const [ns, setNs] = useState(false)
  const [stats, setStats] = useState<Record<string, Stat> | null>(null)
  const t0 = todayKey()
  const from = addDays(t0, -6)
  const canInvite = c.role === 'admin' || c.role === 'co_admin'

  const load = useCallback(async () => {
    const ids = c.subjects.map(s => s.id)
    if (!ids.length) { setStats({}); return }
    const [w, wt] = await Promise.all([
      supabase.from('records').select('subject_id,kind,at,value_num').in('subject_id', ids).is('deleted_at', null).gte('at', dayStart(from)).lt('at', dayEnd(t0)),
      supabase.from('records').select('subject_id,value_num,at').in('subject_id', ids).eq('kind', 'weight').is('deleted_at', null).order('at', { ascending: false }).limit(50),
    ])
    const rows = (w.data ?? []) as { subject_id: string; kind: string; at: string; value_num: number | null }[]
    const weights = (wt.data ?? []) as { subject_id: string; value_num: number | null }[]
    const out: Record<string, Stat> = {}
    for (const s of c.subjects) {
      const mine = rows.filter(r => r.subject_id === s.id)
      const bars = Array.from({ length: 7 }, (_, i) => mine.filter(r => dayKey(r.at) === addDays(from, i)).length)
      const walkMin = mine.filter(r => r.kind === 'walk').reduce((a, r) => a + Number(r.value_num ?? 0), 0)
      const lastW = weights.find(x => x.subject_id === s.id)?.value_num
      out[s.id] = s.kind === 'pet' && walkMin > 0
        ? { bars, big: Math.round(walkMin / 7) + '분', bigLabel: '하루 평균 산책' }
        : lastW != null ? { bars, big: String(Math.round(Number(lastW) * 10) / 10), bigLabel: 'kg' }
          : { bars, big: String(mine.length), bigLabel: '이번 주 기록' }
    }
    setStats(out)
  }, [c.subjects, from, t0])
  useEffect(() => { void load() }, [load, c.ver])

  const maxBar = Math.max(1, ...Object.values(stats ?? {}).flatMap(s => s.bars))

  return (
    <>
      <header className="top col">
        <div className="top-row">
          <h1>가족</h1>
          <div className="fam-pill"><span>{c.fam.name}</span><button onClick={() => setMk(true)} aria-label="가족 공간 추가">+</button></div>
          <MyDot />
        </div>
      </header>
      <main className="page">
        <section className="card members" data-testid="members">
          <div className="faces">{c.members.slice(0, 5).map((m, i) => <span key={m.user_id} className="mark" style={{ background: PTONES[i % 4].bg, color: PTONES[i % 4].fg }}>{(m.user_id === c.uid ? c.myName || '나' : m.name).slice(0, 1)}</span>)}</div>
          <div className="mem-txt"><b>구성원 {c.members.length}명</b><small>{c.members.map(m => (m.user_id === c.uid ? '나' : m.name) + '(' + ROLE[m.role] + ')').join(' · ')}</small></div>
          {canInvite && <button className="btn-pill" onClick={() => setInv(true)} data-testid="invite">＋ 초대</button>}
        </section>

        <section className="card">
          <div className="card-h"><b className="h-ic"><IconTile name="heart" bg="#E6F0EC" fg="#2F6F5E" size={28} />돌봄 대상</b>{canWrite(c.role) && <button className="link" onClick={() => setNs(true)}>＋ 추가</button>}</div>
          {c.subjects.length === 0 ? <p className="hint">아직 돌봄 대상이 없습니다. 「＋ 추가」로 아이나 반려동물을 넣어 보시길 바랍니다.</p> : !stats ? <Skeleton rows={2} h={110} /> : (
            <div className="care-cards">
              {c.subjects.map(s => {
                const tone = toneOf(c.subjects, s.id); const st = stats[s.id]
                return (
                  <a key={s.id} href={'#/s/' + s.id} className="care-card" data-testid="care-card">
                    <div className="cc-top">
                      <IconTile name={s.kind === 'pet' ? 'paw' : 'kid'} bg={tone.bg} fg={tone.ring} size={40} />
                      <div className="cc-name"><b>{s.name}</b><small>{[SUBJECT_KIND[s.kind], ageText(s.birth)].filter(Boolean).join(' · ')}</small></div>
                      {st && <div className="cc-big"><b>{st.big}</b><small>{st.bigLabel}</small></div>}
                    </div>
                    {st && <div className="cc-bars" aria-hidden="true">{st.bars.map((n, j) => <div key={j}><i style={{ height: Math.max(4, Math.round(n / maxBar * 44)) + 'px', background: j === 6 ? tone.ring : tone.ring + '66' }} /><span>{WD[weekdayOf(addDays(from, j))]}</span></div>)}</div>}
                  </a>
                )
              })}
            </div>
          )}
        </section>

        <NewsSection />
      </main>
      {inv && <InviteSheet onClose={() => setInv(false)} />}
      {mk && <NewFamilySheet onClose={() => setMk(false)} />}
      {ns && <NewSubjectSheet onClose={() => setNs(false)} />}
    </>
  )
}

function InviteSheet({ onClose }: { onClose: () => void }) {
  const c = useFam()
  const [role, setRole] = useState('member')
  const [link, setLink] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function make() {
    setBusy(true); setErr('')
    try { const tk = await createInvite(c.fam.id, role); setLink(`${window.location.origin}/?invite=${tk}`) }
    catch (e) { setErr(errText(e)) } finally { setBusy(false) }
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); c.toast('초대 링크를 복사했습니다') } catch { c.toast('링크를 길게 눌러 복사하시길 바랍니다') }
  }
  async function share() {
    try { await navigator.share({ title: '가록 가족 공간 초대', text: `${c.fam.name}에 초대합니다.`, url: link }) } catch { /* 이용자가 닫음 */ }
  }
  return (
    <Sheet title="구성원 초대" onClose={onClose} testid="invite-sheet">
      {!link ? (
        <div className="form">
          <div className="field-block"><span className="flabel">초대받는 사람의 권한</span>
            <Chips label="권한" value={role} onChange={setRole} items={[{ v: 'member', label: '구성원' }, { v: 'viewer', label: '보기 전용' }, { v: 'co_admin', label: '공동 관리자' }]} /></div>
          <ul className="join-list">
            <li>링크는 7일 동안, 한 사람만 쓸 수 있습니다.</li>
            <li>받은 사람이 직접 「참여하기」를 눌러야 구성원이 됩니다.</li>
            <li>지금은 시험 기간이라 이미 가록 계정이 있는 분만 참여할 수 있습니다.</li>
          </ul>
          {err && <p className="err" role="alert">{err}</p>}
          <button className="btn-primary" disabled={busy} onClick={make} data-testid="invite-make">{busy ? '만드는 중' : '초대 링크 만들기'}</button>
        </div>
      ) : (
        <div className="form">
          <div className="linkbox" data-testid="invite-link"><Icon name="link" size={16} /><span>{link}</span></div>
          <div className="two-btn">
            <button className="btn-line" onClick={copy}>복사</button>
            {'share' in navigator ? <button className="btn-primary" onClick={share}>보내기</button> : <button className="btn-primary" onClick={onClose}>닫기</button>}
          </div>
        </div>
      )}
    </Sheet>
  )
}
