import { useEffect, useReducer, useState } from 'react'
import type { Engine } from '../game/engine'
import { REGULATION_KICKS, goalsOf, isSuddenDeath, kicksOf, roundOf, type MatchState } from '../game/match'
import { SHOT_CLOCK_MS, aimFromPull, computeShot, powerAt } from '../game/physics'
import type { Banner, Phase } from './Game'
import { COLORS } from './Game'
import { isMuted, setMuted, sfx } from '../lib/sound'

interface Props {
  engine: Engine
  me: 0 | 1
  opp: 0 | 1
  names: [string, string]
  match: MatchState | null
  turn: number
  phase: Phase
  role: 'shooter' | 'keeper' | 'none'
  banner: Banner | null
  countdown: number
  ping: number | null
  practice: boolean
  lastSpeed: number | null
  emotes: { id: number; e: string; mine: boolean }[]
  onEmote(e: string): void
  onExit(): void
  onKeeperKey(key: 'left' | 'right' | 'up', down: boolean): void
  onLock(): void
}

const EMOTES = ['🔥', '😂', '😤', '👏']

export function Hud(p: Props) {
  const { match, me, opp } = p
  const myGoals = match ? goalsOf(match, me) : 0
  const oppGoals = match ? goalsOf(match, opp) : 0
  const sudden = match ? isSuddenDeath(match) && p.turn >= REGULATION_KICKS * 2 : false
  const [confirmExit, setConfirmExit] = useState(false)
  const [muted, setMutedState] = useState(isMuted())

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      {/* Scoreboard */}
      <div className="mx-2 mt-2 rounded-2xl border border-white/10 bg-slate-950/75 p-2 shadow-xl shadow-black/40 backdrop-blur-md">
        <div className="flex items-center gap-2">
          <PlayerCard name={p.names[me]} you color={COLORS.me} active={p.role === 'shooter'} label={p.role === 'shooter' ? 'SHOOTING' : p.role === 'keeper' ? 'IN GOAL' : ''} />
          <div className="flex flex-col items-center px-1">
            <div className="font-display text-3xl leading-none tabular-nums">
              <span className="text-cyan-300">{myGoals}</span>
              <span className="mx-1 text-slate-500">:</span>
              <span className="text-rose-300">{oppGoals}</span>
            </div>
            <div className={`mt-1 rounded-full px-2 py-0.5 text-[9px] font-bold tracking-widest ${sudden ? 'animate-pulse bg-amber-400 text-slate-950' : 'bg-white/10 text-slate-300'}`}>
              {sudden ? 'SUDDEN DEATH' : match ? `ROUND ${Math.min(roundOf(p.turn), REGULATION_KICKS)}/${REGULATION_KICKS}` : 'PRE-MATCH'}
            </div>
          </div>
          <PlayerCard name={p.names[opp]} color={COLORS.them} active={p.role === 'keeper'} right label={p.role === 'keeper' ? 'SHOOTING' : p.role === 'shooter' ? 'IN GOAL' : ''} />
        </div>
        <div className="mt-2 flex justify-between gap-3 px-1">
          <KickDots match={match} player={me} color="cyan" />
          <KickDots match={match} player={opp} color="rose" right />
        </div>
      </div>

      {/* Status strip */}
      <div className="mx-3 mt-2 flex items-center justify-between text-[10px] font-semibold tracking-wider text-slate-300">
        <button
          className="pointer-events-auto rounded-full bg-slate-900/70 px-3 py-1.5 text-slate-200 active:scale-95"
          onClick={() => (p.phase === 'over' ? p.onExit() : setConfirmExit(true))}
        >
          ✕ QUIT
        </button>
        <div className="flex-1 px-3">{(p.phase === 'aim' || p.phase === 'flight') && <ShotClock engine={p.engine} phase={p.phase} role={p.role} />}</div>
        <div className="flex items-center gap-2">
          {p.practice ? (
            <span className="rounded-full bg-violet-500/30 px-2 py-1 text-violet-200">PRACTICE</span>
          ) : (
            <PingBadge ping={p.ping} />
          )}
          <button
            className="pointer-events-auto rounded-full bg-slate-900/70 px-2.5 py-1.5 active:scale-95"
            onClick={() => {
              setMuted(!muted)
              setMutedState(!muted)
              if (muted) sfx.tap()
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
        </div>
      </div>

      <div className="flex-1" />

      {/* Bottom HUD */}
      <div className="relative mx-3 mb-3">
        <EmotePicker onEmote={p.onEmote} />
        {p.role === 'shooter' ? (
          <div className="flex justify-end">
            <PowerMeter engine={p.engine} lastSpeed={p.lastSpeed} />
          </div>
        ) : p.role === 'keeper' ? (
          <KeeperPad engine={p.engine} active={p.phase === 'aim' || p.phase === 'flight'} lastSpeed={p.lastSpeed} onKey={p.onKeeperKey} onLock={p.onLock} />
        ) : (
          <div className="h-10" />
        )}
      </div>

      {/* Emotes floating */}
      <div className="absolute inset-x-0 top-40 flex flex-col items-center gap-1">
        {p.emotes.map((e) => (
          <div key={e.id} className={`emote-pop flex items-center gap-2 rounded-full px-3 py-1 text-sm font-bold ${e.mine ? 'bg-cyan-500/80' : 'bg-rose-500/80'}`}>
            <span className="text-xl">{e.e}</span>
            <span className="text-[10px] tracking-wider">{e.mine ? 'YOU' : p.names[opp].toUpperCase()}</span>
          </div>
        ))}
      </div>

      {/* Banners */}
      {p.countdown > 0 && (
        <div className="absolute inset-0 grid place-items-center">
          <div key={p.countdown} className="banner-pop text-center">
            <div className="font-display text-8xl text-white drop-shadow-[0_6px_0_rgba(0,0,0,0.6)]">{p.countdown}</div>
            <div className="mt-2 font-display text-sm tracking-widest text-amber-300">
              {match && match.first === me ? 'YOU SHOOT FIRST' : `${p.names[opp].toUpperCase()} SHOOTS FIRST`}
            </div>
          </div>
        </div>
      )}
      {p.banner && p.countdown === 0 && p.phase !== 'over' && <BannerView banner={p.banner} big={p.phase === 'outcome'} />}

      {confirmExit && (
        <div className="pointer-events-auto absolute inset-0 z-40 grid place-items-center bg-slate-950/80 p-6 backdrop-blur">
          <div className="panel w-full max-w-xs p-6 text-center">
            <div className="font-display text-xl">Leave match?</div>
            <p className="mt-2 text-sm text-slate-300">This counts as a forfeit.</p>
            <div className="mt-5 flex gap-3">
              <button className="btn-secondary flex-1" onClick={() => setConfirmExit(false)}>
                Stay
              </button>
              <button className="btn-danger flex-1" onClick={p.onExit}>
                Leave
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function PlayerCard(props: { name: string; color: string; active: boolean; you?: boolean; right?: boolean; label: string }) {
  return (
    <div className={`flex min-w-0 flex-1 items-center gap-2 ${props.right ? 'flex-row-reverse text-right' : ''}`}>
      <div
        className={`grid size-10 shrink-0 place-items-center rounded-xl font-display text-lg text-slate-950 ${props.active ? 'ring-2 ring-amber-300 ring-offset-2 ring-offset-slate-950' : ''}`}
        style={{ background: props.color }}
      >
        {props.name.slice(0, 1).toUpperCase() || '?'}
      </div>
      <div className="min-w-0">
        <div className="truncate text-sm font-bold">
          {props.name}
          {props.you && <span className="ml-1 text-[9px] text-cyan-300">(YOU)</span>}
        </div>
        <div className={`text-[9px] font-bold tracking-widest ${props.active ? 'text-amber-300' : 'text-slate-400'}`}>{props.label || ' '}</div>
      </div>
    </div>
  )
}

function KickDots({ match, player, color, right }: { match: MatchState | null; player: 0 | 1; color: 'cyan' | 'rose'; right?: boolean }) {
  const kicks = match ? kicksOf(match, player) : []
  const slots = Math.max(REGULATION_KICKS, kicks.length)
  return (
    <div className={`flex flex-wrap gap-1 ${right ? 'justify-end' : ''}`}>
      {Array.from({ length: slots }).map((_, i) => {
        const k = kicks[i]
        const sd = i >= REGULATION_KICKS
        const cls = !k
          ? `border-white/20 bg-white/5`
          : k.outcome === 'goal'
            ? color === 'cyan'
              ? 'border-cyan-300 bg-cyan-400 text-slate-950'
              : 'border-rose-300 bg-rose-400 text-slate-950'
            : 'border-slate-500 bg-slate-700 text-slate-300'
        return (
          <div key={i} className={`grid size-5 place-items-center rounded-full border text-[10px] font-black ${cls} ${sd ? 'ring-1 ring-amber-400' : ''}`}>
            {k ? (k.outcome === 'goal' ? '✓' : '✕') : ''}
          </div>
        )
      })}
    </div>
  )
}

function useFrame() {
  const [, force] = useReducer((n: number) => n + 1, 0)
  useEffect(() => {
    let raf = 0
    const loop = () => {
      force()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])
}

function ShotClock({ engine, phase, role }: { engine: Engine; phase: Phase; role: string }) {
  useFrame()
  const left = phase === 'aim' ? Math.max(0, SHOT_CLOCK_MS - (performance.now() - engine.aimStart)) : 0
  const pct = left / SHOT_CLOCK_MS
  const urgent = left < 3000 && phase === 'aim'
  return (
    <div className="mx-auto w-full max-w-40 rounded-full bg-slate-900/80 px-3 py-1">
      <div className="mb-1 flex justify-between text-[9px] font-bold tracking-widest text-slate-300">
        <span>{role === 'shooter' ? 'SHOT CLOCK' : 'AIMING…'}</span>
        <span className={urgent ? 'text-rose-300' : ''}>{phase === 'aim' ? (left / 1000).toFixed(1) + 's' : 'GO!'}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className={`h-full rounded-full ${urgent ? 'bg-rose-400' : 'bg-amber-300'}`} style={{ width: `${pct * 100}%` }} />
      </div>
    </div>
  )
}

function PowerMeter({ engine, lastSpeed }: { engine: Engine; lastSpeed: number | null }) {
  useFrame()
  const pull = engine.pull
  const power = pull ? powerAt(performance.now() - engine.chargeStart) : 0
  const aim = pull ? aimFromPull(pull.dx, pull.dy) : null
  const speed = pull ? computeShot({ x: 0, h: 0, p: power }).speedKmh : lastSpeed
  const color = power < 0.6 ? 'bg-emerald-400' : power < 0.85 ? 'bg-amber-300' : 'bg-rose-400'
  const label = !pull ? 'HOLD TO CHARGE' : !aim?.valid ? 'PULL DOWN TO AIM' : power > 0.85 ? 'ROCKET — LESS ACCURATE' : power > 0.6 ? 'DRIVEN' : 'PLACED'
  return (
    <div className="flex items-end gap-2">
      <div className="text-right">
        <div className="text-[9px] font-bold tracking-widest text-slate-300">SPEED</div>
        <div className="font-display text-2xl leading-none tabular-nums">
          {speed ?? '--'}
          <span className="ml-0.5 text-[10px] text-slate-400">KM/H</span>
        </div>
        <div className="mt-1 text-[9px] font-bold tracking-widest text-slate-400">{label}</div>
        <div className="mt-0.5 text-[9px] text-slate-500">release at the right moment</div>
      </div>
      <div className="relative h-32 w-4 overflow-hidden rounded-full border border-white/15 bg-slate-900/70">
        <div className="absolute inset-x-0 top-0 border-b border-dashed border-rose-300/60 bg-rose-500/10" style={{ height: '15%' }} />
        <div className={`absolute inset-x-0 bottom-0 rounded-full ${color}`} style={{ height: `${power * 100}%` }} />
      </div>
    </div>
  )
}

function HoldButton(props: { label: React.ReactNode; onChange(down: boolean): void; disabled?: boolean; className?: string }) {
  const [down, setDown] = useState(false)
  const set = (v: boolean) => {
    if (v === down) return
    setDown(v)
    props.onChange(v)
  }
  return (
    <button
      className={`pointer-events-auto grid touch-none place-items-center rounded-2xl border-b-4 font-display text-xl transition select-none ${
        down ? 'translate-y-0.5 border-b-2 border-cyan-700 bg-cyan-300 text-slate-950' : 'border-slate-950 bg-slate-800/90 text-white'
      } ${props.disabled ? 'opacity-40' : ''} ${props.className ?? ''}`}
      onPointerDown={(e) => {
        ;(e.target as Element).setPointerCapture?.(e.pointerId)
        set(true)
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => set(false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {props.label}
    </button>
  )
}

function KeeperPad(props: {
  engine: Engine
  active: boolean
  lastSpeed: number | null
  onKey(key: 'left' | 'right' | 'up', down: boolean): void
  onLock(): void
}) {
  useFrame()
  const { engine } = props
  const k = engine.keeper
  const input = engine.keeperInput
  const locked = k.dive !== null
  const dir = input.left && !input.right ? 'LEFT' : input.right && !input.left ? 'RIGHT' : null
  const preview = dir ? `DIVE ${dir}${input.up ? ' · HIGH' : ' · LOW'}` : 'JUMP UP'
  return (
    <div className="flex items-end justify-between gap-3 pl-12">
      <div className="flex items-end gap-2">
        <HoldButton label="◀" className="h-16 w-16" disabled={locked} onChange={(d) => props.onKey('left', d)} />
        <HoldButton label={<span className="text-sm leading-none">▲<br />HIGH</span>} className="h-14 w-14" disabled={locked} onChange={(d) => props.onKey('up', d)} />
        <HoldButton label="▶" className="h-16 w-16" disabled={locked} onChange={(d) => props.onKey('right', d)} />
      </div>
      <button
        className={`pointer-events-auto flex h-20 w-28 touch-none flex-col items-center justify-center rounded-2xl border-b-4 select-none ${
          locked ? 'border-slate-900 bg-slate-700 text-slate-300' : 'border-amber-700 bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 active:translate-y-0.5 active:border-b-2'
        } ${props.active ? '' : 'opacity-50'}`}
        onPointerDown={(e) => {
          e.preventDefault()
          props.onLock()
        }}
      >
        <span className="font-display text-lg leading-none">{locked ? 'LOCKED' : 'LOCK IN'}</span>
        <span className="mt-1 text-[9px] font-black tracking-wider">{locked ? (props.lastSpeed ? `${props.lastSpeed} KM/H` : 'COMMITTED') : preview}</span>
      </button>
    </div>
  )
}

function EmotePicker({ onEmote }: { onEmote(e: string): void }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="absolute bottom-0 left-0 z-10 flex flex-col-reverse items-center gap-2">
      <button
        className="pointer-events-auto grid size-10 place-items-center rounded-full border border-white/10 bg-slate-900/80 text-lg active:scale-90"
        onClick={() => setOpen((o) => !o)}
        aria-label="Emotes"
      >
        {open ? '✕' : '😀'}
      </button>
      {open &&
        EMOTES.map((e) => (
          <button
            key={e}
            className="emote-pop-in pointer-events-auto grid size-10 place-items-center rounded-full border border-white/10 bg-slate-900/80 text-lg active:scale-90"
            onClick={() => {
              onEmote(e)
              setOpen(false)
            }}
          >
            {e}
          </button>
        ))}
    </div>
  )
}

function BannerView({ banner, big }: { banner: Banner; big: boolean }) {
  const color = banner.tone === 'good' ? 'text-emerald-300' : banner.tone === 'bad' ? 'text-rose-300' : 'text-amber-200'
  return (
    <div className="absolute inset-x-0 top-[42%] flex justify-center">
      <div key={banner.key} className={big ? 'banner-pop text-center' : 'banner-fade text-center'}>
        <div className={`font-display ${big ? 'text-6xl' : 'text-3xl'} ${color} drop-shadow-[0_5px_0_rgba(0,0,0,0.65)]`}>{banner.text}</div>
        {banner.sub && <div className="mt-1 text-sm font-bold tracking-wide text-white/90 drop-shadow">{banner.sub}</div>}
      </div>
    </div>
  )
}

function PingBadge({ ping }: { ping: number | null }) {
  const color = ping === null ? 'bg-slate-500' : ping < 80 ? 'bg-emerald-400' : ping < 160 ? 'bg-amber-300' : 'bg-rose-400'
  return (
    <span className="flex items-center gap-1.5 rounded-full bg-slate-900/70 px-2 py-1">
      <span className={`size-2 rounded-full ${color}`} />
      P2P {ping === null ? '--' : `${ping}ms`}
    </span>
  )
}
