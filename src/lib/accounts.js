import { isSpent } from './categories.js'

// Balances are anchored, not computed.
//
// "opening + income − expense" only works if income is recorded, and in this
// app it is not — five months of use carry one income row. Such a balance is
// wrong on day one and further wrong every day after.
//
// So the user writes down what the bank says, and only movement after that
// moment is applied. Missing income cannot corrupt it, and any drift is fixed
// by reading the balance again. Transactions dated before the anchor are
// irrelevant, which is also why nothing needs backfilling.

export const ACCOUNT_KINDS = ['bank', 'card', 'cash']

export const KIND_LABELS = {
  bank: '계좌',
  card: '카드',
  cash: '현금',
}

/** Days since the balance was last confirmed, or null if it never was. */
export function daysSinceConfirmed(account, asOf) {
  if (!account?.balanceAsOf) return null
  const from = new Date(`${account.balanceAsOf}T00:00:00`)
  const to = new Date(`${asOf}T00:00:00`)
  return Math.max(0, Math.round((to - from) / (24 * 60 * 60 * 1000)))
}

/** Movement on this account strictly after the anchor, up to and including asOf. */
export function movementSince(account, transactions = [], asOf) {
  const anchor = account?.balanceAsOf
  let spent = 0
  let received = 0

  transactions.forEach((tx) => {
    if (tx.accountId !== account.id) return
    // Strictly after: a charge on the day you read the balance is already in
    // the figure the bank showed you.
    if (!anchor || tx.date <= anchor) return
    if (tx.date > asOf) return

    if (tx.type === 'income') {
      received += Number(tx.amount) || 0
      return
    }
    // isSpent also keeps transfers out — moving money between your own
    // accounts is not a change in what you hold.
    if (isSpent(tx, asOf)) spent += Number(tx.amount) || 0
  })

  return { spent, received, net: received - spent }
}

/**
 * What the account probably holds now.
 *
 * `confirmed: false` means it has never been reconciled, and the caller should
 * ask rather than show a number invented from nothing.
 */
export function estimatedBalance(account, transactions = [], asOf) {
  if (!account?.balanceAsOf) {
    return { confirmed: false, balance: null, spent: 0, received: 0, staleDays: null }
  }
  const { spent, received, net } = movementSince(account, transactions, asOf)
  return {
    confirmed: true,
    balance: (Number(account.balance) || 0) + net,
    spent,
    received,
    staleDays: daysSinceConfirmed(account, asOf),
  }
}

/** Sum of every confirmed account. Unconfirmed ones are left out entirely. */
export function totalBalance(accounts = [], transactions = [], asOf) {
  return accounts
    .filter((a) => !a.archived)
    .map((a) => estimatedBalance(a, transactions, asOf))
    .filter((r) => r.confirmed)
    .reduce((sum, r) => sum + r.balance, 0)
}

/** Spending per account over a set of transactions, largest first. */
export function spendingByAccount(accounts = [], transactions = [], asOf) {
  const totals = new Map()
  transactions.forEach((tx) => {
    if (!isSpent(tx, asOf)) return
    const key = tx.accountId || null
    totals.set(key, (totals.get(key) || 0) + (Number(tx.amount) || 0))
  })

  const byId = new Map(accounts.map((a) => [a.id, a]))
  return [...totals.entries()]
    .map(([id, value]) => ({
      id,
      name: id ? byId.get(id)?.name || '삭제된 계좌' : '미지정',
      value,
    }))
    .sort((a, b) => b.value - a.value)
}

export const defaultAccount = (accounts = []) =>
  accounts.find((a) => a.isDefault && !a.archived) || null

export const activeAccounts = (accounts = []) =>
  accounts.filter((a) => !a.archived).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
