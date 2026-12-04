// Shared, deterministic game physics. Both peers (and the practice bot) run
// exactly the same functions so a shot looks identical on every screen.

/** Logical playfield size (SVG viewBox). Everything below is in these units. */
export const VIEW_W = 360
export const VIEW_H = 640

export const GOAL_LEFT = 38
export const GOAL_RIGHT = 322
export const GROUND_Y = 262 // goal line on screen
export const GOAL_HEIGHT = 128 // crossbar height above the goal line
export const POST_W = 6
export const GOAL_CENTER = (GOAL_LEFT + GOAL_RIGHT) / 2

export const BALL_START = { x: 180, y: 548 }
export const BALL_R_START = 15
export const BALL_R_GOAL = 7

// ---- Shooting (slingshot) ----
// The finger position relative to the ball picks WHERE the ball goes (mirrored:
// pull down-left to aim right, pull further down to aim higher). Holding the pull
// charges a power meter that swings up and down; release picks HOW HARD.
export const MAX_DRAG = 150
export const MIN_PULL = 18
export const AIM_X_GAIN = 1.9 // finger dx -> goal x
export const AIM_H_GAIN = 1.25 // finger dy -> goal height
export const AIM_H_OFFSET = 26 // finger dy that aims at the ground
export const POWER_CYCLE_MS = 1500 // empty -> full -> empty
export const MIN_SHOT_POWER = 0.15

// ---- Keeper ----
export const KEEPER_MIN_X = GOAL_LEFT + 12
export const KEEPER_MAX_X = GOAL_RIGHT - 12
export const KEEPER_SPEED_X = 150 // following the finger, before committing to a dive
export const KEEPER_SPEED_Y = 140
export const KEEPER_MAX_JUMP = 34
/** a sideways finger flick faster than this (units/s) locks in a dive */
export const FLICK_SPEED = 700
export const KEEPER_HEIGHT = 70
export const KEEPER_HALF_W = 15
export const DIVE_MS = 300 // explosive part of a dive
export const DIVE_SPEED = 330 // units / s while diving
export const DIVE_SETTLE_MS = 450 // back on the ground after this
export const DIVE_LOW_PEAK = 12
export const DIVE_HIGH_PEAK = 44
export const JUMP_PEAK = 40

export const SHOT_CLOCK_MS = 10_000

export type Outcome = 'goal' | 'save' | 'wide' | 'over' | 'post'

export interface ShotInput {
  /** aimed point at the goal line (screen x) */
  x: number
  /** aimed height above the ground at the goal line */
  h: number
  /** release power 0..1 */
  p: number
}

export interface Shot {
  input: ShotInput
  power: number
  targetX: number
  targetH: number
  duration: number // ms from strike to goal line
  speedKmh: number
  /** outcome ignoring the keeper */
  natural: 'in' | 'wide' | 'over' | 'post'
}

/** -1 dive left, 1 dive right, 0 straight jump, null = not committed */
export type DiveDir = -1 | 0 | 1

export interface KeeperPos {
  x: number
  /** height of the feet above the ground */
  h: number
  vx: number
  /** set once the keeper has locked in a dive / jump */
  dive: DiveDir | null
  high: boolean
  /** ms since the dive started */
  diveT: number
}

export const KEEPER_HOME: KeeperPos = { x: 180, h: 0, vx: 0, dive: null, high: false, diveT: 0 }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Finger -> aim point (before power). Pull vector: dx = ball.x - finger.x, dy = finger.y - ball.y */
export function aimFromPull(dx: number, dy: number) {
  const len = Math.hypot(dx, dy)
  const k = len > MAX_DRAG ? MAX_DRAG / len : 1
  return {
    x: GOAL_CENTER + dx * k * AIM_X_GAIN,
    h: Math.max(0, (dy * k - AIM_H_OFFSET) * AIM_H_GAIN),
    valid: dy > 0 && len >= MIN_PULL,
  }
}

/** Ping-pong power meter while charging. */
export function powerAt(chargeMs: number) {
  const ph = (chargeMs % POWER_CYCLE_MS) / POWER_CYCLE_MS
  return ph < 0.5 ? ph * 2 : 2 - ph * 2
}

/** How far a hard shot can stray from the aim point (shooter applies it on release). */
export function spreadFor(power: number) {
  return 3 + Math.pow(power, 2.2) * 22
}

export function computeShot(input: ShotInput): Shot {
  const power = clamp(input.p, 0, 1)
  const targetX = input.x
  // Hard shots rise a touch more than aimed.
  const targetH = Math.max(0, input.h + power * power * 10)
  const duration = Math.round(1020 - 600 * power)
  const speedKmh = Math.round(45 + power * 90)

  let natural: Shot['natural'] = 'in'
  const r = BALL_R_GOAL
  const nearPost = Math.abs(targetX - GOAL_LEFT) < r + POST_W / 2 || Math.abs(targetX - GOAL_RIGHT) < r + POST_W / 2
  const nearBar = Math.abs(targetH - GOAL_HEIGHT) < r + POST_W / 2
  if ((nearPost && targetH < GOAL_HEIGHT + r) || (nearBar && targetX > GOAL_LEFT - r && targetX < GOAL_RIGHT + r)) {
    natural = 'post'
  } else if (targetX < GOAL_LEFT || targetX > GOAL_RIGHT) {
    natural = 'wide'
  } else if (targetH > GOAL_HEIGHT) {
    natural = 'over'
  }
  return { input, power, targetX, targetH, duration, speedKmh, natural }
}

/** Ball position along its flight. t in [0,1] (strike -> goal line). */
export function ballAt(shot: Shot, t: number) {
  const e = clamp(t, 0, 1)
  const groundY = lerp(BALL_START.y, GROUND_Y, e)
  const x = lerp(BALL_START.x, shot.targetX, e)
  // Driven shots fly flatter, soft ones loop more.
  const loop = (1 - shot.power) * 26 + 6
  const h = shot.targetH * e + Math.sin(Math.PI * e) * loop
  const r = lerp(BALL_R_START, BALL_R_GOAL, e)
  return { x, y: groundY - h, r, shadowX: x, shadowY: groundY, h }
}

/** Keeper hit area in screen coords (matches how Pitch draws the pose). */
export function keeperBox(k: KeeperPos) {
  const feet = GROUND_Y - k.h
  if (k.dive === -1 || k.dive === 1) {
    const reach = k.high ? 66 : 74
    const a = k.x - k.dive * 12
    const b = k.x + k.dive * reach
    return { left: Math.min(a, b), right: Math.max(a, b), top: feet - (k.high ? 66 : 34), bottom: feet + 2 }
  }
  const arms = k.dive === 0 ? 10 : 6
  return { left: k.x - KEEPER_HALF_W - arms, right: k.x + KEEPER_HALF_W + arms, top: feet - KEEPER_HEIGHT - 10, bottom: feet }
}

export function keeperTouchesBall(k: KeeperPos, ball: { x: number; y: number; r: number }) {
  const b = keeperBox(k)
  return ball.x + ball.r > b.left && ball.x - ball.r < b.right && ball.y + ball.r > b.top && ball.y - ball.r < b.bottom
}

/** Resolve the shot at the moment the ball reaches the goal line. */
export function resolveShot(shot: Shot, keeper: KeeperPos): Outcome {
  if (shot.natural === 'wide') return 'wide'
  if (shot.natural === 'over') return 'over'
  const ball = ballAt(shot, 1)
  if (keeperTouchesBall(keeper, ball)) return 'save'
  if (shot.natural === 'post') return 'post'
  return 'goal'
}

/** Where the keeper's finger wants him (before a dive is locked in). */
export interface KeeperTarget {
  x: number
  h: number
}

/** Lock in: commit to a dive (dir -1/1) or a straight jump (0). */
export function lockDive(k: KeeperPos, dir: DiveDir, high: boolean): KeeperPos {
  if (k.dive !== null) return k
  return { ...k, dive: dir, high: high || dir === 0, diveT: 0 }
}

/** Advance the keeper one frame. */
export function stepKeeper(k: KeeperPos, target: KeeperTarget, dtMs: number): KeeperPos {
  const dt = dtMs / 1000
  if (k.dive === null) {
    const tx = clamp(target.x, KEEPER_MIN_X, KEEPER_MAX_X)
    const th = clamp(target.h, 0, KEEPER_MAX_JUMP)
    const dx = clamp(tx - k.x, -KEEPER_SPEED_X * dt, KEEPER_SPEED_X * dt)
    const dh = clamp(th - k.h, -KEEPER_SPEED_Y * dt, KEEPER_SPEED_Y * dt)
    return { ...k, x: k.x + dx, h: k.h + dh, vx: dt > 0 ? dx / dt : 0 }
  }
  const t = k.diveT + dtMs
  const moving = t < DIVE_MS && k.dive !== 0
  const vx = moving ? k.dive * DIVE_SPEED : 0
  const x = clamp(k.x + vx * dt, KEEPER_MIN_X - 30, KEEPER_MAX_X + 30)
  const peak = k.dive === 0 ? JUMP_PEAK : k.high ? DIVE_HIGH_PEAK : DIVE_LOW_PEAK
  // a dive launched mid-jump keeps its height and falls back down
  const falling = Math.max(0, k.h - KEEPER_SPEED_Y * 1.5 * dt)
  const h = t < DIVE_SETTLE_MS ? Math.max(falling, Math.sin((Math.PI * t) / DIVE_SETTLE_MS) * peak) : falling
  return { ...k, x, h, vx, diveT: t }
}

export const OUTCOME_TEXT: Record<Outcome, string> = {
  goal: 'GOAL!',
  save: 'SAVED!',
  wide: 'WIDE!',
  over: 'OVER THE BAR!',
  post: 'OFF THE POST!',
}
