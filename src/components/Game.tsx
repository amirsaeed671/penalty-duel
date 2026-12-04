import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Pitch } from './Pitch'
import { Hud } from './Hud'
import { GameOver } from './GameOver'
import { createEngine, resetForTurn } from '../game/engine'
import {
  BALL_START,
  MIN_SHOT_POWER,
  aimFromPull,
  FLICK_SPEED,
  KEEPER_MAX_JUMP,
  lockDive,
  powerAt,
  spreadFor,
  SHOT_CLOCK_MS,
  computeShot,
  resolveShot,
  stepKeeper,
  type Outcome,
  type ShotInput,
} from '../game/physics'
import { applyKick, isSuddenDeath, matchupFor, newMatch, playerStats, type MatchState } from '../game/match'
import { COUNTDOWN_MS, KEEPER_SEND_MS, OUTCOME_MS } from '../game/timing'
import { randomFirst, type Msg, type Player, type Transport } from '../net/protocol'
import { sfx } from '../lib/sound'
import { haptic } from '../lib/haptics'

export type Phase = 'handshake' | 'countdown' | 'aim' | 'flight' | 'outcome' | 'over'

export interface Banner {
  key: number
  text: string
  sub?: string
  tone: 'good' | 'bad' | 'neutral'
}

export interface MatchStart {
  first: 0 | 1
  match: number
  players: Player[]
}

interface Props {
  transport: Transport
  mySeat: number
  start: MatchStart
  onExit(): void
  onMatchEnd(r: { won: boolean; goals: number; saves: number; practice: boolean }): number
}

/** Colours from the local player's point of view. */
export const COLORS = { me: '#22d3ee', them: '#fb7185' }

export type Role = 'shooter' | 'keeper' | 'none'

export function Game({ transport, mySeat, start, onExit, onMatchEnd }: Props) {
  const engine = useMemo(createEngine, [])
  const [phase, setPhase] = useState<Phase>('handshake')
  const [match, setMatch] = useState<MatchState | null>(null)
  const [turn, setTurn] = useState(0)
  const [players, setPlayers] = useState<Player[]>(start.players)
  const [banner, setBanner] = useState<Banner | null>(null)
  const [countdown, setCountdown] = useState(0)
  const [ping, setPing] = useState<number | null>(null)
  const [emotes, setEmotes] = useState<{ id: number; e: string; mine: boolean; name: string }[]>([])
  const [disconnected, setDisconnected] = useState<string | null>(null)
  const [rematchSeats, setRematchSeats] = useState<number[]>([])
  const rematchRef = useRef<number[]>([])
  const playersRef = useRef(players)
  playersRef.current = players
  const [xpGained, setXpGained] = useState(0)
  const [lastSpeed, setLastSpeed] = useState<number | null>(null)

  // Refs mirror state for use inside the realtime loop / network callbacks.
  const phaseRef = useRef(phase)
  const matchRef = useRef(match)
  const turnRef = useRef(turn)
  const pendingShot = useRef<Msg | null>(null)
  const pendingResult = useRef<Extract<Msg, { t: 'result' }> | null>(null)
  const resolvedTurn = useRef(-1)
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const matchNo = useRef(start.match)
  const shotTimedOut = useRef(false)
  phaseRef.current = phase
  matchRef.current = match
  turnRef.current = turn

  const meP = players.find((p) => p.seat === mySeat)
  const myTeam: 0 | 1 = meP?.team ?? 0
  const oppTeam = (1 - myTeam) as 0 | 1
  const nameOf = (seat: number) => playersRef.current.find((p) => p.seat === seat)?.name ?? 'Player'
  const matchup = match ? matchupFor(match, players, turn) : null
  const roleFor = (m: MatchState, t: number): Role => {
    const mu = matchupFor(m, playersRef.current, t)
    return mu.shooter.seat === mySeat ? 'shooter' : mu.keeper.seat === mySeat ? 'keeper' : 'none'
  }
  const role: Role = match ? roleFor(match, turn) : 'none'
  const roleRef = useRef(role)
  roleRef.current = role

  const later = useCallback((ms: number, fn: () => void) => {
    const id = setTimeout(() => {
      timers.current.delete(id)
      fn()
    }, ms)
    timers.current.add(id)
  }, [])

  const showBanner = useCallback((text: string, tone: Banner['tone'], sub?: string) => {
    setBanner({ key: performance.now(), text, tone, sub })
  }, [])

  // ---------- turn flow ----------

  const beginTurn = useCallback(
    (t: number) => {
      const m = matchRef.current
      if (!m) return
      resetForTurn(engine, performance.now())
      shotTimedOut.current = false
      setLastSpeed(null)
      setTurn(t)
      turnRef.current = t
      setPhase('aim')
      phaseRef.current = 'aim'
      const r = roleFor(m, t)
      roleRef.current = r
      const mu = matchupFor(m, playersRef.current, t)
      if (t === 10 && isSuddenDeath(m)) showBanner('SUDDEN DEATH', 'neutral', 'Next miss could be fatal')
      else if (r === 'shooter') showBanner('YOUR SHOT', 'neutral', 'Pull back, release to shoot')
      else if (r === 'keeper') showBanner('SAVE IT!', 'neutral', 'Drag to move · flick to dive')
      else showBanner(mu.team === myTeam ? 'TEAMMATE UP' : 'WATCH OUT', 'neutral', `${mu.shooter.name} ⚽ vs 🧤 ${mu.keeper.name}`)
      sfx.whistle()
      const pending = pendingShot.current
      if (pending && pending.t === 'shot' && pending.turn === t) {
        pendingShot.current = null
        receiveShot(pending)
      }
    },
    [engine, mySeat, myTeam, showBanner],
  )

  const finishKick = useCallback(
    (t: number, outcome: Outcome, speedKmh: number, timedOut = false) => {
      const m = matchRef.current
      if (!m || resolvedTurn.current >= t) return
      resolvedTurn.current = t
      const mu = matchupFor(m, playersRef.current, t)
      const kickShooter = mu.team
      const next = applyKick(m, { turn: t, shooter: kickShooter, outcome, speedKmh, shooterSeat: mu.shooter.seat, keeperSeat: mu.keeper.seat })
      matchRef.current = next
      setMatch(next)
      engine.outcome = outcome
      engine.outcomeStart = performance.now()
      setPhase('outcome')
      phaseRef.current = 'outcome'

      const iShot = kickShooter === myTeam
      const goodForMe = iShot ? outcome === 'goal' : outcome !== 'goal'
      const text = timedOut ? 'TIME UP!' : { goal: 'GOAL!', save: 'SAVED!', wide: 'WIDE!', over: 'OVER!', post: 'POST!' }[outcome]
      const sub = outcome === 'goal' ? (iShot ? 'Top bins!' : 'Beaten…') : outcome === 'save' ? (iShot ? 'Denied by the keeper' : 'What a stop!') : iShot ? 'Missed the target' : 'Let off the hook'
      showBanner(text, goodForMe ? 'good' : 'bad', sub)
      if (outcome === 'goal') sfx.goal()
      else if (outcome === 'save') sfx.save()
      else if (outcome === 'post') sfx.post()
      else sfx.miss()
      if (goodForMe) haptic.success()
      else haptic.error()

      later(OUTCOME_MS, () => {
        if (next.winner !== null) {
          setPhase('over')
          phaseRef.current = 'over'
          const won = next.winner === myTeam
          won ? sfx.win() : sfx.lose()
          const mine = playerStats(next, mySeat)
          setXpGained(onMatchEnd({ won, goals: mine.goals, saves: mine.saves, practice: transport.kind === 'bot' }))
        } else {
          beginTurn(t + 1)
        }
      })
    },
    [beginTurn, engine, later, mySeat, myTeam, onMatchEnd, showBanner, transport.kind],
  )

  const launchShot = useCallback(
    (input: ShotInput) => {
      engine.shot = computeShot(input)
      engine.shotStart = performance.now()
      engine.pull = null
      setLastSpeed(engine.shot.speedKmh)
      setPhase('flight')
      phaseRef.current = 'flight'
      sfx.kick()
    },
    [engine],
  )

  /** Keeper side: a shot came in from the opponent. */
  const receiveShot = useCallback(
    (msg: Extract<Msg, { t: 'shot' }>) => {
      if (msg.turn !== turnRef.current || phaseRef.current !== 'aim') {
        if (msg.turn >= turnRef.current) pendingShot.current = msg
        return
      }
      const iKeep = roleRef.current === 'keeper'
      if (msg.timeout) {
        if (iKeep) {
          transport.send({ t: 'result', turn: msg.turn, outcome: 'wide', k: engine.keeper })
          finishKick(msg.turn, 'wide', 0, true)
        } else {
          // spectators wait for the keeper's verdict
          shotTimedOut.current = true
          setPhase('flight')
          phaseRef.current = 'flight'
        }
        return
      }
      launchShot(msg.input)
    },
    [engine, finishKick, launchShot, transport],
  )

  /** Shooter side: the keeper told us how it ended. */
  const receiveResult = useCallback(
    (msg: Extract<Msg, { t: 'result' }>) => {
      if (msg.turn !== turnRef.current || roleRef.current === 'keeper') return
      engine.remoteKeeper = msg.k
      engine.remoteAt = performance.now()
      engine.keeper = msg.k
      if (shotTimedOut.current || !engine.shot) {
        finishKick(msg.turn, msg.outcome, 0, true)
        return
      }
      const landsIn = engine.shotStart + engine.shot.duration - performance.now()
      const speed = engine.shot.speedKmh
      if (landsIn > 0) {
        pendingResult.current = msg
        later(landsIn, () => {
          pendingResult.current = null
          finishKick(msg.turn, msg.outcome, speed)
        })
      } else finishKick(msg.turn, msg.outcome, speed)
    },
    [engine, finishKick, later],
  )

  const startMatch = useCallback(
    (first: 0 | 1, roster: Player[]) => {
      timers.current.forEach(clearTimeout)
      playersRef.current = roster
      setPlayers(roster)
      timers.current.clear()
      const m = newMatch(first)
      matchRef.current = m
      setMatch(m)
      resolvedTurn.current = -1
      pendingShot.current = null
      setTurn(0)
      turnRef.current = 0
      rematchRef.current = []
      setRematchSeats([])
      setXpGained(0)
      resetForTurn(engine, performance.now())
      setPhase('countdown')
      phaseRef.current = 'countdown'
      const steps = Math.round(COUNTDOWN_MS / 1000)
      for (let i = 0; i < steps; i++) {
        later(i * 1000, () => {
          setCountdown(steps - i)
          sfx.tick()
        })
      }
      later(COUNTDOWN_MS, () => {
        setCountdown(0)
        beginTurn(0)
      })
    },
    [beginTurn, engine, later],
  )

  // ---------- network ----------

  const handlers = useRef<(m: Msg) => void>(() => {})
  handlers.current = (msg: Msg) => {
    const m = matchRef.current
    const mu = m ? matchupFor(m, playersRef.current, turnRef.current) : null
    switch (msg.t) {
      case 'start':
        if (mySeat !== 0) {
          matchNo.current = msg.match
          startMatch(msg.first, msg.players)
        }
        break
      case 'kp':
        if (
          msg.turn === turnRef.current &&
          msg.seq > engine.remoteSeq &&
          roleRef.current !== 'keeper' &&
          (msg.from === undefined || msg.from === mu?.keeper.seat)
        ) {
          engine.remoteSeq = msg.seq
          engine.remoteKeeper = msg.k
          engine.remoteAt = performance.now()
        }
        break
      case 'shot':
        if (msg.from === undefined || msg.from === matchupFor(m ?? newMatch(0), playersRef.current, msg.turn).shooter.seat) receiveShot(msg)
        break
      case 'result':
        receiveResult(msg)
        break
      case 'emote':
        pushEmote(msg.e, false, nameOf(msg.from ?? -1))
        break
      case 'rematch':
        addRematch(msg.from ?? -1)
        break
      case 'left':
        setDisconnected(`${nameOf(msg.seat)} left the match`)
        break
      case 'ping':
        transport.send({ t: 'pong', ts: msg.ts, to: msg.from })
        break
      case 'pong':
        if (msg.to === undefined || msg.to === mySeat) setPing(Math.round(performance.now() - msg.ts))
        break
      case 'bye':
        if (!msg.from) setDisconnected(transport.kind === 'bot' ? 'Opponent left' : 'The host closed the room')
        break
    }
  }

  const hostRestart = () => {
    const first = randomFirst()
    matchNo.current++
    transport.send({ t: 'start', first, match: matchNo.current, players: playersRef.current })
    startMatch(first, playersRef.current)
  }

  const addRematch = (seat: number) => {
    if (rematchRef.current.includes(seat)) return
    rematchRef.current = [...rematchRef.current, seat]
    setRematchSeats(rematchRef.current)
    if (mySeat === 0 && playersRef.current.every((p) => rematchRef.current.includes(p.seat))) hostRestart()
  }

  const emoteId = useRef(0)
  const pushEmote = (e: string, mine: boolean, name: string) => {
    const id = ++emoteId.current
    setEmotes((list) => [...list.slice(-4), { id, e, mine, name }])
    later(2200, () => setEmotes((list) => list.filter((x) => x.id !== id)))
  }

  useEffect(() => {
    const off = transport.onMessage((m) => handlers.current(m))
    const offClose = transport.onClose(() => setDisconnected((d) => d ?? 'Connection lost'))
    const pinger = setInterval(() => transport.send({ t: 'ping', ts: performance.now() }), 2000)
    const allTimers = timers.current
    startMatch(start.first, start.players)
    return () => {
      off()
      offClose()
      clearInterval(pinger)
      allTimers.forEach(clearTimeout)
    }
    // the match starts once, when the screen mounts
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transport])

  // ---------- realtime loop: keeper physics, streaming, shot resolution, shot clock ----------

  useEffect(() => {
    let raf = 0
    let last = performance.now()
    let lastSend = 0
    let seq = 0
    let lastTick = 0
    const loop = () => {
      const now = performance.now()
      const dt = Math.min(50, now - last)
      last = now
      const ph = phaseRef.current
      const r = roleRef.current
      const active = ph === 'aim' || ph === 'flight'

      if (r === 'keeper' && active) {
        let forceSend = false
        if (engine.pendingDive) {
          const d = engine.pendingDive
          engine.pendingDive = null
          if (engine.keeper.dive === null) {
            engine.keeper = lockDive(engine.keeper, d.dir, d.high)
            forceSend = true
            haptic.heavy()
            sfx.dive()
          }
        }
        engine.keeper = stepKeeper(engine.keeper, engine.keeperTarget, dt)
        if (forceSend || now - lastSend >= KEEPER_SEND_MS) {
          lastSend = now
          const k = engine.keeper
          const k2 = { ...k, x: Math.round(k.x * 10) / 10, h: Math.round(k.h * 10) / 10, vx: Math.round(k.vx), diveT: Math.round(k.diveT) }
          // The dive start is important: also send it on the reliable channel.
          if (forceSend) transport.send({ t: 'kp', turn: turnRef.current, seq: ++seq, k: k2 })
          else transport.sendFast({ t: 'kp', turn: turnRef.current, seq: ++seq, k: k2 })
        }
        // Keeper is authoritative: resolve when the ball reaches the line.
        if (ph === 'flight' && engine.shot && now - engine.shotStart >= engine.shot.duration && resolvedTurn.current < turnRef.current) {
          const outcome = resolveShot(engine.shot, engine.keeper)
          transport.send({ t: 'result', turn: turnRef.current, outcome, k: engine.keeper })
          finishKick(turnRef.current, outcome, engine.shot.speedKmh)
        }
      } else if (active) {
        // Dead-reckon the remote keeper: a locked-in dive is deterministic, so
        // play it forward from the last packet, then smooth out small corrections.
        const remote = engine.remoteKeeper
        const ahead = Math.min(200, now - engine.remoteAt)
        const target = remote.dive !== null ? stepKeeper(remote, remote, ahead) : remote
        const a = 1 - Math.pow(0.00002, dt / 1000)
        engine.keeper = { ...target, x: engine.keeper.x + (target.x - engine.keeper.x) * a }
      }

      // shot clock
      if (ph === 'aim') {
        const left = SHOT_CLOCK_MS - (now - engine.aimStart)
        if (left < 3000 && Math.floor(left / 1000) !== lastTick) {
          lastTick = Math.floor(left / 1000)
          if (left > 0) sfx.tick()
        }
        if (r === 'shooter' && left <= 0 && !shotTimedOut.current) {
          shotTimedOut.current = true
          engine.pull = null
          setPhase('flight')
          phaseRef.current = 'flight'
          transport.send({ t: 'shot', turn: turnRef.current, input: { x: 0, h: 0, p: 0 }, timeout: true })
        }
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [engine, finishKick, transport])

  // ---------- input ----------

  const shootPointer = useRef<number | null>(null)
  const keeperPointer = useRef<number | null>(null)
  /** recent finger samples, to detect a dive flick */
  const trail = useRef<{ x: number; y: number; t: number }[]>([])

  const keeperTargetFrom = (p: { x: number; y: number }) => ({
    x: 180 + (p.x - 180) * 0.9,
    h: Math.max(0, Math.min(KEEPER_MAX_JUMP, (470 - p.y) * 0.25)),
  })

  const keeperActive = () => roleRef.current === 'keeper' && (phaseRef.current === 'aim' || phaseRef.current === 'flight')

  const onPointerDown = (p: { x: number; y: number }, id: number) => {
    sfx.unlock()
    if (role === 'shooter' && phase === 'aim' && !shotTimedOut.current) {
      if (Math.hypot(p.x - BALL_START.x, p.y - BALL_START.y) < 75) {
        shootPointer.current = id
        engine.pull = { dx: BALL_START.x - p.x, dy: p.y - BALL_START.y }
        engine.chargeStart = performance.now()
        haptic.light()
      }
    } else if (keeperActive()) {
      keeperPointer.current = id
      trail.current = [{ ...p, t: performance.now() }]
      if (engine.keeper.dive === null) engine.keeperTarget = keeperTargetFrom(p)
    }
  }
  const onPointerMove = (p: { x: number; y: number }, id: number) => {
    if (shootPointer.current === id && engine.pull) {
      engine.pull = { dx: BALL_START.x - p.x, dy: p.y - BALL_START.y }
    } else if (keeperPointer.current === id && keeperActive()) {
      const now = performance.now()
      trail.current = [...trail.current.filter((s) => now - s.t < 90), { ...p, t: now }]
      if (engine.keeper.dive !== null) return
      engine.keeperTarget = keeperTargetFrom(p)
      // A fast sideways flick locks in a dive that way. Flick from high up = high dive.
      const first = trail.current[0]
      const dt = (now - first.t) / 1000
      if (dt > 0.02) {
        const vx = (p.x - first.x) / dt
        if (Math.abs(vx) > FLICK_SPEED && Math.abs(p.x - first.x) > 24) {
          engine.pendingDive = { dir: vx < 0 ? -1 : 1, high: engine.keeperTarget.h > 12 || p.y < first.y - 25 }
        }
      }
    }
  }
  const onPointerUp = (p: { x: number; y: number }, id: number) => {
    if (keeperPointer.current === id) {
      keeperPointer.current = null
      engine.keeperTarget = { x: engine.keeperTarget.x, h: 0 }
      return
    }
    if (shootPointer.current !== id) return
    shootPointer.current = null
    const aim = aimFromPull(BALL_START.x - p.x, p.y - BALL_START.y)
    const power = Math.max(MIN_SHOT_POWER, powerAt(performance.now() - engine.chargeStart))
    engine.pull = null
    if (phaseRef.current === 'aim' && roleRef.current === 'shooter' && aim.valid && !shotTimedOut.current) {
      // Harder shots are less accurate.
      const spread = spreadFor(power) * Math.sqrt(Math.random())
      const ang = Math.random() * Math.PI * 2
      const input = { x: aim.x + Math.cos(ang) * spread, h: Math.max(0, aim.h + Math.sin(ang) * spread * 0.8), p: power }
      transport.send({ t: 'shot', turn: turnRef.current, input })
      launchShot(input)
      haptic.heavy()
    }
  }

  // ---------- keyboard for keepers on desktop: arrows move, up jumps, space dives ----------

  useEffect(() => {
    const keys = new Set<string>()
    const apply = () => {
      if (roleRef.current !== 'keeper' || engine.keeper.dive !== null) return
      const left = keys.has('ArrowLeft') || keys.has('a')
      const right = keys.has('ArrowRight') || keys.has('d')
      const x = left && !right ? 0 : right && !left ? 400 : engine.keeper.x
      engine.keeperTarget = { x, h: keys.has('ArrowUp') || keys.has('w') ? KEEPER_MAX_JUMP : 0 }
    }
    const down = (e: KeyboardEvent) => {
      keys.add(e.key)
      if ((e.key === ' ' || e.key === 'Enter') && keeperActive()) {
        e.preventDefault()
        const left = keys.has('ArrowLeft') || keys.has('a')
        const right = keys.has('ArrowRight') || keys.has('d')
        const dir = left && !right ? -1 : right && !left ? 1 : 0
        engine.pendingDive = { dir, high: keys.has('ArrowUp') || keys.has('w') }
      }
      apply()
    }
    const up = (e: KeyboardEvent) => {
      keys.delete(e.key)
      apply()
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
  }, [engine])

  const sendEmote = (e: string) => {
    transport.send({ t: 'emote', e })
    pushEmote(e, true, 'YOU')
    haptic.light()
  }

  const requestRematch = () => {
    sfx.tap()
    transport.send({ t: 'rematch' })
    addRematch(mySeat)
  }

  const teamName = (team: 0 | 1) => {
    const members = players.filter((p) => p.team === team).sort((a, b) => a.seat - b.seat)
    return members.map((p) => (p.seat === mySeat && members.length > 1 ? 'You' : p.name)).join(' & ') || '…'
  }
  const names: [string, string] = [teamName(0), teamName(1)]
  const keeperColor = matchup && matchup.keeper.team === myTeam ? COLORS.me : COLORS.them

  return (
    <div className="relative h-full w-full overflow-hidden bg-slate-950">
      <Pitch
        engine={engine}
        role={role}
        keeperColor={keeperColor}
        showAnchorHint={role === 'shooter' && phase === 'aim'}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
      />
      <Hud
        engine={engine}
        me={myTeam}
        opp={oppTeam}
        names={names}
        matchup={matchup ? { shooter: matchup.shooter.seat === mySeat ? 'You' : matchup.shooter.name, keeper: matchup.keeper.seat === mySeat ? 'You' : matchup.keeper.name, team: matchup.team } : null}
        teamMode={players.length > 2}
        match={match}
        turn={turn}
        phase={phase}
        role={role}
        banner={banner}
        countdown={countdown}
        ping={ping}
        practice={transport.kind === 'bot'}
        lastSpeed={lastSpeed}
        emotes={emotes}
        onEmote={sendEmote}
        onExit={onExit}
      />
      {phase === 'handshake' && !disconnected && (
        <div className="absolute inset-0 grid place-items-center bg-slate-950/70 backdrop-blur-sm">
          <div className="animate-pulse font-display text-xl text-cyan-300">Warming up…</div>
        </div>
      )}
      {phase === 'over' && match && (
        <GameOver
          match={match}
          myTeam={myTeam}
          mySeat={mySeat}
          players={players}
          names={names}
          xp={xpGained}
          rematchSeats={rematchSeats}
          disconnected={!!disconnected}
          onRematch={requestRematch}
          onExit={onExit}
        />
      )}
      {disconnected && phase !== 'over' && (
        <div className="absolute inset-0 z-50 grid place-items-center bg-slate-950/85 p-6 backdrop-blur">
          <div className="panel w-full max-w-xs p-6 text-center">
            <div className="mb-2 text-4xl">📡</div>
            <div className="font-display text-xl text-rose-300">Match ended</div>
            <p className="mt-2 text-sm text-slate-300">{disconnected}.</p>
            <button className="btn-primary mt-5 w-full" onClick={onExit}>
              Back to menu
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
