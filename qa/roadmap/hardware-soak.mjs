// T8. Keep this window foreground on a plugged-in test system for two hours.
import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {performance} from 'node:perf_hooks'
import {check} from '../../tools/smoke.mjs'

const tier=process.argv[2]
if(tier!=='Low' && tier!=='High') throw Error('Choose Low or High')
const high=tier==='High'
const server=await preview({preview:{host:'localhost',port:5195,strictPort:true}})
try {
  const browser=await chromium.launch({executablePath:chromium.executablePath(),headless:false})
  try {
    const sys=await browser.newBrowserCDPSession()
    const {gpu}=await sys.send('SystemInfo.getInfo')
    const renderer=gpu.auxAttributes.glRenderer
    if(!renderer || /swiftshader|llvmpipe|software/i.test(renderer)) throw Error('Physical GPU required')
    console.log({tier,renderer,devices:gpu.devices,version:browser.version()})
    const page=await browser.newPage({viewport:high?{width:1920,height:1080}:{width:1280,height:720}})
    page.on('pageerror',e=>check('page error',false,e.message))
    const cdp=await page.context().newCDPSession(page)
    await page.addInitScript(level=>{
      localStorage.setItem('hockey.Quality',level)
      let loops=0,hidden=false
      const timers=new Set()
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args){
        start.apply(this,args)
        if(this.loop){
          loops++
          this.addEventListener('ended',()=>loops--,{once:true})
        }
      }
      const clear=window.clearTimeout.bind(window)
      window.clearTimeout=window.clearInterval=id=>{timers.delete(id);clear(id)}
      for(const type of ['setTimeout','setInterval']){
        const schedule=window[type].bind(window)
        window[type]=(callback,ms,...args)=>{
          if(typeof callback!=='function') throw Error('String timers cannot be measured')
          const id=schedule(()=>{
            if(type==='setTimeout') timers.delete(id)
            callback.apply(window,args)
          },ms)
          timers.add(id)
          return id
        }
      }
      document.addEventListener('visibilitychange',()=>{hidden ||= document.hidden})
      window.counters=()=>({timers:timers.size,loops,hidden:hidden||document.hidden})
    },high?'3':'1')
    const url='http://localhost:5195/?seed=1&profile'+(process.env.WEBGL==='1'?'&webgl=1':'')
    await page.goto(url)
    await page.waitForFunction(()=>window.__game,null,{timeout:120000})
    await page.locator('#menu [data-mode=demo]').click()
    await page.waitForTimeout(30000)
    await page.evaluate(()=>window.__game.trace())
    const start=performance.now()
    const history=[]
    let games=0,frames=0,next=600000
    while(history.length<12){
      const state=await page.evaluate(()=>{
        const game=window.__game
        const {puck,teams}=game.formation()
        const points=[...teams.flat(),puck,game.goalie(0),game.goalie(1)]
        if(points.some(p=>!Number.isFinite(p.x+p.z))) throw Error('Nonfinite position')
        const trace=game.trace()
        if(trace.overflow || !trace.samples.every(Number.isFinite)) throw Error('Invalid frame trace')
        return {backend:trace.backend,tier:trace.tier,frames:trace.samples.length/4,
          ...game.resources(),...window.counters(),match:game.match()}
      })
      if(state.hidden || state.tier!==tier) throw Error('Interrupted hardware profile')
      frames+=state.frames
      if(state.match.phase==='game_over'){
        if(state.match.score[0]===state.match.score[1]) throw Error('Tied final score')
        await page.locator('dialog[open] .big').click()
        games++
      }
      const elapsed=performance.now()-start
      if(elapsed>=next){
        await cdp.send('HeapProfiler.collectGarbage')
        const {usedSize}=await cdp.send('Runtime.getHeapUsage')
        const {jsEventListeners}=await cdp.send('Memory.getDOMCounters')
        const sample={...state,elapsed,games,frames,usedSize,jsEventListeners}
        history.push(sample)
        console.log(JSON.stringify(sample))
        check('interval '+history.length,state.loops===2 && frames>0)
        frames=0
        next+=600000
      }
      await page.waitForTimeout(1000)
    }
    const first=history[0]
    for(const key of ['jsEventListeners','textures','geometries','timers','loops','usedSize']){
      const limit=first[key]*(key==='usedSize'?1.1:1)
      check(key,history.every(row=>row[key]<=limit))
    }
    check('completed matches',games>0,games)
  } finally {await browser.close()}
} finally {await server.close()}
