import { EXPENSE_CATEGORY_TREE, EXPENSE_MAIN_CATEGORIES } from './categories.js'

// Hiding, not deleting.
//
// Nobody uses all sixty-odd default categories, but deleting one is destructive
// in a way that is easy to regret: transactions already filed under it keep
// referring to a category the app no longer knows about. Hidden categories are
// simply not offered when picking one. Anything already recorded under them
// still displays, still counts, and still appears in the charts.

export const isHidden = (name, hidden = []) => hidden.includes(name)

/** Categories to offer in a picker: everything not hidden. */
export const visible = (names = [], hidden = []) =>
  names.filter((name) => !isHidden(name, hidden))

export function toggleHidden(name, hidden = []) {
  return isHidden(name, hidden)
    ? hidden.filter((entry) => entry !== name)
    : [...hidden, name]
}

/**
 * Where a self-added category belongs. Unassigned ones are grouped separately
 * rather than being forced into a bucket they do not fit.
 */
export const parentOf = (name, parents = {}) => {
  const parent = parents?.[name]
  return parent && EXPENSE_MAIN_CATEGORIES.includes(parent) ? parent : null
}

/**
 * Sub-categories offered under a main category: its own, plus any self-added
 * ones assigned to it, minus anything hidden.
 */
export function subCategoriesFor(main, { customCategories = [], settings = {} } = {}) {
  const { hiddenCategories = [], customCategoryParents = {} } = settings
  const own = EXPENSE_CATEGORY_TREE[main] || []
  const adopted = customCategories.filter((name) => parentOf(name, customCategoryParents) === main)
  return visible([...own, ...adopted], hiddenCategories)
}

/** Self-added categories with no main category chosen for them. */
export const unassignedCustom = (customCategories = [], parents = {}) =>
  customCategories.filter((name) => !parentOf(name, parents))
