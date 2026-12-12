import { useEffect, useRef, type ReactNode } from 'react'

type Props = { label: string; trigger: ReactNode; children: ReactNode; className?: string }

export function ReadingMenu({ label, trigger, children, className = '' }: Props) {
  const menu = useRef<HTMLDetailsElement>(null)
  useEffect(() => {
    const dismiss = (event: Event) => {
      const element = menu.current
      if (element?.open && event.target instanceof Node && !element.contains(event.target)) element.open = false
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [])

  function close() {
    if (!menu.current) return
    menu.current.open = false
    menu.current.querySelector('summary')?.focus()
  }

  return <details className={'reader-menu ' + className} ref={menu} onKeyDown={event => {
    if (event.key === 'Escape') close()
  }}>
    <summary title={label} aria-label={label}>{trigger}</summary>
    <div className="reader-menu-list" onClick={event => {
      if (event.target instanceof Element && event.target.closest('a,button')) close()
    }}>{children}</div>
  </details>
}
