import assert from 'node:assert/strict'
import { buildAlerts } from './alerts.js'
import { TOTAL_KEY } from './budget.js'

const MONTH = '2026-08'
const TODAY = '2026-08-15'

const spend = (date, amount, over = {}) => ({
  id: `s-${date}-${amount}`, type: 'expense', amount, date,
  mainCategory: '식비', subCategory: '외식', category: '외식', ...over,
})

const run = (opts) => buildAlerts({ month: MONTH, today: TODAY, ...opts })
const ids = (alerts) => alerts.map((a) => a.id)

describe('budget alerts', () => {
  const budgets = { [MONTH]: { [TOTAL_KEY]: 1000000 } }

  it('says nothing while spending is comfortably under', () => {
    const alerts = run({ transactions: [spend('2026-08-02', 100000)], budgets })
    assert.deepEqual(alerts, [])
  })

  it('warns once past the threshold', () => {
    const alerts = run({ transactions: [spend('2026-08-02', 850000)], budgets })
    assert.ok(ids(alerts).includes(`budget-near-${MONTH}`))
    assert.match(alerts[0].title, /85%/)
  })

  it('escalates when actually over', () => {
    const alerts = run({ transactions: [spend('2026-08-02', 1100000)], budgets })
    assert.ok(ids(alerts).includes(`budget-over-${MONTH}`))
    assert.equal(alerts[0].severity, 'high')
  })

  it('respects a custom threshold', () => {
    const under = run({ transactions: [spend('2026-08-02', 550000)], budgets })
    assert.deepEqual(under, [])
    const over = run({
      transactions: [spend('2026-08-02', 550000)], budgets, settings: { budgetThreshold: 50 },
    })
    assert.ok(ids(over).includes(`budget-near-${MONTH}`))
  })

  it('does not count a charge dated later in the month as spent', () => {
    // This is the failure that would put a wrong number on a lock screen.
    const alerts = run({ transactions: [spend('2026-08-25', 950000)], budgets })
    assert.ok(!ids(alerts).some((id) => id.startsWith('budget-near')))
    assert.ok(!ids(alerts).some((id) => id.startsWith('budget-over')))
  })

  it('does warn that scheduled charges will take it over', () => {
    const alerts = run({
      transactions: [spend('2026-08-02', 400000), spend('2026-08-25', 700000)],
      budgets,
    })
    assert.ok(ids(alerts).includes(`budget-will-exceed-${MONTH}`))
  })

  it('stays quiet with no budget set', () => {
    assert.deepEqual(run({ transactions: [spend('2026-08-02', 9999999)], budgets: {} }), [])
  })

  it('ignores transfers, as every other total does', () => {
    const alerts = run({
      transactions: [spend('2026-08-02', 900000, {
        mainCategory: '자산이동·충전', subCategory: '카드값 납부', category: '카드값 납부',
      })],
      budgets,
    })
    assert.deepEqual(alerts, [])
  })
})

describe('recurring alerts', () => {
  const rec = (date, over = {}) => spend(date, 620000, {
    isRecurring: true, recurringId: 'r1', memo: '월세',
    mainCategory: '주거·공과금', subCategory: '월세·대출이자', category: '월세·대출이자', ...over,
  })

  it('warns the day before', () => {
    const alerts = run({ transactions: [rec('2026-08-16')] })
    assert.equal(alerts.length, 1)
    assert.match(alerts[0].title, /내일/)
  })

  it('says nothing about one landing today', () => {
    // A charge dated today already counts as spent in every other total, so
    // calling it upcoming would contradict the same screen.
    assert.deepEqual(run({ transactions: [rec('2026-08-15')] }), [])
  })

  it('stays quiet while it is still far off', () => {
    assert.deepEqual(run({ transactions: [rec('2026-08-25')] }), [])
  })

  it('says nothing about one that already went out', () => {
    assert.deepEqual(run({ transactions: [rec('2026-08-10')] }), [])
  })

  it('honours a longer lead time and says how far off', () => {
    const alerts = run({ transactions: [rec('2026-08-18')], settings: { recurringLeadDays: 3 } })
    assert.equal(alerts.length, 1)
    assert.match(alerts[0].title, /3일 뒤/)
  })

  it('leaves ordinary future spending alone', () => {
    // Only recurring charges are announced; a manually dated purchase is a plan,
    // not a debit you need reminding of.
    assert.deepEqual(run({ transactions: [spend('2026-08-16', 50000)] }), [])
  })
})

describe('stale balance alerts', () => {
  const account = (over = {}) => ({
    id: 'a1', name: '주계좌', kind: 'bank', balance: 100000,
    balanceAsOf: '2026-07-20', archived: false, ...over,
  })

  it('nudges once the anchor is old', () => {
    const alerts = run({ accounts: [account()] })
    assert.ok(ids(alerts).includes('stale-a1'))
    assert.equal(alerts[0].severity, 'low')
  })

  it('stays quiet on a fresh one', () => {
    assert.deepEqual(run({ accounts: [account({ balanceAsOf: '2026-08-14' })] }), [])
  })

  it('says nothing about an account never reconciled', () => {
    // Nagging about drift on a figure that was never set makes no sense.
    assert.deepEqual(run({ accounts: [account({ balanceAsOf: null })] }), [])
  })

  it('ignores archived accounts', () => {
    assert.deepEqual(run({ accounts: [account({ archived: true })] }), [])
  })
})

describe('ordering and identity', () => {
  it('puts the most serious first', () => {
    const alerts = run({
      transactions: [
        spend('2026-08-02', 1100000),
        spend('2026-08-16', 620000, { isRecurring: true, memo: '월세' }),
      ],
      budgets: { [MONTH]: { [TOTAL_KEY]: 1000000 } },
      accounts: [{ id: 'a1', name: '주계좌', balanceAsOf: '2026-07-01', archived: false }],
    })
    assert.deepEqual(alerts.map((a) => a.severity), ['high', 'medium', 'low'])
  })

  it('gives each alert a stable id so it is not sent twice', () => {
    const opts = { transactions: [spend('2026-08-02', 1100000)], budgets: { [MONTH]: { [TOTAL_KEY]: 1000000 } } }
    assert.deepEqual(ids(run(opts)), ids(run(opts)))
  })

  it('returns nothing for an empty month', () => {
    assert.deepEqual(run({}), [])
  })
})
