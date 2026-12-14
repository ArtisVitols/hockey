// Feed a real team decision and the same wrist target from a mouse tap
// through the practice world. Record each step until the puck leaves.
import {createServer} from 'vite'
import {openGame,check} from '../../tools/smoke.mjs'
const server=await createServer({server:{port:5197,strictPort:true,hmr:false}})
await server.listen()
try {
  const {browser,page}=await openGame(480,360)
  try {
    await page.route('**/src/main.ts*',async route=>{
      const response=await route.fetch()
      const source=await response.text()
      const marker='window.__game = {'
      if(!source.includes(marker)) throw Error('Vite entry point changed')
      await route.fulfill({response,body:source.replace(marker,`
        window.teamDecision=()=>{
          session.brains[0].update(1/120,true,null)
          const plan=world.preparing
          return plan && {x:plan.x,z:plan.z,kind:plan.kind}
        }
        window.physicsSample=()=>[
          ...world.puck.pos.toArray(),...world.puck.vel.toArray(),
          ...controlled.pos.toArray(),controlled.heading,controlled.stickOffset,
          Number(world.possession.owner===controlled),window.__game.statistics().Shots[0]
        ]
      `+marker)})
    })
    await page.addInitScript(()=>localStorage.setItem('hockey.assist','off'))
    await page.goto('http://localhost:5197/?manualClock&frames=2&webgl=1&seed=2',{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.teamDecision && document.querySelector('#backend-badge')?.textContent.includes('stopped'),null,{timeout:120000,polling:200})
    const rows=await page.evaluate(()=>{
      const game=window.__game
      document.querySelector('#menu [data-group=controls] [data-v=mouse]').click()
      document.querySelector('#drill').value='open'
      document.querySelector('[data-mode=practice]').click()
      const key=code=>{
        for(const type of ['keydown','keyup']) window.dispatchEvent(new KeyboardEvent(type,{code}))
      }
      const trace=()=>Array.from({length:15},()=>{
        game.advance(1/120)
        return window.physicsSample()
      })
      const rows=[]
      for(let lane=0;lane<10;lane++){
        if(lane) key('KeyN')
        // Only point-blank lanes guarantee an immediate shooting decision.
        const {x,z}=game.player()
        if(Math.hypot(26.5-x,z)>=7) continue
        const plan=window.teamDecision()
        if(plan?.kind!=='wrist') throw Error('Expected wrist in lane '+lane+' '+JSON.stringify(plan))
        const team=trace()
        key('KeyT')
        const screen=game.project(plan.x,plan.z)
        for(const type of ['pointerdown','pointerup'])
          window.dispatchEvent(new PointerEvent(type,{button:0,clientX:screen.x,clientY:screen.z}))
        const player=trace()
        const delta=Math.max(...team.flatMap((values,tick)=>values.map((v,i)=>Math.abs(v-player[tick][i]))))
        rows.push({lane,plan,delta,team:team.map(s=>s.at(-1)),player:player.map(s=>s.at(-1))})
      }
      return rows
    })
    check('all six point-blank lanes',rows.length===6)
    for(const row of rows) check('AI and pointer '+row.lane,row.delta<1e-6 &&
      row.team.every((n,i)=>n===Number(i>=8)) && row.player.every((n,i)=>n===Number(i>=8)),JSON.stringify(row))
  } finally {await browser.close()}
} finally {await server.close()}
