import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Flame, Trophy } from 'lucide-react'
import { useLanguage } from '../core/LanguageContext'
import './answer-impact.css'

type Hit = { id: string; correct: boolean }

// Only newly graded attempts produce motion. Restoring a round never replays a hit.
export function useAnswerImpact(current?: string) {
  const [hit, setHit] = useState<Hit>()
  const [chain, setChain] = useState<string[]>([])
  useEffect(() => {
    if (!hit) return
    if (hit.id !== current) { setHit(undefined); return }
    const timer = window.setTimeout(() => setHit(undefined), 1050)
    return () => window.clearTimeout(timer)
  }, [hit, current])
  function grade(id: string, correct: boolean) {
    setChain(ids => !correct ? [] : ids.includes(id) ? ids : [...ids, id])
    setHit({ id, correct })
  }
  function reset() {
    setHit(undefined)
    setChain([])
  }
  return { hit: hit?.id === current ? hit : undefined, streak: chain.length, grade, reset, reveal: setHit, cancel: () => setHit(undefined) }
}

type Props = { hit?: Hit; streak: number; score: number; total: number }

export function AnswerMeter({ hit, streak, score, total }: Props) {
  const { language } = useLanguage()
  const zh = language === 'zh-CN'
  const perfect = score === total
  const particles = useRef<HTMLDivElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const layer = particles.current
    const track = bar.current
    if (!hit?.correct || !layer || !track) return
    if (typeof layer.animate !== 'function') return
    const motion = matchMedia('(prefers-reduced-motion: reduce)')
    if (motion.matches) return
    const card = layer.parentElement!
    const source = card.querySelector('.exercise-option.is-selected, .exercise-scenario-answer') ?? track
    const origin = layer.getBoundingClientRect()
    const from = source.getBoundingClientRect()
    const to = track.getBoundingClientRect()
    const x = from.left - origin.left + Math.min(22, from.width / 2)
    const y = from.top - origin.top + from.height / 2
    const end = to.left - origin.left + to.width * score / total
    const animations = Array.from(layer.children, (dot, i) => {
      const angle = i * 2.4
      const r = 12 + (i % 5) * 5
      return dot.animate([
        { transform: `translate(${x}px,${y}px) scale(.3)`, opacity: 0 },
        { transform: `translate(${x + Math.cos(angle)*r}px,${y + Math.sin(angle)*r}px)`, opacity: 1, offset: .27 },
        { transform: `translate(${end}px,${to.top - origin.top}px) scale(.4)`, opacity: 0 },
      ], { duration: 430 + (i % 4)*35, delay: i*6, easing: 'cubic-bezier(.2,.7,.35,1)' })
    })
    const stop = () => animations.forEach(a => a.cancel())
    motion.addEventListener('change', stop)
    return () => { stop(); motion.removeEventListener('change', stop) }
  }, [hit, score, total])

  return <>
    <div className="answer-meter" data-tier={streak >= 20 ? 20 : streak >= 10 ? 10 : streak >= 5 ? 5 : 0}>
      <span>{zh ? '本轮答对' : 'Correct'} <b>{score} / {total}</b></span>
      <div className="answer-track" ref={bar}><i style={{ width: `${100 * score / total}%` }} /></div>
      {streak >= 2 && <strong><Flame size={15} aria-hidden="true" />{streak} {zh ? '连对' : 'streak'}</strong>}
      {perfect && <strong className="answer-perfect" role="status"><Trophy size={19} aria-hidden="true" />{zh ? '本轮全对' : 'Perfect round'}</strong>}
    </div>
    {hit?.correct && <div className="answer-sparks" ref={particles} aria-hidden="true">
      {Array.from({ length: perfect ? 26 : streak >= 10 ? 18 : 9 }, (_, i) => <i key={i} />)}
    </div>}
  </>
}

export function AnswerMark({ correct }: { correct: boolean }) {
  return correct
    ? <svg className="answer-ring" aria-hidden="true"><rect x="0" y="0" width="100%" height="100%" pathLength="1" /></svg>
    : <svg className="answer-crack" aria-hidden="true" viewBox="0 0 80 48">
        <path pathLength="1" d="M21 23 31 18 35 21 51 9 58 10 76 1 M21 23 37 28 40 36 55 39 64 48 M21 23 12 30 0 29 M21 23 18 9 9 0 M40 36 34 48 M51 9 48 0" />
      </svg>
}
