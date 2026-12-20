import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  buildScript,
  checkSite,
  defaultSite,
  makePorts,
  parseCidr,
  plan,
  scriptFileName,
  vlanInterface,
  type Port,
  type Site,
  type Vlan,
  type WanType,
} from '../../../lib/mikrotik'
import { ArrowLeft, Check } from 'lucide-react'

// The site you're working on is kept in this browser only (handy, not shared). Nothing goes to Supabase.
// The PPPoE password is never saved, not even in the browser.
const SITE_KEY = 'wh-mikrotik-site'

function readSite(): Site {
  try {
    const raw = localStorage.getItem(SITE_KEY)
    if (raw) return { ...defaultSite(), ...(JSON.parse(raw) as Partial<Site>), pppoePassword: '' }
  } catch { /* private window or old data: start fresh */ }
  return defaultSite()
}

function saveSite(site: Site) {
  try { localStorage.setItem(SITE_KEY, JSON.stringify({ ...site, pppoePassword: '' })) } catch { /* fine */ }
}

/** Network config: describe a MikroTik site, get one script that sets up VLANs, DHCP and the firewall. */
export default function NetworkConfig() {
  const [site, setSite] = useState<Site>(readSite)
  const [copied, setCopied] = useState(false)

  useEffect(() => { saveSite(site) }, [site])

  const check = useMemo(() => checkSite(site), [site])
  const script = useMemo(() => (check.errors.length ? '' : buildScript(site)), [site, check])

  const ethernet = site.ports.filter((p) => p.name.startsWith('ether')).length
  const sfp = site.ports.length - ethernet

  function set<K extends keyof Site>(key: K, value: Site[K]) {
    setSite((s) => ({ ...s, [key]: value }))
    setCopied(false)
  }

  function editVlan(key: string, patch: Partial<Vlan>) {
    set('vlans', site.vlans.map((v) => (v.key === key ? { ...v, ...patch } : v)))
  }

  function makeManagement(key: string) {
    set('vlans', site.vlans.map((v) => ({ ...v, management: v.key === key })))
  }

  function addVlan() {
    const used = new Set(site.vlans.map((v) => v.id))
    let id = 100
    while (used.has(id)) id += 10
    const vlan: Vlan = { key: crypto.randomUUID(), id, name: `VLAN ${id}`, subnet: `10.10.${id % 256}.0/24`, dhcp: true, internet: true, reach: [] }
    set('vlans', [...site.vlans, vlan])
  }

  function removeVlan(key: string) {
    setSite((s) => ({
      ...s,
      vlans: s.vlans.filter((v) => v.key !== key).map((v) => ({ ...v, reach: v.reach.filter((r) => r !== key) })),
      // Access ports on the removed VLAN become unused, so nothing points at a VLAN that's gone.
      ports: s.ports.map((p) => (p.vlanKey === key ? { name: p.name, mode: 'unused' } : p)),
    }))
  }

  function toggleReach(from: string, to: string) {
    const v = site.vlans.find((x) => x.key === from)!
    editVlan(from, { reach: v.reach.includes(to) ? v.reach.filter((r) => r !== to) : [...v.reach, to] })
  }

  function editPort(name: string, value: string) {
    // The select holds "trunk", "unused" or a VLAN key (for an access port).
    const port: Port = value === 'trunk' || value === 'unused' ? { name, mode: value } : { name, mode: 'access', vlanKey: value }
    set('ports', site.ports.map((p) => (p.name === name ? port : p)))
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(script)
      setCopied(true)
    } catch { /* clipboard blocked: the download still works */ }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([script], { type: 'text/plain' }))
    const a = document.createElement('a')
    a.href = url
    a.download = scriptFileName(site)
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }

  function startOver() {
    if (confirm('Start over with the default plan? Your changes on this page will be cleared.')) setSite(defaultSite())
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="pt-2">
        <Link to="/app/tools" className="inline-flex items-center gap-1.5 text-sm text-accent-text"><ArrowLeft size={14} strokeWidth={1.75} aria-hidden="true" />Tools</Link>
        <h1 className="mt-1 text-2xl font-semibold">Network config (MikroTik)</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Fill in the site, check the VLANs and ports, and download one script that sets up the whole router: VLANs, DHCP,
          internet and the firewall. It's kept in this browser only.
        </p>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="flex min-w-0 flex-col gap-4">
          {/* ---------- Site ---------- */}
          <section className="card flex flex-col gap-3 p-4" aria-labelledby="nc-site">
            <h2 id="nc-site" className="font-semibold">Site</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="nc-name" label="Site name" value={site.siteName} onChange={(v) => set('siteName', v)} />
              <Field id="nc-identity" label="Router name (shows in Winbox)" value={site.identity} onChange={(v) => set('identity', v)} />
            </div>
          </section>

          {/* ---------- Internet ---------- */}
          <section className="card flex flex-col gap-3 p-4" aria-labelledby="nc-wan">
            <h2 id="nc-wan" className="font-semibold">Internet</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="nc-wan-type">Connection type</label>
                <select id="nc-wan-type" className="input" value={site.wanType} onChange={(e) => set('wanType', e.target.value as WanType)}>
                  <option value="dhcp">Automatic (DHCP from the ISP router)</option>
                  <option value="static">Static IP</option>
                  <option value="pppoe">PPPoE (fibre login)</option>
                </select>
              </div>
              <div>
                <label className="label" htmlFor="nc-wan-port">Internet port</label>
                <select id="nc-wan-port" className="input" value={site.wanPort} onChange={(e) => set('wanPort', e.target.value)}>
                  {site.ports.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
                </select>
              </div>
              {site.wanType === 'static' && (
                <>
                  <Field id="nc-wan-ip" label="Static address and size" placeholder="196.25.1.10/29" value={site.wanAddress} onChange={(v) => set('wanAddress', v)} />
                  <Field id="nc-wan-gw" label="ISP gateway" placeholder="196.25.1.9" value={site.wanGateway} onChange={(v) => set('wanGateway', v)} />
                </>
              )}
              {site.wanType === 'pppoe' && (
                <>
                  <Field id="nc-ppp-user" label="PPPoE username" value={site.pppoeUser} onChange={(v) => set('pppoeUser', v)} />
                  <Field id="nc-ppp-pass" label="PPPoE password (never saved)" type="password" value={site.pppoePassword} onChange={(v) => set('pppoePassword', v)} />
                </>
              )}
              <Field id="nc-dns" label="DNS servers" placeholder="1.1.1.1,8.8.8.8" value={site.dnsServers} onChange={(v) => set('dnsServers', v)} />
            </div>
          </section>

          {/* ---------- VLANs ---------- */}
          <section className="card flex flex-col gap-3 p-4" aria-labelledby="nc-vlans">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="nc-vlans" className="font-semibold">VLANs</h2>
              <button className="btn-ghost" onClick={addVlan}>Add VLAN</button>
            </div>
            <p className="text-sm text-muted">The router is always the first address (.1). DHCP hands out the rest.</p>
            <div className="flex flex-col gap-2">
              {site.vlans.map((v) => {
                const net = parseCidr(v.subnet)
                return (
                  <div key={v.key} className="rounded-xl bg-raised p-3">
                    <div className="grid gap-2 sm:grid-cols-[90px_minmax(0,1fr)_minmax(0,1.2fr)_auto] sm:items-end">
                      <div>
                        <label className="label" htmlFor={`nc-id-${v.key}`}>VLAN</label>
                        <input id={`nc-id-${v.key}`} className="input" type="number" min={2} max={4094} value={v.id} onChange={(e) => editVlan(v.key, { id: Number(e.target.value) })} />
                      </div>
                      <Field id={`nc-vname-${v.key}`} label="Name" value={v.name} onChange={(val) => editVlan(v.key, { name: val })} />
                      <Field id={`nc-net-${v.key}`} label="Network" placeholder="10.10.30.0/24" value={v.subnet} onChange={(val) => editVlan(v.key, { subnet: val })} />
                      <button className="btn-ghost" onClick={() => removeVlan(v.key)} aria-label={`Remove ${v.name}`}>Remove</button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                      <Tick label="DHCP" checked={v.dhcp} onChange={(c) => editVlan(v.key, { dhcp: c })} />
                      <Tick label="Internet" checked={v.internet} onChange={(c) => editVlan(v.key, { internet: c })} />
                      <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
                        <input type="radio" name="nc-mgmt" className="accent-accent" checked={!!v.management} onChange={() => makeManagement(v.key)} />
                        Management
                      </label>
                      {net && <span className="text-muted">Router {plan(net).gateway} · {vlanInterface(v)}</span>}
                    </div>
                  </div>
                )
              })}
            </div>
          </section>

          {/* ---------- Ports ---------- */}
          <section className="card flex flex-col gap-3 p-4" aria-labelledby="nc-ports">
            <h2 id="nc-ports" className="font-semibold">Ports</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="label" htmlFor="nc-eth">Ethernet ports</label>
                <select id="nc-eth" className="input" value={ethernet} onChange={(e) => set('ports', makePorts(Number(e.target.value), sfp, site.ports))}>
                  {[5, 8, 10, 13, 24].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="nc-sfp">SFP+ ports</label>
                <select id="nc-sfp" className="input" value={sfp} onChange={(e) => set('ports', makePorts(ethernet, Number(e.target.value), site.ports))}>
                  {[0, 1, 2, 4].map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
              </div>
            </div>
            <p className="text-sm text-muted">Trunk = carries every VLAN (to switches and access points). Access = one VLAN (a PC, phone or camera).</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {site.ports.map((p) => (
                <div key={p.name} className="flex items-center gap-3">
                  <label htmlFor={`nc-port-${p.name}`} className="w-28 shrink-0 text-sm font-medium">{p.name}</label>
                  {p.name === site.wanPort ? (
                    <span className="pill bg-accent-soft text-accent-text">Internet</span>
                  ) : (
                    <select id={`nc-port-${p.name}`} className="input" value={p.mode === 'access' ? p.vlanKey : p.mode} onChange={(e) => editPort(p.name, e.target.value)}>
                      <option value="trunk">Trunk (all VLANs)</option>
                      {site.vlans.map((v) => <option key={v.key} value={v.key}>Access: {v.name}</option>)}
                      <option value="unused">Not used (switched off)</option>
                    </select>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* ---------- Who can reach what ---------- */}
          <section className="card flex flex-col gap-3 p-4" aria-labelledby="nc-reach">
            <h2 id="nc-reach" className="font-semibold">Who can reach what</h2>
            <p className="text-sm text-muted">
              Everything between VLANs is blocked unless you tick it. Management can always reach everything. Replies are
              always allowed, so you only tick the side that starts the connection.
            </p>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr>
                    <th className="th text-left">From ↓ To →</th>
                    {site.vlans.map((v) => <th key={v.key} className="th whitespace-nowrap">{v.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {site.vlans.map((from) => (
                    <tr key={from.key}>
                      <th scope="row" className="td whitespace-nowrap text-left font-medium">{from.name}</th>
                      {site.vlans.map((to) => (
                        <td key={to.key} className="td text-center">
                          {from.key === to.key ? (
                            <span className="text-muted" aria-label="Same network">–</span>
                          ) : from.management ? (
                            <Check size={15} strokeWidth={2} className="mx-auto text-success" aria-label={`${from.name} can reach ${to.name}`} />
                          ) : (
                            <input
                              type="checkbox"
                              className="size-5 accent-accent"
                              aria-label={`${from.name} can reach ${to.name}`}
                              checked={from.reach.includes(to.key)}
                              onChange={() => toggleReach(from.key, to.key)}
                            />
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* ---------- Extras ---------- */}
          <section className="card flex flex-col gap-2 p-4 text-sm" aria-labelledby="nc-extra">
            <h2 id="nc-extra" className="font-semibold">Extras</h2>
            <Tick label="Wait 15 seconds at the start (needed for Run After Reset)" checked={site.runAfterReset} onChange={(c) => set('runAfterReset', c)} />
            <Tick label="Switch off SIP ALG (recommended for VoIP phones and PABXes)" checked={site.disableSipAlg} onChange={(c) => set('disableSipAlg', c)} />
          </section>
        </div>

        {/* ---------- The script ---------- */}
        <aside className="card flex min-w-0 flex-col gap-3 p-4 lg:sticky lg:top-4">
          <h2 className="font-semibold">Config script</h2>
          {check.errors.length > 0 && (
            <div role="alert" className="rounded-xl bg-danger-soft px-3 py-2 text-sm text-danger">
              <p className="font-medium">Fix these first:</p>
              <ul className="mt-1 list-disc pl-5">{check.errors.map((e) => <li key={e}>{e}</li>)}</ul>
            </div>
          )}
          {check.warnings.length > 0 && (
            <ul className="list-disc rounded-xl bg-warn-soft py-2 pl-8 pr-3 text-sm text-warn">
              {check.warnings.map((w) => <li key={w}>{w}</li>)}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            <button className="btn-primary" onClick={download} disabled={!script}>Download {scriptFileName(site)}</button>
            <button className="btn-ghost" onClick={copy} disabled={!script}>{copied ? 'Copied' : 'Copy'}</button>
          </div>
          {script && (
            <pre className="max-h-[60vh] overflow-auto rounded-xl bg-raised p-3 text-xs leading-relaxed" tabIndex={0} aria-label="Config script">
              {script}
            </pre>
          )}
          <details className="text-sm text-soft">
            <summary className="cursor-pointer font-medium text-text">How to load it on the router</summary>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Open the router in Winbox. Under Files, drag in the .rsc file.</li>
              <li>Go to System → Reset Configuration. Tick "No Default Configuration" and pick the file under "Run After Reset".</li>
              <li>The router restarts and sets itself up. Plug your laptop into a Management port to get back in.</li>
              <li>Set a strong admin password straight away.</li>
            </ol>
            <p className="mt-2">Already set up and only adding to it? Use Terminal → <code>/import file-name=…</code> instead, but test on a spare router first.</p>
          </details>
          <button className="btn-ghost self-start" onClick={startOver}>Start over</button>
        </aside>
      </div>
    </div>
  )
}

function Field({ id, label, value, onChange, placeholder, type = 'text' }: {
  id: string; label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string
}) {
  return (
    <div className="min-w-0">
      <label className="label" htmlFor={id}>{label}</label>
      <input id={id} className="input" type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} autoComplete="off" spellCheck={false} />
    </div>
  )
}

function Tick({ label, checked, onChange }: { label: string; checked: boolean; onChange: (c: boolean) => void }) {
  return (
    <label className="flex min-h-11 items-center gap-2 sm:min-h-0">
      <input type="checkbox" className="size-4 accent-accent" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  )
}
