import { useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { supabase, supabaseConfigured } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import './Login.css'

// Short, original lines that rotate on the left. Add your own here.
const LINES = [
  { text: 'Small steps every day add up to big things.', tag: 'Keep going' },
  { text: 'Close a ticket and you make someone’s day easier.', tag: 'Support' },
  { text: 'Do the work you’d be proud to show a client.', tag: 'Quality' },
  { text: 'Learn one new thing today. Use it tomorrow.', tag: 'Growth' },
  { text: 'Clear plans make for calm days.', tag: 'Focus' },
  { text: 'Progress beats perfect. Ship it, then make it better.', tag: 'Momentum' },
]

// Fixed star positions (repeatable "random"), so they don't jump around.
const STARS = Array.from({ length: 40 }, (_, i) => {
  const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1
  return { left: r(1) * 100, top: r(2) * 100, size: 1 + r(3) * 1.6, delay: r(4) * 6, dur: 3 + r(5) * 5 }
})

export default function Login() {
  const { session, loading } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [line, setLine] = useState(0)
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  // Change the motivational line every 6 seconds
  useEffect(() => {
    if (paused) return
    const t = setInterval(() => setLine((n) => (n + 1) % LINES.length), 6000)
    return () => clearInterval(t)
  }, [paused])

  if (!loading && session) return <Navigate to="/" replace />

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    setBusy(false)
    if (error) setError('That email and password don’t match. Check them and try again.')
  }

  async function handleForgot() {
    if (!email.trim()) {
      setError('Type your email first, then tap “Forgot password”.')
      return
    }
    setError(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    })
    if (error) setError(error.message)
    else setNotice('If that email has an account, we’ve sent it a reset link.')
  }

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const current = LINES[line]

  return (
    <div className="wh-login" data-paused={paused}>
      <div className="wh-login-ambient" aria-hidden="true">
        {/* tiny twinkling stars, same as inside the app */}
        {STARS.map((st, i) => (
          <span key={i} className="ks-spark" style={{ left: `${st.left}%`, top: `${st.top}%`, width: st.size, height: st.size, animationDelay: `${st.delay}s`, animationDuration: `${st.dur}s` }} />
        ))}
      </div>
      <header className="wh-login-header">
        <img src="/logo-light-sm.png" alt="Work Hub — Small steps. Real progress." />
        <span className="wh-login-edition">YOUR CONNECTED WORKSPACE</span>
      </header>
      <div className="wh-login-layout">
        <section className="wh-login-story" aria-label="Welcome">
          <div className="wh-login-intro">
            <p className="wh-login-eyebrow"><span /> {greeting}</p>
            <h2>Great work starts<br />with <em>one step.</em></h2>
            <p>Bring every part of your working day together.</p>
          </div>
          <div className="wh-login-scene" aria-hidden="true">
            <svg viewBox="0 0 680 360" className="wh-login-orbits">
              <defs>
                <radialGradient id="wh-sphere">
                  <stop offset="0%" stopColor="#2F5590" stopOpacity=".85"/>
                  <stop offset="62%" stopColor="#16294A"/>
                  <stop offset="100%" stopColor="#0F1A2C"/>
                </radialGradient>
                <linearGradient id="wh-orbit" x1="0" y1="0" x2="1" y2="1">
                  <stop stopColor="#D4AF6A" stopOpacity=".05"/>
                  <stop offset=".48" stopColor="#D4AF6A" stopOpacity=".9"/>
                  <stop offset="1" stopColor="#F2C14E" stopOpacity=".25"/>
                </linearGradient>
                <radialGradient id="wh-halo">
                  <stop stopColor="#3F6CB0" stopOpacity=".35"/>
                  <stop offset="1" stopColor="#3F6CB0" stopOpacity="0"/>
                </radialGradient>
              </defs>
              <ellipse cx="340" cy="176" rx="240" ry="170" fill="url(#wh-halo)" />
              <g fill="none" stroke="url(#wh-orbit)">
                <ellipse cx="340" cy="176" rx="276" ry="94" transform="rotate(-18 340 176)" />
                <ellipse cx="340" cy="176" rx="258" ry="110" transform="rotate(26 340 176)" />
                <ellipse cx="340" cy="176" rx="215" ry="143" transform="rotate(-49 340 176)" opacity=".65"/>
                <ellipse cx="340" cy="176" rx="202" ry="66" transform="rotate(10 340 176)" opacity=".45"/>
                <ellipse cx="340" cy="176" rx="305" ry="130" transform="rotate(-8 340 176)" strokeDasharray="2 9" opacity=".35"/>
              </g>
              <g className="wh-login-traces" fill="none" stroke="#E3C58A" strokeWidth="1.2" strokeLinecap="round">
                <path d="M340 176 C270 100 190 90 104 75" />
                <path d="M340 176 C405 70 490 65 573 60" />
                <path d="M340 176 C450 150 530 210 610 240" />
                <path d="M340 176 C280 245 200 280 94 282" />
                <path d="M340 176 C340 240 378 289 427 311" />
              </g>
              <circle cx="340" cy="176" r="99" fill="url(#wh-sphere)" stroke="#D4AF6A" strokeOpacity=".6"/>
              <circle cx="340" cy="176" r="113" fill="none" stroke="#E3C58A" strokeOpacity=".18"/>
              <circle cx="340" cy="176" r="120" fill="none" stroke="#E3C58A" strokeOpacity=".25" strokeDasharray="2 8"/>
              <g className="wh-login-points" fill="#EFDDB4">
                <circle cx="104" cy="75" r="3"/><circle cx="573" cy="60" r="3"/><circle cx="610" cy="240" r="3"/><circle cx="94" cy="282" r="3"/><circle cx="427" cy="311" r="3"/>
                <circle cx="232" cy="51" r="2"/><circle cx="476" cy="155" r="2"/><circle cx="163" cy="186" r="2.4"/><circle cx="548" cy="288" r="2.4"/>
              </g>
              <image href="/logo-mark-light-md.png" x="294" y="132" width="92" height="88" />
            </svg>
            <span className="wh-login-node wh-node-projects"><b>01</b> Projects</span>
            <span className="wh-login-node wh-node-clients"><b>02</b> Clients</span>
            <span className="wh-login-node wh-node-finance"><b>03</b> Finance</span>
            <span className="wh-login-node wh-node-support"><b>04</b> Support</span>
            <span className="wh-login-node wh-node-team"><b>05</b> Team</span>
          </div>
          <div className="wh-login-quote">
            <div className="wh-quote-heading"><span>THE DAILY PERSPECTIVE</span><span>{String(line + 1).padStart(2, '0')} / {String(LINES.length).padStart(2, '0')}</span></div>
            <div key={line} className="quote-in">
              <p className="wh-quote-text">“{current.text}”</p>
              <p className="wh-quote-tag">{current.tag}</p>
            </div>
            <div className="wh-quote-controls">
              <div className="wh-quote-dots" aria-label="Choose a quote">
                {LINES.map((item, i) => <button type="button" key={item.tag} aria-label={item.tag} aria-pressed={i === line} onClick={() => setLine(i)} />)}
              </div>
              <button type="button" className="wh-quote-pause" onClick={() => setPaused(!paused)}>{paused ? 'Play' : 'Pause'}</button>
            </div>
          </div>
        </section>
        <main className="wh-login-main">
          <form onSubmit={handleSubmit} className="wh-login-card">
            <div className="wh-login-card-kicker"><span /> MEMBER ACCESS</div>
            <div className="wh-login-card-heading">
              <h1>Welcome back.</h1>
              <p>Make today count. Sign in to your workspace.</p>
            </div>

          {!supabaseConfigured && (
            <p className="rounded-xl bg-warn-soft p-3 text-xs text-warn">
              The app isn’t connected to Supabase yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (see README).
            </p>
          )}

          <label className="label wh-login-label">
            Email
            <input className="input wh-login-input" type="email" placeholder="you@example.com" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="label wh-login-label">
            <span className="flex items-center justify-between">
              Password
              <button type="button" onClick={handleForgot} className="cursor-pointer text-xs text-accent-text hover:underline">Forgot password?</button>
            </span>
            <input className="input wh-login-input" type="password" placeholder="Enter your password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>

          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          {notice && <p role="status" className="text-sm text-accent-text">{notice}</p>}

          <button className="btn-primary wh-login-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'} {!busy && <span aria-hidden="true">→</span>}</button>
            <p className="wh-login-invite">Need access? Ask your Work Hub admin to invite you.</p>
          </form>
          <p className="wh-login-footnote">One workspace. A world of possibilities.</p>
        </main>
      </div>
      <footer className="wh-login-footer"><span>WORK HUB / SMALL STEPS. REAL PROGRESS.</span><span>BUILT FOR THE WAY YOU WORK.</span></footer>
    </div>
  )
}
