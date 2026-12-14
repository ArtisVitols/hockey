import {createServer} from 'vite'
import {openGame,check} from '../../tools/smoke.mjs'

const server=await createServer({server:{port:5195,strictPort:true,hmr:false}})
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
        window.readShot = () => ({
          velocity:world.puck.vel.toArray(), kind:world.lastShot,
          aim:shotAim(), charge:Math.max(pad.shootCharge,activeInput().shootCharge),
          count:window.__game.statistics().Shots[0]
        })
      `+marker)})
    })
    await page.goto('http://localhost:5195/?manualClock&frames=2&webgl=1&seed=1',{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.readShot && document.querySelector('#backend-badge')?.textContent.includes('stopped'),null,{timeout:120000,polling:200})
    const results=await page.evaluate(()=>{
      const game=window.__game
      const click=q=>document.querySelector(q).click()
      function key(code,down){
        window.dispatchEvent(new KeyboardEvent(down?'keydown':'keyup',{code}))
      }
      const pad={index:1,id:'fixture',mapping:'standard',axes:[0,0,1,0],buttons:[{pressed:false,value:0}]}
      Object.defineProperty(navigator,'getGamepads',{value:()=>[null,pad]})
      const rows=[]
      for(const ticks of [1,23,24,29,48,96]){
        const row={ticks}
        for(const scheme of ['classic','mouse','pad']){
          click('#menu [data-group=controls] [data-v="'+(scheme==='classic'?'classic':'mouse')+'"]')
          document.querySelector('#drill').value='open'
          click('[data-mode=practice]')
          const press=down=>{
            if(scheme==='classic') key('Space',down)
            else if(scheme==='mouse'){
              const p=game.project(row.classic.aim.x,row.classic.aim.z)
              window.dispatchEvent(new PointerEvent(down?'pointerdown':'pointerup',{button:0,clientX:p.x,clientY:p.z}))
            } else {
              const puck=game.puck()
              const angle=Math.atan2(row.classic.aim.z-puck.z,row.classic.aim.x-puck.x)
              pad.axes=[0,0,Math.cos(angle),Math.sin(angle)]
              pad.buttons[0].pressed=down
            }
          }
          press(true)
          game.advance(ticks/120)
          const {charge,aim}=window.readShot()
          press(false)
          let delay=0
          do {game.advance(1/120); delay++} while(!window.readShot().count && delay<40)
          const {velocity,kind}=window.readShot()
          game.advance(0.5)
          row[scheme]={charge,aim,delay,kind,velocity,count:window.readShot().count}
          key('Escape',true)
          key('Escape',false)
          click('#pause-menu [data-action=exit]')
          click('dialog[open] [data-confirm]')
        }
        rows.push(row)
      }
      return rows
    })
    for(const row of results){
      const base=row.classic
      check('shot parity '+row.ticks,[base,row.mouse,row.pad].every(s=>
        s.count===1 && s.delay===base.delay && s.kind===(row.ticks<24?'wrist':'slap') &&
        Math.abs(s.charge-row.ticks/96)<1e-9 &&
        s.velocity.every((v,i)=>Math.abs(v-base.velocity[i])<1e-6)),JSON.stringify(row))
    }
  } finally {await browser.close()}
} finally {await server.close()}
