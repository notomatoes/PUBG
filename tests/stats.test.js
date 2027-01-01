import test from 'node:test'
import assert from 'node:assert/strict'
import {
  combatStats,
  customMaps,
  dateRange,
  dpm,
  filterEvents,
  filterMatches,
  filterPlayerRows,
  formatMeta,
  latestChicken,
  pickRandomMap,
  playerRows,
  presenceLabel,
  resolveMap,
  routeMap,
  splitGroups,
  squadRows,
  squadStats,
  stats,
} from '../web/stats.js'
import { parseSteamInput, summarizePlayer, memberPresence, fetchSteamStatuses } from '../lib/steam.js'
import { formatETag, getObject, putObject, PreconditionFailedError, signRequest } from '../lib/r2.js'
import { parseMatch, metaPending, sync, syncMeta } from '../lib/pubg.js'
import { summarize, countDeaths, extractFlightPath, extractRoutes } from '../lib/replay.js'
import { matchRoster, memberEvents, memberMeta } from '../lib/members.js'
import { vehicleIcon, weaponBadgeHtml, weaponIcon, weaponLabel } from '../web/weapons.js'

const now = Date.parse('2026-12-24T02:00:00Z')
const match = {
  date: '2026-12-23T15:59:59Z',
  type: 'custom',
  mode: 'tdm',
  map: 'Savage_Main',
  players: [
    { member: 0, kills: 14, rank: 2, deaths: 20, damage: 2035 },
    { member: 1, kills: 25, rank: 1, deaths: 19, damage: 3600 },
  ],
}

test('a borrowed account counts only for linked matches and both sides of their events', () => {
  const friend = { id: 'main', name: 'Friend', matchAccounts: { session: 'guest' } }
  const borrowed = { id: 'guest', name: 'Guest', kills: 3, damage: 220 }
  const session = { ...match, id: 'session', players: [borrowed] }
  const other = { ...session, id: 'another' }
  const rows = [session, other].map((m) => ({ ...m, players: matchRoster(m, [friend]) }))
  assert.equal(stats(rows, 0).count, 1)
  assert.equal(stats(rows, 0).kills, 3)
  assert.equal(rows[0].players[0].playedAs, 'Guest')
  assert.equal(rows[0].players[0].id, undefined)
  assert.equal(rows[1].players[0].member, undefined)
  const log = [
    { kind: 'knock', from: 'Guest', to: 'Opponent' },
    { kind: 'revive', from: 'Ally', to: 'Guest' },
  ]
  const linked = memberEvents(log, rows[0].players)
  assert.equal(combatStats(linked, 'Friend').knocks, 1)
  assert.equal(combatStats(linked, 'Friend').rescued, 1)
  assert.equal(filterEvents(linked, new Set(['Friend'])).length, 2)
  assert.deepEqual(memberEvents(log, rows[1].players), log)
  assert.equal(log[0].from, 'Guest')
  assert.equal(session.players[0].name, 'Guest')
})

test('primary accounts take precedence when both players appear or the guest joins separately', () => {
  const friend = { id: 'main', name: 'Friend', matchAccounts: { session: 'guest' } }
  const guest = { id: 'guest', name: 'Guest' }
  const session = { id: 'session', players: [guest, { id: 'main', name: 'Friend' }] }
  assert.deepEqual(
    matchRoster(session, [friend]).map((p) => p.member),
    [undefined, 0],
  )
  assert.equal(matchRoster({ ...session, players: [guest] }, [friend, guest])[0].member, 1)
})

test('default dates include the entire archive and an explicit week stays limited', () => {
  const archived = { ...match, date: '2026-11-25T00:00:00Z' }
  const rows = [match, archived]
  assert.deepEqual(filterMatches(rows, {}, now), rows)
  assert.deepEqual(filterMatches(rows, { period: '7' }, now), [match])
})

test('Beijing calendar dates and match filters intersect', () => {
  const late = { ...match, date: '2026-12-23T16:00:00Z' }
  const standard = { ...match, type: 'official' }
  const rows = [match, late, standard]
  assert.deepEqual(filterMatches(rows, { period: 'yesterday', type: 'custom' }, now), [match])
  assert.deepEqual(filterMatches(rows, { period: 'today' }, now), [late])
  assert.deepEqual(
    filterMatches(rows, { period: 'custom', start: '2026-12-23', end: '2026-12-23', type: 'official' }, now),
    [standard],
  )
  assert.equal(filterMatches(rows, { period: 'all', map: 'Baltic_Main' }, now).length, 0)
})

test('TDM counts every life and only the selected player', () => {
  assert.equal(stats([match], 0).kd, 0.7)
  assert.equal(stats([match], 1).wins, 1)
  assert.equal(stats([match], 2).count, 0)
  assert.ok(Number.isNaN(stats([{ ...match, players: [{ member: 0, kills: 12 }] }], 0).kd))
})

test('battle stats count only standard and ranked matches, even with missing arcade telemetry', () => {
  const standard = {
    ...match,
    type: 'official',
    mode: 'squad',
    players: [{ member: 0, kills: 2, damage: 210, death: 'byplayer' }],
  }
  const ranked = {
    ...standard,
    type: 'competitive',
    players: [{ member: 0, kills: 4, damage: 510, death: 'alive' }],
  }
  const arcade = { ...match, type: 'arcade', players: [{ member: 0, kills: 31, damage: 4100 }] }
  const rows = [
    match,
    standard,
    ranked,
    arcade,
    { ...standard, type: 'airoyale' },
    { ...standard, type: 'event' },
  ]
  const scoped = (type) => filterMatches(rows, { period: 'all', type }, now)
  const battle = stats(scoped('battle'), 0)
  assert.equal(battle.count, 2)
  assert.equal(battle.kd, 6)
  assert.equal(battle.damage, 360)
  assert.equal(stats(scoped('battle'), 1).count, 0)
  assert.equal(stats(scoped('official'), 0).damage, 210)
  assert.equal(stats(scoped('competitive'), 0).damage, 510)
  assert.equal(stats(scoped('custom'), 0).damage, 2035)
  assert.equal(stats(scoped('custom'), 0).kd, 0.7)
  assert.equal(playerRows(scoped(''), 0).length, rows.length)
})

test('keep the whole custom room but only tracked teams in matchmaking', () => {
  const included = ['a', 'b', 'c'].flatMap((id, i) => [
    { type: 'participant', id, attributes: { stats: { playerId: id } } },
    {
      type: 'roster',
      attributes: { stats: { rank: i + 1, teamId: i } },
      relationships: { participants: { data: [{ id }] } },
    },
  ])
  const result = parseMatch(
    { data: { attributes: { isCustomMatch: true, matchType: 'official' } }, included },
    new Set(['a', 'b']),
  )
  assert.equal(result.type, 'custom')
  assert.deepEqual(
    result.players.map((p) => p.id),
    ['a', 'b', 'c'],
  )
  const regular = parseMatch(
    { data: { attributes: { matchType: 'official' } }, included },
    new Set(['a', 'b']),
  )
  assert.deepEqual(
    regular.players.map((p) => p.id),
    ['a', 'b'],
  )
})

test('telemetry uses match start and converts centimeters to meters', () => {
  const events = [
    { _T: 'LogMatchStart', _D: match.date },
    {
      _T: 'LogPlayerKillV2',
      _D: '2026-12-23T16:00:10Z',
      killer: { name: 'a', accountId: 'player' },
      victim: { name: 'b' },
      killerDamageInfo: { distance: 2510, damageReason: 'HeadShot', damageCauserName: 'WeapAUG_C' },
    },
  ]
  assert.deepEqual(summarize(events, { players: [{ id: 'player' }] }), [
    { kind: 'kill', at: 11, from: 'a', to: 'b', weapon: 'AUG', meters: 25, head: true },
  ])
})

test('only standard and ranked battle royale maps support routes', () => {
  const game = { ...match, type: 'official', mode: 'duo-fpp' }
  assert.equal(routeMap(game).extent, 4080)
  assert.deepEqual(routeMap({ ...game, type: 'competitive', map: 'Baltic_Main' }), {
    image: '/maps/detail/erangel.webp', name: '艾伦格', extent: 8160,
  })
  assert.equal(routeMap({ ...game, map: 'Chimera_Main' }).extent, 3060)
  assert.equal(routeMap({ ...game, map: 'Summerland_Main' }).extent, 2040)
  for (const type of ['custom', 'arcade', 'event', 'airoyale']) {
    assert.equal(extractRoutes([], { ...game, type }), null)
  }
  assert.equal(routeMap({ ...game, mode: 'tdm' }), null)
  assert.equal(routeMap({ ...game, map: 'Unknown_Main' }), null)
})

test('extractFlightPath clips the starting aircraft vector to map borders and ignores other vehicles', () => {
  const game = {
    type: 'official',
    mode: 'squad-fpp',
    map: 'Baltic_Main',
    date: '2026-12-30T10:00:00Z',
    players: [{ id: 'a', name: 'A' }],
  }
  const planeEvent = (sec, x, y, type = 'LogPlayerPosition', vehicleType = 'TransportAircraft', extra = {}) => ({
    _T: type,
    _D: new Date(Date.parse(game.date) + sec * 1000).toISOString(),
    common: { isGame: 0.1 },
    character: { accountId: 'a', location: { x: x * 100, y: y * 100 } },
    vehicle: { vehicleType, vehicleId: vehicleType + '_1' },
    ...extra,
  })
  const events = [
    { _T: 'LogMatchStart', _D: game.date },
    // Pre-match lobby event ignored
    planeEvent(0, 100, 100, 'LogPlayerPosition', 'TransportAircraft', { common: { isGame: 0 } }),
    // Actual flight path heading west -> east slightly off-map to off-map along y = 4080
    planeEvent(5, -200, 4080),
    planeEvent(25, 3200, 4080, 'LogVehicleLeave'),
    planeEvent(45, 7200, 4080),
    // Late emergency pickup ignored
    planeEvent(240, 2000, 2000, 'LogPlayerPosition', 'EmergencyPickup', { common: { isGame: 2 } }),
  ]
  assert.deepEqual(extractFlightPath(events, game), {
    start: [0, 4080],
    end: [8160, 4080],
  })
  // Reversed diagonal preserves direction from earliest -> latest
  const diag = [
    { _T: 'LogMatchStart', _D: game.date },
    planeEvent(5, 6000, 6000),
    planeEvent(35, 2000, 2000),
  ]
  assert.deepEqual(extractFlightPath(diag, game), {
    start: [8160, 8160],
    end: [0, 0],
  })
  assert.equal(extractFlightPath([{ _T: 'LogMatchStart', _D: game.date }], game), null)
})

test('routes start at landing, include death locations and split on recall and missing samples', () => {
  const game = { ...match, type: 'competitive', mode: 'squad', players: [{ id: 'a' }, { id: 'b' }] }
  function position(second, x, y, accountId = 'a', type = 'LogPlayerPosition') {
    const key = type === 'LogPlayerKillV2' ? 'victim' : 'character'
    return {
      _T: type,
      _D: new Date(now + second * 1000).toISOString(),
      [key]: { accountId, location: { x, y } },
    }
  }
  const events = [
    position(-1, 100, 200, 'b'),
    { _T: 'LogMatchStart', _D: new Date(now).toISOString() },
    { ...position(2, 1000, 2000, 'b'), vehicle: { vehicleType: 'TransportAircraft' } },
    position(5, 200, 200),
    position(6, 200, 200, 'opponent'),
    position(10, 10000, 20000, 'a', 'LogParachuteLanding'),
    position(11, 10010, 20003),
    position(12, 0, 0),
    position(13, null, 100),
    position(14, 408001, 1200),
    position(20, 15500, 23400, 'a', 'LogPlayerKillV2'),
    position(15, 12375, 22400),
    position(21, 22222, 33333),
    position(40, 50500, 60000, 'a', 'LogParachuteLanding'),
    position(50, 51300, 60000),
    position(10, 35000, 23000, 'b'),
    position(60, 35200, 23100, 'b'),
  ]
  assert.deepEqual(extractRoutes(events, game), {
    a: [[[100, 200], [124, 224], [155, 234]], [[505, 600], [513, 600]]],
    b: [[[350, 230]], [[352, 231]]],
  })
})

test('single days and custom ranges use inclusive Beijing dates across year boundaries', () => {
  const nextYear = Date.parse('2026-12-31T16:00:00Z')
  assert.deepEqual(dateRange({ period: '7' }, nextYear), ['2026-12-26', '2027-01-01'])
  assert.deepEqual(dateRange({ period: '14' }, nextYear), ['2026-12-19', '2027-01-01'])
  const after = { ...match, date: '2026-12-31T16:00:00Z' }
  const rows = [match, after]
  assert.deepEqual(filterMatches(rows, { period: 'day', start: '2027-01-01' }, nextYear), [after])
  assert.deepEqual(
    filterMatches(rows, { period: 'custom', start: '2027-01-01', end: '2026-12-23' }, nextYear),
    rows,
  )
  assert.deepEqual(filterMatches(rows, { period: 'custom', start: '', end: '2026-12-23' }, nextYear), [match])
  assert.deepEqual(filterMatches(rows, { period: 'day', start: '2026-12-25' }, nextYear), [])
})

test('squadRows and squadStats aggregate unique matches across all tracked members', () => {
  const games = [
    {
      id: 'm1',
      mode: 'squad-fpp',
      type: 'official',
      players: [
        { member: 0, name: 'A', rank: 1, kills: 4, damage: 420, assists: 2, head: 1, time: 1800, death: 'alive' },
        { member: 1, name: 'B', rank: 1, kills: 6, damage: 680, assists: 1, head: 2, time: 1800, death: 'alive' },
      ],
    },
    {
      id: 'm2',
      mode: 'squad-fpp',
      type: 'official',
      players: [
        { member: 0, name: 'A', rank: 8, kills: 1, damage: 150, assists: 0, head: 0, time: 600, death: 'byplayer' },
      ],
    },
    {
      id: 'm3',
      mode: 'squad-fpp',
      type: 'official',
      players: [{ member: null, name: 'Guest', rank: 2, kills: 3, damage: 300, assists: 0, head: 0, time: 900 }],
    },
  ]
  const rows = squadRows(games)
  assert.equal(rows.length, 2)
  assert.deepEqual(rows[0].members.map((p) => p.name), ['B', 'A'])
  assert.equal(rows[0].player.kills, 10)
  assert.equal(rows[0].player.damage, 1100)
  const sum = squadStats(games)
  assert.equal(sum.count, 2)
  assert.equal(sum.wins, 1)
  assert.equal(sum.win, 50)
  assert.equal(sum.kills, 11)
  assert.equal(sum.deaths, 1)
  assert.equal(sum.kd, 11)
  assert.equal(sum.damage, 625)
})

test('all friends, individual perspectives, shared rescues and legacy kills', () => {
  const ally = { accountId: 'a', name: 'Alpha' }
  const teammate = { accountId: 'b', name: 'Bravo' }
  const enemy = { accountId: 'c', name: 'Charlie' }
  const events = [
    {
      _T: 'LogPlayerMakeGroggy',
      attacker: enemy,
      victim: ally,
      damageCauserName: 'WeapAUG_C',
      distance: 1200,
    },
    { _T: 'LogPlayerRevive', reviver: teammate, victim: ally },
    { _T: 'LogPlayerMakeGroggy', attacker: ally, victim: enemy },
    { _T: 'LogPlayerKillV2', killer: teammate, victim: enemy, assists_AccountId: ['a'] },
    { _T: 'LogPlayerTakeDamage', attacker: enemy, victim: teammate, damage: 35 },
    { _T: 'LogHeal', character: teammate, healAmount: 12 },
    { _T: 'LogPlayerAttack', attacker: enemy },
    { _T: 'LogPlayerRevive', reviver: enemy, victim: enemy },
  ].map((event) => ({ ...event, _D: match.date }))
  const log = summarize(events, {
    date: match.date,
    players: [
      { id: 'a', name: 'Alpha' },
      { id: 'b', name: 'Bravo' },
    ],
  })
  assert.deepEqual(
    log.map((e) => e.kind),
    ['knock', 'revive', 'knock', 'kill'],
  )
  assert.equal(log[0].meters, 12)
  assert.deepEqual(filterEvents(log, new Set()), log)
  assert.deepEqual(filterEvents(log, new Set(['Alpha', 'Bravo'])), log)
  assert.deepEqual(filterEvents(log, new Set(['Alpha'])), log.slice(0, 3))
  assert.deepEqual(combatStats(log, 'Alpha'), {
    knocks: 1,
    knocked: 1,
    kills: 0,
    deaths: 0,
    revives: 0,
    rescued: 1,
  })
  assert.equal(combatStats(log, 'Bravo').revives, 1)
  assert.equal(combatStats(log, 'Bravo').kills, 1)
  assert.equal(countDeaths(log, 'Alpha'), 0)
  assert.equal(countDeaths(log, 'Charlie'), 1)
  assert.equal(countDeaths([{ from: 'Alpha', to: 'Bravo' }], 'Bravo'), 1)
})

test('damage per minute weights matches by survival time and handles zero time', () => {
  const short = {
    ...match,
    type: 'official',
    mode: 'squad',
    players: [{ member: 0, kills: 1, damage: 150, time: 60, death: 'byplayer' }],
  }
  const long = {
    ...short,
    players: [{ member: 0, kills: 3, damage: 450, time: 540, death: 'alive' }],
  }
  const zero = {
    ...short,
    players: [{ member: 0, kills: 0, damage: 0, time: 0, death: 'byplayer' }],
  }
  assert.equal(dpm(150, 60), 150)
  assert.ok(Number.isNaN(dpm(0, 0)))
  assert.ok(Number.isNaN(stats([zero], 0).dpm))
  assert.equal(stats([short, long], 0).dpm, 60)
  assert.ok(Number.isNaN(stats([], 0).dpm))
})

test('sync skips state mutations when there are no new matches or changes', async () => {
  const originalFetch = globalThis.fetch
  const initialUpdated = Date.parse('2026-12-24T01:00:00Z')
  const state = {
    members: [{ id: 'p1', name: 'Alpha' }],
    season: { id: 'season-1', at: Date.now() },
    pending: 0,
    updated: initialUpdated,
    matches: [{ id: 'm1', date: '2026-12-24T00:00:00Z', players: [{ id: 'p1', name: 'Alpha' }] }],
  }
  globalThis.fetch = async (url) => {
    const href = String(url)
    if (href.includes('players?filter[playerIds]=')) {
      return Response.json({
        data: [
          {
            id: 'p1',
            attributes: { name: 'Alpha' },
            relationships: { matches: { data: [{ id: 'm1' }] } },
          },
        ],
      })
    }
    throw new Error('Unexpected fetch: ' + href)
  }
  try {
    const result = await sync(state, undefined, 10)
    assert.deepEqual(result, { changed: false, addedMatches: [] })
    assert.equal(state.updated, initialUpdated)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('sync marks state changed and returns newly fetched matches', async () => {
  const originalFetch = globalThis.fetch
  const state = {
    members: [{ id: 'p1', name: 'Alpha' }],
    season: { id: 'season-1', at: Date.now() },
    pending: 0,
    updated: 1,
    matches: [],
  }
  globalThis.fetch = async (url) => {
    const href = String(url)
    if (href.includes('players?filter[playerIds]=')) {
      return Response.json({
        data: [
          {
            id: 'p1',
            attributes: { name: 'Alpha' },
            relationships: { matches: { data: [{ id: 'm2' }] } },
          },
        ],
      })
    }
    if (href.endsWith('/matches/m2')) {
      return Response.json({
        data: {
          id: 'm2',
          attributes: {
            createdAt: '2026-12-24T01:30:00Z',
            duration: 600,
            mapName: 'Tiger_Main',
            gameMode: 'squad',
            matchType: 'official',
            isCustomMatch: false,
          },
        },
        included: [
          {
            type: 'participant',
            id: 'pt1',
            attributes: {
              stats: { playerId: 'p1', name: 'Alpha', kills: 2, damageDealt: 240, timeSurvived: 600 },
            },
          },
          {
            type: 'roster',
            attributes: { stats: { rank: 3, teamId: 1 } },
            relationships: { participants: { data: [{ id: 'pt1' }] } },
          },
        ],
      })
    }
    throw new Error('Unexpected fetch: ' + href)
  }
  try {
    const result = await sync(state, undefined, 10)
    assert.equal(result.changed, true)
    assert.equal(result.addedMatches.length, 1)
    assert.equal(result.addedMatches[0].id, 'm2')
    assert.equal(state.matches.length, 1)
    assert.ok(state.updated > 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('resolveMap and customMaps expose official PUBG map images and put FPP small/TDM maps first', () => {
  assert.equal(customMaps.length, 14)
  assert.equal(customMaps.filter((m) => m.image).length, 12)
  assert.ok(customMaps.every((m) => m.name && m.size))
  assert.deepEqual(
    customMaps.slice(0, 8).map((m) => m.id),
    [
      'Boardwalk_Main',
      'Italy_TDM_Main',
      'PillarCompound_Main',
      'Hacienda_M_Main',
      'Heaven_Main',
      'Summerland_Main',
      'Chimera_Main',
      'Savage_Main',
    ],
  )
  assert.equal(resolveMap('Baltic_Main').name, '艾伦格')
  assert.equal(resolveMap('Baltic_Main').image, '/maps/erangel.webp')
  assert.equal(resolveMap('Erangel_Main').image, '/maps/erangel.webp')
  assert.equal(resolveMap('Neon_Main').en, 'Rondo')
  assert.equal(resolveMap('Unknown_Main').name, 'Unknown')
  assert.equal(resolveMap('Unknown_Main').image, '')
})

test('splitGroups splits evenly by team size or team count and supports balanced snake draft', () => {
  const players = Array.from({ length: 9 }, (_, i) => ({
    name: 'P' + (i + 1),
    rating: (i + 1) * 100,
  }))
  const byTeams = splitGroups(players, { mode: 'teams', value: 2 }, () => 0.5)
  assert.deepEqual(
    byTeams.map((g) => g.length),
    [5, 4],
  )
  assert.equal(new Set(byTeams.flat().map((p) => p.name)).size, 9)

  const bySize = splitGroups(players, { mode: 'size', value: 4 }, () => 0.25)
  assert.equal(bySize.length, 3)
  assert.deepEqual(
    bySize.map((g) => g.length),
    [3, 3, 3],
  )

  const balanced = splitGroups(players.slice(0, 4), { mode: 'teams', value: 2, balance: true }, () => 0.5)
  assert.deepEqual(
    balanced.map((g) => g.reduce((sum, p) => sum + p.rating, 0)),
    [500, 500],
  )
  assert.deepEqual(splitGroups([]), [])
})

test('latestChicken returns newest standard/ranked BR win, skips TDM/custom, and formats Beijing elapsed days', () => {
  const refNow = Date.parse('2026-12-28T06:00:00Z')
  const tdmWin = {
    id: 'tdm-win',
    date: '2026-12-27T15:00:00Z',
    type: 'custom',
    mode: 'tdm',
    map: 'Boardwalk_Main',
    players: [{ member: 0, name: 'A', rank: 1, kills: 30, damage: 3000 }],
  }
  const brWin = {
    id: 'br-win',
    date: '2026-12-24T15:08:00Z',
    type: 'official',
    mode: 'duo',
    map: 'Chimera_Main',
    players: [
      { member: 1, name: 'HJJJJJJb', rank: 1, kills: 2, damage: 222 },
      { member: 0, name: 'Voiddddddd', rank: 1, kills: 4, damage: 566 },
    ],
  }
  const olderWin = { ...brWin, id: 'old-win', date: '2026-12-20T12:00:00Z' }
  const result = latestChicken([tdmWin, olderWin, brWin], refNow)
  assert.equal(result.match.id, 'br-win')
  assert.deepEqual(
    result.winners.map((p) => p.name),
    ['Voiddddddd', 'HJJJJJJb'],
  )
  assert.equal(result.totalKills, 6)
  assert.equal(result.totalDamage, 788)
  assert.equal(result.daysAgo, 4)
  assert.equal(result.elapsedLabel, '4 天前')
  assert.equal(latestChicken([tdmWin], refNow), null)
})

test('pickRandomMap avoids immediate repeats when the pool has multiple maps', () => {
  assert.equal(pickRandomMap([]), null)
  assert.equal(pickRandomMap(['Baltic_Main'], 'Baltic_Main'), 'Baltic_Main')
  assert.equal(pickRandomMap(['Baltic_Main', 'Desert_Main'], 'Baltic_Main', () => 0.1), 'Desert_Main')
})

test('Steam helpers parse IDs/URLs, classify game status, and format presence labels', () => {
  assert.deepEqual(parseSteamInput(''), { type: 'empty' })
  assert.deepEqual(parseSteamInput('76561198000000000'), { type: 'id', value: '76561198000000000' })
  assert.deepEqual(parseSteamInput('https://steamcommunity.com/profiles/76561198000000000/'), {
    type: 'id',
    value: '76561198000000000',
  })
  assert.deepEqual(parseSteamInput('https://steamcommunity.com/id/my_nick'), {
    type: 'vanity',
    value: 'my_nick',
  })
  assert.throws(() => parseSteamInput('not a valid url!!!'))

  assert.deepEqual(summarizePlayer({ gameid: '578080', personastate: 1, lastlogoff: 100 }), {
    bound: true,
    state: 'pubg',
    game: 'PUBG',
    lastLogoff: 100000,
  })
  assert.equal(summarizePlayer({ gameid: '730', gameextrainfo: 'CS2', personastate: 1 }).state, 'game')
  assert.equal(summarizePlayer({ personastate: 1 }).state, 'online')
  assert.equal(summarizePlayer({ personastate: 3 }).state, 'away')
  assert.equal(summarizePlayer({ personastate: 0 }).state, 'offline')

  const list = memberPresence([{ steamId: '76561198000000000' }, {}], {
    '76561198000000000': { bound: true, state: 'pubg', game: 'PUBG', lastLogoff: null },
  })
  assert.equal(list[0].state, 'pubg')
  assert.equal(list[1], null)
  assert.equal(presenceLabel(list[0]).text, '正在玩 PUBG')
  assert.equal(presenceLabel(list[1]), null)
  assert.equal(presenceLabel({ bound: true, state: 'offline', lastLogoff: 1000 }, 3601000).text, '离线 · 1 小时前在线')
})

test('fetchSteamStatuses batches requests and returns mapped statuses', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    assert.ok(String(url).includes('GetPlayerSummaries'))
    return Response.json({
      response: {
        players: [{ steamid: '76561198000000001', personastate: 1, gameid: '578080', lastlogoff: 10 }],
      },
    })
  }
  try {
    const result = await fetchSteamStatuses(['76561198000000001'], 'test-key', true)
    assert.equal(result['76561198000000001'].state, 'pubg')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('permanent aliases merge alt accounts across matches, events, and sync', async () => {
  const friend = { id: 'main', name: 'zzlovezxm', aliases: [{ id: 'alt', name: 'zzslovezxm1026' }] }
  const session = { ...match, id: 'm-alt', players: [{ id: 'alt', name: 'zzslovezxm1026', kills: 4, damage: 320 }] }
  const both = {
    ...match,
    id: 'm-both',
    players: [
      { id: 'main', name: 'zzlovezxm', kills: 2 },
      { id: 'alt', name: 'zzslovezxm1026', kills: 1 },
    ],
  }
  const rosterAlt = matchRoster(session, [friend])
  assert.equal(rosterAlt[0].member, 0)
  assert.equal(rosterAlt[0].name, 'zzlovezxm')
  assert.equal(rosterAlt[0].playedAs, 'zzslovezxm1026')
  const rosterBoth = matchRoster(both, [friend])
  assert.deepEqual(
    rosterBoth.map((p) => p.member),
    [0, undefined],
  )
  const linked = memberEvents([{ kind: 'kill', from: 'zzslovezxm1026', to: 'Enemy' }], rosterAlt)
  assert.equal(linked[0].from, 'zzlovezxm')

  const originalFetch = globalThis.fetch
  const state = {
    members: [{ id: 'main', name: 'zzlovezxm', aliases: [{ id: 'alt', name: 'old-alt' }], mastery: { tier: 2, level: 88, at: Date.now() } }],
    season: { id: 'season-1', at: Date.now() },
    pending: 0,
    updated: 1,
    matches: [],
  }
  globalThis.fetch = async (url) => {
    const href = String(url)
    if (href.includes('players?filter[playerIds]=')) {
      return Response.json({
        data: [
          { id: 'main', attributes: { name: 'zzlovezxm' }, relationships: { matches: { data: [] } } },
          {
            id: 'alt',
            attributes: { name: 'zzslovezxm1026' },
            relationships: { matches: { data: [{ id: 'm-new' }] } },
          },
        ],
      })
    }
    if (href.endsWith('/matches/m-new')) {
      return Response.json({
        data: {
          id: 'm-new',
          attributes: {
            createdAt: '2026-12-25T10:00:00Z',
            duration: 900,
            mapName: 'Baltic_Main',
            gameMode: 'squad',
            matchType: 'official',
            isCustomMatch: false,
          },
        },
        included: [
          {
            type: 'participant',
            id: 'pt1',
            attributes: {
              stats: { playerId: 'alt', name: 'zzslovezxm1026', kills: 5, damageDealt: 510, timeSurvived: 900 },
            },
          },
          {
            type: 'roster',
            attributes: { stats: { rank: 2, teamId: 1 } },
            relationships: { participants: { data: [{ id: 'pt1' }] } },
          },
        ],
      })
    }
    throw new Error('Unexpected fetch: ' + href)
  }
  try {
    const result = await sync(state, undefined, 10)
    assert.equal(result.changed, true)
    assert.equal(state.members[0].aliases[0].name, 'zzslovezxm1026')
    assert.equal(state.matches.length, 1)
    assert.equal(matchRoster(state.matches[0], state.members)[0].member, 0)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('Cloudflare R2 client signs SigV4 requests and handles 404 / 412 cleanly', async () => {
  assert.equal(formatETag('W/"abc123"'), '"abc123"')
  assert.equal(formatETag('abc123'), '"abc123"')
  const signed = signRequest({
    method: 'PUT',
    key: 'replays/m1-all.gz',
    body: Buffer.from('hello'),
    headers: { 'content-type': 'application/octet-stream', 'if-match': 'W/"e1"' },
    cfg: {
      bucket: 'pubg-test',
      accessKeyId: 'AKIAEXAMPLE',
      secretAccessKey: 'SECRETEXAMPLE',
      host: 'acct123.r2.cloudflarestorage.com',
    },
    now: new Date('2026-12-27T09:00:00.000Z'),
  })
  assert.equal(signed.url, 'https://acct123.r2.cloudflarestorage.com/pubg-test/replays/m1-all.gz')
  assert.equal(signed.headers['if-match'], '"e1"')
  assert.match(signed.headers.authorization, /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE\/20261227\/auto\/s3\/aws4_request/)

  const prev = {
    R2_ACCOUNT_ID: process.env.R2_ACCOUNT_ID,
    R2_BUCKET: process.env.R2_BUCKET,
    R2_ACCESS_KEY_ID: process.env.R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY: process.env.R2_SECRET_ACCESS_KEY,
    fetch: globalThis.fetch,
  }
  process.env.R2_ACCOUNT_ID = 'acct123'
  process.env.R2_BUCKET = 'pubg-test'
  process.env.R2_ACCESS_KEY_ID = 'AKIAEXAMPLE'
  process.env.R2_SECRET_ACCESS_KEY = 'SECRETEXAMPLE'
  try {
    globalThis.fetch = async () => new Response('', { status: 404 })
    assert.equal(await getObject('missing.gz'), null)
    globalThis.fetch = async () => new Response('ok', { status: 200, headers: { etag: 'W/"e2"' } })
    const got = await getObject('squad-v1.gz')
    assert.equal(got.body.toString(), 'ok')
    assert.equal(got.etag, '"e2"')
    globalThis.fetch = async () => new Response('', { status: 412 })
    await assert.rejects(() => putObject('squad-v1.gz', Buffer.from('x'), { ifMatch: '"e1"' }), PreconditionFailedError)
  } finally {
    globalThis.fetch = prev.fetch
    for (const k of ['R2_ACCOUNT_ID', 'R2_BUCKET', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY']) {
      if (prev[k] === undefined) delete process.env[k]
      else process.env[k] = prev[k]
    }
  }
})

test('clan and survival mastery metadata sync respects rate limit, deduplicates clans, and formats cleanly', async () => {
  const state = {
    members: [
      { id: 'p1', name: 'Alpha', clanId: 'clan-1' },
      { id: 'p2', name: 'Beta', clanId: 'clan-1' },
      { id: 'p3', name: 'Gamma', clanId: 'clan-gone' },
    ],
    clans: {
      'clan-unused': { name: 'Old', tag: 'OLD', level: 1, memberCount: 2, at: Date.now() },
    },
    matches: [],
  }
  assert.equal(metaPending(state), true)
  const calls = []
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url) => {
    const href = String(url)
    calls.push(href)
    if (href.endsWith('/clans/clan-1')) {
      return Response.json(
        { data: { type: 'clan', id: 'clan-1', attributes: { clanName: 'Night Hawks', clanTag: 'NH', clanLevel: 12, clanMemberCount: 45 } } },
        { headers: { 'x-ratelimit-remaining': '3' } },
      )
    }
    if (href.endsWith('/clans/clan-gone')) {
      return new Response('', { status: 404, headers: { 'x-ratelimit-remaining': '2' } })
    }
    if (href.endsWith('/players/p1/survival_mastery')) {
      return Response.json(
        { data: { type: 'survivalMasterySummary', id: 'p1', attributes: { tier: 3, level: 245, xp: 9800, totalMatchesPlayed: 812 } } },
        { headers: { 'x-ratelimit-remaining': '1' } },
      )
    }
    throw new Error('Unexpected fetch: ' + href)
  }
  try {
    const changed = await syncMeta(state, 5)
    assert.equal(changed, true)
    // clan-unused pruned, clan-1 fetched once, clan-gone cached as missing, p1 mastery fetched, stops with 1 left
    assert.equal(state.clans['clan-unused'], undefined)
    assert.equal(state.clans['clan-gone'].missing, true)
    assert.deepEqual(
      calls.map((u) => u.replace('https://api.pubg.com/shards/steam/', '')),
      ['clans/clan-1', 'clans/clan-gone', 'players/p1/survival_mastery'],
    )
    const meta = memberMeta(state)
    assert.deepEqual(meta[0], {
      tier: 3,
      level: 245,
      xp: 9800,
      totalMatches: 812,
      clan: { id: 'clan-1', name: 'Night Hawks', tag: 'NH', level: 12, members: 45 },
    })
    assert.equal(meta[1].tier, undefined)
    assert.equal(meta[1].clan.tag, 'NH')
    assert.equal(meta[2], null)

    const formatted = formatMeta(meta[0])
    assert.equal(formatted.level.text, 'T3 Lv.245')
    assert.equal(formatted.level.score, 3245)
    assert.match(formatted.level.title, /812 场/)
    assert.equal(formatted.clan.short, '[NH]')
    assert.equal(formatted.clan.full, '[NH] Night Hawks Lv.12 45人')
    assert.equal(formatMeta(null), null)
    // Still pending because p2 and p3 have no mastery yet
    assert.equal(metaPending(state), true)
    state.members[1].mastery = { tier: 1, level: 50, at: Date.now() }
    state.members[2].mastery = { missing: true, at: Date.now() }
    assert.equal(metaPending(state), false)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('weaponIcon resolves official PUBG killfeed silhouettes across weapons, throwables, and hazards', () => {
  assert.equal(weaponIcon('AKM'), '/icons/ak47.webp')
  assert.equal(weaponIcon('M416'), '/icons/hk416.webp')
  assert.equal(weaponIcon('手雷'), '/icons/grenade.webp')
  assert.equal(weaponIcon('燃烧瓶'), '/icons/molotov.webp')
  assert.equal(weaponIcon('闪光弹'), '/icons/flashbang.webp')
  assert.equal(weaponIcon('平底锅'), '/icons/pan.webp')
  assert.equal(weaponIcon('Mortar'), '/icons/mortar.webp')
  assert.equal(weaponIcon('Mortar_Projectile'), '/icons/mortar.webp')
  assert.equal(weaponIcon('迫击炮'), '/icons/mortar.webp')
  assert.equal(weaponLabel('Mortar'), '迫击炮')
  assert.equal(weaponLabel('Mortar_Projectile'), '迫击炮')
  assert.equal(weaponLabel('AKM'), 'AKM')
  const esc = (s) => s
  assert.match(weaponBadgeHtml('Mortar', { escape: esc, flip: true }), /<em>迫击炮<\/em>/)
  assert.equal(weaponIcon('蓝圈'), '/icons/kf-bluezone.webp')
  assert.equal(weaponIcon('轰炸区'), '/icons/kf-redzone.webp')
  assert.equal(weaponIcon('BP_PickupTruck_A_01_C'), '/icons/kf-vehicle.webp')
  assert.equal(weaponIcon('UnknownMysteryWeapon'), '')
  assert.equal(vehicleIcon('达西亚轿车'), '/icons/veh-dacia.webp')
  assert.equal(vehicleIcon('Pony 双门'), '/icons/veh-pony.webp')
  assert.equal(vehicleIcon('UAZ 吉普'), '/icons/veh-uaz.webp')
  assert.equal(vehicleIcon('摩托车'), '/icons/veh-motorbike.webp')
  assert.equal(vehicleIcon('冲锋艇'), '/icons/veh-boat.webp')
  assert.equal(vehicleIcon('滑翔机'), '/icons/veh-glider.webp')
  assert.match(weaponBadgeHtml('AKM', { escape: esc, flip: true }), /class="kf-icon kf-flip"/)
  assert.match(weaponBadgeHtml('Mortar', { escape: esc, flip: true }), /class="kf-icon kf-flip"/)
  assert.doesNotMatch(weaponBadgeHtml('AKM', { escape: esc }), /kf-flip/)
  assert.doesNotMatch(weaponBadgeHtml('手雷', { escape: esc, flip: true }), /kf-flip/)
  assert.doesNotMatch(weaponBadgeHtml('C4', { escape: esc, flip: true }), /kf-flip/)
  assert.doesNotMatch(weaponBadgeHtml('蓝圈', { escape: esc, flip: true }), /kf-flip/)
  assert.match(weaponBadgeHtml('AKM', { head: true, escape: esc, flip: true }), /kf-head"/)
  assert.doesNotMatch(weaponBadgeHtml('AKM', { head: true, escape: esc, flip: true }), /kf-flip" src="\/icons\/kf-headshot/)
})

test('filterPlayerRows filters BR placement, kills, damage, and early deaths accurately', () => {
  const rows = [
    { match: { mode: 'squad' }, player: { rank: 1, kills: 6, damage: 720, time: 1600 } },
    { match: { mode: 'duo' }, player: { rank: 3, kills: 2, damage: 260, time: 1200 } },
    { match: { mode: 'squad' }, player: { rank: 9, kills: 0, damage: 80, time: 900 } },
    { match: { mode: 'squad' }, player: { rank: 24, kills: 0, damage: 40, time: 95 } },
    { match: { mode: 'tdm' }, player: { rank: 1, kills: 20, damage: 2500, time: 480 } },
    { match: { mode: 'tdm' }, player: { rank: 2, kills: 4, damage: 499, time: 480 } },
  ]
  assert.equal(filterPlayerRows(rows, 'all').length, 6)
  assert.equal(filterPlayerRows(rows, 'win').length, 2)
  assert.equal(filterPlayerRows(rows, 'top3').length, 2)
  assert.equal(filterPlayerRows(rows, 'top10').length, 3)
  assert.equal(filterPlayerRows(rows, 'k5').length, 2)
  assert.equal(filterPlayerRows(rows, 'd500').length, 2)
  assert.equal(filterPlayerRows(rows, 'k0').length, 2)
  assert.equal(filterPlayerRows(rows, 'early').length, 1)
})
