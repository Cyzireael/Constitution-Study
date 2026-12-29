import { useEffect, useRef, useState, type CSSProperties } from 'react'
import './home-projection.css'
import './signal.css'

const codes = '07F4C29A31E8'

export function CircuitPath({ d }: { d: string }) {
  return <>
    <path d={d} />
    <path d={d} className="signal-pulse" pathLength={1} />
  </>
}

export function CyberTitle({ title }: { title: string }) {
  const [scrambling, setScrambling] = useState(false)
  function trigger() {
    if (window.matchMedia('(prefers-reduced-motion: no-preference)').matches) setScrambling(true)
  }
  // Keep each real glyph in flow so decoding never changes where a line wraps.
  return <span aria-hidden="true" className="signal-text" data-scrambling={scrambling || undefined}
    onPointerEnter={trigger}
    onAnimationEnd={event => { if (event.animationName === 'signal-fringe') setScrambling(false) }}>
    {Array.from(title, (letter, i) => letter === ' ' ? ' ' :
      <span key={i} className="projection-glyph" data-code={codes[i % codes.length]}
        style={{ '--lock': `${310 + 370 * i / title.length}ms`, '--decode': `${290 * i / title.length}ms` } as CSSProperties}>{letter}</span>
    )}
  </span>
}

export function CyberCount({ value }: { value: number }) {
  if (!value) return 0
  return <span className="projection-count">
    {Array.from(String(value), (digit, i) => {
      const steps = [3, 2, 1].map(n => (Number(digit) + 10 - n) % 10)
      return <span key={i} style={{ animationDelay: `${310 + i * 45}ms` }}>
        <span aria-hidden="true" data-reel={[0, ...steps].join('\n')} />{digit}
      </span>
    })}
  </span>
}

export function usePanelTilt(enabled: boolean) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    const panel = ref.current
    if (!panel || !enabled) return
    const motion = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    let frame = 0
    function reset() {
      cancelAnimationFrame(frame)
      panel?.style.removeProperty('--tilt-x')
      panel?.style.removeProperty('--tilt-y')
      panel?.style.removeProperty('--shine')
    }
    function track({ clientX, clientY, pointerType }: PointerEvent) {
      if (!motion.matches || pointerType === 'touch' || !panel) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const rect = panel.getBoundingClientRect()
        const x = (clientX - rect.left) / rect.width
        const y = (clientY - rect.top) / rect.height
        panel.style.setProperty('--tilt-x', `${(0.5 - y) * 3}deg`)
        panel.style.setProperty('--tilt-y', `${(x - 0.5) * 2}deg`)
        panel.style.setProperty('--shine', `${x * 100}% ${y * 100}%`)
      })
    }
    panel.addEventListener('pointermove', track)
    panel.addEventListener('pointerleave', reset)
    motion.addEventListener('change', reset)
    return () => {
      panel.removeEventListener('pointermove', track)
      panel.removeEventListener('pointerleave', reset)
      motion.removeEventListener('change', reset)
      reset()
    }
  }, [enabled])
  return ref
}
