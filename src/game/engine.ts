import { KEEPER_HOME, type DiveDir, type KeeperPos, type KeeperTarget, type Outcome, type Shot } from './physics'

/** Mutable, per-frame state shared between the game logic and the renderer. */
export interface Engine {
  /** keeper as drawn on screen */
  keeper: KeeperPos
  /** where the local keeper's finger wants him */
  keeperTarget: KeeperTarget
  /** a dive requested by the local keeper (flick), applied on the next frame */
  pendingDive: { dir: DiveDir; high: boolean } | null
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
    keeperTarget: { x: KEEPER_HOME.x, h: 0 },
    pendingDive: null,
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
  e.keeperTarget = { x: KEEPER_HOME.x, h: 0 }
  e.pendingDive = null
  e.remoteKeeper = { ...KEEPER_HOME }
  e.remoteSeq = 0
  e.shot = null
  e.outcome = null
  e.pull = null
  e.aimStart = now
}
