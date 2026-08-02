import assert from 'node:assert/strict'
import {
  activeAccounts,
  daysSinceConfirmed,
  defaultAccount,
  estimatedBalance,
  movementSince,
  spendingByAccount,
  totalBalance,
} from './accounts.js'

const TODAY = '2026-08-10'

const account = (over = {}) => ({
  id: 'a1', name: '주계좌', kind: 'bank',
  balance: 1200000, balanceAsOf: '2026-08-01',
  isDefault: true, sortOrder: 0, archived: false, ...over,
})

const spend = (date, amount, over = {}) => ({
  id: `s-${date}-${amount}`, type: 'expense', amount, date, accountId: 'a1',
  mainCategory: '식비', subCategory: '외식', category: '외식', ...over,
})
const earn = (date, amount, over = {}) => ({
  id: `i-${date}`, type: 'income', amount, date, accountId: 'a1',
  mainCategory: '수입', subCategory: '월급', category: '월급', ...over,
})

describe('movementSince', () => {
  it('counts spending after the anchor', () => {
    const m = movementSince(account(), [spend('2026-08-02', 10000), spend('2026-08-05', 5000)], TODAY)
    assert.equal(m.spent, 15000)
  })

  it('ignores anything on or before the anchor', () => {
    // A charge on the day you read the balance is already inside that figure,
    // and July is simply history.
    const m = movementSince(account(), [
      spend('2026-07-20', 999000),
      spend('2026-08-01', 50000),
      spend('2026-08-02', 10000),
    ], TODAY)
    assert.equal(m.spent, 10000)
  })

  it('ignores charges dated after today', () => {
    // Next week's rent must not be taken out of this week's balance.
    const m = movementSince(account(), [spend('2026-08-25', 620000)], TODAY)
    assert.equal(m.spent, 0)
  })

  it('ignores transfers between the user\'s own accounts', () => {
    const m = movementSince(account(), [
      spend('2026-08-02', 300000, { mainCategory: '자산이동·충전', subCategory: '카드값 납부', category: '카드값 납부' }),
      spend('2026-08-03', 4000),
    ], TODAY)
    assert.equal(m.spent, 4000)
  })

  it('ignores other accounts', () => {
    const m = movementSince(account(), [spend('2026-08-02', 10000, { accountId: 'other' })], TODAY)
    assert.equal(m.spent, 0)
  })

  it('adds income back', () => {
    const m = movementSince(account(), [spend('2026-08-02', 10000), earn('2026-08-03', 500000)], TODAY)
    assert.equal(m.received, 500000)
    assert.equal(m.net, 490000)
  })
})

describe('estimatedBalance', () => {
  it('subtracts spending since the anchor', () => {
    const r = estimatedBalance(account(), [spend('2026-08-02', 10000)], TODAY)
    assert.equal(r.confirmed, true)
    assert.equal(r.balance, 1190000)
  })

  it('is unchanged by transactions before the anchor', () => {
    const r = estimatedBalance(account(), [spend('2026-07-15', 800000)], TODAY)
    assert.equal(r.balance, 1200000)
  })

  it('refuses to invent a figure for an account never reconciled', () => {
    const r = estimatedBalance(account({ balanceAsOf: null }), [spend('2026-08-02', 10000)], TODAY)
    assert.equal(r.confirmed, false)
    assert.equal(r.balance, null)
  })

  it('reports how stale the anchor is', () => {
    assert.equal(estimatedBalance(account(), [], TODAY).staleDays, 9)
  })

  it('can go negative', () => {
    const r = estimatedBalance(account({ balance: 5000 }), [spend('2026-08-02', 20000)], TODAY)
    assert.equal(r.balance, -15000)
  })
})

describe('daysSinceConfirmed', () => {
  it('is null when never confirmed', () => {
    assert.equal(daysSinceConfirmed(account({ balanceAsOf: null }), TODAY), null)
  })

  it('is zero on the day it was confirmed', () => {
    assert.equal(daysSinceConfirmed(account({ balanceAsOf: TODAY }), TODAY), 0)
  })
})

describe('totalBalance', () => {
  it('adds up confirmed accounts only', () => {
    const accounts = [
      account({ id: 'a1', balance: 1000000 }),
      account({ id: 'a2', balance: 500000, balanceAsOf: null }),
    ]
    assert.equal(totalBalance(accounts, [], TODAY), 1000000)
  })

  it('leaves archived accounts out', () => {
    const accounts = [account({ id: 'a1', balance: 1000000 }), account({ id: 'a2', balance: 999, archived: true })]
    assert.equal(totalBalance(accounts, [], TODAY), 1000000)
  })
})

describe('spendingByAccount', () => {
  it('ranks accounts by spend and names untagged rows', () => {
    const accounts = [account({ id: 'a1', name: '주계좌' }), account({ id: 'a2', name: '카드' })]
    const rows = [
      spend('2026-08-02', 10000, { accountId: 'a1' }),
      spend('2026-08-03', 50000, { accountId: 'a2' }),
      spend('2026-08-04', 3000, { accountId: null }),
    ]
    const result = spendingByAccount(accounts, rows, TODAY)
    assert.deepEqual(result.map((r) => r.name), ['카드', '주계좌', '미지정'])
  })

  it('names an account that no longer exists', () => {
    const result = spendingByAccount([], [spend('2026-08-02', 1000, { accountId: 'gone' })], TODAY)
    assert.equal(result[0].name, '삭제된 계좌')
  })
})

describe('selection helpers', () => {
  it('finds the default, skipping archived ones', () => {
    assert.equal(defaultAccount([account({ id: 'x', isDefault: true, archived: true }), account({ id: 'y' })]).id, 'y')
    assert.equal(defaultAccount([account({ isDefault: false })]), null)
  })

  it('orders active accounts by sortOrder', () => {
    const list = activeAccounts([
      account({ id: 'b', sortOrder: 2 }),
      account({ id: 'a', sortOrder: 1 }),
      account({ id: 'z', archived: true, sortOrder: 0 }),
    ])
    assert.deepEqual(list.map((a) => a.id), ['a', 'b'])
  })
})
