import { supabase, hasSupabaseConfig } from './supabaseClient.js'
import {
  budgetId,
  budgetMapFromRows,
  categoryId,
  fromAccountRow,
  fromRecurringRow,
  fromTransactionRow,
  toAccountRow,
  toRecurringRow,
  toTransactionRow,
} from './mappers.js'
import { dequeue, enqueue, readCache, readOutbox, writeCache } from './localCache.js'
import { occurrenceKey } from './recurrence.js'

// PostgREST caps a response at 1000 rows and says nothing about it. Reading a
// single page and treating it as the whole table is what made rows past the
// first thousand invisible — and invisible rows were then absent from the
// backup export too. Every read pages until it sees a short page.
const PAGE_SIZE = 1000

const TABLES = {
  transactions: 'transactions',
  recurring: 'recurring_transactions',
  categories: 'categories',
  budgets: 'budgets',
  accounts: 'accounts',
}

const SETTINGS_KEY = 'app_settings'
export const DEFAULT_SETTINGS = {
  carryOverBudget: false,
  // Default categories the user does not want offered. They are never deleted:
  // old transactions still reference them and must keep displaying normally.
  hiddenCategories: [],
  // Which main category a self-added expense category belongs under.
  customCategoryParents: {},
}

export const CACHE_KEYS = {
  transactions: 'transactions',
  recurring: 'recurring',
  expenseCategories: 'expense-cats',
  incomeCategories: 'income-cats',
  budgets: 'budgets',
  categoryColors: 'cat-colors',
  settings: 'settings',
  accounts: 'accounts',
}

async function selectAll(table, { order, ascending = true } = {}) {
  const rows = []
  for (let page = 0; ; page += 1) {
    let query = supabase.from(table).select('*')
    if (order) query = query.order(order, { ascending })
    // A stable tiebreaker keeps rows from shifting between pages when many
    // share the same ordering value.
    query = query.order('id', { ascending: true })
    const { data, error } = await query.range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...(data || []))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}

async function readSettings() {
  if (!supabase) return { ...DEFAULT_SETTINGS }
  const { data, error } = await supabase
    .from('app_metadata')
    .select('value')
    .eq('key', SETTINGS_KEY)
    .maybeSingle()
  if (error) throw error
  return { ...DEFAULT_SETTINGS, ...(data?.value || {}) }
}

// A stale server snapshot must not redisplay an offline edit or delete.
function withPendingWrites(table, rows, toRow, fromRow) {
  const byId = new Map(rows.map((row) => [row.id, row]))
  const occurrenceKeys = table === TABLES.transactions
    ? new Set(rows.filter((row) => row.recurringId).map((row) => occurrenceKey(row.recurringId, row.recurringDate || row.date)))
    : new Set()
  for (const entry of readOutbox()) {
    if (entry.table !== table) continue
    if (entry.kind === 'delete') {
      byId.delete(entry.id)
      continue
    }
    const draft = fromRow({ ...(byId.has(entry.id) ? toRow(byId.get(entry.id)) : {}), ...entry.payload })
    if (entry.kind === 'generate' && occurrenceKeys.has(occurrenceKey(draft.recurringId, draft.recurringDate))) continue
    byId.set(entry.id, draft)
  }
  return Array.from(byId.values())
}

const overlayTransactions = (rows) => withPendingWrites(TABLES.transactions, rows, toTransactionRow, fromTransactionRow)
const overlayRecurring = (rows) => withPendingWrites(TABLES.recurring, rows, toRecurringRow, fromRecurringRow)
  .filter((row) => row.active !== false)

export async function saveSettings(settings) {
  const merged = { ...DEFAULT_SETTINGS, ...settings }
  writeCache(CACHE_KEYS.settings, merged)
  if (!hasSupabaseConfig) return { ok: false, queued: true }
  try {
    const { error } = await supabase
      .from('app_metadata')
      .upsert({ key: SETTINGS_KEY, value: merged, updated_at: new Date().toISOString() })
    if (error) throw error
    return { ok: true }
  } catch (error) {
    console.warn('Settings write failed; kept locally.', error)
    return { ok: false, queued: true, error }
  }
}

/** Read everything the app needs in one pass. Falls back to the cache offline. */
export async function fetchAll() {
  if (!hasSupabaseConfig) return fromCache()

  try {
    const [txRows, recRows, catRows, budgetRows, settings, accountRows] = await Promise.all([
      selectAll(TABLES.transactions, { order: 'date', ascending: false }),
      selectAll(TABLES.recurring, { order: 'day' }),
      selectAll(TABLES.categories, { order: 'name' }),
      selectAll(TABLES.budgets, { order: 'month' }),
      readSettings().catch(() => ({ ...DEFAULT_SETTINGS })),
      // The table may not exist yet on a database that has not taken the
      // migration; an empty list simply hides the feature.
      selectAll(TABLES.accounts, { order: 'sort_order' }).catch(() => []),
    ])

    const result = {
      transactions: overlayTransactions(txRows.map(fromTransactionRow)),
      recurring: overlayRecurring(recRows.map(fromRecurringRow)),
      expenseCategories: catRows.filter((r) => r.kind === 'expense').map((r) => r.name),
      incomeCategories: catRows.filter((r) => r.kind === 'income').map((r) => r.name),
      categoryColors: catRows.reduce(
        (acc, row) => (row.color ? { ...acc, [row.name]: row.color } : acc),
        {},
      ),
      budgets: budgetMapFromRows(budgetRows),
      accounts: accountRows.map(fromAccountRow),
      settings,
      source: 'remote',
    }

    Object.entries(CACHE_KEYS).forEach(([field, key]) => writeCache(key, result[field]))
    return result
  } catch (error) {
    console.warn('Remote read failed; showing the cached copy.', error)
    return { ...fromCache(), error }
  }
}

function fromCache() {
  return {
    transactions: overlayTransactions(readCache(CACHE_KEYS.transactions, [])),
    recurring: overlayRecurring(readCache(CACHE_KEYS.recurring, [])),
    expenseCategories: readCache(CACHE_KEYS.expenseCategories, []),
    incomeCategories: readCache(CACHE_KEYS.incomeCategories, []),
    budgets: readCache(CACHE_KEYS.budgets, {}),
    categoryColors: readCache(CACHE_KEYS.categoryColors, {}),
    accounts: readCache(CACHE_KEYS.accounts, []),
    settings: readCache(CACHE_KEYS.settings, { ...DEFAULT_SETTINGS }),
    source: 'local',
  }
}

// Every mutation goes through here so the offline behaviour is identical
// everywhere: try the server, and if it refuses, queue the single row rather
// than rewriting the whole table.
async function mutate({ table, id, kind, payload }) {
  if (!hasSupabaseConfig) {
    enqueue({ table, id, kind, payload })
    return { ok: false, queued: true }
  }

  try {
    const query = supabase.from(table)
    let result
    if (kind === 'delete') result = await query.delete().eq('id', id)
    else if (kind === 'generate') {
      result = await query.upsert(payload, { onConflict: 'user_id,recurring_id,recurring_date', ignoreDuplicates: true })
    } else result = await query.upsert(payload, { onConflict: 'id' })
    const { error } = result
    if (error) throw error
    dequeue({ table, id, kind })
    return { ok: true }
  } catch (error) {
    console.warn(`Write to ${table} failed; queued for retry.`, error)
    enqueue({ table, id, kind, payload })
    return { ok: false, queued: true, error }
  }
}

/** Retry queued writes. Safe to call repeatedly; entries clear as they land. */
export async function flushOutbox() {
  if (!hasSupabaseConfig) return { flushed: 0, remaining: readOutbox().length }
  const entries = readOutbox()
  let flushed = 0
  for (const entry of entries) {
    const result = await mutate(entry)
    if (result.ok) flushed += 1
  }
  return { flushed, remaining: readOutbox().length }
}

export const transactions = {
  save: (tx) =>
    mutate({
      table: TABLES.transactions,
      id: String(tx.id),
      kind: 'upsert',
      payload: toTransactionRow(tx),
    }),
  remove: (id) =>
    mutate({ table: TABLES.transactions, id: String(id), kind: 'delete', payload: null }),
  async saveMany(list, { generate = false } = {}) {
    const results = await Promise.all(list.map((tx) => generate
      ? mutate({ table: TABLES.transactions, id: String(tx.id), kind: 'generate', payload: toTransactionRow(tx) })
      : this.save(tx)))
    return {
      ok: results.every((r) => r.ok),
      queued: results.filter((r) => r.queued).length,
    }
  },
  async removeMany(ids) {
    const results = await Promise.all(ids.map((id) => this.remove(id)))
    return { ok: results.every((r) => r.ok), queued: results.filter((r) => r.queued).length }
  },
}

export const recurring = {
  save: (item) =>
    mutate({
      table: TABLES.recurring,
      id: String(item.id),
      kind: 'upsert',
      payload: toRecurringRow(item),
    }),
  remove: (id) =>
    mutate({ table: TABLES.recurring, id: String(id), kind: 'delete', payload: null }),
}

export const categories = {
  save: (kind, name, color = null) =>
    mutate({
      table: TABLES.categories,
      id: categoryId(kind, name),
      kind: 'upsert',
      payload: { id: categoryId(kind, name), kind, name, color },
    }),
  remove: (kind, name) =>
    mutate({
      table: TABLES.categories,
      id: categoryId(kind, name),
      kind: 'delete',
      payload: null,
    }),
  async saveMany(rows) {
    const results = await Promise.all(
      rows.map(({ kind, name, color }) => this.save(kind, name, color ?? null)),
    )
    return { ok: results.every((r) => r.ok), queued: results.filter((r) => r.queued).length }
  },
}

export const budgets = {
  set: (month, category, amount) =>
    mutate({
      table: TABLES.budgets,
      id: budgetId(month, category),
      kind: 'upsert',
      payload: {
        id: budgetId(month, category),
        month,
        category,
        amount: Number(amount) || 0,
      },
    }),
  remove: (month, category) =>
    mutate({
      table: TABLES.budgets,
      id: budgetId(month, category),
      kind: 'delete',
      payload: null,
    }),
  async setMany(entries) {
    const results = await Promise.all(
      entries.map(({ month, category, amount }) => this.set(month, category, amount)),
    )
    return { ok: results.every((r) => r.ok), queued: results.filter((r) => r.queued).length }
  },
}

export const accounts = {
  save: (account) =>
    mutate({
      table: TABLES.accounts,
      id: String(account.id),
      kind: 'upsert',
      payload: toAccountRow(account),
    }),
  remove: (id) =>
    mutate({ table: TABLES.accounts, id: String(id), kind: 'delete', payload: null }),
  async saveMany(list) {
    const results = await Promise.all(list.map((a) => this.save(a)))
    return { ok: results.every((r) => r.ok), queued: results.filter((r) => r.queued).length }
  },
}

// ── Receipts ────────────────────────────────────────────────────────
//
// The bucket is private, so images are never served by URL. Viewing one asks
// for a signed link that expires; nothing about a receipt is guessable from
// outside, and a link that leaks stops working on its own.

const RECEIPT_BUCKET = 'receipts'
const SIGNED_URL_TTL = 60 * 10

export const receipts = {
  async upload(path, blob) {
    if (!supabase) return { ok: false, error: new Error('no connection') }
    try {
      const { error } = await supabase.storage
        .from(RECEIPT_BUCKET)
        .upload(path, blob, { upsert: true, contentType: blob.type || 'image/jpeg' })
      if (error) throw error
      return { ok: true, path }
    } catch (error) {
      console.warn('Receipt upload failed.', error)
      return { ok: false, error }
    }
  },

  /** A short-lived link for showing one image. Null when it cannot be made. */
  async signedUrl(path) {
    if (!supabase || !path) return null
    try {
      const { data, error } = await supabase.storage
        .from(RECEIPT_BUCKET)
        .createSignedUrl(path, SIGNED_URL_TTL)
      if (error) throw error
      return data?.signedUrl || null
    } catch (error) {
      console.warn('Could not sign the receipt URL.', error)
      return null
    }
  },

  async remove(path) {
    if (!supabase || !path) return { ok: true }
    try {
      const { error } = await supabase.storage.from(RECEIPT_BUCKET).remove([path])
      if (error) throw error
      return { ok: true }
    } catch (error) {
      console.warn('Receipt delete failed.', error)
      return { ok: false, error }
    }
  },
}

/** Cache the current in-memory view so a cold start offline shows something. */
export function cacheSnapshot(snapshot) {
  Object.entries(CACHE_KEYS).forEach(([field, key]) => {
    if (snapshot[field] !== undefined) writeCache(key, snapshot[field])
  })
}

/**
 * Subscribe to row changes from other devices. Returns an unsubscribe function.
 * The handler is called with no arguments; the caller decides how to refresh.
 */
export function subscribeToChanges(onChange) {
  if (!hasSupabaseConfig || !supabase) return () => {}

  const channel = supabase.channel('budget-sync')
  Object.values(TABLES).forEach((table) => {
    channel.on('postgres_changes', { event: '*', schema: 'public', table }, onChange)
  })
  channel.subscribe()

  return () => {
    supabase.removeChannel(channel)
  }
}
