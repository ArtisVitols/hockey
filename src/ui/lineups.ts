import { POSITIONS, type Club } from '../game/clubs'

export const hex = (value: number) => '#' + value.toString(16).padStart(6, '0')

// Line-up card shown while a club skates out.
export class Lineups {
  private readonly root = document.createElement('div')

  constructor() {
    this.root.id = 'lineup'
    this.root.hidden = true
    document.body.append(this.root)
  }

  get hidden() { return this.root.hidden }

  show(club: Club | null, title = '') {
    this.root.classList.toggle('left', title === 'AWAY')
    this.root.hidden = !club
    if (!club) return
    const order = [5, 0, 1, 2, 3, 4]
    this.root.style.setProperty('--shirt', hex(club.jersey))
    this.root.style.setProperty('--stripe', hex(club.accent))
    this.root.innerHTML = `<small>${title}</small><h2>${club.name}</h2><p>${club.style.label}</p>
      ${order.map(i => `<div><b>${club.roster[i]!.number}</b><span>${club.roster[i]!.name}</span><i>${POSITIONS[i]}</i></div>`).join('')}`
  }
}
