import assert from 'node:assert/strict'
import { evaluateAmountExpression } from './calculator.js'

describe('evaluateAmountExpression', () => {
  it('adds and multiplies with the usual precedence', () => {
    assert.equal(evaluateAmountExpression('11500+3000'), 14500)
    assert.equal(evaluateAmountExpression('2+3*4'), 14)
    assert.equal(evaluateAmountExpression('(2+3)*4'), 20)
  })

  it('ignores commas and whitespace the user pastes in', () => {
    assert.equal(evaluateAmountExpression('12,000 + 3,500'), 15500)
  })

  it('rounds to whole won', () => {
    assert.equal(evaluateAmountExpression('10000/3'), 3333)
  })

  it('rejects anything that is not a positive amount', () => {
    assert.equal(evaluateAmountExpression('0'), null)
    assert.equal(evaluateAmountExpression('5-10'), null)
    assert.equal(evaluateAmountExpression(''), null)
  })

  it('rejects malformed expressions instead of throwing', () => {
    assert.equal(evaluateAmountExpression('1)2'), null)
    assert.equal(evaluateAmountExpression('(1+2'), null)
    assert.equal(evaluateAmountExpression('++'), null)
  })

  it('refuses anything outside the arithmetic character set', () => {
    // The old implementation built a Function out of this string.
    assert.equal(evaluateAmountExpression('process.exit(1)'), null)
    assert.equal(evaluateAmountExpression('alert`x`'), null)
  })
})
