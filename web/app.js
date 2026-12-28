import {
  types,
  resolveMap,
  routeMap,
  modeName,
  dpm,
  stats,
  playerRows,
  latestChicken,
  localDate,
  dateRange,
  filterMatches,
  filterPlayerRows,
  matchResultFilters,
  presenceLabel,
  formatMeta,
} from './stats.js'
import { createTeamView } from './team.js'
import { mountRadar } from './radar.js'
import { showProfile } from './profile.js'
import { tactical } from './tactical.js'
import { combatView } from './combat.js'
import { showRoutes } from './routes.js'

const $ = (id) => document.getElementById(id)
const paths = {
  people:
    'M15 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2M12 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0M16 3a4 4 0 0 1 0 8M17 14q5 1 5 7',
  sync: 'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1',
  down: 'm6 9 6 6 6-6',
  right: 'm9 5 7 7-7 7',
  close: 'M5 5l14 14M19 5 5 19',
  trophy: 'M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7M18 5h4q0 7-5 7M12 15v5M7 21h10',
  chart: 'm12 2 9 5v10l-9 5-9-5V7zM12 2v10l9 5M12 12l-9 5M12 7l5 3-1 5-6 2-4-6z',
  list: 'M9 5h12M9 12h12M9 19h12M3 5h1M3 12h1M3 19h1',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
}
const icon = (name) =>
  '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
  paths[name] +
  '"/></svg>'
document.querySelectorAll('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)))
const escape = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
const number = (v, n = 0) => (Number.isFinite(v) ? v.toFixed(n) : '—')
const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0')
const timestamp = (date) =>
  new Date(new Date(date).getTime() + 28800000).toISOString().slice(5, 16).replace('T', ' ')
const face = (i) => '<span aria-hidden="true" class="avatar a' + (i % 4) + ' tone' + i + '"></span>'
const presenceDot = (i) => {
  const info = presenceLabel(data?.presence?.[i])
  if (!info) return ''
  return (
    '<span class="presence-dot is-' +
    info.state +
    '" title="' +
    escape(info.text) +
    '" aria-label="' +
    escape(info.text) +
    '"></span>'
  )
}
const presenceTag = (i) => {
  const info = presenceLabel(data?.presence?.[i])
  if (!info || info.state === 'offline') return ''
  return (
    '<small class="presence-tag is-' +
    info.state +
    '" title="' +
    escape(info.text) +
    '">' +
    escape(info.short) +
    '</small>'
  )
}
const faceWithStatus = (i) => '<span class="avatar-wrap">' + face(i) + presenceDot(i) + '</span>'
const playerMetaTags = (i) => {
  const meta = formatMeta(data?.meta?.[i])
  if (!meta) return ''
  const clan = meta.clan
    ? '<b class="clan-tag" title="' + escape(meta.clan.title) + '">' + escape(meta.clan.short) + '</b>'
    : ''
  const lvl = meta.level
    ? '<span class="level-tag t' +
      Math.min(5, Math.max(1, meta.level.tier ?? 1)) +
      '" title="' +
      escape(meta.level.title) +
      '">' +
      escape(meta.level.text) +
      '</span>'
    : ''
  return '<span class="player-meta">' + clan + lvl + '</span>'
}
const playerIdentity = (i) =>
  faceWithStatus(i) +
  '<span class="player-info"><span class="player-name">' +
  escape(data.members[i]) +
  presenceTag(i) +
  '</span>' +
  playerMetaTags(i) +
  '</span>'
const title = (key, label) => '<h2>' + icon(key) + label + '</h2>'
const label = (m) => escape((types[m.type] || m.type) + ' · ' + modeName(m.mode))
const mapLabel = (m) => escape(resolveMap(m.map).name)
const hero = document.querySelector('.hero')
const filtersBar = document.querySelector('.filters')
const teamView = createTeamView({ toast })
let data, board, selected, timer, vehicleCache
let lastCheck = 0
let syncing = false
const AUTO_SYNC_MS = 10 * 60 * 1000
let member = 0,
  opponent = 1,
  sort = 'damage',
  carSort = 'drive',
  boardMode = 'stats',
  matchFilter = 'all',
  limit = 10,
  filter = ''
let tab = 'home'
let period = 'all'
const fmtKm = (meters) => (meters >= 1000 ? (meters / 1000).toFixed(1) + ' km' : Math.round(meters) + ' m')
const modes = {
  battle: '匹配＋排位',
  official: '标准匹配',
  competitive: '排位',
  custom: '自定义',
  arcade: '街机',
}
const historyModes = { ...modes, '': '全部对局' }
const columns = {
  count: '场次',
  wins: '胜场',
  win: '胜率',
  kd: 'K/D',
  avg: '场均击杀',
  damage: '场均伤害',
  dpm: '分均伤害',
}
const metrics = (rows) => rows.map(([k, v]) => '<div><span>' + k + '</span><b>' + v + '</b></div>').join('')
const empty = '<p class="empty">这个条件下暂无对局，试试其他日期或模式。</p>'

function toast(message) {
  clearTimeout(timer)
  $('toast').textContent = message
  $('toast').hidden = false
  timer = setTimeout(() => ($('toast').hidden = true), 3800)
}

async function request(body, token = '', query = '') {
  const headers = { 'Content-Type': 'application/json' }
  if (token) headers.Authorization = 'Bearer ' + token
  const response = await fetch(
    '/api/sync' + query,
    body ? { method: 'POST', headers, body: JSON.stringify(body) } : {},
  )
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || '请求失败')
  return result
}

function restoreFilters() {
  const params = new URLSearchParams(location.search)
  member = Math.max(0, data.members.indexOf(params.get('player')))
  opponent = data.members.indexOf(params.get('vs'))
  if (opponent < 0 || opponent === member) opponent = member === 0 ? 1 : 0
  filter = Object.hasOwn(historyModes, params.get('mode')) ? params.get('mode') : ''
  $('map').value = params.get('map') || ''
  const key = params.get('period')
  period = ['today', 'yesterday', '7', '14', 'all', 'day', 'custom'].includes(key) ? key : 'all'
  $('start').value = params.get('start') || ''
  $('end').value = params.get('end') || ''
}

function renderDates(now) {
  const [from, to] = dateRange({ period, start: $('start').value, end: $('end').value }, now)
  const first = data.matches.at(-1)
  const last = data.matches[0]
  const earliest = first ? localDate(first.date) : ''
  $('archive').textContent = last
    ? '小队存档 · ' + earliest + ' 至 ' + localDate(last.date) + '（北京时间）'
    : ''
  let label = from === to ? from : from.slice(5) + ' 至 ' + to.slice(5)
  for (const button of $('period').children) {
    const active = button.dataset.period === period
    button.setAttribute('aria-pressed', active)
    if (active) label = button.textContent
  }
  $('date-label').textContent = label
  $('date-label').title = period === 'all' ? $('archive').textContent : from + ' 至 ' + to
  $('range').value = period === 'day' ? 'day' : 'custom'
  $('start').max = $('end').max = localDate(now)
  $('start').value = from || earliest || to
  $('end').value = period === 'all' && last ? localDate(last.date) : to
  $('start').setAttribute('aria-label', period === 'day' ? '对局日期' : '开始日期')
  $('until').hidden = $('end').hidden = period === 'day'
}

function updateLink() {
  const url = new URL(location.href)
  const params = new URLSearchParams()
  if (member) params.set('player', data.members[member])
  if (tab === 'compare' && data.members[opponent]) params.set('vs', data.members[opponent])
  if (filter) params.set('mode', filter)
  if ($('map').value) params.set('map', $('map').value)
  if (period !== 'all') params.set('period', period)
  if (period === 'custom' || period === 'day') {
    params.set('start', $('start').value)
    if (period === 'custom') params.set('end', $('end').value)
  }
  url.search = params.toString()
  if (url.href !== location.href) window.history.replaceState(null, '', url)
}

function load(next) {
  const first = !data
  if (next.updated !== data?.updated) vehicleCache = null
  data = next
  const map = $('map').value
  $('map').innerHTML =
    '<option value="">全部地图</option>' +
    [...new Set(data.matches.map((m) => m.map))]
      .map((key) => '<option value="' + escape(key) + '">' + mapLabel({ map: key }) + '</option>')
      .join('')
  $('map').value = map
  if (first) restoreFilters()
  if (member >= data.members.length) member = 0
  if (opponent >= data.members.length || member === opponent) opponent = member === 0 ? 1 : 0
  $('season').textContent = data.season ? 'SEASON ' + data.season.split('-').pop() : 'PUBG'
  $('updated').textContent = data.updated ? '更新于 ' + timestamp(data.updated) + ' · 北京时间' : ''
  $('status').textContent = data.pending ? '还有 ' + data.pending + ' 场待同步，请稍后再次同步。' : ''
  if (data.readOnly) {
    $('manage').hidden = true
    $('sync').hidden = true
    $('status').textContent = '预览环境 · 只读战绩'
  }
  if (data.pendingLogs) $('status').textContent += '有 ' + data.pendingLogs + ' 场团队淘汰赛待补齐死亡记录。'
  if (tab === 'team') teamView.update(data)
  render()
}

function value(row, key) {
  if (!row.count) return '—'
  if (key === 'win') return number(row.win, 1) + '%'
  return number(row[key], key === 'kd' ? 2 : key === 'avg' ? 1 : 0)
}

function vehicleBoardRows(matches) {
  const games = vehicleCache || {}
  return data.members.map((_, i) => {
    const cars = new Map()
    let drive = 0
    let ride = 0
    let trips = 0
    let drives = 0
    let maxSpeed = 0
    let avgRideSum = 0
    let count = 0
    let tracked = 0
    for (const m of matches) {
      const player = m.players.find((p) => p.member === i)
      if (!player) continue
      count++
      avgRideSum += player.ride || 0
      const vMap = games[m.id]?.[i]
      if (!vMap) continue
      tracked++
      for (const [name, v] of Object.entries(vMap)) {
        const entry = cars.get(name) ?? { drive: 0, ride: 0, trips: 0 }
        entry.drive += v.drive || 0
        entry.ride += v.ride || 0
        entry.trips += v.trips || 0
        cars.set(name, entry)
        drive += v.drive || 0
        ride += v.ride || 0
        drives += v.drives || 0
        trips += v.trips || 0
        if ((v.maxSpeed || 0) > maxSpeed) maxSpeed = v.maxSpeed
      }
    }
    const topCar = [...cars.entries()].sort((a, b) => b[1].drive - a[1].drive || b[1].trips - a[1].trips)[0]?.[0] || '—'
    const totalDist = drive + ride
    return {
      member: i,
      count,
      tracked,
      drive,
      ride,
      driveRate: totalDist > 0 ? (drive * 100) / totalDist : 0,
      avgRide: count > 0 ? avgRideSum / count : 0,
      maxSpeed,
      topCar,
      trips,
      drives,
    }
  })
}

async function ensureVehicles() {
  if (vehicleCache) return
  try {
    const result = await request(null, '', '?vehicles=1')
    vehicleCache = result.games || {}
  } catch {
    vehicleCache = null
    toast('载具数据读取失败，请稍后重试')
    return
  }
  if (tab === 'home' && boardMode === 'vehicles') render()
}

function ranking(matches) {
  const switchBar =
    '<div class="board-switch"><button type="button" data-board="stats" aria-pressed="' +
    (boardMode === 'stats') +
    '">战绩榜</button><button type="button" data-board="vehicles" aria-pressed="' +
    (boardMode === 'vehicles') +
    '">开车榜</button></div>'
  if (boardMode === 'vehicles') {
    if (!vehicleCache) {
      return (
        '<section class="card board"><div class="heading">' +
        title('trophy', '好友排行榜') +
        switchBar +
        '</div><p class="empty">正在读取载具统计…</p></section>'
      )
    }
    const carColumns = {
      drive: '驾驶里程',
      ride: '乘车里程',
      driveRate: '驾驶占比',
      avgRide: '场均载具',
      maxSpeed: '最高车速',
    }
    const rowsData = vehicleBoardRows(matches)
    const sorted = [...rowsData].sort((a, b) => (b[carSort] || 0) - (a[carSort] || 0) || b.avgRide - a.avgRide)
    const heading =
      Object.entries(carColumns)
        .map(
          ([key, name]) =>
            '<th><button data-car-sort="' +
            key +
            '" class="' +
            (key === carSort ? 'active' : '') +
            '">' +
            name +
            (key === carSort ? ' ↓' : '') +
            '</button></th>',
        )
        .join('') + '<th>常开车</th>'
    const rows = sorted
      .map((row, i) => {
        const n = row.member
        const showVal = (k) => {
          if (!row.count) return '—'
          if (k === 'avgRide') return fmtKm(row.avgRide)
          if (!row.tracked) return '—'
          if (k === 'drive' || k === 'ride') return fmtKm(row[k])
          if (k === 'driveRate') return number(row.driveRate, 0) + '%'
          return row.maxSpeed ? row.maxSpeed + ' km/h' : '—'
        }
        return (
          '<tr data-member="' +
          n +
          '" class="' +
          (member === n ? 'selected' : '') +
          '"><td><span class="rank r' +
          i +
          '">' +
          (row.count ? i + 1 : '–') +
          '</span></td><td><button class="player">' +
          playerIdentity(n) +
          '</button></td>' +
          Object.keys(carColumns)
            .map((k) => '<td class="' + (carSort === k ? 'accent' : '') + '">' + showVal(k) + '</td>')
            .join('') +
          '<td class="top-car">' +
          escape(row.tracked ? row.topCar : '—') +
          '</td></tr>'
        )
      })
      .join('')
    return (
      '<section class="card board"><div class="heading">' +
      title('trophy', '好友排行榜') +
      switchBar +
      '</div><div class="scroll"><table><thead><tr><th>#</th><th>玩家</th>' +
      heading +
      '</tr></thead><tbody>' +
      rows +
      '</tbody></table></div></section>'
    )
  }
  const score = (row) => (row.count && Number.isFinite(row[sort]) ? row[sort] : -1)
  const sorted = [...board].sort((a, b) => score(b) - score(a) || b.kills - a.kills)
  const heading = Object.entries(columns)
    .map(
      ([key, name]) =>
        '<th><button data-sort="' +
        key +
        '" class="' +
        (key === sort ? 'active' : '') +
        '">' +
        name +
        (key === sort ? ' ↓' : '') +
        '</button></th>',
    )
    .join('')
  const rows = sorted
    .map((row, i) => {
      const n = row.member
      return (
        '<tr data-member="' +
        n +
        '" class="' +
        (member === n ? 'selected' : '') +
        '"><td><span class="rank r' +
        i +
        '">' +
        (row.count ? i + 1 : '–') +
        '</span></td><td><button class="player">' +
        playerIdentity(n) +
        '</button></td>' +
        Object.keys(columns)
          .map((k) => '<td class="' + (sort === k ? 'accent' : '') + '">' + value(row, k) + '</td>')
          .join('') +
        '</tr>'
      )
    })
    .join('')
  return (
    '<section class="card board"><div class="heading">' +
    title('trophy', '好友排行榜') +
    switchBar +
    '</div><div class="scroll"><table><thead><tr><th>#</th><th>玩家</th>' +
    heading +
    '</tr></thead><tbody>' +
    rows +
    '</tbody></table></div></section>'
  )
}

function radar(ready) {
  return '<section class="card radar"><div class="heading">' + title('chart', '能力雷达') +
    '<button id="help" aria-label="指标说明">?</button></div>' + (ready ? '' : empty) + '</section>'
}

function compareView() {
  const other = board[opponent]
  const options = data.members
    .map(
      (name, i) =>
        '<option value="' +
        i +
        '" ' +
        (i === opponent ? 'selected' : '') +
        (i === member ? ' disabled' : '') +
        '>' +
        escape(name) +
        '</option>',
    )
    .join('')
  const rows = Object.entries({
    ...columns,
    kills: '总击杀',
    head: '爆头率',
    assists: '场均助攻',
    time: '平均时长',
  })
    .map(([key, name]) => {
      function show(row) {
        if (!row.count) return '—'
        if (key === 'head') return number(row.head, 1) + '%'
        if (key === 'time') return clock(row.time)
        if (key === 'assists') return number(row.assists, 1)
        return value(row, key)
      }
      return (
        '<div class="versus"><b class="' +
        (selected[key] > other[key] ? 'accent' : '') +
        '">' +
        show(selected) +
        '</b><span>' +
        name +
        '</span><b class="' +
        (other[key] > selected[key] ? 'blue' : '') +
        '">' +
        show(other) +
        '</b></div>'
      )
    })
    .join('')
  const myMeta = formatMeta(data.meta?.[member])
  const otherMeta = formatMeta(data.meta?.[opponent])
  const extraRows = []
  if (myMeta?.level || otherMeta?.level) {
    const a = myMeta?.level?.score ?? -1
    const b = otherMeta?.level?.score ?? -1
    extraRows.push(
      '<div class="versus versus-meta"><b class="' +
        (a > b ? 'accent' : '') +
        '" title="' +
        escape(myMeta?.level?.title || '') +
        '">' +
        escape(myMeta?.level?.text || '—') +
        '</b><span>账号等级</span><b class="' +
        (b > a ? 'blue' : '') +
        '" title="' +
        escape(otherMeta?.level?.title || '') +
        '">' +
        escape(otherMeta?.level?.text || '—') +
        '</b></div>',
    )
  }
  if (myMeta?.clan || otherMeta?.clan) {
    extraRows.push(
      '<div class="versus versus-meta"><b title="' +
        escape(myMeta?.clan?.title || '') +
        '">' +
        escape(myMeta?.clan ? myMeta.clan.short + (myMeta.clan.level != null ? ' Lv.' + myMeta.clan.level : '') : '—') +
        '</b><span>所属公会</span><b title="' +
        escape(otherMeta?.clan?.title || '') +
        '">' +
        escape(
          otherMeta?.clan
            ? otherMeta.clan.short + (otherMeta.clan.level != null ? ' Lv.' + otherMeta.clan.level : '')
            : '—',
        ) +
        '</b></div>',
    )
  }
  return (
    '<section class="card"><div class="heading versusTitle"><button id="swapPlayer">' +
    face(member) +
    escape(data.members[member]) +
    '</button><small>VS</small><select id="opponent" aria-label="对比好友">' +
    options +
    '</select></div>' +
    rows +
    extraRows.join('') +
    '</section>'
  )
}

function history(rows) {
  const filtered = filterPlayerRows(rows, matchFilter)
  const chips = rows.length
    ? '<div class="tags history-filters" role="group" aria-label="对局结果筛选">' +
      matchResultFilters
        .map(([k, name]) => {
          const count = filterPlayerRows(rows, k).length
          return (
            '<button type="button" data-match-filter="' +
            k +
            '" aria-pressed="' +
            (matchFilter === k) +
            '">' +
            name +
            '<em class="chip-count">' +
            count +
            '</em></button>'
          )
        })
        .join('') +
      '</div>'
    : ''
  const items = filtered
    .slice(0, limit)
    .map(({ match: m, player: p }) => {
      const tdm = m.mode === 'tdm'
      const rank = tdm ? (p.rank === 1 ? '胜利' : '失利') : '#' + p.rank
      const info = resolveMap(m.map)
      const thumb = info.image
        ? '<img class="match-thumb" src="' + escape(info.image) + '" alt="" loading="lazy" />'
        : ''
      return (
        '<button class="match ' +
        (p.rank === 1 ? 'won' : '') +
        '" data-match="' +
        m.id +
        '"><strong>' +
        rank +
        '</strong><span class="match-map">' +
        thumb +
        '<span><b>' +
        escape(info.name) +
        '</b><small>' +
        label(m) +
        '</small></span></span>' +
        metrics([
          ['击杀', p.kills],
          ['伤害', p.damage],
          ['分均', number(dpm(p.damage, p.time), 0)],
          [tdm ? '死亡' : '助攻', tdm ? (p.deaths ?? '—') : p.assists],
          ['爆头', p.head],
          ['时长', clock(p.time)],
        ]) +
        '<small>' +
        timestamp(m.date) +
        '</small>' +
        icon('right') +
        '</button>'
      )
    })
    .join('')
  const more = filtered.length > limit ? '<button id="more">加载更多对局</button>' : ''
  const summary =
    matchFilter !== 'all' ? '筛选 ' + filtered.length + ' / ' + rows.length + ' 场' : '共 ' + rows.length + ' 场'
  return (
    '<section class="card history"><div class="heading">' +
    title('list', tab === 'compare' && data.members[opponent] ? '共同对局' : '对局记录') +
    '<small>' +
    summary +
    '</small></div>' +
    chips +
    (items || empty) +
    more +
    '</section>'
  )
}

function applyHeroMap(mapKey) {
  const info = mapKey ? resolveMap(mapKey) : null
  if (info?.image) {
    hero.classList.add('has-map')
    hero.style.setProperty('--hero-map', 'url(' + info.image + ')')
    $('map-badge').textContent = info.name + (info.size ? ' · ' + info.size : '')
    $('map-badge').hidden = false
  } else {
    hero.classList.remove('has-map')
    hero.style.removeProperty('--hero-map')
    $('map-badge').hidden = true
  }
}

function applyHeroPresence(index) {
  const info = presenceLabel(data?.presence?.[index])
  const el = $('presence-badge')
  if (!info) {
    el.hidden = true
    return
  }
  el.className = 'presence-pill is-' + info.state
  el.textContent = info.text
  el.hidden = false
}

function applyHeroMeta(index) {
  const meta = formatMeta(data?.meta?.[index])
  const levelEl = $('level-badge')
  const clanEl = $('clan-badge')
  if (meta?.level) {
    levelEl.className = 'meta-pill level-pill t' + Math.min(5, Math.max(1, meta.level.tier ?? 1))
    levelEl.textContent = meta.level.text
    levelEl.title = meta.level.title
    levelEl.hidden = false
  } else {
    levelEl.hidden = true
  }
  if (meta?.clan) {
    clanEl.className = 'meta-pill clan-pill'
    clanEl.textContent = meta.clan.full
    clanEl.title = meta.clan.title
    clanEl.hidden = false
  } else {
    clanEl.hidden = true
  }
}

function chickenBanner(now) {
  const win = latestChicken(data.matches, now)
  if (!win) return ''
  const { match: m, winners, totalKills, totalDamage, elapsedLabel } = win
  const info = resolveMap(m.map)
  const bg = info.image ? ' style="--chicken-map:url(' + escape(info.image) + ')"' : ''
  const squad = winners
    .map(
      (p) =>
        '<span class="chicken-player">' +
        faceWithStatus(p.member) +
        '<span><b>' +
        escape(p.name) +
        '</b><small>' +
        p.kills +
        ' 杀 · ' +
        p.damage +
        ' 伤</small></span></span>',
    )
    .join('')
  return (
    '<button type="button" class="card chicken-banner' +
    (info.image ? ' has-map' : '') +
    '" data-match="' +
    escape(m.id) +
    '"' +
    bg +
    '>' +
    '<div class="chicken-main">' +
    '<div class="chicken-eyebrow">' +
    icon('trophy') +
    '<span>最新吃鸡</span><em>' +
    escape(elapsedLabel) +
    '</em></div>' +
    '<div class="chicken-title"><strong>' +
    escape(info.name) +
    '</strong><span>' +
    label(m) +
    ' · ' +
    timestamp(m.date) +
    '</span></div>' +
    '</div>' +
    '<div class="chicken-squad">' +
    squad +
    '</div>' +
    '<div class="chicken-totals">' +
    '<span><small>小队击杀</small><b>' +
    totalKills +
    '</b></span>' +
    '<span><small>小队伤害</small><b>' +
    totalDamage +
    '</b></span>' +
    '<span class="chicken-go">查看战局' +
    icon('right') +
    '</span>' +
    '</div>' +
    '</button>'
  )
}

function render() {
  const hash = location.hash.slice(1)
  const nextTab = hash.startsWith('match/') ? 'match'
    : ['history', 'compare', 'team', 'tactical'].includes(hash) ? hash : 'home'
  const leavingTeam = tab === 'team' && nextTab !== 'team'
  const enteringTeam = tab !== 'team' && nextTab === 'team'
  tab = nextTab
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.hash === '#' + tab))
  const isTeam = tab === 'team'
  const standalone = isTeam || tab === 'match' || tab === 'tactical'
  hero.hidden = standalone
  filtersBar.hidden = standalone
  document.body.classList.toggle('is-tactical', tab === 'tactical')
  $('status').hidden = standalone && (data != null || tab !== 'match')
  if (leavingTeam) teamView.unmount()
  if (tab === 'tactical') {
    if (!$('content').querySelector('.tactical')) tactical($('content'))
    return
  }
  if (isTeam) {
    if (enteringTeam || !$('content').querySelector('.team-page')) teamView.mount($('content'), data)
    return
  }
  if (!data) {
    $('content').innerHTML = ''
    return
  }
  if (tab === 'match') {
    const id = hash.slice(6)
    if ($('match-page')?.dataset.id !== id) detail(id)
    return
  }
  const now = Date.now()
  renderDates(now)
  updateLink()
  applyHeroMap($('map').value)
  const isHistory = tab === 'history'
  const scope = filter || (isHistory ? '' : 'battle')
  $('modes').innerHTML = Object.entries(isHistory ? historyModes : modes)
    .map(([k, v]) => '<button aria-pressed="' + (scope === k) + '" data-type="' + k + '">' + v + '</button>')
    .join('')
  const matches = filterMatches(
    data.matches,
    {
      type: scope,
      map: $('map').value,
      period,
      start: $('start').value,
      end: $('end').value,
    },
    now,
  )
  $('name').textContent = data.members[member] || '添加好友'
  $('face').className = 'avatar a' + (member % 4) + ' tone' + member
  applyHeroPresence(member)
  applyHeroMeta(member)
  if (!data.members.length) {
    $('content').innerHTML = '<button id="first">添加第一位玩家</button>'
    return
  }
  $('scope').textContent = historyModes[scope]
  if (!scope) {
    const rows = playerRows(matches, member)
    $('metrics').innerHTML = metrics([['对局数', rows.length]])
    $('content').innerHTML = history(rows)
    return
  }
  board = data.members.map((_, i) => stats(matches, i))
  selected = board[member]
  $('metrics').innerHTML = metrics([
    ['对局数', selected.count],
    ['胜场', selected.wins],
    ['胜率', value(selected, 'win')],
    ['K/D', value(selected, 'kd')],
    ['场均伤害', value(selected, 'damage')],
    ['分均伤害', value(selected, 'dpm')],
    ['总击杀', selected.kills],
  ])
  const comparing = tab === 'compare' && board[opponent] != null
  const rows = comparing
    ? selected.rows.filter((r) => r.match.players.some((p) => p.member === opponent))
    : selected.rows
  const upper =
    tab === 'history'
      ? ''
      : '<div class="layout">' + (comparing ? compareView() : ranking(matches)) + radar(selected.count) + '</div>'
  const highlight = tab === 'home' ? chickenBanner(now) : ''
  const profile = tab === 'compare' ? '<div id="player-profile"></div>' : ''
  $('content').innerHTML = highlight + upper + profile + history(rows)
  const chart = document.querySelector('.radar')
  if (chart && selected.count) {
    mountRadar(chart, board, data.members, member, comparing ? opponent : null, escape)
  }
  if (profile) {
    const names = [data.members[member], data.members[opponent]].filter(Boolean)
    showProfile($('player-profile'), matches, names, request, escape)
  }
}

function modal(name, html, extraClass = '') {
  $('modal').className = extraClass
  $('inside').innerHTML =
    '<div class="heading"><h2>' +
    name +
    '</h2><button id="close" aria-label="关闭">' +
    icon('close') +
    '</button></div>' +
    html
  $('modal').showModal()
  $('modal').scrollTop = 0
}

function roster(edit) {
  const members = data.members
    .map((name, i) => {
      const status = presenceLabel(data.presence?.[i])
      const steamAction = edit
        ? '<button type="button" class="steam-bind' +
          (status ? ' bound' : '') +
          '" data-steam="' +
          i +
          '">' +
          (status ? 'Steam 已绑' : '绑定 Steam') +
          '</button>'
        : ''
      const removeAction = edit && i ? '<button data-remove="' + i + '">移除</button>' : ''
      const currentTag = !edit && member === i ? '<span class="accent">当前</span>' : ''
      return (
        '<div class="member"><button class="player" data-member="' +
        i +
        '">' +
        playerIdentity(i) +
        '</button><div class="member-actions">' +
        steamAction +
        removeAction +
        currentTag +
        '</div></div>'
      )
    })
    .join('')
  const steamHint = edit
    ? '<p class="steam-hint">绑定 Steam 后显示在线 / 正在玩 PUBG 状态。点击「绑定 Steam」粘贴 17 位 Steam64 ID 或主页链接（留空可解绑）。</p>'
    : ''
  const form =
    '<form id="add"><input id="admin" type="password" autocomplete="off" placeholder="管理口令" aria-label="管理口令" required><div><input id="nick" placeholder="Steam 游戏昵称" maxlength="24" required><button class="primary">添加好友</button></div><p id="error" role="alert"></p></form>'
  modal(edit ? '管理好友' : '选择玩家', members + (edit ? steamHint + form : ''))
  if (edit)
    $('add').onsubmit = (e) => {
      e.preventDefault()
      change('add', $('nick').value.trim())
    }
}

async function change(action, name, extra = {}) {
  if (!$('admin').reportValidity()) return
  if (action === 'remove' && !confirm('确认从好友榜移除 ' + name + '？')) return
  $('error').textContent = '正在更新小队…'
  const current = data.members[member]
  $('inside')
    .querySelectorAll('button:not(#close)')
    .forEach((b) => (b.disabled = true))
  try {
    const next = await request({ action, name, ...extra }, $('admin').value.trim())
    member = Math.max(0, next.members.indexOf(current))
    load(next)
    $('modal').close()
    toast(action === 'steam' ? 'Steam 绑定已更新' : '好友名单已更新')
  } catch (error) {
    if ($('error')) $('error').textContent = error.message
    $('inside')
      .querySelectorAll('button')
      .forEach((b) => (b.disabled = false))
  }
}

function bindSteamMember(index) {
  if (!$('admin').reportValidity()) return
  const name = data.members[index]
  const raw = prompt(
    '为 ' + name + ' 绑定 Steam（粘贴 17 位 Steam64 ID 或 steamcommunity.com 个人主页链接；留空保存即解绑）：',
    '',
  )
  if (raw === null) return
  change('steam', name, { steamId: raw.trim() })
}

function openDetail(id) {
  window.history.replaceState({ scroll: window.scrollY, limit }, '', location.href)
  window.history.pushState({ fromList: true }, '', '#match/' + id)
  render()
  window.scrollTo(0, 0)
}

async function detail(id) {
  const m = data.matches.find((match) => match.id === id)
  const p = m?.players.find((player) => player.member === member) ?? m?.players.find((player) => player.member != null)
  if (!p) {
    $('content').innerHTML = '<p class="empty">对局不存在 · <a href="#history">返回对局记录</a></p>'
    return
  }
  const rows = [...m.players].sort((a, b) => a.rank - b.rank || b.kills - a.kills)
  const tdm = m.mode === 'tdm'
  const columns = ['排名', '玩家', '击杀', tdm ? '死亡' : '击倒', '伤害', '分均伤害', '助攻', '爆头', '最远击杀']
  const scores = rows
    .map(
      (x) =>
        '<tr class="' +
        (x === p ? 'selected' : '') +
        '"><td>#' +
        x.rank +
        '</td><td' +
        (x.playedAs ? ' title="本局游戏 ID · ' + escape(x.playedAs) + '"' : '') +
        '>' +
        escape(x.name) +
        '</td><td>' +
        x.kills +
        '</td><td>' +
        (tdm ? (x.deaths ?? '—') : x.knocks) +
        '</td><td>' +
        x.damage +
        '</td><td>' +
        number(dpm(x.damage, x.time), 0) +
        '</td><td>' +
        x.assists +
        '</td><td>' +
        x.head +
        '</td><td>' +
        x.longest +
        ' m</td></tr>',
    )
    .join('')
  const info = resolveMap(m.map)
  const banner = info.image
    ? '<div class="modal-map-hero" style="--modal-map:url(' +
      escape(info.image) +
      ')"><div class="modal-map-meta"><strong>' +
      escape(info.name) +
      '</strong><span>' +
      escape(info.en.toUpperCase()) +
      (info.size ? ' · ' + escape(info.size) : '') +
      '</span></div><p>' +
      label(m) +
      ' · ' +
      timestamp(m.date) +
      ' · ' +
      clock(m.duration) +
      ' · ' +
      m.size +
      ' 人</p></div>'
    : '<p>' + label(m) + ' · ' + timestamp(m.date) + ' · ' + clock(m.duration) + ' · ' + m.size + ' 人</p>'
  const grid = metrics([
    ['存活', clock(p.time)],
    ['救援', p.revives],
    ['治疗', p.heals],
    ['能量', p.boosts],
    ['步行', p.walk + ' m'],
    ['载具', p.ride + ' m'],
  ])
  $('content').innerHTML = `
    <article id="match-page" data-id="${escape(id)}">
      <div class="detail-bar"><button id="back-match">‹ 返回</button><b>${escape(p.name)}</b></div>
      <section class="card scores">${banner}
        <div class="scroll"><table><thead><tr>${columns.map((c) => '<th>' + c + '</th>').join('')}</tr></thead>
          <tbody>${scores}</tbody></table></div>
        <div class="metrics">${grid}</div>
        <div class="vehicle-summary" id="match-vehicles" hidden></div>
      </section>
      <div class="battle-layout"><section class="card" id="log">正在读取事件…</section></div>
    </article>`
  $('back-match').onclick = () => {
    if (window.history.state?.fromList) window.history.back()
    else location.hash = 'history'
  }
  const log = $('log')
  const events = combatView(log, m, p, escape, clock)
  const query = '?match=' + encodeURIComponent(id)
  const map = routeMap(m)
  if (map) {
    const container = document.createElement('section')
    container.className = 'card routes'
    log.before(container)
    const players = [p, ...m.players.filter((other) => other !== p && other.team === p.team)]
    showRoutes(container, map, players, () => request(null, null, query + '&team=' + encodeURIComponent(p.team)), events)
    request(null, '', '?profile=' + encodeURIComponent(p.name))
      .then((res) => {
        const el = $('match-vehicles')
        if (!el?.isConnected) return
        const cars = Object.entries(res.games?.[id]?.mine?.vehicles || {})
          .sort((a, b) => b[1].drive + b[1].ride - (a[1].drive + a[1].ride))
        if (!cars.length) return
        el.innerHTML =
          '<span class="veh-strip-title"><img class="kf-icon kf-veh" src="/icons/kf-vehicle.webp" alt="">本局载具</span>' +
          cars
            .slice(0, 4)
            .map(([name, v]) => {
              const stats = []
              if (v.drive) stats.push('<em class="v-drive">驾 ' + fmtKm(v.drive) + '</em>')
              if (v.ride) stats.push('<em class="v-ride">乘 ' + fmtKm(v.ride) + '</em>')
              if (v.maxSpeed) stats.push('<em class="v-speed">' + v.maxSpeed + ' km/h</em>')
              return `<div class="veh-chip"><b>${escape(name)}</b><span>${stats.join('')}</span></div>`
            })
            .join('')
        el.hidden = false
      })
      .catch(() => {})
  }
  try {
    const timeline = await request(null, null, query + '&detail=1')
    if (log.isConnected) events.mount(timeline)
  } catch {
    log.textContent = '该场的详细事件暂时无法读取。'
  }
}

async function refresh(mode = 'load') {
  const manual = mode === 'manual'
  const auto = mode === 'auto'
  if (syncing && mode !== 'load') return
  if (auto && (!data || data.readOnly || document.hidden)) return
  if (mode !== 'load') syncing = true
  $('sync').disabled = true
  try {
    const body = mode === 'load' ? null : auto ? { action: 'sync', auto: true } : { action: 'sync' }
    const next = await request(body)
    const changed = next.updated !== data?.updated
    if (mode !== 'load') lastCheck = Date.now()
    if (manual) toast(changed ? '战绩已同步' : '已是最近同步的记录')
    else if (auto && changed) toast('已同步最新战绩')
    load(next)
  } catch (error) {
    if (mode === 'load' && !data) $('status').textContent = '读取失败，请点击同步战绩重试。'
    if (auto) {
      lastCheck = Date.now()
      console.warn('Auto sync skipped', error.message)
    } else toast(error.message)
  } finally {
    if (mode !== 'load') syncing = false
    $('sync').disabled = false
  }
}

function maybeAutoSync() {
  if (!data || data.readOnly || syncing || document.hidden) return
  if (Date.now() - Math.max(lastCheck, data.updated || 0) >= AUTO_SYNC_MS) refresh('auto')
}
function closeDates() {
  $('dates').open = false
  $('date-label').focus({ preventScroll: true })
}
$('dates').addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeDates()
})
document.addEventListener('click', (e) => {
  const menu = document.querySelector('.radar-select[open]')
  if (menu && !menu.contains(e.target)) menu.open = false
  if (!$('dates').contains(e.target)) $('dates').open = false
  const item = e.target.closest('[data-member],[data-type],[data-sort],[data-car-sort],[data-board],[data-match-filter],[data-match],[data-remove],[data-steam],button')
  if (!item) return
  const target = item.closest('[data-member]') || item
  const d = target.dataset
  if (item.id === 'sync') return refresh('manual')
  if (item.id === 'close') return $('modal').close()
  if (item.id === 'date-done') return closeDates()
  if (!data) return
  if (item.id === 'manage' || item.id === 'first') return roster(true)
  if (item.id === 'pick' || item.id === 'swapPlayer') return roster(!data.members.length)
  if (item.id === 'help')
    return modal(
      '指标说明',
      '<p>默认合计标准匹配和排位。自定义房间、街机各自统计。场均伤害为所选范围的总伤害除以对局数，分均伤害（每分钟伤害）为总伤害除以总生存分钟数。</p><p>各项按当前筛选范围内的小队最高值归一化。伤害、击杀、助攻、生存按场均计算，爆头率为爆头击杀占比。好友平均取有对局的成员均值，含当前玩家。</p><p>K/D 为总击杀除以死亡次数。团队淘汰赛按事件逐次计算死亡，事件缺失时显示横线。无死亡时显示击杀数。</p>',
    )
  if (d.steam !== undefined) return bindSteamMember(Number(d.steam))
  if (d.remove !== undefined) return change('remove', data.members[Number(d.remove)])
  if (d.match) return openDetail(d.match)
  if (d.member !== undefined) {
    const next = Number(d.member)
    if (opponent === next) opponent = member
    member = next
    $('modal').close()
    limit = 10
  } else if (d.period) {
    period = d.period
    closeDates()
    limit = 10
  } else if (d.type !== undefined) {
    filter = d.type
    limit = 10
  } else if (d.matchFilter !== undefined) {
    matchFilter = d.matchFilter
    limit = 10
  } else if (d.board) {
    boardMode = d.board
    if (boardMode === 'vehicles') ensureVehicles()
  } else if (d.carSort) carSort = d.carSort
  else if (d.sort) sort = d.sort
  else if (item.id === 'more') limit += 20
  else return
  render()
})
document.addEventListener('change', (e) => {
  if (e.target.id === 'opponent') opponent = Number(e.target.value)
  else if (['range', 'start', 'end'].includes(e.target.id)) {
    period = $('range').value
    if (e.target.id === 'range' && period === 'day') $('start').value = $('end').value
    if ($('start').value > $('end').value) {
      if (e.target.id === 'end') $('start').value = $('end').value
      else $('end').value = $('start').value
    }
  } else if (e.target.id !== 'map') return
  limit = 10
  render()
})
window.addEventListener('hashchange', () => {
  const returning = tab === 'match' && window.history.state?.scroll != null
  if (data) restoreFilters()
  limit = returning ? window.history.state.limit : 10
  const scroll = returning ? window.history.state.scroll : 0
  render()
  window.scrollTo(0, scroll)
})
async function refreshPresence() {
  if (!data || document.hidden) return
  if (!data.presence?.some((item) => item?.bound)) return
  try {
    const result = await request(null, '', '?presence=1')
    if (Array.isArray(result.presence)) {
      data.presence = result.presence
      if (tab === 'team') teamView.update(data)
      else if (tab !== 'compare' && !document.querySelector('.radar-select[open]')) render()
      else applyHeroPresence(member)
    }
  } catch {
    // Presence refresh is best-effort.
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    maybeAutoSync()
    refreshPresence()
  }
})
setInterval(maybeAutoSync, 60 * 1000)
setInterval(refreshPresence, 60 * 1000)
render()
refresh('load').then(maybeAutoSync)
