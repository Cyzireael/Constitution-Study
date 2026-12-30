import { useEffect, useRef } from 'react'
import fragment from './field.frag?raw'
import './pointer-field.css'

const surfaces = '.editorial-index > div, .editorial-paths a, .nav-link, .exercise-question-card, .exercise-option, .study-sheet, .subjective-question-card, .comparison-card, .topic-card, .button'
const radius = 80
const quiet = '.subject-hero, textarea, input, select, [contenteditable], .reading-pane, .markdown-content, .exercise-feedback, .exercise-question-card h2, .exercise-option span, .subjective-question-card p, dialog'

function createField(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('webgl2', { antialias: false, premultipliedAlpha: true, depth: false })
  if (!context) return
  const gl = context
  const program = gl.createProgram()
  if (!program) return
  const attach = (type: number, source: string) => {
    const shader = gl.createShader(type)
    if (!shader) return
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  attach(gl.VERTEX_SHADER, `#version 300 es
    void main() {
      vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
      gl_Position = vec4(p,0.,1.);
    }`)
  attach(gl.FRAGMENT_SHADER, fragment.trim())
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return
  }
  gl.useProgram(program)
  const uniform = (name: string) => gl.getUniformLocation(program, name)
  const center = uniform('center'), drift = uniform('drift'), click = uniform('click')
  const panels = uniform('panels[0]'), time = uniform('time')
  gl.uniform1f(uniform('extent'), radius)
  const boxes = new Float32Array(24)
  return {
    update(element: Element) {
      boxes.fill(-10000)
      const near = element.closest(surfaces)
      const group = near?.closest('.editorial-index, .editorial-paths, .primary-nav, .exercise-options')
      const items = group ? Array.from(group.querySelectorAll(surfaces)) : near ? [near] : []
      // Center the six shader slots on the hovered item even in long menus.
      const start = near ? Math.max(0, Math.min(items.length - 6, items.indexOf(near) - 2)) : 0
      items.slice(start, start + 6).forEach((item, i) => {
        const r = item.getBoundingClientRect()
        boxes.set([r.x + r.width/2, r.y + r.height/2, r.width/2, r.height/2], i*4)
      })
      gl.uniform4fv(panels, boxes)
    },
    draw(x: number, y: number, dx: number, dy: number, px: number, py: number, age: number, now: number) {
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.uniform2f(center, x, y)
      gl.uniform2f(drift, dx, dy)
      gl.uniform3f(click, px, py, age)
      gl.uniform1f(time, now/1000)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() { gl.deleteProgram(program) },
  }
}

export function PointerField() {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const media = matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)')
    let field: ReturnType<typeof createField>
    let initialized = false
    let frame = 0, last = 0, moved = 0, pressed = -Infinity
    let x = 0, y = 0, trailX = 0, trailY = 0, px = 0, py = 0
    let target: Element | null = null
    function hide() {
      cancelAnimationFrame(frame)
      frame = 0
      target = null
      pressed = -Infinity
      canvas.style.opacity = '0'
    }
    function render(now: number) {
      frame = 0
      if (!initialized) {
        field = createField(canvas)
        canvas.dataset.renderer = field ? 'webgl' : 'css'
        initialized = true
      }
      if (target) {
        field?.update(target)
        target = null
      }
      const ease = 1 - Math.exp(-Math.max(1, now-last)/75)
      last = now
      trailX += (x-trailX)*ease
      trailY += (y-trailY)*ease
      const limit = (v: number) => Math.min(16, Math.max(-16, v))
      canvas.style.transform = `translate3d(${x-radius}px,${y-radius}px,0)`
      canvas.style.opacity = '1'
      field?.draw(x, y, limit(x-trailX), limit(y-trailY), px, py, (now-pressed)/510, now)
      if (now-moved < 850) frame = requestAnimationFrame(render)
      else hide()
    }
    function track(event: PointerEvent) {
      if (!media.matches || event.pointerType !== 'mouse' || !(event.target instanceof Element)
        || event.target.closest(quiet) || (event.type === 'pointermove' && event.buttons)) return hide()
      x = event.clientX
      y = event.clientY
      moved = performance.now()
      target = event.target
      if (event.type === 'pointerdown' && event.button === 0) {
        pressed = moved
        px = x
        py = y
      }
      if (!frame) {
        trailX = x
        trailY = y
        frame = requestAnimationFrame(render)
      }
    }
    const events = new AbortController()
    const opts = { passive: true, signal: events.signal }
    window.addEventListener('pointermove', track, opts)
    window.addEventListener('pointerdown', track, opts)
    document.documentElement.addEventListener('pointerleave', hide, opts)
    document.addEventListener('scroll', hide, { ...opts, capture: true })
    window.addEventListener('resize', hide, opts)
    window.addEventListener('blur', hide, opts)
    media.addEventListener('change', hide, opts)
    canvas.addEventListener('webglcontextlost', () => {
      field = undefined
      canvas.dataset.renderer = 'css'
    }, opts)
    return () => {
      hide()
      events.abort()
      field?.dispose()
    }
  }, [])
  return <canvas className="pointer-field" width={radius * 2} height={radius * 2} ref={ref} aria-hidden="true" />
}
