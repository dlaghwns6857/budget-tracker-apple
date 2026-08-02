import { findMainBySubCategory, isSpent } from './categories.js'

// A year read back in one screen.
//
// Everything here comes from transactions that already exist — no schema, no
// new writes. It counts spending, not scheduled charges, for the same reason
// the monthly summary does: a rent payment queued for December should not make
// December look expensive in March.

const getYM = (date) => String(date || '').slice(0, 7)
const monthNo = (ym) => Number(ym.slice(5))

/**
 * Twelve months of one year, plus the totals that summarise them.
 * `asOf` bounds what counts as spent, so a year in progress is not padded with
 * charges that have not happened.
 */
export function annualSummary(transactions = [], year, asOf) {
  const prefix = String(year)
  const cutoff = asOf || `${year}-12-31`

  const months = Array.from({ length: 12 }, (_, i) => ({
    ym: `${prefix}-${String(i + 1).padStart(2, '0')}`,
    month: i + 1,
    income: 0,
    expense: 0,
  }))

  const byCategory = new Map()
  const byMain = new Map()
  let totalIncome = 0
  let totalExpense = 0

  transactions.forEach((tx) => {
    if (!String(tx.date || '').startsWith(prefix)) return
    const slot = months[monthNo(getYM(tx.date)) - 1]
    if (!slot) return

    if (tx.type === 'income') {
      if (tx.date > cutoff) return
      slot.income += tx.amount
      totalIncome += tx.amount
      return
    }
    if (!isSpent(tx, cutoff)) return

    slot.expense += tx.amount
    totalExpense += tx.amount

    const sub = tx.subCategory || tx.category || '기타 예외지출'
    byCategory.set(sub, (byCategory.get(sub) || 0) + tx.amount)
    const main = tx.mainCategory || findMainBySubCategory(sub) || '일회성·예비비'
    byMain.set(main, (byMain.get(main) || 0) + tx.amount)
  })

  const spentMonths = months.filter((m) => m.expense > 0)
  const rank = (map) =>
    [...map.entries()]
      .map(([name, value]) => ({ name, value }))
      .sort((a, b) => b.value - a.value)

  return {
    year: Number(year),
    months,
    totalIncome,
    totalExpense,
    net: totalIncome - totalExpense,
    // Averaged over months that had any spending, not over twelve — a year
    // three months in would otherwise report a quarter of its real rate.
    monthlyAverage: spentMonths.length ? Math.round(totalExpense / spentMonths.length) : 0,
    activeMonths: spentMonths.length,
    busiest: spentMonths.length
      ? spentMonths.reduce((a, b) => (b.expense > a.expense ? b : a))
      : null,
    quietest: spentMonths.length
      ? spentMonths.reduce((a, b) => (b.expense < a.expense ? b : a))
      : null,
    byCategory: rank(byCategory),
    byMain: rank(byMain),
  }
}

/** Years that actually have transactions, newest first. */
export function yearsWithData(transactions = []) {
  const years = new Set()
  transactions.forEach((tx) => {
    const year = String(tx.date || '').slice(0, 4)
    if (year.length === 4) years.add(Number(year))
  })
  return [...years].sort((a, b) => b - a)
}
