export class ApiError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const META_TTL = 6 * 60 * 60 * 1000

async function fetchJson(path) {
  const headers = { Accept: 'application/vnd.api+json' }
  if (!path.startsWith('matches/')) headers.Authorization = 'Bearer ' + process.env.PUBG_API_KEY
  const response = await fetch('https://api.pubg.com/shards/steam/' + path, {
    headers,
    signal: AbortSignal.timeout(8500),
  })
  const remHeader = response.headers?.get('x-ratelimit-remaining')
  const remaining = remHeader !== null && remHeader !== undefined && remHeader !== '' ? Number(remHeader) : null
  if (response.status === 429) throw new ApiError(429, '已达到 PUBG 查询上限，请一分钟后再试')
  if (response.status === 404) throw new ApiError(404, '未找到 Steam 玩家，请核对游戏昵称和大小写')
  if (!response.ok) throw new ApiError(502, 'PUBG 服务暂时不可用，请稍后重试')
  return { body: await response.json(), remaining }
}

async function request(path) {
  return (await fetchJson(path)).body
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
        roadKills: m.roadKills,
        vehicleDestroys: m.vehicleDestroys,
        killStreaks: m.killStreaks,
        weaponsAcquired: m.weaponsAcquired,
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

export function metaPending(state, now = Date.now()) {
  const usedClans = new Set(state.members.map((m) => m.clanId).filter(Boolean))
  for (const id of usedClans) {
    if (!state.clans?.[id] || now - (state.clans[id].at || 0) > META_TTL) return true
  }
  return state.members.some((m) => !m.mastery || now - (m.mastery.at || 0) > META_TTL)
}

export async function syncMeta(state, rateRemaining = null) {
  let changed = false
  const now = Date.now()
  const usedClans = new Set(state.members.map((m) => m.clanId).filter(Boolean))
  if (state.clans) {
    for (const id of Object.keys(state.clans)) {
      if (!usedClans.has(id)) {
        delete state.clans[id]
        changed = true
      }
    }
  }
  const staleClans = [...usedClans].filter((id) => !state.clans?.[id] || now - (state.clans[id].at || 0) > META_TTL)
  const staleMastery = state.members
    .filter((m) => !m.mastery || now - (m.mastery.at || 0) > META_TTL)
    .sort((a, b) => (a.mastery?.at || 0) - (b.mastery?.at || 0))
  let budget = Number.isFinite(rateRemaining) ? Math.max(0, rateRemaining - 1) : 6
  const tasks = [
    ...staleClans.map((id) => ({ kind: 'clan', id })),
    ...staleMastery.map((member) => ({ kind: 'mastery', member })),
  ]
  for (const task of tasks) {
    if (budget <= 0) break
    budget--
    try {
      const path =
        task.kind === 'clan'
          ? 'clans/' + encodeURIComponent(task.id)
          : 'players/' + encodeURIComponent(task.member.id) + '/survival_mastery'
      const res = await fetchJson(path)
      if (Number.isFinite(res.remaining)) budget = Math.min(budget, Math.max(0, res.remaining - 1))
      const attrs = res.body?.data?.attributes
      if (!attrs) continue
      if (task.kind === 'clan') {
        state.clans = state.clans || {}
        state.clans[task.id] = {
          name: attrs.clanName,
          tag: attrs.clanTag,
          level: attrs.clanLevel,
          memberCount: attrs.clanMemberCount,
          at: Date.now(),
        }
      } else {
        task.member.mastery = {
          tier: attrs.tier,
          level: attrs.level,
          xp: attrs.xp,
          totalMatches: attrs.totalMatchesPlayed,
          at: Date.now(),
        }
      }
      changed = true
    } catch (error) {
      if (error.status === 404) {
        if (task.kind === 'clan') {
          state.clans = state.clans || {}
          state.clans[task.id] = { missing: true, at: Date.now() }
        } else {
          task.member.mastery = { missing: true, at: Date.now() }
        }
        changed = true
        continue
      }
      console.warn('PUBG meta skipped', task.kind, error.status ?? error.name)
      break
    }
  }
  return changed
}

export async function sync(state, added, limit = 100) {
  const entries = state.members.flatMap((member) => [
    { target: member, id: member.id, isAlias: false },
    ...(member.aliases || []).map((alias) => ({ target: alias, id: alias.id, isAlias: true })),
  ])
  const profiles = added ? [added] : []
  const oldIds = [...new Set(entries.map((e) => e.id).filter((id) => id !== added?.id))]
  let rateRemaining = null
  for (let i = 0; i < oldIds.length; i += 10) {
    const ids = oldIds.slice(i, i + 10).join(',')
    const res = await fetchJson('players?filter[playerIds]=' + ids)
    profiles.push(...res.body.data)
    if (Number.isFinite(res.remaining)) rateRemaining = res.remaining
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
      if (entry.id !== profile.id) continue
      if (entry.target.name !== profile.attributes.name) {
        entry.target.name = profile.attributes.name
        changed = true
      }
      if (!entry.isAlias) {
        const clanId = profile.attributes.clanId || undefined
        if (entry.target.clanId !== clanId) {
          if (clanId) entry.target.clanId = clanId
          else delete entry.target.clanId
          changed = true
        }
      }
    }
    for (const { id } of profile.relationships.matches.data) {
      if (!index.get(id)?.players.some((p) => p.id === profile.id)) missing.add(id)
    }
  }
  if (!state.season || Date.now() - state.season.at > 86400000) {
    const seasonRes = await fetchJson('seasons')
    if (Number.isFinite(seasonRes.remaining)) rateRemaining = seasonRes.remaining
    const current = seasonRes.body.data.find((s) => s.attributes.isCurrentSeason)
    if (current) {
      state.season = { id: current.id, at: Date.now() }
      changed = true
    }
  }
  if (await syncMeta(state, rateRemaining)) changed = true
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
