// Tiny synthesized sound effects (no asset files needed).
let ctx: AudioContext | null = null
let muted = localStorage.getItem('pd.muted') === '1'

function ac() {
  if (!ctx) ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
  if (ctx.state === 'suspended') void ctx.resume()
  return ctx
}

export const isMuted = () => muted
export function setMuted(m: boolean) {
  muted = m
  localStorage.setItem('pd.muted', m ? '1' : '0')
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.2, slideTo?: number, delay = 0) {
  if (muted) return
  const a = ac()
  const t = a.currentTime + delay
  const o = a.createOscillator()
  const g = a.createGain()
  o.type = type
  o.frequency.setValueAtTime(freq, t)
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur)
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(a.destination)
  o.start(t)
  o.stop(t + dur + 0.02)
}

function noise(dur: number, vol = 0.15, freq = 1200, delay = 0) {
  if (muted) return
  const a = ac()
  const t = a.currentTime + delay
  const len = Math.floor(a.sampleRate * dur)
  const buf = a.createBuffer(1, len, a.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len)
  const src = a.createBufferSource()
  src.buffer = buf
  const f = a.createBiquadFilter()
  f.type = 'bandpass'
  f.frequency.value = freq
  const g = a.createGain()
  g.gain.setValueAtTime(vol, t)
  g.gain.linearRampToValueAtTime(0.0001, t + dur)
  src.connect(f).connect(g).connect(a.destination)
  src.start(t)
}

export const sfx = {
  unlock: () => {
    if (!muted) ac()
  },
  tap: () => tone(660, 0.06, 'triangle', 0.12),
  kick: () => {
    tone(140, 0.12, 'sine', 0.5, 50)
    noise(0.06, 0.25, 2500)
  },
  whistle: () => {
    tone(2300, 0.18, 'square', 0.05, 2200)
    tone(2300, 0.4, 'square', 0.05, 2250, 0.22)
  },
  goal: () => {
    noise(1.6, 0.18, 900)
    ;[523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 'triangle', 0.15, undefined, i * 0.09))
  },
  save: () => {
    tone(220, 0.15, 'sawtooth', 0.12, 110)
    noise(0.8, 0.12, 600, 0.05)
  },
  miss: () => tone(400, 0.5, 'triangle', 0.15, 150),
  post: () => {
    tone(1800, 0.5, 'sine', 0.15, 1700)
    tone(2700, 0.4, 'sine', 0.08)
  },
  dive: () => {
    noise(0.25, 0.12, 400)
    tone(180, 0.2, 'sine', 0.2, 90)
  },
  tick: () => tone(1000, 0.05, 'square', 0.05),
  win: () => [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.3, 'triangle', 0.16, undefined, i * 0.12)),
  lose: () => [392, 349, 311, 262].forEach((f, i) => tone(f, 0.35, 'triangle', 0.14, undefined, i * 0.16)),
}
