// @vitest-environment node
import { describe, it, expect, vi } from 'vitest'
import { parseToss, suggestCategory, validateTransaction, findDuplicate, validDate } from '../supabase/functions/_shared/transactions.js'
import { makeHandler, tokenHash } from '../supabase/functions/_shared/handler.js'
import { createRepository } from '../supabase/functions/_shared/repository.js'
import { toTransactionRow, fromTransactionRow } from './lib/mappers.js'
import { buildBackupPayload, parseBackupPayload } from './backup.js'
import { buildCsvPreview, guessCsvMapping, parseDelimitedText } from './csvImport.js'

const ocr = '토스뱅크\n부일 지에스더프레쉬부산수영로점\n-10,230원\n체크카드결제\n2026년 9월 17일 20:14\n거래 후 잔액\n451,898원'
const categories = [{ kind: 'expense', name: '집밥·식재료' }, { kind: 'expense', name: '생필품' }, { kind: 'income', name: '기타수입' }]
const tx = { type: 'expense', amount: 10230, date: '2026-09-17', merchant: 'GS더프레쉬', memo: '콩나물, 두부, 계란', category: '집밥·식재료' }
const owner = '11111111-1111-4111-8111-111111111111'
const token = 'local-test-token-'.repeat(4)

describe('Toss OCR evidence', () => {
  it('keeps transaction amount, date, brand and leaves memo empty', () => {
    const r = parseToss(ocr, { ...tx })
    expect(r.transaction).toMatchObject({ amount: 10230, type: 'expense', merchant: 'GS더프레쉬', date: '2026-09-17', memo: '' })
    expect(r.warnings).toEqual([])
  })
  it.each(['거래 후 잔액', '잔액', '사용가능금액', '누적금액'])('excludes %s on same/previous line', label => {
    for (const separator of [' ', '\n']) {
      expect(parseToss(`토스\n결제금액\n10,230원\n${label}${separator}451,898원`).transaction.amount).toBe(10230)
    }
  })
  it('identifies income and never treats the withdrawal account label as expense', () => {
    expect(parseToss('토스뱅크\n+50,000원\n입금\n출금 계좌').transaction.type).toBe('income')
  })
  it('does not guess between equally plausible amounts', () => {
    expect(parseToss('토스\n-10,000원\n-20,000원').transaction.amount).toBeNull()
  })
  it('damaged OCR and missing year require correction', () => {
    const r = parseToss('토스\n-1O,230원\n9월 17일\n잔액 451,898원', tx)
    expect(r.transaction.amount).toBeNull()
    expect(r.transaction.date).toBeNull()
    expect(r.warnings.length).toBeGreaterThan(0)
  })
  it('warns on model disagreement and invalid calendar dates', () => {
    expect(parseToss(ocr, { amount: 451898 }).warnings.join(' ')).toContain('Apple 모델 금액')
    expect(validDate('2026-02-30')).toBe(false)
    expect(validDate('2024-02-29')).toBe(true)
  })
  it('does not accept an invented model merchant', () => {
    expect(parseToss('토스\n-5000원', { merchant: 'Imaginary Shop' }).transaction.merchant).toBe('')
  })
  it('recognizes refunds and warns about contradictory signs', () => {
    expect(parseToss('토스\n+10,230원\n결제 취소').transaction.type).toBe('income')
    expect(parseToss('토스\n-10,230원\n환불').warnings.join(' ')).toContain('부호')
  })
  it('rejects oversized OCR and merchant and preserves blank memo', () => {
    expect(() => parseToss('a'.repeat(20001))).toThrow('OCR_TEXT_INVALID')
    expect(() => validateTransaction({ ...tx, merchant: 'a'.repeat(121) }, categories)).toThrow('MERCHANT_INVALID')
    expect(validateTransaction({ ...tx, memo: '' }, categories).memo).toBe('')
  })
  it('uses shared known rules before a model candidate', () => {
    const choices = [{ kind: 'expense', name: '택시·대리' }, ...categories]
    expect(suggestCategory({ ...tx, merchant: '카카오택시' }, choices, [], { category: '생필품' }).fields.category).toBe('택시·대리')
  })
  it('uses own history before brand rules and ignores unavailable categories', () => {
    const h = [{ ...tx, category: '생필품' }]
    expect(suggestCategory(tx, categories, h).fields.category).toBe('생필품')
    expect(suggestCategory(tx, categories, [{ ...tx, category: '없는분류' }]).fields.category).toBe('집밥·식재료')
    expect(suggestCategory({ ...tx, merchant: '새상호' }, categories, [], { category: '가짜' }).fields.category).toBeNull()
  })
  it('matches duplicates even when the user memo changes', () => {
    expect(findDuplicate(tx, [{ ...tx, merchant: '지에스더프레쉬 수영점', memo: '다른메모' }])).toBeTruthy()
  })
})

async function harness(action, overrides = {}) {
  const repo = { context: vi.fn(async () => ({ categories, settings: {} })), history: vi.fn(async () => []), byId: vi.fn(async () => null), sameDay: vi.fn(async () => []), insert: vi.fn(async row => row), ...overrides }
  const hash = await tokenHash(token)
  const handler = makeHandler(action, { env: n => ({ SHORTCUT_TOKEN_HASH: hash, SHORTCUT_OWNER_USER_ID: owner })[n], repository: () => repo })
  const call = (body, credential = token) => handler(new Request('https://example.test', { method: 'POST', headers: credential ? { 'X-Shortcut-Token': credential } : {}, body: JSON.stringify(body) }))
  return { repo, call }
}
describe('shortcut API authorization, validation and retry safety', () => {
  it.each(['parse', 'add'])('rejects missing and wrong credentials before DB access (%s)', async action => {
    const { call, repo } = await harness(action)
    expect((await call({}, '')).status).toBe(401)
    expect((await call({}, 'wrong-token-'.repeat(4))).status).toBe(401)
    expect(repo.context).not.toHaveBeenCalled()
  })
  it('returns a reviewable draft with a UUID request ID', async () => {
    const { call, repo } = await harness('parse')
    const r = await (await call({ ocr_text: ocr, model_candidate: tx, user_id: 'attacker' })).json()
    expect(r.transaction.amount).toBe(10230)
    expect(r.transaction.category).toBe('집밥·식재료')
    expect(r.request_id).toMatch(/^[0-9a-f-]{36}$/)
    expect(repo.context).toHaveBeenCalledWith(owner)
    expect(repo.history).toHaveBeenCalledWith(owner)
  })
  it('ignores client ownership and account/receipt fields', async () => {
    const { call, repo } = await harness('add')
    const res = await call({ transaction: { ...tx, user_id: 'attacker', account_id: 'foreign', receipt_path: 'foreign/file' }, request_id: crypto.randomUUID() })
    expect(res.status).toBe(201)
    expect(repo.insert.mock.calls[0][0]).toMatchObject({ user_id: owner, memo: tx.memo, account_id: null, receipt_path: null })
  })
  it.each([{ amount: 1.5 }, { amount: 0 }, { date: '2026-02-30' }, { category: 'foreign-category' }, { memo: 'a'.repeat(501) }])('rejects invalid transaction %j', async patch => {
    const { call, repo } = await harness('add')
    expect((await call({ transaction: { ...tx, ...patch }, request_id: crypto.randomUUID() })).status).toBe(422)
    expect(repo.insert).not.toHaveBeenCalled()
  })
  it('warns before a duplicate; explicit confirmation allows another UUID', async () => {
    const { call, repo } = await harness('add', { sameDay: async () => [tx] })
    const body = { transaction: tx, request_id: crypto.randomUUID() }
    expect((await (await call(body)).json()).status).toBe('duplicate')
    expect(repo.insert).not.toHaveBeenCalled()
    expect((await call({ ...body, allow_duplicate: true })).status).toBe(201)
  })
  it('network retries return the same row without another insert', async () => {
    const id = crypto.randomUUID()
    const existing = { ...validateTransaction(tx, categories), id, user_id: owner }
    const { call, repo } = await harness('add', { byId: async () => existing })
    expect((await (await call({ transaction: tx, request_id: id })).json()).status).toBe('already_saved')
    expect(repo.insert).not.toHaveBeenCalled()
    expect((await call({ transaction: { ...tx, amount: 1234 }, request_id: id })).status).toBe(422)
  })
  it('repository scopes every read to the fixed owner', async () => {
    const eq = vi.fn()
    const q = { select: () => q, eq: (...args) => { eq(...args); return q }, order: () => q, range: async () => ({ data: [] }), maybeSingle: async () => ({ data: null }) }
    const repo = createRepository({ from: () => q })
    await repo.context(owner); await repo.history(owner); await repo.sameDay(owner, tx.date); await repo.byId(owner, 'id')
    expect(eq.mock.calls.filter(([key]) => key === 'user_id')).toEqual(Array(5).fill(['user_id', owner]))
  })
})

describe('merchant compatibility', () => {
  it('round trips merchant and memo separately through DB mapping and JSON backup', () => {
    const original = { ...tx, id: 'legacy-text-id', mainCategory: '식비', subCategory: '집밥·식재료' }
    const restored = fromTransactionRow(toTransactionRow(original))
    const backup = parseBackupPayload(buildBackupPayload({ transactions: [restored] }))
    expect(backup.transactions[0]).toMatchObject({ merchant: 'GS더프레쉬', memo: '콩나물, 두부, 계란' })
    expect(fromTransactionRow({ ...toTransactionRow(original), merchant: null }).merchant).toBe('')
  })
  it('round trips separate CSV merchant and comma-containing memo', () => {
    const csv = parseDelimitedText('날짜,유형,금액,상호,메모,카테고리\n2026-09-17,지출,10230,GS더프레쉬,"콩나물, 두부, 계란",집밥·식재료')
    const preview = buildCsvPreview(csv.rows, guessCsvMapping(csv.fields))
    expect(preview[0]).toMatchObject({ merchant: 'GS더프레쉬', memo: '콩나물, 두부, 계란', amount: 10230 })
  })
})
