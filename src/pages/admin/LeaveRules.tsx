import { Link } from 'react-router-dom'
import {
  Baby, CalendarCheck, CalendarOff, HeartHandshake, Info, Palmtree, Stethoscope, type LucideIcon,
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
      'The birth of a child is now covered by parental leave, not family responsibility leave.',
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

const PAID_STYLE: Record<Rule['paid'], string> = {
  'Paid by your employer': 'bg-success-soft text-success',
  'Unpaid by employer, claim from UIF': 'bg-warn-soft text-warn',
  Unpaid: 'bg-white/[0.06] text-muted',
}

export default function LeaveRules() {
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
