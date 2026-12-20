import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import type { Claim, ClaimStatus, Client, Doc, DocKind, DocLine, DocTotals } from '../../lib/types'
import { rand, shortDate, todayISO } from '../../lib/format'
import { useBusiness } from '../../lib/business'
import Tabs from '../../components/Tabs'
import { STATUS_TEXT, STATUS_TONE, docStatus } from '../../lib/finance'
import { openFile } from '../../lib/files'
import { X } from 'lucide-react'

type DocRow = Doc & { client: { name: string } | null }
type ClaimRow = Claim & {
  person: { full_name: string } | null
  client: { name: string } | null
  invoice: { number: string | null } | null // the invoice this claim was billed on, if any
}
type Tab = 'invoice' | 'quote' | 'claims'

/** Finance (admins + the "finance" power, migration 013): quotes, invoices and staff claims. */
export default function Finance() {
  const [docs, setDocs] = useState<DocRow[]>([])
  const [totals, setTotals] = useState<Record<string, DocTotals>>({})
  const [claims, setClaims] = useState<ClaimRow[]>([])
  const [clients, setClients] = useState<Pick<Client, 'id' | 'name'>[]>([])
  const [tab, setTab] = useState<Tab>('invoice')
  const [builder, setBuilder] = useState<BuilderStart | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [converting, setConverting] = useState<string | null>(null)

  async function load() {
    const [d, t, c] = await Promise.all([
      supabase.from('documents').select('*, client:clients(name)').order('created_at', { ascending: false }),
      supabase.from('document_totals').select('*'),
      supabase.from('claims').select('*, person:profiles(full_name), client:clients(name), invoice:documents!claims_billed_invoice_id_fkey(number)').order('created_at', { ascending: false }),
    ])
    if (d.error) setError(d.error.message)
    setDocs((d.data as DocRow[] | null) ?? [])
    setTotals(Object.fromEntries(((t.data as DocTotals[] | null) ?? []).map((x) => [x.document_id, x])))
    setClaims((c.data as ClaimRow[] | null) ?? [])
  }
  useEffect(() => {
    load()
    supabase.from('clients').select('id, name').order('name').then(({ data }) => setClients(data ?? []))
  }, [])

  const total = (id: string) => Number(totals[id]?.total ?? 0)
  const invoices = docs.filter((d) => d.kind === 'invoice')
  const quotes = docs.filter((d) => d.kind === 'quote')
  const unpaid = invoices.filter((d) => d.status === 'sent')
  const overdue = unpaid.filter((d) => docStatus(d) === 'overdue')
  const openQuotes = quotes.filter((d) => d.status === 'sent')
  const monthStart = todayISO().slice(0, 8) + '01'
  const paidThisMonth = invoices.filter((d) => d.status === 'paid' && (d.paid_at ?? '') >= monthStart)
  const sum = (list: Doc[]) => list.reduce((s, d) => s + total(d.id), 0)

  async function act(fn: () => PromiseLike<{ error: { message: string } | null }>) {
    setError(null)
    const { error } = await fn()
    if (error) setError(error.message)
    else load()
  }

  async function convertToInvoice(q: DocRow) {
    if (converting) return
    setConverting(q.id)
    setError(null)
    try {
      // One database transaction copies the lines and marks the quote invoiced.
      // Retrying returns the existing invoice instead of creating another one.
      const { error } = await supabase.rpc('convert_quote_to_invoice', { p_quote: q.id })
      if (error) { setError(error.message); return }
      setTab('invoice')
      await load()
    } finally {
      setConverting(null)
    }
  }

  async function editDraft(d: DocRow) {
    const { data } = await supabase.from('document_lines').select('*').eq('document_id', d.id).order('position')
    setBuilder({ doc: d, lines: (data as DocLine[] | null) ?? [] })
  }

  const shown = tab === 'invoice' ? invoices : quotes

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
        <div>
          <h1 className="text-2xl font-semibold">Finance</h1>
          <p className="mt-1 text-sm text-muted">Quotes, invoices and staff claims. Only admins and people with the Finance power see this page.</p>
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={() => setBuilder({ kind: 'quote' })}>+ New quote</button>
          <button className="btn-primary" onClick={() => setBuilder({ kind: 'invoice' })}>+ New invoice</button>
        </div>
      </div>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
        <Kpi label="Waiting to be paid" value={rand(sum(unpaid))} sub={`${unpaid.length} invoices`} />
        <Kpi label="Overdue" value={rand(sum(overdue))} sub={overdue.map((d) => d.client?.name).filter(Boolean).slice(0, 2).join(', ') || 'None'} danger={overdue.length > 0} />
        <Kpi label="Quotes waiting for a yes" value={rand(sum(openQuotes))} sub={`${openQuotes.length} sent`} />
        <Kpi label="Paid this month" value={rand(sum(paidThisMonth))} sub={`${paidThisMonth.length} invoices`} />
      </div>

      {error && <p className="text-sm text-danger">{error}</p>}

      {builder && (
        <DocBuilder
          key={builder.doc?.id ?? builder.kind}
          start={builder}
          clients={clients}
          onDone={() => { setBuilder(null); load() }}
          onClose={() => setBuilder(null)}
        />
      )}

      <section className="card overflow-hidden">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: 'invoice', label: 'Invoices', count: invoices.length },
            { key: 'quote', label: 'Quotes', count: quotes.length },
            { key: 'claims', label: 'Claims', count: claims.filter((c) => c.status === 'waiting').length + ' new' },
          ]}
        />

        {tab !== 'claims' && (
          shown.length === 0 ? <p className="p-5 text-sm text-muted">Nothing here yet.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[860px] border-collapse">
                <thead><tr><th className="th">Number</th><th className="th">Client</th><th className="th">For</th><th className="th">Amount</th><th className="th">Status</th><th className="th"></th></tr></thead>
                <tbody>
                  {shown.map((d) => {
                    const s = docStatus(d)
                    return (
                      <tr key={d.id}>
                        <td className="td text-soft">{d.number}</td>
                        <td className="td">{d.client?.name}</td>
                        <td className="td text-soft">{d.title || '—'}<p className="text-xs text-muted">{d.kind === 'invoice' ? 'Due' : 'Valid until'} {shortDate(d.due_date)}</p></td>
                        <td className="td font-semibold">{rand(total(d.id))}</td>
                        <td className="td"><span className={`pill ${STATUS_TONE[s]}`}>● {STATUS_TEXT[s]}</span></td>
                        <td className="td">
                          <div className="flex flex-wrap justify-end gap-2">
                            <Link to={`/print/doc/${d.id}`} className="btn-ghost h-8 px-3 text-xs no-underline">PDF</Link>
                            {d.status === 'draft' && (
                              <>
                                <button className="btn-ghost h-8 px-3 text-xs" onClick={() => editDraft(d)}>Edit</button>
                                <button className="btn-ghost h-8 px-3 text-xs" onClick={() => act(() => supabase.from('documents').delete().eq('id', d.id))}>Delete</button>
                                <button className="btn-primary h-8 px-3 text-xs" onClick={() => act(() => supabase.from('documents').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', d.id))}>Send to client</button>
                              </>
                            )}
                            {d.kind === 'invoice' && d.status === 'sent' && (
                              <button className="btn-ghost h-8 px-3 text-xs text-accent-text" onClick={() => act(() => supabase.from('documents').update({ status: 'paid', paid_at: new Date().toISOString() }).eq('id', d.id))}>Mark paid</button>
                            )}
                            {d.kind === 'quote' && d.status === 'accepted' && (
                              <button className="btn-primary h-8 px-3 text-xs" disabled={!!converting} onClick={() => convertToInvoice(d)}>{converting === d.id ? 'Converting…' : 'Turn into invoice'}</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {tab === 'claims' && <ClaimsTable claims={claims} editorOpen={!!builder} onChange={load} onError={setError} />}
      </section>
    </div>
  )
}

/** A figure card like the reference: icon in a dark circle, a big number, then what it means. */
function Kpi({ label, value, sub, danger }: { label: string; value: string; sub: string; danger?: boolean }) {
  // Pick a small icon from the card's wording.
  const icon = /overdue/i.test(label) ? 'M12 8v5M12 16h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z'
    : /quote/i.test(label) ? 'M7 3h7l5 5v13H7ZM14 3v5h5M10 13h6M10 17h4'
    : /paid|waiting/i.test(label) ? 'M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z'
    : 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM15 9h-4a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H9M12 6v2M12 16v2'
  return (
    <div className={`card p-5 ${danger ? 'border-danger/40' : ''}`}>
      <div className="flex items-start justify-between">
        <span className={`grid size-9 place-items-center rounded-full ${danger ? 'bg-danger-soft text-danger' : 'bg-white/[0.07] text-soft'}`}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={icon} /></svg>
        </span>
        {danger && <span className="rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">Needs action</span>}
      </div>
      <p className={`mt-4 text-3xl font-bold tracking-tight tabular-nums ${danger ? 'text-danger' : ''}`}>{value}</p>
      <p className="mt-1 text-sm font-semibold">{label}</p>
      <p className="mt-0.5 text-xs text-muted">{sub}</p>
    </div>
  )
}

// editorOpen: the quote/invoice editor above is open. Its "Save" replaces ALL lines of that draft
// with what's on screen, so a claim added now would be wiped out. We block billing until it's closed.
function ClaimsTable({ claims, editorOpen, onChange, onError }: { claims: ClaimRow[]; editorOpen: boolean; onChange: () => void; onError: (m: string) => void }) {
  async function setStatus(c: ClaimRow, status: ClaimStatus) {
    const { error } = await supabase.from('claims').update({ status }).eq('id', c.id)
    if (error) onError(error.message)
    else onChange()
  }
  // Put a client claim on that client's draft invoice (database function, migration 024)
  async function billToClient(c: ClaimRow) {
    const { error } = await supabase.rpc('bill_claim_to_invoice', { p_claim: c.id })
    if (error) onError(error.message)
    else onChange()
  }
  const tone: Record<ClaimStatus, string> = { waiting: 'bg-warn-soft text-warn', approved: 'bg-info-soft text-info', paid_back: 'bg-success-soft text-success', declined: 'bg-raised text-muted' }
  const text: Record<ClaimStatus, string> = { waiting: 'Waiting', approved: 'Approved', paid_back: 'Paid back', declined: 'Declined' }
  const waiting = claims.filter((c) => c.status === 'waiting').reduce((s, c) => s + Number(c.amount), 0)
  const owed = claims.filter((c) => c.status === 'approved').reduce((s, c) => s + Number(c.amount), 0)

  return (
    <>
      <p className="flex flex-wrap gap-x-5 gap-y-1 px-5 pt-4 pb-1 text-sm text-soft">
        <span>To approve: <b className="text-warn">{rand(waiting)}</b></span>
        <span>To pay back: <b className="text-text">{rand(owed)}</b></span>
        <span className="text-muted">Staff submit claims from HR → My HR → My claims.</span>
        {editorOpen && <span className="text-warn">Save or close the invoice editor before adding claims to an invoice.</span>}
      </p>
      {claims.length === 0 ? <p className="p-5 text-sm text-muted">No claims yet.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse">
            <thead><tr><th className="th">Who</th><th className="th">For</th><th className="th">Bill to</th><th className="th">Amount</th><th className="th">Status</th><th className="th"></th></tr></thead>
            <tbody>
              {claims.map((c) => (
                <tr key={c.id}>
                  <td className="td">{c.person?.full_name || '—'}</td>
                  <td className="td">{c.description}<p className="text-xs text-muted">{c.category} · {shortDate(c.created_at)}
                    {c.receipt_path ? <> · <button className="cursor-pointer text-accent-text" onClick={() => openFile('receipts', c.receipt_path!)}>receipt</button></> : <span className="text-warn"> · no receipt</span>}</p></td>
                  <td className="td text-soft">{c.client?.name ?? 'Internal'}
                    {c.billed_invoice_id && <p className="text-xs text-success">On {c.invoice?.number ?? 'invoice'}</p>}</td>
                  <td className="td font-semibold">{rand(Number(c.amount))}</td>
                  <td className="td"><span className={`pill ${tone[c.status]}`}>● {text[c.status]}</span></td>
                  <td className="td">
                    <div className="flex justify-end gap-2">
                      {c.status === 'waiting' && (
                        <>
                          <button className="btn-ghost h-8 px-3 text-xs" onClick={() => setStatus(c, 'declined')}>Decline</button>
                          <button className="btn-primary h-8 px-3 text-xs" onClick={() => setStatus(c, 'approved')}>Approve</button>
                        </>
                      )}
                      {c.client_id && !c.billed_invoice_id && (c.status === 'approved' || c.status === 'paid_back') && (
                        <button className="btn-ghost h-8 px-3 text-xs" disabled={editorOpen} onClick={() => billToClient(c)}
                          title={editorOpen ? 'Save or close the invoice editor first' : "Adds this cost to the client's draft invoice"}>Add to invoice</button>
                      )}
                      {c.status === 'approved' && <button className="btn-ghost h-8 px-3 text-xs text-accent-text" onClick={() => setStatus(c, 'paid_back')}>Mark paid back</button>}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

interface BuilderStart { kind?: DocKind; doc?: DocRow; lines?: DocLine[] }
interface EditLine { key: number; description: string; qty: string; unit_price: string }

/** Create or edit a quote / invoice, with a live preview of what the client will see. */
function DocBuilder({
  start, clients, onDone, onClose,
}: { start: BuilderStart; clients: Pick<Client, 'id' | 'name'>[]; onDone: () => void; onClose: () => void }) {
  const editing = start.doc ?? null
  const [documentId] = useState(() => editing?.id ?? crypto.randomUUID())
  const business = useBusiness()
  const [kind, setKind] = useState<DocKind>(editing?.kind ?? start.kind ?? 'invoice')
  const [clientId, setClientId] = useState(editing?.client_id ?? '')
  const [title, setTitle] = useState(editing?.title ?? '')
  const [dueDate, setDueDate] = useState(editing?.due_date ?? todayISO(7))
  const [vat, setVat] = useState(editing?.include_vat ?? true)
  // Quotes: how much the client pays before any work starts. New quotes default to 50% (Nadeem's rule).
  const [deposit, setDeposit] = useState(editing?.deposit_percent ?? 50)
  const [lines, setLines] = useState<EditLine[]>(
    start.lines?.length
      ? start.lines.map((l, i) => ({ key: i, description: l.description, qty: String(l.qty), unit_price: String(l.unit_price) }))
      : [{ key: 0, description: '', qty: '1', unit_price: '' }],
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const num = (v: string) => Number(v.replace(',', '.')) || 0
  const subtotal = lines.reduce((s, l) => s + num(l.qty) * num(l.unit_price), 0)
  const vatAmount = vat ? Math.round(subtotal * 0.15 * 100) / 100 : 0
  const total = subtotal + vatAmount
  const depositAmount = kind === 'quote' ? Math.round(total * deposit) / 100 : 0
  const clientName = clients.find((c) => c.id === clientId)?.name ?? 'Choose a client'
  const setLine = (key: number, field: keyof EditLine, value: string) =>
    setLines((cur) => cur.map((l) => (l.key === key ? { ...l, [field]: value } : l)))

  async function save(send: boolean) {
    if (busy) return
    if (!clientId) { setError('Choose a client first.'); return }
    const clean = lines.filter((l) => l.description.trim())
    if (clean.length === 0) { setError('Add at least one item.'); return }
    if (clean.some((l) => !Number.isFinite(Number(l.qty.replace(',', '.'))) || num(l.qty) <= 0
      || !l.unit_price.trim() || !Number.isFinite(Number(l.unit_price.replace(',', '.'))) || num(l.unit_price) < 0)) {
      setError('Each item needs a positive quantity and a price of zero or more.'); return
    }
    setBusy(true)
    setError(null)
    const { data: savedId, error } = await supabase.rpc('save_document', {
      p_id: documentId, p_kind: kind, p_client: clientId, p_title: title.trim() || clean[0].description.trim(),
      p_due_date: dueDate || null, p_include_vat: vat, p_send: send,
      p_lines: clean.map((l) => ({ description: l.description.trim(), qty: num(l.qty), unit_price: num(l.unit_price) })),
    })
    if (error) { setBusy(false); setError(error.message); return }
    // The deposit is saved straight after (save_document doesn't know about it). Invoices never carry one.
    const { error: depErr } = await supabase.from('documents')
      .update({ deposit_percent: kind === 'quote' ? deposit : 0 }).eq('id', (savedId as string | null) ?? documentId)
    setBusy(false)
    // Until migration 031 is run the column doesn't exist yet: the quote is still saved, just without a deposit.
    const notSetUpYet = depErr?.message.includes('deposit_percent')
    if (depErr && !notSetUpYet) { setError(`Saved, but the deposit couldn't be stored: ${depErr.message}`); return }
    onDone()
  }

  const seg = (on: boolean) => `h-8 cursor-pointer rounded-lg px-3.5 text-sm ${on ? 'bg-raised font-semibold text-text' : 'text-muted'}`

  return (
    <div className="flex flex-wrap items-start gap-4">
      <section aria-label="Create document" className="card flex min-w-0 flex-[1.2_1_460px] flex-col gap-3.5 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{editing ? `Edit ${editing.number}` : `New ${kind}`}</h2>
          <div className="flex items-center gap-2">
            {!editing && (
              <div role="group" aria-label="Document type" className="flex gap-1 rounded-xl bg-well p-1">
                <button aria-pressed={kind === 'quote'} className={seg(kind === 'quote')} onClick={() => setKind('quote')}>Quote</button>
                <button aria-pressed={kind === 'invoice'} className={seg(kind === 'invoice')} onClick={() => setKind('invoice')}>Invoice</button>
              </div>
            )}
            <button className="btn-ghost h-9" onClick={onClose}>Close</button>
          </div>
        </div>

        <div className="flex flex-wrap gap-3">
          <label className="label flex-[2_1_200px]">Client
            <select className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="">Choose…</option>
              {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="label flex-[1_1_150px]">{kind === 'invoice' ? 'Payment due' : 'Valid until'}
            <input className="input" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <label className="label basis-full">Title (optional)
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Homepage redesign — 50% deposit" />
          </label>
        </div>
        <p className="text-xs text-muted">Sending puts it in this client's portal under Quotes &amp; invoices. Only people from this client can see it.</p>

        <div className="grid grid-cols-[minmax(160px,1fr)_64px_110px_100px_36px] gap-2 text-[11px] tracking-widest text-muted">
          <span>ITEM</span><span>QTY</span><span>PRICE (R)</span><span className="text-right">TOTAL</span><span />
        </div>
        {lines.map((l) => (
          <div key={l.key} className="grid grid-cols-[minmax(160px,1fr)_64px_110px_100px_36px] items-center gap-2">
            <input aria-label="Item" className="input h-10 min-w-0" value={l.description} onChange={(e) => setLine(l.key, 'description', e.target.value)} placeholder="What is it for?" />
            <input aria-label="Quantity" className="input h-10 min-w-0 px-2" inputMode="decimal" value={l.qty} onChange={(e) => setLine(l.key, 'qty', e.target.value)} />
            <input aria-label="Price" className="input h-10 min-w-0 px-2" inputMode="decimal" value={l.unit_price} onChange={(e) => setLine(l.key, 'unit_price', e.target.value)} />
            <span className="text-right text-sm font-semibold">{rand(num(l.qty) * num(l.unit_price))}</span>
            <button aria-label="Remove item" className="h-9 w-9 cursor-pointer rounded-lg text-muted hover:text-text" onClick={() => setLines((cur) => cur.filter((x) => x.key !== l.key))}><X size={15} strokeWidth={1.75} aria-hidden="true" className="mx-auto" /></button>
          </div>
        ))}
        <button
          className="btn h-9 w-fit border border-dashed border-line-2 font-normal text-soft"
          onClick={() => setLines((cur) => [...cur, { key: Math.max(0, ...cur.map((x) => x.key)) + 1, description: '', qty: '1', unit_price: '' }])}
        >
          + Add item
        </button>

        <label className="flex items-center gap-2.5 text-sm text-soft">
          <input type="checkbox" className="h-4 w-4 accent-accent" checked={vat} onChange={(e) => setVat(e.target.checked)} />
          Add VAT (15%) — turn off if you're not VAT-registered
        </label>
        {kind === 'quote' && (
          <label className="label">Deposit before work starts
            <select className="input" value={deposit} onChange={(e) => setDeposit(Number(e.target.value))}>
              <option value={0}>No deposit</option>
              <option value={25}>25% upfront</option>
              <option value={50}>50% upfront</option>
              <option value={100}>Full amount upfront</option>
            </select>
          </label>
        )}
        <div className="grid gap-1.5 border-t border-line pt-3 text-sm">
          <div className="flex justify-between"><span className="text-soft">Subtotal</span><span>{rand(subtotal)}</span></div>
          <div className="flex justify-between"><span className="text-soft">VAT</span><span>{rand(vatAmount)}</span></div>
          <div className="flex justify-between text-lg font-semibold"><span>Total</span><span>{rand(subtotal + vatAmount)}</span></div>
          {depositAmount > 0 && <div className="flex justify-between font-semibold text-accent-text"><span>Deposit to start ({deposit}%)</span><span>{rand(depositAmount)}</span></div>}
        </div>
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button className="btn-ghost" disabled={busy} onClick={() => save(false)}>Save draft</button>
          <button className="btn-primary" disabled={busy} onClick={() => save(true)}>Send {kind} to client</button>
        </div>
      </section>

      <section aria-label="Preview" className="flex min-w-0 flex-[1_1_360px] flex-col gap-3 rounded-2xl border border-line bg-raised p-6 text-text">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs tracking-wider text-muted">{(business.name || 'Your business name')}</p>
            <p className="mt-1 text-2xl font-bold">{kind === 'invoice' ? (business.vat_number && vat ? 'TAX INVOICE' : 'INVOICE') : 'QUOTE'}</p>
            <p className="text-xs text-muted">{editing?.number ?? 'Number given when saved'} · {shortDate(todayISO())}</p>
          </div>
          <div className="text-right text-xs"><p className="text-muted">For</p><b className="text-sm">{clientName}</b></div>
        </div>
        <div className="border-t border-line" />
        {lines.filter((l) => l.description.trim()).map((l) => (
          <div key={l.key} className="flex justify-between gap-3 text-sm">
            <span>{l.description} <span className="text-muted">× {l.qty}</span></span>
            <b>{rand(num(l.qty) * num(l.unit_price))}</b>
          </div>
        ))}
        <div className="grid gap-1 border-t border-line pt-2.5 text-sm">
          <div className="flex justify-between"><span>Subtotal</span><span>{rand(subtotal)}</span></div>
          <div className="flex justify-between"><span>VAT</span><span>{rand(vatAmount)}</span></div>
          <div className="flex justify-between text-base font-bold"><span>Total</span><span>{rand(subtotal + vatAmount)}</span></div>
          {depositAmount > 0 && <div className="flex justify-between font-semibold"><span>Deposit to start ({deposit}%)</span><span>{rand(depositAmount)}</span></div>}
        </div>
        <p className="rounded-lg border border-line bg-panel p-2.5 text-xs leading-relaxed text-soft">
          {kind === 'invoice'
            ? `Please pay by EFT by ${shortDate(dueDate)}, using the invoice number as the reference. ${business.bank_details ?? ''}`
            : `This quote is valid until ${shortDate(dueDate)}. You can accept it in your portal.${depositAmount > 0
              ? ` Work starts only once the ${deposit === 100 ? 'full amount' : `${deposit}% deposit`} of ${rand(depositAmount)} is paid.` : ''}`}
        </p>
      </section>
    </div>
  )
}
