import { useState } from 'react'
import { S } from '../lib/theme.js'
import {
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  EXPENSE_CATEGORY_TREE,
  EXPENSE_MAIN_CATEGORIES,
  getCategoryColor,
} from '../lib/categories.js'

// Sixty-five categories laid out flat had no structure to scan and no way to
// tell the five you can act on from the sixty you cannot. Collapsed by main
// category it is twelve rows, and the ones you added yourself get their own
// group instead of being buried among the defaults.
//
// Colour is a dot here rather than a filled chip: in a transaction row the
// colour identifies the category at a glance, but sixty-five tinted blocks in a
// settings list is just noise.

const CUSTOM_GROUP = '직접 추가'
const INCOME_GROUP = '수입'

function Chevron({ open }) {
  return (
    <svg
      width="16" height="16" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"
      style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .18s', flexShrink: 0 }}
    >
      <path d="M6 9l6 6 6-6" />
    </svg>
  )
}

function Dot({ color, size = 9 }) {
  return (
    <span style={{
      width: size, height: size, borderRadius: 999,
      background: color, flexShrink: 0, display: 'inline-block',
    }} />
  )
}

function Group({ name, items, colors, open, onToggle, onDelete }) {
  if (!items.length) return null
  return (
    <div style={{ borderBottom: '1px solid var(--border-soft)' }}>
      <button
        onClick={onToggle}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 10,
          padding: '13px 2px', background: 'none', border: 'none',
          color: 'var(--text)', cursor: 'pointer', textAlign: 'left',
        }}
      >
        <Dot color={getCategoryColor(name, colors)} />
        <span style={{ flex: 1, fontSize: 14, fontWeight: 600 }}>{name}</span>
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>{items.length}</span>
        <span style={{ color: 'var(--text-muted)', display: 'flex' }}><Chevron open={open} /></span>
      </button>

      {open && (
        <div style={{ paddingBottom: 10 }}>
          {items.map((item) => (
            <div
              key={item.name}
              style={{
                display: 'flex', alignItems: 'center', gap: 9,
                padding: '9px 2px 9px 19px',
              }}
            >
              <Dot color={getCategoryColor(item.name, colors)} size={7} />
              <span style={{ flex: 1, fontSize: 14, color: 'var(--text-sub)' }}>{item.name}</span>
              {/* Only the removable ones carry a marker. Labelling the sixty
                  defaults "기본" put a word on every row to say the unremarkable
                  thing, which is the noise this screen was trying to lose. */}
              {item.removable && (
                <button
                  onClick={() => onDelete(item.kind, item.name)}
                  style={{ ...S.btnGhost, padding: 4 }}
                  aria-label={`${item.name} 삭제`}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                    <path d="M18 6L6 18M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function CategoryManager({ expCats, incCats, colors, onDelete }) {
  // One open at a time keeps the list short enough to stay oriented in.
  const [openGroup, setOpenGroup] = useState(null)
  const toggle = (name) => setOpenGroup((prev) => (prev === name ? null : name))

  const expenseGroups = EXPENSE_MAIN_CATEGORIES.map((main) => ({
    name: main,
    items: EXPENSE_CATEGORY_TREE[main]
      .filter((sub) => expCats.includes(sub))
      .map((sub) => ({ name: sub, kind: 'expense', removable: false })),
  }))

  const customExpense = expCats
    .filter((c) => !DEFAULT_EXPENSE_CATEGORIES.includes(c))
    .map((c) => ({ name: c, kind: 'expense', removable: true }))

  const incomeItems = incCats.map((c) => ({
    name: c,
    kind: 'income',
    removable: !DEFAULT_INCOME_CATEGORIES.includes(c),
  }))

  const expenseCount = expenseGroups.reduce((sum, g) => sum + g.items.length, 0) + customExpense.length

  return (
    <div>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
        marginTop: 4, marginBottom: 2,
      }}>
        <span style={{ fontSize: 13, color: 'var(--text-sub)', fontWeight: 600 }}>지출</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{expenseCount}개</span>
      </div>
      {expenseGroups.map((group) => (
        <Group
          key={group.name}
          name={group.name}
          items={group.items}
          colors={colors}
          open={openGroup === group.name}
          onToggle={() => toggle(group.name)}
          onDelete={onDelete}
        />
      ))}
      <Group
        name={CUSTOM_GROUP}
        items={customExpense}
        colors={colors}
        open={openGroup === CUSTOM_GROUP}
        onToggle={() => toggle(CUSTOM_GROUP)}
        onDelete={onDelete}
      />

      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'baseline',
        marginTop: 18, marginBottom: 2,
      }}>
        <span style={{ fontSize: 13, color: 'var(--text-sub)', fontWeight: 600 }}>수입</span>
        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>{incomeItems.length}개</span>
      </div>
      <Group
        name={INCOME_GROUP}
        items={incomeItems}
        colors={colors}
        open={openGroup === INCOME_GROUP}
        onToggle={() => toggle(INCOME_GROUP)}
        onDelete={onDelete}
      />
    </div>
  )
}
