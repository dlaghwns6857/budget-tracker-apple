import { useEffect, useState } from 'react'
import { supabase, authRequired } from '../lib/supabaseClient.js'

const wrap = {
  minHeight: '100dvh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 'max(24px, env(safe-area-inset-top)) 24px max(24px, env(safe-area-inset-bottom))',
  background: 'var(--bg-page)',
  color: 'var(--text)',
  fontFamily: "'Pretendard Variable', 'Apple SD Gothic Neo', -apple-system, sans-serif",
}
const card = {
  width: '100%',
  maxWidth: 420,
  background: 'var(--bg-surface)',
  border: '1px solid var(--border-soft)',
  borderRadius: 16,
  padding: 24,
}
const input = {
  width: '100%',
  padding: '12px 14px',
  marginBottom: 10,
  background: 'var(--input-bg)',
  border: '1px solid var(--border-soft)',
  borderRadius: 10,
  color: 'var(--text)',
  fontSize: 16,
  boxSizing: 'border-box',
}
const button = {
  width: '100%',
  padding: '12px 20px',
  background: '#2DC7B0',
  color: '#fff',
  border: 'none',
  borderRadius: 12,
  fontSize: 15,
  fontWeight: 600,
  cursor: 'pointer',
}

/**
 * Renders children only when someone is signed in.
 *
 * Inert until VITE_REQUIRE_AUTH is set, because the row-ownership policies this
 * pairs with have not been applied yet — see supabase/pending/README.md. Adding
 * a login screen in front of a database that anyone can still read would be
 * theatre, so the flag keeps the two changes tied together.
 */
export default function AuthGate({ children }) {
  const disabled = !authRequired || !supabase
  const [session, setSession] = useState(null)
  const [checking, setChecking] = useState(!disabled)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (disabled) return undefined
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setChecking(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
    })
    return () => listener.subscription.unsubscribe()
  }, [disabled])

  if (disabled) return children
  if (checking) return <div style={wrap}>확인 중...</div>
  if (session && !session.user?.is_anonymous) return children

  const signIn = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    const { error: signInError } = await supabase.auth.signInWithPassword({ email, password })
    if (signInError) setError('이메일 또는 비밀번호를 확인해주세요.')
    setBusy(false)
  }

  return (
    <div style={wrap}>
      <form style={card} onSubmit={signIn}>
        <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 4 }}>가계부</div>
        <div style={{ fontSize: 13, color: 'var(--text-sub)', marginBottom: 20 }}>
          이 기기에서 한 번만 로그인하면 됩니다.
        </div>
        <input
          style={input}
          type="email"
          autoComplete="username"
          placeholder="이메일"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <input
          style={input}
          type="password"
          autoComplete="current-password"
          placeholder="비밀번호"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        {error && (
          <div style={{ color: '#F24565', fontSize: 13, marginBottom: 10 }}>{error}</div>
        )}
        <button style={{ ...button, opacity: busy ? 0.7 : 1 }} type="submit" disabled={busy}>
          {busy ? '로그인 중...' : '로그인'}
        </button>
      </form>
    </div>
  )
}
