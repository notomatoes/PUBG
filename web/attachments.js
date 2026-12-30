// Canonical weapon attachment metadata and slot rendering helpers.
// Shared between backend telemetry extraction (lib/replay.js) and frontend views.

export const ATTACHMENT_SLOTS = [
  { key: 'sight', label: '瞄具' },
  { key: 'muzzle', label: '枪口' },
  { key: 'grip', label: '握把' },
  { key: 'mag', label: '弹匣' },
  { key: 'stock', label: '枪托' },
  { key: 'side', label: '侧瞄' },
]

const SLOT_INDEX = Object.fromEntries(ATTACHMENT_SLOTS.map((s, i) => [s.key, i]))
const SLOT_LABEL = Object.fromEntries(ATTACHMENT_SLOTS.map((s) => [s.key, s.label]))

// Normalize PUBG Item_Attach_Weapon_* IDs into weapon-class-agnostic canonical keys.
// Large/Medium/Small/SniperRifle variants intentionally collapse so stats stay clean.
const ATTACHMENTS = {
  // Sights (Upper)
  dot: { slot: 'sight', label: '红点', short: '红点' },
  holo: { slot: 'sight', label: '全息', short: '全息' },
  dual4x1x: { slot: 'sight', label: '1x/4x 混合', short: '1x/4x' },
  scope2x: { slot: 'sight', label: '2倍镜', short: '2倍' },
  scope3x: { slot: 'sight', label: '3倍镜', short: '3倍' },
  scope4x: { slot: 'sight', label: '4倍镜', short: '4倍' },
  scope6x: { slot: 'sight', label: '6倍镜', short: '6倍' },
  scope8x: { slot: 'sight', label: '8倍镜', short: '8倍' },
  scope15x: { slot: 'sight', label: '15倍镜', short: '15倍' },
  thermal: { slot: 'sight', label: '热成像', short: '热成像' },

  // Muzzles
  brake: { slot: 'muzzle', label: '制退器', short: '制退' },
  comp: { slot: 'muzzle', label: '补偿器', short: '补偿' },
  flash: { slot: 'muzzle', label: '消焰器', short: '消焰' },
  supp: { slot: 'muzzle', label: '消音器', short: '消音' },
  choke: { slot: 'muzzle', label: '收束器', short: '收束' },
  duckbill: { slot: 'muzzle', label: '鸭嘴枪口', short: '鸭嘴' },

  // Grips / Lower rail
  vert: { slot: 'grip', label: '垂直握把', short: '垂直' },
  half: { slot: 'grip', label: '半截握把', short: '半截' },
  tilted: { slot: 'grip', label: '倾斜握把', short: '倾斜' },
  thumb: { slot: 'grip', label: '拇指握把', short: '拇指' },
  light: { slot: 'grip', label: '轻型握把', short: '轻型' },
  angled: { slot: 'grip', label: '直角握把', short: '直角' },
  laser: { slot: 'grip', label: '激光瞄准', short: '激光' },
  quiver: { slot: 'grip', label: '箭袋', short: '箭袋' },

  // Magazines
  extq: { slot: 'mag', label: '快速扩容', short: '快扩' },
  ext: { slot: 'mag', label: '扩容弹匣', short: '扩容' },
  quick: { slot: 'mag', label: '快速弹匣', short: '快速' },

  // Stocks
  tactstock: { slot: 'stock', label: '战术枪托', short: '战术托' },
  heavystock: { slot: 'stock', label: '重型枪托', short: '重型托' },
  cheekpad: { slot: 'stock', label: '托腮板', short: '托腮板' },
  loops: { slot: 'stock', label: '子弹袋', short: '子弹袋' },
  uzistock: { slot: 'stock', label: 'UZI 枪托', short: 'UZI托' },

  // Side rail
  canted: { slot: 'side', label: '侧瞄', short: '侧瞄' },
}

const ID_PATTERNS = [
  // Sights
  [/^Upper_DotSight/i, 'dot'],
  [/^Upper_Holosight/i, 'holo'],
  [/^Upper_DualOptic_4x1x/i, 'dual4x1x'],
  [/^Upper_Aimpoint/i, 'scope2x'],
  [/^Upper_Scope3x/i, 'scope3x'],
  [/^Upper_ACOG/i, 'scope4x'],
  [/^Upper_Scope6x/i, 'scope6x'],
  [/^Upper_CQBSS/i, 'scope8x'],
  [/^Upper_PM2/i, 'scope15x'],
  [/^Upper_Thermal/i, 'thermal'],

  // Muzzles
  [/^Muzzle_.*MuzzleBrake/i, 'brake'],
  [/^Muzzle_Compensator/i, 'comp'],
  [/^Muzzle_FlashHider/i, 'flash'],
  [/^Muzzle_Suppressor/i, 'supp'],
  [/^Muzzle_Choke/i, 'choke'],
  [/^Muzzle_Duckbill/i, 'duckbill'],

  // Lower / grips
  [/^Lower_Foregrip/i, 'vert'],
  [/^Lower_HalfGrip/i, 'half'],
  [/^Lower_TiltedGrip/i, 'tilted'],
  [/^Lower_ThumbGrip/i, 'thumb'],
  [/^Lower_LightweightForeGrip/i, 'light'],
  [/^Lower_AngledForeGrip/i, 'angled'],
  [/^Lower_LaserPointer/i, 'laser'],
  [/^Lower_.*Crossbow/i, 'quiver'],

  // Magazines
  [/^Magazine_ExtendedQuickDraw/i, 'extq'],
  [/^Magazine_Extended/i, 'ext'],
  [/^Magazine_QuickDraw/i, 'quick'],

  // Stocks
  [/^Stock_AR_Composite/i, 'tactstock'],
  [/^Stock_AR_HeavyStock/i, 'heavystock'],
  [/^Stock_SniperRifle_CheekPad/i, 'cheekpad'],
  [/^Stock_.*BulletLoops/i, 'loops'],
  [/^Stock_UZI/i, 'uzistock'],

  // Side rail
  [/^SideRail_DotSight/i, 'canted'],
]

function inferSlot(raw) {
  if (/^Upper_/i.test(raw)) return 'sight'
  if (/^Muzzle_/i.test(raw)) return 'muzzle'
  if (/^Lower_/i.test(raw)) return 'grip'
  if (/^Magazine_/i.test(raw)) return 'mag'
  if (/^Stock_/i.test(raw)) return 'stock'
  if (/^SideRail_/i.test(raw)) return 'side'
  return 'other'
}

export function normalizeAttachment(itemId) {
  if (!itemId || typeof itemId !== 'string') return ''
  const raw = itemId.replace(/^Item_Attach_Weapon_/, '').replace(/_C$/, '')
  if (!raw) return ''
  const match = ID_PATTERNS.find(([re]) => re.test(raw))
  return match ? match[1] : raw
}

export function attachmentInfo(key) {
  const known = ATTACHMENTS[key]
  if (known) return { key, ...known, slotLabel: SLOT_LABEL[known.slot] }
  const slot = inferSlot(key)
  const clean = key.replace(/^(Upper|Muzzle|Lower|Magazine|Stock|SideRail)_/, '').replace(/_/g, ' ')
  return { key, slot, label: clean, short: clean, slotLabel: SLOT_LABEL[slot] || '配件' }
}

export function sortAttachmentKeys(keys) {
  return [...new Set(keys.filter(Boolean))].sort((a, b) => {
    const ia = SLOT_INDEX[attachmentInfo(a).slot] ?? 99
    const ib = SLOT_INDEX[attachmentInfo(b).slot] ?? 99
    return ia - ib || a.localeCompare(b)
  })
}

export function normalizeAttachments(itemIds) {
  if (!Array.isArray(itemIds) || !itemIds.length) return []
  return sortAttachmentKeys(itemIds.map(normalizeAttachment))
}

// Group per-attachment shot counts into ordered slots for profile aggregation.
export function summarizeAttachments(counts) {
  if (!counts) return []
  const bySlot = new Map()
  for (const [key, rawCount] of Object.entries(counts)) {
    const count = Number(rawCount)
    if (!Number.isFinite(count) || count <= 0) continue
    const info = attachmentInfo(key)
    if (!bySlot.has(info.slot)) bySlot.set(info.slot, [])
    bySlot.get(info.slot).push({ ...info, count })
  }
  return [...bySlot.entries()]
    .sort((a, b) => (SLOT_INDEX[a[0]] ?? 99) - (SLOT_INDEX[b[0]] ?? 99))
    .map(([slot, list]) => {
      const total = list.reduce((sum, item) => sum + item.count, 0)
      const items = list
        .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
        .map((item) => ({ ...item, pct: total ? Math.round((item.count * 100) / total) : 0 }))
      return {
        slot,
        slotLabel: SLOT_LABEL[slot] || '配件',
        total,
        top: items[0],
        items,
      }
    })
}

export function attachmentIcon(key) {
  return ATTACHMENTS[key] ? '/icons/att-' + key + '.webp' : ''
}

export function attachmentChipsHtml(keys, escape, { size = '', showLabel = false, short = false } = {}) {
  const ordered = sortAttachmentKeys(keys)
  if (!ordered.length) return ''
  const cls = size ? 'att-tiles is-' + size : 'att-tiles'
  return `<span class="${cls}">${ordered
    .map((key) => {
      const info = attachmentInfo(key)
      const icon = attachmentIcon(key)
      const tip = `${info.slotLabel} · ${info.label}`
      const text = short ? info.short : info.label
      if (!icon) return `<span class="att-tile is-text" title="${escape(tip)}">${escape(showLabel ? text : info.short)}</span>`
      if (showLabel) {
        return `<span class="att-tile is-labeled" title="${escape(tip)}"><img class="att-icon" src="${icon}" alt="" loading="lazy"><span>${escape(text)}</span></span>`
      }
      return `<span class="att-tile" title="${escape(tip)}"><img class="att-icon" src="${icon}" alt="${escape(info.label)}" loading="lazy"></span>`
    })
    .join('')}</span>`
}
