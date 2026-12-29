import { battleMap } from './stats.js'
import { mapCanvas, mapControls, zoomTools } from './map.js'
import { weaponIcon } from './weapons.js'
import { accuracy } from './shooting.js'

export function weaponStats(games) {
  const totals = new Map()
  for (const guns of games) {
    for (const [name, gun] of Object.entries(guns)) {
      const row = totals.get(name) ?? { games: 0, kills: 0, damage: 0 }
      row.games++
      row.kills += gun.kills
      row.damage += gun.damage
      if (gun.shots > 0 && Number.isInteger(gun.hits)) {
        row.shots = (row.shots ?? 0) + gun.shots
        row.hits = (row.hits ?? 0) + gun.hits
      }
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
  { key: 'driver', num: 1, label: '主驾', hex: '#ffbc27', low: '#3b3019', high: '#ffbc27', inkHigh: '#121212' },
  { key: 'front', num: 2, label: '副驾', hex: '#63bfff', low: '#1b2d3b', high: '#48a4e6', inkHigh: '#0c1116' },
  { key: 'rearL', num: 3, label: '左后', hex: '#52ee9f', low: '#173226', high: '#35c97f', inkHigh: '#0b140f' },
  { key: 'rearR', num: 4, label: '右后', hex: '#ff8a73', low: '#38201d', high: '#e86f58', inkHigh: '#140c0a' },
]

function mixHex(a, b, t) {
  const c = Math.max(0, Math.min(1, t))
  const parse = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
  const [r1, g1, b1] = parse(a)
  const [r2, g2, b2] = parse(b)
  const hex = (n) => Math.round(n).toString(16).padStart(2, '0')
  return '#' + hex(r1 + (r2 - r1) * c) + hex(g1 + (g2 - g1) * c) + hex(b1 + (b2 - b1) * c)
}

function carSeatHUD(name, seats, byTrips, isSecond, escape) {
  const field = byTrips ? 'trips' : 'meters'
  const total = seats.reduce((sum, s) => sum + s[field], 0)
  const peak = Math.max(1, ...seats.map((s) => s[field]))
  if (!total) return ''
  const fav = seats.reduce((best, s, i) => (s[field] > seats[best][field] ? i : best), 0)
  const pads = [
    { x: 40, y: 78, w: 46, h: 42 },
    { x: 94, y: 78, w: 46, h: 42 },
    { x: 40, y: 128, w: 46, h: 42 },
    { x: 94, y: 128, w: 46, h: 42 },
  ]
  const seatSvg = SEAT_META.map((meta, i) => {
    const val = seats[i][field]
    const ratio = val ? Math.pow(val / peak, 0.72) : 0
    const fill = val ? mixHex(meta.low, meta.high, ratio) : '#20242c'
    const stroke = i === fav ? meta.hex : val ? mixHex('#383e4a', meta.hex, 0.55) : '#303540'
    const ink = ratio > 0.58 ? meta.inkHigh : '#eef1f6'
    const pct = total ? Math.round((val * 100) / total) : 0
    const p = pads[i]
    const tip = `${meta.num}号位 ${meta.label} · ${fmtKm(seats[i].meters)} · ${seats[i].trips} 次 (${pct}%)`
    return `<g>
      <title>${tip}</title>
      <rect x="${p.x}" y="${p.y}" width="${p.w}" height="${p.h}" rx="7" fill="${fill}" stroke="${stroke}" stroke-width="${i === fav ? 2.5 : 1.5}"/>
      <text x="${p.x + p.w / 2}" y="${p.y + 18}" text-anchor="middle" fill="${ink}" font-family="Barlow, sans-serif" font-size="13" font-weight="700">${pct}%</text>
      <text x="${p.x + p.w / 2}" y="${p.y + 33}" text-anchor="middle" fill="${ink}" font-family="PingFang SC, sans-serif" font-size="10" font-weight="700">${meta.num} ${meta.label}</text>
    </g>`
  }).join('')
  const legend = SEAT_META.map((meta, i) => {
    const val = seats[i][field]
    const pct = total ? Math.round((val * 100) / total) : 0
    const detail = byTrips ? seats[i].trips + ' 次' : fmtKm(seats[i].meters)
    return `<div class="seat-stat${i === fav ? ' is-top' : ''}">
      <span class="seat-dot" style="background:${meta.hex}"></span>
      <span class="seat-name">${meta.num} ${meta.label}</span>
      <b>${pct}%</b>
      <small>${detail}</small>
    </div>`
  }).join('')
  return `<div class="seat-card${isSecond ? ' is-second' : ''}">
    <div class="seat-head"><b>${escape(name)}</b><span style="color:${SEAT_META[fav].hex}">常坐 ${SEAT_META[fav].label}</span></div>
    <div class="car-hud-wrap">
      <svg class="car-svg" viewBox="0 0 180 220" role="img" aria-label="${escape(name)} 载具常坐位置热力图">
        <!-- Tires -->
        <rect x="14" y="42" width="13" height="36" rx="5" fill="#0d0f13" stroke="#474e5d" stroke-width="1.5"/>
        <rect x="153" y="42" width="13" height="36" rx="5" fill="#0d0f13" stroke="#474e5d" stroke-width="1.5"/>
        <rect x="14" y="144" width="13" height="36" rx="5" fill="#0d0f13" stroke="#474e5d" stroke-width="1.5"/>
        <rect x="153" y="144" width="13" height="36" rx="5" fill="#0d0f13" stroke="#474e5d" stroke-width="1.5"/>
        <!-- Side mirrors -->
        <path d="M27 72 L12 68 L14 78 L27 78 Z" fill="#2b303c" stroke="#535a6b" stroke-width="1.2"/>
        <path d="M153 72 L168 68 L166 78 L153 78 Z" fill="#2b303c" stroke="#535a6b" stroke-width="1.2"/>
        <!-- Chassis silhouette -->
        <path d="M52 14 C72 8 108 8 128 14 C146 20 156 36 156 58 L156 176 C156 196 144 208 124 210 L56 210 C36 208 24 196 24 176 L24 58 C24 36 34 20 52 14 Z" fill="#1e222b" stroke="#535a6b" stroke-width="2"/>
        <!-- Hood crease & headlights -->
        <path d="M46 22 Q90 15 134 22" fill="none" stroke="#363c4b" stroke-width="1.5"/>
        <rect x="38" y="18" width="24" height="5" rx="2.5" fill="#ffe28a"/>
        <rect x="118" y="18" width="24" height="5" rx="2.5" fill="#ffe28a"/>
        <!-- Front windshield -->
        <path d="M37 52 Q90 42 143 52 L138 69 Q90 62 42 69 Z" fill="#11141a" stroke="#3b4252" stroke-width="1.3"/>
        <!-- Cabin floor -->
        <rect x="34" y="72" width="112" height="104" rx="10" fill="#13161c" stroke="#2d323e" stroke-width="1.2"/>
        <!-- Seats -->
        ${seatSvg}
        <!-- Rear glass -->
        <path d="M42 180 Q90 186 138 180 L142 195 Q90 201 38 195 Z" fill="#11141a" stroke="#3b4252" stroke-width="1.3"/>
        <!-- Taillights -->
        <rect x="39" y="203" width="24" height="4" rx="2" fill="#e0584a"/>
        <rect x="117" y="203" width="24" height="4" rx="2" fill="#e0584a"/>
      </svg>
      <div class="seat-legend">${legend}</div>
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
    const shooting = gunMetric === 'accuracy'
    const games = ['mine', 'other'].map((side) => rows
      .map((row) => row[side])
      .filter((profile) => profile?.guns && (!shooting || profile.hasShooting))
      .map((profile) => profile.guns))
    const stats = games.map(weaponStats)
    const guns = [...new Set(stats.flatMap((s) => [...s.keys()]))]
      .filter((name) => !shooting || stats.some((s) => s.get(name)?.shots))
    if (!guns.length && !shooting) {
      body.innerHTML = '<p class="empty">暂无枪械记录</p>'
      return
    }
    const metricButtons = [
      ['games', '使用率'],
      ['kills', '击杀'],
      ['damage', '伤害'],
      ['accuracy', '命中率'],
    ]
    const value = (name, i) => {
      const gun = stats[i].get(name)
      if (shooting) return accuracy(gun) ?? 0
      const total = gun?.[gunMetric] ?? 0
      return gunMetric === 'games' ? (total * 100) / (games[i].length || 1) : total
    }
    guns.sort((a, b) => value(b, 0) - value(a, 0) || value(b, 1) - value(a, 1))
    const max =
      gunMetric === 'games' || shooting ? 100 : Math.max(1, ...guns.flatMap((name) => [value(name, 0), value(name, 1)]))
    body.innerHTML = `
      <div class="sub-metrics"><div class="tags">${metricButtons
        .map(([k, label]) => `<button data-stat="${k}" aria-pressed="${k === gunMetric}">${label}</button>`)
        .join('')}</div></div>
      <div class="gun-legend">${names.map((name, i) => `<span>${escape(name)} · ${games[i].length} 局</span>`).join('')}</div>
      ${shooting ? '<p class="gun-note">命中发数 / 开火发数 · 仅统计有逐发记录的对局，含补枪</p>' : ''}
      <div class="gun-list">${guns
        .slice(0, expanded ? guns.length : 6)
        .map((name) => {
          const icon = weaponIcon(name)
          const gunImg = icon ? `<img class="kf-icon kf-list" src="${icon}" alt="" loading="lazy">` : ''
          const bars = names
            .map((_, i) => {
              const n = value(name, i)
              const gun = stats[i].get(name)
              let text = Math.round(n)
              if (gunMetric === 'games') text = `${gun?.games ?? 0} 局 · ${n.toFixed(1)}%`
              if (shooting) text = gun?.shots ? `${gun.hits} / ${gun.shots} · ${n.toFixed(1)}%` : '—'
              return `<div><i style="--width:${(100 * n) / max}%"></i><span>${games[i].length ? text : '—'}</span></div>`
            })
            .join('')
          return `<div class="gun"><b class="gun-label">${gunImg}<span>${escape(name)}</span></b><div>${bars}</div></div>`
        })
        .join('') || '<p class="empty">暂无逐发射击记录</p>'}</div>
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
        const list = [...stats[i].entries()]
        const drive = list.reduce((s, [, v]) => s + v.drive, 0)
        const ride = list.reduce((s, [, v]) => s + v.ride, 0)
        const top = list.reduce((m, [, v]) => Math.max(m, v.maxSpeed), 0)
        const favCar = [...list].sort((a, b) => b[1].drive - a[1].drive || b[1].trips - a[1].trips)[0]?.[0] || '—'
        return `<div class="veh-summary-card${i === 1 ? ' is-second' : ''}">
          <div class="veh-summary-head"><b>${escape(name)}</b><small>${escape(favCar)}</small></div>
          <div class="veh-summary-nums">
            <span><em>驾</em>${fmtKm(drive)}</span>
            <span><em>乘</em>${fmtKm(ride)}</span>
            <span><em>极速</em>${top ? top + ' km/h' : '—'}</span>
          </div>
        </div>`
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
      <div class="veh-summary-grid">${summary}</div>
      ${seatSection}
      <div class="gun-list veh-list">${cars
        .slice(0, expanded ? cars.length : 6)
        .map((name) => {
          const bars = names
            .map((_, i) => {
              const n = value(name, i)
              return `<div><i style="--width:${(100 * n) / max}%"></i><span>${games[i].length ? format(n) : '—'}</span></div>`
            })
            .join('')
          return `<div class="gun"><b class="veh-label"><img class="kf-icon kf-veh" src="/icons/kf-vehicle.webp" alt="" loading="lazy"><span>${escape(name)}</span></b><div>${bars}</div></div>`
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
