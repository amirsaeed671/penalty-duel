import type { Outcome } from './physics'

export const REGULATION_KICKS = 5

export interface KickRecord {
  turn: number
  /** shooting TEAM */
  shooter: 0 | 1
  outcome: Outcome
  speedKmh: number
  /** player seats (for individual stats in 2v2) */
  shooterSeat: number
  keeperSeat: number
}

export interface Seated {
  seat: number
  team: 0 | 1
}

function membersOf<T extends Seated>(players: T[], team: 0 | 1) {
  return players.filter((p) => p.team === team).sort((a, b) => a.seat - b.seat)
}

/**
 * Who shoots and who keeps on a turn. Teams alternate kicks; within a team the
 * players rotate, and the teammate who isn't shooting keeps goal next, so in
 * 2v2 everybody takes turns at both.
 */
export function matchupFor<T extends Seated>(m: MatchState, players: T[], turn: number) {
  const team = shooterForTurn(m, turn)
  const round = Math.floor(turn / 2)
  const attackers = membersOf(players, team)
  const defenders = membersOf(players, (1 - team) as 0 | 1)
  const shooter = attackers[round % attackers.length]
  const keeper = defenders[(round + 1) % defenders.length]
  return { team, shooter, keeper }
}

export function playerStats(m: MatchState, seat: number) {
  const shots = m.kicks.filter((k) => k.shooterSeat === seat)
  const faced = m.kicks.filter((k) => k.keeperSeat === seat)
  return {
    goals: shots.filter((k) => k.outcome === 'goal').length,
    shots: shots.length,
    saves: faced.filter((k) => k.outcome === 'save').length,
    faced: faced.length,
    topSpeed: shots.reduce((s, k) => Math.max(s, k.speedKmh), 0),
  }
}

export interface MatchState {
  /** player index (0 = host, 1 = guest) who takes the first kick */
  first: 0 | 1
  kicks: KickRecord[]
  winner: 0 | 1 | null
}

export function newMatch(first: 0 | 1): MatchState {
  return { first, kicks: [], winner: null }
}

export const shooterForTurn = (m: MatchState, turn: number): 0 | 1 => ((m.first + turn) % 2) as 0 | 1

export const currentTurn = (m: MatchState) => m.kicks.length

export function goalsOf(m: MatchState, p: 0 | 1) {
  return m.kicks.filter((k) => k.shooter === p && k.outcome === 'goal').length
}

export function kicksOf(m: MatchState, p: 0 | 1) {
  return m.kicks.filter((k) => k.shooter === p)
}

export function isSuddenDeath(m: MatchState) {
  return m.kicks.length >= REGULATION_KICKS * 2
}

/** Round number, 1-based (a round = one kick each). */
export function roundOf(turn: number) {
  return Math.floor(turn / 2) + 1
}

function decideWinner(m: MatchState): 0 | 1 | null {
  const a = m.first
  const b = (1 - a) as 0 | 1
  const na = kicksOf(m, a).length
  const nb = kicksOf(m, b).length
  const ga = goalsOf(m, a)
  const gb = goalsOf(m, b)
  if (na <= REGULATION_KICKS && nb <= REGULATION_KICKS) {
    // Can someone no longer catch up within the regulation five?
    if (ga + (REGULATION_KICKS - na) < gb) return b
    if (gb + (REGULATION_KICKS - nb) < ga) return a
    if (na === REGULATION_KICKS && nb === REGULATION_KICKS) return null // level -> sudden death
    return null
  }
  // Sudden death: decided after each completed pair.
  if (na === nb && ga !== gb) return ga > gb ? a : b
  return null
}

export function applyKick(m: MatchState, kick: KickRecord): MatchState {
  if (m.winner !== null || kick.turn !== m.kicks.length) return m // stale / duplicate
  const next: MatchState = { ...m, kicks: [...m.kicks, kick] }
  next.winner = decideWinner(next)
  return next
}

export interface PlayerStats {
  goals: number
  shots: number
  onTarget: number
  saves: number
  faced: number
  topSpeed: number
}

export function statsFor(m: MatchState, p: 0 | 1): PlayerStats {
  const mine = kicksOf(m, p)
  const theirs = kicksOf(m, (1 - p) as 0 | 1)
  return {
    goals: mine.filter((k) => k.outcome === 'goal').length,
    shots: mine.length,
    onTarget: mine.filter((k) => k.outcome === 'goal' || k.outcome === 'save').length,
    saves: theirs.filter((k) => k.outcome === 'save').length,
    faced: theirs.length,
    topSpeed: mine.reduce((s, k) => Math.max(s, k.speedKmh), 0),
  }
}
