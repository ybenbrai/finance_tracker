import { formatCurrency } from '../utils/format'
import { monthLabelFromId } from '../utils/date'

/** Monthly goal: move at least `goal` (net) from the current account to savings. */
export default function SavingsGoalCard({ goal, months, activeMonthId, currency, locale, labels }) {
  if (!goal || goal <= 0) {
    return null
  }
  const money = (value) => formatCurrency(value, currency, locale)
  const moved = (month) =>
    month?.bank ? (month.bank.savingsIn || 0) - (month.bank.savingsOut || 0) : null

  const active = months.find((month) => month.id === activeMonthId)
  const activeMoved = moved(active)
  const year = activeMonthId.slice(0, 4)
  const yearMonths = months.filter((month) => month.id.startsWith(year))
  const tracked = yearMonths.filter((month) => moved(month) !== null)
  const hits = tracked.filter((month) => moved(month) >= goal).length
  const pct = activeMoved === null ? 0 : Math.max(0, Math.min(100, (activeMoved / goal) * 100))
  const reached = activeMoved !== null && activeMoved >= goal

  return (
    <div className="flex flex-col rounded-2xl border border-slate-700 bg-slate-900/80 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-100">🎯 {labels.savingsGoalTitle}</h2>
        <span className="text-xs text-slate-400">{labels.savingsGoalTarget(money(goal))}</span>
      </div>

      {activeMoved === null ? (
        <p className="mt-3 text-sm text-slate-400">{labels.savingsGoalNoData}</p>
      ) : (
        <>
          <p className={`mt-2 text-2xl font-semibold tabular-nums ${reached ? 'text-emerald-300' : 'text-slate-100'}`}>
            {money(activeMoved)}
          </p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full ${reached ? 'bg-emerald-400' : 'bg-sky-400'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="mt-1 text-xs text-slate-400">
            {reached ? labels.savingsGoalReached : labels.savingsGoalToGo(money(Math.max(0, goal - activeMoved)))}
          </p>
        </>
      )}

      {tracked.length ? (
        <div className="mt-auto pt-3">
          <div className="flex flex-wrap gap-1.5" aria-label={labels.savingsGoalYear(hits, tracked.length, year)}>
            {yearMonths.map((month) => {
              const value = moved(month)
              const tone =
                value === null ? 'bg-slate-700' : value >= goal ? 'bg-emerald-400' : 'bg-rose-400/80'
              return (
                <span
                  key={month.id}
                  title={`${monthLabelFromId(month.id, locale)}: ${value === null ? '—' : money(value)}`}
                  className={`h-3 w-3 rounded-full ${tone} ${month.id === activeMonthId ? 'ring-2 ring-slate-200/70' : ''}`}
                />
              )
            })}
          </div>
          <p className="mt-1.5 text-xs text-slate-400">{labels.savingsGoalYear(hits, tracked.length, year)}</p>
        </div>
      ) : null}
    </div>
  )
}
