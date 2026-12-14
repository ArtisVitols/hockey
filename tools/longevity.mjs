import {openGame,check} from './smoke.mjs'
import {createServer} from 'vite'

const port=Number(process.env.PORT ?? 5189)
const server=await createServer({server:{host:'localhost',port,strictPort:true,hmr:false}})
await server.listen()
const {browser,page}=await openGame(400,300)
try {
  const cdp=await page.context().newCDPSession(page)
  const start=Date.now()
  await page.addInitScript(()=>{
    localStorage.setItem('hockey.Quality','1')
    const timers=new Set()
    let loops=0
    const timeout=window.setTimeout.bind(window)
    const interval=window.setInterval.bind(window)
    const clear=window.clearTimeout.bind(window)
    window.setTimeout=(fn,ms,...args)=>{
      if(typeof fn!=='function') return timeout(fn,ms,...args)
      const id=timeout(()=>{ timers.delete(id); fn.apply(window,args) },ms)
      timers.add(id)
      return id
    }
    window.setInterval=(...args)=>{
      const id=interval(...args)
      timers.add(id)
      return id
    }
    window.clearInterval=window.clearTimeout=id=>{ timers.delete(id); clear(id) }
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      start.apply(this,args)
      if(this.loop){
        loops++
        this.addEventListener('ended',()=>loops--,{once:true})
      }
    }
    window.resourceCounts=()=>({timers:timers.size,loops})
  })
  await page.goto(`http://localhost:${port}/?webgl=1&seed=1&manualClock&frames=2`)
  await page.waitForFunction(()=>window.__game,{},{polling:200,timeout:120000})
  console.log('startup ms',Date.now()-start)
  const samples=[]
  for(let cycle=1;cycle<=100;cycle++){
    await page.evaluate(cycle=>{
      const click=q=>document.querySelector(q).click()
      const choose=(q,i)=>{
        const el=document.querySelector(q)
        el.selectedIndex=i
        el.dispatchEvent(new Event('change'))
      }
      const game=window.__game
      choose('[aria-label=Home]',cycle%4)
      click('#menu [data-group=period] [data-v="60"]')
      click('#menu [data-mode=demo]')
      game.advance(3)
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}))
      click('#restart')
      click('dialog[open] [data-confirm]')
      if(game.match().clock!==60) throw Error('restart failed')
      game.advance(1000)
      if(game.match().phase!=='game_over') throw Error('incomplete match')
      click('dialog[open] button.big')
      window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}))
      click('#pause-menu [data-action=exit]')
      click('dialog[open] [data-confirm]')
      if(game.match().score.some(Boolean)) throw Error('score leaked')
    },cycle)
    await page.waitForFunction(()=>!document.querySelector('dialog'),null,{polling:50,timeout:150000})
    await cdp.send('HeapProfiler.collectGarbage')
    const {usedSize}=await cdp.send('Runtime.getHeapUsage')
    const {jsEventListeners}=await cdp.send('Memory.getDOMCounters')
    const resources=await page.evaluate(()=>({...window.__game.resources(),...window.resourceCounts()}))
    const sample={cycle,usedSize,jsEventListeners,...resources}
    samples.push(sample)
    console.log(JSON.stringify(sample))
  }
  check('single crowd and music beds',samples.every(s=>s.loops===2))
  function median(from,key){
    const values=samples.slice(from,from+10).map(row=>row[key]).sort((a,b)=>a-b)
    return (values[4]+values[5])/2
  }
  for(const key of ['usedSize','jsEventListeners','textures','geometries','actors','timers','loops']){
    const before=median(10,key),after=median(90,key)
    check(key,after<=before*(key==='usedSize'?1.1:1),{before,after})
  }
} finally {await browser.close();await server.close()}
