// A small arithmetic evaluator for the amount field.
//
// This used to be `Function("return (" + expr + ")")` behind a character
// whitelist. The whitelist did hold, but building a function out of user text
// to add two numbers is a habit worth not having — and a real parser gives
// better answers for malformed input than a thrown SyntaxError.

const isDigit = (char) => char >= '0' && char <= '9'

/** Recursive-descent over + - * / and parentheses. Returns null if invalid. */
export function evaluateAmountExpression(expr) {
  const src = String(expr || '').replace(/[,\s]/g, '')
  if (!src || !/^[0-9+\-*/().]+$/.test(src)) return null

  let pos = 0
  const peek = () => src[pos]

  function parseNumber() {
    const start = pos
    while (pos < src.length && (isDigit(peek()) || peek() === '.')) pos += 1
    if (pos === start) return NaN
    return Number(src.slice(start, pos))
  }

  function parseFactor() {
    if (peek() === '+') {
      pos += 1
      return parseFactor()
    }
    if (peek() === '-') {
      pos += 1
      return -parseFactor()
    }
    if (peek() === '(') {
      pos += 1
      const value = parseExpression()
      if (peek() !== ')') return NaN
      pos += 1
      return value
    }
    return parseNumber()
  }

  function parseTerm() {
    let value = parseFactor()
    while (peek() === '*' || peek() === '/') {
      const op = peek()
      pos += 1
      const right = parseFactor()
      value = op === '*' ? value * right : value / right
    }
    return value
  }

  function parseExpression() {
    let value = parseTerm()
    while (peek() === '+' || peek() === '-') {
      const op = peek()
      pos += 1
      const right = parseTerm()
      value = op === '+' ? value + right : value - right
    }
    return value
  }

  const result = parseExpression()
  // Trailing junk means the expression was malformed, e.g. "1)2".
  if (pos !== src.length) return null
  return Number.isFinite(result) && result > 0 ? Math.round(result) : null
}
