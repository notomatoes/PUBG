export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

async function request(path) {
  const headers = { Accept: 'application/vnd.api+json' }
  if (!path.startsWith('matches/')) headers.Authorization = 'Bearer ' + process.env.PUBG_API_KEY
  const response = await fetch('https://api.pubg.com/shards/steam/' + path, {
    headers,
    signal: AbortSignal.timeout(8500),
  })
  if (response.status === 429) throw new ApiError(429, '已达到 PUBG 查询上限，请一分钟后再试')
  if (response.status === 404) throw new ApiError(404, '未找到 Steam 玩家，请核对游戏昵称和大小写')
  if (!response.ok) throw new ApiError(502, 'PUBG 服务暂时不可用，请稍后重试')
  return response.json()
}

export function parseMatch({ data, included }, tracked) {
  const { createdAt, duration, mapName, gameMode, matchType, isCustomMatch } = data.attributes
  const type = isCustomMatch || matchType === 'custom' ? 'custom' : matchType
  const participants = new Map()
  const teams = []
  for (const item of included) {
    if (item.type === 'participant') participants.set(item.id, item.attributes.stats)
    if (item.type === 'roster') teams.push(item)
  }
  const players = []
  for (const team of teams) {
    const members = team.relationships.participants.data.map((p) => participants.get(p.id)).filter(Boolean)
    if (type !== 'custom' && !members.some((m) => tracked.has(m.playerId))) continue
    for (const m of members) {
      players.push({
        id: m.playerId,
        name: m.name,
        team: team.attributes.stats.teamId,
        rank: team.attributes.stats.rank || m.winPlace,
        kills: m.kills,
        assists: m.assists,
        knocks: m.DBNOs,
        head: m.headshotKills,
        damage: Math.round(m.damageDealt),
        longest: Math.round(m.longestKill),
        time: Math.round(m.timeSurvived),
        revives: m.revives,
        heals: m.heals,
        boosts: m.boosts,
        walk: Math.round(m.walkDistance),
        ride: Math.round(m.rideDistance),
        swim: Math.round(m.swimDistance),
        death: m.deathType,
        teamKills: m.teamKills,
      })
    }
  }
  return {
    id: data.id,
    date: createdAt,
    duration,
    map: mapName,
    mode: gameMode,
    type,
    size: participants.size,
    teams: teams.length,
    players,
  }
}

export async function lookup(name) {
  if (typeof name !== 'string' || !/^[a-zA-Z0-9_-]{2,24}$/.test(name)) {
    throw new ApiError(400, '请输入准确的 PUBG 游戏昵称，支持字母、数字、下划线和短横线')
  }
  const { data } = await request('players?filter[playerNames]=' + encodeURIComponent(name))
  const found = data.find((p) => p.attributes.name.toLowerCase() === name.toLowerCase())
  if (!found) throw new ApiError(404, '未找到 Steam 玩家，请检查昵称')
  return found
}

export async function sync(state, added, limit = 100) {
  const entries = state.members.flatMap((member) => [
    { target: member, id: member.id, isAlias: false },
    ...(member.aliases || []).map((alias) => ({ target: alias, id: alias.id, isAlias: true })),
  ])
  const profiles = added ? [added] : []
  const oldIds = [...new Set(entries.map((e) => e.id).filter((id) => id !== added?.id))]
  for (let i = 0; i < oldIds.length; i += 10) {
    const ids = oldIds.slice(i, i + 10).join(',')
    profiles.push(...(await request('players?filter[playerIds]=' + ids)).data)
  }
  if (profiles.length !== new Set(entries.map((e) => e.id)).size) {
    throw new ApiError(502, '部分玩家资料暂不可用，请稍后重试')
  }
  const tracked = new Set(entries.map((e) => e.id))
  const index = new Map(state.matches.map((m) => [m.id, m]))
  const missing = new Set()
  let changed = Boolean(added)
  for (const profile of profiles) {
    for (const entry of entries) {
      if (entry.id === profile.id && entry.target.name !== profile.attributes.name) {
        entry.target.name = profile.attributes.name
        changed = true
      }
    }
    for (const { id } of profile.relationships.matches.data) {
      if (!index.get(id)?.players.some((p) => p.id === profile.id)) missing.add(id)
    }
  }
  if (!state.season || Date.now() - state.season.at > 86400000) {
    const current = (await request('seasons')).data.find((s) => s.attributes.isCurrentSeason)
    if (current) {
      state.season = { id: current.id, at: Date.now() }
      changed = true
    }
  }
  const failures = []
  const addedMatches = []
  const queue = [...missing].slice(0, limit)
  const deadline = Date.now() + 67000
  async function worker() {
    while (queue.length && Date.now() < deadline) {
      const id = queue.shift()
      try {
        const match = parseMatch(await request('matches/' + id), tracked)
        if (!match.players.length) throw new Error('Missing roster')
        index.set(id, match)
        addedMatches.push(match)
        missing.delete(id)
        changed = true
      } catch (error) {
        failures.push(error.name)
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker))
  if (failures.length) console.warn('Incomplete PUBG matches', failures.length)
  if ((state.pending ?? 0) !== missing.size) {
    state.pending = missing.size
    changed = true
  }
  if (changed) {
    state.matches = [...index.values()].sort((a, b) => b.date.localeCompare(a.date))
    state.updated = Date.now()
  }
  return { changed, addedMatches }
}
