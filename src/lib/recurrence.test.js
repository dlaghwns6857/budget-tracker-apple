import assert from 'node:assert/strict'
import { datesInMonth, describeRule, occurrenceKey, toRule } from './recurrence.js'

describe('toRule', () => {
  it('treats a legacy row with only a day as monthly', () => {
    // Every recurring item written before periods existed looks like this.
    assert.deepEqual(toRule({ day: 25 }), {
      period: 'monthly', day: 25, weekday: 0, month: 1, anchor: null,
    })
  })

  it('falls back to monthly for an unknown period', () => {
    assert.equal(toRule({ period: 'fortnightly', day: 3 }).period, 'monthly')
  })
})

describe('monthly', () => {
  it('lands once on its day', () => {
    assert.deepEqual(datesInMonth({ period: 'monthly', day: 25 }, '2026-08'), ['2026-08-25'])
  })

  it('clamps to the end of a short month instead of skipping', () => {
    // A charge that exists is better dated a little early than missing.
    assert.deepEqual(datesInMonth({ period: 'monthly', day: 31 }, '2026-02'), ['2026-02-28'])
    assert.deepEqual(datesInMonth({ period: 'monthly', day: 31 }, '2024-02'), ['2024-02-29'])
  })
})

describe('yearly', () => {
  const rule = { period: 'yearly', month: 3, day: 15 }

  it('lands only in its month', () => {
    assert.deepEqual(datesInMonth(rule, '2026-03'), ['2026-03-15'])
    assert.deepEqual(datesInMonth(rule, '2026-04'), [])
  })

  it('clamps a 29 February rule in a common year', () => {
    assert.deepEqual(datesInMonth({ period: 'yearly', month: 2, day: 29 }, '2026-02'), ['2026-02-28'])
  })
})

describe('weekly', () => {
  it('lands on every matching weekday', () => {
    // August 2026 starts on a Saturday; Mondays are the 3rd, 10th, 17th, 24th, 31st.
    assert.deepEqual(datesInMonth({ period: 'weekly', weekday: 1 }, '2026-08'), [
      '2026-08-03', '2026-08-10', '2026-08-17', '2026-08-24', '2026-08-31',
    ])
  })

  it('handles a month with four occurrences', () => {
    assert.equal(datesInMonth({ period: 'weekly', weekday: 3 }, '2026-02').length, 4)
  })
})

describe('biweekly', () => {
  const rule = { period: 'biweekly', weekday: 1, anchor: '2026-08-03' }

  it('takes every other week from the anchor', () => {
    assert.deepEqual(datesInMonth(rule, '2026-08'), ['2026-08-03', '2026-08-17', '2026-08-31'])
  })

  it('keeps the cadence across a month boundary', () => {
    // 31 Aug is on-cycle, so the next is 14 Sep — not 7 Sep, which restarting
    // the count each month would have produced.
    assert.deepEqual(datesInMonth(rule, '2026-09'), ['2026-09-14', '2026-09-28'])
  })

  it('falls back to alternating weeks without an anchor', () => {
    const dates = datesInMonth({ period: 'biweekly', weekday: 1 }, '2026-08')
    assert.deepEqual(dates, ['2026-08-03', '2026-08-17', '2026-08-31'])
  })
})

describe('describeRule', () => {
  it('reads back in Korean', () => {
    assert.equal(describeRule({ period: 'monthly', day: 25 }), '매월 25일')
    assert.equal(describeRule({ period: 'weekly', weekday: 1 }), '매주 월요일')
    assert.equal(describeRule({ period: 'biweekly', weekday: 5 }), '격주 금요일')
    assert.equal(describeRule({ period: 'yearly', month: 3, day: 15 }), '매년 3월 15일')
  })
})

describe('occurrenceKey', () => {
  it('separates two occurrences of the same charge', () => {
    // A weekly charge produces several rows a month, so the recurring id and
    // the month together no longer identify one.
    assert.notEqual(occurrenceKey('r1', '2026-08-03'), occurrenceKey('r1', '2026-08-17'))
  })
})
