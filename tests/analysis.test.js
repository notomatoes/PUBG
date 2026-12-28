import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { analyzeReplay, countDeaths, formatVehicleName, mergeVehicles, vehicleName } from '../lib/replay.js'
import { saveTimelines } from '../lib/store.js'
import { combatStats, mapInfo } from '../web/stats.js'
import { dwellSamples, seatStats, vehicleStats, weaponStats } from '../web/profile.js'
import { locations } from '../web/locations.js'
import { measure, mortarRange } from '../web/tactical.js'
import { hasTopo, sampleElev } from '../web/topo.js'

const match = {
  id: 'game',
  date: '2026-12-22T01:00:00Z',
  type: 'official',
  map: 'Baltic_Main',
  mode: 'squad',
  players: [{ id: 'a' }, { id: 'b' }],
}
const player = { name: 'A', accountId: 'a', teamId: 1, location: { x: 10000, y: 20000 } }
const target = { name: 'C', accountId: 'c', teamId: 2, location: { x: 40000, y: 60000 } }
const damage = { damageTypeCategory: 'Damage_Gun', damageCauserName: 'WeapHK416_C' }

test('sync retries unfinished replays within the telemetry retention window', async () => {
  const now = Date.now()
  const recent = { ...match, date: new Date(now).toISOString() }
  const expired = { ...match, id: 'old', date: new Date(now - 15 * 86400000).toISOString() }
  assert.deepEqual(await saveTimelines([recent, expired], now - 1), ['game'])
})

function event(time, type, attrs) {
  return { _T: type, _D: new Date(Date.parse(match.date) + time * 1000).toISOString(), ...attrs }
}

test('weapon usage combines item IDs and damage names, excluding pregame, throws and teammate damage', () => {
  const shots = { attacker: player, weapon: { subCategory: 'Main', itemId: 'Item_Weapon_HK416_C' } }
  const hit = { ...damage, attacker: player, victim: target, damage: 36.5 }
  const data = analyzeReplay(
    [
      event(-5, 'LogPlayerTakeDamage', hit),
      event(10, 'LogPlayerAttack', shots),
      event(11, 'LogPlayerAttack', shots),
      event(12, 'LogPlayerAttack', {
        attacker: player,
        weapon: { subCategory: 'Throwable', itemId: 'Item_Weapon_Grenade_C' },
      }),
      event(13, 'LogPlayerTakeDamage', hit),
      event(14, 'LogPlayerTakeDamage', { ...hit, victim: { ...target, teamId: 1 } }),
      event(15, 'LogPlayerKillV2', { killer: player, victim: target, killerDamageInfo: damage }),
      event(16, 'LogPlayerAttack', {
        attacker: player,
        weapon: { subCategory: 'Main', itemId: 'Item_Weapon_AK47_C' },
      }),
    ],
    match,
  )
  const { guns } = data.profiles.a
  assert.deepEqual(Object.keys(guns), ['M416', 'AKM'])
  assert.deepEqual(guns.M416, { kills: 1, damage: 36.5 })
  assert.deepEqual(guns.AKM, { kills: 0, damage: 0 })
  assert.deepEqual(weaponStats([guns, guns, {}]).get('M416'), { games: 2, kills: 2, damage: 73 })
  assert.equal(data.timeline[0].meters, 500)
  assert.deepEqual(data.timeline[0].point, [400, 600])
  assert.equal(combatStats(data.timeline, 'A').kills, 1)
  assert.equal(countDeaths(data.timeline, 'C'), 1)
})

test('dwell weights preserve stationary time and split lives without counting recall downtime', () => {
  const character = { character: player }
  const events = [
    event(2, 'LogPlayerPosition', character),
    event(10, 'LogParachuteLanding', character),
    event(20, 'LogPlayerPosition', character),
    event(20, 'LogItemPickup', character),
    event(24, 'LogPlayerKillV2', { victim: player }),
    event(140, 'LogParachuteLanding', character),
    event(150, 'LogPlayerPosition', character),
  ]
  const result = analyzeReplay(events, match)
  assert.deepEqual(result.profiles.a.landing, [100, 200])
  assert.equal(result.profiles.a.tracks.length, 2)
  assert.equal(
    dwellSamples(result.profiles.a.tracks).reduce((sum, point) => sum + point[2], 0),
    24,
  )
  assert.equal(analyzeReplay(events, { ...match, type: 'custom' }).profiles.a.tracks.length, 0)
})

test('measurements use world meters and bearings clockwise from north', () => {
  assert.deepEqual(measure([0, 400], [300, 0]), { meters: 500, bearing: 37 })
  assert.deepEqual(measure([50, 50], [0, 50]), { meters: 50, bearing: 270 })
  for (const { extent } of Object.values(mapInfo).filter((info) => info.extent)) {
    assert.equal(measure([0, 0], [extent / 2, 0]).meters, extent / 2)
  }
})

test('mortarRange adjusts dial setting for elevation changes and checks reachability', () => {
  // Without elevation data falls back cleanly to horizontal distance
  assert.deepEqual(mortarRange(400, null, null), {
    dh: null,
    adjusted: 400,
    delta: 0,
    reachable: true,
    hasElev: false,
    status: 'ok',
  })
  // Level ground leaves distance unchanged
  assert.equal(mortarRange(400, 50, 50).adjusted, 400)
  // Uphill increases required dial setting; downhill decreases it
  assert.deepEqual(mortarRange(400, 10, 60), {
    dh: 50,
    adjusted: 417,
    delta: 17,
    reachable: true,
    hasElev: true,
    status: 'ok',
  })
  assert.deepEqual(mortarRange(400, 60, 10), {
    dh: -50,
    adjusted: 386,
    delta: -14,
    reachable: true,
    hasElev: true,
    status: 'ok',
  })
  // Downhill slightly beyond 700m flat range is reachable; uphill near 700m is unreachable
  assert.equal(mortarRange(710, 50, 25).adjusted, 690)
  assert.equal(mortarRange(680, 0, 25).reachable, false)
  assert.equal(mortarRange(680, 0, 25).status, 'unreachable')
  assert.equal(mortarRange(100, 0, 0).status, 'low')
  assert.equal(mortarRange(700, 0, 0).status, 'ok')
})

test('bundled topographic elevation and contour assets are valid and align with competitive maps', () => {
  for (const key of ['erangel', 'miramar', 'taego', 'rondo']) {
    assert.equal(hasTopo(key), true)
    const elevBuf = gunzipSync(readFileSync(`web/topo/${key}.elev.gz`))
    assert.equal(elevBuf.subarray(0, 4).toString(), 'ELV1')
    const n = elevBuf.readUInt32LE(4)
    assert.equal(elevBuf.length, 8 + n * n * 2)
    const elev = { n, z: new Int16Array(elevBuf.buffer, elevBuf.byteOffset + 8, n * n) }
    const val = sampleElev(elev, 8160, [4080, 4080])
    assert.ok(Number.isFinite(val))
    const ctrBuf = gunzipSync(readFileSync(`web/topo/${key}.contours.gz`))
    assert.equal(ctrBuf.subarray(0, 4).toString(), 'CTR1')
    assert.ok(ctrBuf.readUInt32LE(4) > 500)
  }
  assert.equal(hasTopo('vikendi'), false)
})

test('resource coordinates are in bounds for their own maps', () => {
  for (const [name, layers] of Object.entries(locations)) {
    const { extent } = Object.values(mapInfo).find((map) => map.en.toLowerCase() === name)
    for (const points of Object.values(layers)) {
      assert.ok(points.every(([x, y]) => x >= 0 && x <= extent && y >= 0 && y <= extent))
    }
  }
})

test('vehicle extraction separates driver vs passenger distance, top speed, and skips aircraft/mortar', () => {
  assert.equal(vehicleName({ vehicleType: 'TransportAircraft', vehicleId: 'DummyTransportAircraft_C' }), '')
  assert.equal(vehicleName({ vehicleType: 'EmergencyPickup', vehicleId: 'BP_EmergencyPickupVehicle_C' }), '')
  assert.equal(vehicleName({ vehicleType: 'Mortar', vehicleId: 'MortarPawn_C' }), '')
  assert.equal(vehicleName({ vehicleType: 'WheeledVehicle', vehicleId: 'Dacia_A_03_v2_Esports_C' }), '达西亚轿车')
  assert.equal(vehicleName({ vehicleType: 'WheeledVehicle', vehicleId: 'BP_FlyingSpur_LGD_C' }), '宾利飞驰')
  const events = [
    event(30, 'LogVehicleLeave', {
      character: player,
      vehicle: { vehicleType: 'WheeledVehicle', vehicleId: 'Dacia_A_03_v2_Esports_C' },
      seatIndex: 0,
      rideDistance: 1825.4,
      maxSpeed: 142.3,
    }),
    event(60, 'LogVehicleLeave', {
      character: player,
      vehicle: { vehicleType: 'WheeledVehicle', vehicleId: 'Dacia_A_02_v2_C' },
      seatIndex: 1,
      rideDistance: 500,
      maxSpeed: 120,
    }),
    event(80, 'LogVehicleLeave', {
      character: player,
      vehicle: { vehicleType: 'TransportAircraft', vehicleId: 'DummyTransportAircraft_C' },
      seatIndex: 0,
      rideDistance: 9000,
      maxSpeed: 300,
    }),
  ]
  const data = analyzeReplay(events, match)
  assert.deepEqual(data.profiles.a.vehicles['达西亚轿车'], {
    drive: 1825,
    ride: 500,
    drives: 1,
    trips: 2,
    maxSpeed: 142,
  })
  const agg = vehicleStats([data.profiles.a.vehicles, data.profiles.a.vehicles])
  assert.deepEqual(agg.get('达西亚轿车'), {
    games: 2,
    drive: 3650,
    ride: 1000,
    drives: 2,
    trips: 4,
    maxSpeed: 142,
  })
  assert.deepEqual(data.profiles.a.seats, [
    { meters: 1825, trips: 1 },
    { meters: 500, trips: 1 },
    { meters: 0, trips: 0 },
    { meters: 0, trips: 0 },
  ])
  assert.deepEqual(seatStats([data.profiles.a.seats, data.profiles.a.seats]), [
    { meters: 3650, trips: 2 },
    { meters: 1000, trips: 2 },
    { meters: 0, trips: 0 },
    { meters: 0, trips: 0 },
  ])
  assert.equal(formatVehicleName('Classic_02'), '经典轿车')
  assert.equal(formatVehicleName('M_Rony_A_01'), '罗尼皮卡')
  assert.equal(formatVehicleName('M_Rony_A_02'), '罗尼皮卡')
  assert.equal(formatVehicleName('Cayenne_EP'), '保时捷卡宴')
  assert.equal(formatVehicleName('Chiron'), '布加迪 Chiron')
  assert.deepEqual(
    mergeVehicles({
      M_Rony_A_01: { drive: 300, ride: 0, drives: 1, trips: 1, maxSpeed: 80 },
      M_Rony_A_02: { drive: 400, ride: 100, drives: 1, trips: 2, maxSpeed: 88 },
    }),
    { 罗尼皮卡: { drive: 700, ride: 100, drives: 2, trips: 3, maxSpeed: 88 } },
  )
})
