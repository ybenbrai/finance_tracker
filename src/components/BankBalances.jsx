import { formatCurrency } from '../utils/format'

/** Real account balances from an imported bank export, next to the tracker's own estimate. */
export default function BankBalances({ bank, cumulative, currency, locale, labels }) {
  if (!bank || (bank.current === null && bank.savings === null)) {
    return null
  }
  const money = (value) => formatCurrency(value, currency, locale)
  const total = (bank.current || 0) + (bank.savings || 0)
  // A salary received at the end of this month but counted for next month is in the bank already.
  const paidAhead = bank.incomeForNextMonth || 0
  const difference = Math.round((cumulative + paidAhead - total) * 100) / 100
  const moved = (bank.savingsIn || 0) - (bank.savingsOut || 0)

  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-100">🏦 {labels.bankBalancesTitle}</h2>
        <p className={`text-xs ${Math.abs(difference) < 1 ? 'text-emerald-300' : 'text-slate-400'}`}>
          {Math.abs(difference) < 1
            ? labels.bankMatches
            : labels.bankDifference(money(Math.abs(difference)), difference > 0)}
        </p>
      </div>
      {paidAhead > 0 ? (
        <p className="mt-1 text-xs text-slate-400">{labels.bankPaidAheadNote(money(paidAhead))}</p>
      ) : null}
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div>
          <p className="text-xs text-slate-400">{labels.bankRoles.current}</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-slate-100">
            {bank.current === null ? '—' : money(bank.current)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">{labels.bankRoles.savings}</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-slate-100">
            {bank.savings === null ? '—' : money(bank.savings)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">{labels.bankMovedToSavings}</p>
          <p className={`mt-1 text-lg font-semibold tabular-nums ${moved >= 0 ? 'text-sky-300' : 'text-amber-300'}`}>
            {moved >= 0 ? '+' : '−'}
            {money(Math.abs(moved))}
          </p>
          <p className="text-[11px] text-slate-400">
            +{money(bank.savingsIn || 0)} / −{money(bank.savingsOut || 0)}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-400">{labels.bankTotal}</p>
          <p className="mt-1 text-lg font-semibold tabular-nums text-emerald-300">{money(total)}</p>
        </div>
      </div>
    </div>
  )
}
