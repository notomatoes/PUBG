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

export async function fetchTimeline(match) {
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
  return summarize(await log.json(), match)
}
