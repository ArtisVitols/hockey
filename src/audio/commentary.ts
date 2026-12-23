import { preferences } from '../input/preferences'
import { volume } from './sound'

export interface Facts {
  club?: string
  other?: string
  player?: string
  assist?: string
  score?: readonly [number, number]
  names?: readonly [string, string]
  foul?: string
  period?: number
}

const spoken = (name = '') => name.charAt(0) + name.slice(1).toLowerCase()
const count = (n: number) => n === 0 ? 'nothing' : String(n)
const standing = ({ score = [0, 0], names = ['', ''] }: Facts) => score[0] === score[1] ? `We are tied at ${count(score[0])}.`
  : `${spoken(names[score[0] > score[1] ? 0 : 1])} lead ${count(Math.max(...score))} to ${count(Math.min(...score))}.`

type Line = (f: Facts) => string
interface Call { priority: number, lines: Line[], chance?: number, gap?: number }

// Higher priority interrupts what is being said. `chance` and `gap` (seconds)
// keep everyday events from being announced every time.
const calls = {
  welcome: { priority: 3, lines: [
    f => `Good evening, hockey fans! ${spoken(f.names![0])} against ${spoken(f.names![1])}. Here come the players!`,
    f => `Welcome to Hockey Night! Tonight ${spoken(f.names![0])} meet ${spoken(f.names![1])}.`,
    f => `The lights go down and the crowd is ready. ${spoken(f.names![0])}, against ${spoken(f.names![1])}!`] },
  goal: { priority: 5, lines: [
    f => `He scores! ${f.player}!${f.assist ? ` Set up by ${f.assist}.` : ''} ${standing(f)}`,
    f => `Goal! ${f.player} for ${spoken(f.club)}!${f.assist ? ` What a pass from ${f.assist}.` : ''} ${standing(f)}`,
    f => `It's in! ${f.player} beats the goalie! ${standing(f)}`] },
  shootoutGoal: { priority: 5, lines: [f => `He scores for ${spoken(f.club)}!`, () => 'Right past the goalie!'] },
  save: { priority: 2, chance: 0.45, gap: 7, lines: [
    f => `Great save by ${f.player}!`, f => `${f.player} shuts the door!`, f => `Stopped by ${f.player}.`, f => `No way past ${f.player}!`] },
  post: { priority: 3, chance: 0.8, gap: 5, lines: [() => 'Off the post!', () => 'It hits the iron!', () => 'So close! Off the post!'] },
  hit: { priority: 2, chance: 0.6, gap: 8, lines: [
    f => `Big hit by ${f.player}!`, f => `${f.player} finishes the check.`, f => `Oh, ${f.player} steps into him!`] },
  shot: { priority: 1, chance: 0.18, gap: 9, lines: [f => `${f.player} shoots!`, f => `Here's a shot from ${f.player}.`] },
  carry: { priority: 0, chance: 0.5, gap: 10, lines: [
    f => `${f.player} with the puck.`, f => `Here's ${f.player}.`, f => `${f.player}, looking for options.`, f => `${spoken(f.club)} on the attack.`] },
  steal: { priority: 1, chance: 0.4, gap: 9, lines: [f => `Picked off by ${f.player}!`, f => `${f.player} reads it and takes it away.`] },
  penalty: { priority: 4, lines: [
    f => `${f.player} goes to the box for ${f.foul!.toLowerCase()}. ${spoken(f.other)} on the power play.`,
    f => `Penalty to ${spoken(f.club)}. ${f.player}, ${f.foul!.toLowerCase()}.`] },
  penaltyOver: { priority: 3, lines: [f => `${spoken(f.club)} are back to full strength.`] },
  offside: { priority: 3, chance: 0.7, lines: [() => 'Offside.', () => 'The linesman calls it offside.'] },
  icing: { priority: 3, chance: 0.7, lines: [() => 'Icing.', () => 'That will be icing.'] },
  cover: { priority: 2, chance: 0.5, lines: [f => `${f.player} covers the puck.`, () => 'The goalie holds on for a whistle.'] },
  periodStart: { priority: 3, lines: [f => `${['First', 'Second', 'Third'][f.period! - 1]} period. ${f.period === 1 ? 'Here we go!' : standing(f)}`] },
  periodEnd: { priority: 4, lines: [f => `That's the end of the ${['first', 'second', 'third'][f.period! - 1]} period. ${standing(f)}`] },
  overtime: { priority: 4, lines: [() => 'We go to overtime! The next goal wins.'] },
  shootout: { priority: 4, lines: [() => 'It comes down to a shootout!'] },
  final: { priority: 5, lines: [
    f => `It's all over! ${spoken(f.club)} win it, ${count(Math.max(...f.score!))} to ${count(Math.min(...f.score!))}!`,
    f => `The final horn! ${spoken(f.club)} take it, ${count(Math.max(...f.score!))} to ${count(Math.min(...f.score!))}.`] },
  pulled: { priority: 3, lines: [f => `The ${spoken(f.club)} net is empty!`] },
  trophy: { priority: 5, lines: [f => `${spoken(f.club)} are the champions! What a night! They lift the trophy!`] },
} satisfies Record<string, Call>
export type CallName = keyof typeof calls

interface Speaker {
  speak(text: string, volume: number, excited: boolean): void
  cancel(): void
  speaking(): boolean
}

// The browser's own voices. One that runs on this computer is preferred, so
// nothing is sent to an online voice service unless there is no other choice.
export function pickVoice<T extends { lang: string, localService: boolean, default: boolean }>(voices: readonly T[]): T | undefined {
  const score = (v: T) => (v.localService ? 4 : 0) + (/^en[-_](US|CA)/i.test(v.lang) ? 2 : 0) + (v.default ? 1 : 0)
  return voices.filter(v => /^en\b/i.test(v.lang.replace('_', '-'))).sort((a, b) => score(b) - score(a))[0]
}

function browserSpeaker(): Speaker | null {
  const synth = globalThis.speechSynthesis
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return null
  synth.getVoices() // starts loading the list in some browsers
  return {
    speak(text, loudness, excited) {
      const voice = pickVoice(synth.getVoices())
      if (!voice) return // a voice of another language would only read nonsense
      const line = new SpeechSynthesisUtterance(text)
      line.voice = voice
      line.lang = voice.lang
      line.volume = loudness
      line.rate = excited ? 1.22 : 1.08
      line.pitch = excited ? 1.18 : 1
      synth.speak(line)
    },
    cancel: () => synth.cancel(),
    speaking: () => synth.speaking || synth.pending,
  }
}

export class Commentator {
  // off in the menus
  active = false
  last = ''
  private current = -1
  private readonly spokenAt = new Map<CallName, number>()
  private readonly previous = new Map<CallName, number>()

  constructor(private speaker: Speaker | null = browserSpeaker(), private random: () => number = Math.random, private clock: () => number = () => performance.now() / 1000) {}

  say(name: CallName, facts: Facts = {}): boolean {
    if (!this.active || !preferences.commentary) return false
    const call: Call = calls[name]
    const now = this.clock()
    if (call.gap && now - (this.spokenAt.get(name) ?? -Infinity) < call.gap) return false
    const talking = !!this.speaker?.speaking()
    if (talking && call.priority <= this.current) return false
    if (call.chance !== undefined && this.random() > call.chance) return false
    // never the same sentence twice in a row
    let index = Math.floor(this.random() * call.lines.length) % call.lines.length
    if (index === this.previous.get(name)) index = (index + 1) % call.lines.length
    this.previous.set(name, index)
    this.spokenAt.set(name, now)
    this.current = call.priority
    this.last = call.lines[index]!(facts).replace(/\s+/g, ' ').trim()
    if (talking) this.speaker!.cancel()
    this.speaker?.speak(this.last, volume('Master') > 0 ? volume('Commentary') : 0, call.priority >= 5)
    return true
  }

  hush() {
    this.speaker?.cancel()
    this.current = -1
  }
}
