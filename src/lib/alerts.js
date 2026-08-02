import { effectiveTotal } from './budget.js'
import { findMainBySubCategory, isPending, isSpent } from './categories.js'
import { activeAccounts, daysSinceConfirmed } from './accounts.js'

// What the app would tell you if it could reach you.
//
// Deciding *what* is worth saying is separate from *how* it gets delivered, and
// it is the part that has to be right. Pushing a wrong number to a lock screen
// is worse than not pushing at all, so this is a pure function over the same
// data the screens use — and it counts spending with isSpent, so a rent charge
// dated next week never triggers "you have spent 90% of your budget".

export const DEFAULT_ALERT_SETTINGS = {
  budgetThreshold: 80,      // percent
  recurringLeadDays: 1,     // warn the day before
  staleBalanceDays: 14,
}

const SEVERITY = { high: 3, medium: 2, low: 1 }

/**
 * Alerts for the given month, most important first.
 * Each is `{ id, kind, severity, title, detail }` — `id` is stable so a
 * delivery layer can avoid sending the same thing twice.
 */
export function buildAlerts({
  transactions = [],
  budgets = {},
  accounts = [],
  month,
  today,
  settings = {},
} = {}) {
  const config = { ...DEFAULT_ALERT_SETTINGS, ...settings }
  const alerts = []
  const monthTxs = transactions.filter((t) => t.date.slice(0, 7) === month)

  // ── Budget ────────────────────────────────────────────────────────
  const monthBudget = budgets[month] || {}
  const total = effectiveTotal(monthBudget, {
    excludeCategory: (cat) => findMainBySubCategory(cat) === '자산이동·충전',
  })
  const spent = monthTxs.filter((t) => isSpent(t, today)).reduce((sum, t) => sum + t.amount, 0)
  const pending = monthTxs.filter((t) => isPending(t, today)).reduce((sum, t) => sum + t.amount, 0)

  if (total > 0) {
    const pct = Math.round((spent / total) * 100)
    if (spent > total) {
      alerts.push({
        id: `budget-over-${month}`,
        kind: 'budget',
        severity: 'high',
        title: `예산을 ${(spent - total).toLocaleString('ko-KR')}원 넘었어요`,
        detail: `${total.toLocaleString('ko-KR')}원 중 ${spent.toLocaleString('ko-KR')}원 사용`,
      })
    } else if (pct >= config.budgetThreshold) {
      alerts.push({
        id: `budget-near-${month}`,
        kind: 'budget',
        severity: 'medium',
        title: `예산의 ${pct}%를 썼어요`,
        detail: `${(total - spent).toLocaleString('ko-KR')}원 남았어요`,
      })
    } else if (spent + pending > total) {
      // Not over yet, but the charges already scheduled will take it over.
      alerts.push({
        id: `budget-will-exceed-${month}`,
        kind: 'budget',
        severity: 'medium',
        title: '예정된 지출까지 나가면 예산을 넘어요',
        detail: `예정 ${pending.toLocaleString('ko-KR')}원 포함 시 ${(spent + pending - total).toLocaleString('ko-KR')}원 초과`,
      })
    }
  }

  // ── Recurring charges about to land ───────────────────────────────
  //
  // Only charges that have not happened yet. One dated today already counts as
  // spent everywhere else in the app, so announcing it as upcoming would
  // contradict the totals on the same screen.
  const soon = monthTxs
    .filter((t) => isPending(t, today) && t.isRecurring)
    .map((t) => ({ ...t, daysAway: daysBetween(today, t.date) }))
    .filter((t) => t.daysAway >= 1 && t.daysAway <= config.recurringLeadDays)
    .sort((a, b) => a.daysAway - b.daysAway)

  soon.forEach((t) => {
    const when = t.daysAway === 1 ? '내일' : `${t.daysAway}일 뒤`
    alerts.push({
      id: `recurring-${t.id}`,
      kind: 'recurring',
      severity: 'medium',
      title: `${when} ${t.memo || t.subCategory} ${t.amount.toLocaleString('ko-KR')}원이 나가요`,
      detail: `${t.date.slice(5)} · ${t.subCategory || t.category}`,
    })
  })

  // ── Balances drifting out of date ─────────────────────────────────
  activeAccounts(accounts).forEach((account) => {
    const stale = daysSinceConfirmed(account, today)
    if (stale != null && stale >= config.staleBalanceDays) {
      alerts.push({
        id: `stale-${account.id}`,
        kind: 'account',
        severity: 'low',
        title: `${account.name} 잔액을 ${stale}일째 안 맞췄어요`,
        detail: '은행 앱 금액과 벌어져 있을 수 있어요',
      })
    }
  })

  return alerts.sort((a, b) => SEVERITY[b.severity] - SEVERITY[a.severity])
}

function daysBetween(from, to) {
  const a = new Date(`${from}T00:00:00`)
  const b = new Date(`${to}T00:00:00`)
  return Math.round((b - a) / (24 * 60 * 60 * 1000))
}
