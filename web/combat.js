import { combatStats, filterEvents } from './stats.js'
import { weaponBadgeHtml, weaponIcon } from './weapons.js'

const labels = { key: '关键事件', kill: '淘汰', knock: '击倒', revive: '救援', damage: '伤害' }
const symbols = { kill: '×', knock: '↓', revive: '+', damage: '•' }
const tones = { kill: '#ff937e', knock: '#81caff', revive: '#82e9b1', damage: '#ffd469' }
const nonWeaponPattern = /^(Player(Male|Female)|None|Uaz|Dacia|Buggy|BP_|Boat|Pickup|Mirado|Motorbike|Dirtbike|Motorglider|BRDM|Bicycle|Van)/i

export function combatView(root, match, player, escape, clock) {
  const friends = match.players.filter((p) => p.member != null).sort((a, b) => a.member - b.member)
  const names = new Set()
  let kind = 'key'
  let weapon = ''
  let showWeapons = false
  let timeline = []
  let visible = []
  let selected = null
  let controls
  const find = (selector) => root.querySelector(selector)

  function line(row) {
    const type = row.kind ?? 'kill'
    const highlight = (name) => (names.size ? names.has(name) : name === player.name)
    const actor = (name) => `<span class="${highlight(name) ? 'accent' : ''}">${escape(name)}</span>`
    const badge = row.weapon ? weaponBadgeHtml(row.weapon, { head: row.head, escape, showName: true }) : ''
    const hasIcon = Boolean(row.weapon && weaponIcon(row.weapon))
    const parts = [
      row.damage && row.damage + ' 伤害',
      !hasIcon && row.head && '爆头',
      row.meters != null && row.meters > 0 && row.meters + ' m',
    ].filter(Boolean)
    const meta = parts.length ? `<span class="fight-meta">${escape(parts.join(' · '))}</span>` : ''
    return `<time>${clock(row.at)}</time><span class="duel">${actor(row.from)}
      <b class="fight-verb" style="color:${tones[type]}">${labels[type]}</b>${actor(row.to)}</span>
      <span class="fight-detail">${badge}${meta}</span>`
  }

  function pins() {
    if (!controls) return
    const { svg } = controls
    const marker = (event, i) => {
      if (!event.point) return ''
      const type = event.kind ?? 'kill'
      return `<g transform="translate(${event.point})"><g data-pin="${i}" class="map-symbol ${selected === event ? 'picked' : ''}">
        <title>${clock(event.at)} · ${labels[type]}</title><circle r="9" fill="${tones[type]}"/>
        <text y="4">${symbols[type]}</text></g></g>`
    }
    const overlay = svg.querySelector('.event-pins')
    overlay.innerHTML = visible.map((event, i) => (event === selected ? '' : marker(event, i))).join('')
    let caption = svg.parentNode.querySelector('.map-caption')
    if (!caption) {
      caption = document.createElement('div')
      caption.className = 'map-caption'
      svg.after(caption)
    }
    caption.hidden = !selected?.point
    if (caption.hidden) return
    const { origin, point } = selected
    const sight = origin
      ? `<line x1="${origin[0]}" y1="${origin[1]}" x2="${point[0]}" y2="${point[1]}"/>
      <circle cx="${origin[0]}" cy="${origin[1]}" r="var(--marker)" fill="#fff"/>`
      : ''
    overlay.insertAdjacentHTML('beforeend', sight + marker(selected, visible.indexOf(selected)))
    caption.innerHTML = line(selected) + '<button aria-label="关闭事件">×</button>'
    caption.querySelector('button').onclick = () => pick()
  }

  function pick(index, fromList = false) {
    const row = visible[index]
    selected = row && row !== selected ? row : null
    find('[data-event][aria-pressed="true"]')?.setAttribute('aria-pressed', false)
    find('.fight-expanded')?.remove()
    if (selected) {
      const button = find(`[data-event="${index}"]`)
      button.setAttribute('aria-pressed', true)
      if (selected.point) {
        const coords = ([x, y]) => `X ${x}　Y ${y}`
        const path = [selected.origin, selected.point].filter(Boolean).map(coords).join(' → ')
        button.insertAdjacentHTML('afterend', `<div class="fight-expanded">${escape(path)} m</div>`)
      }
      if (!fromList) {
        const list = find('.events')
        list.scrollTop += button.getBoundingClientRect().top - list.getBoundingClientRect().top - 10
      }
      if (fromList && selected.point && controls) {
        if (selected.origin) controls.fit([selected.origin, selected.point])
        else controls.focus(selected.point)
        const bounds = controls.svg.getBoundingClientRect()
        if (bounds.bottom < 90 || bounds.top > innerHeight || bounds.top < -bounds.height / 2) {
          controls.svg.scrollIntoView({ block: 'center' })
        }
      }
    }
    pins()
  }

  function draw() {
    selected = null
    const relevant = filterEvents(timeline, names)
    const keyEvents = relevant.filter((row) => row.kind !== 'damage')
    visible = (kind === 'key' ? keyEvents : relevant.filter((row) => (row.kind ?? 'kill') === kind)).filter(
      (row) => !weapon || row.weapon === weapon,
    )
    for (const button of root.querySelectorAll('[data-friend]')) {
      const value = button.dataset.friend
      button.setAttribute('aria-pressed', value === 'all' ? !names.size : names.has(friends[value].name))
    }
    for (const button of root.querySelectorAll('[data-kind]')) {
      button.setAttribute('aria-pressed', kind === button.dataset.kind)
    }
    for (const button of root.querySelectorAll('[data-weapon]')) {
      button.setAttribute('aria-pressed', weapon === button.dataset.weapon)
    }
    const weaponToggle = find('#toggle-weapon-filter')
    const weaponBar = find('.weapon-chips')
    if (weaponToggle && weaponBar) {
      weaponToggle.setAttribute('aria-expanded', showWeapons)
      weaponToggle.textContent = weapon ? '武器 · ' + weapon : '按武器筛'
      weaponBar.hidden = !showWeapons
    }
    const legacy = timeline.some((row) => !row.kind)
    find('.combat-summary').innerHTML = [...names]
      .map((name) => {
        const s = combatStats(keyEvents, name)
        const stats = ['淘汰 ' + s.kills, '被淘汰 ' + s.deaths]
        if (!legacy && match.mode !== 'tdm')
          stats.push('击倒 ' + s.knocks, '被击倒 ' + s.knocked, '扶起 ' + s.revives, '被扶 ' + s.rescued)
        return `<div><b>${escape(name)}</b>${stats.map((v) => '<span>' + v + '</span>').join('')}</div>`
      })
      .join('')
    find('.event-count').textContent = visible.length + ' 条'
    find('.events').innerHTML =
      visible
        .map((row, i) => `<button class="fight" data-event="${i}" aria-pressed="false">${line(row)}</button>`)
        .join('') || '<p class="empty">暂无对应事件</p>'
    find('.events').scrollTop = 0
    pins()
  }

  function mount(events) {
    timeline = events
    const weapons = [...new Set(events.map((event) => event.weapon).filter((w) => w && !nonWeaponPattern.test(w)))].sort()
    const kinds = Object.keys(labels).filter(
      (key) => key === 'key' || events.some((e) => (e.kind ?? 'kill') === key),
    )
    const weaponToggle =
      weapons.length > 1
        ? '<button type="button" id="toggle-weapon-filter" aria-expanded="false">按武器筛</button>'
        : ''
    const weaponChips =
      weapons.length > 1
        ? `<div class="tags weapon-chips" hidden><button type="button" data-weapon="">全部</button>${weapons
            .map((w) => {
              const icon = weaponIcon(w)
              const img = icon ? `<img class="kf-icon kf-chip" src="${icon}" alt="" loading="lazy">` : ''
              return `<button type="button" data-weapon="${escape(w)}">${img}<span>${escape(w)}</span></button>`
            })
            .join('')}</div>`
        : ''
    root.innerHTML = `<div class="heading"><h2>战斗记录 <small class="event-count"></small></h2>${weaponToggle}</div>
      <div class="fight-filters"><div class="tags"><button data-friend="all">全部</button>
      ${friends.map((p, i) => `<button data-friend="${i}">${escape(p.name)}</button>`).join('')}</div>
      <div class="combat-summary"></div><div class="tags">${kinds
        .map((key) => `<button data-kind="${key}">${labels[key]}</button>`)
        .join('')}</div>${weaponChips}</div><div class="events"></div>`
    root.onclick = (e) => {
      const button = e.target.closest('button')
      if (!button) return
      if (button.id === 'toggle-weapon-filter') {
        showWeapons = !showWeapons
        return draw()
      }
      const data = button.dataset
      if (data.event != null) return pick(data.event, true)
      if (data.weapon !== undefined) weapon = data.weapon
      else if (data.kind) kind = data.kind
      else if (data.friend === 'all') names.clear()
      else if (data.friend != null) {
        const name = friends[data.friend].name
        if (!names.delete(name)) names.add(name)
      }
      draw()
    }
    draw()
  }
  return {
    mount,
    pick,
    connect(map) {
      controls = map
      pins()
    },
  }
}
