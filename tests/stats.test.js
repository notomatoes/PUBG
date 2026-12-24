import test from 'node:test'
import assert from 'node:assert/strict'
import { filterMatches, playerRows, stats } from '../web/stats.js'
import { parseMatch } from '../lib/pubg.js'
import { summarize } from '../lib/replay.js'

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

test('keep both tracked teams and prioritize custom flag', () => {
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
    { at: 11, from: 'a', to: 'b', weapon: 'AUG', meters: 25, head: true },
  ])
})
