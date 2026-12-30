import { weaponBadgeHtml } from './weapons.js'
import { attachmentChipsHtml, summarizeAttachments } from './attachments.js'

export function shotTotals(guns) {
  const sum = { shots: 0, hits: 0 }
  for (const gun of guns) {
    if (!Number.isInteger(gun.shots) || !Number.isInteger(gun.hits)) return null
    sum.shots += gun.shots
    sum.hits += gun.hits
  }
  return sum
}

export function accuracy(gun) {
  if (!gun?.shots || gun.hits == null) return null
  return (100 * gun.hits) / gun.shots
}

function shotSummary(gun) {
  if (!gun || gun.hits == null) return '暂无完整射击记录'
  if (!gun.shots) return '未开火'
  return `开火 ${gun.shots} 发 · 命中 ${gun.hits} 发 · <strong>${accuracy(gun).toFixed(1)}%</strong>`
}

function gunRow([name, gun], escape) {
  const rate = accuracy(gun)
  return `<tr><th scope="row">${weaponBadgeHtml(name, { escape })}</th>
    <td>${gun.shots}</td><td>${gun.hits ?? '—'}</td>
    <td class="accent">${rate == null ? '—' : rate.toFixed(1) + '%'}</td>
    <td>${gun.headHits ?? '—'}</td><td>${gun.downedHits ?? '—'}</td>
    <td>${Math.round(gun.damage)}</td></tr>`
}

export function shootingDetails(friends, players, weapon, primary, escape) {
  if (!friends.some((p) => players[p.member]?.guns)) return '本局暂无逐发射击记录'
  const rows = friends.map((friend) => {
    const guns = players[friend.member]?.guns
    const entries = Object.entries(guns || {}).filter(([name]) => !weapon || name === weapon)
    entries.sort((a, b) => b[1].shots - a[1].shots)
    const total = guns && shotTotals(entries.map(([, gun]) => gun))
    const name = `<b>${escape(friend.name)}</b>`
    const summary = `<span>${shotSummary(total)}</span>`
    if (!entries.length) return `<div class="shot-summary">${name}${summary}</div>`
    const open = friends.length === 1 || friend === primary
    const loadouts = entries
      .map(([gunName, gun]) => {
        const slots = summarizeAttachments(gun.attachments)
        if (!slots.length) return ''
        const chips = attachmentChipsHtml(
          slots.map((s) => s.top.key),
          escape,
          { size: 'xs' },
        )
        return `<div class="shot-loadout-row"><b>${escape(gunName)}</b>${chips}</div>`
      })
      .filter(Boolean)
    const loadoutHtml = loadouts.length ? `<div class="shot-loadouts">${loadouts.join('')}</div>` : ''
    return `<details ${open ? 'open' : ''}>
      <summary class="shot-summary">${name}${summary}</summary>
      <div class="scroll"><table aria-label="${escape(friend.name)} 本局射击明细">
        <thead><tr><th>枪械</th><th>开火</th><th>命中</th><th>命中率</th><th>中头</th><th>补枪</th><th>伤害</th></tr></thead>
        <tbody>${entries.map((entry) => gunRow(entry, escape)).join('')}</tbody>
      </table></div>${loadoutHtml}</details>`
  })
  return `<h3>本局射击${weapon ? ' · ' + escape(weapon) : ''}</h3>${rows.join('')}
    <p>每发命中敌人只计一次，含补枪（击中已倒地敌人）。中头按命中头部的发数统计。</p>`
}

// Pick one representative event per encounter, favoring a knock over a delayed kill.
export function duelEvents(events, weapon) {
  const fights = new Map()
  const priority = { damage: 0, kill: 1, knock: 2 }
  for (const row of events) {
    const duel = row.duel
    if (!duel) continue
    if (weapon && !duel.from.weapons.includes(weapon) && !duel.to.weapons.includes(weapon)) continue
    const previous = fights.get(duel.id)
    if (!previous || priority[row.kind] > priority[previous.kind]) fights.set(duel.id, row)
  }
  return [...fights.values()].sort((a, b) => a.duel.start - b.duel.start)
}

export function duelDetails(row, escape, clock) {
  const { duel } = row
  const time = (ms) => clock(Math.floor(ms / 1000)) + '.' + (Math.floor(ms / 100) % 10)
  const side = (name, stats) => {
    const rate = stats.fired ? (100 * stats.hits / stats.fired).toFixed(1) + '%' : '—'
    const weapons = stats.weapons.map(escape).join(' / ') || '未开火'
    return `<tr><th scope="row">${escape(name)}<small>${weapons}</small></th>
      <td>${stats.fired}</td><td>${stats.hits}</td><td>${rate}</td><td>${stats.head}</td><td>${stats.damage}</td></tr>`
  }
  const other = [[row.from, duel.from], [row.to, duel.to]]
    .filter(([, stats]) => stats.other)
    .map(([name, stats]) => `${escape(name)} 有 ${stats.other} 发打中其他玩家。`)
    .join('')
  const loadouts = [
    [row.from, duel.from.attachments],
    [row.to, duel.to.attachments],
  ]
    .flatMap(([name, byWeapon]) =>
      Object.entries(byWeapon || {}).map(([gun, keys]) => {
        if (!keys?.length) return ''
        return `<div class="duel-loadout-row"><span class="duel-loadout-actor"><b>${escape(name)}</b><em>${escape(gun)}</em></span>${attachmentChipsHtml(keys, escape, { size: 'sm', showLabel: true })}</div>`
      }),
    )
    .filter(Boolean)
  const loadoutHtml = loadouts.length ? `<div class="duel-loadouts">${loadouts.join('')}</div>` : ''
  const label = duel.knocked ? '击倒前交火' : '本次交火'
  return `<div class="duel-stats">
    <div class="duel-title"><b>${label}</b><span>估算时段 ${time(duel.start)} – ${time(duel.end)}</span></div>
    <div class="scroll"><table aria-label="双方交火统计">
      <thead><tr><th>玩家 / 枪械</th><th>开火</th><th>命中</th><th>命中率</th><th>中头</th><th>伤害</th></tr></thead>
      <tbody>${side(row.from, duel.from)}${side(row.to, duel.to)}</tbody>
    </table></div>
    ${loadoutHtml}
    <p>${other}开火含时段内全部枪械射击，命中和伤害只算打中对方的部分。打空的子弹无法确认目标。</p>
  </div>`
}
