import { clubs } from '../game/clubs'
import { champion, createCompetition, currentRound, leagueRound, nextGame, readCompetition, roundName, table, topScorers, type Competition, type Game, type Kind } from '../game/season'
import { hex } from './lineups'
import { confirmChange, dismiss } from './navigation'

const KEY = 'hockey.competition'
const LEVEL = { easy: 'Easy', medium: 'Medium', hard: 'Hard' }

export const loadCompetition = () => readCompetition(localStorage.getItem(KEY))
export const saveCompetition = (c: Competition | null) => c ? localStorage.setItem(KEY, JSON.stringify(c)) : localStorage.removeItem(KEY)

const shirt = (club: number) => `<i class="dot" style="background:${hex(clubs[club]!.jersey)};border-color:${hex(clubs[club]!.accent)}"></i>`
const label = (club: number, own: number) => `${shirt(club)}<span${club === own ? ' class="own"' : ''}>${clubs[club]!.name}</span>`

function standings(c: Competition) {
  return `<table><thead><tr><th>#</th><th>Club</th><th>P</th><th>W</th><th>OTL</th><th>L</th><th>Goals</th><th>Pts</th></tr></thead><tbody>
    ${table(c).map((r, i) => `<tr${i === 3 ? ' class="cut"' : ''}><td>${i + 1}</td><td>${label(r.club, c.club)}</td><td>${r.played}</td><td>${r.won}</td>
      <td>${r.late}</td><td>${r.lost}</td><td>${r.scored}–${r.conceded}</td><td><b>${r.points}</b></td></tr>`).join('')}</tbody></table>
    <p class="menu-help">The best four play for the trophy.</p>`
}

const line = (c: Competition, g: Game) => `<div class="tie">${label(g.home, c.club)}<b>${g.score ? `${g.score.join('–')}${g.ending ? ` ${g.ending}` : ''}` : 'vs'}</b>${label(g.away, c.club)}</div>`

function rounds(c: Competition) {
  return c.rounds.map((round, r) => leagueRound(c, r) ? '' : `<h3>${roundName(c, r)}</h3>${round.map(g => line(c, g)).join('')}`).join('')
}

function lastRound(c: Competition) {
  const r = currentRound(c) - 1
  return r >= 0 && leagueRound(c, r) ? `<h3>${roundName(c, r)}</h3>${c.rounds[r]!.map(g => line(c, g)).join('')}` : ''
}

export interface SeasonHost {
  // settings chosen in the main menu
  options(): Pick<Competition, 'difficulty' | 'period' | 'rules'> & { club: number }
  play(c: Competition, opponent: number): void
}

// The page between matches: choose a competition, see tables, play the next game.
export function openSeason(host: SeasonHost): void {
  if (document.querySelector('dialog[open]')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'menu-card season-card'
  dialog.setAttribute('aria-label', 'Cup and season')
  const draw = () => {
    const c = loadCompetition()
    if (!c) {
      const o = host.options()
      dialog.innerHTML = `<h1>CUP &amp; SEASON</h1>
        <label class="fixture">Your club<select aria-label="Your club">${clubs.map((club, i) => `<option value="${i}"${i === o.club ? ' selected' : ''}>${club.name} · ${club.style.label}</option>`).join('')}</select></label>
        <p class="menu-help">${LEVEL[o.difficulty]} · ${o.period / 60} min periods · ${o.rules} rules. Change these in the main menu first.</p>
        <div class="menu-start"><button class="big" data-kind="cup">CUP <small>three wins for the trophy</small></button>
        <button class="big" data-kind="season">SEASON <small>seven rounds, then play-offs</small></button>
        <button data-cancel>BACK</button></div>`
      return
    }
    const winner = champion(c)
    const game = nextGame(c)
    const scorers = topScorers(c)
    dialog.innerHTML = `<h1>${c.kind === 'cup' ? 'THE CUP' : 'THE SEASON'}</h1>
      ${winner !== null ? `<h2>${winner === c.club ? '🏆 ' : ''}${clubs[winner]!.name} ${winner === c.club ? 'ARE CHAMPIONS!' : 'WIN THE TROPHY'}</h2>` : `<h2>${roundName(c, currentRound(c))}</h2>`}
      ${game ? line(c, game) : ''}
      <div class="menu-start">${game ? `<button class="big" data-play>PLAY MATCH</button>` : ''}
      <button data-cancel>${game ? 'MAIN MENU' : 'BACK'}</button>
      <button data-new>${winner !== null ? 'START A NEW ONE' : 'END THIS COMPETITION'}</button></div>
      ${rounds(c)}${c.kind === 'season' ? standings(c) + (winner === null ? lastRound(c) : '') : ''}
      ${scorers.length ? `<h3>TOP SCORERS</h3>${scorers.map(s => `<div class="tie">${label(s.club, c.club)}<span>${clubs[s.club]!.roster[s.player]!.name}</span><b>${s.goals}</b></div>`).join('')}` : ''}
      <p class="menu-help">${LEVEL[c.difficulty]} · ${c.period / 60} min periods · ${c.rules} rules. Saved in this browser.</p>`
  }
  dialog.onclick = e => {
    const button = e.target instanceof Element ? e.target.closest('button') : null
    if (!button) return
    const kind = button.dataset.kind as Kind | undefined
    if (kind) {
      const { club: _, ...options } = host.options()
      saveCompetition(createCompetition(kind, Number(dialog.querySelector('select')!.value), crypto.getRandomValues(new Uint32Array(1))[0]!, options))
      draw()
      dialog.scrollTop = 0
      dialog.querySelector('button')?.focus()
    } else if (button.hasAttribute('data-play')) {
      const c = loadCompetition()!
      const game = nextGame(c)!
      dismiss(dialog)
      host.play(c, game.home === c.club ? game.away : game.home)
    } else if (button.hasAttribute('data-new')) {
      const start = () => { saveCompetition(null); openSeason(host) }
      const over = champion(loadCompetition()!) !== null
      dismiss(dialog)
      if (over) start()
      else confirmChange('END COMPETITION', start, 'All its results will be deleted.', 'KEEP IT', () => openSeason(host))
    } else dismiss(dialog)
  }
  dialog.oncancel = e => { e.preventDefault(); dismiss(dialog) }
  draw()
  document.body.append(dialog)
  dialog.showModal()
  dialog.scrollTop = 0
}
