// Offline cache and write outbox.
//
// The old design treated localStorage as a second source of truth and pushed
// whole arrays back to the server, which is how one device could delete rows
// another device had just written. Here localStorage is only ever a cache of
// what the server last said, plus a queue of writes that have not landed yet.
// Nothing is ever reconstructed from the cache and sent back as authoritative.

const CACHE_PREFIX = 'cache:'
const OUTBOX_KEY = 'outbox:v1'

const hasWindow = () => typeof window !== 'undefined'

export function readCache(key, fallback) {
  if (!hasWindow()) return fallback
  const raw = window.localStorage.getItem(CACHE_PREFIX + key)
  if (raw == null) return fallback
  try {
    return JSON.parse(raw)
  } catch {
    return fallback
  }
}

export function writeCache(key, value) {
  if (!hasWindow()) return
  try {
    window.localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(value))
  } catch (error) {
    // A full quota must not break the in-memory app.
    console.warn(`Could not cache ${key}.`, error)
  }
}

export function readOutbox() {
  if (!hasWindow()) return []
  try {
    return JSON.parse(window.localStorage.getItem(OUTBOX_KEY) || '[]')
  } catch {
    return []
  }
}

function writeOutbox(entries) {
  if (!hasWindow()) return
  try {
    window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(entries))
  } catch (error) {
    console.warn('Could not persist the outbox.', error)
  }
}

/** Record a write that could not reach the server so it can be retried. */
export function enqueue(op) {
  const entries = readOutbox()
  // A later write to the same row supersedes an earlier queued one; without
  // this an edit-then-edit-again while offline would replay the stale value.
  const deduped = entries.filter(
    (entry) => !(entry.table === op.table && entry.id === op.id),
  )
  deduped.push({ ...op, queuedAt: new Date().toISOString() })
  writeOutbox(deduped)
}

export function dequeue(op) {
  writeOutbox(
    readOutbox().filter(
      (entry) => !(entry.table === op.table && entry.id === op.id && entry.kind === op.kind),
    ),
  )
}

export function clearOutbox() {
  writeOutbox([])
}

export const outboxSize = () => readOutbox().length
