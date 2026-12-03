import { useMemo, useRef, useState } from 'react'
import {
  SUGGESTED_CATEGORIES,
  aggregateImport,
  buildGroups,
  detectSalaryPaidAhead,
  parseBankExport,
  suggestTargets,
} from '../utils/bankImport'
import { formatCurrency } from '../utils/format'
import { monthLabelFromId } from '../utils/date'
import { CloseIcon, UploadIcon } from './Icons'

function titleCase(value) {
  return String(value)
    .toLowerCase()
    .split(/[_\s]+/)
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join(' ')
}

function maskAccount(account) {
  return `•••• ${String(account).slice(-4)}`
}

const SALARY_RULE_KEY = '__salaryPaidAhead'

const SPECIAL_TARGETS = {
  base: '💼',
  extra: '➕',
  internal: '🏦',
  oneoff: '🛍️',
  ignore: '🚫',
}

export default function BankImport({
  allCategories,
  categoryMeta,
  existingMonths,
  savedRules,
  currency,
  locale,
  labels,
  onApply,
  onError,
  onClose,
}) {
  const fileInputRef = useRef(null)
  const [isDragging, setIsDragging] = useState(false)
  const [parsedFiles, setParsedFiles] = useState([])
  const [roles, setRoles] = useState({})
  const [selectedMonths, setSelectedMonths] = useState([])
  const [overrides, setOverrides] = useState({})
  const [expandedGroup, setExpandedGroup] = useState(null)
  const [useBankOpening, setUseBankOpening] = useState(true)
  const [showAllGuesses, setShowAllGuesses] = useState(false)

  const money = (value) => formatCurrency(value, currency, locale)

  const handleFiles = async (fileList) => {
    const files = [...(fileList || [])]
    if (!files.length) return
    try {
      const parsed = await Promise.all(
        files.map(async (file) => parseBankExport(await file.arrayBuffer(), file.name)),
      )
      // Same account uploaded twice: keep the newest file.
      const byAccount = new Map(parsedFiles.map((file) => [file.account, file]))
      parsed.forEach((file) => byAccount.set(file.account, file))
      const nextFiles = [...byAccount.values()]
      setParsedFiles(nextFiles)
      setRoles((current) => {
        const next = { ...current }
        nextFiles.forEach((file) => {
          next[file.account] ??= file.cardPayments > 0 ? 'current' : 'savings'
        })
        return next
      })
      const months = [...new Set(nextFiles.flatMap((file) => file.transactions.map((tx) => tx.monthId)))].sort()
      setSelectedMonths(months)
    } catch (error) {
      onError(error.message || labels.importError)
    }
  }

  const availableMonths = useMemo(
    () => [...new Set(parsedFiles.flatMap((file) => file.transactions.map((tx) => tx.monthId)))].sort(),
    [parsedFiles],
  )
  const suggestions = useMemo(() => suggestTargets(parsedFiles), [parsedFiles])
  const groups = useMemo(() => buildGroups(parsedFiles, selectedMonths), [parsedFiles, selectedMonths])

  const targetFor = (key) => overrides[key] ?? savedRules?.[key] ?? suggestions[key]?.target ?? 'cat:misc'
  const isGuess = (key) =>
    overrides[key] === undefined && savedRules?.[key] === undefined && suggestions[key]?.reason === 'guess'
  const targets = useMemo(() => {
    const result = {}
    groups.forEach((group) => {
      result[group.key] = overrides[group.key] ?? savedRules?.[group.key] ?? suggestions[group.key]?.target ?? 'cat:misc'
    })
    return result
  }, [groups, overrides, savedRules, suggestions])

  const detectedPaidAhead = useMemo(() => detectSalaryPaidAhead(parsedFiles, targets), [parsedFiles, targets])
  const [salaryChoice, setSalaryChoice] = useState(null)
  const savedSalaryChoice =
    savedRules?.[SALARY_RULE_KEY] === 'yes' ? true : savedRules?.[SALARY_RULE_KEY] === 'no' ? false : null
  const salaryPaidAhead = salaryChoice ?? savedSalaryChoice ?? detectedPaidAhead

  const aggregate = useMemo(
    () =>
      selectedMonths.length
        ? aggregateImport({ parsedFiles, roles, targets, months: selectedMonths, salaryPaidAhead })
        : null,
    [parsedFiles, roles, targets, selectedMonths, salaryPaidAhead],
  )
  // With a salary paid ahead, the first imported month's own salary arrived before the export started.
  const firstMonthMissingSalary =
    salaryPaidAhead && aggregate && selectedMonths[0] === availableMonths[0] &&
    !(aggregate.months[selectedMonths[0]]?.income > 0)

  const totals = useMemo(() => {
    if (!aggregate) return null
    return Object.values(aggregate.months).reduce(
      (acc, month) => {
        acc.income += month.income + month.extraIncome
        acc.spent +=
          Object.values(month.categories).reduce((sum, value) => sum + value, 0) +
          month.oneOffs.reduce((sum, item) => sum + item.amount, 0)
        acc.saved += month.bank.savingsIn - month.bank.savingsOut
        return acc
      },
      { income: 0, spent: 0, saved: 0 },
    )
  }, [aggregate])

  const targetLabel = (target) => {
    if (SPECIAL_TARGETS[target]) {
      return `${SPECIAL_TARGETS[target]} ${labels.bankTargets[target]}`
    }
    const category = target.slice(4)
    const icon = categoryMeta?.[category]?.icon || SUGGESTED_CATEGORIES[category]?.icon || '•'
    return `${icon} ${labels.bankCategoryNames?.[category] || titleCase(category)}`
  }

  const categoryOptions = useMemo(() => {
    const keys = [...allCategories]
    Object.keys(SUGGESTED_CATEGORIES).forEach((key) => {
      if (!keys.includes(key)) keys.push(key)
    })
    return keys
  }, [allCategories])

  const allGuessedGroups = groups
    .filter((group) => isGuess(group.key) && targetFor(group.key) !== 'internal')
    .sort((a, b) => Math.abs(b.total) - Math.abs(a.total))
  // Only guesses that matter for the totals are worth a look; tiny ones stay in their section.
  const importantGuesses = allGuessedGroups.filter((group) => Math.abs(group.total) >= 25)
  const guessedGroups = showAllGuesses ? allGuessedGroups : importantGuesses
  const sections = useMemo(() => {
    const map = new Map()
    groups.forEach((group) => {
      const target = targets[group.key]
      const section = map.get(target) || { target, groups: [], total: 0 }
      section.groups.push(group)
      section.total += group.total
      map.set(target, section)
    })
    const order = ['base', 'extra', 'internal']
    return [...map.values()]
      .map((section) => ({ ...section, groups: section.groups.sort((a, b) => Math.abs(b.total) - Math.abs(a.total)) }))
      .sort((a, b) => {
        const ia = order.indexOf(a.target)
        const ib = order.indexOf(b.target)
        if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib)
        return a.total - b.total
      })
  }, [groups, targets])

  const monthsWithData = new Set(
    existingMonths
      .filter((month) => month.income > 0 || month.extraIncome > 0 || month.totalExpenses > 0)
      .map((month) => month.id),
  )
  const firstSelected = [...selectedMonths].sort()[0]
  const firstAppMonth = existingMonths.map((month) => month.id).sort()[0]
  const canSetOpening = aggregate && firstSelected && (!firstAppMonth || firstSelected <= firstAppMonth)

  const apply = () => {
    if (!aggregate) return
    const usedCategories = new Set()
    Object.values(aggregate.months).forEach((month) =>
      Object.keys(month.categories).forEach((key) => usedCategories.add(key)),
    )
    const newCategories = [...usedCategories]
      .filter((key) => !allCategories.includes(key))
      .map((key) => ({ key, icon: SUGGESTED_CATEGORIES[key]?.icon || '•' }))
    onApply({
      months: aggregate.months,
      newCategories,
      rules: { ...targets, [SALARY_RULE_KEY]: salaryPaidAhead ? 'yes' : 'no' },
      openingBalance: canSetOpening && useBankOpening ? aggregate.openingBalance : null,
      replacedMonths: selectedMonths.filter((id) => monthsWithData.has(id)),
    })
  }

  const renderGroupRow = (group, { showReason = false } = {}) => {
    const target = targets[group.key]
    const isExpanded = expandedGroup === group.key
    const suggestion = suggestions[group.key]
    const range =
      group.months.length > 1
        ? `${monthLabelFromId(group.months[0], locale)} – ${monthLabelFromId(group.months.at(-1), locale)}`
        : monthLabelFromId(group.months[0], locale)
    return (
      <li key={group.key} className="rounded-xl border border-slate-800 bg-slate-900/60">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 p-3">
          <button
            type="button"
            onClick={() => setExpandedGroup(isExpanded ? null : group.key)}
            className="min-w-0 flex-1 text-start"
            aria-expanded={isExpanded}
          >
            <p className="truncate text-sm font-medium text-slate-100">{titleCase(group.name)}</p>
            <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
              <span>
                {group.transactions.length}× · {range}
              </span>
              {suggestion?.recurring ? (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-300">
                  {labels.bankRecurring}
                </span>
              ) : null}
              {showReason && isGuess(group.key) ? (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-300">{labels.bankGuess}</span>
              ) : null}
            </p>
          </button>
          <span
            className={`w-24 text-end text-sm font-semibold tabular-nums ${
              group.total >= 0 ? 'text-emerald-300' : 'text-slate-100'
            }`}
          >
            {money(group.total)}
          </span>
          <select
            value={target}
            onChange={(event) => setOverrides((current) => ({ ...current, [group.key]: event.target.value }))}
            aria-label={labels.bankSendTo(titleCase(group.name))}
            className="h-9 w-full rounded-lg border border-slate-600 bg-slate-900 px-2 text-sm text-slate-100 sm:w-56"
          >
            <optgroup label={labels.bankGroupMoney}>
              {['base', 'extra', 'internal', 'oneoff', 'ignore'].map((key) => (
                <option key={key} value={key}>
                  {targetLabel(key)}
                </option>
              ))}
            </optgroup>
            <optgroup label={labels.bankGroupCategories}>
              {categoryOptions.map((key) => (
                <option key={key} value={`cat:${key}`}>
                  {targetLabel(`cat:${key}`)}
                  {allCategories.includes(key) ? '' : ` (${labels.bankNew})`}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
        {isExpanded ? (
          <ul className="max-h-56 space-y-1 overflow-y-auto border-t border-slate-800 px-3 py-2 text-xs">
            {group.transactions.map((tx) => (
              <li key={tx.id} className="flex gap-3">
                <span className="w-20 shrink-0 tabular-nums text-slate-400">
                  {tx.date?.split('-').reverse().join('/')}
                </span>
                <span className="min-w-0 flex-1 truncate text-slate-400" title={tx.description}>
                  {tx.description}
                </span>
                <span className="shrink-0 tabular-nums text-slate-200">{money(tx.amount)}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </li>
    )
  }

  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-900/80 p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">🏦 {labels.bankImportTitle}</h2>
          <p className="mt-1 text-sm text-slate-400">{labels.bankImportSub}</p>
        </div>
        {onClose ? (
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-400 hover:bg-slate-800"
            aria-label={labels.close}
          >
            <CloseIcon className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      {/* Drop zone: always available so a second file can be added later. */}
      <div
        onDragOver={(event) => {
          event.preventDefault()
          setIsDragging(true)
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(event) => {
          event.preventDefault()
          setIsDragging(false)
          handleFiles(event.dataTransfer.files)
        }}
        className={`mt-4 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed text-center transition ${
          parsedFiles.length ? 'gap-1 px-4 py-4' : 'gap-3 px-4 py-10'
        } ${isDragging ? 'border-indigo-400 bg-indigo-500/10' : 'border-slate-700'}`}
      >
        {!parsedFiles.length ? <UploadIcon className="h-8 w-8 text-slate-400" /> : null}
        <p className="text-sm text-slate-300">
          {parsedFiles.length ? labels.bankAddAnother : labels.bankDropHere}
        </p>
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="rounded-lg bg-indigo-500 px-4 py-2 text-sm font-medium text-indigo-50 hover:bg-indigo-400"
        >
          {labels.bankChooseFiles}
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          multiple
          className="hidden"
          onChange={(event) => {
            handleFiles(event.target.files)
            event.target.value = ''
          }}
        />
        {!parsedFiles.length ? (
          <details className="mt-2 max-w-md text-start text-xs text-slate-400">
            <summary className="cursor-pointer text-center text-slate-300">{labels.bankHowToExport}</summary>
            <ol className="mt-2 list-decimal space-y-1 ps-5">
              {labels.bankExportSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </details>
        ) : null}
      </div>

      {parsedFiles.length ? (
        <>
          {/* Accounts */}
          <div className="mt-5 flex flex-wrap gap-2">
            {parsedFiles.map((file) => (
              <div
                key={file.account}
                className="flex items-center gap-3 rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2"
              >
                <div className="text-sm">
                  <p className="font-medium text-slate-100">{maskAccount(file.account)}</p>
                  <p className="text-xs text-slate-400">
                    {labels.bankTransactions(file.transactions.length)}
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-slate-700 p-0.5 text-xs">
                  {['current', 'savings'].map((role) => (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setRoles((current) => ({ ...current, [file.account]: role }))}
                      className={`rounded-md px-2.5 py-1 ${
                        roles[file.account] === role ? 'bg-indigo-500 text-slate-50' : 'text-slate-300'
                      }`}
                    >
                      {labels.bankRoles[role]}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Months */}
          <div className="mt-5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100">{labels.bankMonths}</h3>
              <div className="flex gap-3 text-xs">
                <button type="button" className="text-indigo-300 hover:underline" onClick={() => setSelectedMonths(availableMonths)}>
                  {labels.bankAll}
                </button>
                <button type="button" className="text-indigo-300 hover:underline" onClick={() => setSelectedMonths([])}>
                  {labels.bankNone}
                </button>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {availableMonths.map((monthId) => {
                const isOn = selectedMonths.includes(monthId)
                return (
                  <button
                    key={monthId}
                    type="button"
                    onClick={() =>
                      setSelectedMonths((current) =>
                        isOn ? current.filter((id) => id !== monthId) : [...current, monthId].sort(),
                      )
                    }
                    title={monthsWithData.has(monthId) ? labels.bankWillReplace : undefined}
                    className={`rounded-full border px-3 py-1 text-xs transition ${
                      isOn
                        ? 'border-indigo-400 bg-indigo-500/20 text-slate-100'
                        : 'border-slate-700 text-slate-400 hover:bg-slate-800'
                    }`}
                  >
                    {monthLabelFromId(monthId, locale)}
                    {monthsWithData.has(monthId) ? <span className="ms-1 text-amber-300">●</span> : null}
                  </button>
                )
              })}
            </div>
            {selectedMonths.some((id) => monthsWithData.has(id)) ? (
              <p className="mt-2 text-xs text-amber-300">● {labels.bankWillReplace}</p>
            ) : null}
          </div>

          {totals ? (
            <>
              {/* Salary timing */}
              <label className="mt-5 flex items-start gap-3 rounded-xl border border-slate-800 bg-slate-900/60 p-3 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={salaryPaidAhead}
                  onChange={(event) => setSalaryChoice(event.target.checked)}
                />
                <span>
                  <span className="font-medium text-slate-100">{labels.bankSalaryAhead}</span>
                  <span className="mt-0.5 block text-xs text-slate-400">
                    {labels.bankSalaryAheadSub}
                    {firstMonthMissingSalary
                      ? ` ${labels.bankSalaryFirstMonth(monthLabelFromId(selectedMonths[0], locale))}`
                      : ''}
                  </span>
                </span>
              </label>
              {/* Summary */}
              <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: labels.bankIncome, value: money(totals.income), tone: 'text-emerald-300' },
                  { label: labels.bankSpent, value: money(totals.spent), tone: 'text-slate-100' },
                  { label: labels.bankToSavings, value: money(totals.saved), tone: 'text-sky-300' },
                  {
                    label: labels.bankToCheck,
                    value: String(importantGuesses.length),
                    tone: importantGuesses.length ? 'text-amber-300' : 'text-emerald-300',
                  },
                ].map((tile) => (
                  <div key={tile.label} className="rounded-xl border border-slate-800 bg-slate-900/60 p-3">
                    <p className="text-xs text-slate-400">{tile.label}</p>
                    <p className={`mt-1 text-lg font-semibold tabular-nums ${tile.tone}`}>{tile.value}</p>
                  </div>
                ))}
              </div>

              {/* Guesses first */}
              {guessedGroups.length ? (
                <div className="mt-6">
                  <h3 className="text-sm font-semibold text-slate-100">⚠️ {labels.bankCheckThese}</h3>
                  <p className="mt-0.5 text-xs text-slate-400">{labels.bankCheckTheseSub}</p>
                  <ul className="mt-3 space-y-2">
                    {guessedGroups.map((group) => renderGroupRow(group, { showReason: true }))}
                  </ul>
                  {allGuessedGroups.length > importantGuesses.length ? (
                    <button
                      type="button"
                      onClick={() => setShowAllGuesses((value) => !value)}
                      className="mt-2 text-xs text-indigo-300 hover:underline"
                    >
                      {showAllGuesses
                        ? labels.bankShowFewerGuesses
                        : labels.bankShowSmallGuesses(allGuessedGroups.length - importantGuesses.length)}
                    </button>
                  ) : null}
                </div>
              ) : null}

              {/* Everything, folded by destination */}
              <div className="mt-6">
                <h3 className="text-sm font-semibold text-slate-100">{labels.bankEverything}</h3>
                <div className="mt-3 space-y-2">
                  {sections.map((section) => (
                    <details key={section.target} className="group rounded-xl border border-slate-800">
                      <summary className="flex cursor-pointer list-none items-center gap-3 px-3 py-2.5">
                        <span className="text-slate-400 transition group-open:rotate-90">›</span>
                        <span className="flex-1 text-sm text-slate-100">{targetLabel(section.target)}</span>
                        <span className="text-xs text-slate-400">{labels.bankGroups(section.groups.length)}</span>
                        <span className="w-24 text-end text-sm tabular-nums text-slate-200">
                          {section.target === 'internal' ? '—' : money(Math.abs(section.total))}
                        </span>
                      </summary>
                      <ul className="space-y-2 px-3 pb-3">
                        {section.groups.map((group) => renderGroupRow(group))}
                      </ul>
                    </details>
                  ))}
                </div>
              </div>

              {/* Apply */}
              <div className="mt-6 flex flex-col gap-3 border-t border-slate-800 pt-4 sm:flex-row sm:items-center sm:justify-between">
                {canSetOpening ? (
                  <label className="flex items-start gap-2 text-sm text-slate-300">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={useBankOpening}
                      onChange={(event) => setUseBankOpening(event.target.checked)}
                    />
                    <span>
                      {labels.bankUseOpening(
                        monthLabelFromId(firstSelected, locale),
                        money(aggregate.openingBalance),
                      )}
                    </span>
                  </label>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  onClick={apply}
                  disabled={!selectedMonths.length}
                  className="rounded-xl bg-indigo-500 px-5 py-2.5 text-sm font-semibold text-indigo-50 shadow hover:bg-indigo-400 disabled:opacity-40"
                >
                  {labels.bankImportButton(selectedMonths.length)}
                </button>
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  )
}
