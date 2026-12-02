import { useState, type FormEvent } from 'react'
import { supabase } from './lib/supabase'

function explain(msg: string): string {
  const m = msg.toLowerCase()
  if (m.includes('invalid login credentials')) return '이메일 또는 비밀번호가 맞지 않습니다.'
  if (m.includes('email not confirmed')) return '이메일 확인이 끝나지 않은 계정입니다.'
  if (m.includes('too many') || m.includes('rate limit')) return '잠시 뒤 다시 시도하시길 바랍니다.'
  if (m.includes('fetch') || m.includes('network')) return '연결이 끊겼습니다. 인터넷 연결을 확인하시길 바랍니다.'
  return '로그인하지 못했습니다. 잠시 뒤 다시 시도하시길 바랍니다.'
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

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

  return (
    <main className="center">
      <section className="card login" aria-labelledby="login-title">
        <span className="logo" aria-hidden="true">家<span className="bar">|</span>LOG</span>
        <h1 id="login-title">새 가록에 로그인</h1>
        <p className="sub">예전 가록과 같은 이메일 · 비밀번호로 들어옵니다.</p>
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
        <p className="note">지금은 시험 계정만 들어올 수 있습니다. 예전 가록에 Google로만 가입하셨다면 아직 들어올 수 없습니다.</p>
      </section>
    </main>
  )
}
