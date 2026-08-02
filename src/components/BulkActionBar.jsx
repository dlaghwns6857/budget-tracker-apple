import { useState } from 'react'
import { S } from '../lib/theme.js'
import { EXPENSE_MAIN_CATEGORIES } from '../lib/categories.js'

// Sits above the nav while rows are selected. Importing a card statement files
// dozens of rows by keyword, and a handful always land in the wrong place;
// fixing those one modal at a time is the reason people give up on the import.

export default function BulkActionBar({
  count,
  subCategoriesFor,
  onApplyCategory,
  onDelete,
  onCancel,
  busy,
}) {
  const [main, setMain] = useState(EXPENSE_MAIN_CATEGORIES[0])
  const [sub, setSub] = useState('')

  const subs = subCategoriesFor(main)

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 'calc(env(safe-area-inset-bottom, 8px) + 62px)',
        left: '50%',
        transform: 'translateX(-50%)',
        width: '100%',
        maxWidth: 520,
        padding: '0 16px',
        zIndex: 120,
      }}
    >
      <div
        style={{
          background: 'var(--bg-surface)',
          borderRadius: 'var(--radius-card)',
          boxShadow: 'var(--shadow-float)',
          padding: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
          <span style={{ fontSize: 14, fontWeight: 700, flex: 1 }}>{count}건 선택됨</span>
          <button onClick={onCancel} style={{ ...S.btnSm('var(--input-bg)', 'var(--text-sub)') }}>
            취소
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 8 }}>
          <select
            style={{ ...S.select, fontSize: 13, padding: '10px 12px' }}
            value={main}
            onChange={(e) => {
              setMain(e.target.value)
              setSub('')
            }}
          >
            {EXPENSE_MAIN_CATEGORIES.map((c) => (
              <option key={c} value={c} style={{ color: '#000' }}>{c}</option>
            ))}
          </select>
          <select
            style={{ ...S.select, fontSize: 13, padding: '10px 12px' }}
            value={sub}
            onChange={(e) => setSub(e.target.value)}
          >
            <option value="" style={{ color: '#000' }}>카테고리 선택</option>
            {subs.map((c) => (
              <option key={c} value={c} style={{ color: '#000' }}>{c}</option>
            ))}
          </select>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 8 }}>
          <button
            onClick={() => onApplyCategory(main, sub)}
            disabled={!sub || busy}
            style={{
              ...S.btn(),
              padding: '12px 16px',
              opacity: !sub || busy ? 0.5 : 1,
              cursor: !sub ? 'not-allowed' : 'pointer',
            }}
          >
            {busy ? '적용 중...' : '카테고리 변경'}
          </button>
          <button
            onClick={onDelete}
            disabled={busy}
            style={{
              ...S.btn('rgba(226,86,77,0.12)', 'var(--expense)'),
              padding: '12px 16px',
              opacity: busy ? 0.5 : 1,
            }}
          >
            삭제
          </button>
        </div>
      </div>
    </div>
  )
}
