import { KEEPER_HOME, type KeeperPos, type Outcome, type Shot, type ShotInput } from './physics'

/** Mutable, per-frame state shared between the game logic and the renderer. */
export interface Engine {
  /** keeper as drawn on screen */
  keeper: KeeperPos
  /** where the local keeper's finger wants to go */
  keeperTarget: { x: number; h: number }
  /** latest keeper position received from the network */
  remoteKeeper: KeeperPos
  remoteSeq: number
  shot: Shot | null
  shotStart: number
  outcome: Outcome | null
  outcomeStart: number
  /** shooter's current pull vector while dragging */
  pull: ShotInput | null
  aimStart: number
}

export function createEngine(): Engine {
  return {
    keeper: { ...KEEPER_HOME },
    keeperTarget: { x: KEEPER_HOME.x, h: 0 },
    remoteKeeper: { ...KEEPER_HOME },
    remoteSeq: 0,
    shot: null,
    shotStart: 0,
    outcome: null,
    outcomeStart: 0,
    pull: null,
    aimStart: 0,
  }
}

export function resetForTurn(e: Engine, now: number) {
  e.keeper = { ...KEEPER_HOME }
  e.keeperTarget = { x: KEEPER_HOME.x, h: 0 }
  e.remoteKeeper = { ...KEEPER_HOME }
  e.remoteSeq = 0
  e.shot = null
  e.outcome = null
  e.pull = null
  e.aimStart = now
}
