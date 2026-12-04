import { useEffect, useRef, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { CODE_LENGTH, createRoom, joinRoom, normalizeCode, type HostedRoom } from '../net/peer'
import type { Transport } from '../net/protocol'
import { Logo } from './Logo'
import { sfx } from '../lib/sound'
import { haptic } from '../lib/haptics'

interface Props {
  onBack(): void
  onConnected(t: Transport): void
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

export function HostLobby({ onBack, onConnected }: Props) {
  const [room, setRoom] = useState<HostedRoom | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const connected = useRef(false)

  useEffect(() => {
    let cancelled = false
    let hosted: HostedRoom | null = null
    setError(null)
    setRoom(null)
    createRoom()
      .then((r) => {
        hosted = r
        if (cancelled) return r.cancel()
        setRoom(r)
        return r.guest.then((t) => {
          if (cancelled) return t.close()
          connected.current = true
          sfx.whistle()
          haptic.success()
          onConnected(t)
        })
      })
      .catch((e) => !cancelled && setError(errorText(e)))
    return () => {
      cancelled = true
      if (!connected.current) hosted?.cancel()
    }
  }, [attempt, onConnected])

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
          <button className="btn-primary mt-5 w-full" onClick={share}>
            📤 Share code
          </button>
          <div className="panel mt-8 flex w-full items-center gap-4 p-4">
            <div className="relative grid size-12 place-items-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-cyan-400/30" />
              <span className="relative size-4 rounded-full bg-cyan-300" />
            </div>
            <div>
              <div className="font-display text-sm">Waiting for opponent…</div>
              <div className="text-xs text-slate-400">Keep this screen open. You'll kick off automatically.</div>
            </div>
          </div>
        </div>
      )}
    </Shell>
  )
}

export function JoinLobby({ onBack, onConnected, initialCode = '' }: Props & { initialCode?: string }) {
  const [code, setCode] = useState(normalizeCode(initialCode))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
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
      sfx.whistle()
      haptic.success()
      onConnected(t)
    } catch (e) {
      if (!alive.current) return
      setError(errorText(e))
      haptic.error()
      setBusy(false)
    }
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
          {busy ? 'Connecting…' : '⚽ Join Duel'}
        </button>
        <p className="mt-6 text-center text-xs text-slate-400">Ask your friend for the 5-character code shown on their screen.</p>
      </div>
    </Shell>
  )
}

function Spinner() {
  return <div className="size-10 animate-spin rounded-full border-4 border-cyan-300/30 border-t-cyan-300" />
}
