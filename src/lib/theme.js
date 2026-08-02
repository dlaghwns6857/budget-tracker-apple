// Visual language: a tinted page with white cards floating on it.
//
// Cards carry a shadow and no border — an outline plus a shadow reads as two
// edges. Panels nested inside a card use --bg-tile instead of another shadow,
// so depth never stacks more than one level.
//
// Colour values live in index.html as CSS variables so both themes switch
// together; nothing here hardcodes a hex.

const FONT = "'Pretendard Variable', 'Apple SD Gothic Neo', -apple-system, sans-serif"

export const GUTTER = 16

export const S = {
  root: {
    fontFamily: FONT,
    background: 'var(--bg-page)',
    color: 'var(--text)',
    minHeight: '100vh',
    maxWidth: 520,
    margin: '0 auto',
    padding: '0 0 150px',
    position: 'relative',
    lineHeight: 1.5,
  },

  // ── Chrome ────────────────────────────────────────────────────────
  nav: {
    position: 'fixed',
    bottom: 0,
    left: '50%',
    transform: 'translateX(-50%)',
    width: '100%',
    maxWidth: 520,
    background: 'var(--nav-bg)',
    backdropFilter: 'blur(20px) saturate(180%)',
    borderTop: '1px solid var(--border-soft)',
    display: 'flex',
    gap: 4,
    zIndex: 100,
    padding: '8px 10px calc(env(safe-area-inset-bottom, 8px) + 8px)',
  },
  // The active tab gets a filled pill rather than only a colour change, which
  // is legible at a glance and survives both themes.
  navBtn: (active) => ({
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: 3,
    padding: '8px 4px 6px',
    background: active ? 'var(--accent-soft)' : 'transparent',
    borderRadius: 14,
    border: 'none',
    color: active ? 'var(--accent-strong)' : 'var(--text-muted)',
    fontSize: 10,
    fontWeight: active ? 700 : 500,
    cursor: 'pointer',
    transition: 'background .2s, color .2s',
  }),
  header: {
    padding: `18px ${GUTTER}px 6px`,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  title: { fontSize: 24, fontWeight: 800, letterSpacing: -0.6, color: 'var(--text)' },

  // ── Surfaces ──────────────────────────────────────────────────────
  card: {
    background: 'var(--bg-surface)',
    borderRadius: 'var(--radius-card)',
    padding: 20,
    margin: `12px ${GUTTER}px`,
    boxShadow: 'var(--shadow-card)',
  },
  cardTitle: {
    fontSize: 15,
    color: 'var(--text)',
    fontWeight: 700,
    letterSpacing: -0.2,
    marginBottom: 14,
  },
  cardNote: { fontSize: 12, color: 'var(--text-muted)', fontWeight: 500 },
  // A panel inside a card. Never give this a shadow.
  tile: (tone) => ({
    flex: 1,
    minWidth: 0,
    background: 'var(--bg-tile)',
    borderRadius: 'var(--radius-tile)',
    padding: '12px 14px',
    borderLeft: tone ? `3px solid ${tone}` : undefined,
  }),
  tileLabel: (color) => ({
    fontSize: 12,
    fontWeight: 600,
    color: color || 'var(--text-sub)',
    marginBottom: 4,
  }),
  tileValue: { fontSize: 19, fontWeight: 800, letterSpacing: -0.4, color: 'var(--text)' },

  // ── Segmented control ─────────────────────────────────────────────
  segment: {
    display: 'flex',
    gap: 4,
    background: 'var(--bg-surface)',
    borderRadius: 16,
    padding: 5,
    margin: `10px ${GUTTER}px`,
    boxShadow: 'var(--shadow-card)',
  },
  segmentBtn: (active) => ({
    flex: 1,
    padding: '10px 6px',
    borderRadius: 12,
    border: 'none',
    background: active ? 'var(--accent)' : 'transparent',
    color: active ? '#fff' : 'var(--text-sub)',
    fontSize: 14,
    fontWeight: active ? 700 : 500,
    cursor: 'pointer',
    transition: 'background .2s, color .2s',
  }),

  // Expense/income switch. One shape, used by both the transaction and the
  // recurring sheet, so the two stop drifting apart.
  typeToggle: (active, kind) => ({
    flex: 1,
    padding: '11px 0',
    borderRadius: 12,
    border: 'none',
    fontSize: 15,
    fontWeight: active ? 700 : 500,
    cursor: 'pointer',
    transition: 'background .2s, color .2s',
    background: active
      ? (kind === 'expense' ? 'var(--expense-soft)' : 'var(--income-soft)')
      : 'var(--input-bg)',
    color: active
      ? (kind === 'expense' ? 'var(--expense)' : 'var(--income)')
      : 'var(--text-sub)',
  }),

  // ── Controls ──────────────────────────────────────────────────────
  btn: (bg = 'var(--accent)', color = '#fff') => ({
    background: bg,
    color,
    border: 'none',
    borderRadius: 14,
    padding: '14px 20px',
    fontSize: 15,
    fontWeight: 700,
    cursor: 'pointer',
    width: '100%',
    transition: 'opacity .2s',
  }),
  btnSm: (bg = 'var(--accent-soft)', c = 'var(--accent-strong)') => ({
    background: bg,
    color: c,
    border: 'none',
    borderRadius: 10,
    padding: '7px 14px',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'all .2s',
  }),
  btnGhost: {
    background: 'none',
    border: 'none',
    color: 'var(--text-muted)',
    cursor: 'pointer',
    padding: 4,
    display: 'flex',
    alignItems: 'center',
  },
  // Floating circular control used for the month stepper.
  iconPill: {
    width: 32,
    height: 32,
    borderRadius: 999,
    background: 'var(--bg-surface)',
    boxShadow: 'var(--shadow-card)',
    border: 'none',
    color: 'var(--text-sub)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },

  input: {
    width: '100%',
    padding: '13px 14px',
    background: 'var(--input-bg)',
    border: '1px solid transparent',
    borderRadius: 12,
    color: 'var(--text)',
    fontSize: 15,
    outline: 'none',
    boxSizing: 'border-box',
    transition: 'border-color .2s',
  },
  dateInput: (compact = false) => ({
    width: '100%',
    minWidth: 0,
    maxWidth: '100%',
    height: compact ? 40 : 46,
    padding: compact ? '8px 10px' : '12px 14px',
    background: 'var(--input-bg)',
    border: '1px solid transparent',
    borderRadius: 12,
    color: 'var(--text)',
    fontSize: compact ? 13 : 15,
    lineHeight: 1.2,
    outline: 'none',
    boxSizing: 'border-box',
    appearance: 'none',
    WebkitAppearance: 'none',
    colorScheme: 'light dark',
  }),
  select: {
    width: '100%',
    padding: '13px 14px',
    background: 'var(--input-bg)',
    border: '1px solid transparent',
    borderRadius: 12,
    color: 'var(--text)',
    fontSize: 15,
    outline: 'none',
    boxSizing: 'border-box',
    appearance: 'none',
  },
  label: {
    fontSize: 13,
    color: 'var(--text-sub)',
    fontWeight: 600,
    marginBottom: 7,
    display: 'block',
  },
  tag: (bg) => ({
    display: 'inline-block',
    padding: '3px 10px',
    borderRadius: 8,
    fontSize: 12,
    fontWeight: 600,
    background: bg || 'var(--accent-soft)',
    color: 'var(--text)',
  }),
  divider: { height: 1, background: 'var(--border-soft)', margin: '12px 0' },

  // ── Rows ──────────────────────────────────────────────────────────
  // Transactions read as separate cards rather than a divider-separated list.
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '12px 12px',
    background: 'var(--bg-tile)',
    borderRadius: 'var(--radius-tile)',
    marginBottom: 8,
  },
  rowIcon: (bg) => ({
    width: 34,
    height: 34,
    borderRadius: 12,
    background: bg || 'var(--accent-soft)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  }),

  // ── Overlays ──────────────────────────────────────────────────────
  modalOverlay: {
    position: 'fixed',
    inset: 0,
    background: 'var(--overlay-bg)',
    backdropFilter: 'blur(8px)',
    zIndex: 200,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  // Sticky so a long form does not scroll its own title away.
  modalHeader: {
    position: 'sticky',
    top: 0,
    zIndex: 1,
    background: 'var(--bg-surface)',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    paddingBottom: 16,
  },
  modalContent: {
    background: 'var(--bg-surface)',
    borderRadius: '24px 24px 0 0',
    width: '100%',
    maxWidth: 520,
    maxHeight: '88vh',
    overflowY: 'auto',
    overscrollBehavior: 'contain',
    WebkitOverflowScrolling: 'touch',
    padding: '12px 20px 40px',
  },
  empty: { textAlign: 'center', padding: '32px 20px', color: 'var(--text-muted)', fontSize: 14 },
}

/** Muted ramp for donut slices and category bars, darkest share first. */
export const RAMP = [
  'var(--ramp-1)',
  'var(--ramp-2)',
  'var(--ramp-3)',
  'var(--ramp-4)',
  'var(--ramp-5)',
]

export const rampColor = (index) => RAMP[Math.min(index, RAMP.length - 1)]

/** ₩12,345 — the reference apps lead with the symbol rather than trailing 원. */
export const won = (n) => `₩${Number(n || 0).toLocaleString('ko-KR')}`

/**
 * 12,345 — no symbol.
 *
 * A calendar cell is a seventh of the screen. "−₩127,650" does not fit, and
 * wrapping split the sign onto its own line above the number. The reference
 * apps drop the symbol in the grid for the same reason: the column is already
 * labelled as money by everything around it.
 */
export const wonPlain = (n) => Number(n || 0).toLocaleString('ko-KR')

export default S
