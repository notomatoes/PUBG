import { timingSafeEqual } from 'node:crypto'
import { matchRoster, memberEvents } from '../lib/members.js'
import { ApiError, lookup, sync } from '../lib/pubg.js'
import { archiveTimelines, load, save, replay, fillDeaths, saveTimelines } from '../lib/store.js'

function authorized(header, secret) {
  if (!secret || !header) return false
  const expected = Buffer.from('Bearer ' + secret)
  const actual = Buffer.from(header)
  return expected.length === actual.length && timingSafeEqual(actual, expected)
}

function view(state) {
  return {
    updated: state.updated,
    pending: state.pending,
    pendingLogs: state.pendingLogs,
    season: state.season?.id,
    members: state.members.map((p) => p.name),
    matches: state.matches.map((m) => ({
      ...m,
      players: matchRoster(m, state.members),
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
    const params = new URL(req.url, 'http://local').searchParams
    const id = params.get('match')
    const sweep = cron && params.get('sweep') === '1'
    if (process.env.VERCEL_ENV === 'preview') {
      if (req.method !== 'GET') throw new ApiError(405, '预览环境仅支持查看战绩')
      return await preview(res, id)
    }
    const { state, etag } = await load()
    if (req.method === 'GET' && id) {
      const match = state.matches.find((m) => m.id === id)
      if (!match) throw new ApiError(404, '没有找到这场对局')
      return res.json(memberEvents(await replay(match), matchRoster(match, state.members)))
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
          state.matches = state.matches.filter((m) =>
            matchRoster(m, state.members).some((player) => player.member != null),
          )
        } else throw new ApiError(400, '未知操作')
      }
      let saved = false
      let addedMatches = []
      let filledIds = new Set()
      if (action === 'remove') {
        await save(state, etag)
        saved = true
      } else {
        const result = await sync(state, added, cron ? 400 : 120)
        addedMatches = result.addedMatches
        const deaths = await fillDeaths(state, deadline)
        filledIds = deaths.filledIds
        if (result.changed || deaths.changed) {
          await save(state, etag)
          saved = true
        }
      }
      if (cron) {
        if (sweep) await archiveTimelines(state.matches, deadline)
        else {
          const unarchived = addedMatches.filter((m) => !filledIds.has(m.id))
          if (unarchived.length) await saveTimelines(unarchived, deadline)
        }
        return res.json({
          matches: state.matches.length,
          added: addedMatches.length,
          saved,
          pending: state.pending,
          pendingLogs: state.pendingLogs,
        })
      }
    }
    return res.json(view(state))
  } catch (error) {
    if (error instanceof ApiError) return res.status(error.status).json({ error: error.message })
    console.error('Squad request failed', error.name, error.cause?.code)
    return res.status(503).json({ error: '数据暂时不可用，请稍后重试' })
  }
}
