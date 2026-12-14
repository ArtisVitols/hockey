// Compare identical seeded crowd beds with and without a danger transition.
import {createServer} from 'vite'
import {openGame,check} from '../../tools/smoke.mjs'
const server=await createServer({server:{port:5196,strictPort:true,hmr:false}})
await server.listen()
try {
  const {browser,page}=await openGame(320,200)
  try {
    await page.goto('http://localhost:5196/src/audio/sound.ts')
    const rows=await page.evaluate(async()=>{
      const {Sound}=await import('/src/audio/sound.ts')
      const {RandomStream}=await import('/src/core/random.ts')
      const rate=48000
      for(const bus of ['Master','Effects','Music','Crowd']) localStorage.setItem('mix.'+bus,['Master','Crowd'].includes(bus)?'1':'0')
      async function render(seed,danger){
        const ctx=new OfflineAudioContext(1,rate*4,rate)
        const sound=new Sound(()=>ctx)
        const random=Math.random
        try {
          Math.random=new RandomStream(seed).next
          sound.resume()
        } finally { Math.random=random }
        let calls=0
        const original=sound.crowdSwell.bind(sound)
        sound.crowdSwell=(...args)=>{calls++; original(...args)}
        const enter=ctx.suspend(0.5),leave=ctx.suspend(1.0)
        const result=ctx.startRendering()
        await enter
        const start=Math.round(ctx.currentTime*rate)
        for(let i=0;i<30;i++) sound.ambience(false,danger)
        await ctx.resume()
        await leave
        sound.ambience(false,false)
        await ctx.resume()
        return {start,calls,data:(await result).getChannelData(0)}
      }
      const rows=[]
      for(let seed=1;seed<=10;seed++){
        const baseline=await render(seed,false)
        const {start,calls,data}=await render(seed,true)
        let first=-1,pre=0,peak=0
        for(let i=0;i<data.length;i++){
          const delta=Math.abs(data[i]-baseline.data[i])
          if(i<start) pre=Math.max(pre,delta)
          else if(first<0 && delta>0.001) first=i-start
          peak=Math.max(peak,Math.abs(data[i]))
        }
        const ratio=(from,to)=>{
          let a=0,b=0
          for(let i=from*rate;i<to*rate;i++){
            a+=data[i]**2
            b+=baseline.data[i]**2
          }
          return Math.sqrt(a/b)
        }
        rows.push({seed,calls,baselineCalls:baseline.calls,pre,first,peak,rise:ratio(.75,1),settled:ratio(3,4)})
      }
      return rows
    })
    for(const row of rows) check('danger '+row.seed,row.calls===1 && row.baselineCalls===0 && row.pre===0 &&
      row.first>=0 && row.first<=3840 && row.peak<1 && row.rise>2 && Math.abs(row.settled-1)<0.02,JSON.stringify(row))
  } finally {await browser.close()}
} finally {await server.close()}
