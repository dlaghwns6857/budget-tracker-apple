import assert from 'node:assert/strict'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, vi } from 'vitest'
import { useBudgetData } from './useBudgetData.js'

// The hook is where the bugs that actually cost data have lived: recurring
// charges written twice, a new one never written at all, a failed save left on
// screen as if it had worked. None of that is reachable from a pure function,
// so the repository is mocked and the hook driven directly.

const ok = () => ({ ok: true })
const queued = () => ({ ok: false, queued: true })
const failed = () => ({ ok: false, queued: false, error: new Error('nope') })

let remote

vi.mock('../lib/repository.js', () => ({
  DEFAULT_SETTINGS: { carryOverBudget: false, hiddenCategories: [], customCategoryParents: {} },
  fetchAll: (...args) => remote.fetchAll(...args),
  saveSettings: (...args) => remote.saveSettings(...args),
  cacheSnapshot: () => {},
  subscribeToChanges: () => () => {},
  flushOutbox: async () => ({ flushed: 0, remaining: 0 }),
  transactions: {
    save: (...args) => remote.txSave(...args),
    remove: (...args) => remote.txRemove(...args),
    saveMany: (...args) => remote.txSaveMany(...args),
    removeMany: (...args) => remote.txRemoveMany(...args),
  },
  recurring: {
    save: (...args) => remote.recSave(...args),
    remove: (...args) => remote.recRemove(...args),
  },
  categories: {
    save: (...args) => remote.catSave(...args),
    remove: () => ok(),
    saveMany: () => ok(),
  },
  budgets: { set: () => ok(), remove: () => ok(), setMany: () => ok() },
}))

vi.mock('../lib/localCache.js', () => ({ outboxSize: () => 0 }))

const ym = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

const emptyRemote = () => ({
  transactions: [],
  recurring: [],
  expenseCategories: [],
  incomeCategories: [],
  budgets: {},
  categoryColors: {},
  settings: { carryOverBudget: false, hiddenCategories: [], customCategoryParents: {} },
  source: 'remote',
})

const rent = (overrides = {}) => ({
  id: 'rec-rent',
  type: 'expense',
  amount: 620000,
  day: 1,
  mainCategory: '주거·공과금',
  subCategory: '월세·대출이자',
  category: '월세·대출이자',
  memo: '월세',
  ...overrides,
})

async function mount(initial = {}) {
  remote.fetchAll.mockResolvedValue({ ...emptyRemote(), ...initial })
  const view = renderHook(() => useBudgetData({}))
  await waitFor(() => assert.equal(view.result.current.loaded, true))
  return view
}

beforeEach(() => {
  remote = {
    fetchAll: vi.fn(),
    saveSettings: vi.fn(async () => ok()),
    txSave: vi.fn(async () => ok()),
    txRemove: vi.fn(async () => ok()),
    txSaveMany: vi.fn(async () => ok()),
    txRemoveMany: vi.fn(async () => ok()),
    recSave: vi.fn(async () => ok()),
    recRemove: vi.fn(async () => ok()),
    catSave: vi.fn(async () => ok()),
  }
})

describe('recurring materialisation', () => {
  it('writes this month\'s charge once', async () => {
    await mount({ recurring: [rent()] })
    await waitFor(() => assert.equal(remote.txSaveMany.mock.calls.length, 1))

    const written = remote.txSaveMany.mock.calls[0][0]
    assert.equal(written.length, 1)
    assert.equal(written[0].recurringId, 'rec-rent')
    assert.equal(written[0].isRecurring, true)
    assert.equal(written[0].date, `${ym()}-01`)
  })

  it('does not write one that already exists this month', async () => {
    await mount({
      recurring: [rent()],
      transactions: [{
        id: 't1', type: 'expense', amount: 620000, date: `${ym()}-01`,
        category: '월세·대출이자', recurringId: 'rec-rent', isRecurring: true,
      }],
    })
    await new Promise((r) => setTimeout(r, 50))
    assert.equal(remote.txSaveMany.mock.calls.length, 0)
  })

  it('keeps a moved monthly occurrence when the app reloads', async () => {
    const originalDate = `${ym()}-01`
    const view = await mount({
      recurring: [rent()],
      transactions: [{
        ...rent(), id: 't1', date: originalDate, recurringId: 'rec-rent', isRecurring: true,
      }],
    })
    await act(async () => {
      await view.result.current.updateTransaction({
        ...view.result.current.transactions[0], amount: 590000, date: `${ym()}-19`,
      })
    })
    const saved = remote.txSave.mock.calls[0][0]
    assert.equal(saved.recurringDate, originalDate)
    assert.equal(saved.amount, 590000)
    assert.equal(remote.txSaveMany.mock.calls.length, 0)
    assert.equal(remote.recSave.mock.calls.length, 0)
    view.unmount()

    const reloaded = await mount({ recurring: [rent()], transactions: [saved] })
    assert.equal(reloaded.result.current.transactions.length, 1)
    assert.equal(reloaded.result.current.transactions[0].date, `${ym()}-19`)
    assert.equal(remote.txSaveMany.mock.calls.length, 0)
  })

  it('remembers a skipped occurrence through reload and generates the next month', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 10, 27, 12))
      const view = await mount({
        recurring: [rent()],
        transactions: [{
          ...rent(), id: 't1', date: '2026-11-01', recurringId: 'rec-rent', isRecurring: true,
        }],
      })
      await act(async () => { await view.result.current.deleteTransaction('t1') })
      assert.equal(view.result.current.transactions.length, 0)
      const skipped = remote.txSave.mock.calls[0][0]
      assert.equal(skipped.recurringSkipped, true)
      assert.equal(skipped.recurringDate, '2026-11-01')
      assert.equal(remote.txRemove.mock.calls.length, 0)
      view.unmount()

      const reloaded = await mount({ recurring: [rent()], transactions: [skipped] })
      assert.equal(reloaded.result.current.transactions.length, 0)
      assert.equal(remote.txSaveMany.mock.calls.length, 0)
      reloaded.unmount()

      vi.setSystemTime(new Date(2026, 11, 1, 12))
      const nextMonth = await mount({ recurring: [rent()], transactions: [skipped] })
      assert.equal(nextMonth.result.current.transactions[0].date, '2026-12-01')
      assert.equal(nextMonth.result.current.transactions[0].amount, rent().amount)
      assert.deepEqual(remote.txSaveMany.mock.calls[0][1], { generate: true })
      nextMonth.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('picks up a recurring item added after the monthly pass has run', async () => {
    // A guard that only remembered "this month is done" swallowed these.
    const view = await mount({ recurring: [] })
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(remote.txSaveMany.mock.calls.length, 0)

    await act(async () => {
      await view.result.current.saveRecurring(rent({ id: undefined }))
    })

    await waitFor(() => assert.equal(remote.txSaveMany.mock.calls.length, 1))
  })

  it('writes a weekly charge once per occurrence', async () => {
    await mount({
      recurring: [rent({ id: 'rec-pass', period: 'weekly', weekday: 1, amount: 30000, memo: '정기권' })],
    })
    await waitFor(() => assert.equal(remote.txSaveMany.mock.calls.length, 1))

    const written = remote.txSaveMany.mock.calls[0][0]
    assert.ok(written.length >= 4, `주간이면 4~5건이어야 하는데 ${written.length}건`)
    assert.equal(new Set(written.map((t) => t.date)).size, written.length, '날짜가 중복되면 안 됨')
    written.forEach((t) => assert.equal(new Date(`${t.date}T00:00:00`).getDay(), 1))
  })

  it('does not re-write occurrences that already exist', async () => {
    const monday = (() => {
      const d = new Date()
      d.setDate(1)
      while (d.getDay() !== 1) d.setDate(d.getDate() + 1)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    })()
    await mount({
      recurring: [rent({ id: 'rec-pass', period: 'weekly', weekday: 1 })],
      transactions: [{
        id: 't1', type: 'expense', amount: 30000, date: monday,
        category: '대중교통', recurringId: 'rec-pass', isRecurring: true,
      }],
    })
    await waitFor(() => assert.equal(remote.txSaveMany.mock.calls.length, 1))

    const dates = remote.txSaveMany.mock.calls[0][0].map((t) => t.date)
    assert.ok(!dates.includes(monday), '이미 있는 회차를 다시 씀')
  })

  it('writes each charge exactly once even as state churns', async () => {
    const view = await mount({ recurring: [rent()] })
    await waitFor(() => assert.equal(remote.txSaveMany.mock.calls.length, 1))

    await act(async () => {
      await view.result.current.addTransaction({
        type: 'expense', amount: 5000, category: '외식', date: `${ym()}-02`, memo: '점심',
      })
    })
    await new Promise((r) => setTimeout(r, 50))
    assert.equal(remote.txSaveMany.mock.calls.length, 1, '재실행되면 고정비가 중복 기록됨')
  })
})

describe('write outcomes', () => {
  it('keeps a row that was only queued', async () => {
    remote.txSave.mockResolvedValue(queued())
    const view = await mount()

    await act(async () => {
      await view.result.current.addTransaction({
        type: 'expense', amount: 4500, category: '카페·간식', date: `${ym()}-02`, memo: '커피',
      })
    })
    assert.equal(view.result.current.transactions.length, 1)
  })

  it('rolls a row back when the write hard-fails', async () => {
    remote.txSave.mockResolvedValue(failed())
    const view = await mount()

    await act(async () => {
      await view.result.current.addTransaction({
        type: 'expense', amount: 4500, category: '카페·간식', date: `${ym()}-02`, memo: '커피',
      })
    })
    assert.equal(view.result.current.transactions.length, 0)
  })

  it('restores a deleted row when the delete hard-fails', async () => {
    remote.txRemove.mockResolvedValue(failed())
    const view = await mount({
      transactions: [{ id: 't1', type: 'expense', amount: 1000, date: `${ym()}-02`, category: '외식' }],
    })

    await act(async () => {
      await view.result.current.deleteTransaction('t1')
    })
    assert.equal(view.result.current.transactions.length, 1)
  })

  it('reports a notice when a write only queues', async () => {
    remote.txSave.mockResolvedValue(queued())
    remote.fetchAll.mockResolvedValue(emptyRemote())
    const onNotice = vi.fn()
    const view = renderHook(() => useBudgetData({ onNotice }))
    await waitFor(() => assert.equal(view.result.current.loaded, true))

    await act(async () => {
      await view.result.current.addTransaction({
        type: 'expense', amount: 1000, category: '외식', date: `${ym()}-02`, memo: 'x',
      })
    })
    assert.ok(onNotice.mock.calls.length > 0)
  })
})

describe('deleting a recurring item', () => {
  const existing = {
    id: 't1', type: 'expense', amount: 620000, date: `${ym()}-01`,
    category: '월세·대출이자', recurringId: 'rec-rent', isRecurring: true,
  }

  it('leaves generated rows alone by default', async () => {
    const view = await mount({ recurring: [rent()], transactions: [existing] })

    await act(async () => {
      await view.result.current.deleteRecurring('rec-rent')
    })
    assert.equal(remote.txRemoveMany.mock.calls.length, 0)
    assert.equal(view.result.current.transactions.length, 1)
  })

  it('removes them when asked', async () => {
    const view = await mount({ recurring: [rent()], transactions: [existing] })

    await act(async () => {
      await view.result.current.deleteRecurring('rec-rent', { removeGenerated: true })
    })
    assert.deepEqual(remote.txRemoveMany.mock.calls[0][0], ['t1'])
    assert.equal(view.result.current.transactions.length, 0)
  })
})

describe('undoing a delete', () => {
  it('brings a recurring row back as recurring', async () => {
    // addTransaction used to force isRecurring false, so an undone delete came
    // back as an ordinary row still carrying a recurringId.
    const view = await mount({
      transactions: [{
        id: 't1', type: 'expense', amount: 620000, date: `${ym()}-01`,
        category: '월세·대출이자', recurringId: 'rec-rent', isRecurring: true,
      }],
    })

    let removed
    await act(async () => {
      removed = await view.result.current.deleteTransaction('t1')
    })
    await act(async () => {
      await view.result.current.addTransaction(removed)
    })

    const restored = view.result.current.transactions.find((t) => t.id === 't1')
    assert.equal(view.result.current.transactions.length, 1)
    assert.equal(restored.isRecurring, true)
    assert.equal(restored.recurringId, 'rec-rent')
    assert.equal(remote.txSave.mock.calls.at(-1)[0].recurringSkipped, false)
  })
})
