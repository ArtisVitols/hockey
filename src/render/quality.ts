export const profiles = {
  Low: { shadow:512, reflection:0.22, fans:0.45, spray:2, bloom:false, scale:0.75 },
  Medium: { shadow:1024, reflection:0.35, fans:0.75, spray:5, bloom:true, scale:1 },
  High: { shadow:2048, reflection:0.5, fans:1, spray:8, bloom:true, scale:1.5 },
}
type Level=keyof typeof profiles

export class QualityControl {
  private auto=false
  private level:Level='Medium'
  private elapsed=0
  private frames=0
  constructor(private apply:(profile:typeof profiles[Level],level:Level)=>void) {}

  choose(setting:string) {
    this.auto=setting==='Auto'
    this.set(setting==='Low'||setting==='High'?setting:'Medium')
  }

  private set(level:Level) {
    this.level=level
    this.elapsed=this.frames=0
    this.apply(profiles[level],level)
  }

  frame(seconds:number) {
    if(!this.auto || seconds<=0 || seconds>1) return
    this.elapsed+=seconds
    this.frames++
    if(this.elapsed<5.1) return
    const fps=this.frames/this.elapsed
    this.frames=this.elapsed=0
    if(fps<44 && this.level!=='Low') this.set(this.level==='High'?'Medium':'Low')
    if(fps>58 && this.level!=='High') this.set(this.level==='Low'?'Medium':'High')
  }
}
