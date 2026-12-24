export const types = {
  official: '标准',
  custom: '自定义',
  competitive: '排位',
  arcade: '街机',
  event: '活动',
  airoyale: '人机',
  tutorialatoz: '训练',
}
export const maps = {
  Baltic_Main: '艾伦格',
  Erangel_Main: '艾伦格',
  Desert_Main: '米拉玛',
  DihorOtok_Main: '维寒迪',
  Tiger_Main: '泰戈',
  Savage_Main: '萨诺',
  Kiki_Main: '帝斯顿',
  Neon_Main: '荣都',
  Summerland_Main: '卡拉金',
  Chimera_Main: '帕拉莫',
  Heaven_Main: '褐湾',
  Boardwalk_Main: '海滨步道',
  Range_Main: '训练场',
  PillarCompound_Main: 'Pillar 基地',
  Hacienda_M_Main: '庄园',
  Italy_TDM_Main: '意大利小镇',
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
