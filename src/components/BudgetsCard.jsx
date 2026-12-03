import { useState } from 'react'
import NumberInput from './NumberInput'
import { formatCurrency } from '../utils/format'

/**
 * Monthly budget per category. "Suggest" fills budgets from the average of the
 * last 3 months with data, rounded up to the next 10.
 */
export default function BudgetsCard({
  categories,
  categoryLabel,
  categoryMeta,
  budgets,
  spent,
  history,
  currency,
  currencyLabel,
  locale,
  labels,
  onSetBudget,
  onSetBudgets,
}) {
  const [editing, setEditing] = useState(false)
  const money = (value) => formatCurrency(value, currency, locale)
  const withBudget = categories.filter((category) => budgets[category] > 0)

  const suggest = () => {
    // Median of the last 6 months: one unusual month (e.g. rent booked twice) does not skew it.
    const recent = history.filter((month) => month.totalExpenses > 0).slice(-6)
    if (!recent.length) return
    const next = {}
    categories.forEach((category) => {
      const values = recent.map((month) => Number(month.categories?.[category]) || 0).sort((a, b) => a - b)
      const middle = Math.floor(values.length / 2)
      const median = values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2
      if (median > 0) next[category] = Math.ceil(median / 10) * 10
    })
    onSetBudgets(next)
  }

  const rows = withBudget
    .map((category) => {
      const budget = budgets[category]
      const used = spent[category] || 0
      return { category, budget, used, ratio: used / budget }
    })
    .sort((a, b) => b.ratio - a.ratio)
  const totalBudget = rows.reduce((sum, row) => sum + row.budget, 0)
  const totalUsed = rows.reduce((sum, row) => sum + row.used, 0)

  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-100">📊 {labels.budgetsTitle}</h2>
        <div className="flex gap-3 text-xs">
          {editing ? (
            <button type="button" onClick={suggest} className="text-indigo-300 hover:underline">
              {labels.budgetsSuggest}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setEditing((value) => !value)}
            className="font-medium text-indigo-300 hover:underline"
          >
            {editing ? labels.budgetsDone : withBudget.length ? labels.budgetsEdit : labels.budgetsSet}
          </button>
        </div>
      </div>

      {editing ? (
        <ul className="mt-3 space-y-2">
          {categories.map((category) => (
            <li key={category} className="flex items-center gap-3">
              <span className="min-w-0 flex-1 truncate text-sm text-slate-300">
                {categoryMeta?.[category]?.icon} {categoryLabel(category)}
              </span>
              <div className="relative w-36">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-slate-400">
                  {currencyLabel}
                </span>
                <NumberInput
                  min={0}
                  value={budgets[category] || 0}
                  locale={locale}
                  onValueChange={(value) => onSetBudget(category, value)}
                  className="h-9 w-full rounded-lg border border-slate-600 bg-slate-900 pl-10 pr-3 text-sm text-slate-100 outline-none ring-indigo-400/40 focus:ring"
                />
              </div>
            </li>
          ))}
        </ul>
      ) : rows.length ? (
        <>
          <p className="mt-1 text-xs text-slate-400">
            {labels.budgetsTotal(money(totalUsed), money(totalBudget))}
          </p>
          <ul className="mt-3 space-y-3">
            {rows.map(({ category, budget, used, ratio }) => {
              const tone = ratio > 1 ? 'bg-rose-400' : ratio > 0.85 ? 'bg-amber-400' : 'bg-emerald-400'
              return (
                <li key={category}>
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate text-slate-200">
                      {categoryMeta?.[category]?.icon} {categoryLabel(category)}
                    </span>
                    <span className="shrink-0 tabular-nums text-slate-400">
                      <span className={ratio > 1 ? 'text-rose-300' : 'text-slate-100'}>{money(used)}</span> / {money(budget)}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, ratio * 100)}%` }} />
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-sm text-slate-400">{labels.budgetsEmpty}</p>
      )}
    </div>
  )
}
