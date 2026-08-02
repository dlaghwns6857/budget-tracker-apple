// Shrinking a photo before it leaves the phone.
//
// A receipt snapped on a modern phone is 3–5 MB. Uploading that over mobile
// data to read a total off it is wasteful in both directions, and the free
// storage tier is 1 GB — a few hundred untouched photos would fill it. Resized
// to 1600px and re-encoded, a receipt lands around 150–300 KB and is still
// comfortably legible.

export const MAX_EDGE = 1600
export const QUALITY = 0.72
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']

/** Longest edge capped, aspect ratio kept, never enlarged. */
export function scaledSize(width, height, maxEdge = MAX_EDGE) {
  const longest = Math.max(width, height)
  if (!longest || longest <= maxEdge) return { width, height }
  const ratio = maxEdge / longest
  return { width: Math.round(width * ratio), height: Math.round(height * ratio) }
}

/** Where a receipt lives. The first segment is the owner, which is what the
 *  storage policy checks, so the path itself carries the permission. */
export const receiptPath = (userId, transactionId, ext = 'jpg') =>
  `${userId}/${transactionId}.${ext}`

export const isAcceptedType = (type) => ACCEPTED_TYPES.includes(String(type || '').toLowerCase())

/**
 * Resize and re-encode in the browser. Returns a JPEG Blob.
 *
 * iPhones hand over HEIC, which canvas cannot always decode; when that happens
 * the original is returned untouched so the upload still succeeds rather than
 * failing on a format question the user did not ask about.
 */
export async function compressImage(file, { maxEdge = MAX_EDGE, quality = QUALITY } = {}) {
  if (typeof document === 'undefined' || !file) return file

  const bitmap = await loadBitmap(file)
  if (!bitmap) return file

  const { width, height } = scaledSize(bitmap.width, bitmap.height, maxEdge)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close?.()

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', quality),
  )
  // If re-encoding somehow made it bigger, keep whichever is smaller.
  if (!blob) return file
  return blob.size < file.size ? blob : file
}

async function loadBitmap(file) {
  try {
    if (typeof createImageBitmap === 'function') return await createImageBitmap(file)
  } catch {
    // HEIC and some progressive JPEGs land here; fall through to <img>.
  }
  try {
    return await new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file)
      const img = new Image()
      img.onload = () => {
        URL.revokeObjectURL(url)
        resolve(img)
      }
      img.onerror = () => {
        URL.revokeObjectURL(url)
        reject(new Error('decode failed'))
      }
      img.src = url
    })
  } catch {
    return null
  }
}
