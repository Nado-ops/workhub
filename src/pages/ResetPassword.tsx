import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { setPasswordFlow, supabase } from '../lib/supabase'

// The page people land on from the "reset password" or invite email.
export default function ResetPassword() {
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (password.length < 8) {
      setError('Use at least 8 characters.')
      return
    }
    setBusy(true)
    const { error } = await supabase.auth.updateUser({ password })
    setBusy(false)
    if (error) setError(error.message)
    else {
      setPasswordFlow.pending = false
      navigate('/', { replace: true })
    }
  }

  return (
    // Same plum glow (from the page background) and frosted glass card as the rest of Work Hub.
    <div className="grid min-h-screen place-items-center p-6">
      <form onSubmit={handleSubmit} className="card page-in flex w-full max-w-sm flex-col gap-5 rounded-[30px] p-8">
        <img src="/logo-mark-light-sm.png" alt="Work Hub" className="h-9 w-auto self-start" />
        <div>
          <h1 className="font-display text-4xl font-normal leading-tight">Choose a new password</h1>
          <p className="mt-1 text-sm text-muted">Use at least 8 characters, something you'll remember.</p>
        </div>
        <label className="label">
          New password
          <input className="input h-12 rounded-full px-5" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <button className="btn-primary h-12" disabled={busy}>Save password</button>
      </form>
    </div>
  )
}
