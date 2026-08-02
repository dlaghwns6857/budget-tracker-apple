import assert from 'node:assert/strict'
import { MAX_EDGE, isAcceptedType, receiptPath, scaledSize } from './receiptImage.js'

describe('scaledSize', () => {
  it('caps the longest edge and keeps the ratio', () => {
    assert.deepEqual(scaledSize(4032, 3024), { width: 1600, height: 1200 })
  })

  it('works when the photo is portrait', () => {
    assert.deepEqual(scaledSize(3024, 4032), { width: 1200, height: 1600 })
  })

  it('never enlarges a small image', () => {
    // Re-encoding a thumbnail up to 1600px would cost bytes and add nothing.
    assert.deepEqual(scaledSize(800, 600), { width: 800, height: 600 })
    assert.deepEqual(scaledSize(MAX_EDGE, 900), { width: MAX_EDGE, height: 900 })
  })

  it('survives a zero dimension rather than dividing by it', () => {
    assert.deepEqual(scaledSize(0, 0), { width: 0, height: 0 })
  })

  it('honours a custom cap', () => {
    assert.deepEqual(scaledSize(2000, 1000, 500), { width: 500, height: 250 })
  })
})

describe('receiptPath', () => {
  it('puts the owner first, which is what the storage policy checks', () => {
    assert.equal(receiptPath('user-1', 'tx-9'), 'user-1/tx-9.jpg')
  })

  it('accepts another extension', () => {
    assert.equal(receiptPath('user-1', 'tx-9', 'png'), 'user-1/tx-9.png')
  })

  it('gives each transaction its own object', () => {
    assert.notEqual(receiptPath('u', 'a'), receiptPath('u', 'b'))
  })

  it('separates two users holding the same transaction id', () => {
    assert.notEqual(receiptPath('u1', 'a'), receiptPath('u2', 'a'))
  })
})

describe('isAcceptedType', () => {
  it('takes what a phone camera produces, including HEIC', () => {
    assert.equal(isAcceptedType('image/jpeg'), true)
    assert.equal(isAcceptedType('image/heic'), true)
    assert.equal(isAcceptedType('IMAGE/PNG'), true)
  })

  it('refuses anything that is not an image', () => {
    assert.equal(isAcceptedType('application/pdf'), false)
    assert.equal(isAcceptedType(''), false)
    assert.equal(isAcceptedType(undefined), false)
  })
})
