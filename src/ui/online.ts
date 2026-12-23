import { clubs } from '../game/clubs'
import { Link } from '../net/link'
import { PROTOCOL } from '../net/protocol'
import { dismiss } from './navigation'

export interface Partner { link: Link, host: boolean, club: number, rival: number }

export const isClub = (v: unknown): v is number => Number.isInteger(v) && !!clubs[v as number]

const FAILED = 'The connection did not work. Some networks block direct play. Start again, or try another network such as a phone hotspot.'

// The invite is part of the address, after the #, so it is never sent to the web server.
export function takeInvite(): string | null {
  const code = location.hash.startsWith('#join=') ? location.hash.slice(6) : null
  if (code) history.replaceState(null, '', location.pathname + location.search)
  return code
}

// Two people swap one invite and one reply themselves, for example in a chat.
export function openOnline(club: number, ready: (p: Partner) => void, invite: string | null = null, servers?: RTCIceServer[]): void {
  if (document.querySelector('dialog[open]')) return
  const dialog = document.createElement('dialog')
  dialog.className = 'menu-card online-card'
  dialog.setAttribute('aria-label', 'Play online')
  let link: Link | null = null
  let status: HTMLElement
  const say = (text: string) => { status.textContent = text }
  const leave = () => {
    link?.close()
    link = null
    dismiss(dialog)
  }
  const page = (html: string) => {
    dialog.innerHTML = `<h1>PLAY ONLINE</h1>${html}<p role="status"></p><button data-cancel>BACK</button>`
    status = dialog.querySelector('[role=status]')!
    dialog.querySelector<HTMLElement>('button:not([data-cancel]),textarea:not([readonly])')?.focus()
  }
  const box = (name: string) => dialog.querySelector<HTMLTextAreaElement>(`textarea[name=${name}]`)!
  const connect = (host: boolean) => {
    link?.close()
    const own = link = new Link(servers)
    own.onOpen = () => own.send({ type: 'hello', version: PROTOCOL, club })
    own.onClose = () => { if (link === own) { start(); say(FAILED) } }
    own.onMessage = m => {
      if (m.type !== 'hello' || link !== own) return
      if (m.version !== PROTOCOL || !isClub(m.club)) {
        start()
        own.close()
        say('The two games have different versions. Reload the page on both computers.')
        return
      }
      link = null
      dismiss(dialog)
      ready({ link: own, host, club, rival: m.club })
    }
    return own
  }
  const copy = (name: string) => `<button data-copy="${name}">COPY</button>`
  const code = (name: string, text: string) => {
    box(name).value = text
    dialog.querySelector<HTMLButtonElement>(`[data-copy=${name}]`)!.disabled = false
  }

  const start = () => {
    link = null
    page(`<p>One match, one friend, two computers. You play with ${clubs[club]!.name}, the club chosen as home side in the main menu.</p>
      <div class="menu-start"><button class="big" data-host>INVITE A FRIEND</button><button class="big" data-join>I HAVE AN INVITE</button></div>
      <p class="menu-help">The computers connect directly. Invite and reply contain your internet address, so send them only to the person you play with.</p>`)
  }
  const host = async () => {
    page(`<h3>1. Send this invite to your friend</h3><textarea name="invite" readonly aria-label="Your invite"></textarea>${copy('invite')}
      <h3>2. Paste the reply that you get back</h3><textarea name="reply" aria-label="Reply from your friend" spellcheck="false"></textarea><button class="big" data-accept>CONNECT</button>`)
    dialog.querySelector<HTMLButtonElement>('[data-copy]')!.disabled = true
    say('Preparing the invite…')
    const own = connect(true)
    const invite = await own.invite()
    if (link !== own) return
    code('invite', `${location.origin}${location.pathname}#join=${invite}`)
    say('Keep this page open.')
  }
  const join = (given = '') => {
    page(`<h3>1. Paste the invite</h3><textarea name="invite" aria-label="Invite from your friend" spellcheck="false"></textarea><button class="big" data-reply>MAKE MY REPLY</button>
      <h3>2. Send this reply back</h3><textarea name="reply" readonly aria-label="Your reply"></textarea>${copy('reply')}`)
    dialog.querySelector<HTMLButtonElement>('[data-copy]')!.disabled = true
    box('invite').value = given
    if (given) say('You are invited to a match.')
  }
  const reply = async () => {
    say('Preparing the reply…')
    const own = connect(false)
    try {
      const text = await own.reply(box('invite').value)
      if (link !== own) return
      code('reply', text)
      say('Send the reply, then wait here. The match starts by itself.')
    } catch (e) {
      if (link !== own) return
      own.close()
      link = null
      say((e as Error).message)
    }
  }
  const accept = async () => {
    try {
      await link?.accept(box('reply').value)
      say('Connecting…')
    } catch (e) { say((e as Error).message) }
  }
  dialog.onclick = async e => {
    const button = e.target instanceof Element ? e.target.closest('button') : null
    if (!button) return
    const { copy } = button.dataset
    if (copy) {
      box(copy).select()
      // the clipboard may be blocked; the text is selected either way
      await navigator.clipboard?.writeText(box(copy).value).then(() => say('Copied.'), () => say('Press Ctrl+C to copy.'))
    } else if (button.hasAttribute('data-host')) host().catch(() => { start(); say('This browser cannot connect directly to others.') })
    else if (button.hasAttribute('data-join')) join()
    else if (button.hasAttribute('data-reply')) reply()
    else if (button.hasAttribute('data-accept')) accept()
    else leave()
  }
  dialog.oncancel = e => { e.preventDefault(); leave() }
  if (invite) join(invite)
  else start()
  document.body.append(dialog)
  dialog.showModal()
}

// One line and one button, for "waiting" and "connection lost".
export function notice(title: string, text: string, button: string, action: () => void): HTMLDialogElement {
  const dialog = document.createElement('dialog')
  dialog.className = 'menu-card online-card'
  dialog.innerHTML = `<h2>${title}</h2><p>${text}</p><button class="big" data-cancel>${button}</button>`
  const done = () => { dismiss(dialog); action() }
  dialog.onclick = e => { if (e.target instanceof HTMLButtonElement) done() }
  dialog.oncancel = e => { e.preventDefault(); done() }
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}
