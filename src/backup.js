export const BACKUP_VERSION = 2;

const asArray = (value) => (Array.isArray(value) ? value : []);
const asObject = (value) => (value && typeof value === "object" && !Array.isArray(value) ? value : {});

export function buildBackupPayload({ transactions, recurring, expenseCategories, incomeCategories, budgets, categoryColors, settings }) {
  return {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      transactions: asArray(transactions),
      recurring: asArray(recurring),
      expenseCategories: asArray(expenseCategories),
      incomeCategories: asArray(incomeCategories),
      budgets: asObject(budgets),
      categoryColors: asObject(categoryColors),
      settings: asObject(settings),
    },
  };
}

export function parseBackupPayload(raw) {
  const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
  const data = parsed?.data || parsed || {};
  return {
    version: parsed?.version || BACKUP_VERSION,
    transactions: asArray(data.transactions),
    recurring: asArray(data.recurring),
    expenseCategories: asArray(data.expenseCategories),
    incomeCategories: asArray(data.incomeCategories),
    budgets: asObject(data.budgets),
    categoryColors: asObject(data.categoryColors),
    // Version 1 files predate settings; an empty object restores as "nothing
    // hidden, nothing carried over", which is what those files meant.
    settings: asObject(data.settings),
  };
}

export function mergeById(current, incoming) {
  const map = new Map(asArray(current).map((item) => [item.id, item]));
  asArray(incoming).forEach((item) => {
    if (item?.id) map.set(item.id, { ...map.get(item.id), ...item });
  });
  return Array.from(map.values());
}

export function mergeBudgets(current, incoming) {
  const next = { ...asObject(current) };
  Object.entries(asObject(incoming)).forEach(([month, values]) => {
    next[month] = { ...(next[month] || {}), ...asObject(values) };
  });
  return next;
}

/**
 * Settings are three different shapes and each merges differently: hidden
 * categories are a set, custom parents are a map, and the carry-over flag is a
 * single value the incoming file decides.
 */
export function mergeSettings(current, incoming) {
  const a = asObject(current);
  const b = asObject(incoming);
  return {
    ...a,
    ...b,
    hiddenCategories: Array.from(
      new Set([...asArray(a.hiddenCategories), ...asArray(b.hiddenCategories)]),
    ),
    customCategoryParents: {
      ...asObject(a.customCategoryParents),
      ...asObject(b.customCategoryParents),
    },
  };
}

export function mergeBackupData(current, incoming) {
  const backup = parseBackupPayload(incoming);
  return {
    transactions: mergeById(current.transactions, backup.transactions),
    recurring: mergeById(current.recurring, backup.recurring),
    expenseCategories: Array.from(new Set([...asArray(current.expenseCategories), ...backup.expenseCategories])),
    incomeCategories: Array.from(new Set([...asArray(current.incomeCategories), ...backup.incomeCategories])),
    budgets: mergeBudgets(current.budgets, backup.budgets),
    categoryColors: { ...asObject(current.categoryColors), ...backup.categoryColors },
    settings: mergeSettings(current.settings, backup.settings),
  };
}
