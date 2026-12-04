import { useEffect, useReducer, useRef } from 'react'
import type { Engine } from '../game/engine'
import {
  BALL_R_GOAL,
  BALL_START,
  BALL_R_START,
  GOAL_HEIGHT,
  GOAL_LEFT,
  GOAL_RIGHT,
  GROUND_Y,
  MAX_DRAG,
  POST_W,
  VIEW_H,
  VIEW_W,
  aimFromPull,
  ballAt,
  computeShot,
  powerAt,
  spreadFor,
  type KeeperPos,
  type Shot,
} from '../game/physics'

interface Props {
  engine: Engine
  role: 'shooter' | 'keeper' | 'none'
  keeperColor: string
  showAnchorHint: boolean
  onPointerDown(p: { x: number; y: number }, id: number): void
  onPointerMove(p: { x: number; y: number }, id: number): void
  onPointerUp(p: { x: number; y: number }, id: number): void
}

const TOP = GROUND_Y - GOAL_HEIGHT
/** extra stadium above the logical playfield, room for the HUD */
const SKY = 50
const AD_Y = TOP - 34

export function Pitch(props: Props) {
  const { engine: e, keeperColor } = props
  const [, force] = useReducer((n: number) => n + 1, 0)
  const svgRef = useRef<SVGSVGElement>(null)

  useEffect(() => {
    let raf = 0
    const loop = () => {
      force()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  const toLocal = (ev: React.PointerEvent) => {
    const svg = svgRef.current!
    const pt = svg.createSVGPoint()
    pt.x = ev.clientX
    pt.y = ev.clientY
    const m = svg.getScreenCTM()
    if (!m) return { x: 0, y: 0 }
    const r = pt.matrixTransform(m.inverse())
    return { x: r.x, y: r.y }
  }

  const now = performance.now()
  const ball = ballState(e, now)
  const pull = e.pull
  const power = pull ? powerAt(now - e.chargeStart) : 0

  return (
    <svg
      ref={svgRef}
      viewBox={`0 ${-SKY} ${VIEW_W} ${VIEW_H + SKY}`}
      preserveAspectRatio="xMidYMid slice"
      className="absolute inset-0 h-full w-full touch-none select-none"
      onPointerDown={(ev) => {
        ;(ev.target as Element).setPointerCapture?.(ev.pointerId)
        props.onPointerDown(toLocal(ev), ev.pointerId)
      }}
      onPointerMove={(ev) => props.onPointerMove(toLocal(ev), ev.pointerId)}
      onPointerUp={(ev) => props.onPointerUp(toLocal(ev), ev.pointerId)}
      onPointerCancel={(ev) => props.onPointerUp(toLocal(ev), ev.pointerId)}
    >
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#020617" />
          <stop offset="1" stopColor="#0b2a1c" />
        </linearGradient>
        <linearGradient id="grass" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#15803d" />
          <stop offset="1" stopColor="#0d5c2b" />
        </linearGradient>
        <radialGradient id="light" cx="0.5" cy="0" r="0.8">
          <stop offset="0" stopColor="#fef9c3" stopOpacity="0.35" />
          <stop offset="1" stopColor="#fef9c3" stopOpacity="0" />
        </radialGradient>
        <pattern id="net" width="9" height="9" patternUnits="userSpaceOnUse">
          <path d="M0 0L9 9M9 0L0 9" stroke="#e2e8f0" strokeOpacity="0.35" strokeWidth="0.7" />
        </pattern>
        <pattern id="crowd" width="14" height="12" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="2.6" fill="#334155" />
          <circle cx="11" cy="9" r="2.6" fill="#1e293b" />
        </pattern>
        <radialGradient id="ballShade" cx="0.36" cy="0.32" r="0.75">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="0.55" stopColor="#64748b" stopOpacity="0.12" />
          <stop offset="1" stopColor="#0f172a" stopOpacity="0.62" />
        </radialGradient>
        <radialGradient id="ballBase" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e2e8f0" />
        </radialGradient>
        <clipPath id="ballClip">
          <circle r="10" />
        </clipPath>
      </defs>

      {/* Stadium */}
      <rect y={-SKY} width={VIEW_W} height={VIEW_H + SKY} fill="url(#sky)" />
      <rect y={-SKY + 20} width={VIEW_W} height={AD_Y + SKY - 20} fill="url(#crowd)" opacity="0.9" />
      <rect y={AD_Y + 24} width={VIEW_W} height={222 - AD_Y - 24} fill="#0b2a1c" />
      <rect y={AD_Y + 24} width={VIEW_W} height={222 - AD_Y - 24} fill="url(#crowd)" opacity="0.35" />
      <Crowd now={now} />
      <ellipse cx="40" cy={-SKY} rx="160" ry="140" fill="url(#light)" />
      <ellipse cx="320" cy={-SKY} rx="160" ry="140" fill="url(#light)" />
      {[30, 330].map((x) => (
        <g key={x}>
          <rect x={x - 14} y={-SKY + 6} width="28" height="12" rx="2" fill="#f8fafc" />
          <rect x={x - 14} y={-SKY + 6} width="28" height="12" rx="2" fill="#fde68a" opacity={0.6 + 0.2 * Math.sin(now / 300 + x)} />
        </g>
      ))}

      {/* Ad boards (branding) */}
      <g>
        <rect x="-5" y={AD_Y} width={VIEW_W + 10} height="24" fill="#0f172a" />
        <rect x="-5" y={AD_Y} width={VIEW_W + 10} height="2" fill="#22d3ee" />
        <rect x="-5" y={AD_Y + 22} width={VIEW_W + 10} height="2" fill="#22d3ee" />
        <text x={-((now / 30) % 241.8)} y={AD_Y + 17} fill="#e2e8f0" fontFamily="Bungee" fontSize="12" letterSpacing="1">
          {'PENALTY DUEL ⚽ BY AMIR ALI ⚽ PENALTY DUEL ⚽ BY AMIR ALI ⚽ PENALTY DUEL ⚽ BY AMIR ALI ⚽'}
        </text>
      </g>

      {/* Pitch */}
      <rect y="222" width={VIEW_W} height={VIEW_H - 222} fill="url(#grass)" />
      {Array.from({ length: 8 }).map((_, i) => {
        const y0 = 222 + Math.pow(i / 8, 1.6) * (VIEW_H - 222)
        const y1 = 222 + Math.pow((i + 1) / 8, 1.6) * (VIEW_H - 222)
        return i % 2 ? <rect key={i} y={y0} width={VIEW_W} height={y1 - y0} fill="#000" opacity="0.07" /> : null
      })}
      <g stroke="#f8fafc" strokeOpacity="0.75" strokeWidth="2" fill="none">
        <line x1="-10" y1={GROUND_Y} x2={VIEW_W + 10} y2={GROUND_Y} />
        <path d={`M ${GOAL_LEFT - 34} ${GROUND_Y} L ${GOAL_LEFT - 50} ${GROUND_Y + 38} L ${GOAL_RIGHT + 50} ${GROUND_Y + 38} L ${GOAL_RIGHT + 34} ${GROUND_Y}`} />
        <path d={`M -20 ${GROUND_Y} L -60 ${GROUND_Y + 170} L ${VIEW_W + 60} ${GROUND_Y + 170} L ${VIEW_W + 20} ${GROUND_Y}`} />
        <path d={`M 120 ${GROUND_Y + 170} Q 180 ${GROUND_Y + 215} 240 ${GROUND_Y + 170}`} />
      </g>
      <ellipse cx={BALL_START.x} cy={BALL_START.y + 4} rx="6" ry="3" fill="#f8fafc" opacity="0.8" />

      {/* Goal */}
      <rect x={GOAL_LEFT} y={TOP} width={GOAL_RIGHT - GOAL_LEFT} height={GOAL_HEIGHT} fill="#0f172a" opacity="0.35" />
      <rect x={GOAL_LEFT} y={TOP} width={GOAL_RIGHT - GOAL_LEFT} height={GOAL_HEIGHT} fill="url(#net)" />
      <path
        d={`M ${GOAL_LEFT} ${GROUND_Y} L ${GOAL_LEFT + 16} ${TOP + 22} L ${GOAL_RIGHT - 16} ${TOP + 22} L ${GOAL_RIGHT} ${GROUND_Y}`}
        stroke="#e2e8f0"
        strokeOpacity="0.3"
        fill="none"
      />

      {/* Ball behind the keeper when it's in the net */}
      {ball && ball.behind && <Ball b={ball} />}

      <Keeper k={e.keeper} color={keeperColor} now={now} />

      {/* Posts on top of the keeper */}
      <g fill="#f8fafc">
        <rect x={GOAL_LEFT - POST_W / 2} y={TOP - POST_W / 2} width={POST_W} height={GOAL_HEIGHT + POST_W / 2} />
        <rect x={GOAL_RIGHT - POST_W / 2} y={TOP - POST_W / 2} width={POST_W} height={GOAL_HEIGHT + POST_W / 2} />
        <rect x={GOAL_LEFT - POST_W / 2} y={TOP - POST_W / 2} width={GOAL_RIGHT - GOAL_LEFT + POST_W} height={POST_W} />
      </g>

      {/* Aim guide (only the shooter sees it) */}
      {pull && props.role === 'shooter' && <AimGuide pull={pull} power={power} />}

      {ball && !ball.behind && <Ball b={ball} />}

      {props.showAnchorHint && !pull && (
        <g pointerEvents="none">
          <circle cx={BALL_START.x} cy={BALL_START.y} r={30 + 6 * Math.sin(now / 200)} fill="none" stroke="#fde047" strokeWidth="2.5" strokeDasharray="6 6" opacity="0.9" />
          <text x={BALL_START.x} y={BALL_START.y - 44} textAnchor="middle" fill="#fde047" fontFamily="Bungee" fontSize="12">
            PULL BACK TO AIM
          </text>
        </g>
      )}
    </svg>
  )
}

interface BallDraw {
  x: number
  y: number
  r: number
  shadowX: number
  shadowY: number
  spin: number
  opacity: number
  behind: boolean
  trail?: number
  t?: number
  shot?: Shot
}

function ballState(e: Engine, now: number): BallDraw | null {
  if (!e.shot) {
    // resting on the spot; nudge it towards the finger while pulling
    const p = e.pull
    const k = p ? Math.min(1, Math.hypot(p.dx, p.dy) / MAX_DRAG) : 0
    const dx = p ? (-p.dx / Math.max(1, Math.hypot(p.dx, p.dy))) * 10 * k : 0
    const dy = p ? (p.dy / Math.max(1, Math.hypot(p.dx, p.dy))) * 10 * k : 0
    return { x: BALL_START.x + dx, y: BALL_START.y + dy, r: BALL_R_START, shadowX: BALL_START.x + dx, shadowY: BALL_START.y + 4 + dy, spin: 0, opacity: 1, behind: false }
  }
  const s = e.shot
  const elapsed = now - e.shotStart
  const t = elapsed / s.duration
  if (t <= 1 || !e.outcome) {
    const b = ballAt(s, Math.min(t, 1))
    return { ...b, spin: elapsed * (0.6 + s.power * 0.9), opacity: 1, behind: false, trail: s.power, t: Math.min(t, 1), shot: s }
  }
  // After the goal line: play out what happened
  const end = ballAt(s, 1)
  const after = Math.max(0, now - Math.max(e.outcomeStart, e.shotStart + s.duration)) / 1000
  const dirX = (s.targetX - BALL_START.x) / (s.duration / 1000) / 3
  let x = end.x
  let y = end.y
  let r = end.r
  let opacity = 1
  let behind = false
  let shadowY = GROUND_Y
  switch (e.outcome) {
    case 'goal': {
      const u = Math.min(1, after / 0.35)
      x = end.x + dirX * 0.15 * u
      y = end.y - 8 * u + Math.min(end.h, 400 * Math.max(0, after - 0.35) ** 2 * 3)
      y = Math.min(y, GROUND_Y - 14 - BALL_R_GOAL)
      r = end.r * (1 - 0.25 * u)
      shadowY = GROUND_Y - 14
      behind = true
      break
    }
    case 'save': {
      const side = Math.sign(end.x - e.keeper.x) || 1
      x = end.x + side * 170 * after
      y = end.y + 260 * after - 0 + 500 * after * after * 0.3
      r = end.r + after * 8
      shadowY = GROUND_Y + 200 * after
      opacity = Math.max(0, 1 - after / 1.4)
      break
    }
    case 'post': {
      const side = end.x < 180 ? 1 : -1
      x = end.x + side * 60 * after
      y = end.y + 300 * after
      r = end.r + after * 9
      shadowY = GROUND_Y + 300 * after
      opacity = Math.max(0, 1 - after / 1.2)
      break
    }
    default: {
      x = end.x + dirX * after * 2
      y = end.y - 120 * after
      r = Math.max(2, end.r - after * 6)
      opacity = Math.max(0, 1 - after / 0.6)
      behind = true
    }
  }
  return { x, y, r, shadowX: x, shadowY, spin: (now - e.shotStart) * 0.5, opacity, behind }
}

function Ball({ b }: { b: BallDraw }) {
  const s = b.r / 10
  // Speed streak behind hard shots
  const trail: React.ReactNode[] = []
  if (b.shot && b.t !== undefined && (b.trail ?? 0) > 0.35 && b.t < 1) {
    for (let i = 1; i <= 4; i++) {
      const g = ballAt(b.shot, b.t - i * 0.035)
      trail.push(<circle key={i} cx={g.x} cy={g.y} r={g.r * (1 - i * 0.12)} fill="#fff" opacity={(0.22 - i * 0.045) * (b.trail ?? 0)} />)
    }
  }
  return (
    <g opacity={b.opacity} pointerEvents="none">
      <ellipse cx={b.shadowX} cy={b.shadowY} rx={b.r * 0.95} ry={b.r * 0.32} fill="#000" opacity="0.32" />
      {trail}
      <g transform={`translate(${b.x} ${b.y}) scale(${s})`}>
        <circle r="10" fill="url(#ballBase)" />
        <g clipPath="url(#ballClip)">
          <g transform={`rotate(${b.spin})`}>
            <BallPanels />
          </g>
        </g>
        <circle r="10" fill="url(#ballShade)" />
        <ellipse cx="-3.6" cy="-4.4" rx="3.2" ry="2" fill="#fff" opacity="0.75" transform="rotate(-30 -3.6 -4.4)" />
        <circle r="9.7" fill="none" stroke="#0f172a" strokeOpacity="0.55" strokeWidth="0.6" />
      </g>
    </g>
  )
}

/** Classic truncated-icosahedron look: a centre pentagon, five around it, seams between. */
function BallPanels() {
  const centre = pentagon(3.4)
  const outer = [0, 72, 144, 216, 288].map((a) => {
    const rad = ((a - 90) * Math.PI) / 180
    const cx = Math.cos(rad) * 9.6
    const cy = Math.sin(rad) * 9.6
    return { a, cx, cy }
  })
  return (
    <g>
      {outer.map(({ a, cx, cy }) => (
        <g key={a}>
          {/* seams from centre pentagon corners to outer pentagons */}
          <line x1="0" y1="-3.4" x2="0" y2="-6.6" transform={`rotate(${a})`} stroke="#334155" strokeWidth="0.45" />
          <line x1="0" y1="-6.6" x2="3.3" y2="-8.2" transform={`rotate(${a + 36})`} stroke="#334155" strokeWidth="0.35" opacity="0.7" />
          <polygon points={pentagon(3.1)} transform={`translate(${cx} ${cy}) rotate(${a + 180})`} fill="#111827" />
        </g>
      ))}
      <polygon points={centre} fill="#111827" />
      {/* subtle accent ring for branding */}
      <circle r="5.6" fill="none" stroke="#22d3ee" strokeOpacity="0.35" strokeWidth="0.5" />
    </g>
  )
}

function pentagon(r: number) {
  return Array.from({ length: 5 })
    .map((_, i) => {
      const a = (-90 + i * 72) * (Math.PI / 180)
      return `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`
    })
    .join(' ')
}

const easeOut = (t: number) => 1 - (1 - t) * (1 - t)

function Keeper({ k, color, now }: { k: KeeperPos; color: string; now: number }) {
  const committed = k.dive !== null
  const diving = k.dive === -1 || k.dive === 1
  const prog = committed ? easeOut(Math.min(1, k.diveT / 170)) : 0
  const angle = diving ? (k.dive as number) * (k.high ? 58 : 82) * prog : 0
  const shuffling = !committed && Math.abs(k.vx) > 1
  const bob = !committed ? Math.sin(now / (shuffling ? 70 : 180)) * (shuffling ? 1.6 : 1) : 0
  const feetY = GROUND_Y - k.h
  // arms: ready stance -> straight up when committed
  const up = committed ? prog : 0
  const gx = 26 * (1 - up) + 8 * up
  const gy = -60 * (1 - up) + -95 * up
  return (
    <g pointerEvents="none">
      <ellipse cx={k.x + (diving ? (k.dive as number) * 30 * prog : 0)} cy={GROUND_Y + 1} rx={16 + (diving ? 26 * prog : 0)} ry="4" fill="#000" opacity={0.35 - Math.min(0.2, k.h / 200)} />
      <g transform={`translate(${k.x} ${feetY + bob}) rotate(${angle}) scale(0.86)`}>
        {/* legs */}
        <rect x="-11" y="-30" width="8" height="30" rx="3" fill="#0f172a" />
        <rect x="3" y="-30" width="8" height="30" rx="3" fill="#0f172a" />
        <rect x="-12" y="-4" width="10" height="5" rx="2" fill="#f8fafc" />
        <rect x="2" y="-4" width="10" height="5" rx="2" fill="#f8fafc" />
        {/* shorts */}
        <rect x="-13" y="-38" width="26" height="12" rx="3" fill="#111827" />
        {/* arms */}
        <g stroke={color} strokeWidth="7" strokeLinecap="round">
          <line x1="-12" y1="-62" x2={-gx} y2={gy + 4} />
          <line x1="12" y1="-62" x2={gx} y2={gy + 4} />
        </g>
        {/* gloves */}
        <circle cx={-gx} cy={gy} r="6.5" fill="#fde047" stroke="#0f172a" strokeWidth="1" />
        <circle cx={gx} cy={gy} r="6.5" fill="#fde047" stroke="#0f172a" strokeWidth="1" />
        {/* body */}
        <rect x="-15" y="-66" width="30" height="32" rx="7" fill={color} />
        <rect x="-15" y="-52" width="30" height="4" fill="#000" opacity="0.2" />
        <text x="0" y="-41" textAnchor="middle" fontFamily="Bungee" fontSize="10" fill="#0f172a">
          1
        </text>
        {/* head */}
        <circle cx="0" cy="-74" r="9" fill="#e0a97a" />
        <path d="M -9 -76 Q 0 -88 9 -76 Z" fill="#1f2937" />
      </g>
    </g>
  )
}

function AimGuide({ pull, power }: { pull: { dx: number; dy: number }; power: number }) {
  const len = Math.hypot(pull.dx, pull.dy) || 1
  const clamped = Math.min(len, MAX_DRAG)
  const ux = pull.dx / len
  const uy = pull.dy / len
  const fingerX = BALL_START.x - ux * clamped
  const fingerY = BALL_START.y + uy * clamped
  const aim = aimFromPull(pull.dx, pull.dy)
  const color = power < 0.6 ? '#4ade80' : power < 0.85 ? '#facc15' : '#f87171'
  const preview = aim.valid ? computeShot({ x: aim.x, h: aim.h, p: 0.5 }) : null
  const onTarget = preview?.natural === 'in'
  const rx = aim.x
  const ry = GROUND_Y - aim.h
  const spread = spreadFor(power) + BALL_R_GOAL
  const dots: React.ReactNode[] = []
  if (preview) {
    for (let i = 1; i <= 9; i++) {
      const b = ballAt(preview, i / 10)
      dots.push(<circle key={i} cx={b.x} cy={b.y} r={2.6 - i * 0.12} fill="#fde047" opacity={0.85 - i * 0.07} />)
    }
  }
  return (
    <g pointerEvents="none">
      {/* rubber band from the anchor to the finger */}
      <line x1={BALL_START.x - 15} y1={BALL_START.y} x2={fingerX} y2={fingerY} stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
      <line x1={BALL_START.x + 15} y1={BALL_START.y} x2={fingerX} y2={fingerY} stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
      <circle cx={fingerX} cy={fingerY} r="12" fill="#fde047" fillOpacity="0.25" stroke="#fde047" strokeWidth="2.5" />
      {dots}
      {aim.valid && (
        <g>
          {/* target reticle: its size shows how much a shot this hard can stray */}
          <circle cx={rx} cy={ry} r={spread} fill={onTarget ? '#4ade80' : '#f87171'} fillOpacity="0.15" stroke={onTarget ? '#4ade80' : '#f87171'} strokeWidth="2" strokeDasharray="4 3" />
          <line x1={rx - 6} y1={ry} x2={rx + 6} y2={ry} stroke="#fff" strokeWidth="1.5" />
          <line x1={rx} y1={ry - 6} x2={rx} y2={ry + 6} stroke="#fff" strokeWidth="1.5" />
        </g>
      )}
      {/* power meter ring around the ball (swings up and down while you hold) */}
      <circle cx={BALL_START.x} cy={BALL_START.y} r="25" fill="none" stroke="#0f172a" strokeOpacity="0.6" strokeWidth="7" />
      <circle
        cx={BALL_START.x}
        cy={BALL_START.y}
        r="25"
        fill="none"
        stroke={color}
        strokeWidth="5"
        strokeDasharray={`${power * 157} 158`}
        transform={`rotate(-90 ${BALL_START.x} ${BALL_START.y})`}
        strokeLinecap="round"
      />
    </g>
  )
}

function Crowd({ now }: { now: number }) {
  // A few animated "flashes" in the crowd
  return (
    <g>
      {Array.from({ length: 14 }).map((_, i) => {
        const x = (i * 53) % VIEW_W
        const y = -20 + ((i * 37) % 120)
        const on = Math.sin(now / 140 + i * 13) > 0.92
        return on ? <circle key={i} cx={x} cy={y} r="2" fill="#fff" opacity="0.9" /> : null
      })}
    </g>
  )
}
