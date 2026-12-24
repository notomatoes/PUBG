import test from 'node:test'
import assert from 'node:assert/strict'
import { combatStats, dateRange, dpm, filterEvents, filterMatches, playerRows, stats } from '../web/stats.js'
import { parseMatch } from '../lib/pubg.js'
import { summarize, countDeaths } from '../lib/replay.js'
import { matchRoster, memberEvents } from '../lib/members.js'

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
