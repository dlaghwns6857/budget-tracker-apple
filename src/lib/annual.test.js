import assert from 'node:assert/strict'
import { annualSummary, yearsWithData } from './annual.js'

const spend = (date, amount, sub = '외식', main = '식비') => ({
  id: `${date}-${amount}`, type: 'expense', amount, date, subCategory: sub, category: sub, mainCategory: main,
})
const earn = (date, amount) => ({
  id: `i-${date}`, type: 'income', amount, date, subCategory: '월급', category: '월급', mainCategory: '수입',
})

const YEAR_END = '2026-12-31'

describe('annualSummary', () => {
  it('buckets spending into its month', () => {
    const s = annualSummary([spend('2026-03-04', 10000), spend('2026-03-20', 5000), spend('2026-07-01', 7000)], 2026, YEAR_END)
    assert.equal(s.months[2].expense, 15000)
    assert.equal(s.months[6].expense, 7000)
    assert.equal(s.totalExpense, 22000)
  })

  it('ignores other years', () => {
    const s = annualSummary([spend('2025-03-04', 10000), spend('2026-03-04', 1000)], 2026, YEAR_END)
    assert.equal(s.totalExpense, 1000)
  })

  it('leaves transfers out, as the monthly summary does', () => {
    const s = annualSummary([
      spend('2026-03-04', 10000),
      spend('2026-03-05', 900000, '카드값 납부', '자산이동·충전'),
    ], 2026, YEAR_END)
    assert.equal(s.totalExpense, 10000)
  })

  it('does not count charges dated after the cutoff', () => {
    // A year in progress must not be padded with scheduled rent.
    const s = annualSummary([spend('2026-03-04', 10000), spend('2026-12-25', 620000)], 2026, '2026-08-02')
    assert.equal(s.totalExpense, 10000)
    assert.equal(s.months[11].expense, 0)
  })

  it('averages over months that had spending, not over twelve', () => {
    // Three months in, dividing by 12 would report a quarter of the real rate.
    const s = annualSummary([
      spend('2026-01-04', 30000), spend('2026-02-04', 30000), spend('2026-03-04', 30000),
    ], 2026, '2026-03-31')
    assert.equal(s.activeMonths, 3)
    assert.equal(s.monthlyAverage, 30000)
  })

  it('names the busiest and quietest months', () => {
    const s = annualSummary([
      spend('2026-01-04', 10000), spend('2026-02-04', 90000), spend('2026-03-04', 50000),
    ], 2026, YEAR_END)
    assert.equal(s.busiest.month, 2)
    assert.equal(s.quietest.month, 1)
  })

  it('ranks categories by total', () => {
    const s = annualSummary([
      spend('2026-01-04', 10000, '외식'),
      spend('2026-02-04', 50000, '배달'),
      spend('2026-03-04', 5000, '외식'),
    ], 2026, YEAR_END)
    assert.deepEqual(s.byCategory.map((c) => c.name), ['배달', '외식'])
    assert.equal(s.byCategory[1].value, 15000)
  })

  it('rolls sub-categories up to their main category', () => {
    const s = annualSummary([
      spend('2026-01-04', 10000, '외식', '식비'),
      spend('2026-01-05', 20000, '배달', '식비'),
      spend('2026-01-06', 5000, '대중교통', '교통·이동'),
    ], 2026, YEAR_END)
    assert.deepEqual(s.byMain[0], { name: '식비', value: 30000 })
  })

  it('reports income and the net separately', () => {
    const s = annualSummary([earn('2026-01-01', 3000000), spend('2026-01-04', 500000)], 2026, YEAR_END)
    assert.equal(s.totalIncome, 3000000)
    assert.equal(s.net, 2500000)
  })

  it('survives a year with nothing in it', () => {
    const s = annualSummary([], 2026, YEAR_END)
    assert.equal(s.totalExpense, 0)
    assert.equal(s.monthlyAverage, 0)
    assert.equal(s.busiest, null)
    assert.equal(s.months.length, 12)
  })
})

describe('yearsWithData', () => {
  it('lists years newest first, without repeats', () => {
    assert.deepEqual(
      yearsWithData([spend('2025-01-01', 1), spend('2026-01-01', 1), spend('2025-06-01', 1)]),
      [2026, 2025],
    )
  })

  it('is empty when there is nothing', () => {
    assert.deepEqual(yearsWithData([]), [])
  })
})
