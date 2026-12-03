import { DownloadIcon } from './Icons'

export default function BackupBanner({ lastBackupAt, locale, labels, onBackup, onSnooze }) {
  const last = lastBackupAt
    ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(lastBackupAt))
    : null
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-sm">
      <span className="text-lg" aria-hidden="true">💾</span>
      <p className="min-w-0 flex-1 text-slate-200">
        {labels.backupMessage}{' '}
        <span className="text-slate-400">{last ? labels.backupLast(last) : labels.backupNever}</span>
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onSnooze}
          className="rounded-lg px-3 py-1.5 text-slate-300 hover:bg-slate-800"
        >
          {labels.backupLater}
        </button>
        <button
          type="button"
          onClick={onBackup}
          className="inline-flex items-center gap-2 rounded-lg bg-indigo-500 px-3 py-1.5 font-medium text-indigo-50 hover:bg-indigo-400"
        >
          <DownloadIcon className="h-4 w-4" /> {labels.backupNow}
        </button>
      </div>
    </div>
  )
}
