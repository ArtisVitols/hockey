import {preview} from 'vite'
import {openGame,check} from './smoke.mjs'

const server=await preview({base:'/showcase/',preview:{host:'localhost',port:5193,strictPort:true}})
try {
  const {browser,page}=await openGame(480,360)
  try {
    const bad=[]
    let model=false
    page.on('requestfailed',request=>bad.push(request.url()))
    page.on('response',response=>{
      const url=new URL(response.url())
      if(!url.protocol.startsWith('http')) return
      if(!url.pathname.startsWith('/showcase/') || response.status()>=400) bad.push(url.pathname)
      if(url.pathname.endsWith('/xbot.glb') && response.ok()) model=true
    })
    await page.addInitScript(()=>localStorage.setItem('hockey.Quality','1'))
    await page.goto('http://localhost:5193/showcase/?webgl=1&seed=1&manualClock&frames=2')
    await page.waitForFunction(()=>window.__game,{},{timeout:120000,polling:200})
    check('nested model and textures',model && bad.length===0,bad)
    check('production lineup',await page.evaluate(()=>window.__game.actors().length===12))
  } finally {await browser.close()}
} finally {await server.close()}
