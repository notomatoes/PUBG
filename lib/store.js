import { gzipSync, gunzipSync } from 'node:zlib'
import { ApiError } from './pubg.js'
import { getObject, putObject, PreconditionFailedError } from './r2.js'
import { countDeaths, fetchReplay } from './replay.js'

const archive = 'squad-v1.gz'
const profilePath = 'profiles-v1.gz'

function pack(value) {
  return gzipSync(JSON.stringify(value))
}

function unpack(buffer) {
  return JSON.parse(gunzipSync(buffer))
}

export async function load() {
  const file = await getObject(archive)
  if (!file) return { state: { members: [], matches: [], updated: 0 } }
  return { state: unpack(file.body), etag: file.etag }
}

export async function save(state, etag) {
  try {
    const condition = etag ? { ifMatch: etag } : { ifNoneMatch: '*' }
    await putObject(archive, pack(state), condition)
  } catch (error) {
    if (error instanceof PreconditionFailedError) throw new ApiError(409, '名单已更新，请刷新后再试')
    throw error
  }
}

// Adding a friend from another team expands the set of relevant events.
function replayKey(match) {
  const teams = [...new Set(match.players.map((player) => player.team))].sort()
  return 'replays/' + match.id + '-' + (match.type === 'custom' ? 'all' : teams.join('-')) + '.gz'
}

export async function readProfiles() {
  const file = await getObject(profilePath)
  return file ? unpack(file.body) : {}
}

export function needsShooting(match, profiles) {
  return (
    Date.parse(match.date) >= Date.now() - 14 * 86400000 &&
    match.players.some(
      (p) => p.id && (profiles?.[p.id]?.hasShooting == null || profiles?.[p.id]?.hasAttachments == null),
    )
  )
}

export async function matchDetails(match) {
  const file = await getObject(replayKey(match))
  if (!file) return download(match)
  const cached = unpack(file.body)
  const fresh = cached.profiles && !needsShooting(match, cached.profiles) && cached.flight !== undefined
  if (fresh) return cached
  // Refresh both the timeline and the gun summaries together on the first visit.
  if (Date.parse(match.date) >= Date.now() - 14 * 86400000) {
    try {
      return await download(match)
    } catch (error) {
      console.warn('Shooting details unavailable', error.message)
    }
  }
  if (cached.profiles) return cached
  try {
    cached.profiles = (await readProfiles())[match.id]
  } catch (error) {
    console.warn('Legacy profile unavailable', error.message)
  }
  return cached
}

async function mergeProfiles(updates) {
  if (!Object.keys(updates).length) return
  for (let attempt = 0; ; attempt++) {
    const file = await getObject(profilePath)
    const index = file ? unpack(file.body) : {}
    for (const [id, profiles] of Object.entries(updates)) {
      index[id] = { ...index[id], ...profiles }
    }
    try {
      const condition = file ? { ifMatch: file.etag } : { ifNoneMatch: '*' }
      await putObject(profilePath, pack(index), condition)
      return
    } catch (error) {
      if (!(error instanceof PreconditionFailedError) || attempt >= 3) throw error
    }
  }
}

async function downloadReplay(match) {
  const result = await fetchReplay(match)
  const profiles = Object.fromEntries(Object.entries(result.profiles).map(([id, profile]) => [
    id,
    {
      guns: profile.guns,
      hasShooting: profile.hasShooting,
      hasAttachments: profile.hasAttachments,
      vehicles: profile.vehicles,
    },
  ]))
  let archived = true
  try {
    await putObject(replayKey(match), pack({ timeline: result.timeline, routes: result.routes, flight: result.flight, profiles }))
  } catch (error) {
    archived = false
    console.warn('Replay archive pending', error.message)
  }
  return { result, archived }
}

// Detail requests for events and routes can arrive together on a cold cache.
const pending = new Map()
async function download(match, updates) {
  const key = replayKey(match)
  if (!pending.has(key)) pending.set(key, downloadReplay(match).finally(() => pending.delete(key)))
  const { result, archived } = await pending.get(key)
  if (updates) {
    if (archived) updates[match.id] = result.profiles
  } else {
    try {
      await mergeProfiles({ [match.id]: result.profiles })
    } catch (error) {
      console.warn('Profile archive pending', error.message)
    }
  }
  return result
}

async function loadReplay(match) {
  const file = await getObject(replayKey(match))
  if (file) {
    const cached = unpack(file.body)
    if (cached.flight !== undefined || Date.parse(match.date) < Date.now() - 14 * 86400000) return cached
    try {
      return await download(match)
    } catch (error) {
      console.warn('Flight path unavailable', error.message)
      return cached
    }
  }
  const result = await download(match)
  return { timeline: result.timeline, routes: result.routes, flight: result.flight }
}

export async function routes(match) {
  const data = await loadReplay(match)
  return { routes: data.routes, flight: data.flight ?? null }
}

export async function replay(match) {
  return (await loadReplay(match)).timeline
}

export async function saveTimelines(matches, deadline) {
  const updates = {}
  const cutoff = Date.now() - 14 * 86400000
  // The archive is newest first. Retrieve the oldest games before they expire.
  const eligible = matches.filter((m) => Date.parse(m.date) >= cutoff)
  const queue = [...eligible]
  async function worker() {
    while (queue.length && Date.now() < deadline) {
      const match = queue.pop()
      try {
        await download(match, updates)
      } catch (error) {
        console.warn('Combat log pending', error.message)
      }
    }
  }
  await Promise.all([worker(), worker()])
  try {
    await mergeProfiles(updates)
  } catch (error) {
    console.warn('Profile batch pending', error.message)
    return eligible.map((m) => m.id)
  }
  return eligible.filter((m) => !updates[m.id]).map((m) => m.id)
}

export async function fillDeaths(state, deadline) {
  const targets = state.matches.filter((m) => m.mode === 'tdm' && m.players.some((p) => p.deaths == null))
  targets.sort((a, b) => Number(b.type === 'custom') - Number(a.type === 'custom'))
  const prevPending = state.pendingLogs ?? 0
  state.pendingLogs = targets.length
  let changed = state.pendingLogs !== prevPending
  for (const match of targets.slice(0, 24)) {
    if (Date.now() >= deadline) break
    try {
      const log = await replay(match)
      if (log.length) {
        for (const p of match.players) p.deaths = countDeaths(log, p.name)
        state.pendingLogs--
        changed = true
      }
    } catch (error) {
      console.warn('Telemetry pending', error.message)
    }
  }
  return changed
}
