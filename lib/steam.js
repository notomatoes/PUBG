import { ApiError } from './pubg.js'

const CACHE_TTL_MS = 60 * 1000
const REQUEST_TIMEOUT_MS = 4500
let cache = { key: '', at: 0, map: {} }

export function parseSteamInput(raw) {
  const input = String(raw ?? '').trim()
  if (!input) return { type: 'empty' }
  if (/^\d{17}$/.test(input)) return { type: 'id', value: input }
  const profile = input.match(/steamcommunity\.com\/profiles\/(\d{17})/i)
  if (profile) return { type: 'id', value: profile[1] }
  const vanity = input.match(/steamcommunity\.com\/id\/([a-zA-Z0-9_-]{2,64})/i)
  if (vanity) return { type: 'vanity', value: vanity[1] }
  if (/^[a-zA-Z0-9_-]{2,64}$/.test(input)) return { type: 'vanity', value: input }
  throw new ApiError(400, '请输入 17 位 Steam64 ID 或 Steam 个人主页链接')
}

export function summarizePlayer(player) {
  if (!player) return null
  const gameId = player.gameid ? String(player.gameid) : ''
  const game = player.gameextrainfo ? String(player.gameextrainfo) : ''
  const persona = Number(player.personastate || 0)
  let state = 'offline'
  if (gameId === '578080') state = 'pubg'
  else if (gameId || game) state = 'game'
  else if (persona === 1 || persona === 5 || persona === 6) state = 'online'
  else if (persona === 2 || persona === 3 || persona === 4) state = 'away'
  return {
    bound: true,
    state,
    game: state === 'pubg' ? 'PUBG' : game,
    lastLogoff: player.lastlogoff ? Number(player.lastlogoff) * 1000 : null,
  }
}

export async function normalizeSteamId(raw, apiKey = process.env.STEAM_API_KEY) {
  const parsed = parseSteamInput(raw)
  if (parsed.type === 'empty') return ''
  if (parsed.type === 'id') return parsed.value
  if (!apiKey) throw new ApiError(503, '未配置 STEAM_API_KEY，暂时只能填写 17 位 Steam64 ID')
  const url =
    'https://api.steampowered.com/ISteamUser/ResolveVanityURL/v1/?key=' +
    encodeURIComponent(apiKey) +
    '&vanityurl=' +
    encodeURIComponent(parsed.value)
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
  if (!response.ok) throw new ApiError(502, 'Steam 接口暂时不可用，请稍后重试')
  const data = await response.json()
  const resolved = data?.response
  if (resolved?.success !== 1 || !/^\d{17}$/.test(resolved.steamid || '')) {
    throw new ApiError(404, '未找到对应的 Steam 用户，请检查主页链接或自定义 URL')
  }
  return resolved.steamid
}

export async function fetchSteamStatuses(steamIds, apiKey = process.env.STEAM_API_KEY, force = false) {
  const ids = [...new Set(steamIds.filter((id) => /^\d{17}$/.test(id || '')))].sort()
  if (!apiKey || !ids.length) return {}
  const cacheKey = ids.join(',')
  if (!force && cache.key === cacheKey && Date.now() - cache.at < CACHE_TTL_MS) return cache.map
  const map = {}
  try {
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100).join(',')
      const url =
        'https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?key=' +
        encodeURIComponent(apiKey) +
        '&steamids=' +
        encodeURIComponent(chunk)
      const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) })
      if (!response.ok) throw new Error('Steam status ' + response.status)
      const data = await response.json()
      for (const player of data?.response?.players || []) {
        map[player.steamid] = summarizePlayer(player)
      }
    }
    cache = { key: cacheKey, at: Date.now(), map }
  } catch (error) {
    console.warn('Steam status unavailable', error.name)
    return cache.key === cacheKey ? cache.map : {}
  }
  return map
}

export function memberPresence(members, statusMap) {
  return members.map((member) => {
    if (!member.steamId) return null
    return statusMap[member.steamId] || { bound: true, state: 'offline', game: '', lastLogoff: null }
  })
}
