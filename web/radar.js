const axes = [
  ['damage', '伤害'],
  ['avg', '击杀'],
  ['head', '爆头率'],
  ['time', '生存'],
  ['win', '胜率'],
  ['assists', '助攻'],
]
const colors = ['#74c9ff', '#77e1ae', '#ff8d9b', '#ba9aff', '#6be6ed', '#ffa376']
const chosen = new Set()
let grouped = false

function point(i, radius) {
  const angle = (Math.PI * i) / 3
  return [170 + radius * Math.sin(angle), 143 - radius * Math.cos(angle)]
}

function average(rows) {
  return Object.fromEntries(
    axes.map(([key]) => [key, rows.reduce((sum, row) => sum + row[key], 0) / rows.length]),
  )
}

export function mountRadar(root, board, names, member, escape) {
  const active = board.filter((row) => row.count)
  if (!active.length) return
  const maxima = axes.map(([key]) => Math.max(0.001, ...active.map((row) => row[key])))
  const points = (r, row) => axes.map(([key], i) => point(i, row ? (r * row[key]) / maxima[i] : r))
  const grid = [20, 40, 60, 80, 100].map((r) => `<polygon points="${points(r).join(' ')}"/>`).join('')
  const labels = axes
    .map(([, name], i) => {
      const [x, y] = point(i, 131)
      return `<path d="M170 143L${point(i, 100)}"/><text x="${x}" y="${y + 5}">${name}</text>`
    })
    .join('')
  function polygon(row, color, dashed) {
    return `<polygon class="other" style="--tone:${color}" stroke-dasharray="${dashed ? '5 4' : 'none'}"
      points="${points(100, row).join(' ')}"/>`
  }

  // All-members overview: overlay every active player on the same radar.
  if (member < 0) {
    const palette = ['#ffcb38', '#74c9ff', '#77e1ae', '#ff8d9b', '#ba9aff', '#6be6ed', '#ffa376']
    const colorOf = (k) => palette[k] ?? `hsl(${(k * 137.5) % 360} 82% 72%)`
    const shapes = active.map((row, k) => polygon(row, colorOf(k), false)).join('')
    const chips = active
      .map(
        (row, k) =>
          `<button type="button" data-member="${row.member}" style="--tone:${colorOf(k)}" title="切换到 ${escape(names[row.member])} 视角"><i></i>${escape(names[row.member])}</button>`,
      )
      .join('')
    root.insertAdjacentHTML(
      'beforeend',
      `<svg class="plot" viewBox="0 0 340 292" role="img" aria-label="全员六项能力对比">
      ${grid}${labels}<g class="comparisons">${shapes}</g></svg>
      <div class="radar-all-legend">${chips}</div>`,
    )
    root.onclick = null
    return
  }

  const mine = board[member]
  const candidates = active.filter((row) => row !== mine)
  for (const name of chosen) {
    if (!names.includes(name) || name === names[member]) chosen.delete(name)
  }
  const dots = points(100, mine)
    .map(
      ([x, y], i) =>
        `<circle cx="${x}" cy="${y}" r="3.4"><title>${mine[axes[i][0]].toFixed(1)}</title></circle>`,
    )
    .join('')
  root.insertAdjacentHTML(
    'beforeend',
    `<svg class="plot" viewBox="0 0 340 292" role="img" aria-label="六项能力对比">
    ${grid}${labels}<g class="comparisons"></g>
    <polygon class="mine" points="${points(100, mine).join(' ')}"/>${dots}</svg>
    <div class="legend"><span>${escape(names[member])}</span></div>`,
  )
  const legend = root.querySelector('.legend')
  const lines = root.querySelector('.comparisons')
  if (!candidates.length) return
  legend.insertAdjacentHTML(
    'beforeend',
    `<details class="radar-select">
    <summary aria-label="选择对比好友"><b></b></summary>
    <div class="radar-options">
      <button data-choice="mean">好友平均</button>
      <button data-choice="group">所选好友平均</button>
      ${candidates.map(({ member: i }) => `<button data-choice="${i}">${escape(names[i])}</button>`).join('')}
    </div></details>`,
  )
  const menu = legend.querySelector('details')
  const group = menu.querySelector('[data-choice="group"]')
  const keys = root.appendChild(document.createElement('div'))
  keys.className = 'radar-keys'
  function update() {
    const peers = candidates.filter((row) => chosen.has(names[row.member]))
    const count = peers.length
    const useMean = count > 1 && grouped
    const colorsByName = new Map(
      peers.map(({ member: i }, k) => [names[i], colors[k] ?? `hsl(${(k * 137.5) % 360} 82% 72%)`]),
    )
    group.disabled = count < 2
    menu.querySelector('b').textContent = !count
      ? '好友平均'
      : useMean
        ? `${count} 人平均`
        : count === 1
          ? names[peers[0].member]
          : `${count} 位好友`
    for (const button of menu.querySelectorAll('button')) {
      const key = button.dataset.choice
      const color = colorsByName.get(names[key])
      button.style.setProperty('--tone', color || 'var(--blue)')
      button.setAttribute('aria-pressed', key === 'mean' ? !count : key === 'group' ? useMean : !!color)
    }
    lines.innerHTML =
      !count || useMean
        ? polygon(average(count ? peers : active), 'var(--blue)', true)
        : peers.map((row) => polygon(row, colorsByName.get(names[row.member]), false)).join('')
    keys.innerHTML =
      count > 1
        ? peers
            .map(
              ({ member: i }) =>
                `<button data-choice="${i}" style="--tone:${useMean ? 'var(--blue)' : colorsByName.get(names[i])}"
        aria-label="移除 ${escape(names[i])}">${escape(names[i])} ×</button>`,
            )
            .join('')
        : ''
    menu.style.setProperty('--tone', count > 1 && !useMean ? 'var(--muted)' : 'var(--blue)')
    menu.classList.toggle('individual', count > 0 && !useMean)
  }
  root.onclick = (event) => {
    const key = event.target.closest('[data-choice]')?.dataset.choice
    if (key == null) return
    if (key === 'mean') {
      chosen.clear()
      grouped = false
    } else if (key === 'group') grouped = !grouped
    else {
      const name = names[key]
      if (!chosen.delete(name)) chosen.add(name)
      if (chosen.size < 2) grouped = false
    }
    update()
  }
  menu.onkeydown = (e) => {
    if (e.key === 'Escape') {
      menu.open = false
      menu.querySelector('summary').focus()
    }
  }
  menu.ontoggle = () => {
    if (menu.open) menu.querySelector('.radar-options').scrollIntoView({ block: 'nearest' })
  }
  menu.onfocusout = (e) => {
    if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.open = false
  }
  update()
}
