/** Coordinates and sizes are fractions of the original image (never screen pixels).
 * x/width/font size use image width; y uses image height. This also aligns SVG/PNG fallback. */
export interface InkPoint { x: number; y: number; pressure: number }
export interface MapStroke { id: string; color: string; width: number; kind: 'pen' | 'highlight'; shape?: 'free' | 'line' | 'circle' | 'arrow'; points: InkPoint[] }
export interface MapNote { id: string; x: number; y: number; width: number; fontSize: number; text: string; color: string }
export interface MapAnnotations { strokes: MapStroke[]; notes: MapNote[] }
export interface MapNotesRecord { version: 1; revision: number; data: MapAnnotations; updatedAt: string }
export const emptyMapAnnotations = (): MapAnnotations => ({ strokes: [], notes: [] })

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
export function validMapAnnotations(value: unknown): value is MapAnnotations {
  if (!value || typeof value !== 'object') return false
  const data = value as MapAnnotations
  const color = (v: unknown) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
  return Array.isArray(data.strokes) && Array.isArray(data.notes)
    && data.strokes.every((s) => typeof s.id === 'string' && color(s.color) && finite(s.width) && s.width > 0 && s.width <= 1
      && ['pen', 'highlight'].includes(s.kind) && (s.shape === undefined || ['free', 'line', 'circle', 'arrow'].includes(s.shape)) && Array.isArray(s.points) && s.points.length > 0
      && s.points.every((p) => finite(p.x) && finite(p.y) && finite(p.pressure) && p.pressure >= 0 && p.pressure <= 1))
    && data.notes.every((n) => typeof n.id === 'string' && finite(n.x) && finite(n.y) && finite(n.width) && n.width > 0 && n.width <= 1
      && finite(n.fontSize) && n.fontSize > 0 && typeof n.text === 'string' && color(n.color))
}

/** Inverse of the viewer's translate + scale transform. */
export function annotationPoint(point: { x: number; y: number }, view: { x: number; y: number; scale: number }, image: { width: number; height: number }) {
  return { x: (point.x - view.x) / view.scale / image.width, y: (point.y - view.y) / view.scale / image.height }
}

/** Whole-stroke eraser: segment distance rather than sampled-point hit testing.
 * Both operands are converted to image-width units so portrait maps work too. */
export function strokeHit(stroke: MapStroke, from: { x: number; y: number }, to: { x: number; y: number }, radius: number, aspect: number) {
  const a = { x: from.x, y: from.y * aspect }
  const b = { x: to.x, y: to.y * aspect }
  const points = stroke.points.map((p) => ({ x: p.x, y: p.y * aspect }))
  const d = (p: { x: number; y: number }, u: { x: number; y: number }, v: { x: number; y: number }) => {
    const length = (v.x - u.x) ** 2 + (v.y - u.y) ** 2
    const t = length ? Math.max(0, Math.min(1, ((p.x - u.x) * (v.x - u.x) + (p.y - u.y) * (v.y - u.y)) / length)) : 0
    return Math.hypot(p.x - u.x - t * (v.x - u.x), p.y - u.y - t * (v.y - u.y))
  }
  const cross = (u: typeof a, v: typeof a, p: typeof a) => (v.x - u.x) * (p.y - u.y) - (v.y - u.y) * (p.x - u.x)
  const threshold = radius + stroke.width / 2
  return points.some((p, i) => {
    const q = points[Math.max(0, i - 1)]
    // Strict intersection plus endpoint distances handles collinear/degenerate segments.
    if (cross(a, b, p) * cross(a, b, q) < 0 && cross(p, q, a) * cross(p, q, b) < 0) return true
    return Math.min(d(p, a, b), d(q, a, b), d(a, p, q), d(b, p, q)) <= threshold
  })
}
