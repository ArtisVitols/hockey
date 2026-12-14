import { openGame,check } from './smoke.mjs'

const {browser,page}=await openGame(360,800)
try {
  await page.addInitScript(()=>{
    localStorage.setItem('hockey.Quality','1')
    const pad={mapping:'standard',axes:[-1,0,0,0],buttons:Array.from({length:16},()=>({pressed:false,value:0}))}
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]})
  })
  await page.goto('http://localhost:5173/?webgl=1&seed=1&manualClock&frames=2')
  await page.waitForFunction(()=>window.__game,null,{polling:200,timeout:120000})
  for(const [width,height] of [[360,800],[1280,720],[1920,1080]]){
    await page.setViewportSize({width,height})
    const sizes=await page.evaluate(()=>{
      const card=document.querySelector('#menu .menu-card')
      const details=card.querySelector('details')
      const sizes=[]
      for(const open of [false,true]){
        details.open=open
        sizes.push([card.clientWidth,card.scrollWidth,card.clientHeight,card.scrollHeight])
      }
      details.open=false
      return sizes
    })
    check('menu fits '+width,sizes.every(([w,sw,h])=>sw<=w && h<=height),sizes)
  }
  const trials=await page.evaluate(()=>{
    const game=window.__game
    const click=q=>document.querySelector(q).click()
    const key=code=>window.dispatchEvent(new KeyboardEvent('keydown',{code}))
    return ['1p','2p','demo','practice','shootout'].map((mode,i)=>{
      const duration=[60,180,300][i%3]
      const difficulty=['easy','medium','hard'][i%3]
      const rules=document.querySelector('[aria-label=Rules]')
      rules.selectedIndex=i%2
      rules.dispatchEvent(new Event('change'))
      click('#menu [data-group=difficulty] [data-v='+difficulty+']')
      click('#menu [data-group=period] [data-v="'+duration+'"]')
      click('#menu [data-mode="'+mode+'"]')
      const start=game.match()
      game.advance(4)
      let pulled=true
      if(mode==='2p'){
        key('F10')
        game.advance(0.1)
        pulled=Math.abs(game.goalie(1).z)===14
        key('F10')
        game.advance(0.1)
        pulled &&= Math.abs(game.goalie(1).x)>24
      }
      key('Escape')
      click('#pause-menu [data-action=exit]')
      click('dialog[open] [data-confirm]')
      const reset=game.match()
      const clean=game.actors().length===12 && reset.score.every(n=>n===0) &&
        game.statistics().Shots.every(n=>n===0) && !document.querySelector('#menu.hidden')
      return {mode,duration,difficulty,start,pulled,clean}
    })
  })
  for(const t of trials) check(t.mode,t.clean && t.pulled &&
    (['practice','shootout'].includes(t.mode)||t.start.clock===t.duration),t)
} finally { await browser.close() }
