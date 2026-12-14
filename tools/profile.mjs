import {chromium} from 'playwright-core'
import {preview} from 'vite'
import {check} from './smoke.mjs'
import {cpus} from 'node:os'

const level=process.argv[2]??'probe'
if(!['probe','Low','High'].includes(level)) throw Error('Choose probe, Low or High')
const probe=level==='probe'
const high=level==='High'
const viewport=probe?{width:400,height:300}:high?{width:1920,height:1080}:{width:1280,height:720}
const server=await preview({preview:{host:'localhost',port:5194,strictPort:true}})
try {
  const browser=await chromium.launch({executablePath:chromium.executablePath(),headless:probe,
    args:probe?['--use-angle=swiftshader']:[]})
  try {
    const sys=await browser.newBrowserCDPSession()
    const {gpu}=await sys.send('SystemInfo.getInfo')
    const renderer=gpu.auxAttributes.glRenderer
    console.log({level,viewport,cpu:cpus()[0].model,renderer,devices:gpu.devices,version:browser.version()})
    if(!probe && (!renderer || /swiftshader|llvmpipe|software/i.test(renderer))) throw Error('Hardware profile cannot use software rasterization')
    for(let trial=1;trial<=(probe?1:3);trial++){
      const page=await browser.newPage({viewport})
      page.on('pageerror',err=>check('page error',false,err.message))
      await page.addInitScript(index=>localStorage.setItem('hockey.Quality',index),high?'3':'1')
      const start=Date.now()
      const webgl=probe||process.env.WEBGL==='1'
      await page.goto('http://localhost:5194/?profile&ai=1&seed=1'+(webgl?'&webgl=1':'')+(probe?'&frames=3':''))
      await page.waitForFunction(()=>window.__game,null,{polling:200,timeout:120000})
      const startup=Date.now()-start
      if(probe){
        await page.waitForFunction(()=>document.querySelector('#backend-badge')?.textContent.includes('stopped'),null,{timeout:150000,polling:200})
      }else{
        await page.waitForTimeout(30000)
        await page.evaluate(()=>window.__game.trace())
        await page.waitForTimeout(300000)
      }
      const result=await page.evaluate(()=>({trace:window.__game.trace(),resources:window.__game.resources(),match:window.__game.match(),hidden:document.hidden}))
      const {samples,overflow,backend,tier}=result.trace
      const frames=[],cpu=[],draws=[]
      for(let i=0;i<samples.length;i+=4){
        frames.push(samples[i])
        cpu.push(samples[i+1])
        draws.push(samples[i+2])
      }
      const percentile=(a,q)=>a.sort((x,y)=>x-y)[Math.ceil(a.length*q)-1]
      const fps=1000/percentile(frames,0.5)
      const p95=percentile(frames,0.95)
      const slow=frames.filter(f=>f>(high?50:100)).length/frames.length
      const cpu95=percentile(cpu,0.95)
      const dropped=samples.at(-1)-samples[3]
      console.log({trial,backend,tier,startup,frames:frames.length,fps,p95,p99:percentile(frames,0.99),slow,cpu95,
        draws:percentile(draws,0.5),dropped,resources:result.resources,match:result.match})
      check('trace integrity',!overflow && !result.hidden && samples.every(Number.isFinite) &&
        tier===(high?'High':'Low') && draws.some(n=>n>0) && (probe?frames.length===3:frames.reduce((x,y)=>x+y,0)>=299000))
      if(!probe){
        console.log('raw frameMs/cpuMs/drawCalls/cumulativeDroppedSeconds',JSON.stringify(samples))
        check('hardware trace '+trial,fps>=(high?60:30) && p95<=(high?20:40) && slow<0.01 && cpu95<2 && result.match.score.some(Boolean))
      }
      await page.close()
    }
  } finally {await browser.close()}
} finally {await server.close()}
