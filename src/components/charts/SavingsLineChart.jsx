import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { formatCompactCurrency, formatCurrency } from '../../utils/format'
import { tooltipStyle, useChartTheme } from '../../utils/chartTheme'

export default function SavingsLineChart({ actualRows, forecastRows, currency, locale, labels }) {
  const theme = useChartTheme()
  const lastActualIndex = actualRows.length - 1
  const chartData = [...actualRows, ...forecastRows].map((row, index) => ({
    month: row.label,
    actualSavings: row.isForecast ? null : row.cumulative,
    // Forecast line starts at the last actual point so the two lines connect without overlapping.
    forecastSavings: row.isForecast || (index === lastActualIndex && forecastRows.length) ? row.cumulative : null,
    bankTotal:
      !row.isForecast && row.bank && (row.bank.current !== null || row.bank.savings !== null)
        ? (row.bank.current || 0) + (row.bank.savings || 0)
        : null,
  }))
  const hasBank = chartData.some((row) => row.bankTotal !== null)

  return (
    <div className="flex h-80 flex-col rounded-2xl border border-slate-700 bg-slate-900/80 p-4">
      <h3 className="text-sm font-semibold text-slate-100">{labels.yearlySavingsTrend}</h3>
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
            <Legend wrapperStyle={{ fontSize: 12, color: theme.axis }} />
            <Line
              type="monotone"
              dataKey="actualSavings"
              name={labels.actual}
              stroke={theme.accent}
              strokeWidth={2.5}
              dot={{ r: 3, fill: theme.accent, strokeWidth: 0 }}
              connectNulls={false}
            />
            {hasBank ? (
              <Line
                type="monotone"
                dataKey="bankTotal"
                name={labels.bankTotal}
                stroke="#34d399"
                strokeWidth={2}
                dot={false}
                connectNulls={false}
              />
            ) : null}
            <Line
              type="monotone"
              dataKey="forecastSavings"
              name={labels.forecastLegend}
              stroke={theme.forecast}
              strokeDasharray="5 5"
              strokeWidth={2}
              dot={false}
              connectNulls={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
