import { openGame, check } from './smoke.mjs'
import assert from 'node:assert/strict'
const { browser, page } = await openGame(720, 480)
try {
  page.on('console',m=>{if(m.type()==='error')check('console', false, m.text())})
  const errors = []
  page.on('pageerror', e => {console.error(e);errors.push(e.message)})
  await page.goto('http://localhost:5173/?webgl=1&seed=1&manualClock&frames=2')
  await page.waitForFunction(()=>window.__game !== undefined, null, {polling:200, timeout:90000})
  const result = await page.evaluate(()=>{
    const click = q => document.querySelector(q).click()
    const game = window.__game
    const home = document.querySelector('[aria-label=Home]')
    const away = document.querySelector('[aria-label=Away]')
    const uniforms = ['#0a3a7c','#b01020','#008661','#ffaa18','#1b1f27','#f1f4f7','#5a2d82','#e8541e']
    let pairings=0
    for (let a=0;a<8;a++) for(let b=0;b<8;b++) {
      if (a===b) continue
      for(const [select,index] of [[home,a],[away,b]]) {
        select.selectedIndex=index
        select.dispatchEvent(new Event('change'))
      }
      const shirts = [...document.querySelectorAll('.uniform')].map(node=>node.style.getPropertyValue('--shirt').trim())
      if(shirts.length!==2 || shirts[0]!==uniforms[a] || shirts[1]!==uniforms[b]) throw Error('uniform mismatch '+a+'/'+b)
      pairings++
    }
    away.selectedIndex=1
    away.dispatchEvent(new Event('change'))
    home.selectedIndex = 2
    home.dispatchEvent(new Event('change'))
    click('#menu [data-mode="1p"]')
    game.advance(6)
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}))
    click('#restart')
    click('dialog[open] [data-cancel]')
    if(game.match().clock===180) throw Error('restart cancel lost progress')
    click('#restart')
    click('dialog[open] [data-confirm]')
    const clock = game.match().clock
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}))
    click('#pause-menu [data-action=exit]')
    click('dialog[open] [data-confirm]')
    click('#menu [data-group=period] [data-v="60"]')
    click('#menu [data-mode=demo]')
    game.advance(1000)
    const stats = game.statistics()
    const score = game.match().score
    const line=document.querySelector('#sb-live').textContent
    const {Shots,Saves,Completed,Passes}=stats
    const expected='SHOTS '+Shots.join('–')+' · SV '+Saves.join('–')+' · PASS '+Completed[0]+'/'+Passes[0]+' '+Completed[1]+'/'+Passes[1]
    if(!line.endsWith(expected)) throw Error('HUD mismatch '+line+' vs '+expected)
    const rows=[...document.querySelectorAll('dialog[open] .fixture')]
    for(const [name,values] of Object.entries(stats)){
      const row=rows.find(node=>node.childNodes[1]?.textContent===name)
      const actual=Array.from(row?.querySelectorAll('b')??[],node=>Number(node.textContent))
      if(JSON.stringify(actual)!==JSON.stringify(values.map(Math.round))) throw Error('result mismatch '+name)
    }
    const final = document.querySelector('dialog[open]')?.textContent
    click('dialog[open] button')
    return {clock, final, match:game.match(),pairings,stats,score}
  })
  console.log(result,errors)
  assert.equal(result.pairings,56)
  assert.deepEqual(result.stats.Goals,result.score)
  for(const team of [0,1]){
    let sum=0
    for(const [key,row] of Object.entries(result.stats)) if(/^(Period |OT |SO decision)/.test(key)) sum+=row[team]
    assert.equal(sum,result.score[team])
  }
  assert.equal(result.clock,180)
  assert.match(result.final,/AURORA/)
  assert.equal(result.match.clock,60)
  assert.deepEqual(result.match.score,[0,0])
  assert.deepEqual(errors,[])
} finally { await browser.close() }
