import { timingSafeEqual } from 'node:crypto'
import { matchRoster, memberEvents, memberMeta } from '../lib/members.js'
import { mergeVehicles } from '../lib/replay.js'
import { ApiError, lookup, metaPending, sync } from '../lib/pubg.js'
import { fetchSteamStatuses, memberPresence, normalizeSteamId } from '../lib/steam.js'
import {
  load, save, replay, routes, readProfiles, matchDetails, needsShooting, fillDeaths, saveTimelines,
} from '../lib/store.js'
import { routeMap } from '../web/stats.js'

const AUTO_SYNC_INTERVAL = 10 * 60 * 1000
const MANUAL_COOLDOWN = 15 * 1000
let checkedAt = 0

function authorized(header, secret) {
  if (!secret || !header) return false
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(header)
  return expected.length === actual.length && timingSafeEqual(actual, expected)
}

async function view(state, forcePresence = false) {
  const statusMap = await fetchSteamStatuses(
    state.members.map((p) => p.steamId),
    process.env.STEAM_API_KEY,
    forcePresence,
  )
  return {
    updated: state.updated,
    pending: state.pending,
    pendingLogs: state.pendingLogs,
    season: state.season?.id,
    members: state.members.map((p) => p.name),
    presence: memberPresence(state.members, statusMap),
    meta: memberMeta(state),
    matches: state.matches.map((m) => ({
      ...m,
      players: matchRoster(m, state.members),
    })),
  }
}

// Preview deployments can read the public scoreboard without production credentials.
async function preview(res, params) {
  const url = new URL('https://pubg.huopijiu.com/api/sync')
  for (const key of ['match', 'team', 'detail', 'presence', 'profile', 'vs', 'vehicles']) {
    if (params.has(key)) url.searchParams.set(key, params.get(key))
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
  const result = await response.json()
  if (result.matches && response.ok) result.readOnly = true
  return res.status(response.status).json(result)
}

export default async function handler(req, res) {
  const deadline = Date.now() + 85000
  res.setHeader('Cache-Control', 'no-store')
  try {
    if (!['GET', 'POST'].includes(req.method)) throw new ApiError(405, '请求方式错误')
    const params = new URL(req.url, 'http://local').searchParams
    const id = params.get('match')
    const team = params.get('team')
    const onlyPresence = params.get('presence') === '1'
    if (process.env.VERCEL_ENV === 'preview') {
      if (req.method !== 'GET') throw new ApiError(405, '预览环境仅支持查看战绩')
      return await preview(res, params)
    }
    const { state, etag } = await load()
    if (req.method === 'GET' && params.get('vehicles') === '1') {
      const index = await readProfiles()
      const games = {}
      for (const match of state.matches) {
        const profiles = index[match.id]
        if (!profiles) continue
        const roster = matchRoster(match, state.members)
        const row = {}
        roster.forEach((player, i) => {
          if (player.member == null) return
          const vehicles = profiles[match.players[i].id]?.vehicles
          if (vehicles && Object.keys(vehicles).length) row[player.member] = mergeVehicles(vehicles)
        })
        if (Object.keys(row).length) games[match.id] = row
      }
      return res.json({ games })
    }
    if (req.method === 'GET' && params.has('profile')) {
      const names = [params.get('profile'), params.get('vs')]
      const members = names.map((name) => state.members.findIndex((p) => p.name === name))
      if (members[0] < 0) throw new ApiError(404, '未找到该小队成员')
      const index = await readProfiles()
      const games = {}
      for (const match of state.matches) {
        const profiles = index[match.id]
        if (!profiles) continue
        const roster = matchRoster(match, state.members)
        const [mine, other] = members.map((member) => {
          const i = roster.findIndex((p) => p.member === member)
          if (i < 0) return null
          const prof = profiles[match.players[i].id]
          return prof ? { ...prof, vehicles: mergeVehicles(prof.vehicles) } : null
        })
        if (mine || other) {
          games[match.id] = {
            mine,
            other: other ? {
              guns: other.guns,
              hasShooting: other.hasShooting,
              vehicles: other.vehicles,
              seats: other.seats,
            } : undefined,
          }
        }
      }
      return res.json({ games })
    }
    if (req.method === 'GET' && id) {
      const match = state.matches.find((m) => m.id === id)
      if (!match) throw new ApiError(404, '没有找到这场对局')
      const roster = matchRoster(match, state.members)
      if (params.get('detail') === 'shooting') {
        const { timeline, profiles } = await matchDetails(match)
        const players = {}
        roster.forEach((player, i) => {
          if (player.member == null) return
          const profile = profiles?.[match.players[i].id]
          if (!profile) return
          players[player.member] = {
            guns: profile.hasShooting ? profile.guns : null,
            vehicles: mergeVehicles(profile.vehicles),
          }
        })
        return res.json({ players, events: memberEvents(timeline, roster) })
      }
      if (team !== null) {
        const teammates = roster.filter((player) => String(player.team) === team)
        if (!routeMap(match) || !teammates.some((p) => p.member != null)) {
          throw new ApiError(404, '该队伍没有可查看的路线')
        }
        const tracks = await routes(match)
        const entries = match.players.filter((p) => String(p.team) === team).map((p) => [p.name, tracks[p.id] ?? []])
        return res.json({ routes: Object.fromEntries(entries) })
      }
      const events = memberEvents(await replay(match), roster)
      return res.json(params.get('detail') === '1' ? events : events.filter((e) => e.kind !== 'damage'))
    }
    if (req.method === 'GET' && onlyPresence) {
      const statusMap = await fetchSteamStatuses(state.members.map((p) => p.steamId))
      return res.json({ presence: memberPresence(state.members, statusMap) })
    }
    if (req.method === 'POST') {
      const { action, name, auto, steamId, aliasName } = req.body || {}
      let added
      if (action === 'sync') {
        const hasPending = Boolean(state.pending || state.pendingLogs || state.pendingReplays?.length)
        const needsMeta = metaPending(state)
        const cooldown = hasPending
          ? 30000
          : auto
            ? needsMeta
              ? 65000
              : AUTO_SYNC_INTERVAL
            : MANUAL_COOLDOWN
        const lastCheck = Math.max(state.updated || 0, checkedAt)
        if (lastCheck > Date.now() - cooldown) return res.json(await view(state, !auto))
        checkedAt = Date.now()
      } else {
        if (!authorized(req.headers.authorization, process.env.SQUAD_ADMIN))
          throw new ApiError(403, '管理口令不正确')
        if (action === 'add') {
          if (state.members.length >= 30) throw new ApiError(400, '小队成员已满')
          added = await lookup(name)
          if (state.members.some((p) => p.id === added.id)) throw new ApiError(409, '这位玩家已在小队中')
          state.members.push({ id: added.id, name: added.attributes.name })
        } else if (action === 'remove') {
          const position = state.members.findIndex((p) => p.name === name)
          if (position < 1) throw new ApiError(400, '无法移除该成员')
          state.members.splice(position, 1)
          state.matches = state.matches.filter((m) =>
            matchRoster(m, state.members).some((player) => player.member != null),
          )
        } else if (action === 'steam') {
          const target = state.members.find((p) => p.name === name)
          if (!target) throw new ApiError(404, '未找到该小队成员')
          const normalized = await normalizeSteamId(steamId)
          if (normalized) target.steamId = normalized
          else delete target.steamId
        } else if (action === 'alias') {
          const target = state.members.find((p) => p.name === name)
          if (!target) throw new ApiError(404, '未找到该小队成员')
          added = await lookup(aliasName)
          if (target.id === added.id || (target.aliases || []).some((a) => a.id === added.id)) {
            throw new ApiError(409, '该账号已合并在此成员下')
          }
          const existingIndex = state.members.findIndex((p) => p.id === added.id)
          if (existingIndex >= 0) {
            const removed = state.members[existingIndex]
            if (!target.steamId && removed.steamId) target.steamId = removed.steamId
            target.aliases = [
              ...(target.aliases || []),
              { id: removed.id, name: added.attributes.name },
              ...(removed.aliases || []),
            ]
            state.members.splice(existingIndex, 1)
          } else {
            if (state.members.some((p) => (p.aliases || []).some((a) => a.id === added.id))) {
              throw new ApiError(409, '该账号已绑定到其他成员')
            }
            target.aliases = [...(target.aliases || []), { id: added.id, name: added.attributes.name }]
          }
        } else if (action === 'promote') {
          const target = state.members.find((p) => p.name === name)
          if (!target) throw new ApiError(404, '未找到该小队成员')
          const aliases = target.aliases || []
          const idx = aliases.findIndex((a) => a.name.toLowerCase() === String(aliasName || '').toLowerCase())
          if (idx < 0) throw new ApiError(404, '未找到要提升的关联账号')
          const promoted = aliases[idx]
          const oldPrimary = { id: target.id, name: target.name }
          target.id = promoted.id
          target.name = promoted.name
          target.aliases = [...aliases.slice(0, idx), oldPrimary, ...aliases.slice(idx + 1)]
          delete target.clanId
          delete target.mastery
          state.updated = Date.now()
        } else if (action === 'backfill') {
          const index = await readProfiles()
          const limit = Math.min(40, Math.max(1, Number(req.body?.limit) || 20))
          const missing = state.matches.filter((m) => needsShooting(m, index[m.id]))
          const targets = missing.slice(0, limit)
          const pending = targets.length ? await saveTimelines(targets, deadline) : []
          const processed = targets.length - pending.length
          return res.json({ processed, remaining: missing.length - processed })
        } else throw new ApiError(400, '未知操作')
      }
      if (action === 'remove' || action === 'steam' || action === 'promote') {
        await save(state, etag)
      } else {
        const result = await sync(state, added, 120)
        const pending = new Set(state.pendingReplays)
        for (const match of result.addedMatches) pending.add(match.id)
        if (pending.size) {
          const matches = state.matches.filter((match) => pending.has(match.id))
          state.pendingReplays = await saveTimelines(matches, deadline)
        }
        const deathsChanged = await fillDeaths(state, deadline)
        const archiveChanged = pending.size !== (state.pendingReplays?.length ?? 0)
        if (result.changed || deathsChanged || archiveChanged) await save(state, etag)
      }
      return res.json(await view(state, action === 'steam' || action === 'sync'))
    }
    return res.json(await view(state))
  } catch (error) {
    if (error instanceof ApiError) return res.status(error.status).json({ error: error.message })
    console.error('Squad request failed', error.name, error.status ?? '', error.message, error.cause?.code ?? '')
    return res.status(503).json({ error: '数据暂时不可用，请稍后重试' })
  }
}
