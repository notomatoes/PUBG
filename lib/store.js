import { get, list, put, BlobPreconditionFailedError } from '@vercel/blob'
import { gzipSync, gunzipSync } from 'node:zlib'
import { ApiError } from './pubg.js'
import { countDeaths, fetchTimeline } from './replay.js'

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
function combatKey(match) {
  const teams = [...new Set(match.players.map((player) => player.team))].sort()
  return 'events/' + match.id + '-' + (match.type === 'custom' ? 'all' : teams.join('-')) + '.gz'
}

export async function saveTimeline(match, timeline) {
  await put(combatKey(match), gzipSync(JSON.stringify(timeline)), {
    access: 'private',
    allowOverwrite: true,
    contentType: 'application/octet-stream',
  })
}

export async function replay(match) {
  const file = await get(combatKey(match), options)
  if (file) return JSON.parse(gunzipSync(await new Response(file.stream).arrayBuffer()))
  let timeline
  try {
    timeline = await fetchTimeline(match)
  } catch (error) {
    // Older archives only contain eliminations.
    const legacy = await get('logs/' + match.id + '.json', { access: 'private' })
    if (legacy) return new Response(legacy.stream).json()
    throw error
  }
  await saveTimeline(match, timeline)
  return timeline
}

export async function saveTimelines(matches, deadline) {
  const cutoff = Date.now() - 14 * 86400000
  // The archive is newest first. Retrieve the oldest games before they expire.
  const queue = matches.filter((m) => Date.parse(m.date) >= cutoff)
  async function worker() {
    while (queue.length && Date.now() < deadline) {
      const match = queue.pop()
      try {
        await saveTimeline(match, await fetchTimeline(match))
      } catch (error) {
        console.warn('Combat log pending', error.name)
      }
    }
  }
  await Promise.all([worker(), worker()])
}

export async function archiveTimelines(matches, deadline) {
  const cutoff = Date.now() - 14 * 86400000
  const missing = new Map(matches.filter((m) => Date.parse(m.date) >= cutoff).map((m) => [combatKey(m), m]))
  let cursor
  do {
    if (!missing.size || Date.now() >= deadline) return
    const page = await list({ prefix: 'events/', cursor })
    for (const blob of page.blobs) missing.delete(blob.pathname)
    cursor = page.cursor
  } while (cursor)
  await saveTimelines([...missing.values()], deadline)
}

export async function fillDeaths(state, deadline) {
  const targets = state.matches.filter((m) => m.mode === 'tdm' && m.players.some((p) => p.deaths == null))
  targets.sort((a, b) => Number(b.type === 'custom') - Number(a.type === 'custom'))
  const prevPending = state.pendingLogs ?? 0
  state.pendingLogs = targets.length
  let changed = state.pendingLogs !== prevPending
  const filledIds = new Set()
  for (const match of targets.slice(0, 24)) {
    if (Date.now() >= deadline) break
    try {
      const log = await replay(match)
      if (log.length) {
        for (const p of match.players) p.deaths = countDeaths(log, p.name)
        state.pendingLogs--
        filledIds.add(match.id)
        changed = true
      }
    } catch (error) {
      console.warn('Telemetry pending', error.name)
    }
  }
  return { changed, filledIds }
}
