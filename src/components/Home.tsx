import { useState } from 'react'
import { Credit, Logo } from './Logo'
import { levelInfo, rankTitle, type Profile } from '../lib/profile'
import { sfx } from '../lib/sound'

interface Props {
  profile: Profile
  onName(name: string): void
  onCreate(): void
  onJoin(): void
  onPractice(): void
}

export function Home({ profile, onName, onCreate, onJoin, onPractice }: Props) {
  const [help, setHelp] = useState(false)
  const lv = levelInfo(profile.xp)
  const winRate = profile.matches ? Math.round((profile.wins / profile.matches) * 100) : 0

  const go = (fn: () => void) => () => {
    sfx.unlock()
    sfx.tap()
    fn()
  }

  return (
    <div className="stadium-bg flex h-full flex-col overflow-y-auto px-5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <div className="mt-2">
        <Logo />
      </div>

      {/* Profile card */}
      <div className="panel mt-6 p-4">
        <div className="flex items-center gap-3">
          <div className="relative grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-cyan-300 to-cyan-600 font-display text-2xl text-slate-950">
            {(profile.name || '?').slice(0, 1).toUpperCase()}
            <span className="absolute -right-2 -bottom-2 rounded-lg bg-amber-300 px-1.5 text-[10px] font-black text-slate-950 ring-2 ring-slate-900">
              {lv.level}
            </span>
          </div>
          <div className="min-w-0 flex-1">
            <input
              className="w-full rounded-lg border border-white/10 bg-slate-950/60 px-3 py-2 text-base font-bold outline-none focus:border-cyan-400"
              placeholder="Your player name"
              maxLength={16}
              value={profile.name}
              onChange={(e) => onName(e.target.value)}
            />
            <div className="mt-1.5 flex items-center gap-2">
              <span className="text-[10px] font-bold tracking-widest text-amber-300 uppercase">{rankTitle(lv.level)}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <div className="h-full rounded-full bg-gradient-to-r from-amber-300 to-amber-500" style={{ width: `${lv.pct * 100}%` }} />
              </div>
              <span className="text-[10px] text-slate-400">{lv.into}/250 XP</span>
            </div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-2 text-center">
          <Stat label="Wins" value={profile.wins} />
          <Stat label="Win %" value={`${winRate}`} />
          <Stat label="Goals" value={profile.goals} />
          <Stat label="Saves" value={profile.saves} />
        </div>
        {profile.streak > 1 && <div className="mt-2 text-center text-xs font-bold text-orange-300">🔥 {profile.streak} win streak</div>}
      </div>

      <div className="mt-6 flex flex-col gap-3">
        <button className="btn-primary py-4 text-lg" onClick={go(onCreate)}>
          ⚡ Create Room
        </button>
        <button className="btn-secondary py-4 text-lg" onClick={go(onJoin)}>
          🎟️ Join with Code
        </button>
        <button className="btn-ghost" onClick={go(onPractice)}>
          🤖 Practice vs Bot
        </button>
        <button className="text-xs font-bold tracking-widest text-slate-400 underline-offset-4 hover:underline" onClick={() => setHelp(true)}>
          HOW TO PLAY
        </button>
      </div>

      <div className="flex-1" />
      <div className="mt-6">
        <Credit />
      </div>

      {help && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/85 p-5 backdrop-blur" onClick={() => setHelp(false)}>
          <div className="panel max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
            <div className="font-display text-2xl text-amber-300">How to play</div>
            <ul className="mt-3 space-y-3 text-sm text-slate-200">
              <li>
                <b className="text-cyan-300">Shooting:</b> touch the ball and <b>pull back</b> like a slingshot. Pull sideways to aim left/right, pull further down to aim higher; a reticle shows the target. While you hold, the <b>power meter</b> swings up and down. Release at the right moment: harder shots are faster but less accurate.
              </li>
              <li>
                <b className="text-cyan-300">Keeping:</b> hold <b>◀ ▶</b> to shuffle across your line. When you read the shot, hit <b className="text-amber-300">LOCK IN</b> to dive the way you're holding (hold <b>▲ HIGH</b> for a high dive, or nothing to jump up). One dive per shot, so don't go too early! Keyboard: arrows + space.
              </li>
              <li>
                <b className="text-cyan-300">Rules:</b> 5 kicks each, taking turns. Level after 5? <b className="text-amber-300">Sudden death</b> until someone misses.
              </li>
              <li>
                <b className="text-cyan-300">Online:</b> create a room and share the 5-letter code. Your friend joins and you play directly peer-to-peer.
              </li>
            </ul>
            <button className="btn-primary mt-5 w-full" onClick={() => setHelp(false)}>
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-xl bg-white/5 py-2">
      <div className="font-display text-lg leading-none">{value}</div>
      <div className="mt-1 text-[9px] font-bold tracking-widest text-slate-400 uppercase">{label}</div>
    </div>
  )
}
