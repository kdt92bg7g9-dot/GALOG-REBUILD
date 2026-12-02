import { useEffect, useState, type FormEvent } from 'react'
import { supabase, enabledProviders } from './lib/supabase'

function explain(msg: string): string {
  const m = msg.toLowerCase()
  if (m.includes('invalid login credentials')) return '이메일 또는 비밀번호가 맞지 않습니다.'
  if (m.includes('email not confirmed')) return '이메일 확인이 끝나지 않은 계정입니다.'
  if (m.includes('signup_closed') || m.includes('database error saving new user') || m.includes('signups not allowed'))
    return '새 가입은 아직 열리지 않았습니다. 예전 가록 계정으로만 들어올 수 있습니다.'
  if (m.includes('too many') || m.includes('rate limit')) return '잠시 뒤 다시 시도하시길 바랍니다.'
  if (m.includes('fetch') || m.includes('network')) return '연결이 끊겼습니다. 인터넷 연결을 확인하시길 바랍니다.'
  return '로그인하지 못했습니다. 잠시 뒤 다시 시도하시길 바랍니다.'
}

// Google · Apple 로그인에서 돌아왔는데 실패한 경우, 주소에 남은 오류를 읽고 주소는 깨끗이 정리
function readRedirectError(): string {
  const q = new URLSearchParams(window.location.search)
  const h = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const e = q.get('error_description') || h.get('error_description') || q.get('error') || h.get('error')
  if (!e) return ''
  window.history.replaceState(null, '', window.location.pathname)
  return explain(e)
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(readRedirectError)
  const [prov, setProv] = useState({ google: false, apple: false })

  useEffect(() => { void enabledProviders().then(setProv) }, [])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (busy) return
    setErr('')
    if (!email.trim() || !pw) { setErr('이메일과 비밀번호를 모두 입력하시길 바랍니다.'); return }
    setBusy(true)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw })
    setBusy(false)
    if (error) setErr(explain(error.message))
  }

  async function oauth(provider: 'google' | 'apple') {
    if (busy) return
    setErr(''); setBusy(true)
    const { error } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: window.location.origin + '/' } })
    if (error) { setBusy(false); setErr(explain(error.message)) }
  }

  const social = prov.google || prov.apple

  return (
    <main className="center">
      <section className="card login" aria-labelledby="login-title">
        <span className="logo" aria-hidden="true">家<span className="bar">|</span>LOG</span>
        <h1 id="login-title">새 가록에 로그인</h1>
        <p className="sub">예전 가록에서 쓰던 방법으로 들어옵니다.</p>
        {social && (
          <div className="social">
            {prov.google && <button type="button" className="sso" onClick={() => oauth('google')} disabled={busy} data-testid="google">Google로 계속하기</button>}
            {prov.apple && <button type="button" className="sso apple" onClick={() => oauth('apple')} disabled={busy} data-testid="apple">Apple로 계속하기</button>}
            <div className="or"><span>또는 이메일</span></div>
          </div>
        )}
        <form onSubmit={submit} noValidate>
          <label className="field">
            <span>이메일</span>
            <input type="email" inputMode="email" autoComplete="username" value={email}
              onChange={e => setEmail(e.target.value)} placeholder="name@example.com" data-testid="email" />
          </label>
          <label className="field">
            <span>비밀번호</span>
            <input type="password" autoComplete="current-password" value={pw}
              onChange={e => setPw(e.target.value)} data-testid="password" />
          </label>
          {err && <p className="err" role="alert" data-testid="login-error">{err}</p>}
          <button className="primary" type="submit" disabled={busy} data-testid="login">
            {busy ? '확인하는 중' : '로그인'}
          </button>
        </form>
        <p className="note">지금은 시험 계정만 들어올 수 있습니다.{!social ? ' Google · Apple 로그인은 준비되는 대로 이 화면에 단추가 생깁니다.' : ''}</p>
      </section>
    </main>
  )
}
