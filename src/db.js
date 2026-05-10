import { createClient } from '@supabase/supabase-js'

export const STORAGE_KEYS = {
  transactions: 'transactions',
  recurring: 'recurring',
  expenseCategories: 'expense-cats',
  incomeCategories: 'income-cats',
  budgets: 'budgets',
  categoryColors: 'cat-colors',
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY
const hasSupabaseConfig = Boolean(supabaseUrl && supabaseAnonKey)

const supabase = hasSupabaseConfig
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

let migrationPromise = null
let normalizedAvailable = null

function loadLocal(key, fallback) {
  if (typeof window === 'undefined') return fallback

  const raw = window.localStorage.getItem(key)
  if (raw == null) return fallback

  try {
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

function saveLocal(key, value) {
  if (typeof window === 'undefined') return
  window.localStorage.setItem(key, JSON.stringify(value))
}

async function loadLegacyRemote(key, fallback) {
  if (!supabase) return loadLocal(key, fallback)

  const { data, error } = await supabase
    .from('budget_store')
    .select('value')
    .eq('key', key)
    .maybeSingle()

  if (error || !data) return loadLocal(key, fallback)
  return data.value
}

async function saveLegacyRemote(key, val) {
  saveLocal(key, val)
  if (!supabase) return { storage: 'local' }

  const { error } = await supabase
    .from('budget_store')
    .upsert({ key, value: val, updated_at: new Date().toISOString() })

  if (error) return { storage: 'local', error }
  return { storage: 'remote' }
}

const toTransactionRow = (tx) => ({
  id: String(tx.id),
  type: tx.type || 'expense',
  amount: Number(tx.amount) || 0,
  date: tx.date,
  main_category: tx.mainCategory || null,
  sub_category: tx.subCategory || tx.category || null,
  category: tx.category || tx.subCategory || null,
  memo: tx.memo || null,
  is_recurring: Boolean(tx.isRecurring),
  recurring_id: tx.recurringId || null,
})

const fromTransactionRow = (row) => ({
  id: row.id,
  type: row.type,
  amount: row.amount,
  date: row.date,
  mainCategory: row.main_category || '',
  subCategory: row.sub_category || row.category || '',
  category: row.category || row.sub_category || '',
  memo: row.memo || '',
  isRecurring: Boolean(row.is_recurring),
  recurringId: row.recurring_id || undefined,
})

const toRecurringRow = (item) => ({
  id: String(item.id),
  type: item.type || 'expense',
  amount: Number(item.amount) || 0,
  day: Number(item.day) || 1,
  main_category: item.mainCategory || null,
  sub_category: item.subCategory || item.category || null,
  category: item.category || item.subCategory || null,
  memo: item.memo || null,
  active: item.active !== false,
})

const fromRecurringRow = (row) => ({
  id: row.id,
  type: row.type,
  amount: row.amount,
  day: row.day,
  mainCategory: row.main_category || '',
  subCategory: row.sub_category || row.category || '',
  category: row.category || row.sub_category || '',
  memo: row.memo || '',
  active: row.active !== false,
})

const categoryId = (kind, name) => `${kind}:${name}`
const budgetId = (month, category) => `${month}:${category}`

function budgetRowsFromMap(budgets = {}) {
  return Object.entries(budgets || {}).flatMap(([month, values]) =>
    Object.entries(values || {}).map(([category, amount]) => ({
      id: budgetId(month, category),
      month,
      category,
      amount: Number(amount) || 0,
    })),
  )
}

function budgetMapFromRows(rows = []) {
  return rows.reduce((acc, row) => {
    acc[row.month] = acc[row.month] || {}
    acc[row.month][row.category] = row.amount
    return acc
  }, {})
}

async function tableExists() {
  if (normalizedAvailable != null) return normalizedAvailable
  if (!supabase) {
    normalizedAvailable = false
    return false
  }

  const { error } = await supabase.from('app_metadata').select('key').limit(1)
  normalizedAvailable = !error
  return normalizedAvailable
}

async function getMetadata(key) {
  const { data, error } = await supabase
    .from('app_metadata')
    .select('value')
    .eq('key', key)
    .maybeSingle()

  if (error) throw error
  return data?.value
}

async function setMetadata(key, value) {
  const { error } = await supabase
    .from('app_metadata')
    .upsert({ key, value, updated_at: new Date().toISOString() })

  if (error) throw error
}

async function upsertRows(table, rows) {
  if (!rows.length) return
  const { error } = await supabase.from(table).upsert(rows)
  if (error) throw error
}

async function deleteMissingRows(table, idColumn, keepIds) {
  const { data, error } = await supabase.from(table).select(idColumn)
  if (error) throw error

  const keep = new Set(keepIds.map(String))
  const stale = (data || []).map((row) => row[idColumn]).filter((id) => !keep.has(String(id)))

  const results = await Promise.all(stale.map((id) =>
    supabase.from(table).delete().eq(idColumn, id),
  ))
  const deleteError = results.find((result) => result.error)?.error
  if (deleteError) throw deleteError
}

async function replaceRows(table, idColumn, rows) {
  await upsertRows(table, rows)
  await deleteMissingRows(table, idColumn, rows.map((row) => row[idColumn]))
}

async function migrateLegacyToNormalized() {
  if (!await tableExists()) return false

  const marker = await getMetadata('normalized_v1_migrated')
  if (marker === true || marker?.done === true) return true

  const [transactions, recurring, expenseCats, incomeCats, budgets, colors] = await Promise.all([
    loadLegacyRemote(STORAGE_KEYS.transactions, []),
    loadLegacyRemote(STORAGE_KEYS.recurring, []),
    loadLegacyRemote(STORAGE_KEYS.expenseCategories, []),
    loadLegacyRemote(STORAGE_KEYS.incomeCategories, []),
    loadLegacyRemote(STORAGE_KEYS.budgets, {}),
    loadLegacyRemote(STORAGE_KEYS.categoryColors, {}),
  ])

  await upsertRows('transactions', (transactions || []).filter((item) => item?.id && item?.date).map(toTransactionRow))
  await upsertRows('recurring_transactions', (recurring || []).filter((item) => item?.id).map(toRecurringRow))

  const categoryRows = [
    ...(expenseCats || []).map((name) => ({
      id: categoryId('expense', name),
      kind: 'expense',
      name,
      color: colors?.[name] || null,
    })),
    ...(incomeCats || []).map((name) => ({
      id: categoryId('income', name),
      kind: 'income',
      name,
      color: colors?.[name] || null,
    })),
  ]
  await upsertRows('categories', categoryRows)
  await upsertRows('budgets', budgetRowsFromMap(budgets))
  await setMetadata('normalized_v1_migrated', { done: true, at: new Date().toISOString() })
  return true
}

async function ensureMigration() {
  if (!migrationPromise) {
    migrationPromise = migrateLegacyToNormalized().catch((error) => {
      normalizedAvailable = false
      console.warn('Normalized storage unavailable; using legacy storage.', error)
      return false
    })
  }
  return migrationPromise
}

async function loadNormalized(key, fallback) {
  await ensureMigration()
  if (!await tableExists()) return loadLegacyRemote(key, fallback)

  if (key === STORAGE_KEYS.transactions) {
    const { data, error } = await supabase.from('transactions').select('*').order('date', { ascending: false })
    if (error) throw error
    return (data || []).map(fromTransactionRow)
  }

  if (key === STORAGE_KEYS.recurring) {
    const { data, error } = await supabase.from('recurring_transactions').select('*').order('day', { ascending: true })
    if (error) throw error
    return (data || []).filter((item) => item.active !== false).map(fromRecurringRow)
  }

  if (key === STORAGE_KEYS.expenseCategories || key === STORAGE_KEYS.incomeCategories) {
    const kind = key === STORAGE_KEYS.expenseCategories ? 'expense' : 'income'
    const { data, error } = await supabase.from('categories').select('name').eq('kind', kind).order('name')
    if (error) throw error
    return (data || []).map((row) => row.name)
  }

  if (key === STORAGE_KEYS.categoryColors) {
    const { data, error } = await supabase.from('categories').select('name,color').not('color', 'is', null)
    if (error) throw error
    return (data || []).reduce((acc, row) => ({ ...acc, [row.name]: row.color }), {})
  }

  if (key === STORAGE_KEYS.budgets) {
    const { data, error } = await supabase.from('budgets').select('month,category,amount').order('month')
    if (error) throw error
    return budgetMapFromRows(data || [])
  }

  return loadLegacyRemote(key, fallback)
}

async function saveNormalized(key, val) {
  await ensureMigration()
  if (!await tableExists()) return saveLegacyRemote(key, val)

  if (key === STORAGE_KEYS.transactions) {
    await replaceRows('transactions', 'id', (val || []).filter((item) => item?.id && item?.date).map(toTransactionRow))
    return saveLegacyRemote(key, val)
  }

  if (key === STORAGE_KEYS.recurring) {
    await replaceRows('recurring_transactions', 'id', (val || []).filter((item) => item?.id).map(toRecurringRow))
    return saveLegacyRemote(key, val)
  }

  if (key === STORAGE_KEYS.expenseCategories || key === STORAGE_KEYS.incomeCategories) {
    const kind = key === STORAGE_KEYS.expenseCategories ? 'expense' : 'income'
    const colorMap = await load(STORAGE_KEYS.categoryColors, {})
    const rows = (val || []).map((name) => ({
      id: categoryId(kind, name),
      kind,
      name,
      color: colorMap?.[name] || null,
    }))
    await upsertRows('categories', rows)

    const { data, error } = await supabase.from('categories').select('id').eq('kind', kind)
    if (error) throw error
    const keep = new Set(rows.map((row) => row.id))
    const deleteResults = await Promise.all((data || [])
      .filter((row) => !keep.has(row.id))
      .map((row) => supabase.from('categories').delete().eq('id', row.id)))
    const deleteError = deleteResults.find((result) => result.error)?.error
    if (deleteError) throw deleteError
    return saveLegacyRemote(key, val)
  }

  if (key === STORAGE_KEYS.categoryColors) {
    const expenseCats = await load(STORAGE_KEYS.expenseCategories, [])
    const incomeCats = await load(STORAGE_KEYS.incomeCategories, [])
    const rows = [
      ...(expenseCats || []).map((name) => ({ id: categoryId('expense', name), kind: 'expense', name, color: val?.[name] || null })),
      ...(incomeCats || []).map((name) => ({ id: categoryId('income', name), kind: 'income', name, color: val?.[name] || null })),
    ]
    await upsertRows('categories', rows)
    return saveLegacyRemote(key, val)
  }

  if (key === STORAGE_KEYS.budgets) {
    await replaceRows('budgets', 'id', budgetRowsFromMap(val))
    return saveLegacyRemote(key, val)
  }

  return saveLegacyRemote(key, val)
}

export async function load(key, fallback) {
  if (!hasSupabaseConfig) return loadLocal(key, fallback)

  try {
    const value = await loadNormalized(key, fallback)
    saveLocal(key, value)
    return value
  } catch (error) {
    console.warn(`Remote load failed for ${key}; using local backup.`, error)
    return loadLocal(key, fallback)
  }
}

export async function save(key, val) {
  saveLocal(key, val)
  if (!hasSupabaseConfig) return { storage: 'local' }

  try {
    const result = await saveNormalized(key, val)
    return result?.storage === 'local' && result.error ? result : { storage: 'remote' }
  } catch (error) {
    console.warn(`Remote save failed for ${key}; local backup kept.`, error)
    await saveLegacyRemote(key, val).catch(() => null)
    return { storage: 'local', error }
  }
}

export default supabase
