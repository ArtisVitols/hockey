import { dismiss } from './navigation'
import { volume } from '../audio/sound'
import { TEAMS } from '../game/teams'

export const clubs = [
  ...TEAMS.map(t => ({ name: t.name, ...t.colors })),
  { name: 'AURORA', jersey: 0x008661, pants: 0x092922, accent: 0x89ffce },
  { name: 'FORGE', jersey: 0xffaa18, pants: 0x201735, accent: 0x532584 },
]

export function exhibition(mix: () => void, quality: (level: string) => void) {
  const panel = document.createElement('section')
  const options = clubs.map(c => '<option>' + c.name + '</option>').join('')
  panel.innerHTML = `<div class="fixture"><select aria-label="Home">${options}</select>
    VS <select aria-label="Away">${options}</select>
    <select aria-label="Rules"><option>Standard</option><option>Arcade</option></select></div>
    <details><summary>Gameplay, audio &amp; graphics</summary>
      <select aria-label="Quality"><option>Auto</option><option>Low</option><option>Medium</option><option>High</option></select>
    </details>`
  document.querySelector('#menu h1')!.after(panel)
  const [home, away, rules, graphics] = Array.from(panel.querySelectorAll('select')) as [HTMLSelectElement, HTMLSelectElement, HTMLSelectElement, HTMLSelectElement]
  const updatePreview = () => {
    for (const select of [home,away]) {
      const club = clubs[select.selectedIndex]!
      let preview = select.previousElementSibling
      if (!preview?.matches('.uniform')) {
        preview = document.createElement('span')
        preview.className = 'uniform'
        select.before(preview)
      }
      const hex = (value:number) => '#'+value.toString(16).padStart(6,'0')
      preview.setAttribute('aria-label',club.name+' uniform')
      preview.setAttribute('style',`--shirt:${hex(club.jersey)};--stripe:${hex(club.accent)};--pants:${hex(club.pants)}`)
    }
  }
  for (const select of [home, away, rules, graphics]) {
    const key = 'hockey.' + select.ariaLabel
    select.selectedIndex = Number(localStorage.getItem(key) ?? (select === away ? 1 : 0))
    if (select.selectedIndex < 0) select.selectedIndex = select === away ? 1 : 0
    select.onchange = () => {
      if (home.value === away.value) {
        const other = select === home ? away : home
        other.selectedIndex = (select.selectedIndex + 1) % clubs.length
        localStorage.setItem('hockey.' + other.ariaLabel, String(other.selectedIndex))
      }
      localStorage.setItem(key, String(select.selectedIndex))
      updatePreview()
      if (select === graphics) quality(select.value)
    }
  }
  if (home.value === away.value) away.selectedIndex = (home.selectedIndex+1)%clubs.length
  updatePreview()
  quality(graphics.value)
  for (const name of ['Master', 'Effects', 'Crowd', 'Music']) {
    const label = document.createElement('label')
    label.textContent = name
    const slider = document.createElement('input')
    slider.type = 'range'
    slider.value = String(100 * volume(name))
    slider.oninput = () => {
      localStorage.setItem('mix.' + name, String(+slider.value / 100))
      mix()
    }
    label.append(slider)
    panel.querySelector('details')!.append(label)
  }
  const label = document.createElement('label')
  label.textContent = 'Shot stabilization'
  const assist = document.createElement('input')
  assist.type = 'checkbox'
  assist.checked = localStorage.getItem('hockey.assist') !== 'off'
  assist.onchange = () => localStorage.setItem('hockey.assist',assist.checked ? 'on' : 'off')
  label.append(assist)
  panel.querySelector('details')!.append(label)
  return { home, away, rules, assist }
}

export function results(names: string[], score: number[], stats: Record<string, number[]>,
  restart: () => void, exit: () => void) {
  const card = document.createElement('dialog')
  card.className = 'menu-card'
  card.innerHTML = `<h1>FINAL</h1><h2>${names[0]} · ${score.join(' – ')} · ${names[1]}</h2>
    <p>${names[score[0]! > score[1]! ? 0 : 1]} WINS${stats.Shootout ? ' · SHOOTOUT' : ''}</p>
    ${Object.entries(stats).map(([name, values]) => `<div class="fixture"><b>${Math.round(values[0]!)}</b>${name}<b>${Math.round(values[1]!)}</b></div>`).join('')}
    <button class="big">REMATCH</button> <button>MAIN MENU</button>`
  card.oncancel = e => e.preventDefault()
  card.onclick = e => {
    if (!(e.target instanceof HTMLButtonElement)) return
    dismiss(card)
    if (e.target.classList.contains('big')) restart()
    else exit()
  }
  document.body.append(card)
  card.showModal()
}
