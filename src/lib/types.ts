// Shapes of the rows we read from Supabase.
// They mirror the tables in supabase/migrations/001_work_hub_schema.sql.

export type Role = 'admin' | 'staff' | 'client'
export type Priority = 'low' | 'normal' | 'high' | 'urgent'
export type TicketStatus = 'open' | 'in_progress' | 'waiting_on_client' | 'escalated' | 'resolved' | 'closed'

export interface Profile {
  id: string
  email: string | null
  full_name: string
  job_title: string | null
  role: Role
  client_id: string | null
  role_id?: string | null
  access_blocked_until?: string | null
  custom_role?: { name: string; permissions: Permission[] } | null // a custom role on top of "staff" (migration 013)
  /** Set while an admin uses "View as" (migration 029). Then role/client_id/custom_role above are the ones being viewed as. */
  view_as?: ViewAs | null
}

/** An admin's active "View as": who they're seeing Work Hub as, and until when. */
export interface ViewAs {
  until: string
  role: 'staff' | 'client'
  role_name: string | null
  client_name: string | null
}

// Extra powers a custom role can give a staff member (admins have them all).
export type Permission = 'finance' | 'hr' | 'websites' | 'announcements'
export const PERMISSIONS: { key: Permission; label: string; hint: string }[] = [
  { key: 'finance', label: 'Finance', hint: 'Quotes, invoices, claims, vendors and money reports' },
  { key: 'hr', label: 'HR', hint: 'Everyone’s leave, timesheets and HR documents; approvals' },
  { key: 'websites', label: 'Websites', hint: 'Connect client websites, settings, uploads, auto-mark' },
  { key: 'announcements', label: 'Announcements', hint: 'Post team news' },
]

export interface Client {
  id: string
  name: string
  plan: string | null
  monthly_fee: number | null
  support_hours_per_month: number | null
  billing_details?: string | null
  notes: string | null
  /** Private client (migration 029): only admins, and the client's own portal users, can see it or anything linked to it. */
  is_private?: boolean
  created_at: string
}

export interface Ticket {
  id: number
  client_id: string
  project_id: string | null
  title: string
  description: string | null
  priority: Priority
  status: TicketStatus
  assignee_id: string | null
  created_by: string | null
  due_at: string | null
  created_at: string
  updated_at: string
  external_source: 'freshdesk' | null // null = made in Work Hub (migration 025)
  external_id: string | null          // Freshdesk ticket number
  external_url: string | null         // open it in Freshdesk
}

export interface TicketMessage {
  id: string
  ticket_id: number
  author_id: string | null
  body: string
  is_internal: boolean
  created_at: string
  external_id: string | null     // 'fd:<id>' when it came from / went to Freshdesk
  external_author: string | null // the writer's name when they aren't a Work Hub user
}

export interface RemoteSession {
  id: string
  ticket_id: number | null
  client_id: string
  user_id: string
  tool: string
  started_at: string
  ended_at: string | null
  note: string | null
}

export type ProjectPhase = 'plan' | 'design' | 'build' | 'launch'
export type ProjectStatus = 'active' | 'on_hold' | 'done'
export type Decision = 'waiting' | 'approved' | 'declined'

export interface Project {
  id: string
  client_id: string | null
  name: string
  type: string | null
  phase: ProjectPhase
  progress: number
  status: ProjectStatus
  budget: number | null
  quoted_hours: number | null
  due_date: string | null
  waiting_on_client: boolean
  created_at: string
}

export interface Extra {
  id: string
  project_id: string | null
  client_id: string
  name: string
  note: string | null
  amount: number
  status: Decision
  decided_at: string | null
  created_at: string
}

export type DocKind = 'quote' | 'invoice'
export type DocStatus = 'draft' | 'sent' | 'accepted' | 'declined' | 'invoiced' | 'paid' | 'cancelled'

export interface Doc {
  id: string
  kind: DocKind
  number: string | null
  client_id: string
  project_id: string | null
  title: string | null
  status: DocStatus
  issue_date: string
  due_date: string | null
  include_vat: boolean
  vat_rate: number
  from_quote_id: string | null
  sent_at: string | null
  paid_at: string | null
  created_at: string
}

export interface DocLine {
  id?: string
  document_id?: string
  position: number
  description: string
  qty: number
  unit_price: number
}

export interface DocTotals { document_id: string; subtotal: number; vat: number; total: number }

export type ClaimStatus = 'waiting' | 'approved' | 'declined' | 'paid_back'

export interface Claim {
  id: string
  user_id: string
  client_id: string | null
  description: string
  category: string
  amount: number
  receipt_path: string | null
  status: ClaimStatus
  billed_invoice_id: string | null
  created_at: string
}
