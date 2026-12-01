import type { Balance } from '../lib/leave'
import Rotator from './Rotator'

/**
 * A small card that shows one leave type at a time (annual, sick, family…)
 * and turns to the next one every few seconds. See Rotator for pausing,
 * arrows, dots and swiping.
 */
export default function LeaveBalanceCard({ balances, compact = false }: { balances: Balance[]; compact?: boolean }) {
  const plural = (d: number) => `${d} ${d === 1 ? 'day' : 'days'}`
  return (
    <Rotator
      count={balances.length}
      labels={balances.map((b) => b.label)}
      compact={compact}
      header={(i) => <p className="truncate text-xs text-muted">{balances[i].label}{balances[i].left !== null ? ' left' : ' taken'}</p>}
    >
      {(i) => {
        const b = balances[i]
        const low = b.left !== null && b.allowance !== null && b.left < Math.min(3, b.allowance)
        const pct = b.allowance ? Math.min(100, Math.max(0, (b.used / b.allowance) * 100)) : 0
        return (
          <>
            <p className={`mt-1 font-semibold ${compact ? 'text-base' : 'text-2xl'} ${low ? 'text-warn' : ''}`}>
              {plural(b.left ?? b.used)}
              {compact && b.allowance !== null && <span className="font-normal text-muted"> of {b.allowance}</span>}
            </p>
            <p className="text-xs text-muted">
              {b.allowance !== null && !compact ? `of ${b.allowance} · ` : ''}{b.period}
              {b.waiting > 0 ? ` · ${plural(b.waiting)} waiting` : ''}
            </p>
            {b.allowance !== null && (
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
                <div className={`h-full rounded-full ${low ? 'bg-warn' : 'bg-accent'}`} style={{ width: `${pct}%` }} />
              </div>
            )}
          </>
        )
      }}
    </Rotator>
  )
}
