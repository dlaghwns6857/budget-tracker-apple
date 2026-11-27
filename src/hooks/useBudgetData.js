import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import * as repo from '../lib/repository.js'
import { outboxSize } from '../lib/localCache.js'
import { datesInMonth, occurrenceKey } from '../lib/recurrence.js'
import { compressImage, receiptPath } from '../lib/receiptImage.js'
import { supabase } from '../lib/supabaseClient.js'
import {
  TOTAL_KEY,
  categoryEntries,
  isEmptyBudget,
  latestBudgetedMonth,
} from '../lib/budget.js'
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  EXPENSE_MAIN_CATEGORIES,
  buildCategoryColorMap,
  normalizeBudgetMap,
  normalizeRecordCategory,
} from '../lib/categories.js'

const genId = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

const todayStr = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const getYM = (date) => date.slice(0, 7)

/**
 * Owns every piece of persisted state and every write to it.
 *
 * Writes are row-scoped: adding one transaction sends one row. The previous
 * design sent the entire table on every keystroke-sized change, which meant two
 * devices editing the same day would each delete what the other had just
 * written. Nothing here ever sends a whole table.
 */
export function useBudgetData({ onNotice } = {}) {
  const [loaded, setLoaded] = useState(false)
  const [storedTransactions, setTransactions] = useState([])
  const transactions = useMemo(() => storedTransactions.filter((tx) => !tx.recurringSkipped), [storedTransactions])
  const [recurring, setRecurring] = useState([])
  const [expCats, setExpCats] = useState(DEFAULT_EXPENSE_CATEGORIES)
  const [incCats, setIncCats] = useState(DEFAULT_INCOME_CATEGORIES)
  const [budgets, setBudgets] = useState({})
  const [catColors, setCatColors] = useState({})
  const [settings, setSettings] = useState(repo.DEFAULT_SETTINGS)
  const [accounts, setAccounts] = useState([])
  const [pendingWrites, setPendingWrites] = useState(0)

  const latest = useRef({ transactions: [], storedTransactions: [], recurring: [], budgets: {}, catColors: {}, settings: {}, accounts: [] })
  useEffect(() => {
    latest.current = { transactions, storedTransactions, recurring, budgets, catColors, settings, accounts }
  })

  const notify = useRef(onNotice)
  useEffect(() => {
    notify.current = onNotice
  }, [onNotice])

  const announce = useCallback((message) => {
    notify.current?.(message)
  }, [])

  const refreshPending = useCallback(() => setPendingWrites(outboxSize()), [])

  const applyRemote = useCallback((data) => {
    setTransactions((data.transactions || []).map(normalizeRecordCategory))
    setRecurring((data.recurring || []).map(normalizeRecordCategory))
    // Stored categories win, defaults fill the gaps. Overwriting with the
    // defaults is what used to erase custom categories on every reload.
    setExpCats(
      Array.from(new Set([...DEFAULT_EXPENSE_CATEGORIES, ...(data.expenseCategories || [])])),
    )
    setIncCats(
      (data.incomeCategories || []).length
        ? Array.from(new Set([...(data.incomeCategories || []), ...DEFAULT_INCOME_CATEGORIES]))
        : DEFAULT_INCOME_CATEGORIES,
    )
    setBudgets(normalizeBudgetMap(data.budgets || {}))
    if (data.settings) setSettings({ ...repo.DEFAULT_SETTINGS, ...data.settings })
    setAccounts(data.accounts || [])
    setCatColors(
      buildCategoryColorMap(
        [
          ...EXPENSE_MAIN_CATEGORIES,
          ...DEFAULT_EXPENSE_CATEGORIES,
          ...(data.expenseCategories || []),
          ...(data.incomeCategories || []),
        ],
        data.categoryColors || {},
      ),
    )
  }, [])

  const refresh = useCallback(async () => {
    const data = await repo.fetchAll()
    applyRemote(data)
    refreshPending()
    return data
  }, [applyRemote, refreshPending])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const data = await repo.fetchAll()
      if (cancelled) return
      applyRemote(data)
      refreshPending()
      setLoaded(true)
      if (data.source === 'local' && data.error) {
        announce('서버에 연결하지 못해 이 기기에 저장된 사본을 보여주고 있어요.')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [applyRemote, announce, refreshPending])

  // Other devices push changes here. A full refetch is cheap at this data size
  // and avoids having to reconcile partial payloads.
  useEffect(() => {
    if (!loaded) return undefined
    let timer = null
    const unsubscribe = repo.subscribeToChanges(() => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        repo.fetchAll().then((data) => {
          if (data.source === 'remote') applyRemote(data)
        })
      }, 400)
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [loaded, applyRemote])

  // Retry anything that was written while the network was down.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const onOnline = async () => {
      const { flushed } = await repo.flushOutbox()
      refreshPending()
      if (flushed > 0) {
        announce(`저장하지 못했던 ${flushed}건을 서버에 반영했어요.`)
        refresh()
      }
    }
    window.addEventListener('online', onOnline)
    return () => window.removeEventListener('online', onOnline)
  }, [announce, refresh, refreshPending])

  // A write that only got queued is not a failure the user must undo — the row
  // is already on screen and will land later. A hard failure rolls back.
  const settle = useCallback(
    (result, rollback, label) => {
      refreshPending()
      if (result.ok) return true
      if (result.queued) {
        announce(`${label}을 아직 서버에 못 보냈어요. 연결되면 자동으로 다시 보냅니다.`)
        return true
      }
      rollback()
      announce(`${label} 저장에 실패했어요.`)
      return false
    },
    [announce, refreshPending],
  )

  // ── Transactions ───────────────────────────────────────────────────
  const addTransaction = useCallback(
    async (draft) => {
      const tx = normalizeRecordCategory({
        ...draft,
        id: draft.id || genId(),
        isRecurring: Boolean(draft.isRecurring),
        recurringSkipped: false,
      })
      const previous = latest.current.storedTransactions.find((row) => row.id === tx.id)
      setTransactions((prev) => [...prev.filter((row) => row.id !== tx.id), tx])
      const result = await repo.transactions.save(tx)
      return settle(result, () => setTransactions((prev) => [
        ...prev.filter((row) => row.id !== tx.id),
        ...(previous ? [previous] : []),
      ]), '거래 내역')
    },
    [settle],
  )

  const updateTransaction = useCallback(
    async (tx) => {
      const previous = latest.current.transactions.find((t) => t.id === tx.id) || null
      const recurringDate = tx.recurringId ? tx.recurringDate || previous?.recurringDate || previous?.date || tx.date : undefined
      const next = normalizeRecordCategory({ ...tx, recurringDate })
      setTransactions((prev) => prev.map((t) => (t.id === next.id ? next : t)))
      const result = await repo.transactions.save(next)
      return settle(
        result,
        () =>
          setTransactions((prev) =>
            previous ? prev.map((t) => (t.id === next.id ? previous : t)) : prev,
          ),
        '거래 내역',
      )
    },
    [settle],
  )

  const deleteRows = useCallback(async (rows, label) => {
    if (!rows.length) return true
    const ids = new Set(rows.map((tx) => tx.id))
    const skipped = new Map(rows.filter((tx) => tx.recurringId).map((tx) => [tx.id, {
      ...tx,
      recurringDate: tx.recurringDate || tx.date,
      recurringSkipped: true,
    }]))
    setTransactions((prev) => [...prev.filter((tx) => !ids.has(tx.id)), ...skipped.values()])

    const results = await Promise.all(rows.map((tx) => skipped.has(tx.id)
      ? repo.transactions.save(skipped.get(tx.id))
      : repo.transactions.remove(tx.id)))
    const failed = rows.filter((_, index) => !results[index].ok && !results[index].queued)
    const failedIds = new Set(failed.map((tx) => tx.id))
    return settle(
      { ok: results.every((r) => r.ok), queued: !failed.length && results.some((r) => r.queued) },
      () => setTransactions((prev) => [...prev.filter((tx) => !failedIds.has(tx.id)), ...failed]),
      label,
    )
  }, [settle])

  const deleteTransaction = useCallback(
    async (id) => {
      const removed = latest.current.transactions.find((t) => t.id === id) || null
      if (!removed) return null
      return await deleteRows([removed], '삭제') ? removed : null
    },
    [deleteRows],
  )

  const addTransactions = useCallback(
    async (drafts, { generate = false } = {}) => {
      const list = drafts.map((d) =>
        normalizeRecordCategory({ ...d, id: d.id || genId(), isRecurring: Boolean(d.isRecurring) }),
      )
      if (!list.length) return true
      setTransactions((prev) => [...prev, ...list])
      const result = await repo.transactions.saveMany(list, { generate })
      const ids = new Set(list.map((t) => t.id))
      return settle(
        result,
        () => setTransactions((prev) => prev.filter((t) => !ids.has(t.id))),
        `${list.length}건`,
      )
    },
    [settle],
  )

  // Bulk edits are one write per row, same as a single edit — the repository
  // has no batch update and inventing one would put a second write path next to
  // the one everything else uses.
  const updateTransactions = useCallback(
    async (ids, patch) => {
      const wanted = new Set(ids)
      const before = latest.current.transactions.filter((t) => wanted.has(t.id))
      if (!before.length) return true

      const after = before.map((t) => normalizeRecordCategory({
        ...t,
        ...patch,
        recurringDate: t.recurringId ? t.recurringDate || t.date : undefined,
      }))
      const byId = new Map(after.map((t) => [t.id, t]))
      setTransactions((prev) => prev.map((t) => byId.get(t.id) || t))

      const result = await repo.transactions.saveMany(after)
      const restore = new Map(before.map((t) => [t.id, t]))
      return settle(
        result,
        () => setTransactions((prev) => prev.map((t) => restore.get(t.id) || t)),
        `${before.length}건`,
      )
    },
    [settle],
  )

  const deleteTransactions = useCallback(
    async (ids) => {
      const wanted = new Set(ids)
      const removed = latest.current.transactions.filter((t) => wanted.has(t.id))
      return deleteRows(removed, `${removed.length}건 삭제`)
    },
    [deleteRows],
  )

  const clearTransactions = useCallback(
    () => deleteRows(latest.current.transactions, '거래 내역 초기화'),
    [deleteRows],
  )

  // ── Recurring ──────────────────────────────────────────────────────
  const saveRecurring = useCallback(
    async (draft) => {
      const item = normalizeRecordCategory({ ...draft, id: draft.id || genId() })
      const previous = latest.current.recurring.find((r) => r.id === item.id) || null
      setRecurring((prev) =>
        prev.some((r) => r.id === item.id)
          ? prev.map((r) => (r.id === item.id ? item : r))
          : [...prev, item],
      )
      const result = await repo.recurring.save(item)
      settle(
        result,
        () =>
          setRecurring((prev) =>
            previous
              ? prev.map((r) => (r.id === item.id ? previous : r))
              : prev.filter((r) => r.id !== item.id),
          ),
        '고정비',
      )
      return item
    },
    [settle],
  )

  const deleteRecurring = useCallback(
    async (id, { removeGenerated = false } = {}) => {
      const removed = latest.current.recurring.find((r) => r.id === id) || null
      setRecurring((prev) => prev.filter((r) => r.id !== id))
      const result = await repo.recurring.remove(id)
      if (!settle(result, () => setRecurring((prev) => (removed ? [...prev, removed] : prev)), '고정비')) return false

      // Rows already written for this month would otherwise keep a recurringId
      // pointing at a definition that no longer exists.
      if (removeGenerated) {
        const ym = getYM(todayStr())
        const orphans = latest.current.transactions.filter((t) => t.recurringId === id && getYM(t.recurringDate || t.date) === ym)
        if (orphans.length) {
          setTransactions((prev) => prev.filter((t) => !orphans.some((o) => o.id === t.id)))
          const result = await repo.transactions.removeMany(orphans.map((t) => t.id))
          return settle(result, () => setTransactions((prev) => [...prev, ...orphans]), '이번 달 내역 삭제')
        }
      }
      return true
    },
    [settle],
  )

  // Materialise this month's recurring charges exactly once.
  //
  // This runs as a plain effect rather than inside a setState updater. React
  // invokes updaters twice under StrictMode, and the old code saved from inside
  // one, so every recurring charge was written to the server twice in
  // development.
  const applied = useRef(new Set())
  useEffect(() => {
    if (!loaded || !recurring.length) return
    const ym = getYM(todayStr())

    // One row per occurrence, not per charge. A weekly item lands four or five
    // times in a month, so a recurring id alone can no longer say whether this
    // month is already covered — the date has to be part of the identity.
    const existing = new Set()
    const coveredRules = new Set()
    storedTransactions.forEach((tx) => {
      const date = tx.recurringDate || tx.date
      if (!tx.recurringId || getYM(date) !== ym) return
      existing.add(occurrenceKey(tx.recurringId, date))
      coveredRules.add(tx.recurringId)
    })

    const generated = []
    recurring.forEach((r) => {
      if ((!r.period || r.period === 'monthly' || r.period === 'yearly') && coveredRules.has(r.id)) return
      datesInMonth(r, ym).forEach((date) => {
        const key = occurrenceKey(r.id, date)
        if (existing.has(key) || applied.current.has(key)) return
        applied.current.add(key)
        generated.push({
          id: `recurring:${key}`,
          type: r.type,
          amount: r.amount,
          category: r.category,
          mainCategory: r.mainCategory,
          subCategory: r.subCategory || r.category,
          date,
          memo: r.memo || '',
          isRecurring: true,
          recurringId: r.id,
          recurringDate: date,
        })
      })
    })
    if (!generated.length) return

    // Materialising this month's recurring charges is the whole point of this
    // effect; the per-occurrence guard above keeps it to once each.
    addTransactions(generated, { generate: true })
  }, [loaded, recurring, storedTransactions, addTransactions])

  // ── Categories ─────────────────────────────────────────────────────
  const addCategory = useCallback(
    async (kind, name, color) => {
      const trimmed = String(name || '').trim()
      if (!trimmed) return false
      const setter = kind === 'expense' ? setExpCats : setIncCats
      setter((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]))
      setCatColors((prev) => ({ ...prev, [trimmed]: color }))
      const result = await repo.categories.save(kind, trimmed, color)
      return settle(
        result,
        () => setter((prev) => prev.filter((c) => c !== trimmed)),
        '카테고리',
      )
    },
    [settle],
  )

  const deleteCategory = useCallback(
    async (kind, name) => {
      const setter = kind === 'expense' ? setExpCats : setIncCats
      setter((prev) => prev.filter((c) => c !== name))
      const result = await repo.categories.remove(kind, name)
      return settle(result, () => setter((prev) => [...prev, name]), '카테고리')
    },
    [settle],
  )

  const setCategoryColor = useCallback(
    async (kind, name, color) => {
      const previous = latest.current.catColors[name]
      setCatColors((prev) => ({ ...prev, [name]: color }))
      const result = await repo.categories.save(kind, name, color)
      return settle(
        result,
        () => setCatColors((prev) => ({ ...prev, [name]: previous })),
        '카테고리 색상',
      )
    },
    [settle],
  )

  // ── Budgets ────────────────────────────────────────────────────────
  const setBudget = useCallback(
    async (month, category, amount) => {
      const previous = latest.current.budgets[month]?.[category]
      setBudgets((prev) => ({ ...prev, [month]: { ...(prev[month] || {}), [category]: amount } }))
      const result = await repo.budgets.set(month, category, amount)
      return settle(
        result,
        () =>
          setBudgets((prev) => {
            const monthBudget = { ...(prev[month] || {}) }
            if (previous === undefined) delete monthBudget[category]
            else monthBudget[category] = previous
            return { ...prev, [month]: monthBudget }
          }),
        '예산',
      )
    },
    [settle],
  )

  const deleteBudget = useCallback(
    async (month, category) => {
      const previous = latest.current.budgets[month]?.[category]
      setBudgets((prev) => {
        const monthBudget = { ...(prev[month] || {}) }
        delete monthBudget[category]
        return { ...prev, [month]: monthBudget }
      })
      const result = await repo.budgets.remove(month, category)
      return settle(
        result,
        () =>
          setBudgets((prev) => ({
            ...prev,
            [month]: { ...(prev[month] || {}), [category]: previous },
          })),
        '예산',
      )
    },
    [settle],
  )

  const setTotalBudget = useCallback(
    async (month, amount) => {
      if (!amount || amount <= 0) return deleteBudget(month, TOTAL_KEY)
      return setBudget(month, TOTAL_KEY, amount)
    },
    [setBudget, deleteBudget],
  )

  const setMonthBudgets = useCallback(
    async (month, map) => {
      const previous = latest.current.budgets[month]
      setBudgets((prev) => ({ ...prev, [month]: { ...map } }))
      const result = await repo.budgets.setMany(
        Object.entries(map).map(([category, amount]) => ({ month, category, amount })),
      )
      return settle(
        result,
        () => setBudgets((prev) => ({ ...prev, [month]: previous || {} })),
        '예산',
      )
    },
    [settle],
  )

  const updateSettings = useCallback(
    async (patch) => {
      const previous = latest.current.settings
      setSettings((prev) => ({ ...prev, ...patch }))
      const result = await repo.saveSettings({ ...previous, ...patch })
      refreshPending()
      if (!result.ok && !result.queued) {
        setSettings(previous)
        announce('설정을 저장하지 못했어요.')
        return false
      }
      return true
    },
    [announce, refreshPending],
  )

  // Carry the last budget forward into a month that has none.
  //
  // Only ever fills an empty month, so it cannot overwrite something already
  // set, and it says so rather than changing the numbers silently.
  const carriedMonth = useRef(null)
  useEffect(() => {
    if (!loaded || !settings.carryOverBudget) return
    const ym = getYM(todayStr())
    if (carriedMonth.current === ym) return
    if (!isEmptyBudget(budgets[ym])) return

    const source = latestBudgetedMonth(budgets, ym)
    if (!source) return

    carriedMonth.current = ym
    const entries = [
      ...categoryEntries(budgets[source]),
      ...(budgets[source][TOTAL_KEY] ? [[TOTAL_KEY, budgets[source][TOTAL_KEY]]] : []),
    ].map(([category, amount]) => ({ month: ym, category, amount }))
    if (!entries.length) return

    // Materialising the carried budget is this effect's purpose; the
    // carriedMonth guard and the empty-month check keep it to once.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBudgets((prev) => ({ ...prev, [ym]: { ...budgets[source] } }))
    repo.budgets.setMany(entries).then(() => {
      refreshPending()
      announce(`${source.slice(5)}월 예산을 이번 달에 이어서 적용했어요.`)
    })
  }, [loaded, settings.carryOverBudget, budgets, announce, refreshPending])

  // ── Receipts ───────────────────────────────────────────────────────
  //
  // The image goes to storage first and the row is only pointed at it once that
  // has succeeded. Doing it the other way round would leave a transaction
  // claiming a receipt that was never stored.
  const attachReceipt = useCallback(
    async (transactionId, file) => {
      const tx = latest.current.transactions.find((t) => t.id === transactionId)
      if (!tx || !file) return false

      const { data } = (await supabase?.auth.getUser()) || {}
      const userId = data?.user?.id
      if (!userId) {
        announce('로그인 후에 영수증을 붙일 수 있어요.')
        return false
      }

      const blob = await compressImage(file)
      const path = receiptPath(userId, transactionId)
      const upload = await repo.receipts.upload(path, blob)
      if (!upload.ok) {
        announce('영수증을 올리지 못했어요.')
        return false
      }

      const next = { ...tx, receiptPath: path }
      setTransactions((prev) => prev.map((t) => (t.id === transactionId ? next : t)))
      const result = await repo.transactions.save(next)
      return settle(
        result,
        () => setTransactions((prev) => prev.map((t) => (t.id === transactionId ? tx : t))),
        '영수증',
      )
    },
    [announce, settle],
  )

  const removeReceipt = useCallback(
    async (transactionId) => {
      const tx = latest.current.transactions.find((t) => t.id === transactionId)
      if (!tx?.receiptPath) return false

      // Clear the reference first. A row pointing at a deleted object shows a
      // broken image; an orphaned object is invisible and costs a few hundred
      // kilobytes, so that is the better way to fail.
      const next = { ...tx, receiptPath: null }
      setTransactions((prev) => prev.map((t) => (t.id === transactionId ? next : t)))
      const result = await repo.transactions.save(next)
      const ok = settle(
        result,
        () => setTransactions((prev) => prev.map((t) => (t.id === transactionId ? tx : t))),
        '영수증',
      )
      if (ok) await repo.receipts.remove(tx.receiptPath)
      return ok
    },
    [settle],
  )

  const receiptUrl = useCallback((path) => repo.receipts.signedUrl(path), [])

  // ── Accounts ───────────────────────────────────────────────────────
  const saveAccount = useCallback(
    async (draft) => {
      const account = { ...draft, id: draft.id || genId() }
      const previous = latest.current.accounts.find((a) => a.id === account.id) || null
      setAccounts((prev) => {
        const next = prev.some((a) => a.id === account.id)
          ? prev.map((a) => (a.id === account.id ? account : a))
          : [...prev, account]
        // Only one default; setting a new one clears the old.
        return account.isDefault
          ? next.map((a) => (a.id === account.id ? a : { ...a, isDefault: false }))
          : next
      })

      const writes = [repo.accounts.save(account)]
      if (account.isDefault) {
        latest.current.accounts
          .filter((a) => a.isDefault && a.id !== account.id)
          .forEach((a) => writes.push(repo.accounts.save({ ...a, isDefault: false })))
      }
      const results = await Promise.all(writes)
      const result = results.find((r) => !r.ok) || { ok: true }

      settle(
        result,
        () =>
          setAccounts((prev) =>
            previous
              ? prev.map((a) => (a.id === account.id ? previous : a))
              : prev.filter((a) => a.id !== account.id),
          ),
        '계좌',
      )
      return account
    },
    [settle],
  )

  const deleteAccount = useCallback(
    async (id) => {
      const removed = latest.current.accounts.find((a) => a.id === id) || null
      if (!removed) return false
      setAccounts((prev) => prev.filter((a) => a.id !== id))
      // The database clears account_id on delete; mirror that locally so the
      // rows show as 미지정 straight away rather than pointing at nothing.
      setTransactions((prev) =>
        prev.map((t) => (t.accountId === id ? { ...t, accountId: null } : t)),
      )
      const result = await repo.accounts.remove(id)
      return settle(result, () => setAccounts((prev) => [...prev, removed]), '계좌')
    },
    [settle],
  )

  /** Record what the bank actually says, and when it said it. */
  const reconcileAccount = useCallback(
    async (id, balance, asOf) => {
      const previous = latest.current.accounts.find((a) => a.id === id) || null
      if (!previous) return false
      const updated = { ...previous, balance: Number(balance) || 0, balanceAsOf: asOf }
      setAccounts((prev) => prev.map((a) => (a.id === id ? updated : a)))
      const result = await repo.accounts.save(updated)
      return settle(
        result,
        () => setAccounts((prev) => prev.map((a) => (a.id === id ? previous : a))),
        '잔액',
      )
    },
    [settle],
  )

  // ── Backup restore ─────────────────────────────────────────────────
  const restoreBackup = useCallback(
    async (merged) => {
      const txs = (merged.transactions || []).map(normalizeRecordCategory)
      const recs = (merged.recurring || []).map(normalizeRecordCategory)
      const restoredIds = new Set(txs.map((tx) => tx.id))
      setTransactions((prev) => [...prev.filter((tx) => tx.recurringSkipped && !restoredIds.has(tx.id)), ...txs])
      setRecurring(recs)
      setBudgets(normalizeBudgetMap(merged.budgets || {}))
      setExpCats(merged.expenseCategories || DEFAULT_EXPENSE_CATEGORIES)
      setIncCats(merged.incomeCategories || DEFAULT_INCOME_CATEGORIES)

      if (merged.settings && Object.keys(merged.settings).length) {
        setSettings((prev) => ({ ...prev, ...merged.settings }))
        await repo.saveSettings({ ...settings, ...merged.settings })
      }

      const results = await Promise.all([
        repo.transactions.saveMany(txs),
        ...recs.map((r) => repo.recurring.save(r)),
        repo.budgets.setMany(
          Object.entries(merged.budgets || {}).flatMap(([month, values]) =>
            Object.entries(values || {}).map(([category, amount]) => ({ month, category, amount })),
          ),
        ),
        repo.categories.saveMany([
          ...(merged.expenseCategories || []).map((name) => ({
            kind: 'expense',
            name,
            color: merged.categoryColors?.[name],
          })),
          ...(merged.incomeCategories || []).map((name) => ({
            kind: 'income',
            name,
            color: merged.categoryColors?.[name],
          })),
        ]),
      ])
      refreshPending()
      const failed = results.filter((r) => r && !r.ok).length
      announce(failed ? '복원했지만 일부는 아직 서버에 못 보냈어요.' : '백업을 복원했어요.')
      return failed === 0
    },
    [announce, refreshPending, settings],
  )

  // Keep a cache for cold starts without a network.
  useEffect(() => {
    if (!loaded) return
    repo.cacheSnapshot({
      transactions: storedTransactions,
      recurring,
      expenseCategories: expCats,
      incomeCategories: incCats,
      budgets,
      categoryColors: catColors,
      accounts,
    })
  }, [loaded, storedTransactions, recurring, expCats, incCats, budgets, catColors, accounts])

  return {
    loaded,
    transactions,
    recurring,
    expCats,
    incCats,
    budgets,
    catColors,
    pendingWrites,
    addTransaction,
    updateTransaction,
    deleteTransaction,
    addTransactions,
    updateTransactions,
    deleteTransactions,
    clearTransactions,
    saveRecurring,
    deleteRecurring,
    addCategory,
    deleteCategory,
    setCategoryColor,
    settings,
    updateSettings,
    attachReceipt,
    removeReceipt,
    receiptUrl,
    accounts,
    saveAccount,
    deleteAccount,
    reconcileAccount,
    setBudget,
    setTotalBudget,
    deleteBudget,
    setMonthBudgets,
    restoreBackup,
    refresh,
  }
}
