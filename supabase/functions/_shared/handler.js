import { parseToss, suggestCategory, findDuplicate, validateTransaction } from './transactions.js'

export async function tokenHash(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}
function constantEqual(a, b) {
  let difference = a.length ^ b.length
  for (let i = 0; i < 64; i++) difference |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0)
  return difference === 0
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
const uuid = v => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)
const summary = t => t ? { id: t.id, date: t.date, type: t.type, amount: t.amount, merchant: t.merchant } : null

export function makeHandler(action, { env, repository }) {
  return async req => {
    if (req.method !== 'POST') return json({ ok: false, error: 'METHOD_NOT_ALLOWED' }, 405)
    const expected = env('SHORTCUT_TOKEN_HASH') || ''
    const owner = env('SHORTCUT_OWNER_USER_ID') || ''
    if (!/^[a-f0-9]{64}$/.test(expected) || !/^[a-f0-9-]{36}$/i.test(owner)) return json({ ok: false, error: 'NOT_CONFIGURED' }, 503)
    const token = req.headers.get('X-Shortcut-Token') || ''
    if (token.length < 32 || token.length > 256 || !constantEqual(await tokenHash(token), expected)) return json({ ok: false, error: 'UNAUTHORIZED' }, 401)
    let body
    try {
      // Read bounded chunks, not req.json() on an unbounded request body.
      const reader = req.body?.getReader()
      if (!reader) throw new Error('EMPTY_BODY')
      const chunks = []; let size = 0
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size > 100000) { await reader.cancel(); throw new Error('BODY_TOO_LARGE') }
        chunks.push(value)
      }
      const bytes = new Uint8Array(size); let offset = 0
      for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
      body = JSON.parse(new TextDecoder().decode(bytes))
      if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('BODY_INVALID')
    } catch { return json({ ok: false, error: 'BODY_INVALID' }, 422) }
    try {
      const repo = repository()
      const { categories, settings } = await repo.context(owner)
      if (action === 'parse') {
        let parsed
        try { parsed = parseToss(body.ocr_text, body.model_candidate) }
        catch (error) { return json({ ok: false, error: error.message }, 422) }
        const history = await repo.history(owner)
        const suggestion = suggestCategory(parsed.transaction, categories, history, body.model_candidate, settings)
        const transaction = { ...parsed.transaction, ...suggestion.fields }
        if (!transaction.category) parsed.warnings.push('기존 카테고리에서 하나를 선택하세요.')
        const duplicate = transaction.merchant && findDuplicate(transaction, history)
        return json({ ok: true, request_id: crypto.randomUUID(), transaction, category_choices: suggestion.choices, category_source: suggestion.source, confidence: parsed.warnings.length ? 0.4 : 0.95, requires_manual_review: parsed.warnings.length > 0, warnings: parsed.warnings, duplicate: Boolean(duplicate), existing_transaction: summary(duplicate) })
      }
      let transaction
      try {
        transaction = validateTransaction(body.transaction, categories, settings)
        if (!uuid(body.request_id)) throw new Error('REQUEST_ID_INVALID')
        if (body.allow_duplicate != null && typeof body.allow_duplicate !== 'boolean') throw new Error('ALLOW_DUPLICATE_INVALID')
      } catch (error) { return json({ ok: false, error: error.message }, 422) }
      const existing = await repo.byId(owner, body.request_id)
      if (existing) {
        const same = Object.entries(transaction).every(([k, v]) => (existing[k] ?? '') === (v ?? ''))
        return same ? json({ ok: true, status: 'already_saved', transaction: existing }) : json({ ok: false, error: 'REQUEST_ID_CONFLICT' }, 422)
      }
      const matches = await repo.sameDay(owner, transaction.date)
      const duplicate = findDuplicate(transaction, matches)
      if (duplicate && body.allow_duplicate !== true) return json({ ok: false, status: 'duplicate', existing_transaction: summary(duplicate) })
      const row = { ...transaction, id: body.request_id, user_id: owner }
      try {
        const saved = await repo.insert(row)
        return json({ ok: true, status: 'created', transaction: saved }, 201)
      } catch (error) {
        // Concurrent retry of the same confirmation: INSERT only, never UPSERT.
        if (error?.code === '23505') {
          const saved = await repo.byId(owner, row.id)
          if (saved && Object.entries(row).every(([k,v]) => (saved[k] ?? '') === (v ?? ''))) return json({ ok: true, status: 'already_saved', transaction: saved })
        }
        throw error
      }
    } catch { return json({ ok: false, error: 'SERVER_ERROR' }, 500) }
  }
}
