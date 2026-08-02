// When a recurring charge falls due.
//
// Until now the only answer was "the Nth of every month", which cannot express
// a weekly commute pass or a yearly insurance premium. A rule is a period plus
// the field that period needs:
//
//   { period: 'monthly',  day: 25 }        25th of each month
//   { period: 'weekly',   weekday: 1 }     every Monday
//   { period: 'biweekly', weekday: 1, anchor: '2026-08-03' }
//   { period: 'yearly',   month: 3, day: 15 }   15 March
//
// Rows are still generated a month at a time, so everything here answers the
// same question: which dates in this month does the rule land on?

export const PERIODS = ['monthly', 'weekly', 'biweekly', 'yearly']

export const PERIOD_LABELS = {
  monthly: '매월',
  weekly: '매주',
  biweekly: '격주',
  yearly: '매년',
}

export const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토']

const pad = (n) => String(n).padStart(2, '0')
const iso = (y, m, d) => `${y}-${pad(m)}-${pad(d)}`
const daysInMonth = (year, month) => new Date(year, month, 0).getDate()

/** Normalise whatever is stored into a complete rule. */
export function toRule(item = {}) {
  const period = PERIODS.includes(item.period) ? item.period : 'monthly'
  return {
    period,
    // Legacy rows carry only `day`, which is exactly the monthly rule.
    day: Number(item.day) || 1,
    weekday: Number.isInteger(item.weekday) ? item.weekday : 0,
    month: Number(item.month) || 1,
    anchor: item.anchor || null,
  }
}

/**
 * Every date in `ym` (YYYY-MM) this rule falls on, ascending.
 *
 * A monthly rule on the 31st still fires in February: the day is clamped to
 * the end of the month rather than skipped, because a charge that exists is
 * better dated slightly early than missing.
 */
export function datesInMonth(rule, ym) {
  const { period, day, weekday, month, anchor } = toRule(rule)
  const [year, monthNo] = ym.split('-').map(Number)
  if (!year || !monthNo) return []
  const total = daysInMonth(year, monthNo)

  if (period === 'monthly') {
    return [iso(year, monthNo, Math.min(day, total))]
  }

  if (period === 'yearly') {
    if (month !== monthNo) return []
    return [iso(year, monthNo, Math.min(day, total))]
  }

  if (period === 'weekly' || period === 'biweekly') {
    const dates = []
    for (let d = 1; d <= total; d += 1) {
      if (new Date(year, monthNo - 1, d).getDay() === weekday) dates.push(iso(year, monthNo, d))
    }
    if (period === 'weekly') return dates
    // Biweekly counts whole weeks from the anchor so the cadence survives
    // month boundaries — every other Monday, not the 1st and 3rd of a month.
    if (!anchor) return dates.filter((_, index) => index % 2 === 0)
    const anchorDate = new Date(`${anchor}T00:00:00`)
    if (Number.isNaN(anchorDate.getTime())) return dates.filter((_, index) => index % 2 === 0)
    return dates.filter((date) => {
      const weeks = Math.round(
        (new Date(`${date}T00:00:00`) - anchorDate) / (7 * 24 * 60 * 60 * 1000),
      )
      return weeks % 2 === 0
    })
  }

  return []
}

/** Human-readable cadence, for lists and forms. */
export function describeRule(rule) {
  const { period, day, weekday, month } = toRule(rule)
  if (period === 'monthly') return `매월 ${day}일`
  if (period === 'yearly') return `매년 ${month}월 ${day}일`
  if (period === 'weekly') return `매주 ${WEEKDAY_LABELS[weekday]}요일`
  return `격주 ${WEEKDAY_LABELS[weekday]}요일`
}

/**
 * Identity of one generated occurrence. A monthly charge produces one row per
 * month, but a weekly one produces four or five, so a row can no longer be
 * identified by its recurring id and month alone.
 */
export const occurrenceKey = (recurringId, date) => `${recurringId}@${date}`
