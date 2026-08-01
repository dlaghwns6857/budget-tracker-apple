import assert from 'node:assert/strict'
import {
  inferExpenseCategory,
  isActualExpense,
  isPending,
  isSpent,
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

  it('keeps an exact sub-category over a keyword that merely appears in it', () => {
    // "월세·대출이자" contains "이자", which is a bank-fee keyword. Rent must
    // not be filed under 금융·보험·세금.
    assert.deepEqual(inferExpenseCategory('월세·대출이자', '월세'), {
      mainCategory: '주거·공과금',
      subCategory: '월세·대출이자',
    })
  })

  it('still applies keyword rules when the category is not a known one', () => {
    assert.deepEqual(inferExpenseCategory('', '카드 연회비'), {
      mainCategory: '금융·보험·세금',
      subCategory: '수수료·이자',
    })
  })
})

describe('normalizeBudgetMap', () => {
  it('merges budgets that collapse onto the same sub-category', () => {
    const result = normalizeBudgetMap({ '2026-08': { 배달: 50000, 배민: 30000 } })
    assert.equal(result['2026-08']['배달'], 80000)
  })
})

describe('spent vs pending', () => {
  const TODAY = '2026-08-15'
  const rent = (date) => ({ type: 'expense', mainCategory: '주거·공과금', category: '월세·대출이자', date })

  it('counts a charge on the day it lands', () => {
    assert.equal(isSpent(rent(TODAY), TODAY), true)
    assert.equal(isPending(rent(TODAY), TODAY), false)
  })

  it('counts a past charge as spent', () => {
    assert.equal(isSpent(rent('2026-08-01'), TODAY), true)
  })

  it('holds a future charge as pending, not spent', () => {
    // The whole month's recurring rows are created on the 1st, so on the 15th
    // the rent due on the 25th exists but has not left the account.
    assert.equal(isSpent(rent('2026-08-25'), TODAY), false)
    assert.equal(isPending(rent('2026-08-25'), TODAY), true)
  })

  it('never treats a transfer as either', () => {
    const transfer = { type: 'expense', mainCategory: '자산이동·충전', category: '카드값 납부', date: '2026-08-25' }
    assert.equal(isSpent(transfer, TODAY), false)
    assert.equal(isPending(transfer, TODAY), false)
  })

  it('splits a month with no double counting', () => {
    const rows = [rent('2026-08-01'), rent('2026-08-25'), rent(TODAY)]
    const spent = rows.filter((t) => isSpent(t, TODAY)).length
    const pending = rows.filter((t) => isPending(t, TODAY)).length
    assert.equal(spent + pending, rows.length)
  })
})
