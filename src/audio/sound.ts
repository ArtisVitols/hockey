import type { HockeyAction } from '../physics/world'
import type { SaveRegion } from '../physics/coverage'
import { impactNoise } from './noise'
// All sounds synthesized with WebAudio — no asset files. The context starts
// suspended; resume() is called on the first user gesture.
export function volume(bus:string) {
  const fallback = bus==='Master'?0.7:bus==='Music'?0.4:1
  const value = Number(localStorage.getItem('mix.'+bus) ?? fallback)
  return Number.isFinite(value) && value>=0 && value<=1 ? value : fallback
}

// Offline renderers accept events while suspended at a sample boundary.
function ready(ctx: AudioContext | null): ctx is AudioContext {
  return !!ctx && (ctx.state==='running' || 'startRendering' in ctx)
}

const tones:Partial<Record<HockeyAction,number>> = {
  Shots:280, Passes:470, Hits:85, Clearances:470, Blocks:190, Deflections:380,
}
const saves:Record<SaveRegion,number> = {blocker:420, glove:115, stick:510, pad:160, torso:130}

export class Sound {
  action(kind:HockeyAction,region?:SaveRegion) {
    if(kind==='Saves'){
      this.strike(saves[region ?? 'pad'])
      this.crowdSwell(0.25,0.8)
    } else {
      const hz=tones[kind]
      if(hz) this.strike(hz)
    }
  }

  post() { this.strike(1750,0.36) }
  menuClick() { this.strike(920,0.055) }

  constructor(private createContext:()=>AudioContext = ()=>new AudioContext()) {}
  private music?: GainNode
  private score?: GainNode
  private danger=false
  private menu=false
  private lastStride=0

  ambience(menu:boolean,danger:boolean) {
    if (!this.ctx || !this.score) return
    if (this.menu !== menu) {
      this.menu=menu
      this.score.gain.setTargetAtTime(menu?1:0,this.ctx.currentTime,0.12)
    }
    if (danger!==this.danger) {
      this.danger=danger
      if (danger) this.crowdSwell(0.23,2)
    }
  }

  private startMusic(ctx:AudioContext) {
    // Original eight-beat synth figure. A single reusable buffer avoids
    // scheduling voices on a wall timer when the tab is hidden.
    const notes=[110,165,220,247,165,147,165,123.47,98,147,196,220,147,123.47,147,165]
    const buffer=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate)
    const samples=buffer.getChannelData(0)
    for(let i=0;i<samples.length;i++){
      const time=i/ctx.sampleRate
      const t=time%0.25
      const phase=t*2*Math.PI*notes[Math.floor(time*4)]!
      const envelope=Math.min(1,t*120)*Math.min(1,(0.25-t)*60)*Math.exp(-10*t)
      samples[i]=0.13*envelope*(Math.sin(phase)+0.3*Math.sin(phase*2))
    }
    const source=ctx.createBufferSource()
    source.buffer=buffer
    source.loop=true
    this.score=ctx.createGain()
    this.score.gain.value=0
    source.connect(this.score).connect(this.music!)
    source.start()
  }

  private effects?: GainNode
  private fans?: GainNode
  private scraping = false

  skate(braking: boolean,speed=0) {
    if (!braking && speed>3 && this.ctx && this.ctx.currentTime-this.lastStride>2.8/speed) {
      this.lastStride=this.ctx.currentTime
      this.blade(false,speed)
    }
    if (braking && !this.scraping) this.blade(true,speed)
    this.scraping = braking
  }
  private blade(stop:boolean,speed:number) {
    const ctx=this.ctx
    if(!ready(ctx) || !this.effects) return
    const t=ctx.currentTime
    const duration=stop ? 0.32 : 0.14
    const noise=ctx.createBuffer(1,Math.ceil(duration*ctx.sampleRate),ctx.sampleRate)
    const data=noise.getChannelData(0)
    for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1
    const source=ctx.createBufferSource()
    source.buffer=noise
    const filter=ctx.createBiquadFilter()
    filter.type='bandpass'
    filter.frequency.setValueAtTime(stop?4000:1800,t)
    filter.frequency.exponentialRampToValueAtTime(stop?1000:3500,t+duration)
    const gain=ctx.createGain()
    gain.gain.setValueAtTime(0,t)
    gain.gain.linearRampToValueAtTime(stop?0.34:Math.min(0.2,speed*0.015),t+0.018)
    gain.gain.exponentialRampToValueAtTime(0.001,t+duration)
    source.connect(filter).connect(gain).connect(this.effects)
    source.start(t)
  }

  mix() {
    if (!this.master || !this.effects || !this.fans) return
    this.master.gain.value = volume('Master')
    this.effects.gain.value = volume('Effects')
    this.fans.gain.value = volume('Crowd')
    this.music!.gain.value = volume('Music')
  }

  strike(hz: number, duration = 0.085) {
    if (!ready(this.ctx) || !this.effects) return
    const osc = this.ctx.createOscillator()
    const gain = this.ctx.createGain()
    const now = this.ctx.currentTime
    osc.type = 'triangle'
    osc.frequency.value = hz
    osc.frequency.exponentialRampToValueAtTime(hz * 0.55, now + duration)
    gain.gain.value = 0.27
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration)
    osc.connect(gain).connect(this.effects)
    osc.start()
    osc.stop(now + duration)
  }

  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private crowdGain: GainNode | null = null

  private ensure(): AudioContext | null {
    if (this.ctx) return this.ctx
    try {
      this.ctx = this.createContext()
    } catch {
      return null
    }
    this.master = this.ctx.createGain()
    this.master.gain.value = 0.7
    const limiter=this.ctx.createDynamicsCompressor()
    limiter.threshold.value=-9
    limiter.ratio.value=16
    limiter.attack.value=0.002
    const ceiling=this.ctx.createWaveShaper()
    ceiling.curve=Float32Array.from({length:2049},(_,i)=>0.96*Math.tanh((i-1024)/960))
    this.master.connect(limiter).connect(ceiling).connect(this.ctx.destination)
    this.music=this.ctx.createGain()
    this.music.connect(this.master)
    this.startMusic(this.ctx)
    this.effects = this.ctx.createGain()
    this.fans = this.ctx.createGain()
    this.effects.connect(this.master)
    this.fans.connect(this.master)
    this.mix()
    this.startCrowdBed()
    return this.ctx
  }

  resume(): void {
    const ctx = this.ensure()
    if (ctx && ctx.state === 'suspended' && !('startRendering' in ctx)) void ctx.resume()
  }

  // continuous filtered-noise crowd murmur; swells on excitement
  private startCrowdBed(): void {
    const ctx = this.ctx!
    const len = 2 * ctx.sampleRate
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buffer.getChannelData(0)
    let last = 0
    for (let i = 0; i < len; i++) {
      // brown-ish noise
      last = (last + (Math.random() * 2 - 1) * 0.04) * 0.98
      data[i] = last * 4
    }
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.loop = true
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = 700
    bp.Q.value = 0.4
    this.crowdGain = ctx.createGain()
    this.crowdGain.gain.value = 0.05
    src.connect(bp).connect(this.crowdGain).connect(this.fans!)
    src.start()
  }

  crowdSwell(intensity = 0.35, seconds = 2.5): void {
    if (!this.ctx || !this.crowdGain) return
    const t = this.ctx.currentTime
    const g = this.crowdGain.gain
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(intensity, t + 0.25)
    g.exponentialRampToValueAtTime(0.05, t + seconds)
  }

  goalHorn(): void {
    const ctx = this.ensure()
    if (!ready(ctx)) return
    const t = ctx.currentTime
    for (const [freq, detune] of [
      [178, 0],
      [178, 8],
      [267, -6],
    ] as const) {
      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = freq
      osc.detune.value = detune
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.16, t + 0.05)
      g.gain.setValueAtTime(0.16, t + 1.3)
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.8)
      osc.connect(g).connect(this.effects!)
      osc.start(t)
      osc.stop(t + 1.9)
    }
    this.crowdSwell(0.5, 4)
  }

  whistle(): void {
    const ctx = this.ensure()
    if (!ready(ctx)) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.setValueAtTime(2350, t)
    // pea-whistle warble
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 28
    const lfoGain = ctx.createGain()
    lfoGain.gain.value = 160
    lfo.connect(lfoGain).connect(osc.frequency)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.05, t)
    g.gain.setValueAtTime(0.05, t + 0.35)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.45)
    osc.connect(g).connect(this.effects!)
    osc.start(t)
    lfo.start(t)
    osc.stop(t + 0.5)
    lfo.stop(t + 0.5)
  }

  // impact thud; sharper and louder with speed
  boardHit(speed: number, pan = 0): void {
    const ctx = this.ensure()
    if (!ready(ctx)) return
    const t = ctx.currentTime
    const dur = 0.09
    const buffer = ctx.createBuffer(1, Math.ceil(dur * ctx.sampleRate), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    impactNoise(data)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 300 + Math.min(speed, 40) * 60
    const g = ctx.createGain()
    g.gain.value = Math.min(0.5, 0.04 + speed * 0.012)
    const panner = ctx.createStereoPanner()
    panner.pan.value = Math.max(-1, Math.min(1, pan))
    src.connect(lp).connect(g).connect(panner).connect(this.effects!)
    src.start(t)
  }
}
