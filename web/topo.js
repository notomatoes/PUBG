// Topographic contour (CTR1) and elevation grid (ELV1) loader & renderer.
// Data derived from game terrain via pubgtopo (https://github.com/withfinesse/pubg-topographic-maps, MIT).

const GRID = 4096
const TOPO_MAPS = new Set(['erangel', 'miramar', 'taego', 'rondo'])

const elevCache = new Map()
const contourCache = new Map()
const lowGroundCache = new Map()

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

// High-precision (full 2048x2048, ~4m/cell) micro-pit color ramp.
// Flat terrain, slopes, ridges, and ocean remain transparent.
const LOWGROUND_STOPS = [
  [0.0, 103, 212, 255, 0],
  [0.22, 96, 198, 255, 96],
  [0.52, 37, 130, 235, 148],
  [0.8, 29, 78, 216, 188],
  [1.0, 20, 40, 195, 220],
]

const DIRS_8 = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
]

function sampleColorRamp(s) {
  for (let i = 1; i < LOWGROUND_STOPS.length; i++) {
    const a = LOWGROUND_STOPS[i - 1]
    const b = LOWGROUND_STOPS[i]
    if (s <= b[0]) {
      const t = (s - a[0]) / (b[0] - a[0])
      return [
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t),
        Math.round(a[3] + (b[3] - a[3]) * t),
        Math.round(a[4] + (b[4] - a[4]) * t),
      ]
    }
  }
  const last = LOWGROUND_STOPS[LOWGROUND_STOPS.length - 1]
  return [last[1], last[2], last[3], last[4]]
}

function buildLandSAT(z, n) {
  const stride = n + 1
  const sum = new Float64Array(stride * stride)
  const cnt = new Uint32Array(stride * stride)
  for (let y = 0; y < n; y++) {
    let rowSum = 0
    let rowCnt = 0
    const row = (y + 1) * stride
    const prev = y * stride
    const base = y * n
    for (let x = 0; x < n; x++) {
      const v = z[base + x]
      if (v > 0) {
        rowSum += v
        rowCnt++
      }
      sum[row + x + 1] = sum[prev + x + 1] + rowSum
      cnt[row + x + 1] = cnt[prev + x + 1] + rowCnt
    }
  }
  return { sum, cnt, stride }
}

function localMeanSAT(sat, n, x, y, r) {
  const x0 = Math.max(0, x - r)
  const x1 = Math.min(n, x + r + 1)
  const y0 = Math.max(0, y - r)
  const y1 = Math.min(n, y + r + 1)
  const s = sat.stride
  const c = sat.cnt[y1 * s + x1] - sat.cnt[y0 * s + x1] - sat.cnt[y1 * s + x0] + sat.cnt[y0 * s + x0]
  if (!c) return NaN
  return (sat.sum[y1 * s + x1] - sat.sum[y0 * s + x1] - sat.sum[y1 * s + x0] + sat.sum[y0 * s + x0]) / c
}

// Check 8 compass directions within [minR, maxR] cells for rising terrain cover.
function checkEnclosure(z, n, x, y, minR, maxR) {
  const v = z[y * n + x]
  let sheltered = 0
  let minRise = Infinity
  for (let d = 0; d < 8; d++) {
    const [dx, dy] = DIRS_8[d]
    let best = -Infinity
    for (let k = minR; k <= maxR; k++) {
      const nx = x + dx * k
      const ny = y + dy * k
      if (nx < 0 || ny < 0 || nx >= n || ny >= n) {
        best = -1
        break
      }
      const nv = z[ny * n + nx]
      if (nv <= 0) {
        best = -1
        break
      }
      const diff = nv - v
      if (diff > best) best = diff
    }
    const rise = best > 0 ? best : 0
    if (rise < minRise) minRise = rise
    if (rise >= 1.5) sheltered++
  }
  return { sheltered, minRise: minRise === Infinity ? 0 : minRise }
}

// High-precision tactical micro-pit & hilltop dimple detector on the full elevation grid (~4m/cell).
// Avoids macro valley wash so small cover pockets on ridges, hilltops, and slopes stand out sharply.
export function computeLowGround(elev) {
  if (!elev) return null
  const { n, z } = elev
  const len = n * n
  const sat = buildLandSAT(z, n)

  // Tight player/squad radii at ~4m/cell: r=3 (~12m), r=6 (~24m), r=10 (~40m).
  // rMacro=36 (~144m) checks whether a pit sits on a hilltop/high ridge.
  const rSmall = 3
  const rMid = 6
  const rWide = 10
  const rMacro = 36
  const lo = 1.2
  const hi = 5.0
  const span = hi - lo

  const depth = new Float32Array(len)
  const rgba = new Uint8ClampedArray(len * 4)
  const candidates = []

  for (let y = 0; y < n; y++) {
    const row = y * n
    for (let x = 0; x < n; x++) {
      const idx = row + x
      const v = z[idx]
      if (v <= 0) continue

      const d1 = localMeanSAT(sat, n, x, y, rSmall) - v
      const d2 = localMeanSAT(sat, n, x, y, rMid) - v
      const d3 = localMeanSAT(sat, n, x, y, rWide) - v
      const micro = Math.max(0, d1 * 1.1, d2, d3 * 0.85)
      if (micro < lo) continue

      depth[idx] = micro
      const t = Math.min(1, (micro - lo) / span)
      let s = Math.pow(t, 0.78)
      const o = idx * 4

      // Enclosed pocket check on strong micro-depressions inside the grid margin.
      if (micro >= 1.4 && x >= 10 && y >= 10 && x < n - 10 && y < n - 10) {
        const enc = checkEnclosure(z, n, x, y, 2, 10)
        if (enc.sheltered >= 7 && enc.minRise >= 1.0) {
          const macro = localMeanSAT(sat, n, x, y, rMacro)
          const hilltop = v > macro + 2.0
          // Boost enclosed pits into deep vivid blue/indigo so they pop cleanly even pixel-by-pixel.
          s = Math.max(s, 0.86)
          const [r, g, b, a] = sampleColorRamp(s)
          rgba[o] = r
          rgba[o + 1] = g
          rgba[o + 2] = b
          rgba[o + 3] = Math.min(235, a + 20)
          candidates.push({
            x,
            y,
            z: v,
            depth: micro,
            sheltered: enc.sheltered,
            minRise: enc.minRise,
            hilltop,
            rel: v - macro,
            score: micro + (hilltop ? 3.0 : 0) + (enc.sheltered === 8 ? 1.8 : 0),
          })
          continue
        }
      }

      const [r, g, b, a] = sampleColorRamp(s)
      rgba[o] = r
      rgba[o + 1] = g
      rgba[o + 2] = b
      rgba[o + 3] = a
    }
  }

  // Non-max suppression (~72m spacing on 2048 grid) to pick distinct tactical pit markers.
  candidates.sort((a, b) => b.score - a.score)
  const minDistSq = Math.max(8, Math.round((18 * n) / 2048)) ** 2
  const hilltopPits = []
  const otherPits = []
  const kept = []
  for (let i = 0; i < candidates.length; i++) {
    const c = candidates[i]
    let close = false
    for (let j = 0; j < kept.length; j++) {
      const dx = kept[j].x - c.x
      const dy = kept[j].y - c.y
      if (dx * dx + dy * dy < minDistSq) {
        close = true
        break
      }
    }
    if (close) continue
    kept.push(c)
    if (c.hilltop) hilltopPits.push(c)
    else otherPits.push(c)
  }

  // Keep all hilltop pits (typically 30–220, capped cleanly at 160) plus top non-hilltop enclosed pits.
  const pits = [
    ...hilltopPits.slice(0, 160),
    ...otherPits.slice(0, 120),
  ]

  return { n, depth, lo, hi, rgba, pits, hilltopCount: Math.min(hilltopPits.length, 160), otherCount: Math.min(otherPits.length, 120) }
}

export function getLowGround(key, elev) {
  if (!elev) return null
  if (!lowGroundCache.has(key)) {
    lowGroundCache.set(key, computeLowGround(elev))
  }
  return lowGroundCache.get(key)
}

export function findNearestPit(data, extent, point, maxMeters = 45) {
  if (!data?.pits?.length || !point) return null
  const scale = extent / data.n
  let best = null
  let bestDistSq = maxMeters * maxMeters
  for (let i = 0; i < data.pits.length; i++) {
    const p = data.pits[i]
    const px = (p.x + 0.5) * scale
    const py = (p.y + 0.5) * scale
    const dx = px - point[0]
    const dy = py - point[1]
    const d2 = dx * dx + dy * dy
    if (d2 < bestDistSq) {
      bestDistSq = d2
      best = p
    }
  }
  return best
}

export function drawLowGround(canvas, data, extent, view, visible) {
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

  if (!data._surface) {
    const surface = document.createElement('canvas')
    surface.width = data.n
    surface.height = data.n
    const sctx = surface.getContext('2d')
    sctx.putImageData(new ImageData(data.rgba, data.n, data.n), 0, 0)
    data._surface = surface
  }

  const unit = data.n / extent
  const sx = x * unit
  const sy = y * unit
  const sw = viewW * unit
  const sh = viewH * unit
  ctx.imageSmoothingEnabled = viewW > extent * 0.5
  ctx.drawImage(data._surface, sx, sy, sw, sh, 0, 0, cw, ch)

  // Draw crisp tactical highlight markers for distinct enclosed micro-pits.
  if (!data.pits?.length) return
  const scaleX = cw / viewW
  const scaleY = ch / viewH
  const meterScale = extent / data.n
  const zoomedIn = viewW < extent * 0.65

  // Secondary enclosed pits (lower/mid ground): crisp small azure rings.
  ctx.lineWidth = zoomedIn ? 1.8 : 1.3
  for (let i = 0; i < data.pits.length; i++) {
    const p = data.pits[i]
    if (p.hilltop) continue
    const px = ((p.x + 0.5) * meterScale - x) * scaleX
    const py = ((p.y + 0.5) * meterScale - y) * scaleY
    if (px < -10 || px > cw + 10 || py < -10 || py > ch + 10) continue
    const r = zoomedIn ? 4.8 : 3.2
    ctx.beginPath()
    ctx.arc(px, py, r, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(8, 12, 20, 0.85)'
    ctx.lineWidth = zoomedIn ? 3.2 : 2.3
    ctx.stroke()
    ctx.strokeStyle = '#60b9fa'
    ctx.lineWidth = zoomedIn ? 1.5 : 1.15
    ctx.stroke()
  }

  // Primary hilltop/ridge micro-pits: bright cyan hollow diamonds with dark halo.
  for (let i = 0; i < data.pits.length; i++) {
    const p = data.pits[i]
    if (!p.hilltop) continue
    const px = ((p.x + 0.5) * meterScale - x) * scaleX
    const py = ((p.y + 0.5) * meterScale - y) * scaleY
    if (px < -12 || px > cw + 12 || py < -12 || py > ch + 12) continue
    const r = zoomedIn ? 6.8 : 4.8
    ctx.beginPath()
    ctx.moveTo(px, py - r)
    ctx.lineTo(px + r, py)
    ctx.lineTo(px, py + r)
    ctx.lineTo(px - r, py)
    ctx.closePath()
    ctx.fillStyle = 'rgba(14, 116, 144, 0.45)'
    ctx.fill()
    ctx.strokeStyle = 'rgba(6, 10, 18, 0.92)'
    ctx.lineWidth = zoomedIn ? 3.8 : 2.8
    ctx.stroke()
    ctx.strokeStyle = '#5ce1ff'
    ctx.lineWidth = zoomedIn ? 1.9 : 1.5
    ctx.stroke()
  }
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
