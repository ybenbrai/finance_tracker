import { useEffect } from 'react'
import { CloseIcon } from './Icons'

export default function Toast({ toast, onDismiss, labels }) {
  useEffect(() => {
    if (!toast) {
      return undefined
    }
    const timer = window.setTimeout(onDismiss, 4000)
    return () => window.clearTimeout(timer)
  }, [toast, onDismiss])

  if (!toast) {
    return null
  }

  const tone =
    toast.type === 'error'
      ? 'border-rose-400/60 text-rose-200'
      : 'border-emerald-400/60 text-emerald-200'

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      <div
        role="status"
        aria-live="polite"
        className={`pointer-events-auto flex max-w-md items-start gap-3 rounded-xl border surface-solid px-4 py-3 text-sm shadow-2xl ${tone}`}
      >
        <span className="flex-1">{toast.message}</span>
        <button
          onClick={onDismiss}
          className="rounded p-0.5 text-slate-400 hover:bg-slate-800"
          aria-label={labels.close}
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>
    </div>
  )
}
