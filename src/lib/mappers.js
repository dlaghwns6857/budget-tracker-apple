// Row <-> model translation. The database uses snake_case and the UI uses
// camelCase; `category` is kept alongside `sub_category` because rows written
// before the two-level category tree only ever filled `category`.

export const toTransactionRow = (tx) => ({
  id: String(tx.id),
  type: tx.type || 'expense',
  amount: Number(tx.amount) || 0,
  date: tx.date,
  main_category: tx.mainCategory || null,
  sub_category: tx.subCategory || tx.category || null,
  category: tx.category || tx.subCategory || null,
  memo: tx.memo || null,
  merchant: tx.merchant || null,
  is_recurring: Boolean(tx.isRecurring),
  recurring_id: tx.recurringId || null,
  recurring_date: tx.recurringId ? tx.recurringDate || tx.date : null,
  recurring_skipped: Boolean(tx.recurringId && tx.recurringSkipped),
  account_id: tx.accountId || null,
  receipt_path: tx.receiptPath || null,
})

export const fromTransactionRow = (row) => ({
  id: row.id,
  type: row.type,
  amount: row.amount,
  date: row.date,
  mainCategory: row.main_category || '',
  subCategory: row.sub_category || row.category || '',
  category: row.category || row.sub_category || '',
  memo: row.memo || '',
  merchant: row.merchant || '',
  isRecurring: Boolean(row.is_recurring),
  recurringId: row.recurring_id || undefined,
  recurringDate: row.recurring_id ? row.recurring_date || row.date : undefined,
  recurringSkipped: Boolean(row.recurring_skipped),
  accountId: row.account_id || null,
  receiptPath: row.receipt_path || null,
})

export const toRecurringRow = (item) => ({
  id: String(item.id),
  type: item.type || 'expense',
  amount: Number(item.amount) || 0,
  // `day` stays populated for every period so a row written by this version is
  // still readable by one that only understands monthly.
  day: Number(item.day) || 1,
  period: item.period || 'monthly',
  weekday: Number.isInteger(item.weekday) ? item.weekday : null,
  month: item.period === 'yearly' ? Number(item.month) || 1 : null,
  anchor: item.period === 'biweekly' ? item.anchor || null : null,
  main_category: item.mainCategory || null,
  sub_category: item.subCategory || item.category || null,
  category: item.category || item.subCategory || null,
  memo: item.memo || null,
  active: item.active !== false,
})

export const fromRecurringRow = (row) => ({
  id: row.id,
  type: row.type,
  amount: row.amount,
  day: row.day,
  // Rows written before periods existed have no column; they are monthly.
  period: row.period || 'monthly',
  weekday: Number.isInteger(row.weekday) ? row.weekday : 0,
  month: row.month || 1,
  anchor: row.anchor || null,
  mainCategory: row.main_category || '',
  subCategory: row.sub_category || row.category || '',
  category: row.category || row.sub_category || '',
  memo: row.memo || '',
  active: row.active !== false,
})

export const categoryId = (kind, name) => `${kind}:${name}`
export const budgetId = (month, category) => `${month}:${category}`

export function budgetMapFromRows(rows = []) {
  return rows.reduce((acc, row) => {
    acc[row.month] = acc[row.month] || {}
    acc[row.month][row.category] = row.amount
    return acc
  }, {})
}

export function budgetRowsFromMap(budgets = {}) {
  return Object.entries(budgets || {}).flatMap(([month, values]) =>
    Object.entries(values || {}).map(([category, amount]) => ({
      id: budgetId(month, category),
      month,
      category,
      amount: Number(amount) || 0,
    })),
  )
}

export const toAccountRow = (account) => ({
  id: String(account.id),
  name: String(account.name || '').trim(),
  kind: account.kind || 'bank',
  color: account.color || null,
  balance: Number(account.balance) || 0,
  // The date the figure was read off the bank. Null means never reconciled,
  // which the UI reports rather than papering over with a guess.
  balance_as_of: account.balanceAsOf || null,
  is_default: Boolean(account.isDefault),
  sort_order: Number(account.sortOrder) || 0,
  archived: Boolean(account.archived),
})

export const fromAccountRow = (row) => ({
  id: row.id,
  name: row.name || '',
  kind: row.kind || 'bank',
  color: row.color || null,
  balance: Number(row.balance) || 0,
  balanceAsOf: row.balance_as_of || null,
  isDefault: Boolean(row.is_default),
  sortOrder: Number(row.sort_order) || 0,
  archived: Boolean(row.archived),
})
