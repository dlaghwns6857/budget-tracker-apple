import assert from 'node:assert/strict'
import {
  inferExpenseCategory,
  isActualExpense,
  normalizeBudgetMap,
  normalizeRecordCategory,
} from './categories.js'

describe('isActualExpense', () => {
  it('counts ordinary spending', () => {
    assert.equal(isActualExpense({ type: 'expense', mainCategory: '식비', category: '외식' }), true)
  })

  it('excludes movements between the user\'s own accounts', () => {
    assert.equal(
      isActualExpense({ type: 'expense', mainCategory: '자산이동·충전', category: '카드값 납부' }),
      false,
    )
  })

  it('excludes transfers even when only the sub-category is known', () => {
    // Rows written before the two-level tree carry no mainCategory.
    assert.equal(isActualExpense({ type: 'expense', category: '계좌이체' }), false)
  })

  it('never counts income', () => {
    assert.equal(isActualExpense({ type: 'income', category: '월급' }), false)
  })
})

describe('normalizeRecordCategory', () => {
  it('files income under the income main category', () => {
    const result = normalizeRecordCategory({ type: 'income', category: '월급' })
    assert.equal(result.mainCategory, '수입')
    assert.equal(result.subCategory, '월급')
  })

  it('derives the main category from a known sub-category', () => {
    const result = normalizeRecordCategory({ type: 'expense', category: '배달' })
    assert.equal(result.mainCategory, '식비')
  })

  it('falls back to the catch-all rather than dropping the row', () => {
    const result = normalizeRecordCategory({ type: 'expense', category: '', memo: '???' })
    assert.equal(result.mainCategory, '일회성·예비비')
    assert.equal(result.subCategory, '기타 예외지출')
  })
})

describe('inferExpenseCategory', () => {
  it('reads the memo when the category is empty', () => {
    assert.deepEqual(inferExpenseCategory('', '배민 주문'), {
      mainCategory: '식비',
      subCategory: '배달',
    })
  })

  it('routes card repayments to transfers so they leave the spend total', () => {
    assert.equal(inferExpenseCategory('', '카드값 납부').mainCategory, '자산이동·충전')
  })
})

describe('normalizeBudgetMap', () => {
  it('merges budgets that collapse onto the same sub-category', () => {
    const result = normalizeBudgetMap({ '2026-08': { 배달: 50000, 배민: 30000 } })
    assert.equal(result['2026-08']['배달'], 80000)
  })
})
