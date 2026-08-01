// A month can be budgeted two ways and they coexist.
//
//   총액   — one number for the whole month
//   카테고리 — a per-category limit
//
// Requiring the second was the problem: until you had itemised a budget the
// home screen showed no budget at all, which is a lot of setup before the app
// tells you anything.
//
// The total is stored as a reserved row in the same budgets table rather than
// a new column, so it inherits the existing sync, backup and RLS with no
// migration. Everything that enumerates categories has to skip it, which is
// what `categoryEntries` is for — read budgets through these helpers, never by
// iterating the map directly.

export const TOTAL_KEY = '__total__'

/** Per-category limits for a month, with the reserved total row removed. */
export function categoryEntries(monthBudget = {}) {
  return Object.entries(monthBudget || {}).filter(([category]) => category !== TOTAL_KEY)
}

/** The explicit monthly total, or 0 when none is set. */
export function totalOf(monthBudget = {}) {
  return Number(monthBudget?.[TOTAL_KEY]) || 0
}

/**
 * The number the month is actually measured against: an explicit total when
 * there is one, otherwise the category limits added up. Falling back keeps
 * budgets set the old way working untouched.
 */
export function effectiveTotal(monthBudget = {}, { excludeCategory } = {}) {
  const explicit = totalOf(monthBudget)
  if (explicit > 0) return explicit
  return categoryEntries(monthBudget)
    .filter(([category]) => !excludeCategory || !excludeCategory(category))
    .reduce((sum, [, amount]) => sum + (Number(amount) || 0), 0)
}

/** True when the month has nothing budgeted at all. */
export function isEmptyBudget(monthBudget = {}) {
  return totalOf(monthBudget) === 0 && categoryEntries(monthBudget).length === 0
}

/** The most recent month at or before `before` that has a budget. */
export function latestBudgetedMonth(budgets = {}, before) {
  return Object.keys(budgets || {})
    .filter((month) => month < before && !isEmptyBudget(budgets[month]))
    .sort()
    .pop()
}

export const previousMonth = (ym) => {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 2, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}
