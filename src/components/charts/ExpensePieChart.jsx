import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { formatCompactCurrency, formatCurrency, toNumber } from '../../utils/format'
import { CATEGORY_COLORS, tooltipStyle, useChartTheme } from '../../utils/chartTheme'

function toLabel(value) {
  return String(value)
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1).toLowerCase())
    .join(' ')
}

export default function ExpensePieChart({
  categories,
  categoryMeta = {},
  extraSlices = [],
  categoryLabel = toLabel,
  currency,
  locale,
  labels,
}) {
  const theme = useChartTheme()
  const data = [
    ...Object.entries(categories).map(([name, value]) => ({
      name,
      label: categoryLabel(name),
      icon: categoryMeta[name]?.icon,
      value: toNumber(value),
    })),
    ...extraSlices.map((slice) => ({ ...slice, value: toNumber(slice.value) })),
  ]
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value)
  const total = data.reduce((sum, item) => sum + item.value, 0)

  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-4">
      <h3 className="text-sm font-semibold text-slate-100">{labels.monthlyExpenseBreakdown}</h3>

      {data.length === 0 ? (
        <p className="py-24 text-center text-sm text-slate-400">{labels.noExpenseData}</p>
      ) : (
        <>
          <div className="relative mt-2 h-56">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius="62%"
                  outerRadius="92%"
                  paddingAngle={data.length > 1 ? 2 : 0}
                  stroke="none"
                >
                  {data.map((entry, index) => (
                    <Cell key={entry.name} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value) => formatCurrency(value, currency, locale)}
                  {...tooltipStyle(theme)}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-xs text-slate-400">{labels.total}</span>
              <span className="text-lg font-semibold tabular-nums text-slate-100">
                {formatCompactCurrency(total, currency, locale)}
              </span>
            </div>
          </div>

          <ul className="mt-3 space-y-1.5 text-sm">
            {data.map((entry, index) => (
              <li key={entry.name} className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: CATEGORY_COLORS[index % CATEGORY_COLORS.length] }}
                />
                <span className="truncate text-slate-300">
                  {entry.icon ? `${entry.icon} ` : ''}
                  {entry.label}
                </span>
                <span className="ms-auto tabular-nums text-slate-100">
                  {formatCurrency(entry.value, currency, locale)}
                </span>
                <span className="w-10 text-end text-xs tabular-nums text-slate-400">
                  {Math.round((entry.value / total) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
