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
  panzerfaust100m: 'panzerfaust100m',
  panzerfaust: 'panzerfaust100m',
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
  if (/sticky/i.test(lower)) return '/icons/stickygrenade.webp'
  if (/c4/i.test(lower)) return '/icons/c4.webp'
  if (/pan$/i.test(lower)) return '/icons/pan.webp'
  if (/headshot/i.test(lower)) return '/icons/kf-headshot.webp'
  if (/punch|melee|fist/i.test(lower)) return '/icons/kf-punch.webp'
  if (/fall/i.test(lower)) return '/icons/kf-fall.webp'
  return ''
}

export function weaponBadgeHtml(name, { head = false, escape, showName = true } = {}) {
  const icon = weaponIcon(name)
  const label = name ? escape(name) : ''
  const hs = head
    ? '<img class="kf-icon kf-head" src="/icons/kf-headshot.webp" alt="爆头" title="爆头" loading="lazy">'
    : ''
  if (!icon) return label + (hs ? ' ' + hs : '')
  return (
    '<span class="weapon-badge" title="' +
    label +
    '">' +
    '<img class="kf-icon" src="' +
    icon +
    '" alt="' +
    label +
    '" loading="lazy">' +
    hs +
    (showName && label ? '<em>' + label + '</em>' : '') +
    '</span>'
  )
}

const VEHICLE_SVG = {
  car: '<path d="M5 11l2-5h10l2 5M3 16v-4a1 1 0 0 1 1-1h16a1 1 0 0 1 1 1v4H3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><circle cx="7" cy="17" r="2.2" fill="#14161b" stroke="currentColor" stroke-width="1.8"/><circle cx="17" cy="17" r="2.2" fill="#14161b" stroke="currentColor" stroke-width="1.8"/>',
  moto: '<circle cx="6" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="18" cy="17" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6 17l3.5-5H14l4 5M12 12l2-4h3M9 11h2.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  boat: '<path d="M4 15l2-5h12l2 5-3 2H7l-3-2zM9 10V7h4l2 3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M3 19c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>',
  glider: '<path d="M12 3l1.8 6.5L21 12.5v2l-7.2-1.4V17l2.2 1.8V20l-4-1-4 1v-1.2L10.2 17v-3.9L3 14.5v-2l7.2-3z" fill="currentColor"/>',
  bike: '<circle cx="6" cy="16.5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="18" cy="16.5" r="3.2" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M6 16.5l4-7h5l3 7M10 9.5l2 7h6M9 7.5h3M14.5 7.5h2.5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
}

export function vehicleIconKind(name) {
  const s = String(name || '')
  if (/滑翔机|glider/i.test(s)) return 'glider'
  if (/自行车|bicycle/i.test(s)) return 'bike'
  if (/艇|船|boat|aquarail/i.test(s)) return 'boat'
  if (/摩托|小绵羊|三轮|杜卡迪|哈雷|moto|bike|scooter|tuktuk/i.test(s)) return 'moto'
  return 'car'
}

export function vehicleIconSvg(name, className = 'veh-ico') {
  const kind = vehicleIconKind(name)
  return (
    '<svg aria-hidden="true" class="' +
    className +
    '" viewBox="0 0 24 24" data-veh-kind="' +
    kind +
    '">' +
    VEHICLE_SVG[kind] +
    '</svg>'
  )
}
