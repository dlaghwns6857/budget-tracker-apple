// iPhone 16 is 393pt wide in portrait. A landscape phone can be wider than an
// iPad split view, so width alone is not enough: the shorter side has to be
// tablet-sized too. That keeps a rotated iPhone on the phone layout.
export const TABLET_MIN_WIDTH = 744
export const TABLET_MIN_HEIGHT = 640
export const WIDE_MIN_WIDTH = 980

export const TABLET_QUERY = `(min-width: ${TABLET_MIN_WIDTH}px) and (min-height: ${TABLET_MIN_HEIGHT}px)`
export const WIDE_QUERY = `(min-width: ${WIDE_MIN_WIDTH}px) and (min-height: ${TABLET_MIN_HEIGHT}px)`

export function readFormFactor(win = typeof window === 'undefined' ? null : window) {
  if (!win?.matchMedia) return { tablet: false, wide: false }
  const tablet = win.matchMedia(TABLET_QUERY).matches
  const wide = tablet && win.matchMedia(WIDE_QUERY).matches
  return { tablet, wide }
}
