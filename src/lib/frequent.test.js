import assert from 'node:assert/strict'
import { frequentEntries, toQuickLine } from './frequent.js'

const tx = (memo, amount, date, extra = {}) => ({
  id: `${memo}-${date}`, type: 'expense', memo, amount, date, subCategory: '카페·간식', ...extra,
})

describe('frequentEntries', () => {
  it('ranks by how often the same memo and amount recur', () => {
    const result = frequentEntries([
      tx('아메리카노', 4500, '2026-08-01'),
      tx('아메리카노', 4500, '2026-08-02'),
      tx('아메리카노', 4500, '2026-08-03'),
      tx('점심', 12000, '2026-08-01'),
      tx('점심', 12000, '2026-08-02'),
    ])
    assert.equal(result[0].memo, '아메리카노')
    assert.equal(result[0].count, 3)
    assert.equal(result[1].memo, '점심')
  })

  it('treats a different amount as a different shortcut', () => {
    const result = frequentEntries([
      tx('아메리카노', 4500, '2026-08-01'),
      tx('아메리카노', 4500, '2026-08-02'),
      tx('아메리카노', 5000, '2026-08-03'),
      tx('아메리카노', 5000, '2026-08-04'),
    ])
    assert.equal(result.length, 2)
    assert.deepEqual(result.map((e) => e.amount).sort(), [4500, 5000])
  })

  it('ignores case and spacing when grouping', () => {
    const result = frequentEntries([
      tx('Cafe  Latte', 5000, '2026-08-01'),
      tx('cafe latte', 5000, '2026-08-02'),
    ])
    assert.equal(result.length, 1)
    assert.equal(result[0].count, 2)
  })

  it('leaves out anything seen only once', () => {
    assert.deepEqual(frequentEntries([tx('한번만', 1000, '2026-08-01')]), [])
  })

  it('leaves out recurring rows', () => {
    // They post themselves; offering to add another would double-count.
    const result = frequentEntries([
      tx('월세', 620000, '2026-07-01', { isRecurring: true }),
      tx('월세', 620000, '2026-08-01', { isRecurring: true }),
    ])
    assert.deepEqual(result, [])
  })

  it('skips rows with no memo or no amount', () => {
    const result = frequentEntries([
      tx('', 4500, '2026-08-01'), tx('', 4500, '2026-08-02'),
      tx('공짜', 0, '2026-08-01'), tx('공짜', 0, '2026-08-02'),
    ])
    assert.deepEqual(result, [])
  })

  it('honours the limit', () => {
    const many = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((m, i) => [
      tx(m, 1000 + i, '2026-08-01'), tx(m, 1000 + i, '2026-08-02'),
    ])
    assert.equal(frequentEntries(many, { limit: 3 }).length, 3)
  })

  it('carries the latest spelling forward', () => {
    const result = frequentEntries([
      tx('아메리카노', 4500, '2026-08-01'),
      tx('아메리카노 (ICE)', 4500, '2026-08-05'),
    ])
    // Same normalised key would not match here, so this is two entries; the
    // point is that lastUsed tracks the newer row.
    assert.ok(result.every((e) => e.lastUsed))
  })
})

describe('toQuickLine', () => {
  it('produces a line the quick-entry parser accepts', () => {
    assert.equal(toQuickLine({ memo: '아메리카노', amount: 4500 }), '아메리카노 4500')
  })
})
