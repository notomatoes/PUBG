const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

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
