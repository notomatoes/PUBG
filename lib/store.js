import { get, put, BlobPreconditionFailedError } from '@vercel/blob'
import { gzipSync, gunzipSync } from 'node:zlib'
import { ApiError } from './pubg.js'
import { fetchTimeline } from './replay.js'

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

export async function replay(match) {
  const key = 'logs/' + match.id + '.json'
  const file = await get(key, { access: 'private' })
  if (file) return new Response(file.stream).json()
  const timeline = await fetchTimeline(match)
  await put(key, JSON.stringify(timeline), {
    access: 'private',
    allowOverwrite: true,
    contentType: 'application/json',
  })
  return timeline
}

export async function fillDeaths(state, deadline) {
  const targets = state.matches.filter((m) => m.mode === 'tdm' && m.players.some((p) => p.deaths == null))
  targets.sort((a, b) => Number(b.type === 'custom') - Number(a.type === 'custom'))
  state.pendingLogs = targets.length
  for (const match of targets.slice(0, 24)) {
    if (Date.now() >= deadline) break
    try {
      const log = await replay(match)
      if (log.length) {
        for (const p of match.players) p.deaths = log.filter((e) => e.to === p.name).length
        state.pendingLogs--
      }
    } catch (error) {
      console.warn('Telemetry pending', error.name)
    }
  }
}
