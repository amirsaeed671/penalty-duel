import { useCallback, useRef, useState } from 'react'
import { Home } from './components/Home'
import { HostLobby, JoinLobby } from './components/Lobby'
import { Game, type MatchStart } from './components/Game'
import { BOT_NAME, BotTransport } from './net/bot'
import { randomFirst, type Transport } from './net/protocol'
import { loadProfile, randomName, recordMatch, saveProfile, type Profile } from './lib/profile'

type Screen =
  | { name: 'home' }
  | { name: 'host' }
  | { name: 'join'; code?: string }
  | { name: 'game'; transport: Transport; mySeat: number; start: MatchStart }

function initialScreen(): Screen {
  const code = new URLSearchParams(location.search).get('room')
  return code ? { name: 'join', code } : { name: 'home' }
}

export default function App() {
  const [profile, setProfile] = useState<Profile>(loadProfile)
  const [screen, setScreen] = useState<Screen>(initialScreen)
  const profileRef = useRef(profile)
  profileRef.current = profile

  const setName = (name: string) => {
    const next = { ...profileRef.current, name: name.slice(0, 16) }
    profileRef.current = next
    setProfile(next)
    saveProfile(next)
  }

  const ensureName = () => {
    if (!profileRef.current.name.trim()) setName(randomName())
  }

  const screenRef = useRef(screen)
  screenRef.current = screen

  const goHome = useCallback(() => {
    const s = screenRef.current
    if (s.name === 'game') s.transport.close()
    if (location.search) history.replaceState(null, '', location.pathname)
    setScreen({ name: 'home' })
  }, [])

  const onStart = useCallback(
    (transport: Transport, mySeat: number, start: MatchStart) => setScreen({ name: 'game', transport, mySeat, start }),
    [],
  )
  const myName = profile.name.trim() || 'Player'

  const onMatchEnd = useCallback((r: { won: boolean; goals: number; saves: number; practice: boolean }) => {
    const { profile: next, xp } = recordMatch(profileRef.current, r)
    profileRef.current = next
    setProfile(next)
    return xp
  }, [])

  return (
    <div className="mx-auto h-full w-full max-w-md overflow-hidden bg-slate-950 text-white sm:border-x sm:border-white/10">
      {screen.name === 'home' && (
        <Home
          profile={profile}
          onName={setName}
          onCreate={() => {
            ensureName()
            setScreen({ name: 'host' })
          }}
          onJoin={() => {
            ensureName()
            setScreen({ name: 'join' })
          }}
          onPractice={() => {
            ensureName()
            const bot = new BotTransport()
            const start: MatchStart = {
              first: randomFirst(),
              match: 1,
              players: [
                { seat: 0, name: profileRef.current.name.trim() || 'Player', team: 0 },
                { seat: 1, name: BOT_NAME, team: 1 },
              ],
            }
            bot.send({ t: 'start', ...start })
            onStart(bot, 0, start)
          }}
        />
      )}
      {screen.name === 'host' && <HostLobby name={myName} onBack={goHome} onStart={onStart} />}
      {screen.name === 'join' && <JoinLobby name={myName} initialCode={screen.code} onBack={goHome} onStart={onStart} />}
      {screen.name === 'game' && (
        <Game
          transport={screen.transport}
          mySeat={screen.mySeat}
          start={screen.start}
          onExit={goHome}
          onMatchEnd={onMatchEnd}
        />
      )}
    </div>
  )
}
