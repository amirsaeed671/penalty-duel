export function BallIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="-20 -20 40 40" className={className}>
      <circle r="18" fill="#f8fafc" stroke="#0f172a" strokeWidth="2" />
      <polygon points="0,-7 6.7,-2.2 4.1,5.7 -4.1,5.7 -6.7,-2.2" fill="#0f172a" />
      {[0, 72, 144, 216, 288].map((a) => (
        <line key={a} x1="0" y1="-7" x2="0" y2="-17" transform={`rotate(${a})`} stroke="#0f172a" strokeWidth="2" />
      ))}
    </svg>
  )
}

export function Logo({ size = 'lg' }: { size?: 'lg' | 'sm' }) {
  const big = size === 'lg'
  return (
    <div className="flex flex-col items-center select-none">
      <div className="relative">
        <BallIcon className={`${big ? 'size-20' : 'size-10'} ball-spin drop-shadow-[0_8px_20px_rgba(34,211,238,0.45)]`} />
      </div>
      <h1 className={`mt-2 font-display leading-none tracking-tight ${big ? 'text-5xl' : 'text-2xl'}`}>
        <span className="bg-gradient-to-b from-white to-cyan-200 bg-clip-text text-transparent">PENALTY</span>
      </h1>
      <h1 className={`font-display leading-none tracking-tight ${big ? 'text-5xl' : 'text-2xl'}`}>
        <span className="bg-gradient-to-b from-amber-200 to-amber-500 bg-clip-text text-transparent">DUEL</span>
      </h1>
      {big && <div className="mt-2 text-[10px] font-bold tracking-[0.35em] text-slate-400">1V1 · ONLINE · SUDDEN DEATH</div>}
    </div>
  )
}

export function Credit() {
  return (
    <div className="text-center text-[10px] font-semibold tracking-[0.25em] text-slate-500">
      CRAFTED BY <span className="text-cyan-300/80">AMIR ALI</span> · v{__APP_VERSION__}
    </div>
  )
}
