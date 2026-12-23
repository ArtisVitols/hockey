// Direct connection between two browsers (WebRTC). There is no game server:
// the players exchange one invite and one reply themselves. A public STUN
// service only tells each browser its own internet address.
const ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }]
const GATHER = 4000 // milliseconds to wait for addresses
const LONGEST = 12000 // characters of a pasted code

async function squeeze(bytes: Uint8Array, stream: { readable: ReadableStream, writable: WritableStream }, limit = Infinity): Promise<Uint8Array> {
  const writer = stream.writable.getWriter()
  writer.write(bytes).then(() => writer.close()).catch(() => {}) // the reader reports the error
  const parts: Uint8Array[] = []
  let size = 0
  const reader = stream.readable.getReader() as ReadableStreamDefaultReader<Uint8Array>
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if ((size += value.length) > limit) throw Error('too long')
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let at = 0
  for (const part of parts) { out.set(part, at); at += part.length }
  return out
}

// Short text that survives chat programs: letters, digits, - and _ only.
export async function encodeCode(type: 'offer' | 'answer', sdp: string): Promise<string> {
  const bytes = await squeeze(new TextEncoder().encode(sdp), new CompressionStream('deflate-raw'))
  return (type === 'offer' ? 'I' : 'R') + btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

// Accepts the bare code or a whole invite link, with stray spaces and line breaks.
export async function decodeCode(text: string, type: 'offer' | 'answer'): Promise<string> {
  const clean = text.replace(/\s+/g, '')
  const code = clean.split('#join=').at(-1)!
  const wrong = type === 'offer' ? 'This is not an invite.' : 'This is not a reply code.'
  if (code.length > LONGEST || !/^[IR][\w-]{20,}$/.test(code)) throw Error(wrong)
  if (code[0] !== (type === 'offer' ? 'I' : 'R')) throw Error(type === 'offer' ? 'This is a reply code, not an invite.' : 'This is an invite. Paste the reply code from your friend here.')
  let sdp: string
  try {
    const bytes = Uint8Array.from(atob(code.slice(1).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
    sdp = new TextDecoder().decode(await squeeze(bytes, new DecompressionStream('deflate-raw'), 40000))
  } catch { throw Error('The code is incomplete. Copy all of it.') }
  if (!sdp.startsWith('v=0') || !sdp.includes('webrtc-datachannel')) throw Error(wrong)
  return sdp
}

export class Link {
  onOpen?: () => void
  onClose?: () => void
  onTrouble?: (trouble: boolean) => void
  onMessage?: (message: Record<string, unknown>) => void
  onState?: (data: unknown) => void
  open = false
  private closed = false
  private waiting = 0
  private readonly pc: RTCPeerConnection
  // `events` arrive complete and in order; `state` may lose packets, because
  // the next picture replaces the last one anyway
  private readonly events: RTCDataChannel
  private readonly state: RTCDataChannel

  constructor(servers: RTCIceServer[] = ICE) {
    this.pc = new RTCPeerConnection({ iceServers: servers })
    // both sides create the same two channels, so nobody has to wait for one
    this.events = this.pc.createDataChannel('events', { negotiated: true, id: 0 })
    this.state = this.pc.createDataChannel('state', { negotiated: true, id: 1, ordered: false, maxRetransmits: 0 })
    this.state.binaryType = 'arraybuffer'
    const ready = () => {
      if (this.open || this.events.readyState !== 'open' || this.state.readyState !== 'open') return
      this.open = true
      this.onOpen?.()
    }
    this.events.onopen = this.state.onopen = ready
    this.events.onclose = () => this.lost()
    this.events.onmessage = e => {
      if (typeof e.data !== 'string' || e.data.length > 20000) return
      let message: unknown
      try { message = JSON.parse(e.data) } catch { return }
      if (message && typeof message === 'object' && !Array.isArray(message)) this.onMessage?.(message as Record<string, unknown>)
    }
    this.state.onmessage = e => this.onState?.(e.data)
    this.pc.onconnectionstatechange = () => {
      const state = this.pc.connectionState
      // The guest starts looking before the host has the reply, and gives up
      // meanwhile. That is no loss: `poke` starts it again.
      if (state === 'failed' && (this.open || !this.waiting)) this.lost()
      else if (this.open) this.onTrouble?.(state === 'disconnected')
    }
  }

  private async describe(): Promise<string> {
    if (this.pc.iceGatheringState !== 'complete') await new Promise<void>(resolve => {
      const timer = setTimeout(resolve, GATHER)
      this.pc.addEventListener('icegatheringstatechange', () => {
        if (this.pc.iceGatheringState !== 'complete') return
        clearTimeout(timer)
        resolve()
      })
    })
    const { type, sdp } = this.pc.localDescription!
    return encodeCode(type as 'offer' | 'answer', sdp)
  }

  async invite(): Promise<string> {
    await this.pc.setLocalDescription(await this.pc.createOffer())
    return this.describe()
  }

  // The invited side: turns the invite into a reply code.
  async reply(invite: string): Promise<string> {
    await this.pc.setRemoteDescription({ type: 'offer', sdp: await decodeCode(invite, 'offer') })
    await this.pc.setLocalDescription(await this.pc.createAnswer())
    const candidates = this.pc.remoteDescription!.sdp.match(/^a=candidate:.*$/gm) ?? []
    this.waiting = window.setInterval(() => this.poke(candidates), 5000)
    return this.describe()
  }

  // Offer the host's addresses again, so that the way stays open while a
  // person copies the reply code back.
  private poke(candidates: string[]) {
    if (this.open || this.closed) return clearInterval(this.waiting)
    for (const line of candidates) this.pc.addIceCandidate({ candidate: line.trim().slice(2), sdpMLineIndex: 0 }).catch(() => {})
  }

  async accept(reply: string): Promise<void> {
    await this.pc.setRemoteDescription({ type: 'answer', sdp: await decodeCode(reply, 'answer') })
  }

  send(message: object): void {
    if (this.events.readyState === 'open') this.events.send(JSON.stringify(message))
  }

  // Skipped when the connection is behind: a late picture is worth nothing.
  sendState(data: Float32Array): void {
    if (this.state.readyState === 'open' && this.state.bufferedAmount < 20000) this.state.send(data as Float32Array<ArrayBuffer>)
  }

  private lost() {
    if (this.closed) return
    this.close()
    this.onClose?.()
  }

  close() {
    this.closed = true
    this.open = false
    clearInterval(this.waiting)
    this.pc.close()
  }
}
