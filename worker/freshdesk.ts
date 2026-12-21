// Freshdesk ↔ Work Hub (two-way). Database side: migration 025.
//
//   Freshdesk → Work Hub
//     • POST /api/freshdesk/webhook?secret=…   Freshdesk automations call this when a ticket is created or
//       updated (no login; protected by the secret). We never trust what the call says: we only take the
//       ticket number from it and fetch the ticket from Freshdesk ourselves.
//     • POST /api/freshdesk/sync               "Sync from Freshdesk" button (admins). Copies tickets in
//       small batches; the browser keeps calling until it's done.
//   Work Hub → Freshdesk (team only)
//     • POST /api/freshdesk/reply              a reply or internal note on a Freshdesk ticket
//     • POST /api/freshdesk/update             status, priority or assignee
//
// Cloudflare secrets: FRESHDESK_DOMAIN (e.g. yourcompany.freshdesk.com), FRESHDESK_API_KEY,
// FRESHDESK_WEBHOOK_SECRET. The API key never reaches the browser.
// Optional: FRESHDESK_ONLY — only copy tickets from one Freshdesk group or mailbox, e.g. "Technical Department".
// Matches a group name, a mailbox name, a mailbox email address or an id (not case-sensitive).
// Several can be listed with commas. Leave it out to copy every ticket.
import { serviceHeaders } from './users'

export interface FreshdeskEnv {
  SUPABASE_URL: string
  SUPABASE_SERVICE_ROLE_KEY?: string
  FRESHDESK_DOMAIN?: string
  FRESHDESK_API_KEY?: string
  FRESHDESK_WEBHOOK_SECRET?: string
  FRESHDESK_ONLY?: string
}

/** The parts of the logged-in database helper (worker/index.ts → Db) that we use. */
export interface FdDb {
  me: { id: string; role: 'admin' | 'staff' | 'client' }
  isStaff: boolean
  isAdmin: boolean
  get<T>(path: string): Promise<T[]>
  post(path: string, rows: unknown, prefer?: string): Promise<void>
  patch(path: string, values: unknown): Promise<void>
}

export class FdError extends Error {
  constructor(public status: number, message: string, public retryAfter?: number) { super(message) }
}

// Freshdesk's numbers for statuses and priorities (see migration 025 for the other direction)
const STATUS_TO_FD: Record<string, number> = { open: 2, in_progress: 2, escalated: 2, waiting_on_client: 3, resolved: 4, closed: 5 }
const PRIORITY_TO_FD: Record<string, number> = { low: 1, normal: 2, high: 3, urgent: 4 }
const BATCH = 25 // tickets per sync call — keeps each call under Cloudflare's limit on outgoing requests

// ---------------------------------------------------------------------------
// Talking to Freshdesk
// ---------------------------------------------------------------------------
interface FdTicket {
  id: number; subject: string; description_text?: string; status: number; priority: number
  created_at: string; updated_at: string; due_by: string | null; company_id: number | null; responder_id: number | null
  group_id?: number | null; email_config_id?: number | null
  spam?: boolean; deleted?: boolean
  requester?: { name?: string; email?: string }; company?: { id?: number; name?: string }
}
interface FdConversation { id: number; body_text: string; private: boolean; incoming: boolean; user_id: number | null; from_email: string | null; created_at: string }
interface FdAgent { id: number; contact: { name: string; email: string } }
interface FdGroup { id: number; name: string }
interface FdMailbox { id: number; name: string; to_email: string; group_id: number | null }

/** Which tickets to copy (FRESHDESK_ONLY). `null` = all of them. */
interface FdFilter { label: string; groupIds: Set<number>; mailboxIds: Set<number> }

class Freshdesk {
  readonly host: string
  private auth: string
  constructor(env: FreshdeskEnv) {
    if (!env.FRESHDESK_DOMAIN || !env.FRESHDESK_API_KEY) {
      throw new FdError(503, 'Freshdesk isn’t connected yet. Add FRESHDESK_DOMAIN and FRESHDESK_API_KEY in Cloudflare → workhub → Settings → Variables and Secrets (type Secret).')
    }
    // Accept "nano", "nano.freshdesk.com" or "https://nano.freshdesk.com/"
    const host = env.FRESHDESK_DOMAIN.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '').toLowerCase()
    this.host = host.includes('.') ? host : `${host}.freshdesk.com`
    this.auth = 'Basic ' + btoa(`${env.FRESHDESK_API_KEY.trim()}:X`) // Freshdesk: API key as the username, any password
  }

  ticketUrl(id: number | string) { return `https://${this.host}/a/tickets/${id}` }

  async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`https://${this.host}/api/v2/${path}`, {
      ...init, headers: { Authorization: this.auth, 'Content-Type': 'application/json' },
    })
    if (res.status === 429) {
      const wait = Number(res.headers.get('Retry-After') ?? 60)
      throw new FdError(429, `Freshdesk asked us to slow down. Try again in ${wait} seconds.`, wait)
    }
    if (res.status === 401) throw new FdError(502, 'Freshdesk didn’t accept the API key. Check FRESHDESK_API_KEY in Cloudflare.')
    if (!res.ok) {
      const text = await res.text()
      let detail = text.slice(0, 300)
      try { // Freshdesk explains validation errors field by field
        const j = JSON.parse(text) as { description?: string; errors?: { field: string; message: string }[] }
        if (j.errors?.length) detail = j.errors.map((e) => `${e.field}: ${e.message}`).join('; ')
        else if (j.description) detail = j.description
      } catch { /* not JSON */ }
      throw new FdError(502, `Freshdesk said no (${res.status}): ${detail}`)
    }
    return res.json() as Promise<T>
  }

  /** All agents, by id. Kept for 5 minutes so a sync doesn't ask every time. */
  private static agentCache: { host: string; at: number; byId: Map<number, FdAgent> } | null = null
  async agents(): Promise<Map<number, FdAgent>> {
    const c = Freshdesk.agentCache
    if (c && c.host === this.host && Date.now() - c.at < 5 * 60_000) return c.byId
    const byId = new Map<number, FdAgent>()
    for (let page = 1; page <= 5; page++) {
      const list = await this.call<FdAgent[]>(`agents?per_page=100&page=${page}`)
      list.forEach((a) => byId.set(a.id, a))
      if (list.length < 100) break
    }
    Freshdesk.agentCache = { host: this.host, at: Date.now(), byId }
    return byId
  }

  /** Freshdesk groups (teams) and mailboxes (support email addresses). */
  async groups() { return this.call<FdGroup[]>('groups?per_page=100') }
  async mailboxes() { return this.call<FdMailbox[]>('email_configs?per_page=100') }

  /**
   * Turns FRESHDESK_ONLY (e.g. "Technical Department") into group and mailbox ids.
   * If a name matches nothing, we stop with a clear message instead of quietly copying nothing.
   */
  private static filterCache: { key: string; at: number; filter: FdFilter } | null = null
  async filter(only: string | undefined): Promise<FdFilter | null> {
    const wanted = (only ?? '').split(',').map((w) => w.trim().toLowerCase()).filter(Boolean)
    if (wanted.length === 0) return null
    const key = `${this.host}|${wanted.join(',')}`
    const c = Freshdesk.filterCache
    if (c && c.key === key && Date.now() - c.at < 5 * 60_000) return c.filter

    const [groups, mailboxes] = await Promise.all([this.groups(), this.mailboxes()])
    const filter: FdFilter = { label: only!.trim(), groupIds: new Set(), mailboxIds: new Set() }
    const missing: string[] = []
    for (const w of wanted) {
      let found = false
      for (const g of groups) {
        if (g.name.toLowerCase() === w || String(g.id) === w) { filter.groupIds.add(g.id); found = true }
      }
      for (const m of mailboxes) {
        if (m.name.toLowerCase() === w || m.to_email.toLowerCase() === w || String(m.id) === w) { filter.mailboxIds.add(m.id); found = true }
      }
      if (!found) missing.push(w)
    }
    if (missing.length) {
      const names = [...groups.map((g) => g.name), ...mailboxes.map((m) => `${m.name} (${m.to_email})`)].join(', ')
      throw new FdError(400, `FRESHDESK_ONLY says "${missing.join(', ')}", but Freshdesk has no group or mailbox with that name. Freshdesk has: ${names || 'none'}.`)
    }
    Freshdesk.filterCache = { key, at: Date.now(), filter }
    return filter
  }

  async agentIdFor(email: string | null | undefined): Promise<number | null> {
    if (!email) return null
    for (const a of (await this.agents()).values()) if (a.contact.email?.toLowerCase() === email.toLowerCase()) return a.id
    return null
  }

  async conversations(ticketId: number): Promise<FdConversation[]> {
    const all: FdConversation[] = []
    for (let page = 1; page <= 3; page++) { // up to 300 replies/notes per ticket
      const list = await this.call<FdConversation[]>(`tickets/${ticketId}/conversations?per_page=100&page=${page}`)
      all.push(...list)
      if (list.length < 100) break
    }
    return all
  }
}

/** Should this ticket come into Work Hub? (in the chosen group, or sent to the chosen mailbox) */
function wanted(t: FdTicket, f: FdFilter | null) {
  if (t.spam || t.deleted) return false
  if (!f) return true
  return (t.group_id != null && f.groupIds.has(t.group_id)) || (t.email_config_id != null && f.mailboxIds.has(t.email_config_id))
}

/** One Freshdesk ticket in the shape freshdesk_save_tickets() expects. */
async function toItem(fd: Freshdesk, t: FdTicket, convs: FdConversation[]) {
  const agents = await fd.agents()
  return {
    id: String(t.id),
    url: fd.ticketUrl(t.id),
    subject: t.subject,
    description: t.description_text ?? null,
    status: t.status,
    priority: t.priority,
    created_at: t.created_at,
    updated_at: t.updated_at,
    due_by: t.due_by,
    company_id: t.company?.id ?? t.company_id ?? null,
    company_name: t.company?.name ?? null,
    requester_email: t.requester?.email ?? null,
    responder_email: t.responder_id ? agents.get(t.responder_id)?.contact.email ?? null : null,
    messages: convs.map((c) => {
      const agent = c.user_id ? agents.get(c.user_id) : undefined
      const fromClient = c.incoming || !agent
      return {
        id: c.id,
        body: c.body_text,
        private: c.private,
        author_email: agent?.contact.email ?? c.from_email ?? (fromClient ? t.requester?.email : null) ?? null,
        author_name: agent?.contact.name ?? (fromClient ? t.requester?.name : null) ?? c.from_email ?? 'Freshdesk',
        created_at: c.created_at,
      }
    }),
  }
}

/** Save tickets through the database function (service_role key — the browser can't call it). */
async function save(env: FreshdeskEnv, items: unknown[]) {
  if (!env.SUPABASE_SERVICE_ROLE_KEY) throw new FdError(503, 'Work Hub’s server is missing SUPABASE_SERVICE_ROLE_KEY (Cloudflare secret).')
  const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/freshdesk_save_tickets`, {
    method: 'POST', headers: serviceHeaders(env.SUPABASE_SERVICE_ROLE_KEY), body: JSON.stringify({ p_items: items }),
  })
  if (!res.ok) throw new FdError(500, `Database: ${(await res.text()).slice(0, 300)}`)
}

// ---------------------------------------------------------------------------
// Freshdesk → Work Hub
// ---------------------------------------------------------------------------

/** Compare two secrets without leaking how many characters matched. */
function sameSecret(a: string, b: string) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

/** POST /api/freshdesk/webhook?secret=…  body: {"ticket_id": "{{ticket.id}}"} */
export async function handleFreshdeskWebhook(request: Request, env: FreshdeskEnv): Promise<Response> {
  const reply = (status: number, text: string) => new Response(text, { status, headers: { 'Content-Type': 'text/plain' } })
  if (request.method !== 'POST') return reply(405, 'Use POST')
  const secret = new URL(request.url).searchParams.get('secret') ?? ''
  if (!env.FRESHDESK_WEBHOOK_SECRET || !sameSecret(secret, env.FRESHDESK_WEBHOOK_SECRET)) return reply(403, 'Wrong secret')

  const body = (await request.json().catch(() => ({}))) as { ticket_id?: unknown; freshdesk_webhook?: { ticket_id?: unknown } }
  const id = Number(body.ticket_id ?? body.freshdesk_webhook?.ticket_id)
  if (!Number.isInteger(id) || id <= 0) return reply(400, 'Send {"ticket_id": "{{ticket.id}}"}')

  try {
    const fd = new Freshdesk(env)
    const t = await fd.call<FdTicket>(`tickets/${id}?include=requester,company`)
    if (!wanted(t, await fd.filter(env.FRESHDESK_ONLY))) return reply(200, 'Skipped (spam, deleted or not in the chosen group)')
    await save(env, [await toItem(fd, t, await fd.conversations(t.id))])
    return reply(200, 'Saved')
  } catch (e) {
    // A non-2xx answer makes Freshdesk retry later, which is what we want if we were rate-limited.
    return reply(e instanceof FdError ? e.status : 500, e instanceof Error ? e.message : 'Failed')
  }
}

/**
 * POST /api/freshdesk/sync  { since?: ISO date, page?: number } — admins only.
 * Copies one batch of tickets changed since `since` (oldest first) and says where to continue.
 */
export async function freshdeskSync(db: FdDb, env: FreshdeskEnv, body: Record<string, unknown>) {
  if (!db.isAdmin) throw new FdError(403, 'Only admins can sync Freshdesk.')
  const fd = new Freshdesk(env)
  const since = typeof body.since === 'string' && !Number.isNaN(Date.parse(body.since)) ? new Date(body.since).toISOString() : '2000-01-01T00:00:00Z'
  const page = Math.max(1, Math.floor(Number(body.page) || 1))

  const tickets = await fd.call<FdTicket[]>(
    `tickets?updated_since=${encodeURIComponent(since)}&order_by=updated_at&order_type=asc&per_page=${BATCH}&page=${page}&include=requester,company,description`)
  const filter = await fd.filter(env.FRESHDESK_ONLY)
  const items = []
  for (const t of tickets) {
    if (!wanted(t, filter)) continue // other departments stay in Freshdesk only
    items.push(await toItem(fd, t, await fd.conversations(t.id)))
  }
  if (items.length) await save(env, items)

  const done = tickets.length < BATCH
  // Freshdesk stops paging after 300 pages; carry on from the last ticket's time instead.
  const next = done ? null : page >= 290 ? { since: tickets[tickets.length - 1].updated_at, page: 1 } : { since, page: page + 1 }
  return { saved: items.length, done, next }
}

// ---------------------------------------------------------------------------
// Work Hub → Freshdesk (team only)
// ---------------------------------------------------------------------------
interface LinkedTicket { id: number; external_source: string | null; external_id: string | null; assignee_id: string | null }

async function linkedTicket(db: FdDb, ticketId: unknown): Promise<LinkedTicket> {
  if (!db.isStaff) throw new FdError(403, 'Team only.')
  const id = Number(ticketId)
  if (!Number.isInteger(id)) throw new FdError(400, 'Which ticket?')
  const [t] = await db.get<LinkedTicket>(`tickets?id=eq.${id}&select=id,external_source,external_id,assignee_id`)
  if (!t) throw new FdError(404, 'Ticket not found.')
  if (t.external_source !== 'freshdesk' || !t.external_id) throw new FdError(400, 'This ticket isn’t from Freshdesk.')
  return t
}

async function emailOf(db: FdDb, profileId: string) {
  const [p] = await db.get<{ email: string | null; full_name: string | null }>(`profiles?id=eq.${profileId}&select=email,full_name`)
  return p ?? { email: null, full_name: null }
}

/** Plain text → the simple HTML Freshdesk expects (keeps line breaks, no tags from the user). */
const toHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\r?\n/g, '<br>')

/** POST /api/freshdesk/reply { ticket_id, body, internal } */
export async function freshdeskReply(db: FdDb, env: FreshdeskEnv, body: Record<string, unknown>) {
  const t = await linkedTicket(db, body.ticket_id)
  const text = String(body.body ?? '').trim()
  if (!text) throw new FdError(400, 'Write a message first.')
  if (text.length > 20000) throw new FdError(400, 'That message is too long.')
  const internal = Boolean(body.internal)

  const fd = new Freshdesk(env)
  const me = await emailOf(db, db.me.id)
  // Post it as you in Freshdesk, so the client sees your name (you need to be a Freshdesk agent with the same email).
  const agentId = await fd.agentIdFor(me.email)
  if (!agentId) throw new FdError(400, `${me.email ?? 'Your email'} isn’t an agent in Freshdesk. Add yourself as an agent with this email, then try again.`)

  const sent = await fd.call<{ id: number }>(
    internal ? `tickets/${t.external_id}/notes` : `tickets/${t.external_id}/reply`,
    { method: 'POST', body: JSON.stringify(internal ? { body: toHtml(text), private: true, user_id: agentId } : { body: toHtml(text), user_id: agentId }) },
  )
  // Save our copy now (Freshdesk's webhook may also send it — the same id means it's only kept once).
  await db.post('ticket_messages?on_conflict=external_id', {
    ticket_id: t.id, body: text, is_internal: internal, external_id: `fd:${sent.id}`, external_author: me.full_name ?? me.email,
  }, 'resolution=ignore-duplicates,return=minimal')
  return { ok: true }
}

/** POST /api/freshdesk/update { ticket_id, status?, priority?, assignee_id? } */
export async function freshdeskUpdate(db: FdDb, env: FreshdeskEnv, body: Record<string, unknown>) {
  const t = await linkedTicket(db, body.ticket_id)
  const fd = new Freshdesk(env)
  const toFd: Record<string, unknown> = {}
  const toWh: Record<string, unknown> = {}

  if (typeof body.status === 'string') {
    const code = STATUS_TO_FD[body.status]
    if (!code) throw new FdError(400, 'Unknown status.')
    toFd.status = code
    toWh.status = body.status
    toWh.external_status = code // so the next sync knows Freshdesk's status didn't change by itself
  }
  if (typeof body.priority === 'string') {
    const code = PRIORITY_TO_FD[body.priority]
    if (!code) throw new FdError(400, 'Unknown priority.')
    toFd.priority = code
    toWh.priority = body.priority
  }
  if ('assignee_id' in body) {
    const assignee = body.assignee_id ? String(body.assignee_id) : null
    if (assignee) {
      const person = await emailOf(db, assignee)
      const agentId = await fd.agentIdFor(person.email)
      if (!agentId) throw new FdError(400, `${person.full_name || person.email || 'That person'} isn’t an agent in Freshdesk. Add them as an agent with the same email first.`)
      toFd.responder_id = agentId
    } else {
      toFd.responder_id = null
    }
    toWh.assignee_id = assignee
  }
  if (Object.keys(toFd).length === 0) throw new FdError(400, 'Nothing to change.')

  // Freshdesk first: if it refuses (e.g. a required field is empty), Work Hub stays as it was.
  await fd.call(`tickets/${t.external_id}`, { method: 'PUT', body: JSON.stringify(toFd) })
  await db.patch(`tickets?id=eq.${t.id}`, toWh)
  return { ok: true }
}

/**
 * POST /api/freshdesk/channels — admins only. Lists Freshdesk's groups and mailboxes and which ones
 * FRESHDESK_ONLY picks, so the exact name can be checked from Work Hub.
 */
export async function freshdeskChannels(db: FdDb, env: FreshdeskEnv) {
  if (!db.isAdmin) throw new FdError(403, 'Only admins can see this.')
  const fd = new Freshdesk(env)
  const [groups, mailboxes] = await Promise.all([fd.groups(), fd.mailboxes()])
  let filter: FdFilter | null = null
  let problem: string | null = null
  try { filter = await fd.filter(env.FRESHDESK_ONLY) } catch (e) { problem = e instanceof Error ? e.message : String(e) }
  return {
    only: env.FRESHDESK_ONLY?.trim() || null,
    problem,
    groups: groups.map((g) => ({ id: g.id, name: g.name, picked: filter?.groupIds.has(g.id) ?? false })),
    mailboxes: mailboxes.map((m) => ({ id: m.id, name: m.name, email: m.to_email, picked: filter?.mailboxIds.has(m.id) ?? false })),
  }
}

/** Is Freshdesk set up? (for the screens) */
export const freshdeskConnected = (env: FreshdeskEnv) => Boolean(env.FRESHDESK_DOMAIN && env.FRESHDESK_API_KEY)
