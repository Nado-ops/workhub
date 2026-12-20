import { Link } from 'react-router-dom'

/**
 * Tools (admin + staff): handy utilities the team uses now and then.
 * To add a tool later: build its page under src/pages/admin/tools/, add a route in App.tsx,
 * and add one entry to TOOLS below.
 */
const TOOLS = [
  {
    to: '/app/tools/ivr-prompts',
    name: 'IVR voice prompts',
    what: 'Type phone menu messages and get phone-ready WAV recordings for a PABX. No voice artist needed.',
    tag: 'Phone systems',
  },
  {
    to: '/app/tools/network-config',
    name: 'Network config (MikroTik)',
    what: 'Set up a site\'s VLANs, DHCP and firewall, then download one script that configures the whole router.',
    tag: 'Networking',
  },
  {
    to: '/app/tools/design-styles',
    name: 'Design styles',
    what: 'A library of looks with live previews and a play button. Copy a style\'s brief to design the next app the same way.',
    tag: 'Design',
  },
]

export default function Tools() {
  return (
    <div className="flex flex-col gap-4">
      <div className="pt-2">
        <h1 className="text-2xl font-semibold">Tools</h1>
        <p className="mt-1 text-sm text-muted">Small utilities for everyday jobs. Pick one to open it.</p>
      </div>

      <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-3">
        {TOOLS.map((t) => (
          <Link key={t.to} to={t.to} className="card flex flex-col gap-2 p-5 no-underline text-text transition-colors hover:border-white/15 focus-visible:outline-2 focus-visible:outline-accent">
            <span className="pill self-start bg-accent-soft text-accent-text">{t.tag}</span>
            <span className="text-lg font-semibold">{t.name}</span>
            <span className="text-sm text-muted">{t.what}</span>
            <span className="mt-auto pt-2 text-sm font-medium text-accent-text">Open →</span>
          </Link>
        ))}
      </div>
    </div>
  )
}
