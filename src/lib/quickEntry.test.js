import assert from 'node:assert/strict'
import { countValid, parseQuickEntry } from './quickEntry.js'

const TODAY = '2026-08-15'
const parse = (text) => parseQuickEntry(text, { today: TODAY })
const one = (text) => parse(text)[0]

describe('parseQuickEntry', () => {
  it('reads a bare "memo amount" line', () => {
    const item = one('점심 12000')
    assert.equal(item.valid, true)
    assert.equal(item.amount, 12000)
    assert.equal(item.memo, '점심')
    assert.equal(item.date, TODAY)
    assert.equal(item.type, 'expense')
  })

  it('classifies using the existing category rules', () => {
    assert.equal(one('스타벅스 4500').subCategory, '카페·간식')
    assert.equal(one('지하철 1450').subCategory, '대중교통')
    assert.equal(one('넷플릭스 17900').subCategory, '영상 구독')
  })

  it('accepts commas and a trailing 원', () => {
    assert.equal(one('스타벅스 4,500원').amount, 4500)
  })

  it('understands 만 and 천', () => {
    assert.equal(one('월세 62만').amount, 620000)
    assert.equal(one('택시 9천').amount, 9000)
    assert.equal(one('선물 1.5만원').amount, 15000)
  })

  it('takes the last number so quantities do not become the price', () => {
    const item = one('점심 2인 24000')
    assert.equal(item.amount, 24000)
    assert.equal(item.memo, '점심 2인')
  })

  it('resolves relative days', () => {
    assert.equal(one('어제 택시 9800').date, '2026-08-14')
    assert.equal(one('내일 월세 620000').date, '2026-08-16')
    assert.equal(one('그제 커피 4500').date, '2026-08-13')
  })

  it('resolves explicit dates in both notations', () => {
    assert.equal(one('8/1 월세 620000').date, '2026-08-01')
    assert.equal(one('8월 3일 점심 9000').date, '2026-08-03')
  })

  it('detects income from wording', () => {
    const item = one('월급 3200000')
    assert.equal(item.type, 'income')
    assert.equal(item.mainCategory, '수입')
    assert.equal(item.subCategory, '월급')
  })

  it('files income under a category that exists', () => {
    // "보너스" is income wording but not a category; filing under it would
    // invent one that appears nowhere else in the app.
    const item = one('보너스 500000')
    assert.equal(item.type, 'income')
    assert.equal(item.subCategory, '기타수입')
    assert.equal(item.memo, '보너스', '메모는 원문 그대로 남아야 함')
  })

  it('matches an income category named inside a longer memo', () => {
    assert.equal(one('8월 월급 3200000').subCategory, '월급')
  })

  it('uses the categories it is given over the defaults', () => {
    const [item] = parseQuickEntry('부업 정산 300000', {
      today: TODAY,
      incomeCategories: ['월급', '부업'],
    })
    assert.equal(item.subCategory, '부업')
  })

  it('lets a leading sign override the guess', () => {
    assert.equal(one('+중고거래 30000').type, 'income')
    // "정산" reads as income, but the sign says otherwise.
    assert.equal(one('-정산 30000').type, 'expense')
  })

  it('parses one transaction per line', () => {
    const items = parse('점심 12000원\n스타벅스 4500원')
    assert.equal(items.length, 2)
    assert.equal(countValid(items), 2)
    assert.equal(items[1].memo, '스타벅스')
  })

  it('ignores blank lines and surrounding whitespace', () => {
    assert.equal(parse('\n  점심 12000  \n\n').length, 1)
  })

  it('flags a line it cannot use instead of dropping it', () => {
    const noAmount = one('점심 먹음')
    assert.equal(noAmount.valid, false)
    assert.match(noAmount.reason, /금액/)

    const noMemo = one('12000')
    assert.equal(noMemo.valid, false)
    assert.match(noMemo.reason, /내용/)
  })

  it('rejects a zero amount', () => {
    assert.equal(one('점심 0').valid, false)
  })

  it('returns nothing for empty input', () => {
    assert.deepEqual(parse(''), [])
  })
})
