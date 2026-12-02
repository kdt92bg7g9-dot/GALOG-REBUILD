import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import Login from './Login'
import Home from './Home'

export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  useEffect(() => {
    let alive = true
    supabase.auth.getSession().then(({ data }) => { if (alive) setSession(data.session) })
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [])

  if (session === undefined) {
    return <main className="center"><div className="sk-list" aria-busy="true" aria-label="불러오는 중"><div className="sk" /><div className="sk" /></div></main>
  }
  return session ? <Home key={session.user.id} session={session} /> : <Login />
}
