// Shared, deterministic game physics. Both peers (and the practice bot) run
// exactly the same functions so a shot looks identical on every screen.

/** Logical playfield size (SVG viewBox). Everything below is in these units. */
export const VIEW_W = 360
export const VIEW_H = 640

export const GOAL_LEFT = 60
export const GOAL_RIGHT = 300
export const GROUND_Y = 262 // goal line on screen
export const GOAL_HEIGHT = 112 // crossbar height above the goal line
export const POST_W = 6

export const BALL_START = { x: 180, y: 548 }
export const BALL_R_START = 14
export const BALL_R_GOAL = 7

export const MAX_DRAG = 140 // pull distance for full power
export const MIN_POWER = 0.12

export const KEEPER_MIN_X = GOAL_LEFT + 14
export const KEEPER_MAX_X = GOAL_RIGHT - 14
export const KEEPER_MAX_JUMP = 52
export const KEEPER_SPEED_X = 190 // units / second
export const KEEPER_SPEED_Y = 170
export const KEEPER_HALF_W = 20
export const KEEPER_DIVE_REACH = 16 // extra arm reach while moving fast sideways
export const KEEPER_HEIGHT = 82

export const SHOT_CLOCK_MS = 10_000

export type Outcome = 'goal' | 'save' | 'wide' | 'over' | 'post'

export interface ShotInput {
  /** pull vector = ball - finger (points where the ball will travel) */
  dx: number
  dy: number
}

export interface Shot {
  input: ShotInput
  power: number // 0..1
  targetX: number // where the ball crosses the goal line (screen x)
  targetH: number // height above ground at the goal line
  duration: number // ms from strike to goal line
  speedKmh: number
  /** outcome ignoring the keeper */
  natural: 'in' | 'wide' | 'over' | 'post'
}

export interface KeeperPos {
  x: number
  /** jump height above ground */
  h: number
  /** horizontal velocity (for dive pose / reach) */
  vx: number
}

export const KEEPER_HOME: KeeperPos = { x: 180, h: 0, vx: 0 }

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

export function powerOf(input: ShotInput) {
  return clamp(Math.hypot(input.dx, input.dy) / MAX_DRAG, 0, 1)
}

export function isValidPull(input: ShotInput) {
  return input.dy > 8 && powerOf(input) >= MIN_POWER
}

export function computeShot(input: ShotInput): Shot {
  const power = powerOf(input)
  // Extend the aim line from the ball to the goal line.
  const ratio = clamp(input.dx / Math.max(input.dy, 12), -1.6, 1.6)
  const targetX = BALL_START.x + ratio * (BALL_START.y - GROUND_Y) * 0.62
  // More power -> faster, but also rises: blast it too hard and it sails over.
  const targetH = 8 + Math.pow(power, 1.8) * 125
  const duration = Math.round(1050 - 560 * power)
  const speedKmh = Math.round(42 + power * 92)

  let natural: Shot['natural'] = 'in'
  const r = BALL_R_GOAL
  const nearPost =
    Math.abs(targetX - GOAL_LEFT) < r + POST_W / 2 || Math.abs(targetX - GOAL_RIGHT) < r + POST_W / 2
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
  // height above ground: rises towards targetH with a small arc
  const h = shot.targetH * e + Math.sin(Math.PI * e) * (18 + shot.targetH * 0.15)
  const r = lerp(BALL_R_START, BALL_R_GOAL, e)
  return { x, y: groundY - h, r, shadowX: x, shadowY: groundY, h }
}

/** Keeper body box in screen coords. */
export function keeperBox(k: KeeperPos) {
  const diving = Math.min(1, Math.abs(k.vx) / KEEPER_SPEED_X)
  const halfW = KEEPER_HALF_W + KEEPER_DIVE_REACH * diving
  const bottom = GROUND_Y - k.h
  return { left: k.x - halfW, right: k.x + halfW, top: bottom - KEEPER_HEIGHT, bottom }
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

/** Move the keeper toward a target with capped speed. */
export function stepKeeper(k: KeeperPos, target: { x: number; h: number }, dtMs: number): KeeperPos {
  const dt = dtMs / 1000
  const tx = clamp(target.x, KEEPER_MIN_X, KEEPER_MAX_X)
  const th = clamp(target.h, 0, KEEPER_MAX_JUMP)
  const maxDx = KEEPER_SPEED_X * dt
  const maxDh = KEEPER_SPEED_Y * dt
  const dx = clamp(tx - k.x, -maxDx, maxDx)
  const dh = clamp(th - k.h, -maxDh, maxDh)
  const vxRaw = dt > 0 ? dx / dt : 0
  return { x: k.x + dx, h: k.h + dh, vx: lerp(k.vx, vxRaw, 0.5) }
}

export const OUTCOME_TEXT: Record<Outcome, string> = {
  goal: 'GOAL!',
  save: 'SAVED!',
  wide: 'WIDE!',
  over: 'OVER THE BAR!',
  post: 'OFF THE POST!',
}
