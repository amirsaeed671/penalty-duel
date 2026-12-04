# ⚽ Penalty Duel

**Real-time 1v1 & 2v2 online penalty shootouts — crafted by Amir Ali.**

One player creates a room and shares a 5-character code, the other joins, and you take turns
shooting and keeping. Five kicks each; if it's level after five, it goes to **sudden death**.

Built with React + Vite + TypeScript + Tailwind CSS, networked peer-to-peer with PeerJS (WebRTC),
and shipped to Android and iOS with Capacitor.

## Gameplay

| Role | Controls |
| --- | --- |
| **Shooter** | Touch the ball (the anchor) and **pull back like a slingshot**. Pull sideways to aim left/right and further down to aim higher. While you hold, a **power meter swings up and down**: release at the right moment. Harder shots are faster but can stray further. 10-second shot clock. |
| **Keeper** | **Drag** anywhere to move the keeper, drag **up** to jump. **Flick** sideways to lock in a full-stretch dive (flick from high up for a high dive). One dive per shot, and the shooter can see an early dive. Keyboard: arrows + up, space to dive. |

- 5 kicks each, alternating. The match ends early once one side can't catch up.
- Level after 5? Sudden death: rounds continue until one player scores and the other doesn't.
- Social sharing: Open Graph / Twitter card with a preview image, and invite links (`?room=CODE`) that open the join screen with the code filled in.
- HUD: live score, kick-by-kick history, round / sudden-death indicator, shot clock, power meter
  and speed (km/h), P2P ping, emotes.
- Profile with XP, levels, ranks, win streaks and career stats (stored on the device).
- **2v2 rooms**: up to 4 players per room. The host sorts players into two teams in the lobby
  (tap a guest to switch sides) and kicks off 1v1, 2v1 or 2v2. Teams alternate kicks; inside a team
  the shooter rotates each round and the teammate keeps goal on the next kick, so everyone shoots
  and saves. Players who aren't involved in a kick watch it live. The results screen shows per-player goals and saves.
- **Practice vs Bot**: offline mode against `ROBO-KEEPER`, using the same protocol as online play.

## Networking: why it's fast

The PeerJS server is **only used for signaling**: it finds the other player by room code and
relays the WebRTC handshake. After that, all gameplay traffic flows **directly between the two
devices** over WebRTC DataChannels, so no game server sits in between.

- `game` channel (reliable, ordered): shots, results, rematch, emotes.
- `fast` channel (unordered): the ~30 Hz keeper position stream, so a late packet never holds up
  newer positions.
- **Keeper-authoritative saves**: the keeper's device decides whether the ball was stopped, using
  the keeper's own true position when the ball reaches the line. Latency can't make a clean save
  count as a goal. Both clients run the same deterministic shot physics (`src/game/physics.ts`),
  so the ball flight looks the same on both screens.
- **Rooms of up to 4**: the host's device acts as a small hub. Each guest connects to the host,
  which stamps every message with the sender's seat and relays it to the other guests. Gameplay stays
  peer-to-peer, with no game server.
- The shooter's view interpolates the remote keeper smoothly, and the HUD shows the live P2P ping.

The free `0.peerjs.com` cloud server is used by default. For production you can run your own
[`peerjs-server`](https://github.com/peers/peerjs-server) and point the app at it (see `.env.example`):

```
VITE_PEER_HOST=peer.example.com
VITE_PEER_PORT=443
VITE_PEER_PATH=/
```

> PeerJS includes public STUN/TURN servers. On very strict networks (some corporate or carrier NATs),
> adding your own TURN server is the most reliable option.

## Development

```bash
npm install
npm run dev        # http://localhost:5173 (also exposed on your LAN for phone testing)
npm run build      # type-check + production build into dist/
```

To test online play locally, open the app in two browser windows (or on a laptop and a phone).
Create a room in one and join it from the other.

## Mobile (Capacitor)

The Capacitor CLI needs **Node.js 24+**.

```bash
npm run cap:sync      # build the web app and copy it into the native projects
npm run cap:android   # open in Android Studio
npm run cap:ios       # open in Xcode (macOS)
```

- App id: `com.amirali.penaltyduel`. The app is locked to portrait.
- Icons and splash screens are generated from `resources/` with
  `npx @capacitor/assets generate --iconBackgroundColor '#05130c' --splashBackgroundColor '#05130c'`.
- Native haptics use `@capacitor/haptics`; on the web the game falls back to `navigator.vibrate`.

## Project structure

```
src/
  game/       physics (deterministic shot + keeper), match rules, timing
  net/        protocol, PeerJS transport, practice bot
  components/ Home, Lobby, Game, Pitch (SVG renderer), Hud, GameOver, Logo
  lib/        sound (WebAudio synth), haptics, profile/XP, native setup
android/ ios/ Capacitor native projects
resources/    icon & splash sources
```

---

© Amir Ali — Penalty Duel
