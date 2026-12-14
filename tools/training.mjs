import { openGame, check } from './smoke.mjs'
const { browser, page } = await openGame(800, 600)
try {
  await page.goto('http://localhost:5173/?webgl=1&seed=1&manualClock&frames=2')
  await page.waitForFunction(()=>window.__game, null, {polling:200,timeout:90000})
  const advance = seconds => page.evaluate(s=>window.__game.advance(s),seconds)
  for (const scheme of ['mouse','classic','pad']) {
    await page.evaluate(scheme => {
      const click = q => document.querySelector(q).click()
      click(`#menu [data-group=controls] [data-v="${scheme==='pad'?'mouse':scheme}"]`)
      document.querySelector('#drill').value='guarded'
      click('[data-mode=practice]')
      if (scheme==='pad') {
        window.pad = {mapping:'standard',axes:[0,0,0,0],buttons:[{pressed:false}]}
        Object.defineProperty(navigator,'getGamepads',{value:()=>[window.pad], configurable:true})
      }
    },scheme)
    if (scheme==='pad') {
      const counts=await page.evaluate(()=>{
        const game=window.__game
        const first=window.pad
        first.index=0
        first.buttons[0].pressed=true
        game.advance(0.35)
        window.pad={...first,index:1,buttons:[{pressed:false}]}
        game.advance(0.5)
        const afterSwap=game.statistics().Shots[0]
        window.pad.buttons[0].pressed=true
        game.advance(0.1)
        window.pad.buttons[0].pressed=false
        game.advance(0.8)
        return [afterSwap,game.statistics().Shots[0]]
      })
      check('pad handoff cancels charge and accepts next press',counts[0]===0 && counts[1]===1,counts)
      await page.keyboard.press('KeyT')
    }
    const trials = []
    for (let i=0;i<10;i++) {
      if (i) await page.keyboard.press('KeyN')
      const aim = await page.evaluate(()=>{
        const game = window.__game
        const target = game.player().z > 0 ? -0.75 : 0.75
        const screen = game.project(26.5,target)
        return {screen, slope:(target-game.puck().z)/(26.5-game.puck().x)}
      })
      if (scheme==='classic') await page.keyboard.press('KeyD')
      if (scheme==='mouse') await page.mouse.click(aim.screen.x,aim.screen.z)
      if (scheme==='pad') {
        await page.evaluate(slope=>{
          window.pad.axes=[0,0,1,slope]
          window.pad.buttons[0].pressed=true
        },aim.slope)
        await advance(0.05)
        await page.evaluate(()=>window.pad.buttons[0].pressed=false)
      }
      await advance(0.8)
      trials.push(await page.evaluate(()=>{
        const stats = window.__game.statistics()
        return [stats.Shots[0],stats.Goals[0],stats.Saves[1],stats.Misses[0],stats.Interceptions[1]]
      }))
    }
    console.log(scheme,'shots/goals/saves/misses/interceptions',JSON.stringify(trials))
    check('one release per trial',trials.every(t=>t[0]===1))
    check('guarded scoring',trials.some(t=>t[1]===1))
    await page.keyboard.press('Escape')
    await page.evaluate(()=>document.querySelector('#pause-menu [data-action=exit]').click())
    await page.evaluate(()=>document.querySelector('dialog[open] [data-confirm]').click())
    check('reset',await page.evaluate(()=>window.__game.match().phase==='faceoff_setup'))
  }
  const contest=await page.evaluate(()=>{
    const game=window.__game
    const click=q=>document.querySelector(q).click()
    click('[data-mode=shootout]')
    game.advance(1.2)
    const active=game.resources().actors
    game.advance(480)
    const finished=game.match()
    click('dialog[open] button.big')
    game.advance(1.2)
    const rematch=game.match()
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}))
    click('#pause-menu [data-action=exit]')
    click('dialog[open] [data-confirm]')
    click('[data-mode="1p"]')
    return {active,finished,rematch,actors:game.resources().actors,reset:game.match()}
  })
  check('shootout completion',contest.active===2 && contest.finished.phase==='game_over' &&
    contest.finished.score[0]!==contest.finished.score[1],contest)
  check('shootout rematch and exit',contest.rematch.phase==='play' &&
    contest.rematch.score.every(v=>v===0) && contest.actors===12 && contest.reset.phase==='faceoff_setup')
} finally { await browser.close() }
