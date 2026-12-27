import { routeMap } from '../web/stats.js'

const kinds = {
  LogPlayerMakeGroggy: 'knock',
  LogPlayerKillV2: 'kill',
  LogPlayerKill: 'kill',
  LogPlayerRevive: 'revive',
}

export function summarize(events, match) {
  const roster = new Set(match.players.map((p) => p.id).filter(Boolean))
  const timeline = []
  const start = Date.parse(events.find((e) => e._T === 'LogMatchStart')?._D || match.date)
  for (const event of events) {
    const kind = kinds[event._T]
    if (!kind) continue
    const actor = event.reviver || event.killer || event.finisher || event.attacker
    const victim = event.victim
    if (!roster.has(actor?.accountId) && !roster.has(victim?.accountId)) continue
    const row = {
      kind,
      at: Math.max(0, Math.round((Date.parse(event._D) - start) / 1000)),
      from: actor?.name || '环境',
      to: victim?.name || '未知',
    }
    if (kind !== 'revive') {
      const info = event.killerDamageInfo || event.finishDamageInfo || event
      row.weapon = (info.damageCauserName || info.damageTypeCategory || '')
        .replace(/^(Weap|Proj|Damage_)/, '')
        .replace(/_C$/, '')
      row.meters = Math.max(0, Math.round((info.distance || 0) / 100))
      row.head = info.damageReason === 'HeadShot'
    }
    timeline.push(row)
  }
  return timeline.sort((a, b) => a.at - b.at)
}

export function countDeaths(events, name) {
  return events.filter((event) => (event.kind ?? 'kill') === 'kill' && event.to === name).length
}

const positionEvents = new Set([
  'LogPlayerPosition', 'LogParachuteLanding', 'LogVehicleRide', 'LogVehicleLeave',
  'LogItemPickup', 'LogPlayerKill', 'LogPlayerKillV2',
])

// Store separate polylines for each life. Points are meters from the top left.
export function extractRoutes(events, match) {
  const map = routeMap(match)
  if (!map) return null
  const start = Date.parse(events.find((e) => e._T === 'LogMatchStart')?._D || match.date)
  const samples = new Map(match.players.filter((p) => p.id).map((p) => [p.id, []]))
  for (const event of events) {
    if (!positionEvents.has(event._T) || event.vehicle?.vehicleType === 'TransportAircraft') continue
    const killed = kinds[event._T] === 'kill'
    const player = killed ? event.victim : event.character
    const track = samples.get(player?.accountId)
    if (!track) continue
    const at = Date.parse(event._D)
    if (!Number.isFinite(at) || at < start || event.common?.isGame === 0) continue
    const { x, y } = player.location || {}
    const valid = Number.isFinite(x) && Number.isFinite(y) && (x !== 0 || y !== 0) &&
      x >= 0 && y >= 0 && x <= map.extent * 100 && y <= map.extent * 100
    if (valid || killed) {
      track.push({
        at, killed, landed: event._T === 'LogParachuteLanding',
        point: valid ? [Math.round(x / 100), Math.round(y / 100)] : null,
      })
    }
  }
  return Object.fromEntries(Array.from(samples, ([id, track]) => [id, routeSegments(track)]))
}

function routeSegments(track) {
  const segments = []
  // Some logs omit the landing event. Use the first in-game sample in that case.
  let active = !track.some((sample) => sample.landed)
  let previousTime = 0
  for (const { at, killed, landed, point } of track.sort((a, b) => a.at - b.at)) {
    if (landed) active = true
    if (!active) continue
    if (point) {
      if (landed || !segments.length || at - previousTime > 30000) segments.push([])
      const segment = segments.at(-1)
      const previous = segment.at(-1)
      if (!previous || previous[0] !== point[0] || previous[1] !== point[1]) segment.push(point)
      previousTime = at
    }
    if (killed) active = false
  }
  return segments
}

export async function fetchReplay(match) {
  const signal = AbortSignal.timeout(22000)
  const res = await fetch('https://api.pubg.com/shards/steam/matches/' + match.id, {
    headers: { Accept: 'application/vnd.api+json' },
    signal,
  })
  if (!res.ok) throw new Error('Match unavailable')
  const asset = (await res.json()).included.find((item) => item.type === 'asset')
  const url = new URL(asset.attributes.URL)
  if (url.origin !== 'https://telemetry-cdn.pubg.com') throw new Error('Unknown telemetry host')
  const log = await fetch(url, { signal, redirect: 'error', headers: { 'Accept-Encoding': 'gzip' } })
  if (!log.ok) throw new Error('Log unavailable')
  const events = await log.json()
  return { timeline: summarize(events, match), routes: extractRoutes(events, match) }
}
