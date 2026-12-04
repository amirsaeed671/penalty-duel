import {
  KEEPER_HOME,
  MAX_DRAG,
  computeShot,
  resolveShot,
  stepKeeper,
  type KeeperPos,
  type Outcome,
  type ShotInput,
} from '../game/physics'
import { applyKick, newMatch, shooterForTurn, type MatchState } from '../game/match'
import { COUNTDOWN_MS, KEEPER_SEND_MS, OUTCOME_MS } from '../game/timing'
import { PROTOCOL_VERSION, TransportBase, type Msg, type Transport } from './protocol'

const rand = (a: number, b: number) => a + Math.random() * (b - a)

export const BOT_NAME = 'ROBO-KEEPER'

/**
 * Offline practice opponent. It speaks the exact same protocol as a real
 * peer, so the game screen can't tell the difference.
 */
export class BotTransport extends TransportBase implements Transport {
  readonly kind = 'bot' as const
  private match: MatchState | null = null
  private timers = new Set<ReturnType<typeof setTimeout>>()
  private keeper: KeeperPos = { ...KEEPER_HOME }
  private opponentKeeper: KeeperPos = { ...KEEPER_HOME }
  private seq = 0

  constructor(private skill = 0.6) {
    super()
  }

  private later(ms: number, fn: () => void) {
    const id = setTimeout(() => {
      this.timers.delete(id)
      fn()
    }, ms)
    this.timers.add(id)
  }

  private reply(msg: Msg, delay = 30) {
    this.later(delay, () => !this.closed && this.emit(msg))
  }

  send(msg: Msg) {
    if (this.closed) return
    switch (msg.t) {
      case 'hello':
        this.reply({ t: 'hello', name: BOT_NAME, v: PROTOCOL_VERSION })
        break
      case 'start':
        this.clearTimers()
        this.match = newMatch(msg.first)
        this.scheduleTurn(0, COUNTDOWN_MS)
        break
      case 'kp':
        this.opponentKeeper = { x: msg.x, h: msg.h, vx: msg.vx }
        break
      case 'shot':
        this.defend(msg.turn, msg.input, !!msg.timeout)
        break
      case 'result':
        this.record(msg.turn, msg.outcome, 0)
        break
      case 'rematch':
        this.reply({ t: 'rematch' }, 600)
        break
      case 'ping':
        this.reply({ t: 'pong', ts: msg.ts }, 5)
        break
      case 'emote':
        if (Math.random() < 0.5) this.reply({ t: 'emote', e: ['😤', '😂', '🔥', '👏'][Math.floor(rand(0, 4))] }, 900)
        break
    }
  }

  sendFast(msg: Msg) {
    this.send(msg)
  }

  private record(turn: number, outcome: Outcome, speedKmh: number) {
    if (!this.match) return
    const shooter = shooterForTurn(this.match, turn)
    this.match = applyKick(this.match, { turn, shooter, outcome, speedKmh })
    if (this.match.winner === null) this.scheduleTurn(turn + 1, OUTCOME_MS)
  }

  private scheduleTurn(turn: number, delay: number) {
    if (!this.match) return
    this.keeper = { ...KEEPER_HOME }
    if (shooterForTurn(this.match, turn) === 1) {
      this.later(delay + rand(1400, 3400), () => this.shoot(turn))
    }
  }

  private shoot(turn: number) {
    if (!this.match || this.match.kicks.length !== turn) return
    // Aim away from where the human keeper is standing.
    const kx = this.opponentKeeper.x
    const side = kx > 180 ? -1 : kx < 180 ? 1 : Math.random() < 0.5 ? -1 : 1
    const goalX = 180 + side * rand(40, 112) + rand(-14, 14)
    const goalH = rand(14, 108)
    const power = Math.min(1, Math.pow(Math.max(0, goalH - 8) / 125, 1 / 1.8) + rand(-0.04, 0.06))
    const ratio = (goalX - 180) / 177
    const dy = (power * MAX_DRAG) / Math.sqrt(1 + ratio * ratio)
    const input: ShotInput = { dx: ratio * dy, dy }
    this.emit({ t: 'shot', turn, input })
  }

  private defend(turn: number, input: ShotInput, timeout: boolean) {
    if (!this.match || this.match.kicks.length !== turn) return
    const shot = computeShot(input)
    if (timeout) {
      this.reply({ t: 'result', turn, outcome: 'wide', kx: this.keeper.x, kh: 0, kvx: 0 })
      this.record(turn, 'wide', 0)
      return
    }
    // A guess of where the ball goes; worse against faster shots.
    const err = (1 - this.skill) * 140 * (0.4 + shot.power)
    const guess = { x: shot.targetX + rand(-err, err), h: Math.max(0, shot.targetH - 70 + rand(-20, 20)) }
    const react = rand(170, 330) * (1.4 - this.skill)
    let elapsed = 0
    const tick = () => {
      if (this.closed) return
      elapsed += KEEPER_SEND_MS
      const target = elapsed < react ? { x: this.keeper.x, h: 0 } : guess
      this.keeper = stepKeeper(this.keeper, target, KEEPER_SEND_MS)
      if (elapsed >= shot.duration) {
        const outcome = resolveShot(shot, this.keeper)
        this.emit({ t: 'result', turn, outcome, kx: this.keeper.x, kh: this.keeper.h, kvx: this.keeper.vx })
        this.record(turn, outcome, shot.speedKmh)
        return
      }
      this.emit({ t: 'kp', turn, seq: ++this.seq, x: this.keeper.x, h: this.keeper.h, vx: this.keeper.vx })
      this.later(KEEPER_SEND_MS, tick)
    }
    this.later(KEEPER_SEND_MS, tick)
  }

  private clearTimers() {
    this.timers.forEach(clearTimeout)
    this.timers.clear()
  }

  close() {
    this.clearTimers()
    this.emitClose()
  }
}
