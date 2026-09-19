// Requires the locally provisioned token; outputs only test status and synthetic IDs.
// --write explicitly creates ONE synthetic 1-won row. Delete only the printed ID
// after checking Realtime and reload in the authenticated web app.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'

const base = 'https://agswuqrreubaodrawntn.supabase.co/functions/v1'
const token = (await readFile('.shortcut-private/token.txt', 'utf8')).trim()
async function call(name, body, credential = token) {
  const res = await fetch(`${base}/${name}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(credential ? { 'X-Shortcut-Token': credential } : {}) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(30000),
  })
  return { status: res.status, body: await res.json() }
}
for (const name of ['parse-transaction', 'add-transaction']) {
  for (const credential of ['', 'invalid-'.repeat(8)]) {
    assert.equal((await call(name, {}, credential)).status, 401, `${name}: unauthorized requests must be blocked`)
  }
}
const parsed = await call('parse-transaction', {
  ocr_text: '토스뱅크\n부일 지에스더프레쉬부산수영로점\n-10,230원\n체크카드결제\n2026년 9월 17일\n거래 후 잔액\n451,898원',
  model_candidate: { type: 'expense', amount: 10230, date: '2026-09-17', merchant: 'GS더프레쉬', category: '집밥·식재료' },
  user_id: '00000000-0000-4000-8000-000000000000',
})
assert.equal(parsed.status, 200)
assert.equal(parsed.body.transaction.amount, 10230)
assert.equal(parsed.body.transaction.merchant, 'GS더프레쉬')
assert.equal(parsed.body.transaction.category, '집밥·식재료')
assert.equal(parsed.body.requires_manual_review, false)
const transaction = { ...parsed.body.transaction, amount: 1, date: '2026-09-20', merchant: `단축어연동검증-${parsed.body.request_id.slice(0,8)}`, memo: '테스트: 콩나물, 두부, 계란', user_id: '00000000-0000-4000-8000-000000000000', account_id: 'foreign', receipt_path: 'foreign/file' }
const body = { request_id: parsed.body.request_id, transaction }
assert.equal((await call('add-transaction', { ...body, transaction: { ...transaction, category: '없는카테고리-foreign' } })).status, 422)
console.log('PASS: live parse, balance exclusion, normalization, missing/wrong tokens, category rejection')
if (process.argv.includes('--write')) {
  const added = await call('add-transaction', body)
  assert.equal(added.status, 201)
  // Print immediately so cleanup remains possible if a later assertion fails.
  console.log(`TEST_ROW_ID=${added.body.transaction.id}`)
  console.log(`TEST_MERCHANT=${transaction.merchant}`)
  assert.equal(added.body.transaction.user_id, 'd0e4a554-e68c-4ee0-9492-e7ade3b84ade')
  assert.equal(added.body.transaction.account_id, null)
  assert.equal(added.body.transaction.receipt_path, null)
  assert.equal((await call('add-transaction', body)).body.status, 'already_saved')
  const duplicate = await call('add-transaction', { ...body, request_id: randomUUID() })
  assert.equal(duplicate.status, 200)
  assert.equal(duplicate.body.status, 'duplicate')
  console.log('PASS: live insert, fixed owner, null account/receipt, idempotent retry, duplicate warning')
}
