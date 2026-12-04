import type { Outcome, ShotInput } from '../game/physics'

export const PROTOCOL_VERSION = 1

export type Msg =
  | { t: 'hello'; name: string; v: number }
  | { t: 'start'; first: 0 | 1; match: number }
  /** high frequency keeper position stream (sent on the fast, unordered channel) */
  | { t: 'kp'; turn: number; seq: number; x: number; h: number; vx: number }
  | { t: 'shot'; turn: number; input: ShotInput; timeout?: boolean }
  /** sent by the keeper: the keeper is authoritative over whether the ball went in */
  | { t: 'result'; turn: number; outcome: Outcome; kx: number; kh: number; kvx: number }
  | { t: 'emote'; e: string }
  | { t: 'rematch' }
  | { t: 'ping'; ts: number }
  | { t: 'pong'; ts: number }
  | { t: 'bye' }

export interface Transport {
  /** Reliable + ordered (game events). */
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
