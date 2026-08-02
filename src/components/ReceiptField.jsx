import { useEffect, useRef, useState } from 'react'
import { S } from '../lib/theme.js'
import { ACCEPTED_TYPES, isAcceptedType } from '../lib/receiptImage.js'

// Attaching only makes sense once the transaction exists — the image is stored
// under its id — so this appears when editing, not when adding.

export default function ReceiptField({ receiptPath, onAttach, onRemove, getUrl }) {
  const [url, setUrl] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [expanded, setExpanded] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    // Resolving to null in the callback keeps the clearing out of the effect
    // body, where a synchronous setState would cascade a render.
    Promise.resolve(receiptPath ? getUrl(receiptPath) : null).then((signed) => {
      if (!cancelled) setUrl(signed)
    })
    return () => {
      cancelled = true
    }
  }, [receiptPath, getUrl])

  const pick = async (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return

    if (!isAcceptedType(file.type)) {
      setError('사진 파일만 붙일 수 있어요.')
      return
    }
    setError('')
    setBusy(true)
    try {
      const ok = await onAttach(file)
      if (!ok) setError('올리지 못했어요. 잠시 후 다시 해주세요.')
    } finally {
      setBusy(false)
    }
  }

  const drop = async () => {
    if (!window.confirm('영수증 사진을 지울까요?')) return
    setBusy(true)
    try {
      await onRemove()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ marginBottom: 18 }}>
      <label style={S.label}>영수증</label>

      {receiptPath ? (
        <div style={{ ...S.row, alignItems: 'center' }}>
          {url ? (
            <button
              onClick={() => setExpanded(true)}
              style={{ border: 'none', padding: 0, background: 'none', cursor: 'zoom-in', flexShrink: 0 }}
              aria-label="영수증 크게 보기"
            >
              <img
                src={url}
                alt="영수증"
                style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 10, display: 'block' }}
              />
            </button>
          ) : (
            <div style={{ ...S.rowIcon(), width: 56, height: 56 }}>
              <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>...</span>
            </div>
          )}
          <div style={{ flex: 1, minWidth: 0, fontSize: 13, color: 'var(--text-sub)' }}>
            사진이 붙어 있어요
            <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
              눌러서 크게 볼 수 있어요
            </div>
          </div>
          <button onClick={drop} disabled={busy} style={S.btnSm('var(--bg-surface)', 'var(--expense)')}>
            삭제
          </button>
        </div>
      ) : (
        <button
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          style={{ ...S.btn('var(--bg-tile)', 'var(--text)'), opacity: busy ? 0.6 : 1 }}
        >
          {busy ? '올리는 중...' : '사진 붙이기'}
        </button>
      )}

      {error && (
        <div style={{ fontSize: 12, color: 'var(--expense)', marginTop: 6 }}>{error}</div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_TYPES.join(',')}
        capture="environment"
        onChange={pick}
        style={{ display: 'none' }}
      />

      {expanded && url && (
        <div
          onClick={() => setExpanded(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 400, background: 'rgba(0,0,0,0.9)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
            cursor: 'zoom-out',
          }}
        >
          <img
            src={url}
            alt="영수증"
            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', borderRadius: 8 }}
          />
        </div>
      )}
    </div>
  )
}
