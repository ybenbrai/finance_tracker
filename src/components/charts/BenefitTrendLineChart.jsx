import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatCompactCurrency, formatCurrency } from '../../utils/format'
import { tooltipStyle, useChartTheme } from '../../utils/chartTheme'

export default function BenefitTrendLineChart({ rows, currency, locale, labels }) {
  const theme = useChartTheme()
  const chartData = rows.map((row) => ({
    month: row.label,
    totalBenefitsBalance: row.totalBenefitsBalance,
  }))

  return (
    <div className="flex h-80 flex-col rounded-2xl border border-slate-700 bg-slate-900/80 p-4">
      <h3 className="text-sm font-semibold text-slate-100">{labels.yearlySavingsTrendBenefits}</h3>
      {!chartData.length ? (
        <p className="m-auto text-center text-sm text-slate-400">{labels.noBenefitTrend}</p>
      ) : (
        <div className="mt-2 min-h-0 flex-1">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="4 4" stroke={theme.grid} vertical={false} />
              <XAxis dataKey="month" stroke={theme.axis} tick={{ fontSize: 12 }} tickLine={false} />
              <YAxis
                stroke={theme.axis}
                tick={{ fontSize: 12 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(value) => formatCompactCurrency(value, currency, locale)}
                width={64}
              />
              <Tooltip
                formatter={(value) => formatCurrency(value, currency, locale)}
                {...tooltipStyle(theme)}
              />
              <Line
                type="monotone"
                dataKey="totalBenefitsBalance"
                name={labels.benefitsBalance}
                stroke={theme.accent}
                strokeWidth={2.5}
                dot={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
