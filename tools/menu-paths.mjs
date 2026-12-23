import {openGame,check} from './smoke.mjs'

const {browser,page}=await openGame(640,480)
try {
  await page.goto('http://localhost:5173/src/ui/navigation.ts')
  const mount=()=>page.evaluate(async()=>{
    document.body.innerHTML='<style>.hidden{display:none}</style><button id="outside">Outside overlay</button>'
    const {Menu,PauseMenu}=await import('/src/ui/menus.ts')
    const {settings,navigatePad}=await import('/src/ui/navigation.ts')
    const {exhibition}=await import('/src/ui/exhibition.ts')
    const menu=new Menu()
    const pause=new PauseMenu()
    exhibition(()=>{})
    const {openGraphics}=await import('/src/ui/graphics.ts')
    window.levels=[]
    window.changes=0
    window.graphics=()=>openGraphics({status:{requested:'Auto',backend:'WebGL2',device:'',problem:'test reason',gpuTiming:false},
      changed:()=>window.changes++,quality:level=>window.levels.push(level)})
    settings()
    window.started=[]
    menu.onStart=options=>{window.started.push(options.mode); pause.show()}
    pause.onExit=()=>{pause.hide(); menu.show()}
    const pad={mapping:'standard',buttons:Array.from({length:16},()=>({pressed:false}))}
    Object.defineProperty(navigator,'getGamepads',{value:()=>[null,pad]})
    window.press=n=>{
      pad.buttons[n].pressed=true
      navigatePad()
      pad.buttons[n].pressed=false
      navigatePad()
    }
  })
  await mount()
  const guide='#menu [data-action=show-controls]'
  await page.focus(guide)
  await page.keyboard.press('Tab')
  check('keyboard wraps forward',await page.evaluate(()=>document.activeElement.matches('#menu [aria-label=Home]')))
  await page.keyboard.press('Shift+Tab')
  check('keyboard wraps backward',await page.evaluate(q=>document.activeElement.matches(q),guide))
  await page.focus(guide)
  await page.keyboard.press('Enter')
  check('guide receives focus',await page.evaluate(()=>!!document.activeElement.closest('.controls-card')))
  await page.keyboard.press('Escape')
  check('guide restores focus',await page.evaluate(q=>document.activeElement.matches(q),guide))
  await page.reload()
  await mount()
  const paths=await page.evaluate(()=>{
    function activate(q){
      for(let move=0;move<60 && !document.activeElement.matches(q);move++) window.press(13)
      if(!document.activeElement.matches(q)) return false
      window.press(0)
      return true
    }
    for(const mode of ['1p','2p','demo','practice','shootout']){
      if(!activate('[data-mode="'+mode+'"]')) break
      if(!activate('#pause-menu [data-action=exit]')) break
      if(!activate('dialog[open] [data-confirm]')) break
    }
    return {started:window.started,returned:!document.querySelector('#menu.hidden')}
  })
  check('controller in second slot enters and exits every mode',paths.started.length===5 && paths.returned,paths)
  await page.evaluate(()=>{
    const details=document.querySelector('#menu details')
    details.open=true
    details.querySelectorAll('input[type=range]').forEach((el,i)=>{
      el.value=el.id==='sensitivity'?'1.3':el.id==='deadzone'?'0.26':String(55+i)
      el.dispatchEvent(new Event('input'))
    })
    for(const el of details.querySelectorAll('input[type=checkbox]')) el.click()
    details.querySelector('button').click()
  })
  await page.keyboard.press('KeyS')
  const choose=(label,value)=>page.selectOption(`.graphics-card [aria-label="${label}"]`,value)
  await page.evaluate(()=>window.graphics())
  await choose('Quality','Medium')
  await choose('Ambient occlusion','On')
  await choose('Resolution','75%')
  const noReload=await page.isHidden('.graphics-card [data-reload]')
  await choose('Renderer','WebGPU')
  const panel=await page.evaluate(()=>({levels:window.levels,changes:window.changes,text:document.querySelector('.gpu-status').textContent}))
  check('graphics changes apply live, renderer asks for reload',noReload && await page.isVisible('.graphics-card [data-reload]') &&
    panel.levels.join()==='Medium' && panel.changes===2 && panel.text.includes('test reason'),panel)
  await page.keyboard.press('Escape')
  check('graphics closes with Escape',await page.evaluate(()=>!document.querySelector('dialog[open]')))
  await page.reload()
  await mount()
  await page.evaluate(()=>{
    window.graphics()
    for(let i=0;i<30 && !document.activeElement.matches('[aria-label=Shadows]');i++) window.press(13)
    window.press(15)
  })
  const kept=()=>page.evaluate(()=>Array.from(document.querySelectorAll('.graphics-card select'),el=>el.value).slice(0,7).join())
  check('graphics restored and changed by controller',await kept()==='WebGPU,Medium,75%,Preset,Low,Preset,On',await kept())
  await page.click('.graphics-card [data-reset]')
  check('graphics reset',await kept()==='Auto,Auto,Preset,Preset,Preset,Preset,Preset',await kept())
  await page.keyboard.press('Escape')
  const saved=await page.evaluate(async()=>{
    const {command}=await import('/src/input/preferences.ts')
    const panel=document.querySelector('#menu details')
    return [command('KeyS'),command('KeyW'),
      ...Array.from(panel.querySelectorAll('input'),el=>el.type==='checkbox'?el.checked:el.value)]
  })
  check('all preferences restored',JSON.stringify(saved)===JSON.stringify(['KeyW','KeyS','55','56','57','58','59',false,'0.26','1.3',false,true,true,false,false,false]),saved)
} finally {await browser.close()}
