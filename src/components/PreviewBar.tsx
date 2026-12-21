import { useEffect, useState } from 'react'
import { Eye } from 'lucide-react'
import { endPreview, getPreview } from '../lib/preview'
import { useAuth } from '../auth/AuthProvider'

/**
 * Shown on every page while you're using "View as" (Team & settings): who you're seeing Work Hub as,
 * that it's read-only, and a button to go back to yourself.
 */
export default function PreviewBar() {
  const { profile } = useAuth()
  const [leaving, setLeaving] = useState(false)
  const preview = getPreview()

  // The preview login lasts about an hour: when it runs out, go back to yourself by itself.
  useEffect(() => {
    if (!preview) return
    const ms = preview.expiresAt * 1000 - Date.now() - 15_000
    const timer = window.setTimeout(() => { void endPreview() }, Math.max(0, ms))
    return () => window.clearTimeout(timer)
  }, [preview])

  if (!preview) return null

  const who = profile?.role === 'client' ? 'Client' : profile?.role === 'staff' ? (profile.custom_role?.name ?? 'Staff') : 'Admin'

  return (
    <div role="status" className="fixed inset-x-0 bottom-4 z-[9999] flex justify-center px-4 print:hidden">
      <div className="card flex flex-wrap items-center gap-3 border-accent/50 px-4 py-2.5 text-sm shadow-lg">
        <Eye size={16} strokeWidth={1.75} aria-hidden="true" className="text-accent-text" />
        <span>
          Viewing as <b>{preview.name}</b> <span className="text-muted">· {who} · read-only</span>
        </span>
        <button
          className="btn-primary h-8 px-3 text-xs"
          disabled={leaving}
          onClick={() => { setLeaving(true); void endPreview() }}
        >
          {leaving ? 'Leaving…' : 'Exit preview'}
        </button>
      </div>
    </div>
  )
}
