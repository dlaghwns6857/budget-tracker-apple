import '@testing-library/jest-dom/vitest'

// jsdom ships neither of these, and the app calls both on every save path.
if (!globalThis.crypto?.randomUUID) {
  globalThis.crypto = globalThis.crypto || {}
  let counter = 0
  globalThis.crypto.randomUUID = () => `test-uuid-${++counter}`
}

if (!globalThis.URL.createObjectURL) {
  globalThis.URL.createObjectURL = () => 'blob:test'
  globalThis.URL.revokeObjectURL = () => {}
}
