export function summarize(events, match) {
  const roster = new Set(match.players.map((p) => p.id))
  const timeline = []
  const start = events.find((e) => e._T === 'LogMatchStart')?._D || match.date
  for (const event of events) {
    if (event._T !== 'LogPlayerKillV2') continue
    const killer = event.killer || event.finisher
    const victim = event.victim
    if (!roster.has(killer?.accountId) && !roster.has(victim?.accountId)) continue
    const info = event.killerDamageInfo || event.finishDamageInfo
    const weapon = (info?.damageCauserName || info?.damageTypeCategory || '')
      .replace(/^(Weap|Proj|Damage_)/, '')
      .replace(/_C$/, '')
    timeline.push({
      at: Math.max(0, Math.round((Date.parse(event._D) - Date.parse(start)) / 1000)),
      from: killer?.name || '环境',
      to: victim?.name || '未知',
      weapon,
      meters: Math.max(0, Math.round((info?.distance || 0) / 100)),
      head: info?.damageReason === 'HeadShot',
    })
  }
  return timeline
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
