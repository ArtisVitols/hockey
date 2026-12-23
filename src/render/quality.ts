export interface Profile {
  shadow: number      // shadow map size in pixels
  reflection: number  // ice reflection resolution, 0 switches the pass off
  fans: number        // share of spectators drawn
  spray: number       // snow amount, 1 = full
  marks: number       // width of the skate mark texture in pixels
  bloom: boolean
  ao: boolean
  aoScale: number     // ambient occlusion resolution
  aa: 'off' | 'smaa' | 'msaa'
  scale: number       // render resolution, limited by the display's pixel ratio
  sharp: number       // extra resolution on top of that, 1 = none
  detail: number      // how much further away detailed players are drawn
  effects: boolean    // light shows, flags, camera flashes and shaking glass
}

export const profiles = {
  Low: { shadow:512, reflection:0.22, fans:0.45, spray:0.25, marks:2048, bloom:false, ao:false, aoScale:0.5, aa:'msaa', scale:0.75, sharp:1, detail:1, effects:false },
  Medium: { shadow:1024, reflection:0.35, fans:0.75, spray:0.5, marks:2048, bloom:true, ao:false, aoScale:0.5, aa:'msaa', scale:1, sharp:1, detail:1, effects:true },
  High: { shadow:2048, reflection:0.5, fans:1, spray:1, marks:4096, bloom:true, ao:true, aoScale:0.5, aa:'msaa', scale:1.5, sharp:1, detail:1, effects:true },
  // only by choice: Auto stops at High
  Ultra: { shadow:4096, reflection:0.75, fans:1, spray:1, marks:4096, bloom:true, ao:true, aoScale:1, aa:'msaa', scale:1.5, sharp:1.25, detail:2, effects:true },
} satisfies Record<string, Profile>
export type Level=keyof typeof profiles

// seconds before Auto retries a level that was too slow; doubles on each failure
const RETRY=20

export class QualityControl {
  private auto=false
  private level:Level='Medium'
  private elapsed=0
  private frames=0
  private sinceDrop=Infinity
  private failures:Record<Level,number>={Low:0,Medium:0,High:0,Ultra:0}
  constructor(private apply:(profile:Profile,level:Level)=>void) {}

  choose(setting:string) {
    this.auto=setting==='Auto'
    this.sinceDrop=Infinity
    this.failures={Low:0,Medium:0,High:0,Ultra:0}
    this.set(setting==='Low'||setting==='High'||setting==='Ultra'?setting:'Medium')
  }

  private set(level:Level) {
    this.level=level
    this.elapsed=this.frames=0
    this.apply(profiles[level],level)
  }

  frame(seconds:number) {
    if(!this.auto || seconds<=0 || seconds>1) return
    this.elapsed+=seconds
    this.sinceDrop+=seconds
    this.frames++
    if(this.elapsed<5.1) return
    const fps=this.frames/this.elapsed
    this.frames=this.elapsed=0
    if(fps<44 && this.level!=='Low') {
      this.failures[this.level]++
      this.sinceDrop=0
      this.set(this.level==='High'?'Medium':'Low')
    } else if(fps>58 && this.level!=='High') {
      const next=this.level==='Low'?'Medium':'High'
      const failed=this.failures[next]
      if(!failed || this.sinceDrop>=RETRY*2**(failed-1)) this.set(next)
    }
  }
}
