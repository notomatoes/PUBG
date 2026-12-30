import { dpm, modeName, resolveMap } from './stats.js'
import { summarizeAttachments } from './attachments.js'

export const GUN_CATEGORIES = {
  ar: { key: 'ar', label: '突击步枪', short: 'AR' },
  dmr: { key: 'dmr', label: '精确射手', short: 'DMR' },
  sr: { key: 'sr', label: '栓动狙击', short: 'SR' },
  smg: { key: 'smg', label: '冲锋枪', short: 'SMG' },
  lmg: { key: 'lmg', label: '轻机枪', short: 'LMG' },
  sg: { key: 'sg', label: '霰弹枪', short: 'SG' },
  pistol: { key: 'pistol', label: '手枪', short: '手枪' },
  other: { key: 'other', label: '其他', short: '其他' },
}

const CATEGORY_MAP = {
  akm: 'ar', ak47: 'ar', m416: 'ar', hk416: 'ar', aug: 'ar', 'beryl m762': 'ar', berylm762: 'ar',
  m16a4: 'ar', 'scar-l': 'ar', scar: 'ar', groza: 'ar', g36c: 'ar', qbz95: 'ar', qbz: 'ar',
  k2: 'ar', ace32: 'ar', famas: 'ar', famasg2: 'ar', 'mk47 mutant': 'ar', mk47mutant: 'ar', mk47: 'ar',
  slr: 'dmr', fnfal: 'dmr', sks: 'dmr', mini14: 'dmr', mk12: 'dmr', mk14: 'dmr',
  qbu: 'dmr', qbu88: 'dmr', vss: 'dmr', dragunov: 'dmr',
  kar98k: 'sr', m24: 'sr', awm: 'sr', mosin: 'sr', 'mosin nagant': 'sr',
  win94: 'sr', win1894: 'sr', 'lynx amr': 'sr', l6: 'sr',
  'micro uzi': 'smg', uzi: 'smg', ump: 'smg', ump45: 'smg', vector: 'smg',
  'tommy gun': 'smg', thompson: 'smg', bizon: 'smg', bizonpp19: 'smg',
  mp5k: 'smg', mp9: 'smg', p90: 'smg', js9: 'smg',
  m249: 'lmg', dp28: 'lmg', mg3: 'lmg',
  s686: 'sg', berreta686: 'sg', s1897: 'sg', winchester: 'sg',
  s12k: 'sg', saiga12: 'sg', dbs: 'sg', dp12: 'sg', o12: 'sg', origins12: 'sg',
  p18c: 'pistol', g18: 'pistol', p92: 'pistol', m9: 'pistol', p1911: 'pistol', m1911: 'pistol',
  r45: 'pistol', rhino: 'pistol', r1895: 'pistol', nagantm1895: 'pistol',
  skorpion: 'pistol', vz61skorpion: 'pistol', 'sawed-off': 'pistol', sawnoff: 'pistol',
  deagle: 'pistol', deserteagle: 'pistol',
}

export function weaponCategory(name) {
  const key = CATEGORY_MAP[String(name || '').trim().toLowerCase()] || 'other'
  return GUN_CATEGORIES[key]
}

export function detailedWeaponStats(items) {
  const map = new Map()
  const cats = new Map()
  let totalGames = 0
  let shootingGames = 0
  let attGames = 0
  let totalKills = 0
  let totalDamage = 0
  let totalShots = 0
  let totalHits = 0
  let totalHeadHits = 0
  let totalDownedHits = 0

  for (const { match, player, profile } of items) {
    const guns = profile?.guns
    if (!guns || !Object.keys(guns).length) continue
    totalGames++
    const hasShooting = Boolean(profile.hasShooting)
    if (hasShooting) shootingGames++
    if (profile.hasAttachments) attGames++
    const usedCats = new Set()
    for (const [name, g] of Object.entries(guns)) {
      const cat = weaponCategory(name)
      const entry = map.get(name) ?? {
        name,
        category: cat.key,
        categoryLabel: cat.label,
        categoryShort: cat.short,
        games: 0,
        kills: 0,
        damage: 0,
        shots: 0,
        hits: 0,
        headHits: 0,
        downedHits: 0,
        shootingGames: 0,
        attShots: 0,
        attachments: Object.create(null),
        matches: [],
      }
      entry.games++
      entry.kills += g.kills || 0
      entry.damage += g.damage || 0
      totalKills += g.kills || 0
      totalDamage += g.damage || 0
      const tracked = hasShooting && g.shots > 0 && Number.isInteger(g.hits)
      if (tracked) {
        entry.shootingGames++
        entry.shots += g.shots
        entry.hits += g.hits
        totalShots += g.shots
        totalHits += g.hits
        if (Number.isInteger(g.headHits)) {
          entry.headHits += g.headHits
          totalHeadHits += g.headHits
        }
        if (Number.isInteger(g.downedHits)) {
          entry.downedHits += g.downedHits
          totalDownedHits += g.downedHits
        }
      }
      if (profile.hasAttachments && g.shots > 0) entry.attShots += g.shots
      if (g.attachments) {
        for (const [attKey, attCount] of Object.entries(g.attachments)) {
          entry.attachments[attKey] = (entry.attachments[attKey] || 0) + (attCount || 0)
        }
      }
      if (match) {
        entry.matches.push({
          match,
          player,
          kills: g.kills || 0,
          damage: Math.round(g.damage || 0),
          shots: tracked ? g.shots : null,
          hits: tracked ? g.hits : null,
          headHits: tracked && Number.isInteger(g.headHits) ? g.headHits : null,
          downedHits: tracked && Number.isInteger(g.downedHits) ? g.downedHits : null,
        })
      }
      map.set(name, entry)

      const c = cats.get(cat.key) ?? {
        ...cat,
        games: 0,
        kills: 0,
        damage: 0,
        shots: 0,
        hits: 0,
        headHits: 0,
      }
      if (!usedCats.has(cat.key)) {
        c.games++
        usedCats.add(cat.key)
      }
      c.kills += g.kills || 0
      c.damage += g.damage || 0
      if (tracked) {
        c.shots += g.shots
        c.hits += g.hits
        if (Number.isInteger(g.headHits)) c.headHits += g.headHits
      }
      cats.set(cat.key, c)
    }
  }

  const guns = [...map.values()].map((g) => {
    const attSlots = summarizeAttachments(g.attachments)
    return {
      ...g,
      attSlots,
      topLoadout: attSlots.map((s) => s.top),
      damage: Math.round(g.damage),
      usageRate: totalGames ? (g.games * 100) / totalGames : 0,
      avgKills: g.games ? g.kills / g.games : 0,
      avgDamage: g.games ? g.damage / g.games : 0,
      damageShare: totalDamage ? (g.damage * 100) / totalDamage : 0,
      killShare: totalKills ? (g.kills * 100) / totalKills : 0,
      accuracy: g.shots > 0 ? (g.hits * 100) / g.shots : null,
      headRate: g.hits > 0 ? (g.headHits * 100) / g.hits : null,
      downedRate: g.hits > 0 ? (g.downedHits * 100) / g.hits : null,
      dmgPerHit: g.hits > 0 ? g.damage / g.hits : null,
      matches: g.matches.sort((a, b) => b.damage - a.damage || b.kills - a.kills),
    }
  })

  const categories = [...cats.values()]
    .map((c) => ({
      ...c,
      damage: Math.round(c.damage),
      usageRate: totalGames ? (c.games * 100) / totalGames : 0,
      killShare: totalKills ? (c.kills * 100) / totalKills : 0,
      damageShare: totalDamage ? (c.damage * 100) / totalDamage : 0,
      accuracy: c.shots > 0 ? (c.hits * 100) / c.shots : null,
      headRate: c.hits > 0 ? (c.headHits * 100) / c.hits : null,
    }))
    .sort((a, b) => b.damage - a.damage || b.kills - a.kills)

  return {
    totalGames,
    shootingGames,
    attGames,
    totalKills,
    totalDamage: Math.round(totalDamage),
    totalShots,
    totalHits,
    totalHeadHits,
    totalDownedHits,
    accuracy: totalShots > 0 ? (totalHits * 100) / totalShots : null,
    headRate: totalHits > 0 ? (totalHeadHits * 100) / totalHits : null,
    downedRate: totalHits > 0 ? (totalDownedHits * 100) / totalHits : null,
    guns,
    categories,
  }
}

export function deathCategory(death) {
  if (death === 'alive') return 'alive'
  if (death === 'byplayer') return 'byplayer'
  if (death === 'byzone') return 'byzone'
  if (death === 'suicide') return 'suicide'
  if (death === 'logout') return 'logout'
  return 'other'
}

export function habitSummary(rows, profileMap) {
  const count = rows.length
  let brCount = 0
  let tdmCount = 0
  let heals = 0, maxHeals = 0
  let boosts = 0, maxBoosts = 0
  let revives = 0, maxRevives = 0
  let assists = 0, knocks = 0, kills = 0, teamKills = 0
  let roadKills = 0, vehicleDestroys = 0, maxKillStreak = 0, weaponsAcquired = 0, weaponsCount = 0
  let walk = 0, ride = 0, swim = 0
  let time = 0, maxTime = 0, earlyDeaths = 0
  let top3 = 0, top10 = 0, wins = 0
  const deaths = { alive: 0, byplayer: 0, byzone: 0, suicide: 0, logout: 0, other: 0 }
  let healHp = 0, healHpGames = 0
  const healItems = new Map()
  const throwables = new Map()

  for (const { match: m, player: p } of rows) {
    const isBR = m.mode !== 'tdm'
    if (isBR) brCount++
    else tdmCount++
    heals += p.heals || 0
    if ((p.heals || 0) > maxHeals) maxHeals = p.heals || 0
    boosts += p.boosts || 0
    if ((p.boosts || 0) > maxBoosts) maxBoosts = p.boosts || 0
    revives += p.revives || 0
    if ((p.revives || 0) > maxRevives) maxRevives = p.revives || 0
    assists += p.assists || 0
    knocks += p.knocks || 0
    kills += p.kills || 0
    teamKills += p.teamKills || 0
    roadKills += p.roadKills || 0
    vehicleDestroys += p.vehicleDestroys || 0
    if ((p.killStreaks || 0) > maxKillStreak) maxKillStreak = p.killStreaks || 0
    if (Number.isFinite(p.weaponsAcquired)) {
      weaponsAcquired += p.weaponsAcquired
      weaponsCount++
    }
    walk += p.walk || 0
    ride += p.ride || 0
    swim += p.swim || 0
    time += p.time || 0
    if ((p.time || 0) > maxTime) maxTime = p.time || 0
    if (p.rank === 1) wins++
    if (isBR) {
      if (p.rank >= 1 && p.rank <= 3) top3++
      if (p.rank >= 1 && p.rank <= 10) top10++
      if (p.time > 0 && p.time < 180) earlyDeaths++
      deaths[deathCategory(p.death)]++
    }
    const prof = profileMap?.get(m.id)
    if (prof?.healHp > 0) {
      healHp += prof.healHp
      healHpGames++
    }
    if (prof?.healItems) {
      for (const [k, v] of Object.entries(prof.healItems)) healItems.set(k, (healItems.get(k) || 0) + v)
    }
    if (prof?.throwables) {
      for (const [k, v] of Object.entries(prof.throwables)) throwables.set(k, (throwables.get(k) || 0) + v)
    }
  }

  const totalDist = walk + ride + swim
  const d = count || 1
  const brDiv = brCount || 1
  return {
    count,
    brCount,
    tdmCount,
    heals,
    avgHeals: heals / d,
    maxHeals,
    boosts,
    avgBoosts: boosts / d,
    maxBoosts,
    revives,
    avgRevives: revives / d,
    maxRevives,
    assists,
    avgAssists: assists / d,
    knocks,
    avgKnocks: knocks / d,
    knockToKillRate: knocks > 0 ? Math.min(200, (kills * 100) / knocks) : null,
    teamKills,
    roadKills,
    vehicleDestroys,
    maxKillStreak,
    avgWeaponsAcquired: weaponsCount > 0 ? weaponsAcquired / weaponsCount : null,
    walk,
    ride,
    swim,
    totalDist,
    avgWalk: walk / d,
    avgRide: ride / d,
    avgSwim: swim / d,
    avgDist: totalDist / d,
    walkShare: totalDist ? (walk * 100) / totalDist : 0,
    rideShare: totalDist ? (ride * 100) / totalDist : 0,
    swimShare: totalDist ? (swim * 100) / totalDist : 0,
    avgTime: time / d,
    maxTime,
    wins,
    winRate: (wins * 100) / d,
    top3,
    top3Rate: brCount ? (top3 * 100) / brDiv : 0,
    top10,
    top10Rate: brCount ? (top10 * 100) / brDiv : 0,
    earlyDeaths,
    earlyRate: brCount ? (earlyDeaths * 100) / brDiv : 0,
    deaths,
    healHp: Math.round(healHp),
    avgHealHp: healHpGames > 0 ? healHp / healHpGames : null,
    healHpGames,
    healItems: [...healItems.entries()].sort((a, b) => b[1] - a[1]),
    throwables: [...throwables.entries()].sort((a, b) => b[1] - a[1]),
  }
}

export function mapBreakdown(rows, profileMap) {
  const groups = new Map()
  for (const row of rows) {
    const key = row.match.map
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const total = rows.length || 1
  return [...groups.entries()]
    .map(([map, list]) => {
      const info = resolveMap(map)
      const count = list.length
      const div = count || 1
      let wins = 0, top3 = 0, top10 = 0, rankSum = 0
      let kills = 0, deaths = 0, head = 0, damage = 0, time = 0
      let heals = 0, boosts = 0, revives = 0, walk = 0, ride = 0, swim = 0
      const deathCounts = { alive: 0, byplayer: 0, byzone: 0, suicide: 0, logout: 0, other: 0 }
      const gunItems = []
      const vehicleTotals = new Map()
      let trackedCount = 0

      for (const { match: m, player: p } of list) {
        const isBR = m.mode !== 'tdm'
        if (p.rank === 1) wins++
        if (isBR && p.rank >= 1 && p.rank <= 3) top3++
        if (isBR && p.rank >= 1 && p.rank <= 10) top10++
        rankSum += p.rank || 0
        kills += p.kills || 0
        deaths += isBR ? Number(p.death !== 'alive') : (p.deaths ?? NaN)
        head += p.head || 0
        damage += p.damage || 0
        time += p.time || 0
        heals += p.heals || 0
        boosts += p.boosts || 0
        revives += p.revives || 0
        walk += p.walk || 0
        ride += p.ride || 0
        swim += p.swim || 0
        if (isBR) deathCounts[deathCategory(p.death)]++
        const prof = profileMap?.get(m.id)
        if (prof?.tracks?.length) trackedCount++
        if (prof?.guns) gunItems.push({ match: m, player: p, profile: prof })
        if (prof?.vehicles) {
          for (const [name, v] of Object.entries(prof.vehicles)) {
            const cur = vehicleTotals.get(name) ?? { name, drive: 0, ride: 0, trips: 0, drives: 0, maxSpeed: 0 }
            cur.drive += v.drive || 0
            cur.ride += v.ride || 0
            cur.trips += v.trips || 0
            cur.drives += v.drives || 0
            if ((v.maxSpeed || 0) > cur.maxSpeed) cur.maxSpeed = v.maxSpeed
            vehicleTotals.set(name, cur)
          }
        }
      }
      const guns = detailedWeaponStats(gunItems)
      const vehicles = [...vehicleTotals.values()].sort(
        (a, b) => b.drive + b.ride - (a.drive + a.ride) || b.trips - a.trips,
      )
      return {
        map,
        name: info.name,
        en: info.en,
        image: info.image,
        size: info.size,
        count,
        share: (count * 100) / total,
        wins,
        winRate: (wins * 100) / div,
        top3,
        top3Rate: (top3 * 100) / div,
        top10,
        top10Rate: (top10 * 100) / div,
        avgRank: rankSum / div,
        kills,
        deaths,
        kd: deaths === 0 ? kills : kills / deaths,
        avgKills: kills / div,
        damage,
        avgDamage: damage / div,
        dpm: dpm(damage, time),
        headRate: kills > 0 ? (head * 100) / kills : 0,
        avgTime: time / div,
        avgHeals: heals / div,
        avgBoosts: boosts / div,
        avgRevives: revives / div,
        avgWalk: walk / div,
        avgRide: ride / div,
        avgSwim: swim / div,
        trackedCount,
        deathCounts,
        guns,
        vehicles,
        rows: list,
      }
    })
    .sort((a, b) => b.count - a.count || b.wins - a.wins)
}

export function personalBests(rows) {
  if (!rows.length) return []
  const pickBest = (fn) => {
    let best = null
    let val = -Infinity
    for (const row of rows) {
      const next = fn(row)
      if (!Number.isFinite(next) || next <= 0) continue
      if (next > val) {
        val = next
        best = row
      }
    }
    return best ? { value: val, ...best } : null
  }
  const specs = [
    ['kills', '单局最高击杀', '', (r) => r.player.kills],
    ['damage', '单局最高伤害', '', (r) => r.player.damage],
    ['dpm', '单局最高分均', '/分', (r) => (r.player.time >= 60 ? Math.round(dpm(r.player.damage, r.player.time)) : NaN)],
    ['longest', '最远击杀距离', ' m', (r) => r.player.longest],
    ['knocks', '单局最多击倒', '', (r) => r.player.knocks],
    ['time', '最长存活时间', 'time', (r) => r.player.time],
    ['revives', '单局最多救援', '', (r) => r.player.revives],
    ['supply', '单局最多补给', '次', (r) => (r.player.heals || 0) + (r.player.boosts || 0)],
  ]
  return specs
    .map(([key, label, unit, fn]) => {
      const best = pickBest(fn)
      return best ? { key, label, unit, ...best } : null
    })
    .filter(Boolean)
}

export function activeHours(rows) {
  const buckets = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0, wins: 0, damage: 0 }))
  for (const { match: m, player: p } of rows) {
    const beijingHour = new Date(Date.parse(m.date) + 8 * 3600000).getUTCHours()
    const b = buckets[beijingHour]
    b.count++
    if (p.rank === 1) b.wins++
    b.damage += p.damage || 0
  }
  return buckets
}

export function modeBreakdown(rows) {
  const groups = new Map()
  for (const row of rows) {
    const key = row.match.mode
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const total = rows.length || 1
  return [...groups.entries()]
    .map(([mode, list]) => {
      const count = list.length
      const div = count || 1
      const wins = list.filter((r) => r.player.rank === 1).length
      const kills = list.reduce((s, r) => s + (r.player.kills || 0), 0)
      const damage = list.reduce((s, r) => s + (r.player.damage || 0), 0)
      const deaths = list.reduce((s, { match: m, player: p }) => {
        if (m.mode === 'tdm') return s + (p.deaths ?? NaN)
        return s + Number(p.death !== 'alive')
      }, 0)
      return {
        mode,
        label: modeName(mode),
        count,
        share: (count * 100) / total,
        wins,
        winRate: (wins * 100) / div,
        kd: deaths === 0 ? kills : kills / deaths,
        avgKills: kills / div,
        avgDamage: damage / div,
      }
    })
    .sort((a, b) => b.count - a.count)
}

export function frequentTeammates(rows, memberIndex, members) {
  const groups = new Map()
  for (const { match: m, player: me } of rows) {
    for (const p of m.players) {
      if (p.member == null || p.member === memberIndex || p.team !== me.team) continue
      const cur = groups.get(p.member) ?? {
        member: p.member,
        name: members[p.member] || p.name,
        count: 0,
        wins: 0,
        kills: 0,
        deaths: 0,
        damage: 0,
      }
      cur.count++
      if (me.rank === 1) cur.wins++
      cur.kills += me.kills || 0
      cur.deaths += m.mode === 'tdm' ? (me.deaths ?? NaN) : Number(me.death !== 'alive')
      cur.damage += me.damage || 0
      groups.set(p.member, cur)
    }
  }
  return [...groups.values()]
    .map((g) => ({
      ...g,
      winRate: g.count ? (g.wins * 100) / g.count : 0,
      kd: g.deaths === 0 ? g.kills : g.kills / g.deaths,
      avgKills: g.count ? g.kills / g.count : 0,
      avgDamage: g.count ? g.damage / g.count : 0,
    }))
    .sort((a, b) => b.count - a.count || b.winRate - a.winRate)
}

export function recentForm(rows, limit = 16) {
  return rows
    .slice(0, limit)
    .reverse()
    .map(({ match: m, player: p }) => ({
      match: m,
      player: p,
      isBR: m.mode !== 'tdm',
      rank: p.rank,
      kills: p.kills || 0,
      damage: p.damage || 0,
      dpm: dpm(p.damage, p.time),
      isWin: p.rank === 1,
      isTop10: m.mode !== 'tdm' && p.rank >= 1 && p.rank <= 10,
    }))
}

export function playstyleTags({ summary, weapons, habits, vehicles, hours }) {
  const tags = []
  if (summary.count < 3) return tags
  const topCat = weapons?.categories?.[0]
  if (topCat?.killShare >= 50) {
    const labelMap = {
      ar: '步枪主力',
      dmr: '连狙大师',
      sr: '栓狙手',
      smg: '冲锋猛男',
      lmg: '火力压制',
      sg: '贴脸喷子',
    }
    if (labelMap[topCat.key]) {
      tags.push({
        label: labelMap[topCat.key],
        tone: 'gold',
        title: `${topCat.label}贡献了 ${topCat.killShare.toFixed(0)}% 击杀`,
      })
    }
  }
  if (summary.kills >= 10 && summary.head >= 28) {
    tags.push({ label: '爆头达人', tone: 'gold', title: `爆头击杀占比 ${summary.head.toFixed(1)}%` })
  }
  if (weapons?.accuracy >= 22 && weapons?.totalShots >= 200) {
    tags.push({ label: '枪法精准', tone: 'green', title: `整体命中率 ${weapons.accuracy.toFixed(1)}%` })
  }
  if (summary.damage >= 300) {
    tags.push({ label: '火力担当', tone: 'gold', title: `场均伤害 ${Math.round(summary.damage)}` })
  }
  if (habits.avgRevives >= 0.6) {
    tags.push({ label: '战地奶妈', tone: 'green', title: `场均救援队友 ${habits.avgRevives.toFixed(2)} 次` })
  }
  if (habits.avgHeals + habits.avgBoosts >= 6) {
    tags.push({ label: '补给大户', tone: 'blue', title: `场均治疗+能量 ${(habits.avgHeals + habits.avgBoosts).toFixed(1)} 次` })
  }
  if (vehicles?.driveShare >= 65 && vehicles?.totalDist >= 5000) {
    tags.push({ label: '小队老司机', tone: 'blue', title: `载具主驾里程占比 ${vehicles.driveShare.toFixed(0)}%` })
  } else if (vehicles?.totalDist >= 5000 && vehicles?.driveShare <= 25) {
    tags.push({ label: '头等舱乘客', tone: 'blue', title: `乘车占比 ${(100 - vehicles.driveShare).toFixed(0)}%` })
  }
  if (habits.brCount >= 5 && habits.top10Rate >= 55) {
    tags.push({ label: '稳健进圈', tone: 'green', title: `前 10 率 ${habits.top10Rate.toFixed(0)}%` })
  }
  if (habits.brCount >= 5 && habits.earlyRate >= 30) {
    tags.push({ label: '刚枪跳点', tone: 'red', title: `3 分钟内阵亡率 ${habits.earlyRate.toFixed(0)}%` })
  }
  if (hours?.length) {
    const nightGames = hours.filter((h) => h.hour >= 23 || h.hour <= 3).reduce((s, h) => s + h.count, 0)
    if (nightGames / summary.count >= 0.35) {
      tags.push({ label: '夜猫玩家', tone: 'purple', title: `23:00–04:00 场次占比 ${((nightGames * 100) / summary.count).toFixed(0)}%` })
    }
  }
  return tags.slice(0, 6)
}
