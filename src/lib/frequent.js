// What you buy again and again.
//
// Quick entry already made logging a coffee one line of typing; this makes it a
// tap. The candidates come from what has actually been recorded, so the list
// reflects one person's habits rather than a guess at them.

const normalize = (memo) => String(memo || '').trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * Most-repeated memo+amount pairs, most frequent first.
 *
 * Recurring rows are excluded: they are already posted automatically, so
 * offering to add another is offering to double-count. Ties break towards the
 * more recent, which is what makes a changed lunch price surface over the old
 * one once it has been used as often.
 */
export function frequentEntries(transactions = [], { limit = 5, minCount = 2 } = {}) {
  const groups = new Map()

  transactions.forEach((tx) => {
    if (tx.isRecurring) return
    const memo = String(tx.memo || '').trim()
    if (!memo) return
    const amount = Number(tx.amount) || 0
    if (amount <= 0) return

    const key = `${normalize(memo)}|${amount}`
    const found = groups.get(key)
    if (found) {
      found.count += 1
      if (tx.date > found.lastUsed) {
        found.lastUsed = tx.date
        found.memo = memo
      }
      return
    }
    groups.set(key, {
      key,
      memo,
      amount,
      type: tx.type || 'expense',
      subCategory: tx.subCategory || tx.category || '',
      count: 1,
      lastUsed: tx.date || '',
    })
  })

  return [...groups.values()]
    .filter((entry) => entry.count >= minCount)
    .sort((a, b) => b.count - a.count || b.lastUsed.localeCompare(a.lastUsed))
    .slice(0, limit)
}

/** The quick-entry line this shortcut stands for. */
export const toQuickLine = (entry) => `${entry.memo} ${entry.amount}`
