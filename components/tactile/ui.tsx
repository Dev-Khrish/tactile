'use client'

import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type PointerEvent } from 'react'
import { cn } from '@/lib/utils'

export function LogoMark({ className, size = 22 }: { className?: string; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      height={size}
      width={size}
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="2" width="8.5" height="8.5" rx="2.4" fill="#fff" fillOpacity="0.92" />
      <rect x="13.5" y="2" width="8.5" height="8.5" rx="2.4" fill="#46d4bb" />
      <rect x="2" y="13.5" width="8.5" height="8.5" rx="2.4" fill="#fff" fillOpacity="0.22" />
      <rect x="13.5" y="13.5" width="8.5" height="8.5" rx="2.4" fill="#fff" fillOpacity="0.92" />
      <circle cx="17.75" cy="6.25" r="1.4" fill="#071c18" />
    </svg>
  )
}

export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-center gap-[9px] text-white', className)}>
      <LogoMark size={20} />
      <span className="text-[22px] font-extrabold tracking-[0.08em]">TACTILE</span>
    </div>
  )
}

export function useTick(ms: number) {
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), ms)
    return () => clearInterval(id)
  }, [ms])
  return tick
}

export function Widget({
  children,
  className,
  style,
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
}) {
  return (
    <section
      style={{ contain: 'layout paint style', ...style }}
      className={cn(
        'tc-widget-enter @container relative h-full min-w-0 overflow-hidden rounded-[20px] border border-white/[0.08] bg-[#10131b]/95 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.05),0_12px_32px_rgba(0,0,0,0.35)] transition-[border-color,box-shadow] duration-200 hover:border-white/[0.14]',
        className,
      )}
    >
      {children}
    </section>
  )
}

export function WidgetHeader({
  icon,
  label,
  title,
  right,
  dot,
}: {
  icon: ReactNode
  label: string
  title: ReactNode
  right?: ReactNode
  dot?: boolean
}) {
  return (
    <header className="flex items-center gap-3 min-w-0">
      <div
        aria-hidden="true"
        className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.04] text-white/75 [&_svg]:size-[18px]"
      >
        {icon}
      </div>
      <div className="min-w-0 flex-1">
        {label && (
          <div className="flex items-center gap-1.5 truncate text-[11px] font-semibold uppercase leading-none tracking-[0.14em] text-white/45">
            {dot && <span aria-hidden="true" className="size-[6px] shrink-0 rounded-full bg-[var(--tc-accent,#46d4bb)]" />}
            <span className="truncate">{label}</span>
          </div>
        )}
        <div className={cn('truncate text-[clamp(16px,1.8cqw,21px)] font-bold leading-tight tracking-[-0.015em] text-white/95', label && 'mt-1')}>
          {title}
        </div>
      </div>
      {right}
    </header>
  )
}

export function RoundButton({
  children,
  onClick,
  className,
  label,
}: {
  children: ReactNode
  onClick?: () => void
  className?: string
  label: string
}) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/[0.08] bg-white/[0.05] text-white/70 transition-[background-color,border-color,color,transform] duration-150 hover:border-white/15 hover:bg-white/[0.1] hover:text-white active:scale-[0.96] [&_svg]:size-[18px]',
        className,
      )}
    >
      {children}
    </button>
  )
}

type Ripple = { id: number; x: number; y: number }

export function Pressable({
  children,
  className,
  style,
  onPress,
  label,
  ...rest
}: {
  children: ReactNode
  className?: string
  style?: CSSProperties
  onPress?: () => void
  label?: string
  'aria-pressed'?: boolean
}) {
  const [ripples, setRipples] = useState<Ripple[]>([])
  const idRef = useRef(0)

  const onDown = (e: PointerEvent<HTMLButtonElement>) => {
    const el = e.currentTarget
    const rect = el.getBoundingClientRect()
    const scale = rect.width / el.offsetWidth || 1
    const id = ++idRef.current
    const x = (e.clientX - rect.left) / scale
    const y = (e.clientY - rect.top) / scale
    setRipples((r) => [...r, { id, x, y }])
    setTimeout(() => setRipples((r) => r.filter((i) => i.id !== id)), 650)
  }

  return (
    <button
      type="button"
      aria-label={label}
      {...rest}
      onPointerDown={onDown}
      onClick={onPress}
      style={style}
      className={cn('relative overflow-hidden text-left transition-transform duration-150 active:scale-[0.97]', className)}
    >
      {children}
      {ripples.map((r) => (
        <span
          key={r.id}
          className="pointer-events-none absolute size-[220px] rounded-full bg-white/30"
          style={{
            left: r.x,
            top: r.y,
            animation: 'tc-ripple 650ms ease-out forwards',
          }}
        />
      ))}
    </button>
  )
}

export function Bars({
  count,
  color,
  height,
  seed = 1,
  active = true,
  interval = 140,
  className,
}: {
  count: number
  color: string
  height: number
  seed?: number
  active?: boolean
  interval?: number
  className?: string
}) {
  const tick = useTick(interval)
  return (
    <div
      className={cn('grid items-end', className)}
      style={{ height, gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: count }).map((_, i) => {
        const wave = Math.abs(Math.sin(i * 0.7 + tick * 0.55 * seed) * Math.cos(i * 0.31 + tick * 0.21))
        const h = active ? 0.18 + wave * 0.82 : 0.12
        return (
          <span
            key={i}
            className="w-full max-w-[5px] justify-self-center rounded-[2px] transition-[height] duration-150"
            style={{ height: `${Math.round(h * 1000) / 10}%`, background: color }}
          />
        )
      })}
    </div>
  )
}

export function formatTime(total: number) {
  const m = Math.floor(total / 60)
  const s = Math.floor(total % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}

/**
 * Tide loader adapted from MetalForge (https://metalforge.xyz).
 */
export function TideLoader({
  size = 64,
  color = '#46d4bb',
  className,
}: {
  size?: number
  color?: string
  className?: string
}) {
  const scale = size / 56
  return (
    <div
      role="status"
      aria-label="Loading"
      className={cn('relative inline-flex shrink-0 items-center justify-center', className)}
      style={{ width: size, height: size }}
    >
      <div
        className="relative overflow-hidden rounded-full border border-white/25"
        style={{ width: 34 * scale, height: 34 * scale }}
      >
        <div
          style={{
            position: 'absolute',
            left: -30 * scale,
            top: 16.359 * scale,
            width: 94 * scale,
            height: 94 * scale,
            borderRadius: '42%',
            background: color,
            opacity: 0.3,
            animation: 'tc-spin-rev 3.07s linear infinite',
          }}
        />
        <div
          style={{
            position: 'absolute',
            left: -30 * scale,
            top: 17.625 * scale,
            width: 94 * scale,
            height: 94 * scale,
            borderRadius: '38%',
            background: color,
            opacity: 0.85,
            animation: 'tc-spin 4s linear infinite',
          }}
        />
      </div>
    </div>
  )
}
