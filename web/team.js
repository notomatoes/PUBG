import { customMaps, pickRandomMap, splitGroups, stats, filterMatches } from './stats.js'

const STORAGE_KEY = 'pubg-squad-team'
const DEFAULT_POOL = customMaps.filter((m) => m.pool === 'tdm' || m.pool === 'small').map((m) => m.id)
const DEFAULT_MAP = 'Boardwalk_Main'
const TEAM_COLORS = ['#ffbc27', '#80bde9', '#7ddab3', '#ff957f', '#c5a3ff', '#f59e0b']

const icons = {
  dice: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1"/><circle cx="15.5" cy="8.5" r="1"/><circle cx="8.5" cy="15.5" r="1"/><circle cx="15.5" cy="15.5" r="1"/><circle cx="12" cy="12" r="1"/></svg>',
  map: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3zM9 3v15M15 6v15"/></svg>',
  copy: '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  plus: '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  close:
    '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  spark:
    '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/></svg>',
  balance:
    '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18M5 8h14M6 8l-3 7h6zM18 8l-3 7h6zM9 21h6"/></svg>',
  sliders:
    '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>',
  down: '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>',
}

const escape = (value) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')

function loadState() {
  const defaults = {
    selectedMembers: null,
    guests: [],
    selectedGuests: [],
    mapPool: DEFAULT_POOL,
    currentMap: DEFAULT_MAP,
    rolledMap: false,
    splitMode: 'teams',
    splitValue: 2,
    balance: false,
    groups: [],
    mapEdits: {},
    extraMaps: [],
    configOpen: false,
  }
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return {
      selectedMembers: Array.isArray(saved.selectedMembers) ? saved.selectedMembers : null,
      guests: Array.isArray(saved.guests) ? saved.guests.filter((n) => typeof n === 'string' && n.trim()) : [],
      selectedGuests: Array.isArray(saved.selectedGuests) ? saved.selectedGuests : [],
      mapPool: Array.isArray(saved.mapPool) ? saved.mapPool : defaults.mapPool,
      currentMap: typeof saved.currentMap === 'string' && saved.currentMap ? saved.currentMap : DEFAULT_MAP,
      rolledMap: Boolean(saved.rolledMap),
      splitMode: saved.splitMode === 'size' ? 'size' : 'teams',
      splitValue: Math.max(1, Math.min(30, Number(saved.splitValue) || 2)),
      balance: Boolean(saved.balance),
      groups: Array.isArray(saved.groups) ? saved.groups : [],
      mapEdits: saved.mapEdits && typeof saved.mapEdits === 'object' ? saved.mapEdits : {},
      extraMaps: Array.isArray(saved.extraMaps) ? saved.extraMaps : [],
      configOpen: Boolean(saved.configOpen),
    }
  } catch {
    return defaults
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch {
    // Ignore storage quota / privacy mode errors.
  }
}

function parseGuestNames(raw) {
  return [...new Set(raw.split(/[\s,，、;；]+/).map((s) => s.trim()).filter(Boolean))].map((s) =>
    s.slice(0, 24),
  )
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

export function createTeamView({ toast }) {
  const state = loadState()
  let root = null
  let squadData = null
  let ratings = new Map()
  let apiExtraIds = []
  let rolling = false
  let rollTimer = null
  let previewOverride = null
  let justPicked = false
  let editingMapId = null
  let memberIds = new Map()

  function catalogMaps() {
    const base = customMaps.map((m) => {
      const edit = state.mapEdits[m.id]
      return edit ? { ...m, ...edit } : m
    })
    const seen = new Set(base.map((m) => m.id))
    seen.add('Erangel_Main')
    seen.add('Range_Main')
    const discovered = apiExtraIds
      .filter((id) => !seen.has(id))
      .map((id) => {
        seen.add(id)
        const baseItem = {
          id,
          name: id.replace('_Main', ''),
          en: id.replace('_Main', ''),
          size: '自定义',
          pool: 'tdm',
          image: '',
        }
        return state.mapEdits[id] ? { ...baseItem, ...state.mapEdits[id] } : baseItem
      })
    const extras = state.extraMaps
      .filter((m) => m && m.id && !seen.has(m.id))
      .map((m) => ({
        id: m.id,
        name: m.name || m.id,
        en: m.en || '',
        size: m.size || 'TDM',
        pool: m.pool || 'tdm',
        image: '',
        custom: true,
      }))
    return [...base, ...discovered, ...extras]
  }

  function findMap(id) {
    const list = catalogMaps()
    return list.find((m) => m.id === id) || list[0]
  }

  function presetIds(preset) {
    const list = catalogMaps()
    if (preset === 'all') return list.map((m) => m.id)
    if (preset === 'none') return []
    if (preset === 'fpp-small') return list.filter((m) => m.pool === 'tdm' || m.pool === 'small').map((m) => m.id)
    return list.filter((m) => m.pool === preset).map((m) => m.id)
  }

  function sameIds(a, b) {
    return a.length === b.length && a.every((id) => b.includes(id))
  }

  function computeRatings(data) {
    const map = new Map()
    if (!data?.members?.length || !data?.matches?.length) return map
    const customMatches = filterMatches(data.matches, { type: 'custom', period: 'all' })
    if (!customMatches.length) return map
    data.members.forEach((name, i) => {
      const row = stats(customMatches, i)
      if (row.count) map.set(name, Math.round(row.damage))
    })
    return map
  }

  function syncData(data) {
    squadData = data
    ratings = computeRatings(data)
    apiExtraIds = [...new Set((data?.matches || []).map((m) => m.map).filter(Boolean))]
    const validIds = new Set(catalogMaps().map((m) => m.id))
    state.mapPool = state.mapPool.filter((id) => validIds.has(id))
    if (!validIds.has(state.currentMap)) state.currentMap = DEFAULT_MAP
    if (data?.members?.length && state.selectedMembers === null) {
      state.selectedMembers = [...data.members]
      saveState(state)
    } else if (data?.members?.length && Array.isArray(state.selectedMembers)) {
      const existing = new Set(data.members)
      state.selectedMembers = state.selectedMembers.filter((name) => existing.has(name))
    }
    if (state.groups.length && data?.members?.length) {
      state.groups = state.groups.map((group) =>
        group.map((p) => (p.guest ? p : { ...p, rating: ratings.get(p.name) ?? null })),
      )
    }
  }

  function existingMembers() {
    return squadData?.members || []
  }

  function selectedRoster() {
    const list = []
    const existing = existingMembers()
    const pickedMembers = new Set(state.selectedMembers || [])
    existing.forEach((name, i) => {
      if (pickedMembers.has(name)) {
        list.push({
          key: 'm:' + name,
          name,
          memberIndex: i,
          guest: false,
          rating: ratings.get(name) ?? null,
        })
      }
    })
    const pickedGuests = new Set(state.selectedGuests)
    state.guests.forEach((name) => {
      if (pickedGuests.has(name)) {
        list.push({
          key: 'g:' + name,
          name,
          memberIndex: null,
          guest: true,
          rating: null,
        })
      }
    })
    return list
  }

  function transitionId(key) {
    if (!memberIds.has(key)) memberIds.set(key, memberIds.size)
    return 'team-p-' + memberIds.get(key)
  }

  function activeMap() {
    return findMap(previewOverride || state.currentMap)
  }

  function previewMediaMarkup(info, large = false) {
    if (info.image) {
      return (
        '<img' +
        (large ? ' id="team-map-img"' : '') +
        ' src="' +
        escape(info.image) +
        '" alt="' +
        escape(large ? info.name + ' 地图预览' : '') +
        '" />'
      )
    }
    return (
      '<div class="map-placeholder' +
      (large ? ' large' : '') +
      '"' +
      (large ? ' id="team-map-img"' : '') +
      '>' +
      '<strong>' +
      escape(info.name) +
      '</strong>' +
      '<span>' +
      escape((info.en || info.id).toUpperCase()) +
      '</span>' +
      (large ? '<small>官方 api-assets 暂无该图底图</small>' : '') +
      '</div>'
    )
  }

  function teamsResultMarkup() {
    if (!state.groups.length) {
      return '<p class="empty team-empty">点击上方「开始随机分组」或「抽图 + 分组」即可生成队伍。</p>'
    }
    return state.groups
      .map((group, idx) => {
        const accent = TEAM_COLORS[idx % TEAM_COLORS.length]
        const rated = group.filter((p) => p.rating != null)
        const avgDamage = rated.length
          ? Math.round(rated.reduce((sum, p) => sum + p.rating, 0) / rated.length)
          : null
        const rows = group
          .map((p) => {
            const avatar =
              p.memberIndex != null
                ? '<span aria-hidden="true" class="avatar a' +
                  (p.memberIndex % 4) +
                  ' tone' +
                  p.memberIndex +
                  '"></span>'
                : '<span class="guest-dot" aria-hidden="true">新</span>'
            return (
              '<li class="team-member" style="view-transition-name:' +
              transitionId(p.key) +
              '">' +
              avatar +
              '<span>' +
              escape(p.name) +
              '</span>' +
              (p.rating != null ? '<small>' + p.rating + '</small>' : '') +
              '</li>'
            )
          })
          .join('')
        return (
          '<article class="team-card" style="--team-accent:' +
          accent +
          '">' +
          '<header>' +
          '<strong>第 ' +
          (idx + 1) +
          ' 队</strong>' +
          '<span>' +
          group.length +
          ' 人' +
          (avgDamage != null ? ' · 均伤 ' + avgDamage : '') +
          '</span>' +
          '</header>' +
          '<ul>' +
          rows +
          '</ul>' +
          '</article>'
        )
      })
      .join('')
  }

  function rosterSectionMarkup() {
    const existing = existingMembers()
    const pickedMembers = new Set(state.selectedMembers || [])
    const pickedGuests = new Set(state.selectedGuests)
    const totalCount = existing.length + state.guests.length
    const selectedCount = selectedRoster().length
    const allSelected = totalCount > 0 && selectedCount === totalCount
    const noneSelected = selectedCount === 0

    const memberChips = existing.length
      ? existing
          .map((name, i) => {
            const active = pickedMembers.has(name)
            const rating = ratings.get(name)
            return (
              '<button type="button" class="pick-chip" data-toggle-member="' +
              escape(name) +
              '" aria-pressed="' +
              active +
              '">' +
              '<span aria-hidden="true" class="avatar a' +
              (i % 4) +
              ' tone' +
              i +
              '"></span>' +
              '<span class="chip-name">' +
              escape(name) +
              '</span>' +
              (rating != null ? '<small>' + rating + '</small>' : '') +
              '</button>'
            )
          })
          .join('')
      : '<p class="empty-inline">暂未加载到已有小队成员，可在下方直接添加新人员。</p>'

    const guestChips = state.guests
      .map((name) => {
        const active = pickedGuests.has(name)
        return (
          '<span class="guest-chip' +
          (active ? ' active' : '') +
          '">' +
          '<button type="button" data-toggle-guest="' +
          escape(name) +
          '" aria-pressed="' +
          active +
          '">' +
          '<span class="guest-badge">新</span>' +
          '<span class="chip-name">' +
          escape(name) +
          '</span>' +
          '</button>' +
          '<button type="button" class="guest-del" data-remove-guest="' +
          escape(name) +
          '" aria-label="移除 ' +
          escape(name) +
          '">' +
          icons.close +
          '</button>' +
          '</span>'
        )
      })
      .join('')

    return (
      '<div class="roster-inline">' +
      '<div class="subhead">' +
      '<span>参赛人员（已选 ' +
      selectedCount +
      ' / ' +
      totalCount +
      '）</span>' +
      '<div class="mini-actions">' +
      '<button type="button" class="solid-btn" data-roster-preset="all" aria-pressed="' +
      allSelected +
      '">全选</button>' +
      '<button type="button" class="solid-btn" data-roster-preset="none" aria-pressed="' +
      noneSelected +
      '">清空</button>' +
      '</div>' +
      '</div>' +
      '<div class="chip-grid">' +
      memberChips +
      guestChips +
      '</div>' +
      '<form id="guest-form">' +
      '<input id="guest-input" type="text" placeholder="添加新人员 ID（支持空格、逗号批量粘贴）" autocomplete="off" />' +
      '<button type="submit" class="primary">' +
      icons.plus +
      '添加</button>' +
      '</form>' +
      '</div>'
    )
  }

  function mainStageMarkup() {
    const info = activeMap()
    const roster = selectedRoster()
    const ruleText =
      (state.splitMode === 'teams' ? state.splitValue + ' 队' : '每队 ' + state.splitValue + ' 人') +
      ' · ' +
      (state.balance ? '自定义均伤均衡' : '纯随机')
    const statusLabel = rolling ? '抽取中' : state.rolledMap ? '已随机选中' : '当前预览'

    return (
      '<section class="card unified-stage">' +
      '<div class="action-bar">' +
      '<div class="action-buttons">' +
      '<button type="button" class="primary action-main" id="roll-teams">' +
      icons.dice +
      (state.groups.length ? '重新洗牌' : '开始随机分组') +
      '</button>' +
      '<button type="button" class="solid-action" id="roll-map"' +
      (rolling ? ' disabled' : '') +
      '>' +
      icons.map +
      '随机选地图</button>' +
      '<button type="button" class="solid-action" id="roll-all">' +
      icons.spark +
      '抽图 + 分组</button>' +
      '<button type="button" class="solid-action" id="copy-teams"' +
      (state.groups.length ? '' : ' disabled') +
      '>' +
      icons.copy +
      '复制结果</button>' +
      '</div>' +
      '<div class="status-pills">' +
      '<span class="count-pill">' +
      ruleText +
      '</span>' +
      '<span class="count-pill">已选 ' +
      roster.length +
      ' 人</span>' +
      '<span class="count-pill" id="map-pool-count">池中 ' +
      state.mapPool.length +
      ' 张</span>' +
      '</div>' +
      '</div>' +
      '<div class="unified-body">' +
      '<div class="unified-left">' +
      '<div class="teams-result">' +
      teamsResultMarkup() +
      '</div>' +
      rosterSectionMarkup() +
      '</div>' +
      '<div class="map-preview' +
      (rolling ? ' rolling' : '') +
      (justPicked ? ' just-picked' : '') +
      '">' +
      '<div class="map-preview-frame" id="team-map-frame">' +
      previewMediaMarkup(info, true) +
      '</div>' +
      '<footer class="map-preview-bar">' +
      '<div class="map-title-row">' +
      '<strong id="team-map-name">' +
      escape(info.name) +
      '</strong>' +
      '<span id="team-map-en">' +
      escape((info.en || info.id).toUpperCase()) +
      '</span>' +
      '</div>' +
      '<div class="map-badges">' +
      '<span class="map-mode">FPP 自定义</span>' +
      '<span class="map-size" id="team-map-size">' +
      escape(info.size) +
      '</span>' +
      '<span class="map-status" id="team-map-status">' +
      statusLabel +
      '</span>' +
      '</div>' +
      '</footer>' +
      '</div>' +
      '</div>' +
      '</section>'
    )
  }

  function configDrawerMarkup() {
    const list = catalogMaps()
    const roster = selectedRoster()
    const ratedCount = roster.filter((p) => p.rating != null).length
    const canBalance = ratedCount >= 2
    const balanceOn = state.balance && canBalance
    const presets = state.splitMode === 'teams' ? [2, 3, 4, 5] : [1, 2, 3, 4]
    const poolSet = new Set(state.mapPool)
    const activeId = activeMap().id
    const mapPresets = [
      ['fpp-small', '小图+TDM'],
      ['tdm', '仅 TDM'],
      ['small', '仅小图'],
      ['large', '8×8 大图'],
      ['all', '全选'],
      ['none', '清空'],
    ]
    const summaryText =
      (state.splitMode === 'teams' ? state.splitValue + ' 队' : '每队 ' + state.splitValue + ' 人') +
      ' · ' +
      (balanceOn ? '自定义均伤均衡' : '纯随机') +
      ' · 池中 ' +
      state.mapPool.length +
      ' / ' +
      list.length +
      ' 张'

    const tiles = list
      .map((m) => {
        const active = m.id === activeId
        const inPool = poolSet.has(m.id)
        if (editingMapId === m.id) {
          return (
            '<article class="map-tile editing" data-map-card="' +
            escape(m.id) +
            '">' +
            '<form class="map-edit-form" data-save-map="' +
            escape(m.id) +
            '">' +
            '<input name="name" value="' +
            escape(m.name) +
            '" placeholder="地图显示名称" maxlength="24" required />' +
            '<input name="en" value="' +
            escape(m.en || '') +
            '" placeholder="英文 / ID 备注" maxlength="32" />' +
            '<div class="map-edit-row">' +
            '<input name="size" value="' +
            escape(m.size || '') +
            '" placeholder="尺寸/类型" maxlength="14" />' +
            '<select name="pool" aria-label="分类">' +
            '<option value="tdm"' +
            (m.pool === 'tdm' ? ' selected' : '') +
            '>TDM</option>' +
            '<option value="small"' +
            (m.pool === 'small' ? ' selected' : '') +
            '>小图</option>' +
            '<option value="large"' +
            (m.pool === 'large' ? ' selected' : '') +
            '>大图</option>' +
            '</select>' +
            '</div>' +
            '<div class="map-edit-actions">' +
            '<button type="submit" class="solid-btn" aria-pressed="true">保存</button>' +
            '<button type="button" class="solid-btn" data-cancel-edit>取消</button>' +
            (m.custom
              ? '<button type="button" class="solid-btn danger-btn" data-delete-map="' +
                escape(m.id) +
                '">删除</button>'
              : '') +
            '</div>' +
            '</form>' +
            '</article>'
          )
        }
        return (
          '<article class="map-tile' +
          (active ? ' active' : '') +
          (inPool ? ' in-pool' : '') +
          '" data-map-card="' +
          escape(m.id) +
          '">' +
          '<button type="button" class="map-select" data-select-map="' +
          escape(m.id) +
          '" aria-pressed="' +
          active +
          '" aria-label="预览 ' +
          escape(m.name) +
          '">' +
          previewMediaMarkup(m, false) +
          '</button>' +
          '<footer class="map-tile-bar">' +
          '<span class="map-tile-name"><b>' +
          escape(m.name) +
          '</b><small>' +
          escape(m.size) +
          '</small></span>' +
          '<div class="map-tile-btns">' +
          '<button type="button" class="tile-edit-btn" data-edit-map="' +
          escape(m.id) +
          '" aria-label="编辑 ' +
          escape(m.name) +
          '">改</button>' +
          '<button type="button" class="pool-btn" data-pool-map="' +
          escape(m.id) +
          '" aria-pressed="' +
          inPool +
          '">' +
          (inPool ? '池中' : '加入') +
          '</button>' +
          '</div>' +
          '</footer>' +
          '</article>'
        )
      })
      .join('')

    return (
      '<details class="card config-drawer" id="config-drawer"' +
      (state.configOpen ? ' open' : '') +
      '>' +
      '<summary>' +
      '<span class="drawer-title">' +
      icons.sliders +
      '分组规则与地图信息配置</span>' +
      '<span class="drawer-meta">' +
      '<span class="count-pill">' +
      summaryText +
      '</span>' +
      icons.down +
      '</span>' +
      '</summary>' +
      '<div class="drawer-body">' +
      '<div class="config-block">' +
      '<div class="subhead"><span>分组规则</span><small>均伤仅统计自定义模式对局</small></div>' +
      '<div class="groups-controls">' +
      '<div class="segmented" role="group" aria-label="分组方式">' +
      '<button type="button" class="solid-btn" data-split-mode="teams" aria-pressed="' +
      (state.splitMode === 'teams') +
      '">按队伍数量</button>' +
      '<button type="button" class="solid-btn" data-split-mode="size" aria-pressed="' +
      (state.splitMode === 'size') +
      '">按每队人数</button>' +
      '</div>' +
      '<div class="split-values">' +
      presets
        .map(
          (n) =>
            '<button type="button" class="solid-btn" data-split-value="' +
            n +
            '" aria-pressed="' +
            (state.splitValue === n) +
            '">' +
            (state.splitMode === 'teams' ? n + ' 队' : n + ' 人') +
            '</button>',
        )
        .join('') +
      '<input id="split-custom" type="number" min="1" max="30" value="' +
      state.splitValue +
      '" aria-label="自定义数量" />' +
      '</div>' +
      '<button type="button" class="toggle-btn" id="balance-toggle" aria-pressed="' +
      balanceOn +
      '"' +
      (canBalance ? '' : ' disabled title="需至少 2 名已选成员有自定义对局记录"') +
      '>' +
      icons.balance +
      '按自定义均伤均衡</button>' +
      '</div>' +
      '</div>' +
      '<div class="config-block">' +
      '<div class="subhead">' +
      '<span>地图池与地图信息</span>' +
      '<div class="preset-row" role="group" aria-label="快捷地图池">' +
      mapPresets
        .map(
          ([key, label]) =>
            '<button type="button" class="solid-btn" data-map-preset="' +
            key +
            '" aria-pressed="' +
            sameIds(state.mapPool, presetIds(key)) +
            '">' +
            label +
            '</button>',
        )
        .join('') +
      '<button type="button" class="solid-btn" id="reset-maps">重置默认</button>' +
      '</div>' +
      '</div>' +
      '<form id="add-map-form" class="add-map-form">' +
      '<input id="new-map-name" placeholder="新增自定义地图 / TDM 子图名（如：泰戈 · 宫殿）" maxlength="24" required />' +
      '<input id="new-map-en" placeholder="英文 / ID（可选）" maxlength="32" />' +
      '<input id="new-map-size" placeholder="标签（如：TDM）" value="TDM" maxlength="14" />' +
      '<select id="new-map-pool" aria-label="地图分类">' +
      '<option value="tdm">TDM</option>' +
      '<option value="small">小图</option>' +
      '<option value="large">大图</option>' +
      '</select>' +
      '<button type="submit" class="primary">' +
      icons.plus +
      '新增地图</button>' +
      '</form>' +
      '<div class="map-grid">' +
      tiles +
      '</div>' +
      '<p class="map-hint">官方 API 对局仅返回主地图代号（如艾伦格/泰戈/萨诺），且 api-assets 暂无 Pillar 基地、庄园底图。点击「改」可自定义修改任何地图名称与标签，或直接在上方新增 TDM 子图。</p>' +
      '</div>' +
      '</div>' +
      '</details>'
    )
  }

  function renderDOM() {
    if (!root) return
    root.innerHTML = '<div class="team-page">' + mainStageMarkup() + configDrawerMarkup() + '</div>'
    bindEvents()
  }

  function updateMapPreviewOnly(mapId) {
    if (!root) return
    const info = findMap(mapId)
    const frame = root.querySelector('#team-map-frame')
    const name = root.querySelector('#team-map-name')
    const en = root.querySelector('#team-map-en')
    const size = root.querySelector('#team-map-size')
    const status = root.querySelector('#team-map-status')
    const preview = root.querySelector('.map-preview')
    if (frame) frame.innerHTML = previewMediaMarkup(info, true)
    if (name) name.textContent = info.name
    if (en) en.textContent = (info.en || info.id).toUpperCase()
    if (size) size.textContent = info.size
    if (status) status.textContent = rolling ? '抽取中' : state.rolledMap ? '已随机选中' : '当前预览'
    if (preview) {
      preview.classList.toggle('rolling', rolling)
      preview.classList.toggle('just-picked', justPicked)
    }
    root.querySelectorAll('[data-map-card]').forEach((card) => {
      const active = card.dataset.mapCard === mapId
      card.classList.toggle('active', active)
      card.querySelector('[data-select-map]')?.setAttribute('aria-pressed', active)
    })
  }

  function updateGroupsWithTransition() {
    const apply = () => {
      const result = root?.querySelector('.teams-result')
      if (!result) return renderDOM()
      result.innerHTML = teamsResultMarkup()
      const rollBtn = root?.querySelector('#roll-teams')
      if (rollBtn) rollBtn.innerHTML = icons.dice + (state.groups.length ? '重新洗牌' : '开始随机分组')
      const copyBtn = root?.querySelector('#copy-teams')
      if (copyBtn) copyBtn.disabled = !state.groups.length
    }
    if (document.startViewTransition && !prefersReducedMotion()) {
      document.startViewTransition(apply)
    } else {
      apply()
    }
  }

  function runShuffle(silent = false) {
    const roster = selectedRoster()
    if (roster.length < 2) {
      if (!silent) toast('请先至少选择 2 名参赛人员')
      return false
    }
    const useBalance = state.balance && roster.filter((p) => p.rating != null).length >= 2
    state.groups = splitGroups(roster, {
      mode: state.splitMode,
      value: state.splitValue,
      balance: useBalance,
    })
    saveState(state)
    updateGroupsWithTransition()
    return true
  }

  function runMapRoll(onDone) {
    if (rolling) return
    if (!state.mapPool.length) {
      toast('请先展开配置并在随机池中至少加入 1 张地图')
      return
    }
    const winner = pickRandomMap(state.mapPool, state.currentMap)
    if (state.mapPool.length === 1 || prefersReducedMotion()) {
      state.currentMap = winner
      state.rolledMap = true
      justPicked = true
      saveState(state)
      updateMapPreviewOnly(state.currentMap)
      setTimeout(() => {
        justPicked = false
        updateMapPreviewOnly(state.currentMap)
      }, 900)
      toast('已抽中地图：' + findMap(winner).name)
      onDone?.()
      return
    }
    rolling = true
    justPicked = false
    const rollBtn = root?.querySelector('#roll-map')
    if (rollBtn) rollBtn.disabled = true
    const steps = 11
    let step = 0
    const tick = () => {
      step++
      if (step < steps) {
        const candidate = pickRandomMap(state.mapPool, previewOverride || state.currentMap)
        previewOverride = candidate
        updateMapPreviewOnly(candidate)
        const delay = 55 + Math.round((step / steps) ** 2 * 170)
        rollTimer = setTimeout(tick, delay)
      } else {
        rolling = false
        previewOverride = null
        state.currentMap = winner
        state.rolledMap = true
        justPicked = true
        saveState(state)
        updateMapPreviewOnly(state.currentMap)
        if (rollBtn) rollBtn.disabled = false
        toast('已抽中地图：' + findMap(winner).name)
        setTimeout(() => {
          justPicked = false
          updateMapPreviewOnly(state.currentMap)
        }, 900)
        onDone?.()
      }
    }
    tick()
  }

  async function copyResult() {
    if (!state.groups.length) return
    const info = findMap(state.currentMap)
    const lines = [
      'PUBG FPP 自定义分组 · ' + info.name + ' (' + info.size + ')',
      ...state.groups.map(
        (group, i) => '第 ' + (i + 1) + ' 队（' + group.length + '人）：' + group.map((p) => p.name).join('、'),
      ),
    ]
    try {
      await navigator.clipboard.writeText(lines.join('\n'))
      toast('分组结果已复制，可直接发到群里')
    } catch {
      toast('复制失败，请手动选中文本复制')
    }
  }

  function addGuests(raw) {
    const names = parseGuestNames(raw)
    if (!names.length) return
    const existingSet = new Set(existingMembers())
    const guestSet = new Set(state.guests)
    const pickedMembers = new Set(state.selectedMembers || [])
    const pickedGuests = new Set(state.selectedGuests)
    let added = 0
    for (const name of names) {
      if (existingSet.has(name)) {
        pickedMembers.add(name)
        continue
      }
      if (!guestSet.has(name)) {
        state.guests.push(name)
        guestSet.add(name)
        added++
      }
      pickedGuests.add(name)
    }
    state.selectedMembers = existingMembers().filter((n) => pickedMembers.has(n))
    state.selectedGuests = state.guests.filter((n) => pickedGuests.has(n))
    saveState(state)
    renderDOM()
    root?.querySelector('#guest-input')?.focus()
    if (added) toast('已添加 ' + added + ' 名新人员')
  }

  function bindEvents() {
    if (!root) return
    const drawer = root.querySelector('#config-drawer')
    drawer?.addEventListener('toggle', () => {
      state.configOpen = drawer.open
      saveState(state)
    })
    root.querySelector('#guest-form')?.addEventListener('submit', (e) => {
      e.preventDefault()
      const input = root.querySelector('#guest-input')
      addGuests(input.value)
      input.value = ''
    })
    root.querySelector('#add-map-form')?.addEventListener('submit', (e) => {
      e.preventDefault()
      const name = root.querySelector('#new-map-name').value.trim()
      if (!name) return
      const en = root.querySelector('#new-map-en').value.trim()
      const size = root.querySelector('#new-map-size').value.trim() || 'TDM'
      const pool = root.querySelector('#new-map-pool').value
      const id = 'custom-' + Date.now()
      state.extraMaps.push({ id, name, en, size, pool, custom: true })
      state.mapPool.push(id)
      state.currentMap = id
      state.rolledMap = false
      saveState(state)
      renderDOM()
      toast('已新增地图并加入随机池：' + name)
    })
    root.querySelector('#reset-maps')?.addEventListener('click', () => {
      state.mapEdits = {}
      state.extraMaps = []
      state.mapPool = [...DEFAULT_POOL]
      state.currentMap = DEFAULT_MAP
      editingMapId = null
      saveState(state)
      renderDOM()
      toast('已重置为默认地图信息')
    })
    root.querySelector('#roll-teams')?.addEventListener('click', () => runShuffle())
    root.querySelector('#roll-map')?.addEventListener('click', () => runMapRoll())
    root.querySelector('#roll-all')?.addEventListener('click', () => {
      if (selectedRoster().length < 2) {
        toast('请先至少选择 2 名参赛人员')
        return
      }
      if (!state.mapPool.length) {
        runShuffle()
        return
      }
      runMapRoll(() => runShuffle(true))
    })
    root.querySelector('#copy-teams')?.addEventListener('click', copyResult)
    root.querySelector('#split-custom')?.addEventListener('change', (e) => {
      state.splitValue = Math.max(1, Math.min(30, Math.floor(Number(e.target.value) || 1)))
      saveState(state)
      renderDOM()
    })
    root.querySelector('#balance-toggle')?.addEventListener('click', () => {
      state.balance = !state.balance
      saveState(state)
      renderDOM()
    })
    root.querySelectorAll('[data-split-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const next = btn.dataset.splitMode
        if (next === state.splitMode) return
        state.splitMode = next
        state.splitValue = next === 'teams' ? 2 : 4
        saveState(state)
        renderDOM()
      })
    })
    root.querySelectorAll('[data-split-value]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.splitValue = Number(btn.dataset.splitValue)
        saveState(state)
        renderDOM()
      })
    })
    root.querySelectorAll('[data-roster-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (btn.dataset.rosterPreset === 'all') {
          state.selectedMembers = [...existingMembers()]
          state.selectedGuests = [...state.guests]
        } else {
          state.selectedMembers = []
          state.selectedGuests = []
        }
        saveState(state)
        renderDOM()
      })
    })
    root.querySelectorAll('[data-toggle-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.toggleMember
        const set = new Set(state.selectedMembers || [])
        if (set.has(name)) set.delete(name)
        else set.add(name)
        state.selectedMembers = existingMembers().filter((n) => set.has(n))
        saveState(state)
        renderDOM()
      })
    })
    root.querySelectorAll('[data-toggle-guest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.toggleGuest
        const set = new Set(state.selectedGuests)
        if (set.has(name)) set.delete(name)
        else set.add(name)
        state.selectedGuests = state.guests.filter((n) => set.has(n))
        saveState(state)
        renderDOM()
      })
    })
    root.querySelectorAll('[data-remove-guest]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const name = btn.dataset.removeGuest
        state.guests = state.guests.filter((n) => n !== name)
        state.selectedGuests = state.selectedGuests.filter((n) => n !== name)
        state.groups = state.groups
          .map((g) => g.filter((p) => !(p.guest && p.name === name)))
          .filter((g) => g.length)
        saveState(state)
        renderDOM()
      })
    })
    root.querySelectorAll('[data-map-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.mapPool = presetIds(btn.dataset.mapPreset)
        saveState(state)
        renderDOM()
      })
    })
    root.querySelectorAll('[data-pool-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.poolMap
        const next = new Set(state.mapPool)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        state.mapPool = catalogMaps()
          .map((m) => m.id)
          .filter((mId) => next.has(mId))
        saveState(state)
        renderDOM()
      })
    })
    root.querySelectorAll('[data-select-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (rolling) return
        state.currentMap = btn.dataset.selectMap
        state.rolledMap = false
        saveState(state)
        updateMapPreviewOnly(state.currentMap)
      })
    })
    root.querySelectorAll('[data-edit-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingMapId = btn.dataset.editMap
        renderDOM()
      })
    })
    root.querySelectorAll('[data-cancel-edit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        editingMapId = null
        renderDOM()
      })
    })
    root.querySelectorAll('[data-delete-map]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteMap
        state.extraMaps = state.extraMaps.filter((m) => m.id !== id)
        state.mapPool = state.mapPool.filter((mId) => mId !== id)
        delete state.mapEdits[id]
        if (state.currentMap === id) state.currentMap = DEFAULT_MAP
        editingMapId = null
        saveState(state)
        renderDOM()
        toast('已删除自定义地图')
      })
    })
    root.querySelectorAll('[data-save-map]').forEach((form) => {
      form.addEventListener('submit', (e) => {
        e.preventDefault()
        const id = form.dataset.saveMap
        const fd = new FormData(form)
        const name = String(fd.get('name') || '').trim()
        if (!name) return
        const patch = {
          name,
          en: String(fd.get('en') || '').trim(),
          size: String(fd.get('size') || '').trim() || 'TDM',
          pool: String(fd.get('pool') || 'tdm'),
        }
        const extra = state.extraMaps.find((m) => m.id === id)
        if (extra) Object.assign(extra, patch)
        else state.mapEdits[id] = patch
        editingMapId = null
        saveState(state)
        renderDOM()
        toast('地图信息已更新')
      })
    })
  }

  return {
    mount(container, data) {
      root = container
      if (data) syncData(data)
      renderDOM()
    },
    update(data) {
      if (data) syncData(data)
      if (root) renderDOM()
    },
    unmount() {
      clearTimeout(rollTimer)
      rolling = false
      previewOverride = null
      root = null
    },
  }
}
