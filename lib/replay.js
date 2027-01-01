import { routeMap } from '../web/stats.js'
import { normalizeAttachments } from '../web/attachments.js'
import { weaponLabel } from '../web/weapons.js'
import { attachDuels } from './duels.js'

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
  Grenade: '手雷', Molotov: '燃烧瓶', FlashBang: '闪光弹', SmokeBomb: '烟雾弹',
  C4: 'C4', StickyGrenade: '粘性炸弹', BluezoneGrenade: '蓝圈手雷', DecoyGrenade: '诱饵手雷',
  Pan: '平底锅', Machete: '大砍刀', Cowbar: '撬棍', Sickle: '镰刀',
  RedZone: '轰炸区', BlueZone: '蓝圈', BlackZone: '黑圈',
  FireEffectController: '燃烧瓶',
}

const vehiclePatterns = [
  [/FlyingSpur/i, '宾利飞驰'],
  [/ContinentalGTC/i, '宾利 GT'],
  [/Panamera/i, '保时捷帕拉梅拉'],
  [/Cayenne/i, '保时捷卡宴'],
  [/Carrera|911/i, '保时捷 911'],
  [/Chiron/i, '布加迪 Chiron'],
  [/Panigale/i, '杜卡迪 V4S'],
  [/RoadGlide/i, '哈雷大道滑翔'],
  [/McLaren/i, '迈凯伦'],
  [/Urus/i, '兰博基尼 Urus'],
  [/Countach/i, '兰博基尼 Countach'],
  [/DBX/i, '阿斯顿马丁 SUV'],
  [/Vantage/i, '阿斯顿马丁跑车'],
  [/Classic_0?2/i, '经典轿车'],
  [/M_Rony/i, '罗尼皮卡'],
  [/BRDM/i, '装甲车'],
  [/Motorglider/i, '滑翔机'],
  [/Boat_PG117/i, '冲锋艇'],
  [/AquaRail/i, '摩托艇'],
  [/Rubberboat/i, '橡皮艇'],
  [/Bicycle/i, '自行车'],
  [/Snowmobile/i, '雪地摩托'],
  [/Snowbike/i, '雪地越野车'],
  [/Solitario|SideCar/i, '三轮摩托'],
  [/Special_FbrBike/i, '特战摩托'],
  [/Dirtbike/i, '越野摩托'],
  [/Motorbike/i, '摩托车'],
  [/Scooter/i, '小绵羊'],
  [/TukTuk/i, '三轮车'],
  [/PonyCoupe/i, 'Pony 双门'],
  [/CoupeRB/i, '双门跑车'],
  [/Mirado/i, '肌肉跑车'],
  [/Dacia/i, '达西亚轿车'],
  [/Uaz/i, 'UAZ 吉普'],
  [/PickupTruck/i, '皮卡'],
  [/Buggy/i, '蹦蹦'],
  [/Niva/i, '尼瓦'],
  [/Blanc/i, 'Blanc SUV'],
  [/Porter/i, 'Porter 货车'],
  [/Pillar_Car/i, 'Pillar 警车'],
  [/Food_Truck/i, '餐车'],
  [/PicoBus/i, '电动巴士'],
  [/Van/i, '面包车'],
]

export function formatVehicleName(id) {
  if (!id) return ''
  const matched = vehiclePatterns.find(([pattern]) => pattern.test(id))
  if (matched) return matched[1]
  return id.replace(/^BP_/, '').replace(/_C$/, '').replace(/_(esports|Esports|v\d+|ULT|LGD|EP\d+)$/i, '')
}

export function mergeVehicles(map) {
  if (!map) return map
  const out = {}
  for (const [raw, v] of Object.entries(map)) {
    const key = formatVehicleName(raw)
    const cur = out[key]
    if (!cur) out[key] = { ...v }
    else {
      cur.drive = (cur.drive || 0) + (v.drive || 0)
      cur.ride = (cur.ride || 0) + (v.ride || 0)
      cur.drives = (cur.drives || 0) + (v.drives || 0)
      cur.trips = (cur.trips || 0) + (v.trips || 0)
      cur.maxSpeed = Math.max(cur.maxSpeed || 0, v.maxSpeed || 0)
    }
  }
  return out
}

export function vehicleName(vehicle) {
  const type = vehicle?.vehicleType || ''
  if (!type || /TransportAircraft|EmergencyPickup|Mortar|Parachute/i.test(type)) return ''
  const id = vehicle?.vehicleId || ''
  if (!id || /Mortar|EmergencyPickup|Parachute|TransportAircraft/i.test(id)) return ''
  return formatVehicleName(id)
}

function weaponName(id) {
  const key = id.replace(/^(Item_Weapon_|Weap|Proj|Damage_)/, '').replace(/^Mordor_/, '').replace(/_C$/, '')
  return weaponLabel(firearms[key] ?? key)
}

function locationOf(player, map) {
  const { x, y } = player?.location || {}
  if (!map || !Number.isFinite(x) || !Number.isFinite(y) || (!x && !y)) return null
  if (x < 0 || y < 0 || x > map.extent * 100 || y > map.extent * 100) return null
  return [Math.round(x / 100), Math.round(y / 100)]
}

function firearm(event, info, fired) {
  if (!fired && info.damageTypeCategory !== 'Damage_Gun') return ''
  const name = weaponName((fired ? event.weapon.itemId : info.damageCauserName) || '')
  return /Panzer|Flare|Mortar|迫击炮|Crossbow|M79|None|Zipline|StunGun|BZGL/i.test(name) ? '' : name
}

function recordWeapon(guns, event, kind, name, shotsByGun, attachments) {
  const fired = kind === 'fire'
  const gun = guns[name] ??= { kills: 0, damage: 0, shots: 0, hits: 0, headHits: 0, downedHits: 0 }
  if (kind === 'kill') gun.kills++
  if (!fired && kind !== 'damage') return
  if (kind === 'damage') gun.damage += event.damage

  // Scope attack IDs to one player and gun. Pellet hits can arrive in any order.
  if (!Number.isInteger(event.attackId) || event.attackId < 0) {
    if (fired) {
      gun.shots++
      if (attachments?.length) {
        gun.attachments ??= Object.create(null)
        for (const key of attachments) gun.attachments[key] = (gun.attachments[key] || 0) + 1
      }
    }
    gun.hits = null
    gun.headHits = null
    gun.downedHits = null
    return
  }
  if (!shotsByGun.has(gun)) shotsByGun.set(gun, new Map())
  const shots = shotsByGun.get(gun)
  const shot = shots.get(event.attackId) ?? {}
  if (fired) {
    shot.fired = true
    if (attachments?.length && !shot.attachments) shot.attachments = attachments
  } else {
    shot.hit = true
    if (event.damageReason === 'HeadShot') shot.head = true
    if (event.victim.isDBNO) shot.downed = true
  }
  shots.set(event.attackId, shot)
}

function finishShots(shotsByGun) {
  for (const [gun, shots] of shotsByGun) {
    for (const shot of shots.values()) {
      if (shot.fired) {
        gun.shots++
        if (shot.attachments?.length) {
          gun.attachments ??= Object.create(null)
          for (const key of shot.attachments) gun.attachments[key] = (gun.attachments[key] || 0) + 1
        }
      } else {
        gun.hits = null
      }
      if (gun.hits == null || !shot.hit) continue
      gun.hits++
      if (shot.head) gun.headHits++
      if (shot.downed) gun.downedHits++
    }
    if (gun.hits == null) {
      gun.headHits = null
      gun.downedHits = null
    }
  }
}

export function summarize(events, match, profiles) {
  const roster = new Set(match.players.map((p) => p.id).filter(Boolean))
  const timeline = []
  const shotsByGun = new Map()
  const actions = []
  const map = routeMap(match)
  const start = Date.parse(events.find((e) => e._T === 'LogMatchStart')?._D || match.date)
  for (const event of events) {
    const damage = profiles && event._T === 'LogPlayerTakeDamage' && event.attacker && event.victim
    // DBNO hits register zero health damage. Keep them out of the damage timeline.
    const downedHit = damage && event.damage === 0 && event.victim.isDBNO && event.damageTypeCategory === 'Damage_Gun'
    const hit = damage && (event.damage > 0 || downedHit)
    const fired = profiles && event._T === 'LogPlayerAttack' && ['Main', 'Handgun'].includes(event.weapon?.subCategory)
    const kind = fired ? 'fire' : hit ? 'damage' : kinds[event._T]
    if (!kind) continue
    const actor = event.reviver || event.killer || event.finisher || event.attacker
    const victim = event.victim
    const elapsed = Date.parse(event._D) - start
    if (!Number.isFinite(elapsed) || elapsed < 0 || event.common?.isGame === 0) continue
    const info = event.killerDamageInfo || event.finishDamageInfo || event
    const from = actor?.accountId
    const to = victim?.accountId
    const friendly = actor?.teamId != null && actor.teamId === victim?.teamId
    const weapon = firearm(event, info, fired)
    const attachments = fired && weapon ? normalizeAttachments(event.weapon?.attachedItems) : []
    const action = { kind, at: elapsed, from, to, weapon, event, attachments }
    if (profiles && (weapon || (!hit && !fired))) actions.push(action)
    if (!roster.has(from) && !roster.has(to)) continue
    if (weapon && profiles?.[from] && !friendly && from !== to) {
      recordWeapon(profiles[from].guns, event, kind, weapon, shotsByGun, attachments)
    }
    if (fired || downedHit) continue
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
    if (weapon && !friendly && from && to && from !== to) action.row = row
    if (profiles && map) {
      row.point = locationOf(victim, map)
      row.origin = locationOf(actor, map)
      if (hit && row.point && row.origin) {
        row.meters = Math.round(Math.hypot(row.point[0] - row.origin[0], row.point[1] - row.origin[1]))
      }
    }
    timeline.push(row)
  }
  finishShots(shotsByGun)
  if (profiles) {
    attachDuels(actions)
    const hasShooting = actions.some((action) => action.kind === 'fire')
    for (const profile of Object.values(profiles)) {
      profile.hasShooting = hasShooting
      profile.hasAttachments = hasShooting
    }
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

export function extractVehicles(events, match, profiles) {
  if (!profiles) return
  const roster = new Set(match.players.map((p) => p.id).filter(Boolean))
  const start = Date.parse(events.find((e) => e._T === 'LogMatchStart')?._D || match.date)
  for (const event of events) {
    if (event._T !== 'LogVehicleLeave') continue
    const id = event.character?.accountId
    if (!roster.has(id)) continue
    const elapsed = Date.parse(event._D) - start
    if (elapsed < 0 || event.common?.isGame === 0) continue
    const name = vehicleName(event.vehicle)
    if (!name) continue
    const dist = Number(event.rideDistance)
    const meters = Number.isFinite(dist) && dist > 0 ? Math.round(dist) : 0
    const speed = Number(event.maxSpeed)
    const kmh = Number.isFinite(speed) && speed > 0 ? Math.round(speed) : 0
    if (!meters && !kmh) continue
    const profile = profiles[id]
    const row = (profile.vehicles[name] ??= { drive: 0, ride: 0, drives: 0, trips: 0, maxSpeed: 0 })
    row.trips++
    if (event.seatIndex === 0) {
      row.drives++
      row.drive += meters
    } else {
      row.ride += meters
    }
    if (kmh > row.maxSpeed) row.maxSpeed = kmh
    if (Number.isInteger(event.seatIndex) && event.seatIndex >= 0 && event.seatIndex <= 3 && profile.seats) {
      const seat = profile.seats[event.seatIndex]
      seat.meters += meters
      seat.trips++
    }
  }
}

const healItemNames = {
  Bandage: '绷带',
  FirstAid: '急救包',
  MedKit: '医疗箱',
  PainKiller: '止痛药',
  EnergyDrink: '能量饮料',
  AdrenalineSyringe: '肾上腺素',
}

function itemLabel(id) {
  const key = String(id || '').replace(/^Item_(Heal|Boost|Weapon)_/, '').replace(/_C$/, '')
  return weaponLabel(healItemNames[key] ?? firearms[key] ?? key)
}

export function extractHabits(events, match, profiles) {
  if (!profiles) return
  const roster = new Set(match.players.map((p) => p.id).filter(Boolean))
  const start = Date.parse(events.find((e) => e._T === 'LogMatchStart')?._D || match.date)
  for (const event of events) {
    if (event._T !== 'LogHeal' && event._T !== 'LogPlayerUseThrowable') continue
    const elapsed = Date.parse(event._D) - start
    if (elapsed < 0 || event.common?.isGame === 0) continue
    if (event._T === 'LogHeal') {
      const id = event.character?.accountId
      if (!roster.has(id)) continue
      const profile = profiles[id]
      const hp = Number(event.healAmount)
      if (Number.isFinite(hp) && hp > 0) profile.healHp = Math.round(((profile.healHp || 0) + hp) * 10) / 10
      const name = itemLabel(event.item?.itemId)
      if (name) {
        profile.healItems ??= Object.create(null)
        profile.healItems[name] = (profile.healItems[name] || 0) + 1
      }
    } else {
      const id = event.attacker?.accountId || event.character?.accountId
      if (!roster.has(id)) continue
      const name = itemLabel(event.weapon?.itemId)
      if (!name) continue
      const profile = profiles[id]
      profile.throwables ??= Object.create(null)
      profile.throwables[name] = (profile.throwables[name] || 0) + 1
    }
  }
}

const aircraftEvents = new Set(['LogPlayerPosition', 'LogVehicleRide', 'LogVehicleLeave'])

// Intersect infinite line through a -> b with [0, extent] x [0, extent], preserving direction a -> b.
function clipLineToBox(a, b, extent) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  let t0 = -Infinity
  let t1 = Infinity
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-9) return q >= 0
    const r = q / p
    if (p < 0) {
      if (r > t1) return false
      if (r > t0) t0 = r
    } else {
      if (r < t0) return false
      if (r < t1) t1 = r
    }
    return true
  }
  if (!clip(-dx, a[0])) return null
  if (!clip(dx, extent - a[0])) return null
  if (!clip(-dy, a[1])) return null
  if (!clip(dy, extent - a[1])) return null
  if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 <= t0) return null
  return {
    start: [Math.round(a[0] + t0 * dx), Math.round(a[1] + t0 * dy)],
    end: [Math.round(a[0] + t1 * dx), Math.round(a[1] + t1 * dy)],
  }
}

// Reconstruct the starting transport aircraft flight path clipped cleanly to the map borders.
export function extractFlightPath(events, match) {
  const map = routeMap(match)
  if (!map) return null
  const start = Date.parse(events.find((e) => e._T === 'LogMatchStart')?._D || match.date)
  const byVehicle = new Map()
  for (const event of events) {
    if (!aircraftEvents.has(event._T) || event.vehicle?.vehicleType !== 'TransportAircraft') continue
    if (event.common?.isGame === 0) continue
    const at = Date.parse(event._D) - start
    if (!Number.isFinite(at) || at < 0 || at > 180000) continue
    const loc = event.character?.location
    if (!loc || !Number.isFinite(loc.x) || !Number.isFinite(loc.y) || (!loc.x && !loc.y)) continue
    const vid = event.vehicle.vehicleId || 'TransportAircraft'
    let list = byVehicle.get(vid)
    if (!list) {
      list = []
      byVehicle.set(vid, list)
    }
    list.push({ at, x: loc.x / 100, y: loc.y / 100 })
  }
  if (!byVehicle.size) return null
  // Pick the primary aircraft entity (most telemetry samples).
  let best = []
  for (const list of byVehicle.values()) {
    if (list.length > best.length) best = list
  }
  if (best.length < 2) return null
  best.sort((a, b) => a.at - b.at)
  const first = best[0]
  const last = best.at(-1)
  if (Math.hypot(last.x - first.x, last.y - first.y) < 200) return null
  return clipLineToBox([first.x, first.y], [last.x, last.y], map.extent)
}

export function analyzeReplay(events, match) {
  const profiles = Object.fromEntries(match.players.filter((p) => p.id).map((p) => [
    p.id,
    {
      guns: Object.create(null),
      vehicles: Object.create(null),
      seats: [
        { meters: 0, trips: 0 },
        { meters: 0, trips: 0 },
        { meters: 0, trips: 0 },
        { meters: 0, trips: 0 },
      ],
      tracks: [],
    },
  ]))
  const timeline = summarize(events, match, profiles)
  const routes = extractRoutes(events, match, profiles)
  const flight = extractFlightPath(events, match)
  extractVehicles(events, match, profiles)
  extractHabits(events, match, profiles)
  return { timeline, routes, flight, profiles }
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
