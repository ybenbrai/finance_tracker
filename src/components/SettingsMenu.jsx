import { useEffect, useRef, useState } from 'react'
import { GearIcon } from './Icons'

export default function SettingsMenu({ labels, children }) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef(null)

  useEffect(() => {
    if (!open) {
      return undefined
    }
    const handlePointer = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) {
        setOpen(false)
      }
    }
    const handleKey = (event) => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointer)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handlePointer)
      document.removeEventListener('keydown', handleKey)
    }
  }, [open])

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-haspopup="true"
        className={`inline-flex h-10 items-center gap-2 rounded-xl border border-slate-600 px-3 text-sm transition ${
          open ? 'bg-slate-800 text-slate-100' : 'bg-slate-900 text-slate-300 hover:bg-slate-800'
        }`}
      >
        <GearIcon className="h-4 w-4" />
        <span className="hidden sm:inline">{labels.settings}</span>
      </button>

      {open ? (
        <div className="settings-panel absolute end-0 z-40 mt-2 w-72 space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl">
          {children}
        </div>
      ) : null}
    </div>
  )
}
