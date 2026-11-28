import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../auth/AuthProvider'
import { CLIENT_STATUS_LABEL, ticketRef } from '../../lib/format'
import type { Ticket } from '../../lib/types'
import ColumnChart from '../../components/charts/ColumnChart'

type Flow = Pick<Ticket, 'created_at' | 'updated_at' | 'status'> & { resolved_at: string | null }

interface Project { id: string; name: string; phase: string; progress: number; due_date: string | null }

/** What a client sees first: their projects and open tickets. */
export default function ClientDashboard() {
  const { profile } = useAuth()
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [flow, setFlow] = useState<Flow[]>([])

  useEffect(() => {
    // No filter needed: the database only ever returns this client's own rows.
    supabase.from('tickets').select('*').not('status', 'in', '(resolved,closed)').order('created_at', { ascending: false })
      .then(({ data }) => setTickets((data as Ticket[] | null) ?? []))
    supabase.from('projects').select('id, name, phase, progress, due_date').eq('status', 'active').order('due_date')
      .then(({ data }) => setProjects((data as Project[] | null) ?? []))
    // Last 6 months of tickets, for the chart.
    const from = new Date(); from.setDate(1); from.setHours(0, 0, 0, 0); from.setMonth(from.getMonth() - 5)
    supabase.from('tickets').select('created_at, updated_at, status, resolved_at').or(`created_at.gte.${from.toISOString()},resolved_at.gte.${from.toISOString()}`)
      .then(({ data }) => setFlow((data as Flow[] | null) ?? []))
  }, [])

  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - (5 - i))
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    const solvedAt = (t: Flow) => t.resolved_at ?? (['resolved', 'closed'].includes(t.status) ? t.updated_at : '')
    return {
      label: d.toLocaleDateString('en-ZA', { month: 'short' }),
      raised: flow.filter((t) => t.created_at.startsWith(key)).length,
      solved: flow.filter((t) => solvedAt(t).startsWith(key)).length,
    }
  })

  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const first = (profile?.full_name || '').split(' ')[0]

  return (
    <div className="flex flex-col gap-4">
      <div className="pt-2">
        <h1 className="text-3xl font-semibold">{greeting}{first ? `, ${first}` : ''}</h1>
        <p className="mt-1 text-sm text-muted">
          {tickets.length === 0 ? 'You have no open tickets.' : `${tickets.length} open ${tickets.length === 1 ? 'ticket' : 'tickets'}.`}
          {' '}Need help? <Link to="/portal/tickets" className="text-accent-text">Raise a ticket</Link>.
        </p>
      </div>

      <div className="flex flex-wrap items-start gap-4">
        <section className="card min-w-0 flex-[1.2_1_420px] p-5">
          <h2 className="font-semibold">Project progress</h2>
          {projects.length === 0 && <p className="mt-3 text-sm text-muted">No active projects right now.</p>}
          {projects.map((p) => (
            <div key={p.id} className="mt-4 border-t border-line pt-4">
              <div className="flex justify-between gap-2 text-sm">
                <span className="font-medium">{p.name}</span>
                <span className="text-muted capitalize">{p.phase} phase · {p.progress}%</span>
              </div>
              <div className="mt-2 h-2 rounded bg-raised"><div className="h-2 rounded bg-accent" style={{ width: `${p.progress}%` }} /></div>
              {p.due_date && <p className="mt-1.5 text-xs text-muted">Due {new Date(p.due_date).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}</p>}
            </div>
          ))}
        </section>

        <section className="card min-w-0 flex-[1_1_320px] p-5">
          <h2 className="font-semibold">Open tickets</h2>
          {tickets.length === 0 && <p className="mt-3 text-sm text-muted">All sorted.</p>}
          {tickets.map((t) => (
            <Link key={t.id} to={`/portal/tickets/${t.id}`} className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3 no-underline text-text">
              <span className="min-w-0"><span className="block text-sm font-medium">{t.title}</span><span className="text-xs text-muted">{ticketRef(t.id)}</span></span>
              <span className="text-xs text-soft">{CLIENT_STATUS_LABEL[t.status]}</span>
            </Link>
          ))}
        </section>
      </div>

      <section className="card p-5">
        <h2 className="font-semibold">Your tickets per month</h2>
        <p className="mb-3 text-xs text-muted">Raised by your team and solved by ours, last 6 months</p>
        <ColumnChart labels={months.map((m) => m.label)} unit=" tickets" empty="No tickets in the last 6 months."
          series={[{ name: 'Raised', values: months.map((m) => m.raised) }, { name: 'Solved', values: months.map((m) => m.solved) }]} />
      </section>
    </div>
  )
}
