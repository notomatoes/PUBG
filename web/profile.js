import { battleMap } from './stats.js'
import { mapCanvas, mapControls, zoomTools } from './map.js'

export function weaponStats(games) {
  const totals = new Map()
  for (const guns of games) {
    for (const [name, gun] of Object.entries(guns)) {
      const row = totals.get(name) ?? { games: 0, kills: 0, damage: 0 }
      row.games++
      row.kills += gun.kills
      row.damage += gun.damage
      totals.set(name, row)
    }
  }
  return totals
}

export function vehicleStats(games) {
  const totals = new Map()
  for (const vehicles of games) {
    for (const [name, v] of Object.entries(vehicles)) {
      const row = totals.get(name) ?? { games: 0, drive: 0, ride: 0, drives: 0, trips: 0, maxSpeed: 0 }
      row.games++
      row.drive += v.drive || 0
      row.ride += v.ride || 0
      row.drives += v.drives || 0
      row.trips += v.trips || 0
      if ((v.maxSpeed || 0) > row.maxSpeed) row.maxSpeed = v.maxSpeed
      totals.set(name, row)
    }
  }
  return totals
}

export function seatStats(games) {
  const seats = [
    { meters: 0, trips: 0 },
    { meters: 0, trips: 0 },
    { meters: 0, trips: 0 },
    { meters: 0, trips: 0 },
  ]
  for (const list of games) {
    for (let i = 0; i < 4; i++) {
      seats[i].meters += list?.[i]?.meters || 0
      seats[i].trips += list?.[i]?.trips || 0
    }
  }
  return seats
}

const SEAT_META = [
  { key: 'driver', num: 1, label: '主驾', color: '255,188,39', hex: '#ffbc27' },
  { key: 'front', num: 2, label: '副驾', color: '116,201,255', hex: '#74c9ff' },
  { key: 'rearL', num: 3, label: '左后', color: '82,238,159', hex: '#52ee9f' },
  { key: 'rearR', num: 4, label: '右后', color: '255,147,126', hex: '#ff937e' },
]

function carSeatHUD(name, seats, byTrips, isSecond, escape) {
  const field = byTrips ? 'trips' : 'meters'
  const total = seats.reduce((sum, s) => sum + s[field], 0)
  const peak = Math.max(1, ...seats.map((s) => s[field]))
  if (!total) return ''
  const fav = seats.reduce((best, s, i) => (s[field] > seats[best][field] ? i : best), 0)
  const cells = SEAT_META.map((meta, i) => {
    const val = seats[i][field]
    const pct = total ? Math.round((val * 100) / total) : 0
    const alpha = val ? (0.2 + 0.72 * (val / peak)).toFixed(2) : '0.07'
    const detail = byTrips ? seats[i].trips + ' 次' : fmtKm(seats[i].meters)
    const tip = `${meta.num}号位 ${meta.label} · ${fmtKm(seats[i].meters)} · ${seats[i].trips} 次 (${pct}%)`
    return `<div class="seat-cell${i === fav ? ' is-top' : ''}" style="--seat-rgb:${meta.color};--seat-hex:${meta.hex};--heat:${alpha}" title="${tip}">
      <span class="seat-label"><em>${meta.num}</em>${meta.label}</span>
      <strong>${pct}%</strong>
      <small>${detail}</small>
    </div>`
  }).join('')
  return `<div class="seat-card${isSecond ? ' is-second' : ''}">
    <div class="seat-head"><b>${escape(name)}</b><span>常坐 ${SEAT_META[fav].label}</span></div>
    <div class="car-hud" role="img" aria-label="${escape(name)} 载具常坐位置热力图">
      <i class="car-wheel fl" aria-hidden="true"></i>
      <i class="car-wheel fr" aria-hidden="true"></i>
      <i class="car-wheel rl" aria-hidden="true"></i>
      <i class="car-wheel rr" aria-hidden="true"></i>
      <div class="car-chassis">
        <div class="car-hood" aria-hidden="true"><span></span><span></span></div>
        <div class="car-cabin">${cells}</div>
        <div class="car-trunk" aria-hidden="true"></div>
      </div>
    </div>
  </div>`
}

const fmtKm = (meters) => (meters >= 1000 ? (meters / 1000).toFixed(1) + ' km' : Math.round(meters) + ' m')

function arsenalCard(root, rows, names, escape) {
  let tab = 'guns'
  let gunMetric = 'games'
  let carMetric = 'drive'
  let expanded = false

  function renderGuns(body) {
    const games = [rows.map((r) => r.mine?.guns).filter(Boolean), rows.map((r) => r.other?.guns).filter(Boolean)]
    const stats = games.map(weaponStats)
    const guns = [...new Set(stats.flatMap((s) => [...s.keys()]))]
    if (!guns.length) {
      body.innerHTML = '<p class="empty">暂无枪械记录</p>'
      return
    }
    const metricButtons = [
      ['games', '使用率'],
      ['kills', '击杀'],
      ['damage', '伤害'],
    ]
    const value = (name, i) => {
      const total = stats[i].get(name)?.[gunMetric] ?? 0
      return gunMetric === 'games' ? (total * 100) / (games[i].length || 1) : total
    }
    guns.sort((a, b) => value(b, 0) - value(a, 0) || value(b, 1) - value(a, 1))
    const max =
      gunMetric === 'games' ? 100 : Math.max(1, ...guns.flatMap((name) => [value(name, 0), value(name, 1)]))
    body.innerHTML = `
      <div class="sub-metrics"><div class="tags">${metricButtons
        .map(([k, label]) => `<button data-stat="${k}" aria-pressed="${k === gunMetric}">${label}</button>`)
        .join('')}</div></div>
      <div class="gun-legend">${names.map((name, i) => `<span>${escape(name)} · ${games[i].length} 局</span>`).join('')}</div>
      <div class="gun-list">${guns
        .slice(0, expanded ? guns.length : 6)
        .map((name) => {
          const bars = names
            .map((_, i) => {
              const n = value(name, i)
              const text =
                gunMetric === 'games' ? `${stats[i].get(name)?.games ?? 0} 局 · ${n.toFixed(1)}%` : Math.round(n)
              return `<div><i style="--width:${(100 * n) / max}%"></i><span>${games[i].length ? text : '—'}</span></div>`
            })
            .join('')
          return `<div class="gun"><b>${escape(name)}</b><div>${bars}</div></div>`
        })
        .join('')}</div>
      <button class="more-guns" data-expand ${guns.length <= 6 ? 'hidden' : ''}>${
        expanded ? '收起' : '全部枪械 · ' + guns.length
      }</button>`
  }

  function renderVehicles(body) {
    const games = [
      rows.map((r) => r.mine?.vehicles).filter((v) => v && Object.keys(v).length),
      rows.map((r) => r.other?.vehicles).filter((v) => v && Object.keys(v).length),
    ]
    const stats = games.map(vehicleStats)
    const cars = [...new Set(stats.flatMap((s) => [...s.keys()]))]
    if (!cars.length) {
      body.innerHTML = '<p class="empty">暂无载具记录</p>'
      return
    }
    const metricButtons = [
      ['drive', '驾驶里程'],
      ['ride', '乘车里程'],
      ['trips', '次数'],
      ['maxSpeed', '极速'],
    ]
    const value = (name, i) => stats[i].get(name)?.[carMetric] ?? 0
    cars.sort((a, b) => value(b, 0) - value(a, 0) || value(b, 1) - value(a, 1))
    const max = Math.max(1, ...cars.flatMap((name) => [value(name, 0), value(name, 1)]))
    const format = (n) => {
      if (carMetric === 'drive' || carMetric === 'ride') return fmtKm(n)
      if (carMetric === 'maxSpeed') return n ? Math.round(n) + ' km/h' : '—'
      return n + ' 次'
    }
    const summary = names
      .map((name, i) => {
        const list = [...stats[i].values()]
        const drive = list.reduce((s, v) => s + v.drive, 0)
        const ride = list.reduce((s, v) => s + v.ride, 0)
        const top = list.reduce((m, v) => Math.max(m, v.maxSpeed), 0)
        return `<span>${escape(name)} · 驾 ${fmtKm(drive)} / 乘 ${fmtKm(ride)}${top ? ' · ' + top + ' km/h' : ''}</span>`
      })
      .join('')
    const seatLists = [
      rows.map((r) => r.mine?.seats).filter(Boolean),
      rows.map((r) => r.other?.seats).filter(Boolean),
    ]
    const seatTotals = seatLists.map(seatStats)
    const seatByTrips = carMetric === 'trips'
    const seatHtml = names
      .map((name, i) => carSeatHUD(name, seatTotals[i], seatByTrips, i === 1, escape))
      .filter(Boolean)
      .join('')
    const seatSection = seatHtml
      ? `<div class="seat-section"><div class="seat-section-title"><span>常坐座位</span><small>${
          seatByTrips ? '按乘车次数占比' : '按载具里程占比'
        }</small></div><div class="seat-grid">${seatHtml}</div></div>`
      : ''
    body.innerHTML = `
      <div class="sub-metrics"><div class="tags">${metricButtons
        .map(([k, label]) => `<button data-car-stat="${k}" aria-pressed="${k === carMetric}">${label}</button>`)
        .join('')}</div></div>
      <div class="gun-legend">${summary}</div>
      ${seatSection}
      <div class="gun-list">${cars
        .slice(0, expanded ? cars.length : 6)
        .map((name) => {
          const bars = names
            .map((_, i) => {
              const n = value(name, i)
              return `<div><i style="--width:${(100 * n) / max}%"></i><span>${games[i].length ? format(n) : '—'}</span></div>`
            })
            .join('')
          return `<div class="gun"><b>${escape(name)}</b><div>${bars}</div></div>`
        })
        .join('')}</div>
      <button class="more-guns" data-expand ${cars.length <= 6 ? 'hidden' : ''}>${
        expanded ? '收起' : '全部载具 · ' + cars.length
      }</button>`
  }

  function render() {
    root.innerHTML = `<div class="heading"><h2><span class="tab-switch">
      <button type="button" data-arsenal="guns" aria-pressed="${tab === 'guns'}">常用枪械</button>
      <button type="button" data-arsenal="vehicles" aria-pressed="${tab === 'vehicles'}">常用载具</button>
      </span></h2></div><div class="arsenal-body"></div>`
    const body = root.querySelector('.arsenal-body')
    if (tab === 'guns') renderGuns(body)
    else renderVehicles(body)
  }

  root.onclick = (event) => {
    const btn = event.target.closest('button')
    if (!btn) return
    if (btn.dataset.arsenal) {
      tab = btn.dataset.arsenal
      expanded = false
    } else if (btn.dataset.expand !== undefined) expanded = !expanded
    else if (btn.dataset.stat) gunMetric = btn.dataset.stat
    else if (btn.dataset.carStat) carMetric = btn.dataset.carStat
    else return
    render()
  }
  render()
}

// Divide each observed interval between its endpoints. Stationary samples
// retain their time, while item pickups at the same instant add no weight.
export function dwellSamples(tracks) {
  const points = []
  for (const segment of tracks) {
    for (let i = 1; i < segment.length; i++) {
      const [x, y, start] = segment[i - 1]
      const [nextX, nextY, end] = segment[i]
      const seconds = end - start
      if (seconds > 0 && seconds <= 30) {
        points.push([x, y, seconds / 2], [nextX, nextY, seconds / 2])
      }
    }
  }
  return points
}

function heatImage(samples, extent) {
  const canvas = document.createElement('canvas')
  const size = 768
  canvas.width = canvas.height = size
  const context = canvas.getContext('2d')
  const radius = Math.round(Math.min(34, (size * 155) / extent))
  const weights = new Float32Array(size * size)
  for (const [x, y, weight] of samples) {
    const cx = Math.round((x * size) / extent)
    const cy = Math.round((y * size) / extent)
    for (let j = Math.max(0, cy - radius); j <= Math.min(size - 1, cy + radius); j++) {
      for (let i = Math.max(0, cx - radius); i <= Math.min(size - 1, cx + radius); i++) {
        const t = 1 - ((i - cx) ** 2 + (j - cy) ** 2) / (radius * radius)
        if (t > 0) weights[j * size + i] += t * t * weight
      }
    }
  }
  const pixels = context.createImageData(size, size)
  const peak = weights.reduce((max, n) => Math.max(max, n), 1)
  const ramp = [
    [31, 156, 255],
    [49, 241, 220],
    [255, 232, 60],
    [255, 118, 24],
    [255, 44, 40],
  ]
  weights.forEach((value, i) => {
    if (!value) return
    const t = Math.min(3.999, 4 * Math.sqrt(value / peak))
    const k = Math.floor(t)
    for (let c = 0; c < 3; c++) {
      pixels.data[4 * i + c] = ramp[k][c] + (ramp[k + 1][c] - ramp[k][c]) * (t - k)
    }
    pixels.data[4 * i + 3] = Math.min(234, t * 200)
  })
  context.putImageData(pixels, 0, 0)
  return canvas.toDataURL()
}

function heatmap(root, games) {
  const maps = new Map()
  for (const { map, mine } of games) {
    if (!mine?.tracks.length || !battleMap(map)) continue
    if (!maps.has(map)) maps.set(map, [])
    maps.get(map).push(mine)
  }
  if (!maps.size) {
    root.innerHTML = '<p class="empty">此范围暂无匹配或排位轨迹</p>'
    return
  }
  const options = [...maps.keys()].sort((a, b) => maps.get(b).length - maps.get(a).length)
  let key = options[0]
  let mode = 'dwell'
  function render() {
    const map = battleMap(key)
    const records = maps.get(key)
    const tracks = records.flatMap((r) => r.tracks)
    const landings = records.filter((r) => r.landing).map((r) => [...r.landing, 1])
    root.innerHTML = `<div class="heading"><h2>地图热力</h2>
      <select aria-label="热力图地图">${options
        .map(
          (id) =>
            `<option value="${id}" ${id === key ? 'selected' : ''}>${battleMap(id).name} · ${maps.get(id).length} 局</option>`,
        )
        .join('')}</select></div>
      <div class="heat-tools"><div class="tags"><button data-mode="dwell">停留</button>
        <button data-mode="drop">落点</button><button data-mode="path">转移</button></div>${zoomTools}</div>
      ${mapCanvas(map, '<g class="heat-overlay"></g>')}<div class="heat-key"></div>`
    mapControls(root, map)
    const layer = root.querySelector('.heat-overlay')
    const keyBar = root.querySelector('.heat-key')
    function paint() {
      for (const button of root.querySelectorAll('[data-mode]')) {
        button.setAttribute('aria-pressed', button.dataset.mode === mode)
      }
      if (mode === 'path') {
        layer.innerHTML = tracks
          .map((s) => `<polyline points="${s.map(([x, y]) => x + ',' + y).join(' ')}"/>`)
          .join('')
        keyBar.textContent = records.length + ' 局 · 落地后路线'
      } else {
        const samples = mode === 'drop' ? landings : dwellSamples(tracks)
        layer.innerHTML = samples.length
          ? `<image width="${map.extent}" height="${map.extent}" href="${heatImage(samples, map.extent)}"/>`
          : ''
        keyBar.innerHTML = samples.length ? '低 <i></i> 高' : '暂无位置采样'
      }
    }
    root.querySelector('select').onchange = (e) => {
      key = e.target.value
      render()
    }
    root.querySelector('.tags').onclick = (e) => {
      if (!e.target.dataset.mode) return
      mode = e.target.dataset.mode
      paint()
    }
    paint()
  }
  render()
}

export async function showProfile(root, matches, names, request, escape) {
  const params = new URLSearchParams({ profile: names[0] })
  if (names[1]) params.set('vs', names[1])
  root.innerHTML = '<p class="empty">正在读取玩家档案…</p>'
  let result
  try {
    result = await request(null, null, '?' + params)
  } catch {
    root.innerHTML = '<button class="empty">档案读取失败，点击重试</button>'
    root.firstChild.onclick = () => showProfile(root, matches, names, request, escape)
    return
  }
  if (!root.isConnected) return
  const games = matches.map((m) => ({ map: m.map, ...result.games[m.id] }))
  root.innerHTML = '<section class="card heat"></section><section class="card weapons"></section>'
  heatmap(root.querySelector('.heat'), games)
  arsenalCard(root.querySelector('.weapons'), games, names, escape)
}
