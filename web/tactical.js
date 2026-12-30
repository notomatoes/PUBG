import { battleMap, customMaps } from './stats.js'
import { locations } from './locations.js'
import { drawGrid, gridCellLabel, mapCanvas, mapControls, zoomTools } from './map.js'
import { drawContours, drawLowGround, findNearestPit, formatElev, getLowGround, hasTopo, loadContours, loadElev, sampleElev } from './topo.js'

const MORTAR_MIN = 121
const MORTAR_MAX = 700

const categories = {
  secretRooms: ['密室', '密', '#ffd56b', '搜集地图对应的钥匙或门禁卡后进入。'],
  gliders: ['滑翔机', '✈', '#6aeaff', '随机刷新，起飞前检查燃油。'],
  esportsGlider: ['赛事滑翔机', '✈', '#dfa2ff', '赛事规则下的固定候选点。'],
  tunnels: ['地下通道', '洞', '#ffc572', '寻找地下入口，部分入口需用黏性炸弹炸开。'],
  special: ['特殊载具', '车', '#8cf1ab', '特殊载具刷新点，车型随地图变化。'],
  esports: ['固定车点', '车', '#c7acf9', '赛事或特定规则下的固定刷车点。'],
  esportsBoat: ['固定船点', '船', '#8fc9ff', '赛事或特定规则下的水上载具点。'],
  gasStations: ['加油站', '油', '#fff7de', '可为载具补充燃油。'],
  pillarTrucks: ['物资车', '箱', '#ff9c85', 'Pillar 物资车候选点。'],
  researchAlarmed: ['研究站', '研', '#ff859b', '注意开启资源时触发的警报。'],
  bearSpawns: ['熊出没', '熊', '#ff937b', '可能遇到熊，接近洞口时留意周围。'],
  secret_room: ['安全屋', '门', '#ffce90', '寻找帝斯顿安全钥匙卡。'],
  garage: ['车库', '库', '#96d4ff', '车库位置，载具以当局刷新为准。'],
  revive_station: ['召回站', '救', '#99f2b2', '携带队友蓝色晶片，开放召回时使用。'],
  jump_tower: ['跳伞塔', '塔', '#6aeaff', '登塔后可跳伞转移。'],
  crowbar: ['撬棍房', '撬', '#ffe4b1', '携带撬棍开启。'],
  basement: ['地下室', '地', '#fff29f', '在标记附近寻找地下入口。'],
}

export function measure(a, b) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const meters = Math.round(Math.hypot(dx, dy))
  const bearing = Math.round((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360
  return { meters, bearing }
}

// High-arc ballistic solution for PUBG mortar (flat max range 700m, dial 121-700m).
// dh = targetElev - mortarElev (>0 uphill increases dial range; <0 downhill decreases it).
export function mortarRange(distance, elevA, elevB) {
  if (!Number.isFinite(elevA) || !Number.isFinite(elevB)) {
    return {
      dh: null,
      adjusted: distance,
      delta: 0,
      reachable: true,
      hasElev: false,
      status: distance < MORTAR_MIN ? 'low' : distance > MORTAR_MAX ? 'high' : 'ok',
    }
  }
  const dh = elevB - elevA
  if (distance <= 0) {
    return { dh: Math.round(dh), adjusted: 0, delta: 0, reachable: true, hasElev: true, status: 'low' }
  }
  const disc = MORTAR_MAX * MORTAR_MAX - distance * distance - 2 * MORTAR_MAX * dh
  if (disc < 0) {
    return { dh: Math.round(dh), adjusted: null, delta: null, reachable: false, hasElev: true, status: 'unreachable' }
  }
  const tanTheta = (MORTAR_MAX + Math.sqrt(disc)) / distance
  const adjusted = Math.round((MORTAR_MAX * 2 * tanTheta) / (1 + tanTheta * tanTheta))
  return {
    dh: Math.round(dh),
    adjusted,
    delta: adjusted - distance,
    reachable: true,
    hasElev: true,
    status: adjusted < MORTAR_MIN ? 'low' : adjusted > MORTAR_MAX ? 'high' : 'ok',
  }
}

function signed(value) {
  if (!value) return '0'
  return (value > 0 ? '+' : '−') + Math.abs(value)
}

function measurement(points, labelText) {
  const [a, b] = points
  const line = b
    ? `<line class="measure-shadow" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>
       <line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`
    : ''
  const label = b
    ? `<g transform="translate(${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2})">
    <g class="map-symbol measure-tag"><rect x="-32" y="-30" width="64" height="20" rx="3"/>
    <text y="-16">${labelText}</text></g></g>`
    : ''
  const handles = points
    .map(([x, y], i) => {
      const tone = i ? '#ff8a73' : '#ffd360'
      const tag = i ? 'B' : 'A'
      return `<g transform="translate(${x} ${y})">
    <g class="map-symbol measure-pin" data-handle="${i}">
      <circle r="16" fill="transparent"/>
      <line class="cross-shadow" x1="-8" y1="0" x2="-3" y2="0"/>
      <line class="cross-shadow" x1="3" y1="0" x2="8" y2="0"/>
      <line class="cross-shadow" x1="0" y1="-8" x2="0" y2="-3"/>
      <line class="cross-shadow" x1="0" y1="3" x2="0" y2="8"/>
      <line class="cross-${i ? 'b' : 'a'}" x1="-8" y1="0" x2="-3" y2="0"/>
      <line class="cross-${i ? 'b' : 'a'}" x1="3" y1="0" x2="8" y2="0"/>
      <line class="cross-${i ? 'b' : 'a'}" x1="0" y1="-8" x2="0" y2="-3"/>
      <line class="cross-${i ? 'b' : 'a'}" x1="0" y1="3" x2="0" y2="8"/>
      <circle r="3" fill="${tone}" stroke="#0b0d11" stroke-width="1.2"/>
      <g class="pin-badge ${i ? 'is-b' : 'is-a'}"><rect x="7" y="-17" width="14" height="14" rx="2" fill="#0d0f13" stroke="${tone}" stroke-width="1"/>
      <text x="14" y="-6.5">${tag}</text></g>
    </g></g>`
    })
    .join('')
  return line + label + handles
}

let current = 'Baltic_Main'
let showContours = (() => {
  try {
    return localStorage.getItem('tactical-contours') === '1'
  } catch {
    return false
  }
})()
let showLowGround = (() => {
  try {
    return localStorage.getItem('tactical-lowground') === '1'
  } catch {
    return false
  }
})()
let showGrid = (() => {
  try {
    return localStorage.getItem('tactical-grid') !== '0'
  } catch {
    return true
  }
})()

export function tactical(root) {
  const maps = customMaps.filter((m) => m.extent)
  const info = maps.find((m) => m.id === current)
  const mapKey = info.en.toLowerCase()
  const map = battleMap(current)
  const data = locations[mapKey] ?? {}
  const topoSupported = hasTopo(mapKey)
  const keys = Object.keys(categories).filter((key) => data[key]?.length)
  const visible = new Set(
    keys.filter((key) => ['gliders', 'secretRooms', 'secret_room', 'tunnels'].includes(key)),
  )
  if (!visible.size && keys.length) visible.add(keys[0])
  const points = []
  let measuring = true
  let elevData = null
  let contourData = null
  let lowGroundData = null
  const creditText = topoSupported
    ? '滚轮缩放 · 拖拽移动 · 地形 pubgtopo · 点位快照 2026.12'
    : keys.length
      ? '滚轮缩放 · 拖拽移动 · 点位快照 2026.12'
      : '滚轮缩放 · 拖拽移动 · 暂无点位'
  root.innerHTML = `<section class="tactical">
    <div class="atlas">
      <aside class="atlas-panel">
        <div class="panel-block">
          <select id="tactical-map" aria-label="战术地图">${maps
            .map(
              (m) => `<option value="${m.id}" ${m.id === current ? 'selected' : ''}>${m.name} · ${m.size}</option>`,
            )
            .join('')}</select>
        </div>
        <div class="panel-block">
          <div class="reading" aria-live="polite"></div>
        </div>
        <div class="panel-block topo-controls">
          <button id="toggle-grid" type="button" role="switch" aria-checked="${showGrid}">
            <span class="switch-label">坐标网格 <small>1km / 100m</small></span>
            <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
          </button>
          ${
            topoSupported
              ? `<button id="toggle-contours" type="button" role="switch" aria-checked="${showContours}">
            <span class="switch-label">等高线 <small>10m / 50m</small></span>
            <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
          </button>
          <button id="toggle-lowground" type="button" role="switch" aria-checked="${showLowGround}">
            <span class="switch-label">凹坑标注 <small>4m 精度/山顶</small></span>
            <span class="switch-track" aria-hidden="true"><span class="switch-thumb"></span></span>
          </button>
          <div class="lowground-legend" hidden>
            <div class="lowground-bar" aria-hidden="true"></div>
            <div class="lowground-scale"><span></span><span>凹坑深度</span><span></span></div>
            <div class="lowground-keys">
              <span class="lg-key"><i class="lg-diamond"></i><b class="lg-hill-count">山顶凹坑</b></span>
              <span class="lg-key"><i class="lg-ring"></i><b class="lg-other-count">封闭凹坑</b></span>
            </div>
          </div>`
              : ''
          }
        </div>
        <div class="panel-block panel-layers">
          <div class="layers-head">点位图层</div>
          <div class="layers tags">${keys
            .map((key) => {
              const [name, , color] = categories[key]
              return `<button data-layer="${key}" style="--tone:${color}">${name} <small>${data[key].length}</small></button>`
            })
            .join('')}</div>
          <div class="site-info" hidden></div>
        </div>
        <small class="atlas-credit">${creditText}</small>
      </aside>
      <div class="atlas-stage">
        ${mapCanvas(map, '<g class="sites"></g><g class="measurement"></g>', '<canvas class="lowground-layer" aria-hidden="true"></canvas><canvas class="contour-layer" aria-hidden="true"></canvas><canvas class="grid-layer" aria-hidden="true"></canvas>')}
        <div class="atlas-dock">
          <div class="range-controls">
            <button id="measure" aria-pressed="true">迫击炮测距</button>
            <button id="clear-range" hidden>清除</button>
          </div>
          ${zoomTools}
        </div>
        <div class="atlas-cursor" hidden></div>
      </div>
    </div></section>`
  const find = (selector) => root.querySelector(selector)
  const panel = find('.site-info')
  const readout = find('.reading')
  const sites = find('.sites')
  const toggle = find('#measure')
  const clear = find('#clear-range')
  const gridBtn = find('#toggle-grid')
  const gridCanvas = find('.grid-layer')
  const contourBtn = find('#toggle-contours')
  const contourCanvas = find('.contour-layer')
  const lowGroundBtn = find('#toggle-lowground')
  const lowGroundCanvas = find('.lowground-layer')
  const lowGroundLegend = find('.lowground-legend')
  const cursorBox = find('.atlas-cursor')
  const svgEl = find('.route-map svg')

  function statusBadge(status) {
    if (status === 'low') return '<span class="range-tag is-low">低于最小射程 121m</span>'
    if (status === 'high') return '<span class="range-tag is-high">超出最大射程 700m</span>'
    if (status === 'unreachable') return '<span class="range-tag is-high">超出射界</span>'
    return '<span class="range-tag is-ok">射程内 121–700m</span>'
  }

  function drawRange() {
    toggle.setAttribute('aria-pressed', measuring)
    root.querySelector('.route-map').classList.toggle('ranging', measuring)
    clear.hidden = !points.length
    readout.hidden = !measuring
    const elevA = points[0] ? sampleElev(elevData, map.extent, points[0]) : null
    const elevB = points[1] ? sampleElev(elevData, map.extent, points[1]) : null
    if (points.length < 2) {
      find('.measurement').innerHTML = measurement(points, '')
      const hint = points.length
        ? `点目标点 B（可拖动 A）${elevA != null ? ` · A ${formatElev(elevA)}` : ''}`
        : '点击起点 A，再点目标 B'
      readout.innerHTML = `<div class="reading-num is-idle">—</div><div class="reading-hint">${hint}</div>`
      return
    }
    const { meters, bearing } = measure(...points)
    const sol = mortarRange(meters, elevA, elevB)
    const deg = meters ? String(bearing).padStart(3, '0') + '°' : '—'
    const labelText = !sol.reachable ? '不可达' : `${sol.adjusted} m`
    find('.measurement').innerHTML = measurement(points, labelText)
    let mainNum = ''
    let extra = ''
    if (sol.hasElev) {
      const dhClass = sol.dh > 0 ? 'is-up' : sol.dh < 0 ? 'is-down' : ''
      const adjLabel = sol.reachable ? `修正 ${signed(sol.delta)}` : '修正'
      const adjVal = !sol.reachable
        ? '<div class="reading-num is-unreachable"><strong>不可达</strong></div>'
        : `<div class="reading-num is-adj"><strong>${sol.adjusted}</strong><span>m</span></div>`
      mainNum = `<div class="reading-pair">
        <div class="reading-col">
          <div class="reading-label">平面</div>
          <div class="reading-num is-flat"><strong>${meters}</strong><span>m</span></div>
        </div>
        <div class="reading-col">
          <div class="reading-label">${adjLabel}</div>
          ${adjVal}
        </div>
      </div>`
      extra = `<div class="reading-meta">
        <div><span>高程</span><b>${Math.round(elevA)} → ${Math.round(elevB)} m</b></div>
        <div><span>高差</span><b class="${dhClass}">${signed(sol.dh)} m</b></div>
      </div>`
    } else {
      mainNum = `<div class="reading-num"><strong>${meters}</strong><span>m</span></div>`
      const note = topoSupported ? '正在加载高程数据…' : '该地图暂无等高线/高程数据'
      extra = `<div class="reading-note">${note}</div>`
    }
    readout.innerHTML = `${mainNum}
      <div class="reading-sub"><b>${deg}</b>${statusBadge(sol.status)}</div>
      ${extra}`
  }

  function drawLayers() {
    for (const button of root.querySelectorAll('[data-layer]')) {
      button.setAttribute('aria-pressed', visible.has(button.dataset.layer))
    }
    sites.innerHTML = [...visible]
      .map((key) => {
        const [name, , color] = categories[key]
        return data[key]
          .map(
            ([x, y], i) => `<g transform="translate(${x} ${y})">
        <g class="map-symbol site-dot" data-site="${key}" data-index="${i}" fill="${color}">
        <title>${name}</title><circle class="hit" r="10" fill="transparent"/><circle class="dot" r="4.5"/></g></g>`,
          )
          .join('')
      })
      .join('')
  }

  function closeSite() {
    panel.hidden = true
    sites.querySelector('.picked')?.classList.remove('picked')
  }

  function tap(point, target) {
    const marker = target.closest('[data-site]')
    const wasSelected = marker?.classList.contains('picked')
    closeSite()
    if (measuring) {
      if (points.length === 2) points.length = 0
      points.push(point)
      drawRange()
      return
    }
    if (!marker || wasSelected) return
    const { site, index } = marker.dataset
    const [name, , , description] = categories[site]
    const [x, y] = data[site][index]
    const elev = sampleElev(elevData, map.extent, [x, y])
    marker.classList.add('picked')
    panel.hidden = false
    panel.innerHTML = `<button aria-label="关闭点位">×</button><b>${name} · ${Number(index) + 1}</b>
      <p>${description}</p><small>X ${x}　Y ${y} m${elev != null ? `　${formatElev(elev)}` : ''}</small>`
    panel.querySelector('button').onclick = closeSite
  }

  const controls = mapControls(root, map, {
    fill: true,
    tap,
    drag(index, point) {
      points[index] = point
      drawRange()
    },
    onView(view) {
      drawLowGround(lowGroundCanvas, lowGroundData, map.extent, view, topoSupported && showLowGround)
      drawContours(contourCanvas, contourData, map.extent, view, topoSupported && showContours)
      drawGrid(gridCanvas, map.extent, view, showGrid)
    },
  })

  svgEl.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return
    const pt = controls.position(e)
    const elev = sampleElev(elevData, map.extent, pt)
    const pit = showLowGround && lowGroundData ? findNearestPit(lowGroundData, map.extent, pt) : null
    const cell = showGrid ? gridCellLabel(map.extent, pt) : ''
    cursorBox.hidden = false
    let text = `${cell ? cell + ' · ' : ''}X ${Math.round(pt[0])}  Y ${Math.round(pt[1])}${elev != null ? ` · ${formatElev(elev)}` : ''}`
    if (pit) {
      text += ` · ${pit.hilltop ? '山顶凹坑' : '封闭凹坑'} ${pit.depth.toFixed(1)}m (${pit.sheltered}/8遮挡)`
    }
    cursorBox.textContent = text
  })
  svgEl.addEventListener('pointerleave', () => {
    cursorBox.hidden = true
  })

  find('#tactical-map').onchange = (e) => {
    current = e.target.value
    tactical(root)
  }
  toggle.onclick = () => {
    closeSite()
    measuring = !measuring
    points.length = 0
    drawRange()
  }
  clear.onclick = () => {
    points.length = 0
    drawRange()
  }
  function ensureContours() {
    if (!topoSupported || !showContours) {
      drawContours(contourCanvas, contourData, map.extent, controls.getView(), false)
      return
    }
    if (contourData) {
      drawContours(contourCanvas, contourData, map.extent, controls.getView(), true)
      return
    }
    loadContours(mapKey, map.extent).then((loaded) => {
      if (!contourCanvas.isConnected) return
      contourData = loaded
      drawContours(contourCanvas, contourData, map.extent, controls.getView(), showContours)
    })
  }
  gridBtn.onclick = () => {
    showGrid = !showGrid
    try {
      localStorage.setItem('tactical-grid', showGrid ? '1' : '0')
    } catch {}
    gridBtn.setAttribute('aria-checked', showGrid)
    drawGrid(gridCanvas, map.extent, controls.getView(), showGrid)
  }
  if (contourBtn) {
    contourBtn.onclick = () => {
      showContours = !showContours
      try {
        localStorage.setItem('tactical-contours', showContours ? '1' : '0')
      } catch {}
      contourBtn.setAttribute('aria-checked', showContours)
      ensureContours()
    }
  }
  function updateLowGroundLegend() {
    if (!lowGroundLegend) return
    lowGroundLegend.hidden = !showLowGround
    if (!showLowGround) return
    const spans = lowGroundLegend.querySelectorAll('.lowground-scale span')
    const hillEl = lowGroundLegend.querySelector('.lg-hill-count')
    const otherEl = lowGroundLegend.querySelector('.lg-other-count')
    if (lowGroundData) {
      spans[0].textContent = `浅凹 ${lowGroundData.lo.toFixed(1)}m`
      spans[2].textContent = `深坑 ≥${lowGroundData.hi}m`
      hillEl.textContent = `山顶凹坑 ${lowGroundData.hilltopCount}`
      otherEl.textContent = `封闭凹坑 ${lowGroundData.otherCount}`
    } else {
      spans[0].textContent = '浅凹'
      spans[2].textContent = '计算中…'
      hillEl.textContent = '山顶凹坑'
      otherEl.textContent = '封闭凹坑'
    }
  }
  function computeAndDrawLowGround() {
    if (!lowGroundCanvas.isConnected || !showLowGround || !elevData) return
    lowGroundData = getLowGround(mapKey, elevData)
    updateLowGroundLegend()
    drawLowGround(lowGroundCanvas, lowGroundData, map.extent, controls.getView(), showLowGround)
  }
  function ensureLowGround() {
    updateLowGroundLegend()
    if (!topoSupported || !showLowGround) {
      drawLowGround(lowGroundCanvas, lowGroundData, map.extent, controls.getView(), false)
      return
    }
    if (lowGroundData) {
      drawLowGround(lowGroundCanvas, lowGroundData, map.extent, controls.getView(), true)
      return
    }
    if (elevData) {
      setTimeout(computeAndDrawLowGround, 0)
      return
    }
    loadElev(mapKey).then((loaded) => {
      if (!lowGroundCanvas.isConnected) return
      elevData = loaded
      drawRange()
      setTimeout(computeAndDrawLowGround, 0)
    })
  }
  if (lowGroundBtn) {
    lowGroundBtn.onclick = () => {
      showLowGround = !showLowGround
      try {
        localStorage.setItem('tactical-lowground', showLowGround ? '1' : '0')
      } catch {}
      lowGroundBtn.setAttribute('aria-checked', showLowGround)
      ensureLowGround()
    }
  }
  find('.layers').onclick = (e) => {
    const key = e.target.closest('button')?.dataset.layer
    if (!key) return
    closeSite()
    if (visible.has(key)) visible.delete(key)
    else visible.add(key)
    drawLayers()
  }

  drawLayers()
  drawRange()

  if (topoSupported) {
    loadElev(mapKey).then((loaded) => {
      if (!contourCanvas.isConnected) return
      elevData = loaded
      drawRange()
      if (showLowGround) ensureLowGround()
    })
    if (showContours) ensureContours()
    if (showLowGround) updateLowGroundLegend()
  }
}
