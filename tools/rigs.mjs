import {openGame,check} from './smoke.mjs'
for(const fallback of [false,true]){
  const {browser,page}=await openGame(480,360)
  try {
    let failed=false
    if(fallback) await page.route('**/assets/models/skater.glb',route=>{failed=true;return route.abort()})
    await page.addInitScript(()=>localStorage.setItem('hockey.Quality','1'))
    await page.goto('http://localhost:5173/?webgl=1&menu=0&camview=close&seed=1&manualClock&frames=2')
    await page.waitForFunction(()=>window.__game,{},{timeout:90000,polling:200})
    await page.waitForFunction(()=>document.querySelector('#backend-badge')?.textContent.includes('stopped'),{},{timeout:90000,polling:200})
    await page.screenshot({timeout:150000,path:'/tmp/hockey-rig-'+(fallback?'fallback':'model')+'.png'})
    check('forced model failure '+fallback,failed===fallback)
    const actors=await page.evaluate(()=>window.__game.actors())
    check('active lineup',actors.length===12 && actors.every(b=>b.sweater && b.visible),actors)
  } finally {await browser.close()}
}
