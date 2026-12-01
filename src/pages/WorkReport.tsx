import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../auth/AuthProvider'
import { useBusiness } from '../lib/business'
import { CLIENT_STATUS_LABEL, PHASE_LABEL, formatDuration, shortDate, ticketRef, todayISO } from '../lib/format'
import type { TicketStatus } from '../lib/types'
import PrintBar from '../components/PrintBar'

// What client_work_report() (migration 016) sends back.
interface Report {
  client: { name: string; plan: string | null }
  from: string
  to: string
  remote: { started_at: string; minutes: number; tool: string; note: string | null; ticket_id: number | null; person: string | null }[]
  tickets: { id: number; title: string; status: TicketStatus; created_at: string; resolved_at: string | null }[]
  projects: { name: string; phase: keyof typeof PHASE_LABEL; progress: number; status: string; due_date: string | null }[]
  training: { topic: string; trained_on: string; minutes: number | null; attendees: string | null; project: string; trainer: string | null; confirmed: boolean }[]
  time_minutes: number
  tasks: { title: string; done_at: string; person: string | null }[] // team only; always empty for clients
}

const timeOfDay = (iso: string) => new Date(iso).toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })

/**
 * Everything we did for a client between two dates: remote sessions, tickets, training, projects.
 * The team picks any client (/app/work-report?client=…); a client sees their own (/portal/work-report).
 */
export default function WorkReport() {
  const { profile } = useAuth()
  const isClient = profile?.role === 'client'
  const business = useBusiness()
  const [params, setParams] = useSearchParams()
  const from = params.get('from') || todayISO(-30)
  const to = params.get('to') || todayISO()
  const clientId = isClient ? profile?.client_id ?? null : params.get('client')
  const [clients, setClients] = useState<{ id: string; name: string }[]>([])
  const [report, setReport] = useState<Report | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!isClient) supabase.from('clients').select('id, name').order('name').then(({ data }) => setClients(data ?? []))
  }, [isClient])

  useEffect(() => {
    if (!clientId) return
    setReport(null); setError(null)
    supabase.rpc('client_work_report', { p_client: clientId, p_from: from, p_to: to })
      .then(({ data, error }) => { if (error) setError(error.message); else setReport(data as Report) })
  }, [clientId, from, to])

  useEffect(() => {
    if (report) document.title = `${report.client.name} work report ${shortDate(from)} – ${shortDate(to)}`
    return () => { document.title = 'Work Hub' }
  }, [report, from, to])

  const set = (key: string, value: string) => { const p = new URLSearchParams(params); p.set(key, value); setParams(p) }
  const remoteMinutes = report?.remote.reduce((s, r) => s + Number(r.minutes), 0) ?? 0
  const solved = report?.tickets.filter((t) => t.resolved_at && t.resolved_at.slice(0, 10) >= from && t.resolved_at.slice(0, 10) <= to).length ?? 0

  return (
    <div className="min-h-screen bg-ink print:bg-white">
      <PrintBar back={isClient ? '/portal' : '/app/reports'}>
        {!isClient && (
          <select className="input h-10 w-auto" aria-label="Client" value={clientId ?? ''} onChange={(e) => set('client', e.target.value)}>
            <option value="" disabled>Choose a client…</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        )}
        <label className="flex items-center gap-2 text-sm text-soft">From
          <input className="input h-10 w-auto" type="date" value={from} max={to} onChange={(e) => e.target.value && set('from', e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm text-soft">to
          <input className="input h-10 w-auto" type="date" value={to} min={from} onChange={(e) => e.target.value && set('to', e.target.value)} />
        </label>
      </PrintBar>

      {!clientId && <p className="p-10 text-center text-muted">Choose a client to see the work done for them.</p>}
      {error && <p className="p-10 text-center text-danger">{error}</p>}
      {clientId && !report && !error && <p className="p-10 text-center text-muted">Loading…</p>}

      {report && (
        <main className="print-page mx-auto my-6 w-full max-w-[210mm] bg-white px-[14mm] py-[14mm] text-[13px] text-text shadow-sm print:my-0 print:shadow-none">
          <header className="flex items-start justify-between gap-6 border-b border-line pb-6">
            <div>
              <img src="/logo-wordmark.png" alt="Work Hub" className="h-9 w-auto" />
              <p className="mt-2 text-soft">{business.name}</p>
            </div>
            <div className="text-right">
              <p className="text-[11px] font-semibold tracking-widest text-muted uppercase">Work done report</p>
              <p className="mt-1 text-xl font-bold">{shortDate(report.from)} – {shortDate(report.to)}</p>
              <p className="text-base font-semibold">{report.client.name}</p>
              {report.client.plan && <p className="text-soft">{report.client.plan}</p>}
            </div>
          </header>

          <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Summary">
            <Stat label="Remote support" value={formatDuration(remoteMinutes)} sub={`${report.remote.length} session${report.remote.length === 1 ? '' : 's'}`} />
            <Stat label="Tickets solved" value={String(solved)} sub={`${report.tickets.length} worked on`} />
            <Stat label="Training sessions" value={String(report.training.length)} sub={`${report.training.filter((t) => t.confirmed).length} confirmed`} />
            <Stat label="Time logged" value={formatDuration(Number(report.time_minutes))} />
          </section>

          <Section title="Remote support sessions">
            {report.remote.length === 0 ? <Empty>No remote sessions in this period.</Empty> : (
              <table className="w-full border-collapse">
                <thead><tr className="border-b border-line text-left text-[11px] tracking-widest text-muted uppercase"><th className="py-2 font-semibold">Date</th><th className="py-2 font-semibold">What was done</th><th className="py-2 font-semibold">By</th><th className="py-2 text-right font-semibold">Time</th></tr></thead>
                <tbody>
                  {report.remote.map((r, i) => (
                    <tr key={i} className="border-b border-line align-top">
                      <td className="py-2 pr-3 whitespace-nowrap text-soft">{shortDate(r.started_at)}<br /><span className="text-[11px]">{timeOfDay(r.started_at)} · {r.tool}</span></td>
                      <td className="py-2 pr-3">{r.note || 'Remote support'}{r.ticket_id && <span className="text-muted"> · {ticketRef(r.ticket_id)}</span>}</td>
                      <td className="py-2 pr-3 text-soft">{r.person ?? '—'}</td>
                      <td className="py-2 text-right whitespace-nowrap">{formatDuration(Number(r.minutes))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <Section title="Support tickets">
            {report.tickets.length === 0 ? <Empty>No tickets in this period.</Empty> : (
              <table className="w-full border-collapse">
                <thead><tr className="border-b border-line text-left text-[11px] tracking-widest text-muted uppercase"><th className="py-2 font-semibold">Ticket</th><th className="py-2 font-semibold">Opened</th><th className="py-2 font-semibold">Solved</th><th className="py-2 text-right font-semibold">Status</th></tr></thead>
                <tbody>
                  {report.tickets.map((t) => (
                    <tr key={t.id} className="border-b border-line">
                      <td className="py-2 pr-3"><span className="text-muted">{ticketRef(t.id)}</span> {t.title}</td>
                      <td className="py-2 text-soft">{shortDate(t.created_at)}</td>
                      <td className="py-2 text-soft">{t.resolved_at ? shortDate(t.resolved_at) : '—'}</td>
                      <td className="py-2 text-right">{CLIENT_STATUS_LABEL[t.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Section>

          <Section title="Training given">
            {report.training.length === 0 ? <Empty>No training in this period.</Empty> : report.training.map((t, i) => (
              <div key={i} className="flex flex-wrap justify-between gap-2 border-b border-line py-2.5 last:border-b-0">
                <div className="min-w-0">
                  <p className="font-medium">{t.topic} <span className="font-normal text-muted">· {t.project}</span></p>
                  <p className="text-soft">{t.attendees ? `Trained: ${t.attendees}` : ''}{t.trainer ? `${t.attendees ? ' · ' : ''}by ${t.trainer}` : ''}</p>
                </div>
                <p className="text-right text-soft">
                  {shortDate(t.trained_on)}{t.minutes ? ` · ${formatDuration(t.minutes)}` : ''}<br />
                  <span className={t.confirmed ? 'text-success' : 'text-warn'}>{t.confirmed ? 'Confirmed by client' : 'Not confirmed yet'}</span>
                </p>
              </div>
            ))}
          </Section>

          {report.tasks.length > 0 && (
            <Section title="Other work completed">
              {report.tasks.map((k, i) => (
                <p key={i} className="flex justify-between gap-3 border-b border-line py-2 last:border-b-0">
                  <span>{k.title}</span><span className="shrink-0 text-soft">{shortDate(k.done_at)}{k.person ? ` · ${k.person}` : ''}</span>
                </p>
              ))}
            </Section>
          )}

          <Section title="Projects">
            {report.projects.length === 0 ? <Empty>No projects.</Empty> : report.projects.map((p) => (
              <div key={p.name} className="border-b border-line py-2.5 last:border-b-0">
                <div className="flex flex-wrap justify-between gap-2">
                  <p className="font-medium">{p.name}</p>
                  <p className="text-soft">{p.status === 'done' ? 'Finished' : `${PHASE_LABEL[p.phase]} · ${p.progress}%`}{p.due_date ? ` · due ${shortDate(p.due_date)}` : ''}</p>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent" style={{ width: `${p.progress}%` }} /></div>
              </div>
            ))}
          </Section>

          <p className="mt-10 text-center text-[11px] text-muted">{business.name} · Small steps. Real progress.</p>
        </main>
      )}
    </div>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-line p-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
      {sub && <p className="text-[11px] text-muted">{sub}</p>}
    </div>
  )
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="mt-8 break-inside-avoid-page"><h2 className="mb-2 text-base font-semibold">{title}</h2>{children}</section>
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="text-soft">{children}</p>
