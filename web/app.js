import {
  types,
  resolveMap,
  routeMap,
  modeName,
  dpm,
  stats,
  playerRows,
  localDate,
  dateRange,
  filterMatches,
  filterEvents,
  combatStats,
  presenceLabel,
} from './stats.js'
import { createTeamView } from './team.js'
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
const title = (key, label) => '<h2>' + icon(key) + label + '</h2>'
const label = (m) => escape((types[m.type] || m.type) + ' · ' + modeName(m.mode))
const mapLabel = (m) => escape(resolveMap(m.map).name)
const hero = document.querySelector('.hero')
const filtersBar = document.querySelector('.filters')
const teamView = createTeamView({ toast })
let data, board, selected, chartOther, timer
let lastCheck = 0
let syncing = false
const AUTO_SYNC_MS = 10 * 60 * 1000
let member = 0,
  opponent = 1,
  sort = 'damage',
  limit = 10,
  filter = ''
let tab = 'home'
let period = 'all'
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
  if (opponent < 0) opponent = member === 0 ? 1 : 0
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

function ranking() {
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
        faceWithStatus(n) +
        '<span class="player-name">' +
        escape(data.members[n]) +
        presenceTag(n) +
        '</span></button></td>' +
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
    '<small>' +
    data.members.length +
    ' 名成员</small></div><div class="scroll"><table><thead><tr><th>#</th><th>玩家</th>' +
    heading +
    '</tr></thead><tbody>' +
    rows +
    '</tbody></table></div></section>'
  )
}

const axes = [
  ['damage', '伤害'],
  ['avg', '击杀'],
  ['head', '爆头率'],
  ['time', '生存'],
  ['win', '胜率'],
  ['assists', '助攻'],
]
function radar() {
  const compare = tab === 'compare'
  const active = board.filter((row) => row.count)
  const mean = {}
  const maxima = {}
  for (const [k] of axes) {
    mean[k] = active.reduce((s, row) => s + row[k], 0) / (active.length || 1)
    maxima[k] = Math.max(0.001, ...active.map((row) => row[k]))
  }
  chartOther = compare ? board[opponent] : mean
  if (!selected.count || !chartOther || chartOther.count === 0)
    return (
      '<section class="card radar"><div class="heading">' +
      title('chart', '能力雷达') +
      '</div>' +
      empty +
      '</section>'
    )
  function point(i, radius) {
    const angle = (Math.PI * i) / 3
    return [170 + radius * Math.sin(angle), 143 - radius * Math.cos(angle)]
  }
  const points = (r, row) =>
    axes.map(([k], i) => point(i, row ? (r * row[k]) / maxima[k] : r).join(',')).join(' ')
  const grid = [20, 40, 60, 80, 100].map((r) => '<polygon points="' + points(r) + '"/>').join('')
  const labels = axes
    .map(([, name], i) => {
      const [x, y] = point(i, 100)
      const [tx, ty] = point(i, 131)
      return (
        '<path d="M170 143L' +
        x +
        ' ' +
        y +
        '"/><text x="' +
        tx +
        '" y="' +
        (ty + 5) +
        '">' +
        name +
        '</text>'
      )
    })
    .join('')
  const dots = axes
    .map(([key], i) => {
      const [x, y] = point(i, (100 * selected[key]) / maxima[key])
      return (
        '<circle cx="' +
        x +
        '" cy="' +
        y +
        '" r="3.4"><title>' +
        number(selected[key], 1) +
        '</title></circle>'
      )
    })
    .join('')
  const legend =
    '<div class="legend"><span>' +
    escape(data.members[member]) +
    '</span><span>' +
    (compare ? escape(data.members[opponent]) : '好友平均') +
    '</span></div>'
  return (
    '<section class="card radar"><div class="heading">' +
    title('chart', '能力雷达') +
    '<button id="help" aria-label="指标说明">?</button></div><svg class="plot" viewBox="0 0 340 292" role="img" aria-label="六项能力对比">' +
    grid +
    labels +
    '<polygon class="other" points="' +
    points(100, chartOther) +
    '"/><polygon class="mine" points="' +
    points(100, selected) +
    '"/>' +
    dots +
    '</svg>' +
    legend +
    '</section>'
  )
}

function compareView() {
  if (data.members.length < 2) return empty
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
  return (
    '<section class="card"><div class="heading versusTitle"><button id="swapPlayer">' +
    face(member) +
    escape(data.members[member]) +
    '</button><small>VS</small><select id="opponent" aria-label="对比好友">' +
    options +
    '</select></div>' +
    rows +
    '</section>'
  )
}

function history(rows) {
  const items = rows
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
  const more = rows.length > limit ? '<button id="more">加载更多对局</button>' : ''
  return (
    '<section class="card history"><div class="heading">' +
    title('list', tab === 'compare' ? '共同对局' : '对局记录') +
    '<small>共 ' +
    rows.length +
    ' 场</small></div>' +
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

function render() {
  const nextTab = ['history', 'compare', 'team'].includes(location.hash.slice(1))
    ? location.hash.slice(1)
    : 'home'
  const leavingTeam = tab === 'team' && nextTab !== 'team'
  const enteringTeam = tab !== 'team' && nextTab === 'team'
  tab = nextTab
  document.querySelectorAll('nav a').forEach((a) => a.classList.toggle('active', a.hash === '#' + tab))
  const isTeam = tab === 'team'
  hero.hidden = isTeam
  filtersBar.hidden = isTeam
  $('status').hidden = isTeam
  if (isTeam) {
    if (enteringTeam || !$('content').querySelector('.team-page')) teamView.mount($('content'), data)
    return
  }
  if (leavingTeam) teamView.unmount()
  if (!data) {
    $('content').innerHTML = ''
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
  const common = selected.rows.filter((r) => r.match.players.some((p) => p.member === opponent))
  const upper =
    tab === 'history'
      ? ''
      : '<div class="layout">' + (tab === 'home' ? ranking() : compareView()) + radar() + '</div>'
  $('content').innerHTML = upper + history(tab === 'compare' ? common : selected.rows)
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
        faceWithStatus(i) +
        '<span class="player-name">' +
        escape(name) +
        presenceTag(i) +
        '</span></button><div class="member-actions">' +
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

const eventLabels = { knock: '击倒', kill: '淘汰', revive: '扶起' }

function eventLine(event, highlighted) {
  const kind = event.kind ?? 'kill'
  const actor = (name) =>
    '<span class="' + (highlighted.has(name) ? 'accent' : '') + '">' + escape(name) + '</span>'
  const detail =
    kind === 'revive'
      ? ''
      : [event.weapon, event.head && '爆头', event.meters + ' m'].filter(Boolean).join(' · ')
  return (
    '<div class="event"><time>' +
    clock(event.at) +
    '</time>' +
    actor(event.from) +
    '<b data-kind="' +
    escape(kind) +
    '">' +
    eventLabels[kind] +
    '</b>' +
    actor(event.to) +
    '<small>' +
    escape(detail) +
    '</small></div>'
  )
}

function renderTimeline(log, timeline, match, player) {
  const friends = match.players.filter((p) => p.member != null).sort((a, b) => a.member - b.member)
  const names = new Set()
  const buttons = friends
    .map((p, i) => '<button data-friend="' + i + '">' + escape(p.name) + '</button>')
    .join('')
  log.innerHTML =
    '<h3>关键事件</h3>' +
    '<div class="friend-tabs" role="group" aria-label="筛选本局好友，可多选">' +
    '<button data-friend="all">全部</button>' +
    buttons +
    '</div>' +
    '<div class="combat-summary" aria-live="polite"></div><div class="events"></div>'
  const tabs = log.querySelector('.friend-tabs')
  const list = log.querySelector('.events')
  const legacy = timeline.some((event) => !event.kind)
  const hasKnocks =
    timeline.some((event) => event.kind === 'knock' || event.kind === 'revive') ||
    (!legacy && /squad|duo|ibr/.test(match.mode))

  function summary(name) {
    const stats = combatStats(timeline, name)
    const counts = hasKnocks
      ? [
          '击倒 ' + stats.knocks,
          '淘汰 ' + stats.kills,
          '扶人 ' + stats.revives,
          '被击倒 ' + stats.knocked,
          '被淘汰 ' + stats.deaths,
          '被扶 ' + stats.rescued,
        ]
      : ['淘汰 ' + stats.kills, '被淘汰 ' + stats.deaths]
    return (
      '<div><b>' +
      escape(name) +
      '</b>' +
      counts.map((value) => '<span>' + value + '</span>').join('') +
      '</div>'
    )
  }

  function draw() {
    const events = filterEvents(timeline, names)
    for (const button of tabs.children) {
      const index = button.dataset.friend
      const active = index === 'all' ? !names.size : names.has(friends[index].name)
      button.setAttribute('aria-pressed', active)
    }
    log.querySelector('.combat-summary').innerHTML =
      [...names].map(summary).join('') +
      '<small>共 ' +
      events.length +
      ' 条事件 · 好友可多选' +
      (legacy ? ' · 该场仅存有淘汰记录' : '') +
      '</small>'
    const highlighted = names.size ? names : new Set([player.name])
    list.innerHTML =
      events.map((event) => eventLine(event, highlighted)).join('') || '<p>没有符合条件的事件</p>'
  }
  tabs.addEventListener('click', (event) => {
    const index = event.target.closest('button')?.dataset.friend
    if (index == null) return
    if (index === 'all') names.clear()
    else {
      const name = friends[index].name
      if (names.has(name)) names.delete(name)
      else names.add(name)
    }
    draw()
  })
  draw()
}

async function detail(id) {
  const m = data.matches.find((match) => match.id === id)
  const p = m.players.find((player) => player.member === member)
  const rows = [...m.players].sort((a, b) => a.rank - b.rank || b.kills - a.kills)
  const tdm = m.mode === 'tdm'
  const columns = ['排名', '玩家', '击杀', tdm ? '死亡' : '击倒', '伤害', '分均伤害', '助攻', '爆头', '最远击杀']
  const scores = rows
    .map(
      (x) =>
        '<tr class="' +
        (x.member === member ? 'selected' : '') +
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
  modal(
    mapLabel(m) + ' · ' + escape(p.name),
    banner +
      '<div class="scroll"><table><thead><tr>' +
      columns.map((c) => '<th>' + c + '</th>').join('') +
      '</tr></thead><tbody>' +
      scores +
      '</tbody></table></div><div class="metrics">' +
      grid +
      '</div><div id="log">正在读取事件…</div>',
    info.image ? 'has-map-hero' : '',
  )
  const log = $('log')
  const query = '?match=' + encodeURIComponent(id)
  const map = routeMap(m)
  if (map) {
    const container = document.createElement('section')
    container.className = 'routes'
    log.before(container)
    const players = [p, ...m.players.filter((other) => other !== p && other.team === p.team)]
    showRoutes(container, map, players, () => request(null, null, query + '&team=' + encodeURIComponent(p.team)))
  }
  try {
    const timeline = await request(null, null, query)
    renderTimeline(log, timeline, m, p)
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
  if (!$('dates').contains(e.target)) $('dates').open = false
  const item = e.target.closest('[data-member],[data-type],[data-sort],[data-match],[data-remove],[data-steam],button')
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
  if (d.match) return detail(d.match)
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
  } else if (d.sort) sort = d.sort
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
  if (data) restoreFilters()
  limit = 10
  render()
  window.scrollTo(0, 0)
})
async function refreshPresence() {
  if (!data || document.hidden) return
  if (!data.presence?.some((item) => item?.bound)) return
  try {
    const result = await request(null, '', '?presence=1')
    if (Array.isArray(result.presence)) {
      data.presence = result.presence
      if (tab === 'team') teamView.update(data)
      else render()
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
