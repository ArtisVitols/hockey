import { readPad } from '../input/gamepad'
import { bind,commands,preferences } from '../input/preferences'

export function dismiss(dialog:HTMLDialogElement) {
  dialog.onclick=null
  dialog.oncancel=null
  dialog.onkeydown=null
  dialog.close()
  dialog.remove()
}

export function confirmChange(action:string,accept:()=>void,detail='Current match progress will be lost.',keep='KEEP PLAYING',refuse?:()=>void) {
  if(document.querySelector('dialog[open]')) return
  const dialog=document.createElement('dialog')
  dialog.className='menu-card'
  dialog.innerHTML=`<h2>${action}?</h2><p>${detail}</p>
    <button autofocus data-cancel>${keep}</button> <button data-confirm>${action}</button>`
  dialog.onclick=e=>{
    if(!(e.target instanceof HTMLButtonElement)) return
    dismiss(dialog)
    if(e.target.hasAttribute('data-confirm')) accept()
    else refuse?.()
  }
  dialog.oncancel=()=>{ dismiss(dialog); refuse?.() }
  document.body.append(dialog)
  dialog.showModal()
}

function activeOverlay() {
  return document.querySelector('dialog[open]') ??
    document.querySelector('#pause-menu:not(.hidden), #menu:not(.hidden)')
}

function controls(root:Element) {
  return Array.from(root.querySelectorAll<HTMLElement>('button,input,select,textarea,summary'))
    .filter(el=>!el.matches(':disabled') && el.getClientRects().length &&
      (el.matches('summary') || !el.closest('details:not([open])')))
}

function overlayKeys(event:KeyboardEvent) {
  const root=activeOverlay()
  if(!root) return
  if(event.code==='Escape' && root.id==='menu') {
    root.querySelector<HTMLButtonElement>('.controls-card:not([hidden]) [data-action=back]')?.click()
    return
  }
  if(event.key!=='Tab') return
  const items=controls(root)
  const index=items.indexOf(document.activeElement as HTMLElement)
  if(index<0 || index===(event.shiftKey?0:items.length-1)) {
    event.preventDefault()
    items[event.shiftKey?items.length-1:0]?.focus()
  }
}

export function settings() {
  document.addEventListener('keydown',overlayKeys)
  const panel=document.querySelector('#menu details')!
  for(const key of ['deadzone','sensitivity','rumble','contrast','reduced','intro','replays','commentary'] as const) {
    const label=document.createElement('label')
    label.textContent={deadzone:'Stick dead zone',sensitivity:'Stick sensitivity',contrast:'High contrast puck',reduced:'Reduced motion',replays:'Goal replays',
      rumble:'Controller vibration',intro:'Show before the match',commentary:'Commentator'}[key]
    const input=document.createElement('input')
    input.id=key
    if(key!=='deadzone'&&key!=='sensitivity'){
      input.type='checkbox'
      input.checked=preferences[key]
      input.onchange=()=>{
        preferences[key]=input.checked
        localStorage.setItem('hockey.'+key,String(input.checked))
      }
    } else {
      input.type='range'
      input.min=key==='deadzone'?'0.05':'0.5'
      input.max=key==='deadzone'?'0.45':'2'
      input.step='0.01'
      input.value=String(preferences[key])
      input.oninput=()=>{
        preferences[key]=+input.value
        localStorage.setItem('hockey.'+key,input.value)
      }
    }
    label.append(input)
    panel.append(label)
  }
  const row=document.createElement('div')
  row.className='fixture'
  const select=document.createElement('select')
  select.ariaLabel='Default key to remap'
  for(const code of commands) select.add(new Option(code,code))
  const button=document.createElement('button')
  const refresh=()=>button.textContent='BOUND TO '+preferences.keys[select.selectedIndex]
  select.onchange=refresh
  refresh()
  button.onclick=()=>{
    const dialog=document.createElement('dialog')
    dialog.className='menu-card'
    dialog.innerHTML='<h2>Press a new key</h2><p>Shared keys swap assignments.</p><button data-cancel>CANCEL</button>'
    dialog.onclick=e=>{if(e.target instanceof HTMLButtonElement) { dismiss(dialog) }}
    dialog.onkeydown=e=>{
      if(e.code==='Escape' || e.code==='Tab') return
      e.stopPropagation()
      e.preventDefault()
      if(bind(select.selectedIndex,e.code)) {
        refresh()
        dismiss(dialog)
      } else dialog.querySelector('p')!.textContent='Use a letter, digit, arrow, Shift, Space, F9 or F10.'
    }
    dialog.oncancel=()=>dismiss(dialog)
    document.body.append(dialog)
    dialog.showModal()
  }
  row.append(select,button)
  panel.append(row)
}

let held=0
export function navigatePad() {
  const pad=readPad()
  if(!pad){ held=0; return }
  const buttons=pad.buttons
  const pressed=[0,1,9,12,13,14,15].find(i=>buttons[i]?.pressed)
  const next=pressed===undefined?0:pressed+1
  if(held===next) return
  held=next
  if(!next) return
  const root=activeOverlay()
  if(!root) {
    if(pressed===9) window.dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}))
    return
  }
  const items=controls(root)
  const index=items.indexOf(document.activeElement as HTMLElement)
  const active=items[index]
  if(pressed===1||pressed===9){
    const back=root.querySelector<HTMLElement>('[data-cancel],[data-action=resume],[data-action=back]')
    if(back?.getClientRects().length) back.click()
    return
  }
  if(pressed===0 && active) return active.click()
  const step=pressed===12||pressed===14?-1:1
  if(pressed===14||pressed===15){
    if(active instanceof HTMLSelectElement){
      active.selectedIndex=(active.selectedIndex+step+active.length)%active.length
      active.dispatchEvent(new Event('change'))
      return
    }
    if(active instanceof HTMLInputElement && active.type==='range'){
      active.stepUp(step)
      active.dispatchEvent(new Event('input'))
      return
    }
  }
  items[index<0?0:(index+step+items.length)%items.length]?.focus()
}
