const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

export function gridMeta(extent) {
  const count = Math.max(1, Math.round(extent / 1020))
  const major = extent / count
  const minor = major / 10
  return { count, major, minor }
}

// Official PUBG grid coordinate label: columns A–H, rows I–P (1 km major squares).
export function gridCellLabel(extent, point) {
  if (!extent || !point) return ''
  const { count, major } = gridMeta(extent)
  const col = clamp(Math.floor(point[0] / major), 0, count - 1)
  const row = clamp(Math.floor(point[1] / major), 0, count - 1)
  return String.fromCharCode(65 + col) + String.fromCharCode(73 + row)
}

export function drawGrid(canvas, extent, view, visible) {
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
  if (!visible || !extent || cw <= 1 || ch <= 1) return

  const { count, major, minor } = gridMeta(extent)
  const sx = cw / viewW
  const sy = ch / viewH
  const minorPx = minor * sx
  const x0 = Math.max(0, x)
  const y0 = Math.max(0, y)
  const x1 = Math.min(extent, x + viewW)
  const y1 = Math.min(extent, y + viewH)
  if (x1 <= x0 || y1 <= y0) return

  const left = (x0 - x) * sx
  const top = (y0 - y) * sy
  const right = (x1 - x) * sx
  const bottom = (y1 - y) * sy

  // 100m minor sub-grid (10x10 inside each 1km square), shown progressively when zoomed in.
  if (minorPx >= 6) {
    const startCol = Math.max(1, Math.ceil(x0 / minor))
    const endCol = Math.min(count * 10 - 1, Math.floor(x1 / minor))
    const startRow = Math.max(1, Math.ceil(y0 / minor))
    const endRow = Math.min(count * 10 - 1, Math.floor(y1 / minor))
    const drawHalf = minorPx >= 18

    ctx.lineWidth = minorPx >= 14 ? 0.85 : 0.65
    ctx.strokeStyle = minorPx >= 14 ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.14)'
    ctx.beginPath()
    for (let i = startCol; i <= endCol; i++) {
      if (i % 10 === 0 || (drawHalf && i % 5 === 0)) continue
      const px = Math.round((i * minor - x) * sx) + 0.5
      ctx.moveTo(px, top)
      ctx.lineTo(px, bottom)
    }
    for (let j = startRow; j <= endRow; j++) {
      if (j % 10 === 0 || (drawHalf && j % 5 === 0)) continue
      const py = Math.round((j * minor - y) * sy) + 0.5
      ctx.moveTo(left, py)
      ctx.lineTo(right, py)
    }
    ctx.stroke()

    if (drawHalf) {
      ctx.lineWidth = 0.9
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)'
      ctx.beginPath()
      for (let i = startCol; i <= endCol; i++) {
        if (i % 5 !== 0 || i % 10 === 0) continue
        const px = Math.round((i * minor - x) * sx) + 0.5
        ctx.moveTo(px, top)
        ctx.lineTo(px, bottom)
      }
      for (let j = startRow; j <= endRow; j++) {
        if (j % 5 !== 0 || j % 10 === 0) continue
        const py = Math.round((j * minor - y) * sy) + 0.5
        ctx.moveTo(left, py)
        ctx.lineTo(right, py)
      }
      ctx.stroke()
    }
  }

  // 1km major grid lines (with faint dark casing for contrast on bright sand).
  const majStartCol = Math.max(0, Math.ceil(x0 / major))
  const majEndCol = Math.min(count, Math.floor(x1 / major))
  const majStartRow = Math.max(0, Math.ceil(y0 / major))
  const majEndRow = Math.min(count, Math.floor(y1 / major))
  const traceMajor = () => {
    ctx.beginPath()
    for (let i = majStartCol; i <= majEndCol; i++) {
      const px = Math.round((i * major - x) * sx) + 0.5
      ctx.moveTo(px, top)
      ctx.lineTo(px, bottom)
    }
    for (let j = majStartRow; j <= majEndRow; j++) {
      const py = Math.round((j * major - y) * sy) + 0.5
      ctx.moveTo(left, py)
      ctx.lineTo(right, py)
    }
    ctx.stroke()
  }
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.34)'
  ctx.lineWidth = 2.2
  traceMajor()
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)'
  ctx.lineWidth = 1
  traceMajor()

  // Official edge coordinate labels: A–H along top, I–P along left (pinned inside visible map edge).
  const colFrom = Math.max(0, Math.floor(x0 / major))
  const colTo = Math.min(count - 1, Math.floor((x1 - 1) / major))
  const rowFrom = Math.max(0, Math.floor(y0 / major))
  const rowTo = Math.min(count - 1, Math.floor((y1 - 1) / major))
  const topY = Math.max(top, 0) + 13
  const leftX = Math.max(left, 0) + 13

  ctx.font = '700 11px Barlow, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  const drawLabel = (text, px, py) => {
    ctx.fillStyle = 'rgba(10, 12, 16, 0.72)'
    ctx.beginPath()
    ctx.roundRect(px - 9, py - 9, 18, 18, 3)
    ctx.fill()
    ctx.fillStyle = 'rgba(245, 247, 250, 0.92)'
    ctx.fillText(text, px, py + 0.5)
  }

  const colCenters = []
  for (let c = colFrom; c <= colTo; c++) {
    const cx0 = Math.max(left, (c * major - x) * sx)
    const cx1 = Math.min(right, ((c + 1) * major - x) * sx)
    if (cx1 - cx0 < 24) continue
    const cx = (cx0 + cx1) / 2
    colCenters.push(cx)
    drawLabel(String.fromCharCode(65 + c), cx, topY)
  }
  for (let r = rowFrom; r <= rowTo; r++) {
    const ry0 = Math.max(top, (r * major - y) * sy)
    const ry1 = Math.min(bottom, ((r + 1) * major - y) * sy)
    if (ry1 - ry0 < 24) continue
    const ry = (ry0 + ry1) / 2
    if (Math.abs(ry - topY) < 20 && colCenters.some((cx) => Math.abs(cx - leftX) < 20)) continue
    drawLabel(String.fromCharCode(73 + r), leftX, ry)
  }
}

export const zoomTools = `<div class="route-tools">
      <button data-zoom="in" aria-label="放大地图">+</button>
      <button data-zoom="out" aria-label="缩小地图">−</button>
      <button data-zoom="all">全图</button>
    </div>`

export function mapCanvas(map, layers, extra = '') {
  return `<div class="route-map">
        <svg tabindex="0" aria-label="${map.name}地图，可用加减键缩放，方向键移动">
          <image width="${map.extent}" height="${map.extent}"/>
          ${layers}
        </svg>
        ${extra}
      </div>`
}

// The image and tracks share one viewBox in map meters. Zoom around the
// cursor or pinch midpoint so the place under the pointer stays in view.
export function mapControls(container, map, { tap, drag, fill = false, onView } = {}) {
  const { extent } = map
  const svg = container.querySelector('.route-map svg')
  const image = svg.querySelector('image')
  image.onerror = () => {
    image.onerror = null
    image.setAttribute('href', map.image.replace('/detail/', '/'))
  }
  image.setAttribute('href', map.image)
  let press = null
  const pointers = new Map()
  let x = 0
  let y = 0
  let viewW = extent
  let viewH = extent
  let scale = 1

  function dims() {
    return { cw: svg.clientWidth || 1, ch: svg.clientHeight || 1 }
  }
  function baseScale() {
    const { cw, ch } = dims()
    return fill ? Math.min(cw / extent, ch / extent) : cw / extent
  }
  function spanAt(nextScale) {
    if (!fill) return { w: nextScale, h: nextScale }
    const { cw, ch } = dims()
    const px = baseScale() * nextScale
    return { w: cw / px, h: ch / px }
  }
  function clampAxis(val, span) {
    return span >= extent ? (extent - span) / 2 : clamp(val, 0, extent - span)
  }
  function scaleSymbols() {
    if (!svg.clientWidth) return
    svg.style.setProperty('--unit', viewW / svg.clientWidth)
  }

  function setView(left, top, nextScale) {
    const maxScale = fill ? 16 : extent / 16
    scale = fill ? clamp(nextScale, 1, maxScale) : clamp(nextScale, maxScale, extent)
    const { w, h } = spanAt(scale)
    viewW = w
    viewH = h
    x = clampAxis(left, viewW)
    y = clampAxis(top, viewH)
    svg.setAttribute('viewBox', [x, y, viewW, viewH].join(' '))
    svg.style.setProperty('--marker', Math.min(viewW, viewH) / 100 + 'px')
    scaleSymbols()
    const { cw, ch } = dims()
    onView?.({ x, y, viewW, viewH, cw, ch })
    container.querySelector('[data-zoom="in"]').disabled = fill ? scale >= 16 : scale <= extent / 16
    container.querySelector('[data-zoom="out"]').disabled = fill ? scale <= 1 : scale >= extent
  }

  function reset() {
    setView(0, 0, fill ? 1 : extent)
  }

  function fit(points) {
    const xs = points.map(([px]) => px)
    const ys = points.map(([, py]) => py)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    const width = Math.max(...xs) - left
    const height = Math.max(...ys) - top
    const side = clamp(Math.max(width, height) * 1.25, extent / 8, extent)
    if (fill) {
      const nextZ = clamp(extent / side, 1, 16)
      const { w, h } = spanAt(nextZ)
      setView(left + (width - w) / 2, top + (height - h) / 2, nextZ)
    } else {
      setView(left + (width - side) / 2, top + (height - side) / 2, side)
    }
  }

  function zoom(factor, anchorX = 0.5, anchorY = 0.5, dx = 0, dy = 0) {
    const nextScale = fill ? clamp(scale * factor, 1, 16) : clamp(scale / factor, extent / 16, extent)
    const { w, h } = spanAt(nextScale)
    setView(x + (viewW - w) * anchorX - dx * w, y + (viewH - h) * anchorY - dy * h, nextScale)
  }

  new ResizeObserver(() => {
    if (!fill) return scaleSymbols()
    const cx = x + viewW / 2
    const cy = y + viewH / 2
    const { w, h } = spanAt(scale)
    setView(cx - w / 2, cy - h / 2, scale)
  }).observe(svg)

  container.querySelector('[data-zoom="in"]').onclick = () => zoom(1.5)
  container.querySelector('[data-zoom="out"]').onclick = () => zoom(1 / 1.5)
  container.querySelector('[data-zoom="all"]').onclick = reset
  svg.addEventListener(
    'wheel',
    (event) => {
      if (event.deltaY === 0 || (!event.ctrlKey && matchMedia('(pointer: coarse)').matches)) return
      if (!fill && ((scale === extent && event.deltaY > 0) || (scale === extent / 16 && event.deltaY < 0))) return
      event.preventDefault()
      const rect = svg.getBoundingClientRect()
      const factor = Math.exp(clamp(-event.deltaY * 0.003, -0.5, 0.5))
      zoom(factor, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
    },
    { passive: false },
  )

  function gesture() {
    const [a, b = a] = pointers.values()
    const rect = svg.getBoundingClientRect()
    return {
      x: ((a.clientX + b.clientX) / 2 - rect.left) / rect.width,
      y: ((a.clientY + b.clientY) / 2 - rect.top) / rect.height,
      span: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    }
  }
  function position(event) {
    const rect = svg.getBoundingClientRect()
    return [
      clamp(x + ((event.clientX - rect.left) * viewW) / rect.width, 0, extent),
      clamp(y + ((event.clientY - rect.top) * viewH) / rect.height, 0, extent),
    ]
  }
  svg.onpointerdown = (event) => {
    if (event.button !== 0 || pointers.size >= 2) return
    press = pointers.size
      ? null
      : {
          x: event.clientX,
          y: event.clientY,
          target: event.target,
          moved: false,
          handle: event.target.closest('[data-handle]')?.dataset.handle,
        }
    svg.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, event)
  }
  svg.onpointermove = (event) => {
    if (!pointers.has(event.pointerId)) return
    const before = gesture()
    pointers.set(event.pointerId, event)
    const after = gesture()
    if (press) {
      if (!press.moved && Math.hypot(event.clientX - press.x, event.clientY - press.y) < 5) return
      press.moved = true
      if (press.handle != null) return drag?.(Number(press.handle), position(event))
      if (!fill && scale === extent && event.pointerType === 'touch') {
        window.scrollBy(0, (before.y - after.y) * svg.clientHeight)
        return
      }
    }
    const factor = before.span && after.span ? after.span / before.span : 1
    zoom(factor, before.x, before.y, after.x - before.x, after.y - before.y)
  }
  svg.onpointerup = (event) => {
    if (!pointers.delete(event.pointerId)) return
    if (press && !press.moved) tap?.(position(event), press.target)
    press = null
  }
  svg.onpointercancel = svg.onlostpointercapture = (event) => {
    if (pointers.delete(event.pointerId)) press = null
  }
  svg.onkeydown = (event) => {
    const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (event.key === '+' || event.key === '=') zoom(1.5)
    else if (event.key === '-') zoom(1 / 1.5)
    else if (Object.hasOwn(steps, event.key)) {
      const [dx, dy] = steps[event.key]
      setView(x + (dx * viewW) / 8, y + (dy * viewH) / 8, scale)
    } else return
    event.preventDefault()
  }
  reset()
  return {
    fit,
    svg,
    position,
    getView() {
      const { cw, ch } = dims()
      return { x, y, viewW, viewH, cw, ch }
    },
    focus([cx, cy]) {
      const side = Math.min(fill ? Math.min(viewW, viewH) : scale, extent / 5)
      if (fill) {
        const nextZ = clamp(extent / side, 1, 16)
        const { w, h } = spanAt(nextZ)
        setView(cx - w / 2, cy - h / 2, nextZ)
      } else {
        setView(cx - side / 2, cy - side / 2, side)
      }
    },
  }
}
