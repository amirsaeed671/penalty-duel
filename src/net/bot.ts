import {
  GOAL_CENTER,
  KEEPER_HOME,
  computeShot,
  lockDive,
  spreadFor,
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

  constructor(private skill = 0.55) {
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
        this.opponentKeeper = msg.k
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
    const side = kx > GOAL_CENTER + 8 ? -1 : kx < GOAL_CENTER - 8 ? 1 : Math.random() < 0.5 ? -1 : 1
    const x = GOAL_CENTER + side * rand(50, 128)
    const h = rand(4, 118)
    const p = rand(0.45, 0.95)
    const spread = spreadFor(p) * Math.random()
    const ang = rand(0, Math.PI * 2)
    const input: ShotInput = { x: x + Math.cos(ang) * spread, h: Math.max(0, h + Math.sin(ang) * spread * 0.8), p }
    this.emit({ t: 'shot', turn, input })
  }

  private defend(turn: number, input: ShotInput, timeout: boolean) {
    if (!this.match || this.match.kicks.length !== turn) return
    const shot = computeShot(input)
    if (timeout) {
      this.reply({ t: 'result', turn, outcome: 'wide', k: this.keeper })
      this.record(turn, 'wide', 0)
      return
    }
    // Read the shot with some error (worse against harder shots) after a human-ish reaction time.
    const err = (1 - this.skill) * 200 * (0.5 + shot.power)
    const guessX = shot.targetX + rand(-err, err)
    const guessHigh = shot.targetH + rand(-25, 25) > 55
    const react = rand(300, 500) * (1.5 - this.skill)
    let elapsed = 0
    const none = { left: false, right: false, up: false }
    const tick = () => {
      if (this.closed) return
      elapsed += KEEPER_SEND_MS
      if (elapsed >= react && this.keeper.dive === null) {
        const d = guessX - this.keeper.x
        const dir = Math.abs(d) < 22 ? 0 : d < 0 ? -1 : 1
        this.keeper = lockDive(this.keeper, { left: dir === -1, right: dir === 1, up: guessHigh })
      }
      this.keeper = stepKeeper(this.keeper, none, KEEPER_SEND_MS)
      if (elapsed >= shot.duration) {
        const outcome = resolveShot(shot, this.keeper)
        this.emit({ t: 'result', turn, outcome, k: this.keeper })
        this.record(turn, outcome, shot.speedKmh)
        return
      }
      this.emit({ t: 'kp', turn, seq: ++this.seq, k: this.keeper })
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
