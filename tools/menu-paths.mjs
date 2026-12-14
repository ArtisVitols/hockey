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
    exhibition(()=>{},()=>{})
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
    const quality=details.querySelector('[aria-label=Quality]')
    quality.selectedIndex=2
    quality.dispatchEvent(new Event('change'))
    details.querySelectorAll('input[type=range]').forEach((el,i)=>{
      el.value=el.id==='sensitivity'?'1.3':el.id==='deadzone'?'0.26':String(55+i)
      el.dispatchEvent(new Event('input'))
    })
    for(const el of details.querySelectorAll('input[type=checkbox]')) el.click()
    details.querySelector('button').click()
  })
  await page.keyboard.press('KeyS')
  await page.reload()
  await mount()
  const saved=await page.evaluate(async()=>{
    const {command}=await import('/src/input/preferences.ts')
    const panel=document.querySelector('#menu details')
    return [command('KeyS'),command('KeyW'),panel.querySelector('[aria-label=Quality]').value,
      ...Array.from(panel.querySelectorAll('input'),el=>el.type==='checkbox'?el.checked:el.value)]
  })
  check('all preferences restored',JSON.stringify(saved)===JSON.stringify(['KeyW','KeyS','Medium','55','56','57','58',false,'0.26','1.3',true,true]),saved)
} finally {await browser.close()}
