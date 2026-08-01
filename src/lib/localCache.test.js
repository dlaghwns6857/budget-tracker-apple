import assert from 'node:assert/strict'
import { beforeEach } from 'vitest'
import { clearOutbox, dequeue, enqueue, outboxSize, readCache, readOutbox, writeCache } from './localCache.js'

beforeEach(() => {
  window.localStorage.clear()
  clearOutbox()
})

describe('cache', () => {
  it('round-trips a value', () => {
    writeCache('transactions', [{ id: 'a' }])
    assert.deepEqual(readCache('transactions', []), [{ id: 'a' }])
  })

  it('returns the fallback for missing and corrupt entries', () => {
    assert.deepEqual(readCache('nothing', []), [])
    window.localStorage.setItem('cache:broken', '{not json')
    assert.deepEqual(readCache('broken', 'fallback'), 'fallback')
  })
})

describe('outbox', () => {
  const op = (id, kind = 'upsert') => ({ table: 'transactions', id, kind, payload: { id } })

  it('queues one entry per row', () => {
    enqueue(op('a'))
    enqueue(op('b'))
    assert.equal(outboxSize(), 2)
  })

  it('supersedes an earlier queued write to the same row', () => {
    // Editing the same transaction twice while offline must not replay the
    // stale value after the newer one.
    enqueue({ ...op('a'), payload: { id: 'a', amount: 1000 } })
    enqueue({ ...op('a'), payload: { id: 'a', amount: 2000 } })
    assert.equal(outboxSize(), 1)
    assert.equal(readOutbox()[0].payload.amount, 2000)
  })

  it('lets a delete replace a pending upsert for the same row', () => {
    enqueue(op('a', 'upsert'))
    enqueue(op('a', 'delete'))
    assert.equal(outboxSize(), 1)
    assert.equal(readOutbox()[0].kind, 'delete')
  })

  it('removes an entry once it lands', () => {
    enqueue(op('a'))
    dequeue({ table: 'transactions', id: 'a', kind: 'upsert' })
    assert.equal(outboxSize(), 0)
  })
})
