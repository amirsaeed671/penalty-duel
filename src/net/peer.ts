import Peer, { type DataConnection, type PeerOptions } from 'peerjs'
import { TransportBase, type Msg, type Transport } from './protocol'

// PeerJS' public cloud server is only used for *signaling* (finding the other
// player by room code and exchanging the WebRTC handshake). Once connected, all
// gameplay traffic flows directly peer-to-peer over WebRTC DataChannels.
//
// Two channels are opened:
//  - "game": reliable + ordered, for match events (shots, results, rematch...)
//  - "fast": unordered, for the 30Hz keeper position stream so a delayed packet
//            never holds up newer positions (no head-of-line blocking).

const ID_PREFIX = 'penaltyduel-v1-'
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
export const CODE_LENGTH = 5

export function randomCode() {
  let s = ''
  const buf = new Uint32Array(CODE_LENGTH)
  crypto.getRandomValues(buf)
  for (const n of buf) s += CODE_ALPHABET[n % CODE_ALPHABET.length]
  return s
}

export function normalizeCode(raw: string) {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH)
}

class PeerTransport extends TransportBase implements Transport {
  readonly kind = 'peer' as const
  private fast: DataConnection | null = null

  constructor(
    private peer: Peer,
    private game: DataConnection,
  ) {
    super()
    game.on('data', (d) => this.emit(d as Msg))
    game.on('close', () => this.shutdown())
    game.on('error', () => this.shutdown())
    peer.on('disconnected', () => {
      // Lost the signaling server only: the P2P link may still be alive.
      if (!peer.destroyed) peer.reconnect()
    })
  }

  attachFast(conn: DataConnection) {
    this.fast = conn
    conn.on('data', (d) => this.emit(d as Msg))
  }

  send(msg: Msg) {
    if (this.game.open) this.game.send(msg)
  }

  sendFast(msg: Msg) {
    if (this.fast?.open) this.fast.send(msg)
    else this.send(msg)
  }

  private shutdown() {
    this.emitClose()
    setTimeout(() => this.peer.destroy(), 50)
  }

  close() {
    try {
      this.send({ t: 'bye' })
    } catch {
      /* ignore */
    }
    this.game.close()
    this.fast?.close()
    this.shutdown()
  }
}

function waitOpen(conn: DataConnection, ms: number) {
  return new Promise<void>((resolve, reject) => {
    if (conn.open) return resolve()
    const timer = setTimeout(() => reject(new Error('Connection timed out')), ms)
    conn.once('open', () => {
      clearTimeout(timer)
      resolve()
    })
    conn.once('error', (e) => {
      clearTimeout(timer)
      reject(e)
    })
  })
}

/**
 * Signaling server. Defaults to the free PeerJS cloud (0.peerjs.com). Point it
 * at your own `peerjs-server` for production with VITE_PEER_HOST & friends.
 */
function peerOptions(): PeerOptions {
  const env = import.meta.env
  const opts: PeerOptions = { debug: 1 }
  if (env.VITE_PEER_HOST) {
    opts.host = env.VITE_PEER_HOST
    opts.port = Number(env.VITE_PEER_PORT || 443)
    opts.path = env.VITE_PEER_PATH || '/'
    opts.secure = env.VITE_PEER_SECURE ? env.VITE_PEER_SECURE === 'true' : opts.port === 443
    if (env.VITE_PEER_KEY) opts.key = env.VITE_PEER_KEY
  }
  return opts
}

function openPeer(id?: string) {
  return new Promise<Peer>((resolve, reject) => {
    const peer = id ? new Peer(id, peerOptions()) : new Peer(peerOptions())
    const timer = setTimeout(() => {
      peer.destroy()
      reject(new Error('Could not reach the matchmaking server'))
    }, 12_000)
    peer.once('open', () => {
      clearTimeout(timer)
      resolve(peer)
    })
    peer.once('error', (e) => {
      clearTimeout(timer)
      peer.destroy()
      reject(e)
    })
  })
}

export interface HostedRoom {
  code: string
  /** resolves once a guest has connected */
  guest: Promise<Transport>
  cancel(): void
}

export async function createRoom(): Promise<HostedRoom> {
  let peer: Peer | null = null
  let code = ''
  for (let attempt = 0; attempt < 4 && !peer; attempt++) {
    code = randomCode()
    try {
      peer = await openPeer(ID_PREFIX + code)
    } catch (e) {
      if ((e as { type?: string }).type !== 'unavailable-id') throw e
    }
  }
  if (!peer) throw new Error('Could not create a room, try again')
  const p = peer

  let transport: PeerTransport | null = null
  const guest = new Promise<Transport>((resolve, reject) => {
    p.on('connection', (conn) => {
      if (conn.label === 'fast') {
        conn.on('open', () => transport?.attachFast(conn))
        return
      }
      if (transport) {
        // Room is full.
        conn.on('open', () => setTimeout(() => conn.close(), 100))
        return
      }
      waitOpen(conn, 15_000)
        .then(() => {
          transport = new PeerTransport(p, conn)
          resolve(transport)
        })
        .catch(reject)
    })
    p.on('error', (e) => {
      if (!transport) reject(e)
    })
  })
  return {
    code,
    guest,
    cancel: () => {
      if (!transport) p.destroy()
    },
  }
}

export async function joinRoom(rawCode: string): Promise<Transport> {
  const code = normalizeCode(rawCode)
  if (code.length !== CODE_LENGTH) throw new Error('Room codes are 5 characters')
  const peer = await openPeer()
  const failed = new Promise<never>((_, reject) =>
    peer.on('error', (e) => {
      const type = (e as { type?: string }).type
      reject(new Error(type === 'peer-unavailable' ? `Room ${code} not found` : e.message))
    }),
  )
  try {
    const game = peer.connect(ID_PREFIX + code, { label: 'game', reliable: true, serialization: 'json' })
    await Promise.race([waitOpen(game, 15_000), failed])
    const transport = new PeerTransport(peer, game)
    const fast = peer.connect(ID_PREFIX + code, { label: 'fast', reliable: false, serialization: 'json' })
    fast.on('open', () => transport.attachFast(fast))
    return transport
  } catch (e) {
    peer.destroy()
    throw e
  }
}
