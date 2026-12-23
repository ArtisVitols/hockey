import type { Frame, Happening } from './protocol'

const KEEP = 90 // frames
const LEAST = 0.045 // seconds the picture stays behind the newest frame
const MOST = 0.25

// Turns packets that arrive unevenly into an even clock. The picture runs a
// moment behind the other computer, longer when the connection is uneven.
export class Timeline {
  private frames: Frame[] = []
  private events: Happening[] = []
  private offset = -Infinity // their clock minus ours, at the fastest packet
  private jitter = 0.02
  private shown = -Infinity

  get delay() { return Math.min(MOST, LEAST + this.jitter * 2) }
  get latest() { return this.frames.at(-1) }

  add(frame: Frame, now: number) {
    // a new match, or the other page was asleep for a long time
    const gap = frame.time - now
    if (Math.abs(gap - this.offset) > 2) {
      this.offset = gap
      this.frames.length = 0
      this.shown = -Infinity
    }
    const late = this.offset - gap
    // follow a faster packet at once, a slower connection only gradually
    this.offset = late < 0 ? gap : this.offset - late * 0.004
    this.jitter += (Math.max(0, late) - this.jitter) * (late > this.jitter ? 0.2 : 0.01)
    const last = this.frames.at(-1)
    if (last && frame.time <= last.time) return // came out of order
    this.frames.push(frame)
    if (this.frames.length > KEEP) this.frames.shift()
  }

  happen(event: Happening) { this.events.push(event) }

  // The two frames around the moment to show, and what happened up to it.
  at(now: number): { a: Frame, b: Frame, t: number, events: Happening[] } | null {
    if (!this.frames.length) return null
    // never backwards, so nothing jitters when the delay is adjusted
    const time = this.shown = Math.max(this.shown, now + this.offset - this.delay)
    let i = this.frames.length - 1
    while (i > 0 && this.frames[i]!.time > time) i--
    const a = this.frames[i]!
    const b = this.frames[i + 1] ?? a
    const t = b === a ? 0 : Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time)))
    const due = this.events.findIndex(e => e.time > time)
    const events = this.events.splice(0, due < 0 ? this.events.length : due)
    return { a, b, t, events }
  }

  // Jump to the newest frame; all waiting events count as due.
  flush(): { a: Frame, b: Frame, t: number, events: Happening[] } | null {
    const a = this.frames.at(-1)
    if (!a) return null
    this.shown = a.time
    return { a, b: a, t: 0, events: this.events.splice(0) }
  }

  clear() {
    this.frames.length = this.events.length = 0
    this.shown = this.offset = -Infinity
  }
}
