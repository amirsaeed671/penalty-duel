import { goalsOf, playerStats, statsFor, type MatchState } from '../game/match'
import type { Player } from '../net/protocol'
import { COLORS } from './Game'

interface Props {
  match: MatchState
  myTeam: 0 | 1
  mySeat: number
  players: Player[]
  names: [string, string]
  xp: number
  rematchSeats: number[]
  disconnected: boolean
  onRematch(): void
  onExit(): void
}

export function GameOver({ match, myTeam: me, mySeat, players, names, xp, rematchSeats, disconnected, onRematch, onExit }: Props) {
  const opp = (1 - me) as 0 | 1
  const teamMode = players.length > 2
  const iAsked = rematchSeats.includes(mySeat)
  const othersAsked = rematchSeats.filter((s) => s !== mySeat).length
  const need = players.length
  const won = match.winner === me
  const mine = statsFor(match, me)
  const theirs = statsFor(match, opp)
  const sd = match.kicks.length > 10

  const rows: [string, string | number, string | number][] = [
    ['Goals', mine.goals, theirs.goals],
    ['On target', `${mine.onTarget}/${mine.shots}`, `${theirs.onTarget}/${theirs.shots}`],
    ['Saves', `${mine.saves}/${mine.faced}`, `${theirs.saves}/${theirs.faced}`],
    ['Top speed', mine.topSpeed ? `${mine.topSpeed} km/h` : '--', theirs.topSpeed ? `${theirs.topSpeed} km/h` : '--'],
  ]

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-md">
      {won && <Confetti />}
      <div className="panel banner-pop relative w-full max-w-sm overflow-hidden p-5 text-center">
        <div className={`absolute inset-x-0 top-0 h-1.5 ${won ? 'bg-gradient-to-r from-amber-300 via-emerald-300 to-cyan-300' : 'bg-rose-500'}`} />
        <div className="text-5xl">{won ? '🏆' : '💔'}</div>
        <div className={`mt-1 font-display text-4xl ${won ? 'text-amber-300' : 'text-rose-300'}`}>{won ? 'VICTORY' : 'DEFEAT'}</div>
        <div className="mt-1 text-xs font-bold tracking-widest text-slate-400">{sd ? 'DECIDED IN SUDDEN DEATH' : 'FULL TIME'}</div>

        <div className="mt-4 flex items-center justify-center gap-4">
          <div className="w-24 truncate text-right text-sm font-bold" style={{ color: COLORS.me }}>
            {names[me]}
          </div>
          <div className="font-display text-4xl tabular-nums">
            {goalsOf(match, me)}
            <span className="mx-1 text-slate-500">-</span>
            {goalsOf(match, opp)}
          </div>
          <div className="w-24 truncate text-left text-sm font-bold" style={{ color: COLORS.them }}>
            {names[opp]}
          </div>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-white/10">
          {rows.map(([label, a, b], i) => (
            <div key={label} className={`grid grid-cols-3 px-3 py-2 text-sm ${i % 2 ? 'bg-white/5' : ''}`}>
              <span className="text-left font-bold text-cyan-200">{a}</span>
              <span className="text-[10px] font-bold tracking-widest text-slate-400 uppercase self-center">{label}</span>
              <span className="text-right font-bold text-rose-200">{b}</span>
            </div>
          ))}
        </div>

        {teamMode && (
          <div className="mt-3 overflow-hidden rounded-xl border border-white/10 text-sm">
            <div className="grid grid-cols-[1fr_auto_auto] gap-3 bg-white/5 px-3 py-1.5 text-[10px] font-bold tracking-widest text-slate-400">
              <span className="text-left">PLAYER</span>
              <span>GOALS</span>
              <span>SAVES</span>
            </div>
            {[...players]
              .sort((a, b) => (a.team === me ? 0 : 1) - (b.team === me ? 0 : 1) || a.seat - b.seat)
              .map((pl) => {
                const st = playerStats(match, pl.seat)
                return (
                  <div key={pl.seat} className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-1.5">
                    <span className="truncate text-left font-bold" style={{ color: pl.team === me ? COLORS.me : COLORS.them }}>
                      {pl.name}
                      {pl.seat === mySeat && <span className="ml-1 text-[9px] text-slate-400">(YOU)</span>}
                    </span>
                    <span className="w-12 font-bold">
                      {st.goals}/{st.shots}
                    </span>
                    <span className="w-12 font-bold">
                      {st.saves}/{st.faced}
                    </span>
                  </div>
                )
              })}
          </div>
        )}

        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-amber-300/10 py-2 font-display text-amber-300">
          +{xp} XP
        </div>

        <div className="mt-4 flex gap-3">
          <button className="btn-secondary flex-1" onClick={onExit}>
            Menu
          </button>
          <button className="btn-primary flex-1" disabled={disconnected || iAsked} onClick={onRematch}>
            {disconnected
              ? 'Player left'
              : iAsked
                ? rematchSeats.length >= need
                  ? 'Starting…'
                  : `Waiting ${rematchSeats.length}/${need}`
                : othersAsked > 0
                  ? `Rematch! (${othersAsked}/${need - 1} ready)`
                  : 'Rematch'}
          </button>
        </div>
      </div>
    </div>
  )
}

function Confetti() {
  const colors = ['#22d3ee', '#fde047', '#fb7185', '#4ade80', '#a78bfa']
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {Array.from({ length: 40 }).map((_, i) => (
        <span
          key={i}
          className="confetti"
          style={{
            left: `${(i * 37) % 100}%`,
            background: colors[i % colors.length],
            animationDelay: `${(i % 10) * 0.15}s`,
            animationDuration: `${2 + (i % 5) * 0.4}s`,
          }}
        />
      ))}
    </div>
  )
}
