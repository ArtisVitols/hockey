import { dismiss } from './navigation'
import { volume } from '../audio/sound'
import { clubs } from '../game/clubs'

export { clubs }

export function exhibition(mix: () => void) {
  const panel = document.createElement('section')
  const options = clubs.map(c => `<option title="${c.style.label}">${c.name}</option>`).join('')
  panel.innerHTML = `<div class="fixture"><select aria-label="Home">${options}</select>
    VS <select aria-label="Away">${options}</select>
    <select aria-label="Rules"><option>Standard</option><option>Arcade</option></select></div>
    <p class="menu-help club-styles"></p>
    <button data-action="graphics">GRAPHICS SETTINGS</button>
    <details><summary>Gameplay &amp; audio</summary></details>`
  document.querySelector('#menu h1')!.after(panel)
  const [home, away, rules] = Array.from(panel.querySelectorAll('select')) as [HTMLSelectElement, HTMLSelectElement, HTMLSelectElement]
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
    panel.querySelector('.club-styles')!.textContent = `${clubs[home.selectedIndex]!.style.label} against ${clubs[away.selectedIndex]!.style.label.toLowerCase()}`
  }
  for (const select of [home, away, rules]) {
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
    }
  }
  if (home.value === away.value) away.selectedIndex = (home.selectedIndex+1)%clubs.length
  updatePreview()
  for (const name of ['Master', 'Effects', 'Crowd', 'Music', 'Commentary']) {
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

export interface ResultActions {
  // label of the main button and what it does
  next: [label: string, action: () => void]
  exit(): void
  // plays the best goals and calls back when they are over
  reel?: (done: () => void) => void
}

export function results(names: string[], score: number[], stats: Record<string, number[]>, stars: { name: string, club: string, line: string }[], actions: ResultActions) {
  const card = document.createElement('dialog')
  card.className = 'menu-card'
  card.innerHTML = `<h1>FINAL</h1><h2>${names[0]} · ${score.join(' – ')} · ${names[1]}</h2>
    <p>${names[score[0]! > score[1]! ? 0 : 1]} WINS${stats.Shootout ? ' · SHOOTOUT' : ''}</p>
    ${stars.length ? `<div class="stars">${stars.map((s, i) => `<div><b>${'★'.repeat(i + 1)}</b><strong>${s.name}</strong><small>${s.club}</small><span>${s.line}</span></div>`).join('')}</div>` : ''}
    <div class="menu-row"><button class="big">${actions.next[0]}</button>${actions.reel ? '<button data-reel>BEST GOALS</button>' : ''}<button data-exit>MAIN MENU</button></div>
    ${Object.entries(stats).map(([name, values]) => `<div class="fixture"><b>${Math.round(values[0]!)}</b>${name}<b>${Math.round(values[1]!)}</b></div>`).join('')}`
  card.oncancel = e => e.preventDefault()
  card.onclick = e => {
    if (!(e.target instanceof HTMLButtonElement)) return
    if (e.target.hasAttribute('data-reel')) {
      card.close()
      actions.reel!(() => { if (card.isConnected) card.showModal() })
      return
    }
    dismiss(card)
    if (e.target.classList.contains('big')) actions.next[1]()
    else actions.exit()
  }
  document.body.append(card)
  card.showModal()
  card.scrollTop = 0
  return card
}
