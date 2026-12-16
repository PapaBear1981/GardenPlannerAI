import type { SiteMap } from './model'
import type { Boundary } from './land'

// Keep photos out of local storage, cloud rows, exports, and AI chat.
// A duplicate or undo entry can share the same immutable site reference.
export const photos = new WeakMap<SiteMap, string | Promise<string>>()
export async function toJpeg(source: File | string, area?: Boundary) {
  const img = new Image()
  const url = typeof source === 'string' ? source : URL.createObjectURL(source)
  try {
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    const w = area ? img.width * area.w : img.width,
      h = area ? img.height * area.d : img.height
    const factor = 1000 / Math.max(w, h)
    canvas.width = Math.max(1, Math.round(w * factor))
    canvas.height = Math.max(1, Math.round(h * factor))
    const c = canvas.getContext('2d')!
    c.fillStyle = 'white'
    c.fillRect(0, 0, canvas.width, canvas.height)
    c.drawImage(
      img,
      (area?.x ?? 0) * img.width,
      (area?.y ?? 0) * img.height,
      w,
      h,
      0,
      0,
      canvas.width,
      canvas.height,
    )
    // USGS can return a blank image outside the NAIP coverage area.
    if (area) {
      const pixels = c.getImageData(0, 0, canvas.width, canvas.height).data
      let min = 255,
        max = 0
      for (let i = 0; i < pixels.length; i += 232) {
        min = Math.min(min, pixels[i])
        max = Math.max(max, pixels[i])
      }
      if (max - min < 4) throw Error('No aerial coverage in this area.')
    }
    return canvas.toDataURL('image/jpeg', 0.93)
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(url)
  }
}
