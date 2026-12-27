import { get, put, BlobPreconditionFailedError } from '@vercel/blob'
import { gzipSync, gunzipSync } from 'node:zlib'
import { ApiError } from './pubg.js'
import { countDeaths, fetchReplay } from './replay.js'

const archive = 'squad-v1.gz'
const options = { access: 'private', useCache: false }

export async function load() {
  const file = await get(archive, options)
  if (!file) return { state: { members: [], matches: [], updated: 0 } }
  const data = await new Response(file.stream).arrayBuffer()
  // GET can return a weak HTTP ETag. Blob conditional writes expect the storage ETag.
  return { state: JSON.parse(gunzipSync(data)), etag: file.blob.etag.replace(/^W\//, '') }
}

export async function save(state, etag) {
  try {
    await put(archive, gzipSync(JSON.stringify(state)), {
      access: 'private',
      contentType: 'application/octet-stream',
      ifMatch: etag,
    })
  } catch (error) {
    if (error instanceof BlobPreconditionFailedError) throw new ApiError(409, '名单已更新，请刷新后再试')
    throw error
  }
}

// Adding a friend from another team expands the set of relevant events.
function replayKey(match) {
  const teams = [...new Set(match.players.map((player) => player.team))].sort()
  return match.id + '-' + (match.type === 'custom' ? 'all' : teams.join('-')) + '.gz'
}

async function readLog(path) {
  const file = await get(path, options)
  if (!file) return null
  return JSON.parse(gunzipSync(await new Response(file.stream).arrayBuffer()))
}

async function saveLog(path, data) {
  await put(path, gzipSync(JSON.stringify(data)), {
    access: 'private',
    allowOverwrite: true,
    contentType: 'application/octet-stream',
  })
}

// Keep the analytics index out of the scoreboard and only load it on the profile page.
const profilePath = 'profiles-v1.gz'
export async function readProfiles() {
  return (await readLog(profilePath)) ?? {}
}

async function mergeProfiles(updates) {
  if (!Object.keys(updates).length) return
  for (let attempt = 0; ; attempt++) {
    const file = await get(profilePath, options)
    const index = file ? JSON.parse(gunzipSync(await new Response(file.stream).arrayBuffer())) : {}
    for (const [id, profiles] of Object.entries(updates)) {
      index[id] = { ...index[id], ...profiles }
    }
    try {
      await put(profilePath, gzipSync(JSON.stringify(index)), {
        access: 'private',
        contentType: 'application/octet-stream',
        ifMatch: file?.blob.etag.replace(/^W\//, ''),
      })
      return
    } catch (error) {
      if (!(error instanceof BlobPreconditionFailedError) || attempt >= 3) throw error
    }
  }
}

async function downloadReplay(match) {
  const result = await fetchReplay(match)
  const key = replayKey(match)
  const writes = [saveLog('combat/' + key, result.timeline)]
  if (result.routes) writes.push(saveLog('routes/' + key, result.routes))
  const results = await Promise.allSettled(writes)
  const failed = results.find((write) => write.status === 'rejected')
  if (failed) console.warn('Replay archive pending', failed.reason?.name)
  return { result, archived: !failed }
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
    // A cache write failure must not hide a replay we already downloaded.
    try {
      await mergeProfiles({ [match.id]: result.profiles })
    } catch (error) {
      console.warn('Profile archive pending', error.name)
    }
  }
  return result
}

export async function routes(match) {
  const cached = await readLog('routes/' + replayKey(match))
  return cached ?? (await download(match)).routes
}

export async function replay(match) {
  const key = replayKey(match)
  const cached = (await readLog('combat/' + key)) ?? (await readLog('events/' + key))
  if (cached) return cached
  let timeline
  try {
    timeline = (await download(match)).timeline
  } catch (error) {
    // Older archives only contain eliminations.
    const legacy = await get('logs/' + match.id + '.json', { access: 'private' })
    if (legacy) return new Response(legacy.stream).json()
    throw error
  }
  return timeline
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
        console.warn('Combat log pending', error.name)
      }
    }
  }
  await Promise.all([worker(), worker()])
  try {
    await mergeProfiles(updates)
  } catch (error) {
    console.warn('Profile batch pending', error.name)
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
      console.warn('Telemetry pending', error.name)
    }
  }
  return changed
}
