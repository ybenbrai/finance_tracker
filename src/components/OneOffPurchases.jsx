import { useState } from 'react'
import NumberInput from './NumberInput'
import { PlusIcon, TrashIcon } from './Icons'
import { formatCurrency } from '../utils/format'

const inputClass =
  'h-10 w-full rounded-lg border border-slate-600 bg-slate-900 px-3 text-sm text-slate-100 outline-none ring-indigo-400/40 focus:ring'

export default function OneOffPurchases({
  items,
  onAdd,
  onUpdate,
  onRemove,
  currency,
  currencyLabel,
  locale,
  labels,
}) {
  const [name, setName] = useState('')
  const [amount, setAmount] = useState(0)
  const total = items.reduce((sum, item) => sum + item.amount, 0)

  const submit = (event) => {
    event.preventDefault()
    if (!name.trim()) {
      return
    }
    onAdd({ name, amount })
    setName('')
    setAmount(0)
  }

  return (
    <div className="mx-auto mt-6 w-full max-w-3xl border-t border-slate-700 pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">🛍️ {labels.oneOffTitle}</h3>
          <p className="mt-0.5 text-xs text-slate-400">{labels.oneOffSub}</p>
        </div>
        {items.length ? (
          <p className="shrink-0 text-sm tabular-nums text-slate-300">
            {labels.total}: <span className="font-semibold text-slate-100">{formatCurrency(total, currency, locale)}</span>
          </p>
        ) : null}
      </div>

      {items.length ? (
        <ul className="mt-3 space-y-2">
          {items.map((item) => (
            <li key={item.id} className="grid grid-cols-[1fr_9rem_auto] items-center gap-2 sm:grid-cols-[1fr_12rem_auto]">
              <input
                value={item.name}
                onChange={(event) => onUpdate(item.id, 'name', event.target.value)}
                aria-label={labels.oneOffNamePlaceholder}
                className={inputClass}
              />
              <div className="relative">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-slate-400">
                  {currencyLabel}
                </span>
                <NumberInput
                  min={0}
                  value={item.amount}
                  locale={locale}
                  onValueChange={(value) => onUpdate(item.id, 'amount', value)}
                  className={`${inputClass} pl-10 pr-3`}
                />
              </div>
              <button
                type="button"
                onClick={() => onRemove(item.id)}
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-rose-300"
                aria-label={labels.deleteOneOffAria(item.name)}
                title={labels.deleteOneOffAria(item.name)}
              >
                <TrashIcon className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 rounded-lg border border-dashed border-slate-700 px-3 py-2 text-xs text-slate-400">
          {labels.oneOffEmpty}
        </p>
      )}

      <form onSubmit={submit} className="mt-3 grid grid-cols-[1fr_9rem_auto] gap-2 sm:grid-cols-[1fr_12rem_auto]">
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={labels.oneOffNamePlaceholder}
          aria-label={labels.oneOffNamePlaceholder}
          className={inputClass}
        />
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs text-slate-400">
            {currencyLabel}
          </span>
          <NumberInput
            min={0}
            value={amount}
            locale={locale}
            onValueChange={setAmount}
            className={`${inputClass} pl-10 pr-3`}
          />
        </div>
        <button
          type="submit"
          disabled={!name.trim()}
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500 text-indigo-50 hover:bg-indigo-400 disabled:opacity-40"
          aria-label={labels.addOneOff}
          title={labels.addOneOff}
        >
          <PlusIcon className="h-4 w-4" />
        </button>
      </form>
    </div>
  )
}
