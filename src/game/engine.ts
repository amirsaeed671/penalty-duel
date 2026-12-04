import { KEEPER_HOME, type KeeperInput, type KeeperPos, type Outcome, type Shot } from './physics'

/** Mutable, per-frame state shared between the game logic and the renderer. */
export interface Engine {
  /** keeper as drawn on screen */
  keeper: KeeperPos
  /** buttons the local keeper is holding */
  keeperInput: KeeperInput
  /** a lock-in requested by the local keeper, applied on the next frame */
  wantLock: boolean
  /** latest keeper position received from the network */
  remoteKeeper: KeeperPos
  remoteSeq: number
  /** when remoteKeeper was received */
  remoteAt: number
  shot: Shot | null
  shotStart: number
  outcome: Outcome | null
  outcomeStart: number
  /** shooter's current pull (dx = ball.x - finger.x, dy = finger.y - ball.y) */
  pull: { dx: number; dy: number } | null
  /** when the current pull started charging */
  chargeStart: number
  aimStart: number
}

export function createEngine(): Engine {
  return {
    keeper: { ...KEEPER_HOME },
    keeperInput: { left: false, right: false, up: false },
    wantLock: false,
    remoteKeeper: { ...KEEPER_HOME },
    remoteSeq: 0,
    remoteAt: 0,
    shot: null,
    shotStart: 0,
    outcome: null,
    outcomeStart: 0,
    pull: null,
    chargeStart: 0,
    aimStart: 0,
  }
}

export function resetForTurn(e: Engine, now: number) {
  e.keeper = { ...KEEPER_HOME }
  e.keeperInput = { left: false, right: false, up: false }
  e.wantLock = false
  e.remoteKeeper = { ...KEEPER_HOME }
  e.remoteSeq = 0
  e.shot = null
  e.outcome = null
  e.pull = null
  e.aimStart = now
}
