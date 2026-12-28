// Topographic contour (CTR1) and elevation grid (ELV1) loader & renderer.
// Data derived from game terrain via pubgtopo (https://github.com/withfinesse/pubg-topographic-maps, MIT).

const GRID = 4096
const TOPO_MAPS = new Set(['erangel', 'miramar', 'taego', 'rondo'])

const elevCache = new Map()
const contourCache = new Map()

export function hasTopo(key) {
  return TOPO_MAPS.has(key)
}

async function fetchInflated(url, magic) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const buf = await res.arrayBuffer()
  const head = new Uint8Array(buf, 0, 4)
  if (
    head[0] === magic.charCodeAt(0) &&
    head[1] === magic.charCodeAt(1) &&
    head[2] === magic.charCodeAt(2) &&
    head[3] === magic.charCodeAt(3)
  ) {
    return buf
  }
  const stream = new DecompressionStream('gzip')
  return new Response(new Blob([buf]).stream().pipeThrough(stream)).arrayBuffer()
}

export function loadElev(key) {
  if (!TOPO_MAPS.has(key)) return Promise.resolve(null)
  if (!elevCache.has(key)) {
    elevCache.set(
      key,
      fetchInflated(`/topo/${key}.elev.gz`, 'ELV1')
        .then((buf) => {
          const n = new DataView(buf).getUint32(4, true)
          return { n, z: new Int16Array(buf, 8, n * n) }
        })
        .catch(() => null),
    )
  }
  return elevCache.get(key)
}

function parseContours(buf, extent) {
  const dv = new DataView(buf)
  const scale = extent / (GRID * 8)
  const cell = extent / 8
  let off = 4
  const count = dv.getUint32(off, true)
  off += 4
  const segs = []
  const buckets = Array.from({ length: 64 }, () => [])
  for (let i = 0; i < count; i++) {
    const lvl = dv.getInt16(off, true)
    off += 2
    const np = dv.getUint32(off, true)
    off += 4
    const pts = new Float32Array(np * 2)
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    for (let j = 0; j < np; j++) {
      const mx = dv.getUint16(off, true) * scale
      const my = dv.getUint16(off + 2, true) * scale
      off += 4
      pts[j * 2] = mx
      pts[j * 2 + 1] = my
      if (mx < minX) minX = mx
      if (mx > maxX) maxX = mx
      if (my < minY) minY = my
      if (my > maxY) maxY = my
    }
    const idx = segs.length
    segs.push({ lvl, index: lvl % 50 === 0, pts, minX, minY, maxX, maxY })
    const cx0 = Math.max(0, Math.floor(minX / cell))
    const cx1 = Math.min(7, Math.floor(maxX / cell))
    const cy0 = Math.max(0, Math.floor(minY / cell))
    const cy1 = Math.min(7, Math.floor(maxY / cell))
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) buckets[cy * 8 + cx].push(idx)
    }
  }
  return { segs, buckets, cell }
}

export function loadContours(key, extent) {
  if (!TOPO_MAPS.has(key)) return Promise.resolve(null)
  if (!contourCache.has(key)) {
    contourCache.set(
      key,
      fetchInflated(`/topo/${key}.contours.gz`, 'CTR1')
        .then((buf) => parseContours(buf, extent))
        .catch(() => null),
    )
  }
  return contourCache.get(key)
}

export function sampleElev(elev, extent, point) {
  if (!elev || !point) return null
  const { n, z } = elev
  const step = extent / n
  const u = point[0] / step - 0.5
  const v = point[1] / step - 0.5
  const x0 = Math.min(Math.max(Math.floor(u), 0), n - 2)
  const y0 = Math.min(Math.max(Math.floor(v), 0), n - 2)
  const tx = Math.min(Math.max(u - x0, 0), 1)
  const ty = Math.min(Math.max(v - y0, 0), 1)
  const a = z[y0 * n + x0]
  const b = z[y0 * n + x0 + 1]
  const c = z[(y0 + 1) * n + x0]
  const d = z[(y0 + 1) * n + x0 + 1]
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty
}

export function formatElev(elev) {
  if (!Number.isFinite(elev)) return '—'
  if (elev < -0.5) return `水深 ${Math.round(-elev)}m`
  return `海拔 ${Math.round(elev)}m`
}

export function drawContours(canvas, data, extent, view, visible) {
  const ctx = canvas.getContext('2d')
  const { cw, ch, x, y, viewW, viewH } = view
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const targetW = Math.max(1, Math.round(cw * dpr))
  const targetH = Math.max(1, Math.round(ch * dpr))
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW
    canvas.height = targetH
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, cw, ch)
  if (!visible || !data || cw <= 1 || ch <= 1) return

  const x1 = x + viewW
  const y1 = y + viewH
  const sx = cw / viewW
  const sy = ch / viewH
  const cx0 = Math.max(0, Math.floor(x / data.cell))
  const cx1 = Math.min(7, Math.floor(x1 / data.cell))
  const cy0 = Math.max(0, Math.floor(y / data.cell))
  const cy1 = Math.min(7, Math.floor(y1 / data.cell))
  const seen = new Uint8Array(data.segs.length)
  const major = []
  const minor = []
  for (let cy = cy0; cy <= cy1; cy++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const list = data.buckets[cy * 8 + cx]
      for (let i = 0; i < list.length; i++) {
        const idx = list[i]
        if (seen[idx]) continue
        seen[idx] = 1
        const seg = data.segs[idx]
        if (seg.maxX < x || seg.minX > x1 || seg.maxY < y || seg.minY > y1) continue
        if (seg.index) major.push(seg)
        else minor.push(seg)
      }
    }
  }

  const zoomedIn = viewW < extent * 0.65
  const trace = (list) => {
    ctx.beginPath()
    for (let i = 0; i < list.length; i++) {
      const pts = list[i].pts
      const len = pts.length
      if (len < 4) continue
      ctx.moveTo((pts[0] - x) * sx, (pts[1] - y) * sy)
      for (let j = 2; j < len; j += 2) {
        ctx.lineTo((pts[j] - x) * sx, (pts[j + 1] - y) * sy)
      }
    }
    ctx.stroke()
  }

  // Minor 10m contours
  if (minor.length) {
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    ctx.strokeStyle = zoomedIn ? 'rgba(255, 224, 150, 0.34)' : 'rgba(255, 224, 150, 0.22)'
    ctx.lineWidth = zoomedIn ? 0.85 : 0.65
    trace(minor)
  }

  // Major 50m index contours with dark casing for contrast on bright sand (Miramar)
  if (major.length) {
    ctx.strokeStyle = 'rgba(10, 12, 16, 0.42)'
    ctx.lineWidth = zoomedIn ? 2.6 : 2.1
    trace(major)
    ctx.strokeStyle = zoomedIn ? 'rgba(255, 214, 120, 0.82)' : 'rgba(255, 214, 120, 0.68)'
    ctx.lineWidth = zoomedIn ? 1.35 : 1.05
    trace(major)
  }

  // Elevation labels along 50m index contours
  const placed = []
  const minDistSq = (zoomedIn ? 150 : 190) ** 2
  ctx.font = '700 10.5px Barlow, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(10, 12, 16, 0.88)'
  ctx.fillStyle = '#ffe08f'
  for (let i = 0; i < major.length; i++) {
    const { pts, lvl } = major[i]
    const n = pts.length / 2
    if (n < 12) continue
    const stride = Math.max(18, Math.floor(n / 6))
    for (let j = Math.floor(stride / 2); j < n - 3; j += stride) {
      const px = (pts[j * 2] - x) * sx
      const py = (pts[j * 2 + 1] - y) * sy
      if (px < 24 || px > cw - 24 || py < 18 || py > ch - 18) continue
      let clear = true
      for (let k = 0; k < placed.length; k++) {
        const dx = placed[k][0] - px
        const dy = placed[k][1] - py
        if (dx * dx + dy * dy < minDistSq) {
          clear = false
          break
        }
      }
      if (!clear) continue
      const j2 = Math.min(n - 1, j + 2)
      const tx = (pts[j2 * 2] - pts[j * 2]) * sx
      const ty = (pts[j2 * 2 + 1] - pts[j * 2 + 1]) * sy
      if (tx * tx + ty * ty < 16) continue
      let angle = Math.atan2(ty, tx)
      if (angle > Math.PI / 2) angle -= Math.PI
      if (angle < -Math.PI / 2) angle += Math.PI
      const label = String(lvl)
      ctx.save()
      ctx.translate(px, py)
      ctx.rotate(angle)
      ctx.strokeText(label, 0, 0)
      ctx.fillText(label, 0, 0)
      ctx.restore()
      placed.push([px, py])
    }
  }
}
