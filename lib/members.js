// Map primary accounts, permanent alt accounts (aliases), and single-match borrowed accounts to a member.
export function matchRoster(match, members) {
  const indices = new Map(members.map((member, index) => [member.id, index]))
  const accounts = new Set(match.players.map((player) => player.id))
  const links = new Map()
  for (const [index, member] of members.entries()) {
    for (const alias of member.aliases || []) {
      if (!alias?.id || accounts.has(member.id) || indices.has(alias.id)) continue
      links.set(alias.id, index)
    }
    const borrowed = member.matchAccounts?.[match.id]
    if (!borrowed || accounts.has(member.id) || indices.has(borrowed)) continue
    links.set(borrowed, index)
  }
  return match.players.map(({ id, ...player }) => {
    const linked = links.get(id)
    if (linked == null) return { ...player, member: indices.get(id) }
    return { ...player, member: linked, playedAs: player.name, name: members[linked].name }
  })
}

export function memberEvents(events, roster) {
  const names = new Map(roster.filter((p) => p.playedAs).map((p) => [p.playedAs, p.name]))
  if (!names.size) return events
  return events.map((event) => ({
    ...event,
    from: names.get(event.from) ?? event.from,
    to: names.get(event.to) ?? event.to,
  }))
}
