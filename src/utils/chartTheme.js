import { useEffect, useState } from 'react'

export const CATEGORY_COLORS = [
  '#4E79A7',
  '#F28E2B',
  '#E15759',
  '#76B7B2',
  '#59A14F',
  '#EDC948',
  '#B07AA1',
  '#FF9DA7',
  '#9C755F',
  '#BAB0AC',
]

function readVar(styles, name, fallback) {
  const raw = styles.getPropertyValue(name).trim()
  return raw ? `rgb(${raw.split(/\s+/).join(', ')})` : fallback
}

function readChartTheme() {
  if (typeof window === 'undefined') {
    return null
  }
  const styles = getComputedStyle(document.documentElement)
  return {
    grid: readVar(styles, '--surface-700', '#334155'),
    axis: readVar(styles, '--text-400', '#94a3b8'),
    text: readVar(styles, '--text-100', '#f8fafc'),
    surface: readVar(styles, '--surface-900', '#0f172a'),
    accent: readVar(styles, '--accent-400', '#818cf8'),
    positive: readVar(styles, '--positive', '#67e8f9'),
    forecast: '#f59e0b',
  }
}

/** Reads theme CSS variables and re-reads them whenever `data-theme` changes. */
export function useChartTheme() {
  const [theme, setTheme] = useState(readChartTheme)

  useEffect(() => {
    const observer = new MutationObserver(() => setTheme(readChartTheme()))
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    })
    return () => observer.disconnect()
  }, [])

  return theme
}

export function tooltipStyle(theme) {
  return {
    contentStyle: {
      background: theme.surface,
      border: `1px solid ${theme.grid}`,
      borderRadius: 12,
      color: theme.text,
      fontSize: 12,
    },
    itemStyle: { color: theme.text },
    labelStyle: { color: theme.axis },
  }
}
