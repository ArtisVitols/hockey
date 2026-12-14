// Both teams get three attempts unless a lead becomes insurmountable.
// Sudden death is decided only after an equal number of attempts.
export class Shootout {
  attempts = 0
  readonly goals: [number, number] = [0,0]
  get team(): 0 | 1 { return this.attempts % 2 === 0 ? 0 : 1 }

  record(scored: boolean): 0 | 1 | null {
    if (scored) this.goals[this.team]++
    this.attempts++
    const [a,b] = this.goals
    if (this.attempts < 6) {
      if (a > b + 3 - Math.floor(this.attempts / 2)) return 0
      if (b > a + 3 - Math.ceil(this.attempts / 2)) return 1
    } else if (this.team === 0 && a !== b) return a > b ? 0 : 1
    return null
  }
}
