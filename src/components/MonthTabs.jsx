import { useEffect, useRef } from 'react'
import { CopyIcon, PlusIcon, TrashIcon } from './Icons'

export default function MonthTabs({
  months,
  activeMonthId,
  onSelectMonth,
  onAddMonth,
  onDuplicateMonth,
  onDeleteMonth,
  labels,
}) {
  const activeRef = useRef(null)
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [activeMonthId])

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-700/70 bg-slate-900/70 p-3">
      <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:thin]">
      {months.map((month) => {
        const isActive = month.id === activeMonthId
        return (
          <div
            key={month.id}
            ref={isActive ? activeRef : undefined}
            className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2 py-1 text-sm transition ${
              isActive
                ? 'bg-indigo-500 text-slate-50'
                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <button
              onClick={() => onSelectMonth(month.id)}
              aria-current={isActive ? 'true' : undefined}
              className="px-1 py-1"
            >
              {month.label}
            </button>
            {isActive && months.length > 1 ? (
              <button
                onClick={() => onDeleteMonth(month.id)}
                className={`rounded p-0.5 leading-none transition ${
                  isActive
                    ? 'text-white/80 hover:bg-black/20 hover:text-white'
                    : 'text-slate-400 hover:bg-slate-700 hover:text-rose-300'
                }`}
                aria-label={labels.deleteMonthAria(month.label)}
                title={labels.deleteMonthAria(month.label)}
              >
                <TrashIcon className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        )
      })}
      </div>
      <button
        onClick={onAddMonth}
        className="inline-flex items-center gap-2 rounded-xl border border-indigo-400/60 px-3 py-2 text-sm text-indigo-200 hover:bg-indigo-500/15"
      >
        <PlusIcon className="h-4 w-4" /> {labels.addMonth}
      </button>
      <button
        onClick={onDuplicateMonth}
        className="inline-flex items-center gap-2 rounded-xl border border-amber-400/60 px-3 py-2 text-sm text-amber-300 hover:bg-amber-500/10"
      >
        <CopyIcon className="h-4 w-4" /> {labels.duplicateMonth}
      </button>
    </div>
  )
}
