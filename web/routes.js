import { mapCanvas, mapControls, zoomTools } from './map.js'

const colors = ['#ffcb38', '#49eaff', '#ff79bd', '#83ff83']

function distance(player) {
  const parts = [player.walk, player.ride, player.swim]
  if (!parts.every(Number.isFinite)) return '—'
  const meters = parts.reduce((sum, value) => sum + value, 0)
  return meters < 1000 ? meters + ' m' : (meters / 1000).toFixed(2) + ' km'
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

function flightMarkup(flight) {
  if (!flight?.start || !flight?.end) return ''
  const [x1, y1] = flight.start
  const [x2, y2] = flight.end
  const dx = x2 - x1
  const dy = y2 - y1
  if (!dx && !dy) return ''
  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI
  const mx = x1 + dx * 0.5
  const my = y1 + dy * 0.5
  const planePath =
    'M0 -11 L2.1 -4.5 L11 1.5 L11 3.8 L2.2 1.2 L2.2 6.8 L5.2 9.2 L5.2 10.8 L0 9.4 L-5.2 10.8 L-5.2 9.2 L-2.2 6.8 L-2.2 1.2 L-11 3.8 L-11 1.5 L-2.1 -4.5 Z'
  return `<line class="flight-outline" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>
    <line class="flight-line" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>
    <g transform="translate(${x1} ${y1})"><g class="map-symbol flight-end"><circle r="4"/></g></g>
    <g transform="translate(${mx} ${my})"><g class="map-symbol flight-plane"><g transform="rotate(${angle})">
      <path class="plane-outline" d="${planePath}"/>
      <path class="plane-fill" d="${planePath}"/>
    </g></g></g>
    <g transform="translate(${x2} ${y2})"><g class="map-symbol flight-end"><g transform="rotate(${angle})">
      <path class="flight-arrow" d="M-4.5 3.5 L0 -4.5 L4.5 3.5"/>
    </g></g></g>`
}

function draw(container, map, players, routes, flight, events) {
  const tracks = players.map((player, index) => ({
    player,
    color: colors[index % colors.length],
    segments: routes[player.playedAs || player.name] ?? [],
  }))
  const available = tracks.filter((track) => track.segments.length)
  if (!available.length && !flight) {
    container.querySelector('.route-status').textContent = '本局没有可用的位置记录'
    return
  }
  container.querySelector('.route-status').remove()
  if (flight) {
    const legend = container.querySelector('.route-title span')
    if (legend) legend.textContent = '○ 起点　● 终点　┄ 航线'
  }
  container.querySelector('.route-title').insertAdjacentHTML('beforeend', zoomTools)
  container.insertAdjacentHTML('beforeend', `
    <div class="route-layout">
      ${mapCanvas(map, '<g class="flight-path"></g><g class="route-lines"></g><g class="event-pins"></g>')}
      <div class="route-players" role="group" aria-label="选择队友查看个人路线">
        <button class="route-all">全队路线</button>
      </div>
    </div>`)
  container.querySelector('.flight-path').innerHTML = flightMarkup(flight)
  const controls = mapControls(container, map, {
    tap: (_, target) => events.pick(target.closest('[data-pin]')?.dataset.pin),
  })
  events.connect(controls)
  const list = container.querySelector('.route-players')
  const all = list.querySelector('.route-all')
  function select(selected) {
    const visible = selected ? [selected] : available
    all.setAttribute('aria-pressed', !selected)
    for (const track of tracks) track.button.setAttribute('aria-pressed', track === selected)
    container.querySelector('.route-lines').innerHTML =
      visible.map(({ segments, color }) => trackMarkup(segments, color)).join('')
    const pts = visible.flatMap((track) => track.segments.flat())
    if (pts.length) controls.fit(pts)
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

export async function showRoutes(container, map, players, load, events) {
  container.innerHTML = `<div class="route-title"><h3>小队路线</h3><span>○ 起点　● 终点</span></div>
    <div class="route-status" role="status">正在读取路线…</div>`
  let result
  try {
    result = await load()
  } catch {
    container.querySelector('.route-status').innerHTML = '本局路线暂时无法读取。 <button>重试</button>'
    container.querySelector('button').onclick = () => showRoutes(container, map, players, load, events)
    return
  }
  if (container.isConnected) draw(container, map, players, result.routes ?? {}, result.flight ?? null, events)
}
