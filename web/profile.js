import { battleMap } from './stats.js'
import { mapCanvas, mapControls, zoomTools } from './map.js'
import { vehicleIcon, weaponIcon } from './weapons.js'
import { attachmentChipsHtml, attachmentIcon } from './attachments.js'
import {
  activeHours,
  detailedWeaponStats,
  frequentTeammates,
  habitSummary,
  mapBreakdown,
  modeBreakdown,
  personalBests,
  playstyleTags,
  recentForm,
} from './profile-stats.js'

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

const SEAT_META = [
  { key: 'driver', num: 1, label: '主驾', hex: '#ffbc27', low: '#3b3019', high: '#ffbc27', inkHigh: '#121212' },
  { key: 'front', num: 2, label: '副驾', hex: '#63bfff', low: '#1b2d3b', high: '#48a4e6', inkHigh: '#0c1116' },
  { key: 'rearL', num: 3, label: '左后', hex: '#52ee9f', low: '#173226', high: '#35c97f', inkHigh: '#0b140f' },
  { key: 'rearR', num: 4, label: '右后', hex: '#ff8a73', low: '#38201d', high: '#e86f58', inkHigh: '#140c0a' },
]

const DEATH_META = [
  ['alive', '吃鸡存活', '#ffbc27'],
  ['byplayer', '玩家击杀', '#ff7a6b'],
  ['byzone', '蓝圈淘汰', '#63bfff'],
  ['suicide', '摔落/爆炸', '#c78cff'],
  ['logout', '掉线退出', '#8e95a3'],
  ['other', '其他原因', '#6c7280'],
]

const CAT_COLORS = {
  ar: '#ffbc27',
  dmr: '#63bfff',
  sr: '#ff7a6b',
  smg: '#52ee9f',
  lmg: '#c78cff',
  sg: '#ffa35c',
  pistol: '#9aa2b1',
  other: '#686f7c',
}

const ROUTE_COLORS = ['#ffbc27', '#63bfff', '#52ee9f', '#ff8a73', '#c78cff', '#ffe28a', '#70e1f5', '#ffa35c']

const fmtKm = (meters) => (meters >= 1000 ? (meters / 1000).toFixed(1) + ' km' : Math.round(meters) + ' m')
const fmtNum = (n, d = 0) => (Number.isFinite(n) ? n.toFixed(d) : '—')
const fmtPct = (n, d = 1) => (Number.isFinite(n) ? n.toFixed(d) + '%' : '—')

function mixHex(a, b, t) {
  const c = Math.max(0, Math.min(1, t))
  const parse = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]
  const [r1, g1, b1] = parse(a)
  const [r2, g2, b2] = parse(b)
  const hex = (n) => Math.round(n).toString(16).padStart(2, '0')
  return '#' + hex(r1 + (r2 - r1) * c) + hex(g1 + (g2 - g1) * c) + hex(b1 + (b2 - b1) * c)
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

function stackBar(parts) {
  const total = parts.reduce((s, p) => s + p.value, 0)
  if (!total) return '<div class="pf-stack is-empty"></div>'
  return `<div class="pf-stack">${parts
    .filter((p) => p.value > 0)
    .map(
      (p) =>
        `<span style="width:${(p.value * 100) / total}%;background:${p.color}" title="${p.label} ${p.value} (${((p.value * 100) / total).toFixed(1)}%)"></span>`,
    )
    .join('')}</div>`
}

function carSeatHUD(seats, byTrips) {
  const field = byTrips ? 'trips' : 'meters'
  const total = seats.reduce((sum, s) => sum + s[field], 0)
  const peak = Math.max(1, ...seats.map((s) => s[field]))
  if (!total) return '<p class="empty">暂无座位记录</p>'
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
  return `<div class="car-hud-solo">
    <svg class="car-svg" viewBox="0 0 180 220" role="img" aria-label="载具常坐位置热力图">
      <rect x="14" y="42" width="13" height="36" rx="5" fill="#0d0f13" stroke="#474e5d" stroke-width="1.5"/>
      <rect x="153" y="42" width="13" height="36" rx="5" fill="#0d0f13" stroke="#474e5d" stroke-width="1.5"/>
      <rect x="14" y="144" width="13" height="36" rx="5" fill="#0d0f13" stroke="#474e5d" stroke-width="1.5"/>
      <rect x="153" y="144" width="13" height="36" rx="5" fill="#0d0f13" stroke="#474e5d" stroke-width="1.5"/>
      <path d="M27 72 L12 68 L14 78 L27 78 Z" fill="#2b303c" stroke="#535a6b" stroke-width="1.2"/>
      <path d="M153 72 L168 68 L166 78 L153 78 Z" fill="#2b303c" stroke="#535a6b" stroke-width="1.2"/>
      <path d="M52 14 C72 8 108 8 128 14 C146 20 156 36 156 58 L156 176 C156 196 144 208 124 210 L56 210 C36 208 24 196 24 176 L24 58 C24 36 34 20 52 14 Z" fill="#1e222b" stroke="#535a6b" stroke-width="2"/>
      <path d="M46 22 Q90 15 134 22" fill="none" stroke="#363c4b" stroke-width="1.5"/>
      <rect x="38" y="18" width="24" height="5" rx="2.5" fill="#ffe28a"/>
      <rect x="118" y="18" width="24" height="5" rx="2.5" fill="#ffe28a"/>
      <path d="M37 52 Q90 42 143 52 L138 69 Q90 62 42 69 Z" fill="#11141a" stroke="#3b4252" stroke-width="1.3"/>
      <rect x="34" y="72" width="112" height="104" rx="10" fill="#13161c" stroke="#2d323e" stroke-width="1.2"/>
      ${seatSvg}
      <path d="M42 180 Q90 186 138 180 L142 195 Q90 201 38 195 Z" fill="#11141a" stroke="#3b4252" stroke-width="1.3"/>
      <rect x="39" y="203" width="24" height="4" rx="2" fill="#e0584a"/>
      <rect x="117" y="203" width="24" height="4" rx="2" fill="#e0584a"/>
    </svg>
    <div class="car-hud-side">
      <div class="car-hud-fav">最常坐：<strong style="color:${SEAT_META[fav].hex}">${SEAT_META[fav].num}号 ${SEAT_META[fav].label}</strong></div>
      <div class="seat-legend">${legend}</div>
    </div>
  </div>`
}

function recordTile(item, escape, clock, timestamp) {
  const mapName = item.match ? battleMap(item.match.map)?.name || item.match.map.replace('_Main', '') : ''
  const valText =
    item.unit === 'time' ? clock(item.value) : `${Number.isInteger(item.value) ? item.value : Math.round(item.value)}${item.unit}`
  return `<button type="button" class="pf-record" data-match="${escape(item.match.id)}">
    <small>${escape(item.label)}</small>
    <b>${escape(valText)}</b>
    <span>${escape(mapName)} · ${timestamp(item.match.date).slice(0, 5)}</span>
  </button>`
}

function deathLegend(deaths, total) {
  if (!total) return ''
  return `<div class="pf-death-legend">${DEATH_META.filter(([k]) => deaths[k] > 0)
    .map(
      ([k, label, color]) =>
        `<span><i style="background:${color}"></i>${label} <b>${deaths[k]}</b> <em>${((deaths[k] * 100) / total).toFixed(0)}%</em></span>`,
    )
    .join('')}</div>`
}

function renderOverview(el, state, ctx) {
  const { summary, weapons, habits, maps, vehSummary, seats, records, form, mates, hours } = state
  const { escape, clock, timestamp } = ctx
  const tags = playstyleTags({ summary, weapons, habits, vehicles: vehSummary, hours })
  const topGun = [...weapons.guns].sort((a, b) => b.usageRate - a.usageRate || b.kills - a.kills)[0]
  const runnerGuns = [...weapons.guns]
    .sort((a, b) => b.usageRate - a.usageRate || b.kills - a.kills)
    .slice(1, 5)
  const topMap = maps[0]
  const otherMaps = maps.slice(1, 4)
  const topCar = vehSummary.list[0]
  const seatTotal = seats.reduce((s, x) => s + x.meters, 0)
  const favSeatIdx = seatTotal ? seats.reduce((best, s, i) => (s.meters > seats[best].meters ? i : best), 0) : -1
  const deathTotal = Object.values(habits.deaths).reduce((s, n) => s + n, 0)
  const maxFormDmg = Math.max(100, ...form.map((f) => f.damage))

  const tagsHtml = tags.length
    ? `<div class="pf-tags">${tags
        .map((t) => `<span class="pf-tag is-${t.tone}" title="${escape(t.title)}">${escape(t.label)}</span>`)
        .join('')}</div>`
    : ''

  const kpiStrip = `<div class="pf-kpi-strip">
    <div><span>前 10 率</span><b>${habits.brCount ? fmtPct(habits.top10Rate, 0) : '—'}</b></div>
    <div><span>平均排名</span><b>${summary.count ? '#' + (maps.reduce((s, m) => s + m.avgRank * m.count, 0) / summary.count).toFixed(1) : '—'}</b></div>
    <div><span>爆头率</span><b>${summary.kills ? fmtPct(summary.head, 1) : '—'}</b></div>
    <div><span>场均生存</span><b>${summary.count ? clock(habits.avgTime) : '—'}</b></div>
    <div><span>场均移动</span><b>${summary.count ? fmtKm(habits.avgDist) : '—'}</b></div>
    <div title="${weapons.totalShots ? `共记录 ${weapons.totalHits} / ${weapons.totalShots} 发命中` : '暂无逐发记录'}"><span>整体命中率</span><b>${weapons.accuracy != null ? fmtPct(weapons.accuracy, 1) : '—'}</b></div>
  </div>`

  const gunCard = topGun
    ? `<div class="pf-pref-hero">
        <div class="pf-gun-hero-icon">${weaponIcon(topGun.name) ? `<img src="${weaponIcon(topGun.name)}" alt="">` : ''}</div>
        <div class="pf-pref-hero-info">
          <div class="pf-pref-name"><strong>${escape(topGun.name)}</strong><span class="pf-cat">${escape(topGun.categoryShort)}</span></div>
          <div class="pf-pref-nums">
            <span>使用 <b>${fmtPct(topGun.usageRate, 0)}</b></span>
            <span>击杀 <b>${topGun.kills}</b></span>
            <span>伤害 <b>${topGun.damage}</b></span>
            <span>命中 <b>${topGun.accuracy != null ? fmtPct(topGun.accuracy, 1) : '—'}</b></span>
          </div>
          ${
            topGun.topLoadout?.length
              ? `<div class="pf-pref-atts">${attachmentChipsHtml(
                  topGun.topLoadout.map((a) => a.key),
                  escape,
                  { size: 'sm' },
                )}</div>`
              : ''
          }
        </div>
      </div>
      ${stackBar(weapons.categories.map((c) => ({ label: c.label, value: c.damage, color: CAT_COLORS[c.key] || '#888' })))}
      <div class="pf-mini-list">${runnerGuns
        .map(
          (g) => `<div class="pf-mini-row">
            <span class="pf-mini-name">${weaponIcon(g.name) ? `<img class="kf-icon pf-mini-gun" src="${weaponIcon(g.name)}" alt="">` : ''}<b>${escape(g.name)}</b></span>
            <span>${g.games} 局 · ${fmtPct(g.usageRate, 0)}</span>
            <span>${g.kills} 杀</span>
            <span class="accent">${g.accuracy != null ? fmtPct(g.accuracy, 1) : '—'}</span>
          </div>`,
        )
        .join('')}</div>`
    : '<p class="empty">暂无枪械档案数据</p>'

  const mapCard = topMap
    ? `<button type="button" class="pf-map-hero" data-open-map="${escape(topMap.map)}">
        <div class="pf-map-hero-left">
          ${topMap.image ? `<img class="pf-map-thumb" src="${escape(topMap.image)}" alt="">` : ''}
          <div>
            <strong>${escape(topMap.name)}</strong>
            <small>${topMap.count} 局 · 占 ${fmtPct(topMap.share, 0)}${topMap.size ? ' · ' + escape(topMap.size) : ''}</small>
          </div>
        </div>
        <div class="pf-map-hero-nums">
          <span><b>${fmtPct(topMap.winRate, 0)}</b><small>胜率</small></span>
          <span><b>${fmtNum(topMap.kd, 2)}</b><small>K/D</small></span>
          <span><b>${Math.round(topMap.avgDamage)}</b><small>场均伤</small></span>
          <span><b>#${topMap.avgRank.toFixed(1)}</b><small>均名</small></span>
        </div>
      </button>
      <div class="pf-mini-list">${otherMaps
        .map(
          (m) => `<button type="button" class="pf-mini-row is-link" data-open-map="${escape(m.map)}">
            <span class="pf-mini-name">${m.image ? `<img class="pf-mini-map" src="${escape(m.image)}" alt="">` : ''}<b>${escape(m.name)}</b></span>
            <span>${m.count} 局</span>
            <span>胜 ${fmtPct(m.winRate, 0)}</span>
            <span>K/D ${fmtNum(m.kd, 2)}</span>
          </button>`,
        )
        .join('')}</div>`
    : '<p class="empty">暂无地图记录</p>'

  const vehCard = vehSummary.list.length
    ? `<div class="pf-pref-hero is-veh">
        <div class="pf-veh-hero-icon"><img src="${vehicleIcon(topCar.name)}" alt=""></div>
        <div class="pf-pref-hero-info">
          <div class="pf-pref-name"><strong>${escape(topCar.name)}</strong><span class="pf-cat is-blue">常开</span></div>
          <div class="pf-pref-nums">
            <span>主驾 <b>${fmtPct(vehSummary.driveShare, 0)}</b></span>
            <span>驾驶 <b>${fmtKm(vehSummary.drive)}</b></span>
            <span>乘车 <b>${fmtKm(vehSummary.ride)}</b></span>
            <span>极速 <b>${vehSummary.maxSpeed ? vehSummary.maxSpeed + ' km/h' : '—'}</b></span>
          </div>
        </div>
      </div>
      <div class="pf-seat-pills">${SEAT_META.map((meta, i) => {
        const pct = seatTotal ? Math.round((seats[i].meters * 100) / seatTotal) : 0
        return `<span class="pf-seat-pill${i === favSeatIdx ? ' is-fav' : ''}"><i style="background:${meta.hex}"></i>${meta.num} ${meta.label} <b>${pct}%</b></span>`
      }).join('')}</div>
      <div class="pf-move-mini">
        <div class="pf-move-label"><span>移动占比</span><small>步行 ${fmtPct(habits.walkShare, 0)} · 载具 ${fmtPct(habits.rideShare, 0)} · 游泳 ${fmtPct(habits.swimShare, 1)}</small></div>
        ${stackBar([
          { label: '步行', value: habits.walk, color: '#52ee9f' },
          { label: '载具', value: habits.ride, color: '#ffbc27' },
          { label: '游泳', value: habits.swim, color: '#63bfff' },
        ])}
      </div>`
    : `<div class="pf-move-mini" style="margin-top:8px">
        <div class="pf-move-label"><span>移动占比（暂无载具明细）</span><small>步行 ${fmtPct(habits.walkShare, 0)} · 载具 ${fmtPct(habits.rideShare, 0)}</small></div>
        ${stackBar([
          { label: '步行', value: habits.walk, color: '#52ee9f' },
          { label: '载具', value: habits.ride, color: '#ffbc27' },
          { label: '游泳', value: habits.swim, color: '#63bfff' },
        ])}
      </div>`

  const habitCard = `<div class="pf-habit-tiles">
      <div><span>场均治疗</span><b>${fmtNum(habits.avgHeals, 1)}</b><small>总计 ${habits.heals}</small></div>
      <div><span>场均能量</span><b>${fmtNum(habits.avgBoosts, 1)}</b><small>总计 ${habits.boosts}</small></div>
      <div><span>场均救援</span><b>${fmtNum(habits.avgRevives, 2)}</b><small>总计 ${habits.revives}</small></div>
      <div><span>击倒 / 转化</span><b>${fmtNum(habits.avgKnocks, 2)}</b><small>${habits.knockToKillRate != null ? fmtPct(habits.knockToKillRate, 0) : '—'}</small></div>
    </div>
    <div class="pf-move-mini">
      <div class="pf-move-label"><span>阵亡与存活构成</span><small>${habits.brCount} 场大逃杀</small></div>
      ${stackBar(DEATH_META.map(([k, label, color]) => ({ label, value: habits.deaths[k], color })))}
      ${deathLegend(habits.deaths, deathTotal)}
    </div>`

  const formHtml = form.length
    ? `<div class="pf-form-bars">${form
        .map((f) => {
          const h = Math.max(10, Math.round((f.damage * 100) / maxFormDmg))
          const cls = f.isWin ? 'is-win' : f.isTop10 ? 'is-top10' : ''
          const tip = `${battleMap(f.match.map)?.name || ''} · #${f.rank} · ${f.kills}杀 · ${f.damage}伤`
          return `<button type="button" class="pf-form-bar ${cls}" data-match="${escape(f.match.id)}" title="${escape(tip)}">
            <span class="pf-form-col" style="height:${h}%"></span>
            <small>${f.isWin ? '鸡' : f.rank}</small>
          </button>`
        })
        .join('')}</div>`
    : '<p class="empty">暂无对局趋势</p>'

  const matesHtml = mates.length
    ? `<section class="card pf-section">
        <div class="heading"><h2>常排队友</h2><small>点击可切换至该好友档案</small></div>
        <div class="pf-mates-grid">${mates
          .slice(0, 6)
          .map(
            (m) => `<button type="button" class="pf-mate" data-switch-member="${m.member}">
              <span aria-hidden="true" class="avatar a${m.member % 4} tone${m.member}"></span>
              <span class="pf-mate-info"><b>${escape(m.name)}</b><small>${m.count} 局同队 · 胜 ${fmtPct(m.winRate, 0)}</small></span>
              <span class="pf-mate-stat"><b class="accent">${fmtNum(m.kd, 2)}</b><small>K/D</small></span>
            </button>`,
          )
          .join('')}</div>
      </section>`
    : ''

  el.innerHTML = `
    ${tagsHtml}
    ${kpiStrip}
    <div class="pf-pref-grid">
      <section class="card pf-pref">
        <div class="heading"><h2>本命枪械</h2><button type="button" class="pf-link" data-jump="weapons">全部枪械 ›</button></div>
        <div class="pf-pref-body">${gunCard}</div>
      </section>
      <section class="card pf-pref">
        <div class="heading"><h2>拿手地图</h2><button type="button" class="pf-link" data-jump="maps">热力与路线 ›</button></div>
        <div class="pf-pref-body">${mapCard}</div>
      </section>
      <section class="card pf-pref">
        <div class="heading"><h2>载具习惯</h2><button type="button" class="pf-link" data-jump="vehicles">座位与明细 ›</button></div>
        <div class="pf-pref-body">${vehCard}</div>
      </section>
      <section class="card pf-pref">
        <div class="heading"><h2>治疗与生存</h2><button type="button" class="pf-link" data-jump="habits">更多习惯 ›</button></div>
        <div class="pf-pref-body">${habitCard}</div>
      </section>
    </div>
    <div class="pf-mid-grid">
      <section class="card radar"><div class="heading"><h2>能力雷达</h2><small>对比小队平均</small></div>${summary.count ? '' : '<p class="empty">暂无对局</p>'}</section>
      <section class="card pf-highlights">
        <div class="heading"><h2>近期状态 & 个人高光</h2><small>近 ${form.length} 局伤害柱状图（金=吃鸡 / 绿=前10）</small></div>
        <div class="pf-highlights-body">
          ${formHtml}
          <div class="pf-records-grid">${records.slice(0, 8).map((r) => recordTile(r, escape, clock, timestamp)).join('')}</div>
        </div>
      </section>
    </div>
    ${matesHtml}`

  const radarEl = el.querySelector('.radar')
  if (radarEl && summary.count && ctx.mountRadar) {
    ctx.mountRadar(radarEl, ctx.board, ctx.members, ctx.member, escape)
  }
}

function renderWeapons(el, state, ui, ctx) {
  const { weapons } = state
  const { escape, timestamp } = ctx
  if (!weapons.guns.length) {
    el.innerHTML = '<section class="card"><p class="empty">当前筛选范围内暂无枪械使用记录。</p></section>'
    return
  }
  const sortKeys = [
    ['usageRate', '使用率'],
    ['kills', '击杀'],
    ['damage', '伤害'],
    ['accuracy', '命中率'],
    ['headRate', '爆头命中率'],
    ['downedHits', '补枪'],
    ['dmgPerHit', '均发伤害'],
  ]
  const catFilter = ui.weaponCat || 'all'
  const sortBy = ui.weaponSort || 'usageRate'
  const expandedGun = ui.expandedGun || ''
  const filtered = weapons.guns
    .filter((g) => catFilter === 'all' || g.category === catFilter)
    .sort((a, b) => (b[sortBy] ?? -1) - (a[sortBy] ?? -1) || b.damage - a.damage)
  const maxBar = sortBy === 'usageRate' ? 100 : Math.max(1, ...filtered.map((g) => g[sortBy] ?? 0))

  const rowsHtml = filtered
    .map((g) => {
      const icon = weaponIcon(g.name)
      const isOpen = expandedGun === g.name
      const missed = Math.max(0, g.shots - g.hits)
      const bodyHits = Math.max(0, g.hits - g.headHits - g.downedHits)
      const attHtml = g.attSlots?.length
        ? `<div class="pf-att-section">
            <div class="pf-move-label"><span>常用配件</span><small>按开火发数统计各槽位占比（悬停查看名称）</small></div>
            <div class="pf-att-grid">${g.attSlots
              .map((slot) => {
                const topIcon = attachmentIcon(slot.top.key)
                const headVisual = topIcon
                  ? `<img class="att-icon is-lg" src="${topIcon}" alt="${escape(slot.top.label)}" loading="lazy">`
                  : `<b>${escape(slot.top.short)}</b>`
                return `<div class="pf-att-slot">
                  <div class="pf-att-slot-head" title="${escape(slot.slotLabel + ' · ' + slot.top.label + ' (' + slot.top.pct + '%)')}">
                    <span>${escape(slot.slotLabel)}</span>
                    ${headVisual}
                  </div>
                  <div class="pf-att-bars">${slot.items
                    .slice(0, 3)
                    .map((item) => {
                      const ic = attachmentIcon(item.key)
                      const label = ic
                        ? `<img class="att-icon is-xs" src="${ic}" alt="${escape(item.label)}" loading="lazy">`
                        : `<span class="pf-att-bar-label">${escape(item.short)}</span>`
                      return `<div class="pf-att-bar" title="${escape(item.label)} · ${item.count} 发 (${item.pct}%)">
                        <span class="pf-att-bar-icon">${label}</span>
                        <span class="pf-att-bar-track"><i style="width:${item.pct}%"></i></span>
                        <span class="pf-att-bar-pct">${item.pct}%</span>
                      </div>`
                    })
                    .join('')}</div>
                </div>`
              })
              .join('')}</div>
          </div>`
        : ''
      const detailRow = isOpen
        ? `<tr class="pf-gun-expand"><td colspan="8">
            <div class="pf-gun-detail">
              <div class="pf-gun-detail-top">
                <div class="pf-shot-breakdown">
                  <div class="pf-move-label"><span>射击构成</span><small>${g.shots ? `${g.shots} 发开火 · ${g.hits} 发命中 · 爆头 ${g.headHits} · 补枪 ${g.downedHits}` : '暂无逐发记录'}</small></div>
                  ${
                    g.shots
                      ? stackBar([
                          { label: '爆头命中', value: g.headHits, color: '#ffbc27' },
                          { label: '身体命中', value: bodyHits, color: '#52ee9f' },
                          { label: '补枪命中', value: g.downedHits, color: '#63bfff' },
                          { label: '未命中', value: missed, color: '#2b303a' },
                        ])
                      : ''
                  }
                </div>
                <div class="pf-gun-detail-stats">
                  <span>场均击杀 <b>${fmtNum(g.avgKills, 2)}</b></span>
                  <span>场均伤害 <b>${Math.round(g.avgDamage)}</b></span>
                  <span>伤害占比 <b>${fmtPct(g.damageShare, 1)}</b></span>
                  <span>击杀占比 <b>${fmtPct(g.killShare, 1)}</b></span>
                </div>
              </div>
              ${attHtml}
              <div class="pf-gun-matches">
                <small>使用该枪伤害最高的对局（点击打开战局详情）</small>
                <div class="pf-gun-match-list">${g.matches
                  .slice(0, 5)
                  .map(
                    (m) => `<button type="button" class="pf-gun-match" data-match="${escape(m.match.id)}">
                      <span><b>${escape(battleMap(m.match.map)?.name || m.match.map)}</b> · ${timestamp(m.match.date)}</span>
                      <span>#${m.player.rank}</span>
                      <span>${m.kills} 杀</span>
                      <span class="accent">${m.damage} 伤</span>
                      <span>${m.shots ? `${m.hits}/${m.shots}` : '—'}</span>
                    </button>`,
                  )
                  .join('')}</div>
              </div>
            </div>
          </td></tr>`
        : ''
      const inlineAtts = g.topLoadout?.length
        ? `<div class="pf-gun-atts">${attachmentChipsHtml(
            g.topLoadout.map((a) => a.key),
            escape,
            { size: 'xs' },
          )}</div>`
        : ''
      return `<tr class="pf-gun-row${isOpen ? ' is-open' : ''}" data-gun="${escape(g.name)}">
        <td class="pf-gun-cell">
          <div class="pf-gun-cell-wrap">
            <span class="pf-gun-title">
              ${icon ? `<img class="kf-icon kf-list" src="${icon}" alt="" loading="lazy">` : ''}
              <b>${escape(g.name)}</b>
              <span class="pf-cat">${escape(g.categoryShort)}</span>
            </span>
            ${inlineAtts}
          </div>
        </td>
        <td>
          <div class="pf-inline-bar"><span>${g.games} 局 · ${fmtPct(g.usageRate, 0)}</span><i style="--w:${(g.usageRate / 100) * 100}%"></i></div>
        </td>
        <td class="${sortBy === 'kills' ? 'accent' : ''}">${g.kills}<small>${fmtNum(g.avgKills, 1)}/局</small></td>
        <td class="${sortBy === 'damage' ? 'accent' : ''}">${g.damage}<small>${fmtPct(g.damageShare, 0)}</small></td>
        <td class="${sortBy === 'accuracy' ? 'accent' : ''}">${g.accuracy != null ? fmtPct(g.accuracy, 1) : '—'}<small>${g.shots ? `${g.hits}/${g.shots}` : '无逐发'}</small></td>
        <td class="${sortBy === 'headRate' ? 'accent' : ''}">${g.headRate != null ? fmtPct(g.headRate, 1) : '—'}<small>${g.hits ? `${g.headHits} 发` : '—'}</small></td>
        <td class="${sortBy === 'downedHits' ? 'accent' : ''}">${g.downedHits || (g.hits ? 0 : '—')}<small>${g.downedRate != null ? fmtPct(g.downedRate, 0) : '—'}</small></td>
        <td class="${sortBy === 'dmgPerHit' ? 'accent' : ''}">${g.dmgPerHit != null ? fmtNum(g.dmgPerHit, 1) : '—'}<small>${sortBy === 'usageRate' ? '' : `<i class="pf-mini-dot" style="width:${Math.min(100, Math.round(((g[sortBy] ?? 0) * 100) / maxBar))}%"></i>`}</small></td>
      </tr>${detailRow}`
    })
    .join('')

  el.innerHTML = `
    <div class="pf-kpi-strip">
      <div><span>使用枪械</span><b>${weapons.guns.length} 种</b></div>
      <div><span>枪械总击杀</span><b>${weapons.totalKills}</b></div>
      <div><span>枪械总伤害</span><b>${weapons.totalDamage}</b></div>
      <div title="${weapons.totalShots ? `共记录 ${weapons.totalHits} / ${weapons.totalShots} 发命中` : '暂无逐发记录'}"><span>整体命中率</span><b>${weapons.accuracy != null ? fmtPct(weapons.accuracy, 1) : '—'}</b></div>
      <div><span>爆头命中率</span><b>${weapons.headRate != null ? fmtPct(weapons.headRate, 1) : '—'}</b></div>
      <div><span>补枪占比</span><b>${weapons.downedRate != null ? fmtPct(weapons.downedRate, 1) : '—'}</b></div>
    </div>
    <section class="card pf-section">
      <div class="heading"><h2>武器类别偏好</h2><small>点击类别可筛选下方列表</small></div>
      <div class="pf-cat-grid">
        <button type="button" class="pf-cat-card" data-cat="all" aria-pressed="${catFilter === 'all'}">
          <b>全部武器</b><span>${weapons.guns.length} 种 · ${weapons.totalKills} 杀</span>
        </button>
        ${weapons.categories
          .map(
            (c) => `<button type="button" class="pf-cat-card" data-cat="${c.key}" aria-pressed="${catFilter === c.key}" style="--cat-color:${CAT_COLORS[c.key] || '#888'}">
              <b><i></i>${escape(c.label)}</b>
              <span>击杀 ${fmtPct(c.killShare, 0)} · 伤害 ${fmtPct(c.damageShare, 0)}</span>
              <small>命中 ${c.accuracy != null ? fmtPct(c.accuracy, 1) : '—'}</small>
            </button>`,
          )
          .join('')}
      </div>
    </section>
    <section class="card pf-section">
      <div class="heading"><h2>枪械详细数据</h2><div class="tags">${sortKeys
        .map(([k, label]) => `<button type="button" data-w-sort="${k}" aria-pressed="${k === sortBy}">${label}</button>`)
        .join('')}</div></div>
      <p class="pf-note">点击任意枪械行可展开射击构成、常用配件与代表对局。命中率、爆头命中率、补枪和均发伤害仅统计有逐发记录的对局（含补枪，排除友伤）。${
        weapons.attGames < weapons.totalGames
          ? ` 配件统计当前已补齐 ${weapons.attGames} / ${weapons.totalGames} 局。`
          : ''
      }</p>
      <div class="scroll"><table class="pf-table pf-gun-table">
        <thead><tr><th>枪械</th><th>使用率</th><th>击杀</th><th>伤害</th><th>命中率</th><th>爆头命中</th><th>补枪</th><th>均发伤害</th></tr></thead>
        <tbody>${rowsHtml || '<tr><td colspan="8" class="empty">该类别暂无枪械数据</td></tr>'}</tbody>
      </table></div>
    </section>`
}

function renderMaps(el, state, ui, ctx) {
  const { maps, profileMap } = state
  const { escape, clock, timestamp, historyHtml } = ctx
  if (!maps.length) {
    el.innerHTML = '<section class="card"><p class="empty">当前筛选范围内暂无地图记录。</p></section>'
    return
  }
  const activeKey = maps.some((m) => m.map === ui.mapKey) ? ui.mapKey : maps[0].map
  const current = maps.find((m) => m.map === activeKey)
  const bMap = battleMap(activeKey)
  const trackRows = current.rows
    .map((r) => ({ ...r, profile: profileMap.get(r.match.id) }))
    .filter((r) => r.profile?.tracks?.length)
  const heatMode = ui.heatMode || 'dwell'
  const routeFilter = ui.routeFilter || 'all'
  const selectedMatch = ui.routeMatchId || ''
  const visibleRouteRows = trackRows.filter((r) => {
    if (routeFilter === 'win') return r.player.rank === 1
    if (routeFilter === 'top10') return r.player.rank <= 10
    return true
  })
  const focusedRoute = selectedMatch ? visibleRouteRows.find((r) => r.match.id === selectedMatch) : null
  const topGuns = [...current.guns.guns].sort((a, b) => b.damage - a.damage || b.kills - a.kills).slice(0, 4)
  const topCars = current.vehicles.slice(0, 3)

  const chips = maps
    .map(
      (m) => `<button type="button" class="pf-map-chip" data-map-pick="${escape(m.map)}" aria-pressed="${m.map === activeKey}">
        ${m.image ? `<img src="${escape(m.image)}" alt="">` : ''}
        <span><b>${escape(m.name)}</b><small>${m.count} 局 · 胜 ${fmtPct(m.winRate, 0)}</small></span>
      </button>`,
    )
    .join('')

  const mapStatsHtml = `<section class="card pf-map-detail">
    <div class="pf-map-detail-head">
      <div class="pf-map-hero-left">
        ${current.image ? `<img class="pf-map-thumb is-lg" src="${escape(current.image)}" alt="">` : ''}
        <div>
          <h2>${escape(current.name)}</h2>
          <p>${escape(current.en.toUpperCase())}${current.size ? ' · ' + escape(current.size) : ''} · 共 ${current.count} 局（占 ${fmtPct(current.share, 0)}）</p>
        </div>
      </div>
      <div class="pf-map-badges">
        <span>均名 <b>#${current.avgRank.toFixed(1)}</b></span>
        <span>胜率 <b>${fmtPct(current.winRate, 1)}</b></span>
        <span>前 10 <b>${fmtPct(current.top10Rate, 0)}</b></span>
      </div>
    </div>
    <div class="pf-map-metrics">
      <div><span>吃鸡</span><b>${current.wins}</b></div>
      <div><span>K/D</span><b class="accent">${fmtNum(current.kd, 2)}</b></div>
      <div><span>场均击杀</span><b>${fmtNum(current.avgKills, 1)}</b></div>
      <div><span>场均伤害</span><b>${Math.round(current.avgDamage)}</b></div>
      <div><span>分均伤害</span><b>${Number.isFinite(current.dpm) ? Math.round(current.dpm) : '—'}</b></div>
      <div><span>爆头率</span><b>${fmtPct(current.headRate, 1)}</b></div>
      <div><span>平均时长</span><b>${clock(current.avgTime)}</b></div>
      <div><span>场均治疗</span><b>${fmtNum(current.avgHeals, 1)}</b></div>
      <div><span>场均能量</span><b>${fmtNum(current.avgBoosts, 1)}</b></div>
      <div><span>场均救援</span><b>${fmtNum(current.avgRevives, 2)}</b></div>
      <div><span>场均步行</span><b>${fmtKm(current.avgWalk)}</b></div>
      <div><span>场均载具</span><b>${fmtKm(current.avgRide)}</b></div>
    </div>
    ${
      topGuns.length || topCars.length
        ? `<div class="pf-map-extras">
            ${
              topGuns.length
                ? `<div class="pf-map-extra-group"><small>此图常用枪械</small><div>${topGuns
                    .map(
                      (g) => `<span class="pf-pill">${weaponIcon(g.name) ? `<img class="kf-icon" src="${weaponIcon(g.name)}" alt="">` : ''}<b>${escape(g.name)}</b><em>${g.kills}杀 · ${g.damage}伤</em></span>`,
                    )
                    .join('')}</div></div>`
                : ''
            }
            ${
              topCars.length
                ? `<div class="pf-map-extra-group"><small>此图常用载具</small><div>${topCars
                    .map(
                      (v) => `<span class="pf-pill"><img class="kf-icon kf-veh" src="${vehicleIcon(v.name)}" alt="" loading="lazy"><b>${escape(v.name)}</b><em>驾 ${fmtKm(v.drive)}</em></span>`,
                    )
                    .join('')}</div></div>`
                : ''
            }
          </div>`
        : ''
    }
  </section>`

  const heatSection =
    bMap && trackRows.length
      ? `<section class="card pf-heat-card">
          <div class="heading">
            <h2>热力与转移路线 · ${escape(current.name)}</h2>
            <div class="tags">
              <button type="button" data-heat-mode="dwell" aria-pressed="${heatMode === 'dwell'}">停留热力</button>
              <button type="button" data-heat-mode="drop" aria-pressed="${heatMode === 'drop'}">落点热力</button>
              <button type="button" data-heat-mode="path" aria-pressed="${heatMode === 'path'}">转移路线</button>
            </div>
          </div>
          <div class="pf-heat-body${heatMode === 'path' ? ' is-path' : ''}">
            <div class="pf-heat-stage">
              <div class="heat-tools">
                ${
                  heatMode === 'path'
                    ? `<div class="tags">
                        <button type="button" data-route-filter="all" aria-pressed="${routeFilter === 'all'}">全部 (${trackRows.length})</button>
                        <button type="button" data-route-filter="win" aria-pressed="${routeFilter === 'win'}">吃鸡</button>
                        <button type="button" data-route-filter="top10" aria-pressed="${routeFilter === 'top10'}">前 10</button>
                      </div>`
                    : `<span class="pf-heat-meta">${trackRows.length} 局落地后轨迹采样</span>`
                }
                ${zoomTools}
              </div>
              ${mapCanvas(bMap, '<g class="heat-overlay"></g>')}
              <div class="heat-key"></div>
            </div>
            ${
              heatMode === 'path'
                ? `<div class="pf-route-list">
                    <div class="pf-route-list-head"><b>选择单局高亮路线</b><small>○ 落点　● 终点</small></div>
                    <button type="button" class="pf-route-item${!focusedRoute ? ' is-active' : ''}" data-route-match="">
                      <b>全部路线</b><span>${visibleRouteRows.length} 局</span>
                    </button>
                    <div class="pf-route-scroll">${visibleRouteRows
                      .map((r, i) => {
                        const color = r.player.rank === 1 ? '#ffbc27' : ROUTE_COLORS[i % ROUTE_COLORS.length]
                        return `<div class="pf-route-row">
                          <button type="button" class="pf-route-item${focusedRoute?.match.id === r.match.id ? ' is-active' : ''}" data-route-match="${escape(r.match.id)}" style="--rc:${color}">
                            <i></i>
                            <span class="pf-route-info"><b>#${r.player.rank} · ${timestamp(r.match.date)}</b><small>${r.player.kills}杀 · ${r.player.damage}伤 · ${fmtKm((r.player.walk || 0) + (r.player.ride || 0))}</small></span>
                          </button>
                          <button type="button" class="pf-route-open" data-match="${escape(r.match.id)}" title="打开战局详情">详情</button>
                        </div>`
                      })
                      .join('') || '<p class="empty">该筛选下暂无路线</p>'}</div>
                  </div>`
                : ''
            }
          </div>
        </section>`
      : `<section class="card"><p class="empty">${escape(current.name)} 暂无可展示的轨迹热力图（仅标准匹配/排位大逃杀地图支持轨迹）。</p></section>`

  el.innerHTML = `<div class="pf-map-chips">${chips}</div>${mapStatsHtml}${heatSection}${historyHtml(current.rows)}`

  if (bMap && trackRows.length) {
    const heatRoot = el.querySelector('.pf-heat-stage')
    const controls = mapControls(heatRoot, bMap)
    const layer = heatRoot.querySelector('.heat-overlay')
    const keyBar = heatRoot.querySelector('.heat-key')
    if (heatMode === 'path') {
      const toDraw = focusedRoute ? [focusedRoute] : visibleRouteRows
      layer.innerHTML = toDraw
        .map((r, i) => {
          const color = r.player.rank === 1 ? '#ffbc27' : ROUTE_COLORS[i % ROUTE_COLORS.length]
          const segs = r.profile.tracks
          const lines = segs
            .map((s) => `<polyline stroke="${color}" points="${s.map(([x, y]) => x + ',' + y).join(' ')}"/>`)
            .join('')
          const markers = focusedRoute
            ? segs
                .map((s) => {
                  const [sx, sy] = s[0]
                  const [ex, ey] = s.at(-1)
                  return `<circle cx="${sx}" cy="${sy}" fill="#14161a" stroke="${color}" stroke-width="2"/><circle cx="${ex}" cy="${ey}" fill="${color}" stroke="#14161a" stroke-width="1.5"/>`
                })
                .join('')
            : ''
          return `<g>${lines}${markers}</g>`
        })
        .join('')
      if (focusedRoute) {
        controls.fit(focusedRoute.profile.tracks.flat().map(([x, y]) => [x, y]))
        keyBar.textContent = `高亮 #${focusedRoute.player.rank} · ${timestamp(focusedRoute.match.date)} · ${focusedRoute.player.kills} 杀 · ${focusedRoute.player.damage} 伤`
      } else {
        keyBar.textContent = `${toDraw.length} 局落地后转移路线 · 金色为吃鸡局`
      }
    } else {
      const samples =
        heatMode === 'drop'
          ? trackRows.filter((r) => r.profile.landing).map((r) => [...r.profile.landing, 1])
          : dwellSamples(trackRows.flatMap((r) => r.profile.tracks))
      layer.innerHTML = samples.length
        ? `<image width="${bMap.extent}" height="${bMap.extent}" href="${heatImage(samples, bMap.extent)}"/>`
        : ''
      keyBar.innerHTML = samples.length ? '低 <i></i> 高' : '暂无位置采样'
    }
  }
}

function renderVehicles(el, state, ui, ctx) {
  const { escape } = ctx
  const { habits, vehSummary, seats } = state
  const seatByTrips = Boolean(ui.seatByTrips)
  const sortBy = ui.carSort || 'drive'
  const sortKeys = [
    ['drive', '驾驶里程'],
    ['ride', '乘车里程'],
    ['trips', '总次数'],
    ['drives', '驾驶次数'],
    ['maxSpeed', '极速'],
    ['games', '出现场次'],
  ]
  const sorted = [...vehSummary.list].sort((a, b) => (b[sortBy] || 0) - (a[sortBy] || 0) || b.drive - a.drive)
  const maxVal = Math.max(1, ...sorted.map((v) => v[sortBy] || 0))
  const fmtMetric = (v, k) => {
    if (k === 'drive' || k === 'ride') return fmtKm(v[k])
    if (k === 'maxSpeed') return v.maxSpeed ? v.maxSpeed + ' km/h' : '—'
    return v[k] + (k === 'games' ? ' 局' : ' 次')
  }

  el.innerHTML = `
    <section class="card pf-section">
      <div class="heading"><h2>移动方式分布</h2><small>场均总移动 ${fmtKm(habits.avgDist)}</small></div>
      <div class="pf-move-body">
        ${stackBar([
          { label: '步行', value: habits.walk, color: '#52ee9f' },
          { label: '载具', value: habits.ride, color: '#ffbc27' },
          { label: '游泳', value: habits.swim, color: '#63bfff' },
        ])}
        <div class="pf-move-cards">
          <div><i style="background:#52ee9f"></i><span>步行总里程</span><b>${fmtKm(habits.walk)}</b><small>场均 ${fmtKm(habits.avgWalk)} · ${fmtPct(habits.walkShare, 1)}</small></div>
          <div><i style="background:#ffbc27"></i><span>载具总里程</span><b>${fmtKm(habits.ride)}</b><small>场均 ${fmtKm(habits.avgRide)} · ${fmtPct(habits.rideShare, 1)}</small></div>
          <div><i style="background:#63bfff"></i><span>游泳总里程</span><b>${fmtKm(habits.swim)}</b><small>场均 ${fmtKm(habits.avgSwim)} · ${fmtPct(habits.swimShare, 1)}</small></div>
        </div>
      </div>
    </section>
    <div class="pf-veh-grid">
      <section class="card pf-section">
        <div class="heading"><h2>载具总览</h2><small>共 ${vehSummary.trackedGames} 局有载具轨迹</small></div>
        <div class="pf-kpi-grid">
          <div><span>驾驶里程</span><b class="accent">${fmtKm(vehSummary.drive)}</b></div>
          <div><span>乘车里程</span><b>${fmtKm(vehSummary.ride)}</b></div>
          <div><span>驾驶占比</span><b>${fmtPct(vehSummary.driveShare, 1)}</b></div>
          <div><span>最高极速</span><b>${vehSummary.maxSpeed ? vehSummary.maxSpeed + ' km/h' : '—'}</b></div>
          <div><span>总上车次数</span><b>${vehSummary.trips} 次</b></div>
          <div><span>最常驾驶</span><b>${vehSummary.list[0] ? escape(vehSummary.list[0].name) : '—'}</b></div>
        </div>
      </section>
      <section class="card pf-section">
        <div class="heading">
          <h2>常坐座位</h2>
          <div class="tags">
            <button type="button" data-seat-mode="meters" aria-pressed="${!seatByTrips}">按里程</button>
            <button type="button" data-seat-mode="trips" aria-pressed="${seatByTrips}">按次数</button>
          </div>
        </div>
        <div class="pf-seat-body">${carSeatHUD(seats, seatByTrips)}</div>
      </section>
    </div>
    <section class="card pf-section">
      <div class="heading"><h2>载具偏好明细</h2><div class="tags">${sortKeys
        .map(([k, label]) => `<button type="button" data-car-sort="${k}" aria-pressed="${k === sortBy}">${label}</button>`)
        .join('')}</div></div>
      ${
        sorted.length
          ? `<div class="scroll"><table class="pf-table">
              <thead><tr><th>载具</th><th>驾驶里程</th><th>乘车里程</th><th>驾驶占比</th><th>驾驶 / 总次数</th><th>极速</th><th>出现场次</th></tr></thead>
              <tbody>${sorted
                .map((v) => {
                  const total = v.drive + v.ride
                  const driveShare = total ? (v.drive * 100) / total : 0
                  return `<tr>
                    <td class="pf-gun-cell"><span class="pf-gun-title"><img class="kf-icon kf-veh" src="${vehicleIcon(v.name)}" alt="" loading="lazy"><b>${escape(v.name)}</b></span></td>
                    <td class="${sortBy === 'drive' ? 'accent' : ''}">${fmtKm(v.drive)}</td>
                    <td class="${sortBy === 'ride' ? 'accent' : ''}">${fmtKm(v.ride)}</td>
                    <td><div class="pf-inline-bar"><span>${fmtPct(driveShare, 0)}</span><i style="--w:${driveShare}%"></i></div></td>
                    <td class="${sortBy === 'trips' || sortBy === 'drives' ? 'accent' : ''}">${v.drives} / ${v.trips}</td>
                    <td class="${sortBy === 'maxSpeed' ? 'accent' : ''}">${v.maxSpeed ? v.maxSpeed + ' km/h' : '—'}</td>
                    <td class="${sortBy === 'games' ? 'accent' : ''}"><span class="pf-val-bar">${fmtMetric(v, 'games')}<i style="width:${(v[sortBy] * 100) / maxVal}%"></i></span></td>
                  </tr>`
                })
                .join('')}</tbody>
            </table></div>`
          : '<p class="empty">当前筛选范围内暂无载具明细记录</p>'
      }
    </section>`
}

function renderHabits(el, state, ctx) {
  const { habits, hours, modes, mates, records } = state
  const { escape, clock, timestamp } = ctx
  const deathTotal = Object.values(habits.deaths).reduce((s, n) => s + n, 0)
  const maxHour = Math.max(1, ...hours.map((h) => h.count))
  const peakHour = hours.reduce((best, h) => (h.count > best.count ? h : best), hours[0])
  const nightGames = hours.filter((h) => h.hour >= 23 || h.hour <= 3).reduce((s, h) => s + h.count, 0)

  const extraHealItems = habits.healItems.length
    ? `<div class="pf-sub-chips"><small>治疗道具明细</small><div>${habits.healItems
        .map(([k, v]) => `<span class="pf-pill"><b>${escape(k)}</b><em>${v} 次</em></span>`)
        .join('')}</div></div>`
    : ''
  const extraThrowables = habits.throwables.length
    ? `<div class="pf-sub-chips"><small>投掷物使用</small><div>${habits.throwables
        .map(([k, v]) => `<span class="pf-pill"><b>${escape(k)}</b><em>${v} 次</em></span>`)
        .join('')}</div></div>`
    : ''
  const extraCombat = []
  if (habits.roadKills) extraCombat.push(`<div><span>碾压击杀</span><b>${habits.roadKills}</b></div>`)
  if (habits.vehicleDestroys) extraCombat.push(`<div><span>摧毁载具</span><b>${habits.vehicleDestroys}</b></div>`)
  if (habits.maxKillStreak) extraCombat.push(`<div><span>最高连杀</span><b>${habits.maxKillStreak}</b></div>`)
  if (habits.avgWeaponsAcquired != null) {
    extraCombat.push(`<div><span>场均拾枪</span><b>${fmtNum(habits.avgWeaponsAcquired, 1)}</b></div>`)
  }

  el.innerHTML = `
    <div class="pf-two-col">
      <section class="card pf-section">
        <div class="heading"><h2>治疗与补给</h2>${habits.avgHealHp != null ? `<small>场均回血 ${Math.round(habits.avgHealHp)} HP</small>` : '<small>含急救包/绷带/止痛/饮料</small>'}</div>
        <div class="pf-kpi-grid">
          <div><span>总治疗次数</span><b class="accent">${habits.heals}</b><small>场均 ${fmtNum(habits.avgHeals, 1)} · 最高 ${habits.maxHeals}</small></div>
          <div><span>总能量次数</span><b>${habits.boosts}</b><small>场均 ${fmtNum(habits.avgBoosts, 1)} · 最高 ${habits.maxBoosts}</small></div>
          <div><span>合计补给</span><b>${habits.heals + habits.boosts}</b><small>场均 ${fmtNum(habits.avgHeals + habits.avgBoosts, 1)}</small></div>
          ${habits.healHp > 0 ? `<div><span>累计治疗量</span><b>${habits.healHp} HP</b><small>${habits.healHpGames} 局有记录</small></div>` : ''}
        </div>
        ${extraHealItems}
      </section>
      <section class="card pf-section">
        <div class="heading"><h2>团队辅助与交战</h2><small>救援 · 助攻 · 击倒</small></div>
        <div class="pf-kpi-grid">
          <div><span>总救援次数</span><b class="accent">${habits.revives}</b><small>场均 ${fmtNum(habits.avgRevives, 2)} · 最高 ${habits.maxRevives}</small></div>
          <div><span>总助攻</span><b>${habits.assists}</b><small>场均 ${fmtNum(habits.avgAssists, 2)}</small></div>
          <div><span>总击倒</span><b>${habits.knocks}</b><small>场均 ${fmtNum(habits.avgKnocks, 2)}</small></div>
          <div><span>击倒转化率</span><b>${habits.knockToKillRate != null ? fmtPct(habits.knockToKillRate, 0) : '—'}</b><small>总击杀 / 总击倒</small></div>
          ${habits.teamKills > 0 ? `<div><span>误杀队友</span><b class="pf-danger">${habits.teamKills}</b></div>` : ''}
          ${extraCombat.join('')}
        </div>
        ${extraThrowables}
      </section>
    </div>
    <section class="card pf-section">
      <div class="heading"><h2>生存与死因分析</h2><small>${habits.brCount} 场大逃杀</small></div>
      <div class="pf-kpi-strip">
        <div><span>平均存活</span><b>${habits.count ? clock(habits.avgTime) : '—'}</b></div>
        <div><span>最长存活</span><b>${habits.maxTime ? clock(habits.maxTime) : '—'}</b></div>
        <div><span>吃鸡率</span><b class="accent">${fmtPct(habits.winRate, 1)}</b></div>
        <div><span>前 3 率</span><b>${habits.brCount ? fmtPct(habits.top3Rate, 1) : '—'}</b></div>
        <div><span>前 10 率</span><b>${habits.brCount ? fmtPct(habits.top10Rate, 1) : '—'}</b></div>
        <div><span>速死率(&lt;3分)</span><b>${habits.brCount ? fmtPct(habits.earlyRate, 1) : '—'}</b></div>
      </div>
      <div class="pf-death-body">
        ${stackBar(DEATH_META.map(([k, label, color]) => ({ label, value: habits.deaths[k], color })))}
        ${deathLegend(habits.deaths, deathTotal)}
      </div>
    </section>
    <div class="pf-two-col">
      <section class="card pf-section">
        <div class="heading"><h2>活跃时段（北京时间）</h2><small>${peakHour?.count ? `高峰 ${peakHour.hour}:00 (${peakHour.count} 局)` : ''}</small></div>
        <div class="pf-hours-wrap">
          <div class="pf-hours">${hours
            .map((h) => {
              const pct = h.count ? Math.max(8, Math.round((h.count * 100) / maxHour)) : 0
              const isPeak = peakHour && h.hour === peakHour.hour && h.count > 0
              return `<div class="pf-hour${isPeak ? ' is-peak' : ''}" title="${h.hour}:00–${h.hour + 1}:00 · ${h.count} 局 · 胜 ${h.wins}">
                <span class="pf-hour-bar" style="height:${pct}%"></span>
                <small>${h.hour % 3 === 0 ? h.hour : ''}</small>
              </div>`
            })
            .join('')}</div>
          <p class="pf-note">夜间（23:00–04:00）场次占比：<b>${habits.count ? fmtPct((nightGames * 100) / habits.count, 0) : '—'}</b></p>
        </div>
      </section>
      <section class="card pf-section">
        <div class="heading"><h2>模式偏好</h2><small>${modes.length} 种模式</small></div>
        <div class="pf-mode-list">${modes
          .map(
            (m) => `<div class="pf-mode-row">
              <div class="pf-mode-head"><b>${escape(m.label)}</b><span>${m.count} 局 · ${fmtPct(m.share, 0)}</span></div>
              <div class="pf-inline-bar"><i style="--w:${m.share}%"></i></div>
              <div class="pf-mode-stats"><span>胜率 <b>${fmtPct(m.winRate, 0)}</b></span><span>K/D <b>${fmtNum(m.kd, 2)}</b></span><span>场均伤 <b>${Math.round(m.avgDamage)}</b></span></div>
            </div>`,
          )
          .join('')}</div>
      </section>
    </div>
    ${
      mates.length
        ? `<section class="card pf-section">
            <div class="heading"><h2>常排队友</h2><small>点击可切换至该好友档案</small></div>
            <div class="pf-mates-grid">${mates
              .map(
                (m) => `<button type="button" class="pf-mate" data-switch-member="${m.member}">
                  <span aria-hidden="true" class="avatar a${m.member % 4} tone${m.member}"></span>
                  <span class="pf-mate-info"><b>${escape(m.name)}</b><small>${m.count} 局同队 · 胜 ${fmtPct(m.winRate, 0)} · 场均伤 ${Math.round(m.avgDamage)}</small></span>
                  <span class="pf-mate-stat"><b class="accent">${fmtNum(m.kd, 2)}</b><small>K/D</small></span>
                </button>`,
              )
              .join('')}</div>
          </section>`
        : ''
    }
    <section class="card pf-section">
      <div class="heading"><h2>个人纪录榜</h2><small>点击任意纪录查看对应对局</small></div>
      <div class="pf-records-grid is-full">${records.map((r) => recordTile(r, escape, clock, timestamp)).join('')}</div>
    </section>`
}

const uiState = {
  section: 'overview',
  mapKey: '',
  heatMode: 'dwell',
  routeFilter: 'all',
  routeMatchId: '',
  weaponCat: 'all',
  weaponSort: 'usageRate',
  expandedGun: '',
  carSort: 'drive',
  seatByTrips: false,
}

const profileCache = new Map()

export async function showProfile(root, ctx) {
  const { matches, member, members, board, request, escape, historyHtml, onOpenMatch, onSwitchMember, cacheKey = '' } = ctx
  const name = members[member]
  if (!name) return
  const selected = board[member]
  const rows = selected.rows
  const matchIds = new Set(matches.map((m) => m.id))
  const token = String(member) + ':' + matches.length + ':' + (matches[0]?.id || '')
  const cKey = name + ':' + cacheKey
  root.dataset.token = token
  let result = profileCache.get(cKey)
  if (!result) {
    root.innerHTML = '<div class="card"><p class="empty">正在读取玩家档案…</p></div>'
    try {
      result = await request(null, null, '?profile=' + encodeURIComponent(name))
      profileCache.set(cKey, result)
    } catch {
      if (!root.isConnected || root.dataset.token !== token) return
      root.innerHTML = '<button type="button" class="card empty pf-retry">档案读取失败，点击重试</button>'
      root.firstChild.onclick = () => showProfile(root, ctx)
      return
    }
  }
  if (!root.isConnected || root.dataset.token !== token) return

  const rawGames = result.games || {}
  const profileMap = new Map()
  for (const [id, entry] of Object.entries(rawGames)) {
    if (matchIds.has(id) && entry?.mine) profileMap.set(id, entry.mine)
  }

  const gunItems = rows
    .filter((r) => profileMap.get(r.match.id)?.guns)
    .map((r) => ({ ...r, profile: profileMap.get(r.match.id) }))
  const weapons = detailedWeaponStats(gunItems)
  const vehProfiles = rows.map((r) => profileMap.get(r.match.id)?.vehicles).filter((v) => v && Object.keys(v).length)
  const vehMap = vehicleStats(vehProfiles)
  const vehList = [...vehMap.entries()]
    .map(([vName, v]) => ({ name: vName, ...v }))
    .sort((a, b) => b.drive - a.drive || b.trips - a.trips)
  const vehDrive = vehList.reduce((s, v) => s + v.drive, 0)
  const vehRide = vehList.reduce((s, v) => s + v.ride, 0)
  const vehTrips = vehList.reduce((s, v) => s + v.trips, 0)
  const vehMaxSpeed = vehList.reduce((m, v) => Math.max(m, v.maxSpeed), 0)
  const vehSummary = {
    trackedGames: vehProfiles.length,
    list: vehList,
    drive: vehDrive,
    ride: vehRide,
    totalDist: vehDrive + vehRide,
    driveShare: vehDrive + vehRide ? (vehDrive * 100) / (vehDrive + vehRide) : 0,
    trips: vehTrips,
    maxSpeed: vehMaxSpeed,
  }
  const seats = seatStats(rows.map((r) => profileMap.get(r.match.id)?.seats).filter(Boolean))
  const habits = habitSummary(rows, profileMap)
  const maps = mapBreakdown(rows, profileMap)
  const records = personalBests(rows)
  const hours = activeHours(rows)
  const modes = modeBreakdown(rows)
  const mates = frequentTeammates(rows, member, members)
  const form = recentForm(rows, 16)

  const state = {
    summary: selected,
    weapons,
    habits,
    maps,
    vehSummary,
    seats,
    records,
    hours,
    modes,
    mates,
    form,
    profileMap,
  }

  const sections = [
    ['overview', '档案总览'],
    ['weapons', `枪械武器${weapons.guns.length ? ` (${weapons.guns.length})` : ''}`],
    ['maps', `地图与路线${maps.length ? ` (${maps.length})` : ''}`],
    ['vehicles', '载具与移动'],
    ['habits', '生存与习惯'],
    ['history', `对局记录 (${rows.length})`],
  ]

  function draw() {
    root.innerHTML = `<div class="pf-nav" role="tablist" aria-label="玩家档案分类">${sections
      .map(
        ([k, label]) =>
          `<button type="button" role="tab" data-pf-tab="${k}" aria-selected="${uiState.section === k}">${label}</button>`,
      )
      .join('')}</div><div class="pf-panel"></div>`
    const panel = root.querySelector('.pf-panel')
    if (uiState.section === 'overview') renderOverview(panel, state, ctx)
    else if (uiState.section === 'weapons') renderWeapons(panel, state, uiState, ctx)
    else if (uiState.section === 'maps') renderMaps(panel, state, uiState, ctx)
    else if (uiState.section === 'vehicles') renderVehicles(panel, state, uiState, ctx)
    else if (uiState.section === 'habits') renderHabits(panel, state, ctx)
    else panel.innerHTML = historyHtml(rows)
  }

  root.onclick = (event) => {
    const btn = event.target.closest('button, tr[data-gun]')
    if (!btn || !root.contains(btn)) return
    const d = btn.dataset
    if (d.matchFilter !== undefined || btn.id === 'more') return
    if (d.pfTab) {
      uiState.section = d.pfTab
      draw()
    } else if (d.jump) {
      uiState.section = d.jump
      draw()
      root.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else if (d.openMap) {
      uiState.mapKey = d.openMap
      uiState.routeMatchId = ''
      uiState.section = 'maps'
      draw()
      root.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } else if (d.mapPick) {
      uiState.mapKey = d.mapPick
      uiState.routeMatchId = ''
      draw()
    } else if (d.heatMode) {
      uiState.heatMode = d.heatMode
      uiState.routeMatchId = ''
      draw()
    } else if (d.routeFilter) {
      uiState.routeFilter = d.routeFilter
      uiState.routeMatchId = ''
      draw()
    } else if (d.routeMatch !== undefined) {
      uiState.routeMatchId = d.routeMatch
      draw()
    } else if (d.cat) {
      uiState.weaponCat = d.cat
      uiState.expandedGun = ''
      draw()
    } else if (d.wSort) {
      uiState.weaponSort = d.wSort
      draw()
    } else if (d.gun) {
      uiState.expandedGun = uiState.expandedGun === d.gun ? '' : d.gun
      draw()
    } else if (d.carSort) {
      uiState.carSort = d.carSort
      draw()
    } else if (d.seatMode) {
      uiState.seatByTrips = d.seatMode === 'trips'
      draw()
    } else if (d.switchMember !== undefined) {
      onSwitchMember?.(Number(d.switchMember))
    } else if (d.match) {
      onOpenMatch?.(d.match)
    } else {
      return
    }
    event.stopPropagation()
  }

  draw()
}
