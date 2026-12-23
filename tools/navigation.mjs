import {openGame,check} from './smoke.mjs'
const {browser,page}=await openGame(640,480)
try {
  await page.goto('http://localhost:5173/src/ui/navigation.ts')
  const result=await page.evaluate(async()=>{
    localStorage.setItem('hockey.keys','{bad')
    localStorage.setItem('hockey.sensitivity','9999')
    localStorage.setItem('hockey.deadzone','invalid')
    document.body.innerHTML='<div id="menu"><details open><summary>Settings</summary></details></div>'
    const {settings,navigatePad,confirmChange}=await import('/src/ui/navigation.ts')
    const {preferences,command}=await import('/src/input/preferences.ts')
    settings()
    const recovered=preferences.deadzone===0.18 && preferences.sensitivity===1 && command('KeyW')==='KeyW'
    const pad={buttons:Array.from({length:16},()=>({pressed:false}))}
    Object.defineProperty(navigator,'getGamepads',{value:()=>[pad]})
    function press(i){
      pad.buttons[i].pressed=true
      navigatePad()
      navigatePad()
      pad.buttons[i].pressed=false
      navigatePad()
    }
    press(13)
    press(13)
    press(15)
    const deadzone=preferences.deadzone
    press(13)
    press(13)
    press(13)
    press(0)
    const contrast=preferences.contrast
    let changed=false
    confirmChange('RESTART',()=>changed=true)
    press(1)
    const cancelled=!changed && !document.querySelector('dialog[open]')
    confirmChange('RESTART',()=>changed=true)
    press(13)
    press(0)
    return {recovered,deadzone,contrast,cancelled,changed}
  })
  check('recover corrupted preferences',result.recovered)
  check('D-pad range',result.deadzone===0.19)
  check('A toggle',result.contrast)
  check('B cancel and A confirm',result.cancelled && result.changed,result)
  await page.reload()
  check('reload persisted',await page.evaluate(async()=>{
    const {preferences}=await import('/src/input/preferences.ts')
    return preferences.deadzone===0.19 && preferences.contrast
  }))
} finally { await browser.close() }
