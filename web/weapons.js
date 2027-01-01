// Official PUBG killfeed & item silhouette icons in /icons/*.webp (from pubg/api-assets).
const ICON_BY_NAME = {
  // Assault rifles
  akm: 'ak47',
  ak47: 'ak47',
  aug: 'aug',
  m416: 'hk416',
  hk416: 'hk416',
  'beryl m762': 'berylm762',
  berylm762: 'berylm762',
  m16a4: 'm16a4',
  'scar-l': 'scar-l',
  scar: 'scar-l',
  groza: 'groza',
  g36c: 'g36c',
  qbz95: 'qbz95',
  qbz: 'qbz95',
  k2: 'k2',
  ace32: 'ace32',
  famas: 'famasg2',
  famasg2: 'famasg2',
  'mk47 mutant': 'mk47mutant',
  mk47mutant: 'mk47mutant',
  mk47: 'mk47mutant',

  // DMRs & SRs
  slr: 'fnfal',
  fnfal: 'fnfal',
  sks: 'sks',
  mini14: 'mini14',
  mk12: 'mk12',
  mk14: 'mk14',
  qbu: 'qbu88',
  qbu88: 'qbu88',
  vss: 'vss',
  dragunov: 'dragunov',
  kar98k: 'kar98k',
  m24: 'm24',
  awm: 'awm',
  mosin: 'mosin',
  'mosin nagant': 'mosin',
  win94: 'win1894',
  win1894: 'win1894',
  'lynx amr': 'l6',
  l6: 'l6',

  // SMGs & LMGs
  'micro uzi': 'uzi',
  uzi: 'uzi',
  ump: 'ump',
  ump45: 'ump',
  vector: 'vector',
  'tommy gun': 'thompson',
  thompson: 'thompson',
  bizon: 'bizonpp19',
  bizonpp19: 'bizonpp19',
  mp5k: 'mp5k',
  mp9: 'mp9',
  p90: 'p90',
  js9: 'js9',
  m249: 'm249',
  dp28: 'dp28',
  mg3: 'mg3',

  // Shotguns
  s686: 'berreta686',
  berreta686: 'berreta686',
  s1897: 'winchester',
  winchester: 'winchester',
  s12k: 'saiga12',
  saiga12: 'saiga12',
  dbs: 'dp12',
  dp12: 'dp12',
  o12: 'origins12',
  origins12: 'origins12',

  // Handguns
  p18c: 'g18',
  g18: 'g18',
  p92: 'm9',
  m9: 'm9',
  p1911: 'm1911',
  m1911: 'm1911',
  r45: 'rhino',
  rhino: 'rhino',
  r1895: 'nagantm1895',
  nagantm1895: 'nagantm1895',
  skorpion: 'vz61skorpion',
  vz61skorpion: 'vz61skorpion',
  'sawed-off': 'sawnoff',
  sawnoff: 'sawnoff',
  deagle: 'deserteagle',
  deserteagle: 'deserteagle',
  flaregun: 'flaregun',

  // Special & Melee
  crossbow: 'crossbow',
  revo7: 'revo7',
  panzerfaust100m: 'panzerfaust100m',
  panzerfaust: 'panzerfaust100m',
  mortar: 'mortar',
  迫击炮: 'mortar',
  平底锅: 'pan',
  pan: 'pan',
  大砍刀: 'machete',
  machete: 'machete',
  撬棍: 'cowbar',
  cowbar: 'cowbar',
  crowbar: 'cowbar',
  镰刀: 'sickle',
  sickle: 'sickle',

  // Throwables
  手雷: 'grenade',
  破片手榴弹: 'grenade',
  grenade: 'grenade',
  燃烧瓶: 'molotov',
  molotov: 'molotov',
  fireeffectcontroller: 'molotov',
  闪光弹: 'flashbang',
  flashbang: 'flashbang',
  烟雾弹: 'smokebomb',
  smokebomb: 'smokebomb',
  c4: 'c4',
  粘性炸弹: 'stickygrenade',
  stickygrenade: 'stickygrenade',
  蓝圈手雷: 'bluezonegrenade',
  bluezonegrenade: 'bluezonegrenade',
  诱饵手雷: 'decoygrenade',
  decoygrenade: 'decoygrenade',
  尖刺陷阱: 'spiketrap',
  spiketrap: 'spiketrap',

  // Killfeed causes
  轰炸区: 'kf-redzone',
  redzone: 'kf-redzone',
  蓝圈: 'kf-bluezone',
  bluezone: 'kf-bluezone',
  黑圈: 'kf-blackzone',
  blackzone: 'kf-blackzone',
  fall: 'kf-fall',
  摔落: 'kf-fall',
  drown: 'kf-drown',
  溺水: 'kf-drown',
  punch: 'kf-punch',
  拳击: 'kf-punch',
  playermale: 'kf-punch',
  playerfemale: 'kf-punch',
  melee_throw: 'kf-melee-throw',
  train: 'kf-train',
  ferry: 'kf-ferry',
  vehicleexplosion: 'kf-vehicle-explosion',
  vehicle_explosion: 'kf-vehicle-explosion',
  爆炸: 'kf-vehicle-explosion',
  载具爆炸: 'kf-vehicle-explosion',
  载具: 'kf-vehicle',
  vehicle: 'kf-vehicle',
}

export function weaponIcon(name) {
  if (!name) return ''
  const raw = String(name).trim()
  const lower = raw.toLowerCase()
  const exact = ICON_BY_NAME[lower]
  if (exact) return '/icons/' + exact + '.webp'
  if (/grenade/i.test(lower)) return '/icons/grenade.webp'
  if (/molotov|fireeffect/i.test(lower)) return '/icons/molotov.webp'
  if (/flashbang/i.test(lower)) return '/icons/flashbang.webp'
  if (/smoke/i.test(lower)) return '/icons/smokebomb.webp'
  if (/bluezone/i.test(lower)) return '/icons/kf-bluezone.webp'
  if (/redzone/i.test(lower)) return '/icons/kf-redzone.webp'
  if (/blackzone/i.test(lower)) return '/icons/kf-blackzone.webp'
  if (/drown/i.test(lower)) return '/icons/kf-drown.webp'
  if (/groggy|bleed/i.test(lower)) return '/icons/kf-dbno.webp'
  if (/explosion|jerrycan/i.test(lower)) return '/icons/kf-vehicle-explosion.webp'
  if (/^(uaz|dacia|buggy|bp_|boat|pickup|mirado|motorbike|dirtbike|motorglider|brdm|bicycle|van|pony|coupe|blanc|porter|niva|snow|quad|atv|scooter|tuktuk|picobus|pillar|food_truck|vehicle)/i.test(lower)) {
    return '/icons/kf-vehicle.webp'
  }
  if (/panzer/i.test(lower)) return '/icons/panzerfaust100m.webp'
  if (/mortar/i.test(lower)) return '/icons/mortar.webp'
  if (/sticky/i.test(lower)) return '/icons/stickygrenade.webp'
  if (/c4/i.test(lower)) return '/icons/c4.webp'
  if (/pan$/i.test(lower)) return '/icons/pan.webp'
  if (/headshot/i.test(lower)) return '/icons/kf-headshot.webp'
  if (/punch|melee|fist/i.test(lower)) return '/icons/kf-punch.webp'
  if (/fall/i.test(lower)) return '/icons/kf-fall.webp'
  return ''
}

const NON_DIRECTIONAL_ICONS = new Set([
  'grenade',
  'molotov',
  'flashbang',
  'smokebomb',
  'c4',
  'stickygrenade',
  'bluezonegrenade',
  'decoygrenade',
  'spiketrap',
  'pan',
])

function isDirectionalIcon(icon) {
  const name = icon.slice('/icons/'.length, -'.webp'.length)
  return !name.startsWith('kf-') && !NON_DIRECTIONAL_ICONS.has(name)
}

export function weaponLabel(name) {
  if (!name) return ''
  const raw = String(name).trim()
  return /mortar/i.test(raw) ? '迫击炮' : raw
}

export function weaponBadgeHtml(name, { head = false, escape, showName = true, flip = false } = {}) {
  const icon = weaponIcon(name)
  const label = name ? escape(weaponLabel(name)) : ''
  const cls = flip && icon && isDirectionalIcon(icon) ? 'kf-icon kf-flip' : 'kf-icon'
  const hs = head
    ? '<img class="kf-icon kf-head" src="/icons/kf-headshot.webp" alt="爆头" title="爆头" loading="lazy">'
    : ''
  if (!icon) return label + (hs ? ' ' + hs : '')
  return (
    '<span class="weapon-badge" title="' +
    label +
    '">' +
    '<img class="' +
    cls +
    '" src="' +
    icon +
    '" alt="' +
    label +
    '" loading="lazy">' +
    hs +
    (showName && label ? '<em>' + label + '</em>' : '') +
    '</span>'
  )
}

const VEHICLE_ICON_PATTERNS = [
  [/滑翔机|glider/i, 'veh-glider'],
  [/气垫船|airboat/i, 'veh-airboat'],
  [/摩托艇|aquarail/i, 'veh-aquarail'],
  [/冲锋艇|橡皮艇|boat/i, 'veh-boat'],
  [/沙滩车|atv/i, 'veh-atv'],
  [/雪地越野|snowbike/i, 'veh-snowbike'],
  [/雪地摩托|snowmobile/i, 'veh-snowmobile'],
  [/三轮摩托|sidecar/i, 'veh-sidecar'],
  [/越野摩托|特战摩托|dirtbike/i, 'veh-dirtbike'],
  [/小绵羊|scooter/i, 'veh-scooter'],
  [/三轮车|tuktuk/i, 'veh-tuktuk'],
  [/杜卡迪|哈雷|摩托|motorbike/i, 'veh-motorbike'],
  [/自行车|bicycle/i, 'veh-snowbike'],
  [/装甲车|brdm/i, 'veh-brdm'],
  [/罗尼皮卡|rony/i, 'veh-rony'],
  [/porter|货车/i, 'veh-porter'],
  [/皮卡|pickup/i, 'veh-pickup'],
  [/蹦蹦|buggy/i, 'veh-buggy'],
  [/pony/i, 'veh-pony'],
  [/肌肉跑车|mirado|宾利/i, 'veh-mirado'],
  [/双门跑车|coupe|迈凯伦|保时捷|兰博基尼|阿斯顿马丁跑车|911|panamera|chiron|countach|vantage/i, 'veh-couperb'],
  [/达西亚|dacia|经典轿车/i, 'veh-dacia'],
  [/尼瓦|niva/i, 'veh-niva'],
  [/面包车|电动巴士|餐车|van|picobus/i, 'veh-van'],
  [/uaz|吉普|blanc|警车|卡宴|urus|dbx/i, 'veh-uaz'],
]

export function vehicleIcon(name) {
  const s = String(name || '')
  const matched = VEHICLE_ICON_PATTERNS.find(([pattern]) => pattern.test(s))
  return '/icons/' + (matched ? matched[1] : 'veh-dacia') + '.webp'
}
