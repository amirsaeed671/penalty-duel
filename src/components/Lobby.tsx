import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { CODE_LENGTH, createRoom, joinRoom, normalizeCode, type HostedRoom } from '../net/peer'
import { MAX_PLAYERS, PROTOCOL_VERSION, randomFirst, type Player, type Transport } from '../net/protocol'
import type { MatchStart } from './Game'
import { Logo } from './Logo'
import { sfx } from '../lib/sound'
import { haptic } from '../lib/haptics'

interface Props {
  name: string
  onBack(): void
  onStart(t: Transport, mySeat: number, start: MatchStart): void
}

function errorText(e: unknown) {
  const err = e as { type?: string; message?: string }
  if (err?.type === 'network' || err?.type === 'server-error') return 'Could not reach the matchmaking server. Check your connection.'
  if (err?.type === 'browser-incompatible') return 'This device does not support WebRTC.'
  return err?.message || 'Something went wrong'
}

function Shell({ title, onBack, children }: { title: string; onBack(): void; children: React.ReactNode }) {
  return (
    <div className="stadium-bg flex h-full flex-col px-5 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div className="flex items-center justify-between">
        <button className="rounded-full bg-slate-900/70 px-4 py-2 text-sm font-bold active:scale-95" onClick={onBack}>
          ← Back
        </button>
        <Logo size="sm" />
        <div className="w-16" />
      </div>
      <div className="mt-8 text-center font-display text-2xl text-amber-300">{title}</div>
      <div className="flex flex-1 flex-col items-center justify-center">{children}</div>
    </div>
  )
}

export function HostLobby({ name, onBack, onStart }: Props) {
  const [room, setRoom] = useState<HostedRoom | null>(null)
  const [players, setPlayers] = useState<Player[]>([])
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const started = useRef(false)
  const playersRef = useRef(players)
  playersRef.current = players

  useEffect(() => {
    let cancelled = false
    let hosted: HostedRoom | null = null
    let unsub = () => {}
    setError(null)
    setRoom(null)
    const me: Player = { seat: 0, name, team: 0 }
    setPlayers([me])
    const publish = (next: Player[]) => {
      playersRef.current = next
      setPlayers(next)
      // Address each guest so they learn their own seat from `to`.
      for (const p of next) if (p.seat !== 0) hosted?.hub.send({ t: 'lobby', players: next, to: p.seat })
    }
    createRoom()
      .then((r) => {
        hosted = r
        if (cancelled) return r.hub.close()
        setRoom(r)
        unsub = r.hub.onMessage((msg) => {
          const cur = playersRef.current
          if (msg.t === 'hello' && msg.from !== undefined) {
            if (msg.v !== PROTOCOL_VERSION) return r.hub.kick(msg.from)
            const count = (t: 0 | 1) => cur.filter((p) => p.team === t).length
            const team: 0 | 1 = count(1) < count(0) ? 1 : 0
            const joined: Player = { seat: msg.from, name: (msg.name || 'Player').slice(0, 16), team }
            publish([...cur.filter((p) => p.seat !== msg.from), joined].sort((a, b) => a.seat - b.seat))
            sfx.whistle()
            haptic.success()
          } else if (msg.t === 'left') {
            publish(cur.filter((p) => p.seat !== msg.seat))
          }
        })
      })
      .catch((e) => !cancelled && setError(errorText(e)))
    return () => {
      cancelled = true
      unsub()
      if (!started.current) hosted?.hub.close()
    }
  }, [attempt, name])

  const team = (t: 0 | 1) => players.filter((p) => p.team === t)
  const canStart = team(0).length > 0 && team(1).length > 0

  const switchTeam = (seat: number) => {
    if (!room) return
    sfx.tap()
    const next = players.map((p) => (p.seat === seat ? { ...p, team: (1 - p.team) as 0 | 1 } : p))
    playersRef.current = next
    setPlayers(next)
    for (const p of next) if (p.seat !== 0) room.hub.send({ t: 'lobby', players: next, to: p.seat })
  }

  const start = () => {
    if (!room || !canStart) return
    started.current = true
    room.hub.locked = true
    const s: MatchStart = { first: randomFirst(), match: 1, players }
    room.hub.send({ t: 'start', ...s })
    sfx.whistle()
    onStart(room.hub, 0, s)
  }

  const share = async () => {
    if (!room) return
    const base = Capacitor.isNativePlatform() ? 'https://penalty-duel-amber.vercel.app/' : `${location.origin}${location.pathname}`
    const url = `${base}?room=${room.code}`
    const text = `⚽ Penalty Duel: think you can beat me from the spot? Room code: ${room.code}`
    try {
      if (navigator.share) await navigator.share({ title: 'Penalty Duel', text, url })
      else {
        await navigator.clipboard.writeText(room.code)
        setCopied(true)
        setTimeout(() => setCopied(false), 1500)
      }
    } catch {
      /* user cancelled */
    }
  }

  return (
    <Shell title="Your Room" onBack={onBack}>
      {error ? (
        <div className="panel w-full max-w-xs p-5 text-center">
          <div className="text-3xl">⚠️</div>
          <p className="mt-2 text-sm text-rose-200">{error}</p>
          <button className="btn-primary mt-4 w-full" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </button>
        </div>
      ) : !room ? (
        <div className="flex flex-col items-center gap-3 text-slate-300">
          <Spinner />
          <span className="text-sm font-bold tracking-widest">OPENING ROOM…</span>
        </div>
      ) : (
        <div className="flex w-full max-w-sm flex-col items-center">
          <div className="text-xs font-bold tracking-[0.3em] text-slate-400">ROOM CODE</div>
          <button
            className="mt-3 flex gap-2 active:scale-95"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(room.code)
                setCopied(true)
                setTimeout(() => setCopied(false), 1500)
              } catch {
                /* clipboard unavailable */
              }
            }}
          >
            {room.code.split('').map((c, i) => (
              <span key={i} className="code-tile" style={{ animationDelay: `${i * 0.08}s` }}>
                {c}
              </span>
            ))}
          </button>
          <div className="mt-2 h-4 text-xs font-bold text-emerald-300">{copied ? 'Copied!' : 'Tap code to copy'}</div>
          <button className="btn-secondary mt-3 w-full" onClick={share}>
            📤 Share code
          </button>

          <Roster players={players} mySeat={0} onSwitch={switchTeam} />

          <button className="btn-primary mt-4 w-full" disabled={!canStart} onClick={start} data-testid="start-match">
            {!canStart
              ? players.length < 2
                ? 'Waiting for players…'
                : 'Both teams need a player'
              : `⚽ Kick off ${team(0).length}v${team(1).length}`}
          </button>
          <p className="mt-2 text-center text-[11px] text-slate-400">
            Up to {MAX_PLAYERS} players. Tap a guest to move them to the other team.
          </p>
        </div>
      )}
    </Shell>
  )
}

function Roster({ players, mySeat, onSwitch }: { players: Player[]; mySeat: number; onSwitch?: (seat: number) => void }) {
  const myTeam = players.find((p) => p.seat === mySeat)?.team ?? 0
  return (
    <div className="mt-6 grid w-full grid-cols-2 gap-3">
      {([0, 1] as const).map((t) => {
        const members = players.filter((p) => p.team === t)
        const color = t === myTeam ? 'border-cyan-300/50 text-cyan-200' : 'border-rose-400/50 text-rose-200'
        return (
          <div key={t} className={`panel border p-3 ${color}`}>
            <div className="text-[10px] font-bold tracking-[0.25em] text-slate-400">TEAM {t === 0 ? 'A' : 'B'}</div>
            <div className="mt-2 flex min-h-[4.5rem] flex-col gap-1.5">
              {members.map((p) => (
                <button
                  key={p.seat}
                  disabled={!onSwitch || p.seat === 0}
                  onClick={() => onSwitch?.(p.seat)}
                  className="flex items-center gap-1.5 truncate rounded-lg bg-white/5 px-2 py-1.5 text-left text-sm font-bold text-white enabled:active:scale-95"
                >
                  <span>{p.seat === 0 ? '👑' : '⚽'}</span>
                  <span className="truncate">{p.name}</span>
                  {p.seat === mySeat && <span className="text-[9px] text-slate-400">YOU</span>}
                  {onSwitch && p.seat !== 0 && <span className="ml-auto text-xs text-slate-400">⇄</span>}
                </button>
              ))}
              {members.length < 2 && <div className="rounded-lg border border-dashed border-white/15 px-2 py-1.5 text-xs text-slate-500">open slot</div>}
            </div>
          </div>
        )
      })}
    </div>
  )
}

export function JoinLobby({ name, onBack, onStart, initialCode = '' }: Props & { initialCode?: string }) {
  const [code, setCode] = useState(normalizeCode(initialCode))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [joined, setJoined] = useState<{ t: Transport; players: Player[]; seat: number } | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  const transportRef = useRef<Transport | null>(null)
  const started = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      if (!started.current) transportRef.current?.close()
    }
  }, [])

  const join = async () => {
    if (code.length !== CODE_LENGTH || busy) return
    setBusy(true)
    setError(null)
    sfx.tap()
    try {
      const t = await joinRoom(code)
      if (!alive.current) return t.close()
      transportRef.current = t
      let seat = -1
      const unsubs: (() => void)[] = []
      const fail = (text: string) => {
        unsubs.forEach((u) => u())
        transportRef.current = null
        t.close()
        if (!alive.current) return
        setJoined(null)
        setBusy(false)
        setError(text)
        haptic.error()
      }
      unsubs.push(
        t.onMessage((msg) => {
          if (msg.t === 'lobby') {
            if (msg.to !== undefined) seat = msg.to
            if (seat < 0) return
            setJoined({ t, players: msg.players, seat })
          } else if (msg.t === 'full') {
            fail('That room is full or the match has already started.')
          } else if (msg.t === 'bye' && !msg.from) {
            fail('The host closed the room.')
          } else if (msg.t === 'start' && seat >= 0) {
            started.current = true
            unsubs.forEach((u) => u())
            sfx.whistle()
            haptic.success()
            onStart(t, seat, { first: msg.first, match: msg.match, players: msg.players })
          }
        }),
        t.onClose(() => !started.current && fail('Lost connection to the room.')),
      )
      t.send({ t: 'hello', name, v: PROTOCOL_VERSION })
      sfx.whistle()
    } catch (e) {
      if (!alive.current) return
      setError(errorText(e))
      haptic.error()
      setBusy(false)
    }
  }

  if (joined) {
    return (
      <Shell title="In the Room" onBack={onBack}>
        <div className="flex w-full max-w-sm flex-col items-center">
          <div className="text-xs font-bold tracking-[0.3em] text-slate-400">ROOM {code}</div>
          <Roster players={joined.players} mySeat={joined.seat} />
          <div className="panel mt-6 flex w-full items-center gap-4 p-4">
            <div className="relative grid size-12 place-items-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-cyan-400/30" />
              <span className="relative size-4 rounded-full bg-cyan-300" />
            </div>
            <div>
              <div className="font-display text-sm">Waiting for the host…</div>
              <div className="text-xs text-slate-400">The host picks the teams and kicks off.</div>
            </div>
          </div>
        </div>
      </Shell>
    )
  }

  return (
    <Shell title="Join a Room" onBack={onBack}>
      <div className="flex w-full max-w-sm flex-col items-center">
        <div className="text-xs font-bold tracking-[0.3em] text-slate-400">ENTER CODE</div>
        <div className="relative mt-3" onClick={() => inputRef.current?.focus()}>
          <div className="flex gap-2">
            {Array.from({ length: CODE_LENGTH }).map((_, i) => (
              <span key={i} className={`code-tile ${i === code.length ? 'ring-2 ring-cyan-300' : ''} ${code[i] ? '' : 'opacity-50'}`}>
                {code[i] ?? ''}
              </span>
            ))}
          </div>
          <input
            ref={inputRef}
            autoFocus
            value={code}
            onChange={(e) => setCode(normalizeCode(e.target.value))}
            onKeyDown={(e) => e.key === 'Enter' && join()}
            autoCapitalize="characters"
            autoComplete="off"
            spellCheck={false}
            aria-label="Room code"
            className="absolute inset-0 opacity-0"
          />
        </div>
        <div className="mt-3 h-10 text-center text-sm text-rose-300">{error}</div>
        <button className="btn-primary w-full" disabled={code.length !== CODE_LENGTH || busy} onClick={join}>
          {busy ? 'Connecting…' : '⚽ Join Room'}
        </button>
        <p className="mt-6 text-center text-xs text-slate-400">Ask the host for the 5-character code shown on their screen.</p>
      </div>
    </Shell>
  )
}

function Spinner() {
  return <div className="size-10 animate-spin rounded-full border-4 border-cyan-300/30 border-t-cyan-300" />
}
