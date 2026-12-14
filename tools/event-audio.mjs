import {openGame,check} from './smoke.mjs'
const {browser,page}=await openGame(320,200)
try {
  await page.goto('http://localhost:5173/src/audio/sound.ts')
  const rows=await page.evaluate(async()=>{
    const {Sound}=await import('/src/audio/sound.ts')
    const events={
      skate:s=>s.skate(false,9),stop:s=>s.skate(true),
      pass:s=>s.action('Passes'),shot:s=>s.action('Shots'),check:s=>s.action('Hits'),
      boards:s=>s.boardHit(30),post:s=>s.post(),
      pad:s=>s.action('Saves','pad'),glove:s=>s.action('Saves','glove'),blocker:s=>s.action('Saves','blocker'),
      whistle:s=>s.whistle(),horn:s=>s.goalHorn(),menu:s=>s.menuClick(),
      crowd:s=>s.ambience(false,true),music:s=>s.ambience(true,false),
    }
    const rows=[]
    for(const [name,play] of Object.entries(events)){
      const bus=name==='music'?'Music':name==='crowd'?'Crowd':'Effects'
      const samples=[]
      for(let repeat=0;repeat<=10;repeat++){
        localStorage.setItem('mix.Master','1')
        for(const channel of ['Music','Effects','Crowd']) localStorage.setItem('mix.'+channel,channel===bus && repeat?'1':'0')
        const ctx=new OfflineAudioContext(1,48000*3,48000)
        const audio=new Sound(()=>ctx)
        audio.resume()
        // Schedule after a real offline pause so a stride has enough elapsed time.
        const pause=ctx.suspend(0.5)
        const result=ctx.startRendering()
        await pause
        const start=Math.round(ctx.currentTime*48000)
        play(audio)
        await ctx.resume()
        const data=(await result).getChannelData(0)
        let peak=0,first=-1,run=0,longest=0
        for(let i=start;i<data.length;i++){
          const level=Math.abs(data[i])
          if(first<0 && level>0.001) first=i-start
          peak=Math.max(peak,level)
          run=level>=1?run+1:0
          longest=Math.max(longest,run)
        }
        samples.push({peak,first,longest})
      }
      rows.push({name,bus,samples})
    }
    return rows
  })
  for(const {name,bus,samples} of rows){
    const [muted,...live]=samples
    check(name+' '+bus,muted.peak<=0.001 && live.every(s=>s.first>=0 && s.first<=3840 &&
      s.peak<1 && s.longest<480),JSON.stringify(samples))
  }
} finally {await browser.close()}
