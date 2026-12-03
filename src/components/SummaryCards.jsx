import { formatCurrency } from '../utils/format'

function Card({ label, sub, value, valueClass = 'text-slate-100', children }) {
  return (
    <div className="flex flex-col rounded-2xl border border-slate-700 bg-slate-900/80 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${valueClass}`}>{value}</p>
      {sub ? <p className="mt-1 text-xs text-slate-400">{sub}</p> : null}
      {children}
    </div>
  )
}

function Delta({ current, previous, invert = false, currency, locale, labels }) {
  if (previous == null) {
    return null
  }
  const diff = current - previous
  if (Math.abs(diff) < 0.005) {
    return null
  }
  const isUp = diff > 0
  const isGood = invert ? !isUp : isUp
  return (
    <p className={`mt-2 text-xs ${isGood ? 'text-emerald-300' : 'text-rose-300'}`}>
      {isUp ? '▲' : '▼'} {formatCurrency(Math.abs(diff), currency, locale)}{' '}
      <span className="text-slate-400">{labels.vsLastMonth}</span>
    </p>
  )
}

export default function SummaryCards({
  month,
  previousMonth,
  expectedIncome = 0,
  currency,
  locale,
  modeLabel,
  labels,
}) {
  const income = month.income + month.extraIncome
  const previousIncome = previousMonth
    ? previousMonth.income + previousMonth.extraIncome
    : null
  const spentPct = income > 0 ? Math.round((month.totalExpenses / income) * 100) : null
  const savingsPct = income > 0 ? Math.round((month.remaining / income) * 100) : null
  const barColor =
    spentPct == null ? '' : spentPct > 100 ? 'bg-rose-400' : spentPct > 85 ? 'bg-amber-400' : 'bg-emerald-400'

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card
        label={labels.income}
        value={formatCurrency(income, currency, locale)}
        sub={
          month.income === 0 && expectedIncome > 0
            ? labels.expectedSalary(formatCurrency(expectedIncome, currency, locale))
            : null
        }
      >
        <Delta current={income} previous={previousIncome} currency={currency} locale={locale} labels={labels} />
      </Card>

      <Card label={labels.totalExpenses} value={formatCurrency(month.totalExpenses, currency, locale)}>
        {spentPct != null ? (
          <div className="mt-2">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full rounded-full ${barColor}`}
                style={{ width: `${Math.min(100, spentPct)}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-slate-400">{labels.spentOfIncome(spentPct)}</p>
          </div>
        ) : null}
        <Delta
          current={month.totalExpenses}
          previous={previousMonth?.totalExpenses}
          invert
          currency={currency}
          locale={locale}
          labels={labels}
        />
      </Card>

      <Card
        label={labels.remaining}
        sub={savingsPct != null ? `${modeLabel} · ${labels.savingsRate(savingsPct)}` : modeLabel}
        value={formatCurrency(month.remaining, currency, locale)}
        valueClass={month.remaining >= 0 ? 'text-emerald-300' : 'text-rose-300'}
      >
        <Delta
          current={month.remaining}
          previous={previousMonth?.remaining}
          currency={currency}
          locale={locale}
          labels={labels}
        />
      </Card>

      <Card label={labels.cumulativeSavings} value={formatCurrency(month.cumulative, currency, locale)} />
    </div>
  )
}
