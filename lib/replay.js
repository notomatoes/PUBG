import { routeMap } from '../web/stats.js'

const kinds = {
  LogPlayerMakeGroggy: 'knock',
  LogPlayerKillV2: 'kill',
  LogPlayerKill: 'kill',
  LogPlayerRevive: 'revive',
}

const firearms = {
  AK47: 'AKM', AUG: 'AUG', HK416: 'M416', BerylM762: 'Beryl M762', FNFal: 'SLR',
  Berreta686: 'S686', Winchester: 'S1897', Saiga12: 'S12K', DP12: 'DBS', OriginS12: 'O12',
  G18: 'P18C', M9: 'P92', M1911: 'P1911', Rhino: 'R45', NagantM1895: 'R1895',
  FAMASG2: 'FAMAS', FamasG2: 'FAMAS', BizonPP19: 'Bizon', L6: 'Lynx AMR', UZI: 'Micro UZI',
  Thompson: 'Tommy Gun', QBU88: 'QBU', Mk47Mutant: 'Mk47 Mutant', vz61Skorpion: 'Skorpion',
  Win1894: 'Win94', Sawnoff: 'Sawed-off', DesertEagle: 'Deagle',
}

function weaponName(id) {
  const key = id.replace(/^(Item_Weapon_|Weap|Proj|Damage_)/, '').replace(/^Mordor_/, '').replace(/_C$/, '')
  return firearms[key] ?? key
}

function locationOf(player, map) {
  const { x, y } = player?.location || {}
  if (!map || !Number.isFinite(x) || !Number.isFinite(y) || (!x && !y)) return null
  if (x < 0 || y < 0 || x > map.extent * 100 || y > map.extent * 100) return null
  return [Math.round(x / 100), Math.round(y / 100)]
}

function recordWeapon(guns, event, kind, info) {
  const fired = event._T === 'LogPlayerAttack'
  if (fired && !['Main', 'Handgun'].includes(event.weapon?.subCategory)) return
  if (!fired && info.damageTypeCategory !== 'Damage_Gun') return
  const name = weaponName((fired ? event.weapon.itemId : info.damageCauserName) || '')
  if (!name || /Panzer|Flare|Mortar|Crossbow|M79|None|Zipline|StunGun|BZGL/i.test(name)) return
  const gun = guns[name] ??= { kills: 0, damage: 0 }
  if (kind === 'kill') gun.kills++
  if (kind === 'damage') gun.damage += event.damage
}

export function summarize(events, match, profiles) {
  const roster = new Set(match.players.map((p) => p.id).filter(Boolean))
  const timeline = []
  const map = routeMap(match)
  const start = Date.parse(events.find((e) => e._T === 'LogMatchStart')?._D || match.date)
  for (const event of events) {
    const hit = profiles && event._T === 'LogPlayerTakeDamage' && event.damage > 0 && event.attacker
    const kind = hit ? 'damage' : kinds[event._T]
    if (!kind && !(profiles && event._T === 'LogPlayerAttack')) continue
    const actor = event.reviver || event.killer || event.finisher || event.attacker
    const victim = event.victim
    if (!roster.has(actor?.accountId) && !roster.has(victim?.accountId)) continue
    const elapsed = Date.parse(event._D) - start
    if (elapsed < 0 || event.common?.isGame === 0) continue
    const info = event.killerDamageInfo || event.finishDamageInfo || event
    const profile = profiles?.[actor?.accountId]
    const friendly = actor?.teamId != null && actor.teamId === victim?.teamId
    if (profile && !friendly && actor.accountId !== victim?.accountId) {
      recordWeapon(profile.guns, event, kind, info)
    }
    if (!kind) continue
    const row = {
      kind,
      at: Math.round(elapsed / 1000),
      from: actor?.name || '环境',
      to: victim?.name || '未知',
    }
    if (kind !== 'revive') {
      row.weapon = weaponName(info.damageCauserName || info.damageTypeCategory || '')
      row.meters = Math.max(0, Math.round((info.distance || 0) / 100))
      row.head = info.damageReason === 'HeadShot'
    }
    if (hit) row.damage = Math.round(event.damage * 10) / 10
    if (profiles && map) {
      row.point = locationOf(victim, map)
      row.origin = locationOf(actor, map)
      if (hit && row.point && row.origin) {
        row.meters = Math.round(Math.hypot(row.point[0] - row.origin[0], row.point[1] - row.origin[1]))
      }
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
export function extractRoutes(events, match, profiles) {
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
    const point = locationOf(player, map)
    if (point || killed) track.push({ at: at - start, killed, landed: event._T === 'LogParachuteLanding', point })
  }
  return Object.fromEntries(Array.from(samples, ([id, track]) => [id, routeSegments(track, profiles?.[id])]))
}

function routeSegments(track, profile) {
  const segments = []
  // Some logs omit the landing event. Use the first in-game sample in that case.
  let active = !track.some((sample) => sample.landed)
  let previousTime = 0
  for (const { at, killed, landed, point } of track.sort((a, b) => a.at - b.at)) {
    if (landed) active = true
    if (!active) continue
    if (point) {
      if (landed || !segments.length || at - previousTime > 30000) {
        segments.push([])
        if (profile) profile.tracks.push([])
      }
      if (profile) {
        if (landed && !profile.landing && segments.length === 1) profile.landing = point
        profile.tracks.at(-1).push([...point, Math.round(at / 1000)])
      }
      const segment = segments.at(-1)
      const previous = segment.at(-1)
      if (!previous || previous[0] !== point[0] || previous[1] !== point[1]) segment.push(point)
      previousTime = at
    }
    if (killed) active = false
  }
  return segments
}

export function analyzeReplay(events, match) {
  const profiles = Object.fromEntries(match.players.filter((p) => p.id).map((p) => [
    p.id, { guns: Object.create(null), tracks: [] },
  ]))
  const timeline = summarize(events, match, profiles)
  const routes = extractRoutes(events, match, profiles)
  return { timeline, routes, profiles }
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
  return analyzeReplay(events, match)
}
