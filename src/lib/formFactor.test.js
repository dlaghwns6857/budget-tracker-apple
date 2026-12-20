import { describe, expect, it } from 'vitest'
import { readFormFactor, TABLET_QUERY, WIDE_QUERY } from './formFactor.js'

function fakeWindow(width, height) {
  return {
    matchMedia(query) {
      const minWidth = Number(query.match(/min-width:\s*(\d+)px/)?.[1] || 0)
      const minHeight = Number(query.match(/min-height:\s*(\d+)px/)?.[1] || 0)
      return { matches: width >= minWidth && height >= minHeight }
    },
  }
}

describe('readFormFactor', () => {
  it('keeps iPhone 16 portrait and landscape on the phone layout', () => {
    expect(readFormFactor(fakeWindow(393, 852))).toEqual({ tablet: false, wide: false })
    expect(readFormFactor(fakeWindow(852, 393))).toEqual({ tablet: false, wide: false })
  })

  it('uses the tablet layout on an 11-inch iPad and the wide layout when there is room', () => {
    expect(readFormFactor(fakeWindow(820, 1180))).toEqual({ tablet: true, wide: false })
    expect(readFormFactor(fakeWindow(1180, 820))).toEqual({ tablet: true, wide: true })
    expect(readFormFactor(fakeWindow(1024, 1366))).toEqual({ tablet: true, wide: true })
  })

  it('falls back to phone when matchMedia is missing', () => {
    expect(readFormFactor(null)).toEqual({ tablet: false, wide: false })
    expect(TABLET_QUERY).toContain('744')
    expect(WIDE_QUERY).toContain('980')
  })
})
