const colors = ['#ffcb38', '#49eaff', '#ff79bd', '#83ff83']
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

function distance(player) {
  const parts = [player.walk, player.ride, player.swim]
  if (!parts.every(Number.isFinite)) return '—'
  const meters = parts.reduce((sum, value) => sum + value, 0)
  return meters < 1000 ? meters + ' m' : (meters / 1000).toFixed(2) + ' km'
}

// The image and tracks share one viewBox in map meters. Zoom around the
// cursor or pinch midpoint so the place under the pointer stays in view.
function mapControls(container, extent) {
  const svg = container.querySelector('svg')
  const pointers = new Map()
  let x = 0
  let y = 0
  let size = extent

  function setView(left, top, width) {
    size = width
    x = clamp(left, 0, extent - size)
    y = clamp(top, 0, extent - size)
    svg.setAttribute('viewBox', [x, y, size, size].join(' '))
    svg.style.setProperty('--marker', size / 100 + 'px')
    container.querySelector('[data-zoom="in"]').disabled = size <= extent / 16
    container.querySelector('[data-zoom="out"]').disabled = size >= extent
  }

  function fit(points) {
    const xs = points.map(([px]) => px)
    const ys = points.map(([, py]) => py)
    const left = Math.min(...xs)
    const top = Math.min(...ys)
    const width = Math.max(...xs) - left
    const height = Math.max(...ys) - top
    const side = clamp(Math.max(width, height) * 1.25, extent / 8, extent)
    setView(left + (width - side) / 2, top + (height - side) / 2, side)
  }

  function zoom(factor, anchorX = 0.5, anchorY = 0.5, dx = 0, dy = 0) {
    const next = clamp(size / factor, extent / 16, extent)
    setView(x + (size - next) * anchorX - dx * next, y + (size - next) * anchorY - dy * next, next)
  }

  container.querySelector('[data-zoom="in"]').onclick = () => zoom(1.5)
  container.querySelector('[data-zoom="out"]').onclick = () => zoom(1 / 1.5)
  container.querySelector('[data-zoom="all"]').onclick = () => setView(0, 0, extent)
  svg.addEventListener('wheel', (event) => {
    if (event.deltaY === 0) return
    if (size === extent && event.deltaY > 0 || size === extent / 16 && event.deltaY < 0) return
    event.preventDefault()
    const rect = svg.getBoundingClientRect()
    const factor = Math.exp(clamp(-event.deltaY * 0.003, -0.5, 0.5))
    zoom(factor, (event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height)
  }, { passive: false })

  function gesture() {
    const [a, b = a] = pointers.values()
    const rect = svg.getBoundingClientRect()
    return {
      x: ((a.clientX + b.clientX) / 2 - rect.left) / rect.width,
      y: ((a.clientY + b.clientY) / 2 - rect.top) / rect.height,
      span: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
    }
  }
  svg.onpointerdown = (event) => {
    if (event.button !== 0 || pointers.size >= 2) return
    svg.setPointerCapture(event.pointerId)
    pointers.set(event.pointerId, event)
  }
  svg.onpointermove = (event) => {
    if (!pointers.has(event.pointerId)) return
    const before = gesture()
    pointers.set(event.pointerId, event)
    const after = gesture()
    const factor = before.span && after.span ? after.span / before.span : 1
    zoom(factor, before.x, before.y, after.x - before.x, after.y - before.y)
  }
  svg.onlostpointercapture = (event) => pointers.delete(event.pointerId)
  svg.onkeydown = (event) => {
    const steps = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
    if (event.key === '+' || event.key === '=') zoom(1.5)
    else if (event.key === '-') zoom(1 / 1.5)
    else if (Object.hasOwn(steps, event.key)) {
      const [dx, dy] = steps[event.key]
      setView(x + dx * size / 8, y + dy * size / 8, size)
    } else return
    event.preventDefault()
  }
  return fit
}

function trackMarkup(segments, color) {
  const lines = segments.map((points) => '<polyline points="' + points.join(' ') + '"/>').join('')
  const markers = segments.map((points) => {
    const [x, y] = points[0]
    const [endX, endY] = points.at(-1)
    return `<circle cx="${x}" cy="${y}" stroke="currentColor" fill="#14161a"/>
      <circle cx="${endX}" cy="${endY}" stroke="#14161a" fill="currentColor"/>`
  }).join('')
  return `<g color="${color}"><g class="route-outline">${lines}</g>${lines}${markers}</g>`
}

function draw(container, map, players, routes) {
  const tracks = players.map((player, index) => ({
    player,
    color: colors[index % colors.length],
    segments: routes[player.playedAs || player.name] ?? [],
  }))
  const available = tracks.filter((track) => track.segments.length)
  if (!available.length) {
    container.querySelector('.route-status').textContent = '本局没有可用的位置记录'
    return
  }
  container.querySelector('.route-status').remove()
  container.querySelector('.route-title').insertAdjacentHTML('beforeend', `
    <div class="route-tools">
      <button data-zoom="in" aria-label="放大地图">+</button>
      <button data-zoom="out" aria-label="缩小地图">−</button>
      <button data-zoom="all">全图</button>
    </div>`)
  container.insertAdjacentHTML('beforeend', `
    <div class="route-layout">
      <div class="route-map">
        <svg tabindex="0" aria-label="${map.name}小队路线，可用加减键缩放，方向键移动">
          <image width="${map.extent}" height="${map.extent}"/>
          <g class="route-lines"></g>
        </svg>
      </div>
      <div class="route-players" role="group" aria-label="选择队友查看个人路线">
        <button class="route-all">全队路线</button>
      </div>
    </div>`)
  const image = container.querySelector('image')
  image.onerror = () => {
    image.onerror = null
    image.setAttribute('href', map.image.replace('/detail/', '/'))
  }
  image.setAttribute('href', map.image)
  const fit = mapControls(container, map.extent)
  const list = container.querySelector('.route-players')
  const all = list.querySelector('.route-all')
  function select(selected) {
    const visible = selected ? [selected] : available
    all.setAttribute('aria-pressed', !selected)
    for (const track of tracks) track.button.setAttribute('aria-pressed', track === selected)
    container.querySelector('.route-lines').innerHTML =
      visible.map(({ segments, color }) => trackMarkup(segments, color)).join('')
    fit(visible.flatMap((track) => track.segments.flat()))
  }
  all.onclick = () => select(null)
  for (const track of tracks) {
    const { player, color, segments } = track
    const button = document.createElement('button')
    button.style.setProperty('--route-color', color)
    button.innerHTML = '<span></span><b></b><small></small>'
    button.querySelector('b').textContent = player.name
    button.querySelector('small').textContent = distance(player) + (segments.length ? '' : ' · 无轨迹')
    button.disabled = !segments.length
    button.onclick = () => select(button.getAttribute('aria-pressed') === 'true' ? null : track)
    track.button = button
    list.append(button)
  }
  select(null)
}

export async function showRoutes(container, map, players, load) {
  container.innerHTML = `<div class="route-title"><h3>小队路线</h3><span>○ 起点　● 终点</span></div>
    <div class="route-status" role="status">正在读取路线…</div>`
  let result
  try {
    result = await load()
  } catch {
    container.querySelector('.route-status').innerHTML = '本局路线暂时无法读取。 <button>重试</button>'
    container.querySelector('button').onclick = () => showRoutes(container, map, players, load)
    return
  }
  if (container.isConnected) draw(container, map, players, result.routes ?? {})
}
