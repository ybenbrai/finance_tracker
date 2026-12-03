/**
 * CBC / KBC bank export importer.
 *
 * The CBC Touch "export" CSV is Windows-1252 encoded, semicolon separated, uses CR line
 * endings and pads fields with spaces. Columns are matched by header name (French or Dutch),
 * never by position.
 */

const HEADER_ALIASES = {
  account: ['numero de compte', 'rekeningnummer'],
  holder: ['nom', 'naam'],
  currency: ['devise', 'munt'],
  date: ['date', 'datum'],
  description: ['description', 'omschrijving'],
  valueDate: ['valeur', 'valuta'],
  amount: ['montant', 'bedrag'],
  balance: ['solde', 'saldo'],
  counterpartyAccount: ['numero de compte contrepartie', 'rekeningnummer tegenpartij'],
  counterpartyName: ['nom contrepartie', 'naam tegenpartij'],
  structuredCommunication: ['communication structuree', 'gestructureerde mededeling'],
  freeCommunication: ['communication libre', 'vrije mededeling'],
}

function normalizeHeader(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/�/g, 'e') // a mis-decoded "é"
    .trim()
    .toLowerCase()
}

function parseDelimitedLine(line, delimiter) {
  const values = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i += 1
      } else {
        inQuotes = !inQuotes
      }
    } else if (char === delimiter && !inQuotes) {
      values.push(current)
      current = ''
    } else {
      current += char
    }
  }
  values.push(current)
  return values
}

/** "1.234,56" / "-27,62" / "2538.05" -> number */
export function parseEuroAmount(value) {
  const text = String(value ?? '').trim().replace(/\s/g, '')
  if (!text) {
    return 0
  }
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text
  const parsed = Number(normalized)
  return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0
}

/** "28/11/2026" -> "2026-11-28" */
function parseSlashDate(value) {
  const match = String(value || '').trim().match(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/)
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null
}

/** Card payments carry the real purchase date: "... 28-11-2026 A 15.56 HEURES ..." */
function purchaseDateFromDescription(description) {
  const match = description.match(/(\d{2})-(\d{2})-(\d{4})\s+(?:A|OM)\s+\d{2}[.:]\d{2}\s+(?:HEURES|UUR)/)
  return match ? `${match[3]}-${match[2]}-${match[1]}` : null
}

function squash(value) {
  return String(value || '').replace(/\s+/g, ' ').trim()
}

function detectKind(description, amount) {
  const d = description.toUpperCase()
  if (/^(PAIEMENT|BETALING)/.test(d)) return 'card'
  if (/^(DOMICILIATION|DOMICILIERING|EUROPESE DOMICILIERING)/.test(d)) return 'directDebit'
  if (/^(RETRAIT|GELDOPNEMING|OPNAME)/.test(d)) return 'cash'
  if (/^(FORFAIT|FRAIS|KOSTEN|BIJDRAGE|COTISATION)/.test(d)) return 'fee'
  if (/^(VIREMENT|OVERSCHRIJVING|STORTING)/.test(d)) return amount >= 0 ? 'transferIn' : 'transferOut'
  if (/INTERET|INTREST|PRIME DE FIDELITE|GETROUWHEIDSPREMIE/.test(d)) return 'interest'
  return amount >= 0 ? 'otherIn' : 'otherOut'
}

function extractMerchant(kind, description, counterpartyName) {
  const d = squash(description)
  if (kind === 'card') {
    const match = d.match(/(?:HEURES|UUR)\s+(.+?)\s+(?:AVEC|MET|PAIEMENT SANS|NUMERO DE CARTE|TITULAIRE)\b/)
    let name = match ? match[1] : d.replace(/^(PAIEMENT|BETALING)\S*\s+(PAR|MET)\s+\S+\s+\S+/, '')
    // Drop the trailing "BE1070 ANDERLECHT" / "NL1015NA AMSTERDAM" postal part.
    name = name.replace(/\s+[A-Z]{2}[- ]?\d{3,6}[A-Z]{0,2}\s+.*$/, '')
    return squash(name) || 'Card payment'
  }
  if (kind === 'directDebit') {
    const match = d.match(/(?:CREANCIER|SCHULDEISER)\s*:\s*(.+?)\s+(?:REF\.|REFERENTIE|REFERENCE)/)
    return squash(match ? match[1] : counterpartyName) || 'Direct debit'
  }
  if (kind === 'cash') return 'Cash withdrawal'
  if (kind === 'fee') return 'Bank fees'
  if (kind === 'interest') return 'Interest'
  return squash(counterpartyName) || squash(d.split(' ').slice(0, 4).join(' '))
}

/** Stable key used to group transactions and remember the user's choice. */
function groupKeyFor(tx) {
  if (tx.kind === 'cash') return 'cash'
  if (tx.kind === 'fee') return 'fee'
  if (tx.kind === 'interest') return 'interest'
  if ((tx.kind === 'transferIn' || tx.kind === 'transferOut') && tx.counterpartyAccount) {
    return `iban:${tx.counterpartyAccount}`
  }
  const base = tx.merchant
    .toUpperCase()
    .split(/\s+/)
    .filter((token) => !/\d{2,}/.test(token)) // store numbers, references
    .join(' ')
    .replace(/[*]+/g, ' ')
    .trim()
  return `${tx.kind === 'directDebit' ? 'dd' : 'm'}:${base || tx.merchant.toUpperCase()}`
}

function hashString(text) {
  let hash = 5381
  for (let i = 0; i < text.length; i += 1) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0
  }
  return (hash >>> 0).toString(36)
}

/**
 * Parse one CBC/KBC export. `buffer` is an ArrayBuffer (decoded as Windows-1252)
 * or an already-decoded string.
 */
export function parseBankExport(buffer, fileName = '') {
  const text =
    typeof buffer === 'string' ? buffer : new TextDecoder('windows-1252').decode(buffer)
  const lines = text.split(/\r\n|\r|\n/).filter((line) => line.trim())
  if (lines.length < 2) {
    throw new Error(`${fileName}: the file is empty.`)
  }

  const header = parseDelimitedLine(lines[0], ';').map(normalizeHeader)
  const index = {}
  Object.entries(HEADER_ALIASES).forEach(([field, aliases]) => {
    index[field] = header.findIndex((name) => aliases.includes(name))
  })
  if (index.amount < 0 || index.date < 0 || index.description < 0) {
    throw new Error(`${fileName}: this does not look like a CBC/KBC account export.`)
  }

  const cell = (row, field) => (index[field] >= 0 ? String(row[index[field]] ?? '').trim() : '')
  const seen = new Map()
  const transactions = lines.slice(1).map((line, position) => {
    const row = parseDelimitedLine(line, ';')
    const description = squash(cell(row, 'description'))
    const amount = parseEuroAmount(cell(row, 'amount'))
    const bookingDate = parseSlashDate(cell(row, 'date')) || parseSlashDate(cell(row, 'valueDate'))
    const date = purchaseDateFromDescription(description) || bookingDate
    const kind = detectKind(description, amount)
    const counterpartyName = squash(cell(row, 'counterpartyName'))
    const tx = {
      account: cell(row, 'account').replace(/\s/g, ''),
      holder: squash(cell(row, 'holder')),
      currency: cell(row, 'currency') || 'EUR',
      bookingDate,
      date,
      monthId: date ? date.slice(0, 7) : null,
      description,
      amount,
      balance: cell(row, 'balance') ? parseEuroAmount(cell(row, 'balance')) : null,
      kind,
      counterpartyAccount: cell(row, 'counterpartyAccount').replace(/\s/g, ''),
      counterpartyName,
      communication: squash(cell(row, 'freeCommunication') || cell(row, 'structuredCommunication')),
      position,
    }
    tx.merchant = extractMerchant(kind, description, counterpartyName)
    tx.groupKey = groupKeyFor(tx)
    // Stable id for identical rows (same coffee twice in a minute) via an occurrence counter.
    const base = hashString(`${tx.account}|${tx.bookingDate}|${tx.amount}|${description}`)
    const count = seen.get(base) || 0
    seen.set(base, count + 1)
    tx.id = `${base}-${count}`
    return tx
  })

  const valid = transactions.filter((tx) => tx.monthId)
  if (!valid.length) {
    throw new Error(`${fileName}: no dated transactions found.`)
  }
  const account = valid[0].account
  return {
    fileName,
    account,
    holder: valid[0].holder,
    currency: valid[0].currency,
    transactions: valid,
    cardPayments: valid.filter((tx) => tx.kind === 'card').length,
  }
}

/* ------------------------------------------------------------------ */
/* Categorisation                                                      */
/* ------------------------------------------------------------------ */

/** Categories the importer may suggest when the tracker does not have them yet. */
export const SUGGESTED_CATEGORIES = {
  rent: { icon: '🏠' },
  food: { icon: '🛒' },
  eating_out: { icon: '🍔' },
  transport: { icon: '🚌' },
  internet: { icon: '📱' },
  insurance: { icon: '🛡️' },
  utilities: { icon: '💡' },
  shopping: { icon: '🛍️' },
  travel: { icon: '✈️' },
  subscriptions: { icon: '🔁' },
  cash: { icon: '💵' },
  bank_fees: { icon: '🏦' },
  loan: { icon: '💳' },
  taxes: { icon: '🏛️' },
  sent_to_people: { icon: '👥' },
  misc: { icon: '📦' },
}

// Order matters: the first matching rule wins. `kinds` limits a rule to some transaction kinds.
const RULES = [
  { category: 'loan', words: ['PRET ', 'PRÊT', 'LENING', 'KREDIET', 'CREDIT HYPOTHECAIRE', 'CREDIT A LA CONSOMMATION', 'REMBOURSEMENT CREDIT', 'ECHEANCE CREDIT', 'AFLOSSING', 'COFIDIS', 'CETELEM', 'BUY WAY', 'BUYWAY', 'SANTANDER CONSUMER', 'ALPHA CREDIT', 'BEOBANK', 'RECORD CREDIT', 'FINAREF', 'KLARNA', 'SCALAPAY', 'ONEY', 'ALMA'] },
  { category: 'taxes', words: ['ADMINISTRATION COMMUNALE', 'COMMUNE DE', 'GEMEENTE', 'VILLE DE', 'STAD ', 'SPF FINANCES', 'FOD FINANCIEN', 'SPW', 'PRECOMPTE', 'TAXE', 'BELASTING', 'AMENDE', 'BOETE'] },
  { category: 'misc', words: ['REVOLUT', 'WISE', 'PAYPAL', 'SPEEDWASH', 'WASSERETTE', 'LAVOIR', 'WASSALON'] },
  { category: 'utilities', kinds: ['directDebit', 'transferIn', 'transferOut'], words: ['TOTALENERGIES', 'ENGIE', 'LUMINUS', 'ECOPOWER', 'MEGA ', 'OCTA+', 'BOLT ENERGIE', 'ESSENT'] },
  { category: 'utilities', words: ['EAUX', 'S.W.D.E', 'SWDE', 'VIVAQUA', 'CILE', 'INBW', 'ORES', 'RESA', 'SIBELGA', 'FLUVIUS', 'PIDPA', 'DE WATERGROEP'] },
  { category: 'internet', words: ['ORANGE', 'PROXIMUS', 'TELENET', 'VOO', 'SCARLET', 'MOBILE VIKINGS', 'BASE ', 'HEY!', 'DIGI '] },
  { category: 'insurance', words: ['QOVER', 'PARTENA', 'MUTUALIT', 'MUTUALITE', 'SOLIDARIS', 'HELAN', 'AXA', 'ETHIAS', 'AG INSURANCE', 'BALOISE', 'ALLIANZ', 'DKV', 'P&V', 'VIVIUM', 'YUZZU', 'FEDERALE', 'CORONA DIRECT'] },
  { category: 'food', words: ['DELHAIZE', 'COLRUYT', 'ALDI', 'LIDL', 'CARREFOUR', 'INTERMARCHE', 'SPAR ', 'OKAY', 'PROXY', 'MATCH ', 'CORA', 'ALBERT HEIJN', 'MERCADONA', 'JUMBO', 'EUROCASH', 'SUPERETTE', '-FOOD', 'BAZAR', 'BOUCHERIE', 'BOULANGERIE', 'POINT CHAUD', 'AD NAMUR', 'AD DELHAIZE', 'CRF '] },
  { category: 'eating_out', words: ['RESTAURANT', 'RESTAURACION', 'MCDONALD', 'MC DONALD', 'KFC', 'QUICK', 'BURGER', 'EATS', 'DELIVEROO', 'TAKEAWAY', 'PIZZA', 'SNACK', 'SNAK', 'FRITERIE', 'KEBAB', 'CAFE', 'COFFEE', 'STARBUCKS', 'TAVERNE', 'BRASSERIE', 'EETHUIS', 'GASTROPUB', 'CHEESECAKE', 'PITTA', 'POULET', 'GLACE', 'KATSU', "O'FLAHERTY", 'PUB ', ' BAR', 'BAGUETTINO', 'EXKI', 'PANOS'] },
  { category: 'transport', kinds: ['card'], words: ['TOTAL', 'SHELL', 'ESSO', 'Q8', 'LUKOIL', 'TEXACO', 'DATS', 'GABRIELS', 'AVIA', 'OCTA'] },
  { category: 'transport', words: ['SNCB', 'NMBS', 'STIB', 'APP TEC', 'TEC ', 'DE LIJN', 'UBER *TRIP', 'UBER TRIP', 'UBR', 'BOLT.EU', 'PARKING', 'SANEF', 'COFIROUTE', 'AUTOPISTA', 'AUTOROUTE', 'APRR', 'VINCI', 'PEAGE', 'WPS PAY', 'SEETY', 'BE-MOBILE', '4411', 'INDIGO', 'INTERPARKING', 'POPPY', 'CAMBIO', 'VILLO', 'BLUE-BIKE'] },
  { category: 'travel', words: ['AIR ARABIA', 'ROYAL AIR MAROC', 'RYANAIR', 'TRANSAVIA', 'BRUSSELS AIRLINES', 'KLM', 'AIR FRANCE', 'VUELING', 'EASYJET', 'TUI', 'KIWI.COM', 'BOOKING', 'AIRBNB', 'HOTEL', 'FERRY', 'EXPEDIA', 'FLIXBUS', 'EUROSTAR', 'MUSEUM', 'KEUKENHOF'] },
  { category: 'subscriptions', words: ['GOOGLE', 'APPLE.COM', 'APPLE SERVICES', 'NETFLIX', 'SPOTIFY', 'DISNEY', 'YOUTUBE', 'PRIME VIDEO', 'OPENAI', 'CHATGPT', 'ANKAMA', 'STEAM', 'PLAYSTATION', 'XBOX', 'NINTENDO', 'DEEZER', 'STREAMZ'] },
  { category: 'shopping', words: ['AMAZON', 'AMZN', 'BOL.COM', 'DECATHLON', 'ACTION', 'PRIMARK', 'IKEA', 'ZARA', 'H&M', 'HEMA', 'KRUIDVAT', 'MEDIA MARKT', 'MEDIAMARKT', 'FNAC', 'COOLBLUE', 'BRICO', 'GAMMA', 'HUBO', 'VANCHAUSS', 'VOORDEELSHOP', 'MULTIHOGAR', 'CYCLES', 'ZALANDO', 'SHEIN', 'TEMU', 'ALIEXPRESS', 'TORFS', 'JBC', 'C&A'] },
]

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

// Whole-word matching, so "ONEY" does not match inside "MONEY".
const COMPILED_RULES = RULES.map((rule) => ({
  ...rule,
  patterns: rule.words.map((word) => {
    const trimmed = word.trim()
    const start = /^[A-Z0-9]/.test(trimmed) ? '(?<![A-Z0-9])' : ''
    const end = /[A-Z0-9]$/.test(trimmed) ? '(?![A-Z0-9])' : ''
    return new RegExp(`${start}${escapeRegExp(trimmed)}${end}`)
  }),
}))

function matchRule(tx) {
  // Card payments: only the merchant name (the rest of the text is card/holder boilerplate).
  const haystack =
    tx.kind === 'card'
      ? tx.merchant.toUpperCase()
      : `${tx.merchant.toUpperCase()} ${tx.description.toUpperCase().slice(0, 160)}`
  for (const rule of COMPILED_RULES) {
    if (rule.kinds && !rule.kinds.includes(tx.kind)) continue
    if (rule.patterns.some((pattern) => pattern.test(haystack))) {
      return rule.category
    }
  }
  return null
}

function normalizeName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/^(MME|MR|M\.|MRS|MS)\s+/i, '')
    .replace(/[^A-Z0-9 ]/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase()
}

/**
 * Suggest a target for every group of transactions.
 * Targets: 'base' | 'extra' | 'internal' | 'ignore' | 'oneoff' | 'cat:<category key>'
 */
export function suggestTargets(parsedFiles) {
  const ownAccounts = new Set(parsedFiles.map((file) => file.account))
  const holders = new Set(parsedFiles.map((file) => normalizeName(file.holder)).filter(Boolean))
  const all = parsedFiles.flatMap((file) => file.transactions)

  // Salary: money in from the same payer in at least 3 different months, averaging 500+.
  const incomeByPayer = new Map()
  all.forEach((tx) => {
    if (tx.amount <= 0 || tx.kind !== 'transferIn') return
    const entry = incomeByPayer.get(tx.groupKey) || { months: new Set(), total: 0, count: 0 }
    entry.months.add(tx.monthId)
    entry.total += tx.amount
    entry.count += 1
    incomeByPayer.set(tx.groupKey, entry)
  })
  const salaryKeys = new Set(
    [...incomeByPayer.entries()]
      .filter(([, entry]) => entry.months.size >= 3 && entry.total / entry.count >= 500)
      .map(([key]) => key),
  )

  // Rent: the same payee receives a similar 300+ amount in at least 3 different months.
  const transfersOut = new Map()
  all.forEach((tx) => {
    if (tx.kind !== 'transferOut' || -tx.amount < 300) return
    const entry = transfersOut.get(tx.groupKey) || { months: new Set(), amounts: [] }
    entry.months.add(tx.monthId)
    entry.amounts.push(-tx.amount)
    transfersOut.set(tx.groupKey, entry)
  })
  const rentKeys = new Set(
    [...transfersOut.entries()]
      .filter(([, entry]) => {
        if (entry.months.size < 3) return false
        const sorted = [...entry.amounts].sort((a, b) => a - b)
        const median = sorted[Math.floor(sorted.length / 2)]
        return entry.amounts.filter((value) => Math.abs(value - median) <= median * 0.1).length >= entry.amounts.length * 0.7
      })
      .map(([key]) => key),
  )

  // Per-group statistics used for "recurring", "one-time" and best-guess decisions.
  const stats = new Map()
  all.forEach((tx) => {
    const entry = stats.get(tx.groupKey) || { months: new Set(), count: 0, total: 0, amounts: [], sample: tx }
    entry.months.add(tx.monthId)
    entry.count += 1
    entry.total += tx.amount
    entry.amounts.push(Math.abs(tx.amount))
    stats.set(tx.groupKey, entry)
  })
  const isRegular = (entry) => {
    // About once a month, with a similar amount each time.
    if (entry.months.size < 3 || entry.count > entry.months.size * 1.3) return false
    const sorted = [...entry.amounts].sort((a, b) => a - b)
    const median = sorted[Math.floor(sorted.length / 2)]
    // Similar amounts each time (within 25% of the median) = a bill or subscription.
    return entry.amounts.filter((value) => Math.abs(value - median) <= median * 0.25).length >= entry.count * 0.7
  }

  const suggestions = {}
  stats.forEach((entry, groupKey) => {
    const tx = entry.sample
    const average = Math.abs(entry.total) / entry.count
    const recurring = entry.months.size >= 3
    const isOwnTransfer =
      (tx.kind === 'transferIn' || tx.kind === 'transferOut') &&
      (ownAccounts.has(tx.counterpartyAccount) || holders.has(normalizeName(tx.counterpartyName)))

    let target
    let reason
    if (isOwnTransfer) [target, reason] = ['internal', 'own']
    else if (salaryKeys.has(groupKey)) [target, reason] = ['base', 'salary']
    else if (rentKeys.has(groupKey)) [target, reason] = ['cat:rent', 'rent']
    else if (tx.kind === 'cash') [target, reason] = ['cat:cash', 'rule']
    else if (tx.kind === 'fee') [target, reason] = ['cat:bank_fees', 'rule']
    else if (tx.kind === 'interest') [target, reason] = ['extra', 'rule']
    else {
      const category = matchRule(tx)
      if (category) {
        // A single bigger shopping trip is a one-time purchase, not a monthly category.
        if (category === 'shopping' && entry.months.size === 1 && average >= 50) {
          ;[target, reason] = ['oneoff', 'oneTime']
        } else {
          ;[target, reason] = [`cat:${category}`, 'rule']
        }
      } else if (entry.total > 0) {
        ;[target, reason] = ['extra', 'guess']
      } else if (tx.kind === 'transferOut') {
        ;[target, reason] = ['cat:sent_to_people', 'guess']
      } else if (tx.kind === 'directDebit') {
        ;[target, reason] = ['cat:utilities', 'guess'] // unknown direct debits are almost always bills
      } else if (isRegular(entry)) {
        ;[target, reason] = ['cat:subscriptions', 'guess']
      } else if (entry.months.size === 1 && average >= 50) {
        ;[target, reason] = ['oneoff', 'oneTime']
      } else if (average < 30) {
        ;[target, reason] = ['cat:eating_out', 'guess'] // small, repeated card spend: snacks, bars, cafés
      } else {
        ;[target, reason] = ['cat:shopping', 'guess']
      }
    }
    suggestions[groupKey] = { target, reason, recurring: recurring && target !== 'internal' }
  })
  return suggestions
}

/** Group transactions for the review screen. */
export function buildGroups(parsedFiles, months) {
  const monthSet = new Set(months)
  const groups = new Map()
  parsedFiles.forEach((file) => {
    file.transactions.forEach((tx) => {
      if (!monthSet.has(tx.monthId)) return
      const group = groups.get(tx.groupKey) || {
        key: tx.groupKey,
        name: tx.merchant,
        kind: tx.kind,
        transactions: [],
        total: 0,
        months: new Set(),
      }
      group.transactions.push({ ...tx, file: file.account })
      group.total += tx.amount
      group.months.add(tx.monthId)
      groups.set(tx.groupKey, group)
    })
  })
  return [...groups.values()].map((group) => ({
    ...group,
    total: Math.round(group.total * 100) / 100,
    months: [...group.months].sort(),
  }))
}

/* ------------------------------------------------------------------ */
/* Aggregation into tracker months                                      */
/* ------------------------------------------------------------------ */

function round2(value) {
  return Math.round(value * 100) / 100
}

/** End-of-month balance per account; months without activity carry the previous balance. */
function monthEndBalances(file, monthIds) {
  const ordered = [...file.transactions]
    .filter((tx) => tx.balance !== null && tx.bookingDate)
    .sort((a, b) =>
      a.bookingDate === b.bookingDate ? b.position - a.position : a.bookingDate < b.bookingDate ? -1 : 1,
    )
  if (!ordered.length) return {}
  const first = ordered[0]
  let running = round2(first.balance - first.amount) // balance before the first transaction
  const byMonth = {}
  ordered.forEach((tx) => {
    byMonth[tx.bookingDate.slice(0, 7)] = tx.balance
  })
  const result = {}
  const firstMonth = first.bookingDate.slice(0, 7)
  ;[...monthIds].sort().forEach((monthId) => {
    if (monthId < firstMonth) {
      result[monthId] = null
      return
    }
    if (byMonth[monthId] !== undefined) running = byMonth[monthId]
    result[monthId] = running
  })
  return { balances: result, opening: round2(first.balance - first.amount), firstMonth }
}

function nextMonthId(monthId) {
  const [year, month] = monthId.split('-').map(Number)
  const date = new Date(year, month, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

/** Day of the month from which a salary is treated as next month's money. */
export const SALARY_SHIFT_DAY = 20

/**
 * True when the salary usually arrives at the end of the month (paid ahead for the next one).
 */
export function detectSalaryPaidAhead(parsedFiles, targets) {
  const days = parsedFiles
    .flatMap((file) => file.transactions)
    .filter((tx) => targets[tx.groupKey] === 'base' && tx.amount >= 500 && tx.date)
    .map((tx) => Number(tx.date.slice(8, 10)))
  if (days.length < 2) return false
  return days.filter((day) => day >= SALARY_SHIFT_DAY).length >= days.length * 0.6
}

function previousMonthId(monthId) {
  const [year, month] = monthId.split('-').map(Number)
  const date = new Date(year, month - 2, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

/**
 * Turn categorised transactions into per-month tracker values.
 * `roles` maps account -> 'current' | 'savings'; `targets` maps groupKey -> target.
 */
export function aggregateImport({ parsedFiles, roles, targets, months, salaryPaidAhead = false }) {
  const monthSet = new Set(months)
  const exportMonths = new Set(parsedFiles.flatMap((file) => file.transactions.map((tx) => tx.monthId)))
  const lastExportMonth = [...exportMonths].sort().at(-1)
  const hasSavingsFile = parsedFiles.some((file) => roles[file.account] === 'savings')
  const result = {}
  months.forEach((monthId) => {
    result[monthId] = {
      income: 0,
      extraIncome: 0,
      categories: {},
      oneOffs: [],
      bank: { current: null, savings: null, savingsIn: 0, savingsOut: 0, incomeForNextMonth: 0 },
    }
  })
  // Months that only receive a salary paid ahead (e.g. next January): merged, not replaced.
  const ensureIncomeOnlyMonth = (monthId) => {
    if (!result[monthId]) {
      result[monthId] = {
        incomeOnly: true,
        income: 0,
        extraIncome: 0,
        categories: {},
        oneOffs: [],
        bank: { current: null, savings: null, savingsIn: 0, savingsOut: 0, incomeForNextMonth: 0 },
      }
    }
    return result[monthId]
  }

  parsedFiles.forEach((file) => {
    const role = roles[file.account] || 'current'
    file.transactions.forEach((tx) => {
      if (!monthSet.has(tx.monthId)) return
      const month = result[tx.monthId]
      const target = targets[tx.groupKey] || 'cat:misc'

      if (target === 'internal') {
        if (role === 'savings') {
          if (tx.amount > 0) month.bank.savingsIn += tx.amount
          else month.bank.savingsOut += -tx.amount
        } else if (!hasSavingsFile) {
          if (tx.amount < 0) month.bank.savingsIn += -tx.amount
          else month.bank.savingsOut += tx.amount
        }
        return
      }
      if (target === 'ignore') return
      if (target === 'base') {
        const day = tx.date ? Number(tx.date.slice(8, 10)) : 0
        if (salaryPaidAhead && day >= SALARY_SHIFT_DAY) {
          const next = nextMonthId(tx.monthId)
          // Shift into next month when it is imported too, or lies after the export.
          if (monthSet.has(next) || next > lastExportMonth) {
            const destination = monthSet.has(next) ? result[next] : ensureIncomeOnlyMonth(next)
            destination.income += tx.amount
            month.bank.incomeForNextMonth += tx.amount
            return
          }
        }
        month.income += tx.amount
        return
      }
      if (target === 'extra' || (target === 'oneoff' && tx.amount > 0)) {
        month.extraIncome += tx.amount
        return
      }
      if (target === 'oneoff') {
        const day = tx.date ? `${tx.date.slice(8, 10)}/${tx.date.slice(5, 7)}` : ''
        month.oneOffs.push({
          id: `bank-${tx.id}`,
          name: `${tx.merchant}${day ? ` (${day})` : ''}`,
          amount: round2(-tx.amount),
          source: 'bank',
        })
        return
      }
      const category = target.startsWith('cat:') ? target.slice(4) : 'misc'
      // Refunds (positive amounts) reduce the category they belong to.
      month.categories[category] = (month.categories[category] || 0) - tx.amount
    })
  })

  // Clean up rounding, keep categories/income non-negative by moving the excess.
  Object.values(result).forEach((month) => {
    Object.keys(month.categories).forEach((category) => {
      const value = round2(month.categories[category])
      if (value < 0) {
        month.extraIncome += -value
        month.categories[category] = 0
      } else {
        month.categories[category] = value
      }
    })
    if (month.income < 0) {
      month.categories.misc = round2((month.categories.misc || 0) - month.income)
      month.income = 0
    }
    if (month.extraIncome < 0) {
      month.categories.misc = round2((month.categories.misc || 0) - month.extraIncome)
      month.extraIncome = 0
    }
    month.income = round2(month.income)
    month.extraIncome = round2(month.extraIncome)
    month.bank.savingsIn = round2(month.bank.savingsIn)
    month.bank.savingsOut = round2(month.bank.savingsOut)
    month.bank.incomeForNextMonth = round2(month.bank.incomeForNextMonth)
  })

  // Real balances at the end of each month, summed per role.
  let openingBalance = 0
  const firstMonth = [...months].sort()[0]
  const beforeFirst = firstMonth ? previousMonthId(firstMonth) : null
  parsedFiles.forEach((file) => {
    const role = roles[file.account] || 'current'
    const allMonths = new Set([...months, ...(beforeFirst ? [beforeFirst] : [])])
    const { balances = {}, opening = 0, firstMonth: fileFirst } = monthEndBalances(file, allMonths)
    months.forEach((monthId) => {
      if (!result[monthId]) return
      const value = balances[monthId]
      if (value === null || value === undefined) return
      const bank = result[monthId].bank
      bank[role] = round2((bank[role] || 0) + value)
    })
    if (beforeFirst) {
      const before = balances[beforeFirst]
      openingBalance += before === null || before === undefined
        ? fileFirst && fileFirst >= firstMonth
          ? opening
          : 0
        : before
    }
  })

  return { months: result, openingBalance: round2(openingBalance) }
}
