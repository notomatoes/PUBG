export const types = {
  official: '标准',
  custom: '自定义',
  competitive: '排位',
  arcade: '街机',
  event: '活动',
  airoyale: '人机',
  tutorialatoz: '训练',
}
export const mapInfo = {
  Boardwalk_Main: { name: '海滨步道', en: 'Boardwalk', image: '/maps/boardwalk.webp', size: 'TDM', pool: 'tdm' },
  Italy_TDM_Main: { name: '意大利小镇', en: 'Italy', image: '/maps/italy.webp', size: 'TDM', pool: 'tdm' },
  PillarCompound_Main: { name: 'Pillar 基地', en: 'Pillar Compound', size: 'TDM', pool: 'tdm' },
  Hacienda_M_Main: { name: '庄园', en: 'Hacienda', size: 'TDM', pool: 'tdm' },
  Heaven_Main: { name: '褐湾', en: 'Haven', image: '/maps/haven.webp', size: '1×1 km', pool: 'small', extent: 1020 },
  Summerland_Main: { name: '卡拉金', en: 'Karakin', image: '/maps/karakin.webp', size: '2×2 km', pool: 'small', extent: 2040 },
  Chimera_Main: { name: '帕拉莫', en: 'Paramo', image: '/maps/paramo.webp', size: '3×3 km', pool: 'small', extent: 3060 },
  Savage_Main: { name: '萨诺', en: 'Sanhok', image: '/maps/sanhok.webp', size: '4×4 km', pool: 'small', extent: 4080 },
  Baltic_Main: { name: '艾伦格', en: 'Erangel', image: '/maps/erangel.webp', size: '8×8 km', pool: 'large', extent: 8160 },
  Erangel_Main: { name: '艾伦格', en: 'Erangel', image: '/maps/erangel.webp', size: '8×8 km', pool: 'large', extent: 8160 },
  Desert_Main: { name: '米拉玛', en: 'Miramar', image: '/maps/miramar.webp', size: '8×8 km', pool: 'large', extent: 8160 },
  DihorOtok_Main: { name: '维寒迪', en: 'Vikendi', image: '/maps/vikendi.webp', size: '8×8 km', pool: 'large', extent: 8160 },
  Tiger_Main: { name: '泰戈', en: 'Taego', image: '/maps/taego.webp', size: '8×8 km', pool: 'large', extent: 8160 },
  Kiki_Main: { name: '帝斯顿', en: 'Deston', image: '/maps/deston.webp', size: '8×8 km', pool: 'large', extent: 8160 },
  Neon_Main: { name: '荣都', en: 'Rondo', image: '/maps/rondo.webp', size: '8×8 km', pool: 'large', extent: 8160 },
  Range_Main: { name: '训练场', en: 'Camp Jackal', image: '/maps/jackal.webp', size: '2×2 km', pool: 'other' },
}
export const maps = Object.fromEntries(Object.entries(mapInfo).map(([key, info]) => [key, info.name]))

// Telemetry coordinates include a margin around the playable area.
// https://documentation.pubg.com/en/telemetry-objects.html#location
export function routeMap(match) {
  if (match.type !== 'official' && match.type !== 'competitive') return null
  if (!/^(normal-)?(solo|duo|squad)(-fpp)?$/.test(match.mode)) return null
  return battleMap(match.map)
}

export function battleMap(key) {
  const info = mapInfo[key]
  if (!info?.extent) return null
  return {
    extent: info.extent,
    image: info.image.replace('/maps/', '/maps/detail/'),
    name: info.name,
  }
}

export const customMaps = Object.entries(mapInfo)
  .filter(([key, info]) => key !== 'Erangel_Main' && info.pool !== 'other')
  .map(([id, info]) => ({ id, ...info }))

export function resolveMap(key) {
  return (
    mapInfo[key] || {
      name: String(key || '').replace('_Main', ''),
      en: String(key || '').replace('_Main', ''),
      image: '',
      size: '',
      pool: 'other',
    }
  )
}

export function shuffle(items, random = Math.random) {
  const result = [...items]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

export function splitGroups(players, { mode = 'size', value = 4, balance = false } = {}, random = Math.random) {
  if (!players.length) return []
  const amount = Math.max(1, Math.floor(Number(value) || 1))
  const teamCount =
    mode === 'teams' ? Math.min(players.length, amount) : Math.max(1, Math.ceil(players.length / amount))
  const groups = Array.from({ length: teamCount }, () => [])
  if (balance) {
    // Shuffle first so ties and unrated guests distribute fairly before snake-drafting.
    const ranked = shuffle(players, random).sort((a, b) => (b.rating ?? -1) - (a.rating ?? -1))
    ranked.forEach((player, i) => {
      const round = Math.floor(i / teamCount)
      const slot = round % 2 === 0 ? i % teamCount : teamCount - 1 - (i % teamCount)
      groups[slot].push(player)
    })
    return groups
  }
  shuffle(players, random).forEach((player, i) => {
    groups[i % teamCount].push(player)
  })
  return groups
}

export function pickRandomMap(pool, currentId = '', random = Math.random) {
  if (!pool.length) return null
  if (pool.length === 1) return pool[0]
  const candidates = pool.filter((id) => id !== currentId)
  const list = candidates.length ? candidates : pool
  return list[Math.floor(random() * list.length)]
}

export function formatLastSeen(time, now = Date.now()) {
  if (!time) return ''
  const diff = Math.max(0, now - time)
  const mins = Math.floor(diff / 60000)
  if (mins < 1) return '刚刚在线'
  if (mins < 60) return mins + ' 分钟前在线'
  const hours = Math.floor(mins / 60)
  if (hours < 24) return hours + ' 小时前在线'
  const days = Math.floor(hours / 24)
  return days + ' 天前在线'
}

export function presenceLabel(entry, now = Date.now()) {
  if (!entry?.bound) return null
  if (entry.state === 'pubg') return { state: 'pubg', short: 'PUBG', text: '正在玩 PUBG' }
  if (entry.state === 'game') {
    const game = entry.game || '游戏中'
    return { state: 'game', short: game, text: '正在玩 ' + game }
  }
  if (entry.state === 'online') return { state: 'online', short: '在线', text: 'Steam 在线' }
  if (entry.state === 'away') return { state: 'away', short: '离开', text: 'Steam 离开' }
  const seen = formatLastSeen(entry.lastLogoff, now)
  return { state: 'offline', short: '离线', text: seen ? '离线 · ' + seen : 'Steam 离线' }
}
export function modeName(mode) {
  const base = mode.replace('normal-', '').replace('-fpp', '')
  const label = { tdm: '团队淘汰赛', solo: '单排', duo: '双排', squad: '四排', ibr: '激战模式' }[base] || base
  return label + (mode.endsWith('-fpp') ? ' · FPP' : '')
}

export function localDate(time) {
  return new Date(new Date(time).getTime() + 8 * 3600000).toISOString().slice(0, 10)
}

export function dateRange({ period, start, end }, now = Date.now()) {
  const today = localDate(now)
  if (period === 'day' || period === 'custom') {
    const from = start || end || today
    const to = period === 'day' ? from : end || from
    return from > to ? [to, from] : [from, to]
  }
  if (period === 'today') return [today, today]
  if (period === 'yesterday') {
    const yesterday = localDate(now - 86400000)
    return [yesterday, yesterday]
  }
  if (period === '7' || period === '14') return [localDate(now - (Number(period) - 1) * 86400000), today]
  return ['', today]
}

export function filterMatches(matches, filters, now = Date.now()) {
  const { map, type } = filters
  const [from, to] = dateRange(filters, now)
  return matches.filter((m) => {
    const day = localDate(m.date)
    const inMode =
      type === 'battle' ? m.type === 'official' || m.type === 'competitive' : !type || m.type === type
    return inMode && (!map || m.map === map) && day >= from && day <= to
  })
}

export function filterEvents(timeline, names) {
  if (!names.size) return timeline
  return timeline.filter((event) => names.has(event.from) || names.has(event.to))
}

export function combatStats(timeline, name) {
  const totals = { knocks: 0, knocked: 0, kills: 0, deaths: 0, revives: 0, rescued: 0 }
  for (const event of timeline) {
    const kind = event.kind ?? 'kill'
    if (kind === 'damage') continue
    if (kind === 'revive') {
      if (event.from === name) totals.revives++
      if (event.to === name) totals.rescued++
    } else if (kind === 'kill' || kind === 'knock') {
      if (event.from === name && event.to !== name) totals[kind === 'knock' ? 'knocks' : 'kills']++
      if (event.to === name) totals[kind === 'knock' ? 'knocked' : 'deaths']++
    }
  }
  return totals
}

export function playerRows(matches, member) {
  const rows = []
  for (const match of matches) {
    const player = match.players.find((p) => p.member === member)
    if (player) rows.push({ match, player })
  }
  return rows
}

// One row per match involving any tracked squad member, aggregated across those members.
export function squadRows(matches) {
  const rows = []
  for (const match of matches) {
    const members = match.players
      .filter((p) => p.member != null)
      .sort((a, b) => (b.kills || 0) - (a.kills || 0) || (b.damage || 0) - (a.damage || 0))
    if (!members.length) continue
    const rank = Math.min(...members.map((p) => p.rank))
    const kills = members.reduce((s, p) => s + (p.kills || 0), 0)
    const damage = members.reduce((s, p) => s + (p.damage || 0), 0)
    const assists = members.reduce((s, p) => s + (p.assists || 0), 0)
    const head = members.reduce((s, p) => s + (p.head || 0), 0)
    const time = Math.max(...members.map((p) => p.time || 0))
    const totalTime = members.reduce((s, p) => s + (p.time || 0), 0)
    const deathsKnown = match.mode !== 'tdm' || members.every((p) => p.deaths != null)
    const deaths = deathsKnown
      ? members.reduce((s, p) => s + (match.mode === 'tdm' ? p.deaths : Number(p.death !== 'alive')), 0)
      : NaN
    rows.push({
      match,
      player: { rank, kills, damage, assists, head, time, totalTime, deaths },
      members,
    })
  }
  return rows
}

export function squadStats(matches) {
  const rows = squadRows(matches)
  const count = rows.length
  const divisor = count || 1
  const wins = rows.filter((r) => r.player.rank === 1).length
  const kills = rows.reduce((s, r) => s + r.player.kills, 0)
  const deaths = rows.reduce((s, r) => s + r.player.deaths, 0)
  const damage = rows.reduce((s, r) => s + r.player.damage, 0)
  const totalTime = rows.reduce((s, r) => s + r.player.totalTime, 0)
  return {
    rows,
    member: -1,
    count,
    wins,
    kills,
    deaths,
    kd: deaths === 0 ? kills : kills / deaths,
    win: (wins / divisor) * 100,
    damage: damage / divisor,
    dpm: dpm(damage, totalTime),
    avg: kills / divisor,
    assists: rows.reduce((s, r) => s + r.player.assists, 0) / divisor,
    head: (rows.reduce((s, r) => s + r.player.head, 0) / (kills || 1)) * 100,
    time: rows.reduce((s, r) => s + r.player.time, 0) / divisor,
  }
}

export function latestChicken(matches, now = Date.now()) {
  let latest = null
  for (const match of matches) {
    if ((match.type !== 'official' && match.type !== 'competitive') || match.mode === 'tdm') continue
    const winners = match.players
      .filter((p) => p.member != null && p.rank === 1)
      .sort((a, b) => (b.kills || 0) - (a.kills || 0) || (b.damage || 0) - (a.damage || 0))
    if (!winners.length) continue
    if (!latest || match.date.localeCompare(latest.match.date) > 0) {
      latest = { match, winners }
    }
  }
  if (!latest) return null
  const dayMs = 86400000
  const today = Date.parse(localDate(now) + 'T00:00:00Z')
  const wonDay = Date.parse(localDate(latest.match.date) + 'T00:00:00Z')
  const daysAgo = Math.max(0, Math.round((today - wonDay) / dayMs))
  const elapsedLabel = daysAgo === 0 ? '今天' : daysAgo === 1 ? '昨天' : daysAgo + ' 天前'
  const totalKills = latest.winners.reduce((sum, p) => sum + (p.kills || 0), 0)
  const totalDamage = latest.winners.reduce((sum, p) => sum + (p.damage || 0), 0)
  return { ...latest, totalKills, totalDamage, daysAgo, elapsedLabel }
}

export function dpm(damage, time) {
  return time > 0 ? (damage * 60) / time : NaN
}

export function stats(matches, member) {
  const rows = playerRows(matches, member)
  const sum = (field) => rows.reduce((s, r) => s + (r.player[field] || 0), 0)
  const count = rows.length
  const divisor = count || 1
  const kills = sum('kills')
  const wins = rows.filter((r) => r.player.rank === 1).length
  const deaths = rows.reduce((total, { match, player }) => {
    if (match.mode === 'tdm') return total + (player.deaths ?? NaN)
    return total + Number(player.death !== 'alive')
  }, 0)
  const damage = sum('damage')
  const time = sum('time')
  return {
    rows,
    member,
    count,
    wins,
    kills,
    deaths,
    kd: deaths === 0 ? kills : kills / deaths,
    win: (wins / divisor) * 100,
    damage: damage / divisor,
    dpm: dpm(damage, time),
    avg: kills / divisor,
    assists: sum('assists') / divisor,
    head: (sum('head') / (kills || 1)) * 100,
    time: time / divisor,
    distance: sum('longest') / divisor,
  }
}

export const matchResultFilters = [
  ['all', '全部'],
  ['win', '吃鸡'],
  ['top3', '前 3'],
  ['top10', '前 10'],
  ['k5', '5杀+'],
  ['d500', '500伤+'],
  ['k0', '0 杀'],
  ['early', '速死'],
]

export function filterPlayerRows(rows, key = 'all') {
  if (!key || key === 'all') return rows
  return rows.filter(({ match: m, player: p }) => {
    const br = m.mode !== 'tdm'
    if (key === 'win') return p.rank === 1
    if (key === 'top3') return br && p.rank >= 1 && p.rank <= 3
    if (key === 'top10') return br && p.rank >= 1 && p.rank <= 10
    if (key === 'k5') return p.kills >= 5
    if (key === 'd500') return p.damage >= 500
    if (key === 'k0') return p.kills === 0
    if (key === 'early') return br && p.time > 0 && p.time < 180
    return true
  })
}

export function formatMeta(meta) {
  if (!meta) return null
  const level = Number.isFinite(meta.level) ? meta.level : null
  const tier = Number.isFinite(meta.tier) ? meta.tier : null
  const levelInfo =
    level != null
      ? {
          tier,
          level,
          score: (tier ?? 0) * 1000 + level,
          text: tier != null ? 'T' + tier + ' Lv.' + level : 'Lv.' + level,
          title:
            (tier != null ? '生存熟练度 ' + tier + ' 阶 ' + level + ' 级' : '生存熟练度 ' + level + ' 级') +
            (Number.isFinite(meta.totalMatches) ? ' · 累计 ' + meta.totalMatches + ' 场' : ''),
        }
      : null
  const rawClan = meta.clan
  const clan =
    rawClan && (rawClan.tag || rawClan.name)
      ? {
          tag: rawClan.tag || '',
          name: rawClan.name || '',
          level: Number.isFinite(rawClan.level) ? rawClan.level : null,
          members: Number.isFinite(rawClan.members) ? rawClan.members : null,
          short: rawClan.tag ? '[' + rawClan.tag + ']' : rawClan.name,
          full: [
            rawClan.tag ? '[' + rawClan.tag + ']' : '',
            rawClan.name,
            Number.isFinite(rawClan.level) ? 'Lv.' + rawClan.level : '',
            Number.isFinite(rawClan.members) ? rawClan.members + '人' : '',
          ]
            .filter(Boolean)
            .join(' '),
          title: [
            rawClan.name,
            rawClan.tag ? '[' + rawClan.tag + ']' : '',
            Number.isFinite(rawClan.level) ? '公会 Lv.' + rawClan.level : '',
            Number.isFinite(rawClan.members) ? rawClan.members + ' 人' : '',
          ]
            .filter(Boolean)
            .join(' · '),
        }
      : null
  if (!levelInfo && !clan) return null
  return { level: levelInfo, clan }
}
