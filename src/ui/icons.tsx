import type { ReactNode } from 'react'

/** The one icon set for every screen: 24px grid, 1.8 stroke, round caps, drawn in currentColor. */
function Icon({ children, size = 20, className }: { children: ReactNode; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {children}
    </svg>
  )
}
type P = { size?: number; className?: string }

export const HomeIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 11.5 12 4l8 7.5" />
    <path d="M6 10v9h12v-9" />
    <path d="M10 19v-5h4v5" />
  </Icon>
)
export const SettingsIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 7h9M17 7h3M4 17h3M11 17h9" />
    <circle cx="15" cy="7" r="2" />
    <circle cx="9" cy="17" r="2" />
  </Icon>
)
export const FullscreenIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
  </Icon>
)
export const ExitFullscreenIcon = (p: P) => (
  <Icon {...p}>
    <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
  </Icon>
)
export const SoundOnIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 10v4h3.5L12 18V6L7.5 10H4Z" />
    <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
  </Icon>
)
export const SoundOffIcon = (p: P) => (
  <Icon {...p}>
    <path d="M4 10v4h3.5L12 18V6L7.5 10H4Z" />
    <path d="m16 9.5 5 5M21 9.5l-5 5" />
  </Icon>
)
export const ChevronIcon = ({ open, ...p }: P & { open: boolean }) => (
  <Icon {...p} className={`transition-transform duration-200 ${open ? 'rotate-180' : ''} ${p.className ?? ''}`}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
)
export const ShieldIcon = (p: P) => (
  <Icon {...p}>
    <path d="M12 3 5 6v5c0 4.4 2.8 8.3 7 10 4.2-1.7 7-5.6 7-10V6l-7-3Z" />
    <path d="m9.2 12 2 2 3.6-4" />
  </Icon>
)
export const CheckIcon = (p: P) => (
  <Icon {...p}>
    <path d="m5 12.5 4.5 4.5L19 7" />
  </Icon>
)
export const LockIcon = (p: P) => (
  <Icon {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 8 0v3" />
  </Icon>
)
export const UnlockIcon = (p: P) => (
  <Icon {...p}>
    <rect x="5" y="11" width="14" height="9" rx="2" />
    <path d="M8 11V8a4 4 0 0 1 7.5-2" />
  </Icon>
)
export const TargetIcon = (p: P) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8" />
    <circle cx="12" cy="12" r="3.5" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
  </Icon>
)
export const GunIcon = (p: P) => (
  <Icon {...p}>
    <path d="M3 9h13l2 2h3v3h-6l-1 4h-3l.5-4H8l-1 3H4l1-4V9" />
  </Icon>
)
export const NewsIcon = (p: P) => (
  <Icon {...p}>
    <path d="M5 4h11v16H7a2 2 0 0 1-2-2V4Z" />
    <path d="M16 8h3v10a2 2 0 0 1-2 2M8 8h5M8 12h5M8 16h3" />
  </Icon>
)
export const PlayIcon = (p: P) => (
  <Icon {...p}>
    <path d="M7 4.5v15l12-7.5-12-7.5Z" fill="currentColor" />
  </Icon>
)
export const CloseIcon = (p: P) => (
  <Icon {...p}>
    <path d="m6 6 12 12M18 6 6 18" />
  </Icon>
)
