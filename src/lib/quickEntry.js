import { inferExpenseCategory, DEFAULT_INCOME_CATEGORIES } from './categories.js'

// One transaction per line, written the way you would say it:
//
//   점심 12000
//   어제 스타벅스 4,500원
//   8/1 월세 62만
//   월급 3200000
//
// The hard part — deciding that "스타벅스" is 카페·간식 — is already solved by
// the category rules the CSV importer uses. This module only pulls the date,
// the amount and the leftover text out of a line and hands them over.

const INCOME_HINTS = [
  '월급', '급여', '상여', '보너스', '용돈', '수입', '입금', '환급', '정산', '이자수익', '판매',
]

// 12000 / 12,000 / 1만 / 1.5만 / 3천 / 62만원
const AMOUNT_PATTERN = /(\d[\d,]*(?:\.\d+)?)\s*(만|천)?\s*원?/g

const RELATIVE_DAYS = { 그저께: -2, 그제: -2, 어제: -1, 오늘: 0, 내일: 1, 모레: 2 }

const addDays = (dateStr, delta) => {
  const [y, m, d] = dateStr.split('-').map(Number)
  const next = new Date(y, m - 1, d + delta)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-${String(next.getDate()).padStart(2, '0')}`
}

/** Pull a leading date token off the line. Returns [date, rest]. */
function takeDate(line, todayStr) {
  const relative = Object.keys(RELATIVE_DAYS).find((word) => line.startsWith(word))
  if (relative) {
    return [addDays(todayStr, RELATIVE_DAYS[relative]), line.slice(relative.length).trim()]
  }

  // 8/1, 8-1, 8.1, 08/01
  const slash = line.match(/^(\d{1,2})[/.-](\d{1,2})\s+/)
  if (slash) {
    const year = todayStr.slice(0, 4)
    return [
      `${year}-${String(Number(slash[1])).padStart(2, '0')}-${String(Number(slash[2])).padStart(2, '0')}`,
      line.slice(slash[0].length).trim(),
    ]
  }

  // 8월 1일
  const korean = line.match(/^(\d{1,2})월\s*(\d{1,2})일\s*/)
  if (korean) {
    const year = todayStr.slice(0, 4)
    return [
      `${year}-${String(Number(korean[1])).padStart(2, '0')}-${String(Number(korean[2])).padStart(2, '0')}`,
      line.slice(korean[0].length).trim(),
    ]
  }

  return [todayStr, line]
}

/**
 * Take the amount from a line and return it with the text either side removed.
 * The last number wins: "점심 2인 12000" should cost 12,000, not 2.
 */
function takeAmount(text) {
  const matches = [...text.matchAll(AMOUNT_PATTERN)].filter((m) => m[1] !== '')
  if (!matches.length) return [null, text]

  const chosen = matches[matches.length - 1]
  const digits = Number(chosen[1].replace(/,/g, ''))
  if (!Number.isFinite(digits)) return [null, text]

  const unit = chosen[2]
  const amount = Math.round(digits * (unit === '만' ? 10000 : unit === '천' ? 1000 : 1))
  const rest = (text.slice(0, chosen.index) + text.slice(chosen.index + chosen[0].length))
    .replace(/\s+/g, ' ')
    .trim()
  return [amount, rest]
}

const looksLikeIncome = (text) =>
  INCOME_HINTS.some((hint) => text.includes(hint))

// Income has no keyword table the way expenses do, so a line used to be filed
// under whatever word was typed: "보너스 50만" invented a 보너스 category that
// existed nowhere else. The memo is free text; the category has to come from
// the categories that actually exist.
function resolveIncomeCategory(memo, incomeCategories) {
  const known = incomeCategories.length ? incomeCategories : DEFAULT_INCOME_CATEGORIES
  const text = memo.toLowerCase()
  const match =
    known.find((name) => text === name.toLowerCase()) ||
    known.find((name) => text.includes(name.toLowerCase()))
  return match || '기타수입'
}

/**
 * Parse free text into transaction drafts, one per non-empty line.
 * Lines without a usable amount are returned with `valid: false` so the caller
 * can show them as skipped rather than dropping them silently.
 */
export function parseQuickEntry(text, { today, makeId, incomeCategories = [] } = {}) {
  const todayStr = today || new Date().toISOString().slice(0, 10)
  const nextId = makeId || ((index) => `quick-${index}`)

  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, index) => {
      const explicitIncome = line.startsWith('+')
      const explicitExpense = line.startsWith('-')
      const body = explicitIncome || explicitExpense ? line.slice(1).trim() : line

      const [date, afterDate] = takeDate(body, todayStr)
      const [amount, memoRaw] = takeAmount(afterDate)
      const memo = memoRaw.replace(/^[·,\-\s]+|[·,\-\s]+$/g, '')

      if (!amount || amount <= 0) {
        return { id: nextId(index), raw: line, valid: false, reason: '금액을 못 찾았어요' }
      }
      if (!memo) {
        return { id: nextId(index), raw: line, valid: false, reason: '내용을 적어주세요' }
      }

      const type = explicitIncome || (!explicitExpense && looksLikeIncome(memo)) ? 'income' : 'expense'
      const fields =
        type === 'income'
          ? (() => {
              const category = resolveIncomeCategory(memo, incomeCategories)
              return { mainCategory: '수입', subCategory: category, category }
            })()
          : (() => {
              const inferred = inferExpenseCategory('', memo)
              return {
                mainCategory: inferred.mainCategory,
                subCategory: inferred.subCategory,
                category: inferred.subCategory,
              }
            })()

      return {
        id: nextId(index),
        raw: line,
        valid: true,
        type,
        amount,
        date,
        memo,
        ...fields,
        isRecurring: false,
      }
    })
}

export const countValid = (items) => items.filter((item) => item.valid).length
