import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { canDo, useAuth } from '../../auth/AuthProvider'
import {
  Baby, BriefcaseBusiness, CalendarCheck, CalendarOff, HeartHandshake, Info, Palmtree, Stethoscope, type LucideIcon,
} from 'lucide-react'

/**
 * Leave rules (team): South African leave law in plain English, so everyone knows
 * what they're entitled to, what's paid and what isn't.
 *
 * Source: the Basic Conditions of Employment Act (BCEA), plus the Constitutional Court's
 * parental leave judgment of 3 October 2025 (Van Wyk v Minister of Employment and Labour).
 * These are the LEGAL MINIMUMS. A contract or company policy may give more, never less.
 * Checked December 2026. If the law changes, update the RULES list below.
 */

interface Rule {
  id: string
  icon: LucideIcon
  title: string
  paid: 'Paid by your employer' | 'Unpaid by employer, claim from UIF' | 'Unpaid'
  amount: string
  who: string
  points: string[]
}

const RULES: Rule[] = [
  {
    id: 'annual',
    icon: Palmtree,
    title: 'Annual leave',
    paid: 'Paid by your employer',
    amount: '21 consecutive days per 12-month leave cycle. For a 5-day week that’s 15 working days.',
    who: 'All employees covered by the BCEA.',
    points: [
      'By agreement it can instead build up as 1 day for every 17 days worked (or 1 hour for every 17 hours).',
      'Your employer must let you take it no later than 6 months after the end of the leave cycle.',
      'It can’t be paid out instead of being taken. The only exception is leave still owed when you leave the job.',
      'Public holidays during your leave don’t count as leave days. Work Hub already skips them.',
    ],
  },
  {
    id: 'sick',
    icon: Stethoscope,
    title: 'Sick leave',
    paid: 'Paid by your employer',
    amount: '6 weeks over a 36-month cycle. For a 5-day week that’s 30 working days per 3 years.',
    who: 'All employees covered by the BCEA.',
    points: [
      'In your first 6 months of work you get 1 day of paid sick leave for every 26 days worked.',
      'Your employer may ask for a medical certificate if you’re off sick for more than 2 days in a row, or more than twice in 8 weeks.',
      'The cycle starts on the day you started work, not on 1 January. Ask HR to add your start date so Work Hub counts it correctly.',
    ],
  },
  {
    id: 'family',
    icon: HeartHandshake,
    title: 'Family responsibility leave',
    paid: 'Paid by your employer',
    amount: '3 days per year.',
    who: 'Employees who have worked here for longer than 4 months and work at least 4 days a week.',
    points: [
      'For when your child (under 18) is sick.',
      'For the death of your spouse or life partner, parent, adoptive parent, grandparent, child, adopted child, grandchild or sibling. Aunts, uncles, cousins and in-laws aren’t covered.',
      'You can take a whole day or part of a day.',
      'Your employer may ask for reasonable proof, for example a doctor’s note or a death certificate.',
      'Unused days don’t carry over to next year and aren’t paid out.',
      'It is NOT for your own illness: that’s sick leave.',
      'It is NOT for the birth of your child: that’s maternity or parental leave.',
    ],
  },
  {
    id: 'parental',
    icon: Baby,
    title: 'Maternity and parental leave',
    paid: 'Unpaid by employer, claim from UIF',
    amount: 'Parents together share 4 months and 10 days. A single parent, or the only employed parent, gets 4 consecutive months.',
    who: 'Birth, adoptive and commissioning (surrogacy) parents, whatever their gender. Adoption counts for a child under 2.',
    points: [
      'This follows the Constitutional Court ruling of 3 October 2025. It applies until Parliament changes the law.',
      'Two employed parents can split the leave between them, at the same time or one after the other.',
      'A birth mother may start up to 4 weeks before the expected birth, and may not work for 6 weeks after the birth unless a doctor or midwife says she’s fit to.',
      'By law your employer doesn’t have to pay you for this leave, but you can claim benefits from the UIF. Check your contract: some employers top up pay.',
      'Tell your employer in writing, as early as you can.',
    ],
  },
  {
    id: 'unpaid',
    icon: CalendarOff,
    title: 'Unpaid leave',
    paid: 'Unpaid',
    amount: 'No fixed amount. It’s only by agreement with your employer.',
    who: 'Anyone, if the employer agrees.',
    points: [
      'It’s not a legal right. Ask first, and get the approval in Work Hub before you go.',
      'You aren’t paid for these days.',
    ],
  },
  {
    id: 'holidays',
    icon: CalendarCheck,
    title: 'Public holidays',
    paid: 'Paid by your employer',
    amount: 'South Africa’s public holidays are paid days off.',
    who: 'All employees.',
    points: [
      'If you work on a public holiday, you must be paid double your normal pay, or get time off by agreement.',
      'Work Hub’s calendar shows every public holiday.',
    ],
  },
]

/** What the law asks of managers (the employer). Shown to admins and people with the HR power. */
const DUTIES: { title: string; points: string[] }[] = [
  {
    title: 'Annual leave',
    points: [
      'Grant each person’s full annual leave no later than 6 months after their leave cycle ends.',
      'Agree the dates with the person. If you can’t agree, the employer decides when it’s taken.',
      'Pay leave at their normal rate, before the leave starts (or on the usual pay day if you’ve agreed that).',
      'Don’t let anyone work during their annual leave, and don’t pay money instead of leave. Only leave still owed when someone leaves gets paid out.',
    ],
  },
  {
    title: 'Sick leave',
    points: [
      'Pay sick leave up to the person’s entitlement.',
      'You may only insist on a medical certificate if they’re off for more than 2 days in a row, or more than twice in 8 weeks.',
      'In someone’s first 6 months, they earn 1 day for every 26 days worked.',
    ],
  },
  {
    title: 'Family responsibility leave',
    points: [
      'Give the 3 days a year to everyone who qualifies, separate from annual leave. Never take it off their annual leave.',
      'You may ask for reasonable proof, such as a doctor’s note or death certificate. Apply the same standard to everyone.',
      'It covers a sick child under 18 and the death of close family only. The employee’s own illness is sick leave, and the birth of a child is maternity or parental leave.',
    ],
  },
  {
    title: 'Maternity and parental leave',
    points: [
      'Parents share 4 months and 10 days. You can’t refuse it, and you can’t make a birth mother work in the 6 weeks after the birth unless a doctor or midwife clears her.',
      'Never treat someone worse for being pregnant or taking parental leave. Dismissing someone for that is automatically unfair under the Labour Relations Act.',
      'Help them claim from the UIF: they’ll need the employer’s UI-19 and salary details.',
    ],
  },
  {
    title: 'Records and openness',
    points: [
      'Keep records of time worked and pay for 3 years. Work Hub keeps every leave request, even for people whose access you’ve removed, so don’t delete people to “clean up”.',
      'Display the official summary of employees’ rights at the workplace. Sharing this page helps, but doesn’t replace it.',
      'Decide leave requests promptly in HR & people, and add each person’s start date so their sick leave cycle counts correctly.',
    ],
  },
]

/** Paid or unpaid, in one place. Shown on both the staff and the managers tab. */
const PAY_SUMMARY: { type: string; pay: string; paid: boolean | 'uif' }[] = [
  { type: 'Annual leave', pay: 'Paid by the employer at your normal rate, before the leave starts.', paid: true },
  { type: 'Sick leave', pay: 'Paid by the employer, up to your entitlement. After that, any extra days are unpaid.', paid: true },
  { type: 'Family responsibility leave', pay: 'Paid by the employer, up to 3 days a year.', paid: true },
  { type: 'Public holidays', pay: 'Paid day off. Working on one = double pay or time off by agreement.', paid: true },
  { type: 'Maternity and parental leave', pay: 'Not paid by the employer by law. Claim from the UIF (unless your contract tops it up).', paid: 'uif' },
  { type: 'Unpaid leave', pay: 'Not paid. Only by agreement with your employer.', paid: false },
]

function PaySummary({ forManagers }: { forManagers: boolean }) {
  return (
    <section className="card overflow-hidden p-0">
      <div className="border-b border-white/[0.06] px-6 pt-5 pb-3">
        <h2 className="font-semibold">Paid or unpaid?</h2>
        <p className="text-xs text-muted">{forManagers ? 'What the company must pay for, and what it doesn’t' : 'Which leave you’re paid for, and which you’re not'}</p>
      </div>
      <ul>
        {PAY_SUMMARY.map((r) => (
          <li key={r.type} className="grid gap-x-4 gap-y-1 border-b border-white/[0.05] px-6 py-3 last:border-b-0 md:grid-cols-[230px_110px_minmax(0,1fr)] md:items-center">
            <span className="font-medium">{r.type}</span>
            <span className={`w-fit rounded-full px-2.5 py-1 text-[11px] font-bold ${r.paid === true ? 'bg-success-soft text-success' : r.paid === 'uif' ? 'bg-warn-soft text-warn' : 'bg-danger-soft text-danger'}`}>
              {r.paid === true ? 'PAID' : r.paid === 'uif' ? 'UIF, not employer' : 'UNPAID'}
            </span>
            <span className="text-sm text-soft">{r.pay}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

const PAID_STYLE: Record<Rule['paid'], string> = {
  'Paid by your employer': 'bg-success-soft text-success',
  'Unpaid by employer, claim from UIF': 'bg-warn-soft text-warn',
  Unpaid: 'bg-white/[0.06] text-muted',
}

export default function LeaveRules() {
  const { profile } = useAuth()
  const manager = canDo(profile, 'hr') // admins, and staff with the HR power
  const { hash } = useLocation()
  const [view, setView] = useState<'staff' | 'managers'>(hash === '#managers' && manager ? 'managers' : 'staff')
  useEffect(() => { if (hash === '#managers' && manager) setView('managers') }, [hash, manager])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <p className="text-[11px] font-bold tracking-[0.14em] text-eyebrow uppercase">HR & people</p>
          <h1 className="mt-2">Leave rules</h1>
          <p className="mt-2 text-sm text-muted">
            What you’re entitled to under South African law, in plain English. These are the legal minimums from the
            Basic Conditions of Employment Act. Your contract may give you more, but never less.
          </p>
        </div>
        <Link to="/app/hr" className="btn-primary h-11 px-5 no-underline">See my leave and request time off</Link>
      </div>

      {manager && (
        <div role="tablist" aria-label="Who is this for" className="flex w-fit rounded-full border border-white/10 bg-white/[0.04] p-1">
          {([['staff', 'For everyone'], ['managers', 'For managers']] as const).map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
              className={`h-9 cursor-pointer rounded-full px-5 text-sm font-semibold transition-colors ${view === k ? 'bg-gradient-to-b from-accent-hi to-accent text-accent-ink' : 'text-muted hover:text-text'}`}>
              {label}
            </button>
          ))}
        </div>
      )}

      {view === 'managers' ? <ManagerDuties /> : <>
      <PaySummary forManagers={false} />

      {/* At a glance: one row per leave type */}
      <section className="card overflow-hidden p-0">
        <div className="border-b border-white/[0.06] px-6 pt-5 pb-3">
          <h2 className="font-semibold">At a glance</h2>
          <p className="text-xs text-muted">How much you get, and who pays</p>
        </div>
        <ul>
          {RULES.map((r) => (
            <li key={r.id} className="grid gap-x-4 gap-y-1 border-b border-white/[0.05] px-6 py-3.5 last:border-b-0 md:grid-cols-[220px_minmax(0,1fr)_auto] md:items-center">
              <a href={`#${r.id}`} className="flex items-center gap-2.5 font-medium text-text no-underline hover:text-accent-text">
                <r.icon size={17} strokeWidth={1.75} aria-hidden="true" className="text-accent-text" />{r.title}
              </a>
              <span className="text-sm text-soft">{r.amount}</span>
              <span className={`w-fit rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${PAID_STYLE[r.paid]}`}>{r.paid}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* The detail for each type */}
      <div className="grid gap-5 lg:grid-cols-2">
        {RULES.map((r) => (
          <section key={r.id} id={r.id} className="card scroll-mt-24 p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-white/[0.06] text-accent-text">
                  <r.icon size={19} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <h2 className="font-display text-2xl leading-tight">{r.title}</h2>
              </div>
              <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${PAID_STYLE[r.paid]}`}>{r.paid}</span>
            </div>
            <p className="mt-4 text-sm font-semibold">{r.amount}</p>
            <p className="mt-1 text-xs text-muted"><b className="font-semibold text-soft">Who qualifies:</b> {r.who}</p>
            <ul className="mt-4 flex flex-col gap-2">
              {r.points.map((p) => (
                <li key={p} className="flex gap-2.5 text-sm text-soft">
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      </>}

      <section className="card flex gap-3 p-5 text-sm text-soft">
        <Info size={18} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0 text-accent-text" />
        <p>
          This is a plain-English summary, not legal advice. It was checked against the BCEA and the Constitutional
          Court’s parental leave judgment in December 2026. For your own situation, ask HR or read the{' '}
          <a href="https://www.labour.gov.za/" target="_blank" rel="noreferrer" className="text-accent-text">Department of Employment and Labour</a> website.
        </p>
      </section>
    </div>
  )
}

/** The managers' view: what the employer must do, grouped by leave type. */
function ManagerDuties() {
  return (
    <div className="flex flex-col gap-5" id="managers">
      <section className="card flex gap-4 p-6">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-white/[0.06] text-accent-text">
          <BriefcaseBusiness size={20} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <div>
          <h2 className="font-display text-2xl leading-tight">Your duties as a manager</h2>
          <p className="mt-1 text-sm text-muted">
            What the law expects of us as the employer. Getting these right keeps the team treated fairly and keeps the
            company out of trouble at the CCMA or with a labour inspector.
          </p>
        </div>
      </section>
      <PaySummary forManagers />
      <div className="grid gap-5 lg:grid-cols-2">
        {DUTIES.map((d) => (
          <section key={d.title} className="card p-6">
            <h3 className="font-semibold">{d.title}</h3>
            <ul className="mt-3 flex flex-col gap-2">
              {d.points.map((p) => (
                <li key={p} className="flex gap-2.5 text-sm text-soft">
                  <span aria-hidden="true" className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  )
}
