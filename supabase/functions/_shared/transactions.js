import { EXPENSE_CATEGORY_TREE } from './categoryTree.js'
import { inferKnownExpenseCategory } from './categoryRules.js'

export const LIMITS = { ocr: 20000, merchant: 120, memo: 500 }
export const normalizeKey = (v) => String(v || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
const aliases = [
  { match: /(?:지에스|gs)\s*더\s*프[레래]쉬|gs\s*the\s*fresh/i, name: 'GS더프레쉬', category: '집밥·식재료' },
  { match: /스타벅스|starbucks/i, name: '스타벅스', category: '카페·간식' },
]
export function normalizeMerchant(value) {
  const text = String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ')
  return aliases.find(a => a.match.test(text))?.name || text
}
export function validDate(value) {
  if (typeof value !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value
}
const validAmount = a => Number.isInteger(a) && a > 0 && a <= 2147483647
const money = /[+\-−–]?\s*(?:\d{1,3}(?:,\d{3})+|\d+)\s*원/g
const excluded = /잔액|사용\s*가능\s*(?:금액|한도)|누적\s*금액|총\s*사용|한도|수수료/
const transactionLabel = /(?:결제|승인|거래|출금|입금|환불)\s*금액|체크카드\s*결제|카드\s*결제/
const isMoneyOnly = s => /^[+\-−–]?\s*[\d,]+\s*원$/.test(s)

/** Parse evidence, never silently substitute a model's guessed amount/date. */
export function parseToss(ocr, model = {}) {
  if (typeof ocr !== 'string' || !ocr.trim() || ocr.length > LIMITS.ocr) throw new Error('OCR_TEXT_INVALID')
  if (!model || typeof model !== 'object' || Array.isArray(model)) model = {}
  const text = ocr.normalize('NFKC')
  const lines = text.split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  const warnings = []
  const amounts = []
  lines.forEach((line, i) => {
    if (excluded.test(line)) return
    // A label on the preceding line owns the next amount, but must not
    // suppress a separately labelled transaction on this line.
    if (isMoneyOnly(line) && excluded.test(lines[i - 1] || '')) return
    if (isMoneyOnly(line) && excluded.test(lines[i + 1] || '') && !transactionLabel.test(lines[i - 1] || '') && !/^[+\-−–]/.test(line)) return
    for (const match of line.matchAll(money)) {
      // Reject fragments of damaged OCR such as 1O,230원 or 10,23원.
      const before = line.slice(0, match.index).slice(-1)
      if (before && /[\p{L}\p{N},.]/u.test(before)) continue
      const raw = match[0].replace(/\s/g, '')
      const amount = Number(raw.replace(/[^\d]/g, ''))
      if (!validAmount(amount)) continue
      const sign = /^[−–-]/.test(raw) ? '-' : /^\+/.test(raw) ? '+' : ''
      const labelled = transactionLabel.test(line) || (isMoneyOnly(line) && transactionLabel.test(lines[i - 1] || ''))
      amounts.push({ amount, sign, score: (sign ? 2 : 0) + (labelled ? 2 : 0) })
    }
  })
  const unique = [...new Map(amounts.sort((a, b) => a.score - b.score).map(a => [`${a.amount}:${a.sign}`, a])).values()].sort((a, b) => b.score - a.score)
  const chosen = unique[0] && (unique.length === 1 || unique[0].score > unique[1].score) ? unique[0] : null
  if (!chosen) warnings.push('거래 금액을 하나로 확정하지 못했습니다. 금액을 직접 확인하세요.')
  // Only use transaction context; account labels such as 출금 계좌 are not a transaction type.
  const context = lines.filter(l => !excluded.test(l) && !/계좌|은행|뱅크/.test(l)).join(' ')
  const income = /입금|환불|승인\s*취소|결제\s*취소/.test(context)
  const expense = /결제|출금|출금액/.test(context)
  let type = income ? 'income' : chosen?.sign === '-' ? 'expense' : chosen?.sign === '+' ? 'income' : expense ? 'expense' : null
  if (!type) warnings.push('수입/지출 유형을 확인하세요.')
  if ((income && chosen?.sign === '-') || (!income && expense && chosen?.sign === '+')) {
    warnings.push('금액 부호와 거래 유형이 일치하지 않습니다.')
  }
  const dates = [...text.matchAll(/(20\d{2})\s*(?:년|[-./])\s*(\d{1,2})\s*(?:월|[-./])\s*(\d{1,2})\s*일?/g)]
    .map(m => `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`).filter(validDate)
  const distinctDates = [...new Set(dates)]
  const date = distinctDates.length === 1 ? distinctDates[0] : null
  if (!date) warnings.push('거래 날짜를 확정하지 못했습니다. 날짜를 직접 선택하세요.')
  const alias = aliases.find(a => a.match.test(text))
  const labelledMerchant = lines.flatMap((l, i) => {
    const match = l.match(/^(?:상호|가맹점(?:명)?|사용처|이용처|거래처|적요|입금처|출금처)\s*[:：]?\s*(.*)$/)
    return match ? [match[1] || lines[i + 1] || ''] : []
  }).find(l => !/[\d,]+\s*원/.test(l) && !excluded.test(l))
  const modelMerchant = typeof model.merchant === 'string' ? model.merchant.trim() : ''
  const evidenceMatch = modelMerchant && normalizeKey(text).includes(normalizeKey(modelMerchant))
  const merchant = normalizeMerchant(alias?.name || labelledMerchant || (evidenceMatch ? modelMerchant : ''))
  const sensitiveMerchant = /\d{3,}[-\s]\d{2,}[-\s]\d{3,}/.test(merchant)
  if (!merchant || merchant.length > LIMITS.merchant || sensitiveMerchant) warnings.push('상호를 직접 확인하세요.')
  if (model.amount != null && model.amount !== chosen?.amount) warnings.push('Apple 모델 금액과 OCR 검증 결과가 다릅니다.')
  if (model.date && model.date !== date) warnings.push('Apple 모델 날짜와 OCR 검증 결과가 다릅니다.')
  if (model.type && model.type !== type) warnings.push('Apple 모델 거래 유형과 OCR 검증 결과가 다릅니다.')
  if (!/토스|toss/i.test(text)) warnings.push('토스 거래 상세 화면인지 확인하세요.')
  return { transaction: { type, amount: chosen?.amount ?? null, date, merchant: merchant.length <= LIMITS.merchant && !sensitiveMerchant ? merchant : '', memo: '', account_id: null, receipt_path: null }, warnings }
}

export function categoryFields(type, category, parents = {}) {
  const main = type === 'income' ? '수입' : Object.keys(EXPENSE_CATEGORY_TREE).find(k => EXPENSE_CATEGORY_TREE[k].includes(category)) || parents[category] || null
  return { main_category: main, sub_category: category, category }
}
export function suggestCategory(tx, categories, history, model = {}, settings = {}) {
  const allowed = categories.filter(c => c.kind === tx.type && !(settings.hiddenCategories || []).includes(c.name))
  const names = new Set(allowed.map(c => c.name))
  const key = normalizeKey(normalizeMerchant(tx.merchant))
  const usable = history.filter(t => t.type === tx.type && names.has(t.sub_category || t.category) && t.merchant)
  const exact = key && usable.find(t => normalizeKey(normalizeMerchant(t.merchant)) === key)
  // Only sufficiently long contained names; no fuzzy cross-brand guessing.
  const similar = key.length >= 4 && usable.find(t => {
    const other = normalizeKey(normalizeMerchant(t.merchant))
    return other.length >= 4 && (other.includes(key) || key.includes(other))
  })
  const rule = aliases.find(a => a.match.test(tx.merchant))?.category || inferKnownExpenseCategory('', tx.merchant)?.subCategory
  const selected = exact?.sub_category || exact?.category || similar?.sub_category || similar?.category || (tx.type === 'expense' && names.has(rule) ? rule : null) || (names.has(model?.category) ? model.category : null)
  return { fields: categoryFields(tx.type, selected || null, settings.customCategoryParents), source: exact ? 'history_exact' : similar ? 'history_similar' : selected === rule ? 'rule' : selected ? 'model' : 'none', choices: allowed.map(c => ({ name: c.name, ...categoryFields(tx.type, c.name, settings.customCategoryParents) })) }
}
export function findDuplicate(tx, history) {
  return history.find(t => t.date === tx.date && t.type === tx.type && t.amount === tx.amount && normalizeKey(normalizeMerchant(t.merchant)) === normalizeKey(normalizeMerchant(tx.merchant))) || null
}
export function validateTransaction(tx, categories, settings = {}) {
  if (!tx || !['expense', 'income'].includes(tx.type)) throw new Error('TYPE_INVALID')
  if (!validAmount(tx.amount)) throw new Error('AMOUNT_INVALID')
  if (!validDate(tx.date)) throw new Error('DATE_INVALID')
  if (typeof tx.merchant !== 'string' || !tx.merchant.trim() || tx.merchant.length > LIMITS.merchant) throw new Error('MERCHANT_INVALID')
  if (tx.memo != null && (typeof tx.memo !== 'string' || tx.memo.length > LIMITS.memo)) throw new Error('MEMO_INVALID')
  const category = tx.category || tx.sub_category
  if (!categories.some(c => c.kind === tx.type && c.name === category)) throw new Error('CATEGORY_INVALID')
  return { type: tx.type, amount: tx.amount, date: tx.date, merchant: normalizeMerchant(tx.merchant), memo: tx.memo || '', ...categoryFields(tx.type, category, settings.customCategoryParents), account_id: null, receipt_path: null, is_recurring: false, recurring_id: null }
}
