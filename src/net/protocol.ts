import type { KeeperPos, Outcome, ShotInput } from '../game/physics'

export const PROTOCOL_VERSION = 3
export const MAX_PLAYERS = 4

export interface Player {
  /** 0 = host, 1..3 = guests in join order */
  seat: number
  name: string
  team: 0 | 1
}

export type Body =
  /** guest -> host when joining */
  | { t: 'hello'; name: string; v: number }
  /** host -> all: current room roster */
  | { t: 'lobby'; players: Player[] }
  /** host -> joining guest: room is full or a match is running */
  | { t: 'full' }
  /** host -> all: a match (or rematch) starts */
  | { t: 'start'; first: 0 | 1; match: number; players: Player[] }
  /** high frequency keeper position stream (sent on the fast, unordered channel) */
  | { t: 'kp'; turn: number; seq: number; k: KeeperPos }
  | { t: 'shot'; turn: number; input: ShotInput; timeout?: boolean }
  /** sent by the keeper: the keeper is authoritative over whether the ball went in */
  | { t: 'result'; turn: number; outcome: Outcome; k: KeeperPos }
  | { t: 'emote'; e: string }
  | { t: 'rematch' }
  /** host -> all: a player disconnected */
  | { t: 'left'; seat: number }
  | { t: 'ping'; ts: number }
  | { t: 'pong'; ts: number }
  | { t: 'bye' }

/**
 * Every message carries `from` (the sender's seat, stamped by the host when it
 * relays) and optionally `to` (deliver to one seat only).
 */
export type Msg = Body & { from?: number; to?: number }

/** Messages the host does not relay to other guests. */
export const NOT_RELAYED = new Set<Msg['t']>(['hello', 'ping', 'pong', 'full'])

export interface Transport {
  /** Reliable + ordered (game events). Goes to everyone else in the room. */
  send(msg: Msg): void
  /** Low latency, unordered (keeper position stream). Falls back to send(). */
  sendFast(msg: Msg): void
  /** Subscribe; messages received before the first subscriber are buffered. */
  onMessage(cb: (msg: Msg) => void): () => void
  onClose(cb: () => void): () => void
  close(): void
  readonly kind: 'peer' | 'bot'
}

/** Small helper so concrete transports share buffering / fan-out logic. */
export class TransportBase {
  private listeners = new Set<(m: Msg) => void>()
  private closeListeners = new Set<() => void>()
  private buffer: Msg[] = []
  closed = false

  protected emit(msg: Msg) {
    if (this.listeners.size === 0) {
      this.buffer.push(msg)
      return
    }
    this.listeners.forEach((l) => l(msg))
  }

  protected emitClose() {
    if (this.closed) return
    this.closed = true
    this.closeListeners.forEach((l) => l())
  }

  onMessage(cb: (msg: Msg) => void) {
    this.listeners.add(cb)
    if (this.buffer.length) {
      const queued = this.buffer
      this.buffer = []
      queued.forEach((m) => cb(m))
    }
    return () => void this.listeners.delete(cb)
  }

  onClose(cb: () => void) {
    this.closeListeners.add(cb)
    return () => void this.closeListeners.delete(cb)
  }
}

export function randomFirst(): 0 | 1 {
  return Math.random() < 0.5 ? 0 : 1
}
