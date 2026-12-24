import { timingSafeEqual } from 'node:crypto'
import { ApiError, lookup, sync } from '../lib/pubg.js'
import { archiveTimelines, load, save, replay, fillDeaths } from '../lib/store.js'

function authorized(header, secret) {
  if (!secret || !header) return false
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(header)
  return expected.length === actual.length && timingSafeEqual(actual, expected)
}

function view(state) {
  const members = new Map(state.members.map((p, i) => [p.id, i]))
  return {
    updated: state.updated,
    pending: state.pending,
    pendingLogs: state.pendingLogs,
    season: state.season?.id,
    members: state.members.map((p) => p.name),
    matches: state.matches.map((m) => ({
      ...m,
      players: m.players.map(({ id, ...player }) => ({ ...player, member: members.get(id) })),
    })),
  }
}

// Preview deployments can read the public scoreboard without production credentials.
async function preview(res, id) {
  const url = new URL('https://pubg.huopijiu.com/api/sync')
  if (id) url.searchParams.set('match', id)
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
  const result = await response.json()
  if (!id && response.ok) result.readOnly = true
  return res.status(response.status).json(result)
}

export default async function handler(req, res) {
  const deadline = Date.now() + 85000
  res.setHeader('Cache-Control', 'no-store')
  try {
    const cron = authorized(req.headers.authorization, process.env.CRON_SECRET)
    if (!['GET', 'POST'].includes(req.method)) throw new ApiError(405, '请求方式错误')
    const id = new URL(req.url, 'http://local').searchParams.get('match')
    if (process.env.VERCEL_ENV === 'preview') {
      if (req.method !== 'GET') throw new ApiError(405, '预览环境仅支持查看战绩')
      return await preview(res, id)
    }
    const { state, etag } = await load()
    if (req.method === 'GET' && id) {
      const match = state.matches.find((m) => m.id === id)
      if (!match) throw new ApiError(404, '没有找到这场对局')
      return res.json(await replay(match))
    }
    if (req.method === 'POST' || cron) {
      const { action, name } = cron ? { action: 'sync' } : req.body || {}
      let added
      if (action === 'sync') {
        if (!cron && state.updated > Date.now() - (state.pending || state.pendingLogs ? 30000 : 300000))
          return res.json(view(state))
      } else {
        if (!authorized(req.headers.authorization, process.env.SQUAD_ADMIN))
          throw new ApiError(403, '管理口令不正确')
        if (action === 'add') {
          if (state.members.length >= 30) throw new ApiError(400, '小队成员已满')
          added = await lookup(name)
          if (state.members.some((p) => p.id === added.id)) throw new ApiError(409, '这位玩家已在小队中')
          state.members.push({ id: added.id, name: added.attributes.name })
        } else if (action === 'remove') {
          const position = state.members.findIndex((p) => p.name === name)
          if (position < 1) throw new ApiError(400, '无法移除该成员')
          state.members.splice(position, 1)
          const remaining = new Set(state.members.map((p) => p.id))
          state.matches = state.matches.filter((m) => m.players.some((p) => remaining.has(p.id)))
        } else throw new ApiError(400, '未知操作')
      }
      if (action !== 'remove') {
        await sync(state, added, cron ? 400 : 120)
        await fillDeaths(state, deadline)
      }
      await save(state, etag)
    }
    if (cron) {
      await archiveTimelines(state.matches, deadline)
      return res.json({ matches: state.matches.length, pending: state.pending })
    }
    return res.json(view(state))
  } catch (error) {
    if (error instanceof ApiError) return res.status(error.status).json({ error: error.message })
    console.error('Squad request failed', error.name, error.cause?.code)
    return res.status(503).json({ error: '数据暂时不可用，请稍后重试' })
  }
}
