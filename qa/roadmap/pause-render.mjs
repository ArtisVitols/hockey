// Run against the development server. Observe Vite's live scene without
// exposing private animation or simulation state in the shipped application.
import { openGame, check } from '../../tools/smoke.mjs'
const { browser, page } = await openGame(320,240)
try {
  await page.route('**/src/main.ts*', async route => {
    const response = await route.fetch()
    const source = await response.text()
    const marker = 'window.__game = {'
    if (!source.includes(marker)) throw Error('Vite entry point changed')
    const probe = `
      window.pauseSnapshot = () => {
        const pose = [], actions = [], bodies = []
        for (const body of world.skaters) {
          const {group,anim} = visuals.get(body)
          group.traverse(node => pose.push(...node.matrixWorld.elements))
          actions.push([anim.mixer.time,...Object.values(anim.shots).flatMap(shot=>[shot.time,shot.isRunning()]),
            anim.stroke?.kind,anim.stroke?.time,anim.fallTimer,anim.kneelTimer])
          bodies.push([body.pos,body.vel,body.stunTimer,body.pokeCooldown,body.checkCooldown,body.dekeCooldown])
        }
        return {pose,actions,bodies,clock:window.__game.match(),elapsed:session.elapsed,
          puck:[world.puck.pos,world.puck.vel,puckMesh.position],bannerUntil,
          banner:[banner.textContent,banner.className],goalAt,
          lights:Array.from(goalLights.values(), light=>light.intensity)}
      }
      window.restartState = () => ({
        pulled:!goalieBrains[0].enabled, home:teamSkaters[0].length,
        blockers:world.blockers.size, charge:activeInput().shootCharge,
        queued:!!queued.shot, preparing:!!world.preparing, held:activeInput().intent.shootHeld,
        passes:window.__game.passStats(), score:window.__game.match().score,
        elapsed:session.elapsed, bannerUntil, celebration:Number.isFinite(goalAt),
        timers:world.skaters.some(b=>b.stunTimer || b.checkCooldown || b.pokeCooldown || b.dekeCooldown)
      })
      window.renderCount = () => frameCount
    `
    await route.fulfill({response,body:source.replace(marker,probe+marker)})
  })
  await page.addInitScript(()=>localStorage.setItem('hockey.Quality','1'))
  await page.goto('http://localhost:5173/?manualClock&webgl=1&seed=1',{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.pauseSnapshot,null,{timeout:90000})
  const freeze = async stage => {
    await page.keyboard.press('Escape')
    const result = await page.evaluate(async () => {
      const frame = () => new Promise(resolve=>requestAnimationFrame(()=>resolve()))
      await frame()
      const start = performance.now(), count = window.renderCount()
      const snapshot = () => JSON.parse(JSON.stringify(window.pauseSnapshot()))
      const before = snapshot()
      window.__game.advance(5)
      const changes = new Set()
      do {
        await frame()
        const after = snapshot()
        for (const key of Object.keys(before))
          if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) changes.add(key)
      } while (performance.now()-start < 5000 || window.renderCount()-count < 3)
      return {ms:performance.now()-start,frames:window.renderCount()-count,changes:[...changes],
        shot:before.actions.find(a=>a[2]),lights:before.lights,banner:before.banner,clock:before.clock,
        visible:!document.querySelector('#pause-menu').classList.contains('hidden')}
    })
    check(stage+' frozen',result.visible && result.changes.length===0,result)
    check(stage+' active',stage==='shot' ? !!result.shot :
      result.lights.includes(60) && result.banner[0]==='GOAL!' && result.banner[1].includes('show'))
    await page.keyboard.press('Escape')
  }
  await page.evaluate(()=>{
    document.querySelector('#menu [data-group=controls] [data-v=classic]').click()
    document.querySelector('#drill').value='guarded'
    document.querySelector('[data-mode=practice]').click()
  })
  await page.keyboard.press('KeyD')
  await page.evaluate(()=>window.__game.advance(0.1))
  await freeze('shot')
  await page.evaluate(()=>window.__game.advance(1))
  await freeze('goal')
  check('celebration expires on resume',await page.evaluate(async ()=>{
    window.__game.advance(5)
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())))
    const s = window.pauseSnapshot()
    return s.lights.every(i=>i===0) && !s.banner[1].includes('show')
  }))
  const restart = await page.evaluate(()=>{
    const click = q => document.querySelector(q).click()
    const key = code => window.dispatchEvent(new KeyboardEvent('keydown',{code}))
    key('Escape')
    click('#pause-menu [data-action=exit]')
    click('dialog[open] [data-confirm]')
    click('#menu [data-mode="1p"]')
    const initial = window.restartState()
    const game = window.__game
    const up = code => window.dispatchEvent(new KeyboardEvent('keyup',{code}))
    for (let i=0;i<400 && !game.hasPossession();i++) {
      const dx=game.puck().x-game.player().x, dz=game.puck().z-game.player().z
      const keys=[]
      if (Math.abs(dx)>.25) keys.push(dx>0?'ArrowRight':'ArrowLeft')
      if (Math.abs(dz)>.25) keys.push(dz>0?'ArrowDown':'ArrowUp')
      if (Math.hypot(dx,dz)<1.6) keys.push('KeyD')
      keys.forEach(key)
      for (let j=0;j<12 && !game.hasPossession();j++) game.advance(1/120)
      keys.forEach(up)
    }
    if (!game.hasPossession()) throw Error('Could not establish possession')
    key('F9')
    key('Space')
    window.__game.advance(1/120)
    const dirty = window.restartState()
    key('Escape')
    click('#restart')
    click('dialog[open] [data-confirm]')
    return {initial,dirty,reset:window.restartState()}
  })
  check('restart after pull and charge',restart.dirty.pulled && restart.dirty.home===6 &&
    restart.dirty.charge>0 && restart.initial.home===5 && restart.initial.blockers===2 &&
    JSON.stringify(restart.initial)===JSON.stringify(restart.reset),restart)
} finally { await browser.close() }
