// The replay seed belongs to the session. Cosmetic randomness cannot advance it.
export class RandomStream {
  constructor(public state: number) {}

  next = (): number => {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0
    return this.state / 4294967296
  }
}
