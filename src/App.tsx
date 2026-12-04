import { useCallback, useRef, useState } from 'react'
import { Home } from './components/Home'
import { HostLobby, JoinLobby } from './components/Lobby'
import { Game } from './components/Game'
import { BotTransport } from './net/bot'
import type { Transport } from './net/protocol'
import { loadProfile, randomName, recordMatch, saveProfile, type Profile } from './lib/profile'

type Screen =
  | { name: 'home' }
  | { name: 'host' }
  | { name: 'join'; code?: string }
  | { name: 'game'; transport: Transport; me: 0 | 1 }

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

  const onHostConnected = useCallback((t: Transport) => setScreen({ name: 'game', transport: t, me: 0 }), [])
  const onGuestConnected = useCallback((t: Transport) => setScreen({ name: 'game', transport: t, me: 1 }), [])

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
            setScreen({ name: 'game', transport: new BotTransport(), me: 0 })
          }}
        />
      )}
      {screen.name === 'host' && <HostLobby onBack={goHome} onConnected={onHostConnected} />}
      {screen.name === 'join' && <JoinLobby initialCode={screen.code} onBack={goHome} onConnected={onGuestConnected} />}
      {screen.name === 'game' && (
        <Game
          transport={screen.transport}
          me={screen.me}
          myName={profile.name.trim() || 'Player'}
          onExit={goHome}
          onMatchEnd={onMatchEnd}
        />
      )}
    </div>
  )
}
