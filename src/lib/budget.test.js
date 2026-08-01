import assert from 'node:assert/strict'
import {
  TOTAL_KEY,
  categoryEntries,
  effectiveTotal,
  isEmptyBudget,
  latestBudgetedMonth,
  previousMonth,
} from './budget.js'

const isTransfer = (cat) => cat === '카드값 납부'

describe('categoryEntries', () => {
  it('hides the reserved total row', () => {
    const entries = categoryEntries({ [TOTAL_KEY]: 1000000, 외식: 200000 })
    assert.deepEqual(entries, [['외식', 200000]])
  })

  it('copes with an absent month', () => {
    assert.deepEqual(categoryEntries(undefined), [])
  })
})

describe('effectiveTotal', () => {
  it('prefers an explicit total', () => {
    assert.equal(effectiveTotal({ [TOTAL_KEY]: 1000000, 외식: 200000 }), 1000000)
  })

  it('adds the categories up when no total is set', () => {
    assert.equal(effectiveTotal({ 외식: 200000, 생필품: 150000 }), 350000)
  })

  it('leaves transfers out of the fallback sum', () => {
    const total = effectiveTotal(
      { 외식: 200000, '카드값 납부': 900000 },
      { excludeCategory: isTransfer },
    )
    assert.equal(total, 200000)
  })

  it('does not apply the exclusion to an explicit total', () => {
    // The number the user typed is the number, whatever the categories say.
    const total = effectiveTotal(
      { [TOTAL_KEY]: 500000, '카드값 납부': 900000 },
      { excludeCategory: isTransfer },
    )
    assert.equal(total, 500000)
  })

  it('is zero for an empty month', () => {
    assert.equal(effectiveTotal({}), 0)
  })
})

describe('isEmptyBudget', () => {
  it('is true only when neither kind is set', () => {
    assert.equal(isEmptyBudget({}), true)
    assert.equal(isEmptyBudget(undefined), true)
    assert.equal(isEmptyBudget({ [TOTAL_KEY]: 1 }), false)
    assert.equal(isEmptyBudget({ 외식: 1 }), false)
  })
})

describe('latestBudgetedMonth', () => {
  const budgets = {
    '2026-05': { 외식: 100000 },
    '2026-06': {},
    '2026-07': { [TOTAL_KEY]: 900000 },
    '2026-08': {},
  }

  it('finds the most recent month that has anything', () => {
    assert.equal(latestBudgetedMonth(budgets, '2026-08'), '2026-07')
  })

  it('skips months that exist but are empty', () => {
    assert.equal(latestBudgetedMonth({ ...budgets, '2026-07': {} }, '2026-08'), '2026-05')
  })

  it('never looks forward', () => {
    assert.equal(latestBudgetedMonth(budgets, '2026-05'), undefined)
  })
})

describe('previousMonth', () => {
  it('steps back across a year boundary', () => {
    assert.equal(previousMonth('2026-01'), '2025-12')
    assert.equal(previousMonth('2026-08'), '2026-07')
  })
})
