import { useState } from 'react'
import { S } from '../lib/theme.js'
import {
  CATEGORY_COLOR_PALETTE,
  DEFAULT_EXPENSE_CATEGORIES,
  DEFAULT_INCOME_CATEGORIES,
  EXPENSE_CATEGORY_TREE,
  EXPENSE_MAIN_CATEGORIES,
  getCategoryColor,
} from '../lib/categories.js'
import { isHidden, parentOf, unassignedCustom } from '../lib/categoryVisibility.js'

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

function EyeOff() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19m-6.72-1.07a3 3 0 11-4.24-4.24M1 1l22 22" />
    </svg>
  )
}

function Eye() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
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

// The swatch was already the thing your eye goes to for a category, so it is
// also where you change it — rather than a separate control saying "colour".
function ColorPicker({ current, onPick, onClose }) {
  return (
    <div
      style={{
        display: 'flex', flexWrap: 'wrap', gap: 8,
        padding: '10px 2px 12px 19px',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {CATEGORY_COLOR_PALETTE.map((color) => (
        <button
          key={color}
          onClick={() => { onPick(color); onClose() }}
          aria-label={`색상 ${color}`}
          style={{
            width: 26, height: 26, borderRadius: 999, background: color,
            border: color === current ? '3px solid var(--text)' : '2px solid var(--border-soft)',
            cursor: 'pointer', padding: 0,
          }}
        />
      ))}
    </div>
  )
}

function Group({ name, items, colors, open, onToggle, onDelete, onToggleHidden, onReparent, onSetColor, mains }) {
  const [editingColor, setEditingColor] = useState(null)
  if (!items.length) return null
  const shownCount = items.filter((item) => !item.hidden).length
  const hiddenCount = items.length - shownCount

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
        <span style={{ fontSize: 13, color: 'var(--text-muted)' }}>
          {shownCount}{hiddenCount > 0 && ` · ${hiddenCount} 숨김`}
        </span>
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
                opacity: item.hidden ? 0.45 : 1,
              }}
            >
              <button
                onClick={() => setEditingColor((prev) => (prev === item.name ? null : item.name))}
                aria-label={`${item.name} 색상 바꾸기`}
                style={{
                  background: 'none', border: 'none', padding: 4, margin: -4,
                  cursor: 'pointer', display: 'flex', alignItems: 'center', flexShrink: 0,
                }}
              >
                <Dot color={getCategoryColor(item.name, colors)} size={9} />
              </button>
              <span style={{
                flex: 1, minWidth: 0, fontSize: 14, color: 'var(--text-sub)',
                textDecoration: item.hidden ? 'line-through' : 'none',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
              }}>
                {item.name}
              </span>

              {/* Custom categories can be filed under a main category; without
                  this they would sit in 직접 추가 for ever. */}
              {item.removable && onReparent && (
                <select
                  value={item.parent || ''}
                  onChange={(e) => onReparent(item.name, e.target.value)}
                  style={{
                    fontSize: 12, padding: '4px 8px', borderRadius: 999,
                    border: '1px solid var(--border-soft)', background: 'var(--bg-surface)',
                    color: 'var(--text-sub)', maxWidth: 104, flexShrink: 0, cursor: 'pointer',
                  }}
                >
                  <option value="" style={{ color: '#000' }}>분류 없음</option>
                  {mains.map((main) => (
                    <option key={main} value={main} style={{ color: '#000' }}>{main}</option>
                  ))}
                </select>
              )}

              <button
                onClick={() => onToggleHidden(item.name)}
                style={{ ...S.btnGhost, padding: 4 }}
                aria-label={item.hidden ? `${item.name} 보이기` : `${item.name} 숨기기`}
                title={item.hidden ? '다시 보이기' : '입력할 때 안 보이게 숨기기'}
              >
                {item.hidden ? <EyeOff /> : <Eye />}
              </button>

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
          {editingColor && (
            <ColorPicker
              current={getCategoryColor(editingColor, colors)}
              onPick={(color) => onSetColor(
                items.find((i) => i.name === editingColor)?.kind || 'expense',
                editingColor,
                color,
              )}
              onClose={() => setEditingColor(null)}
            />
          )}
        </div>
      )}
    </div>
  )
}

export default function CategoryManager({
  expCats, incCats, colors, settings, onDelete, onToggleHidden, onReparent, onSetColor,
}) {
  // One open at a time keeps the list short enough to stay oriented in.
  const [openGroup, setOpenGroup] = useState(null)
  const toggle = (name) => setOpenGroup((prev) => (prev === name ? null : name))

  const hidden = settings?.hiddenCategories || []
  const parents = settings?.customCategoryParents || {}
  const customNames = expCats.filter((c) => !DEFAULT_EXPENSE_CATEGORIES.includes(c))

  const decorate = (name, kind, removable) => ({
    name,
    kind,
    removable,
    hidden: isHidden(name, hidden),
    parent: parentOf(name, parents),
  })

  // Hidden rows sink to the bottom of their group so the ones in use stay first.
  const byHidden = (a, b) => Number(a.hidden) - Number(b.hidden)

  const expenseGroups = EXPENSE_MAIN_CATEGORIES.map((main) => ({
    name: main,
    items: [
      ...EXPENSE_CATEGORY_TREE[main]
        .filter((sub) => expCats.includes(sub))
        .map((sub) => decorate(sub, 'expense', false)),
      ...customNames
        .filter((c) => parentOf(c, parents) === main)
        .map((c) => decorate(c, 'expense', true)),
    ].sort(byHidden),
  }))

  const orphans = unassignedCustom(customNames, parents)
    .map((c) => decorate(c, 'expense', true))
    .sort(byHidden)

  const incomeItems = incCats
    .map((c) => decorate(c, 'income', !DEFAULT_INCOME_CATEGORIES.includes(c)))
    .sort(byHidden)

  const expenseCount = expenseGroups.reduce((sum, g) => sum + g.items.length, 0) + orphans.length
  const hiddenCount = [...expenseGroups.flatMap((g) => g.items), ...orphans, ...incomeItems]
    .filter((item) => item.hidden).length

  const shared = { colors, onDelete, onToggleHidden, onReparent, onSetColor, mains: EXPENSE_MAIN_CATEGORIES }

  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--text-muted)', lineHeight: 1.5, marginBottom: 10 }}>
        숨긴 카테고리는 입력할 때 안 나오지만, 이미 기록된 내역은 그대로 남아요.
        {hiddenCount > 0 && ` 지금 ${hiddenCount}개 숨김.`}
      </div>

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
          open={openGroup === group.name}
          onToggle={() => toggle(group.name)}
          {...shared}
        />
      ))}
      <Group
        name={CUSTOM_GROUP}
        items={orphans}
        open={openGroup === CUSTOM_GROUP}
        onToggle={() => toggle(CUSTOM_GROUP)}
        {...shared}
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
        open={openGroup === INCOME_GROUP}
        onToggle={() => toggle(INCOME_GROUP)}
        {...shared}
        onReparent={null}
      />
    </div>
  )
}
