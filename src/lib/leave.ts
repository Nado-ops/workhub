// Leave types, how many days a request uses, and the balance per type.
// The allowances themselves live in LEAVE_POLICY (src/lib/business.ts).
import { LEAVE_POLICY } from './business'
import { saHolidays } from './holidays'
import { todayISO } from './format'

export type LeaveType = keyof typeof LEAVE_POLICY

// Order here = order in the dropdown and in the balance card.
export const LEAVE_TYPES: LeaveType[] = ['annual', 'sick', 'family_responsibility', 'maternity', 'parental', 'unpaid']

export const LEAVE_LABEL: Record<LeaveType, string> = {
  annual: 'Annual leave',
  sick: 'Sick leave',
  family_responsibility: 'Family responsibility',
  maternity: 'Maternity leave (birth mother)',
  parental: 'Parental leave',
  unpaid: 'Unpaid leave',
}

// Always shown in the balance card. The rest only show once someone has used them,
// so nobody scrolls past maternity leave they'll never take.
const ALWAYS_SHOWN: LeaveType[] = ['annual', 'sick', 'family_responsibility']

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** Mon–Fri days between two dates (both included), skipping SA public holidays. */
export function workingDays(from: string, to: string) {
  let n = 0
  const holidays: Record<number, Record<string, string>> = {}
  for (const d = new Date(from + 'T12:00'); d <= new Date(to + 'T12:00'); d.setDate(d.getDate() + 1)) {
    const y = d.getFullYear()
    holidays[y] ??= saHolidays(y)
    if (d.getDay() !== 0 && d.getDay() !== 6 && !holidays[y][iso(d)]) n++
  }
  return n
}

/** How many days a request uses: working days for most leave, every day for maternity and parental leave. */
export function leaveDays(type: LeaveType, from: string, to: string) {
  if (LEAVE_POLICY[type].counts === 'calendar') {
    return Math.round((new Date(to + 'T12:00').getTime() - new Date(from + 'T12:00').getTime()) / 86_400_000) + 1
  }
  return workingDays(from, to)
}

/**
 * When the current cycle started.
 * Sick leave runs in 3-year cycles from the start date. If we don't know the start
 * date we use the last 36 months instead (HR & people → Started on fixes that).
 */
function cycleStart(cycle: string, startedOn: string | null, today: string) {
  const year = Number(today.slice(0, 4))
  if (cycle !== 'three_years') return `${year}-01-01`
  if (!startedOn) return `${year - 3}${today.slice(4)}`
  let start = startedOn
  while (`${Number(start.slice(0, 4)) + 3}${start.slice(4)}` <= today) start = `${Number(start.slice(0, 4)) + 3}${start.slice(4)}`
  return start
}

export interface LeaveRow { type: LeaveType; status: string; start_date: string; days: number | null }
export interface Balance {
  type: LeaveType
  label: string
  used: number              // approved days in this cycle
  waiting: number           // days still waiting for approval
  allowance: number | null  // null = no limit
  left: number | null
  period: string            // e.g. "this year", "3-year cycle since 1 Mar 2025"
}

/** One person's balance per leave type. Pass only that person's requests. */
// Maternity and parental leave are one shared pool since the Constitutional Court's Van Wyk judgment
// (3 Oct 2025): the balance shows a single "Parental leave" line that counts both types.
const POOLED: LeaveType[] = ['maternity', 'parental']

export function leaveBalances(rows: LeaveRow[], startedOn: string | null, today = todayISO()): Balance[] {
  return LEAVE_TYPES.filter((type) => type !== 'maternity').map((type) => {
    const rule = LEAVE_POLICY[type]
    const from = cycleStart(rule.cycle, startedOn, today)
    const counts = type === 'parental' ? POOLED : [type]
    const inCycle = rows.filter((r) => counts.includes(r.type) && r.start_date >= from)
    const sum = (status: string) => inCycle.filter((r) => r.status === status).reduce((s, r) => s + Number(r.days ?? 0), 0)
    const used = sum('approved')
    const waiting = sum('waiting')
    const period = rule.cycle === 'three_years'
      ? (startedOn ? `3-year cycle from ${new Date(from + 'T12:00').toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}` : 'last 3 years (add a start date for the exact cycle)')
      : rule.cycle === 'per_birth' ? '4 months + 10 days per birth, shared between parents · used this year' : 'this year'
    return {
      type, label: type === 'parental' ? 'Parental leave (incl. maternity)' : LEAVE_LABEL[type], used, waiting, allowance: rule.allowance,
      left: rule.allowance === null ? null : rule.allowance - used, period,
    }
  }).filter((b) => ALWAYS_SHOWN.includes(b.type) || b.used > 0 || b.waiting > 0)
}
