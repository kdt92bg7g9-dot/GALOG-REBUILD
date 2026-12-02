import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Login from './Login'
import Shell, { INVITE_KEY } from './Shell'
import { Skeleton } from './ui/kit'

// 초대 링크(?invite=…)로 들어오면 로그인 전에 기억해 두고, 로그인 뒤 「참여하기」 화면을 보여 줌
function keepInvite() {
  const q = new URLSearchParams(window.location.search)
  const t = q.get('invite')
  if (t && /^[0-9a-f]{48}$/.test(t)) sessionStorage.setItem(INVITE_KEY, t)
  if (t) { q.delete('invite'); const rest = q.toString(); window.history.replaceState(null, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash) }
}
keepInvite()

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    let alive = true
    supabase.auth.getSession().then(({ data }) => { if (alive) setSession(data.session) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [])

  if (session === undefined) return <main className="center"><Skeleton rows={3} /></main>
  return session ? <Shell key={session.user.id} session={session} /> : <Login />
}
