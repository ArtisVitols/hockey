import { openGame,check } from './smoke.mjs'
const {browser,page}=await openGame(320,200)
try {
  await page.goto('http://localhost:5173/src/audio/sound.ts')
  const rows=await page.evaluate(async()=>{
    const {Sound}=await import('/src/audio/sound.ts')
    const rows=[]
    for(const enabled of ['silent','Music','Effects','Crowd','all']){
      const ctx=new OfflineAudioContext(2,48000*3,48000)
      for(const bus of ['Music','Effects','Crowd']) localStorage.setItem('mix.'+bus,String(Number(bus===enabled || enabled==='all')))
      localStorage.setItem('mix.Master','1')
      const audio=new Sound(()=>ctx)
      audio.resume()
      audio.ambience(true,true)
      for(let n=0;n<10;n++){
        audio.goalHorn()
        audio.whistle()
        audio.boardHit(32)
        audio.strike(920)
      }
      const rendered=await ctx.startRendering()
      const data=rendered.getChannelData(0)
      let peak=0,run=0,longest=0
      for(const value of data){
        peak=Math.max(peak,Math.abs(value))
        run=Math.abs(value)>=1?run+1:0
        longest=Math.max(longest,run)
      }
      rows.push({enabled,peak,longest})
    }
    return rows
  })
  for(const {enabled,peak,longest} of rows){
    check(enabled,Number.isFinite(peak) && (enabled==='silent'?peak<=0.001:peak>0.001 && peak<1) && longest<480,{peak,longest})
  }
} finally {await browser.close()}
