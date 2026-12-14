// Allocate only for explicit profiling. Drain between runs or at least every
// five minutes. An overflow invalidates a sample instead of hiding slow frames.
export class FrameTrace {
  private cursor = 0
  private overflow = false
  private readonly data: Float64Array
  constructor(capacity=120000) {
    this.data=new Float64Array(capacity*4)
  }

  record(frameMs:number, simulationMs:number, draws:number, droppedSeconds:number) {
    if(this.cursor===this.data.length) {
      this.overflow=true
      return
    }
    this.data[this.cursor++]=frameMs
    this.data[this.cursor++]=simulationMs
    this.data[this.cursor++]=draws
    this.data[this.cursor++]=droppedSeconds
  }

  drain() {
    const samples=Array.from(this.data.subarray(0,this.cursor))
    const overflow=this.overflow
    this.cursor=0
    this.overflow=false
    return {samples,overflow}
  }
}
