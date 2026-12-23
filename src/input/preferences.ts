export const commands = [
  'KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight',
  'KeyF','KeyR','Space','KeyQ','KeyE','KeyC','KeyX','KeyZ','KeyV','KeyB',
  'KeyT','KeyN','ShiftLeft','ShiftRight','F9','F10',
]

export function validBindings(input:unknown):string[] {
  return Array.isArray(input) && input.length===commands.length &&
    input.every(v=>typeof v==='string' && /^(Key[A-Z]|Digit[0-9]|Space|Arrow(Up|Down|Left|Right)|Shift(Left|Right)|F9|F10)$/.test(v)) &&
    new Set(input).size===input.length ? [...input] : [...commands]
}

function numeric(key:string, fallback:number, low:number, high:number) {
  const value=Number(globalThis.localStorage?.getItem(key) ?? fallback)
  return Number.isFinite(value) && value>=low && value<=high ? value : fallback
}

export const preferences={
  keys:[...commands],
  deadzone:numeric('hockey.deadzone',0.18,0.05,0.45),
  sensitivity:numeric('hockey.sensitivity',1,0.5,2),
  contrast:globalThis.localStorage?.getItem('hockey.contrast')==='true',
  replays:globalThis.localStorage?.getItem('hockey.replays')!=='false',
  rumble:globalThis.localStorage?.getItem('hockey.rumble')!=='false',
  intro:globalThis.localStorage?.getItem('hockey.intro')!=='false',
  commentary:globalThis.localStorage?.getItem('hockey.commentary')!=='false',
  reduced:globalThis.localStorage?.getItem('hockey.reduced')==='true',
}
try {
  preferences.keys=validBindings(JSON.parse(globalThis.localStorage?.getItem('hockey.keys') ?? 'null'))
} catch { /* Corrupt preferences fall back to the original controls. */ }

export function command(code:string) {
  return commands[preferences.keys.indexOf(code)] ?? ''
}

export function bind(index:number,code:string) {
  const next=[...preferences.keys]
  const conflict=next.indexOf(code)
  if(conflict>=0) next[conflict]=next[index]!
  next[index]=code
  const checked=validBindings(next)
  if(checked[index]!==code) return false
  preferences.keys=checked
  localStorage.setItem('hockey.keys',JSON.stringify(checked))
  return true
}
