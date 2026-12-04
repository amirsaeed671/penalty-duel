// Local career profile: name, XP, level and lifetime stats.
export interface Profile {
  name: string
  xp: number
  wins: number
  losses: number
  goals: number
  saves: number
  matches: number
  streak: number
  bestStreak: number
}

const KEY = 'pd.profile.v1'

const DEFAULT: Profile = { name: '', xp: 0, wins: 0, losses: 0, goals: 0, saves: 0, matches: 0, streak: 0, bestStreak: 0 }

export function loadProfile(): Profile {
  try {
    return { ...DEFAULT, ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return { ...DEFAULT }
  }
}

export function saveProfile(p: Profile) {
  localStorage.setItem(KEY, JSON.stringify(p))
}

export const XP_PER_LEVEL = 250

export function levelInfo(xp: number) {
  const level = Math.floor(xp / XP_PER_LEVEL) + 1
  const into = xp % XP_PER_LEVEL
  return { level, into, pct: into / XP_PER_LEVEL }
}

const TITLES = ['Rookie', 'Academy', 'Pro', 'Star', 'Captain', 'Legend', 'Icon']
export const rankTitle = (level: number) => TITLES[Math.min(TITLES.length - 1, Math.floor((level - 1) / 2))]

export function xpForMatch(r: { won: boolean; goals: number; saves: number; practice: boolean }) {
  const base = r.goals * 20 + r.saves * 25 + (r.won ? 100 : 25)
  return r.practice ? Math.round(base / 2) : base
}

export function recordMatch(p: Profile, r: { won: boolean; goals: number; saves: number; practice: boolean }) {
  const xp = xpForMatch(r)
  const streak = r.practice ? p.streak : r.won ? p.streak + 1 : 0
  const next: Profile = {
    ...p,
    xp: p.xp + xp,
    matches: p.matches + 1,
    wins: p.wins + (r.won ? 1 : 0),
    losses: p.losses + (r.won ? 0 : 1),
    goals: p.goals + r.goals,
    saves: p.saves + r.saves,
    streak,
    bestStreak: Math.max(p.bestStreak, streak),
  }
  saveProfile(next)
  return { profile: next, xp }
}

export function randomName() {
  const a = ['Swift', 'Iron', 'Golden', 'Lucky', 'Rocket', 'Silent', 'Wild', 'Turbo']
  const b = ['Striker', 'Wall', 'Boot', 'Gloves', 'Ace', 'Fox', 'Tiger', 'Hawk']
  return a[Math.floor(Math.random() * a.length)] + b[Math.floor(Math.random() * b.length)]
}
