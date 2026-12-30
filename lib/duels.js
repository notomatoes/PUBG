import { sortAttachmentKeys } from '../web/attachments.js'

// PUBG records the shooter for every shot, but identifies the target only on impact.
const gap = 8000
const margin = 2000

function shotKey(weapon, attackId) {
  return Number.isInteger(attackId) && attackId >= 0 ? weapon + ':' + attackId : null
}

function sideStats(shots, hits, opponent) {
  const weapons = new Set()
  const byWeapon = new Map()
  let fired = 0
  let other = 0
  for (const shot of shots) {
    fired++
    weapons.add(shot.weapon)
    if (shot.attachments?.length) {
      const list = byWeapon.get(shot.weapon) ?? []
      list.push(...shot.attachments)
      byWeapon.set(shot.weapon, list)
    }
    if (shot.targets.size && !shot.targets.has(opponent)) other++
  }
  const rounds = new Set()
  const heads = new Set()
  let damage = 0
  for (const hit of hits) {
    if (hit.to !== opponent) continue
    rounds.add(hit.shot)
    if (hit.row.head) heads.add(hit.shot)
    damage += hit.event.damage
  }
  const result = { fired, hits: rounds.size, head: heads.size, damage: Math.round(damage * 10) / 10, other, weapons: [...weapons] }
  if (byWeapon.size) {
    result.attachments = Object.fromEntries(
      [...byWeapon.entries()].map(([name, keys]) => [name, sortAttachmentKeys(keys)]),
    )
  }
  return result
}

function indexShots(actions) {
  const shots = new Map()
  const incomplete = new Set()
  // Index both sides, including players outside the tracked squad.
  for (const { kind, event, from, weapon, at, attachments } of actions) {
    if (kind !== 'fire' || !from) continue
    const key = shotKey(weapon, event.attackId)
    if (!key) {
      incomplete.add(from)
      continue
    }
    if (!shots.has(from)) shots.set(from, new Map())
    const rounds = shots.get(from)
    if (!rounds.has(key)) {
      const record = { at, weapon, targets: new Set() }
      if (attachments?.length) record.attachments = attachments
      rounds.set(key, record)
    }
  }
  return { shots, incomplete }
}

function groupFights(actions, shots) {
  const boundaries = new Map()
  const active = new Map()
  const knocks = new Map()
  const fights = []

  for (const action of actions) {
    const { kind, at, from, to, event, row, weapon } = action
    if (kind === 'fire' || !to) continue
    const key = shotKey(weapon, event.attackId)
    const shot = shots.get(from)?.get(key)
    const pair = [from, to].sort().join('|')
    if (kind === 'damage') {
      if (shot) {
        shot.targets.add(to)
        if (row && shot.attachments?.length) row.attachments = shot.attachments
      }
      if (!row || event.victim.isDBNO) continue
      let fight = active.get(pair)
      if (!fight || at - fight.last >= gap) {
        const since = Math.max(boundaries.get(from) ?? -1, boundaries.get(to) ?? -1)
        fight = { from, to, since, first: at, hits: [], rows: [] }
        fights.push(fight)
        active.set(pair, fight)
      }
      fight.last = at
      fight.hits.push({ ...action, shot })
      fight.rows.push(action)
      continue
    }

    // A kill can arrive long after the knock, or be finished by a third player.
    const knock = knocks.get(to)
    const current = active.get(pair)
    if (row && shot?.attachments?.length) row.attachments = shot.attachments
    if (row && kind === 'kill' && knock?.from === from && knock.dbno === event.dBNOId) {
      if (!row.attachments && knock.attachments?.length) row.attachments = knock.attachments
      knock.fight.rows.push(action)
    } else if (row && shot && current?.hits.some((hit) => hit.shot === shot)) {
      current.rows.push(action)
      if (kind === 'knock') {
        current.knocked = true
        knocks.set(to, { dbno: event.dBNOId, from, fight: current, attachments: shot.attachments })
      }
    }
    if (kind !== 'knock') knocks.delete(to)
    boundaries.set(to, at)
    for (const [pairKey, fight] of active) {
      if (fight.from !== to && fight.to !== to) continue
      fight.end = at
      active.delete(pairKey)
    }
  }
  return fights
}

export function attachDuels(actions) {
  actions.sort((a, b) => a.at - b.at || Number(a.kind !== 'damage') - Number(b.kind !== 'damage'))
  const { shots, incomplete } = indexShots(actions)
  const fights = groupFights(actions, shots)
  for (const [id, fight] of fights.entries()) {
    const { from, to, first, last, since, hits } = fight
    if (incomplete.has(from) || incomplete.has(to)) continue
    if (hits.some((hit) => !hit.shot || hit.shot.at <= since || hit.shot.at > hit.at)) continue
    const lower = Math.max(since + 1, Math.min(first - margin, ...hits.map((hit) => hit.shot.at)))
    const upper = Math.min(fight.end ?? Infinity, last + margin)
    const inWindow = (player) => Array.from(shots.get(player)?.values() ?? [])
      .filter((shot) => shot.at >= lower && shot.at <= upper)
    const a = inWindow(from)
    const b = inWindow(to)
    const start = Math.min(first, a[0]?.at ?? Infinity, b[0]?.at ?? Infinity)
    const end = Math.max(last, a.at(-1)?.at ?? 0, b.at(-1)?.at ?? 0)
    const left = sideStats(a, hits, to)
    const right = sideStats(b, hits, from)
    for (const action of fight.rows) {
      action.row.duel = {
        id, start, end, knocked: Boolean(fight.knocked),
        from: action.from === from ? left : right,
        to: action.from === from ? right : left,
      }
    }
  }
}
