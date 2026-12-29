import type { CSSProperties, ReactNode } from 'react'

export type IconName =
  | 'home'
  | 'library'
  | 'user'
  | 'plus'
  | 'upload'
  | 'chevronRight'
  | 'chevronLeft'
  | 'chevronDown'
  | 'star'
  | 'starFill'
  | 'close'
  | 'trash'
  | 'check'
  | 'clock'
  | 'bolt'
  | 'book'
  | 'chart'
  | 'search'
  | 'logout'
  | 'phone'
  | 'wechat'
  | 'sparkles'
  | 'file'
  | 'refresh'
  | 'alert'
  | 'arrowRight'
  | 'flame'
  | 'target'
  | 'users'
  | 'list'
  | 'shuffle'
  | 'repeat'
  | 'exam'
  | 'eye'
  | 'edit'
  | 'trophy'
  | 'heart'
  | 'pin'
  | 'copy'
  | 'mail'
  | 'lock'
  | 'folder'
  | 'download'
  | 'palette'
  | 'settings'

const PATHS: Record<IconName, ReactNode> = {
  folder: (
    <>
      <path d="M3.2 7.4A2.2 2.2 0 0 1 5.4 5.2h3.7l2 2.2h7.5a2.2 2.2 0 0 1 2.2 2.2v7A2.2 2.2 0 0 1 18.6 19H5.4a2.2 2.2 0 0 1-2.2-2.2V7.4Z" />
    </>
  ),
  download: (
    <>
      <path d="M12 3.8v11.4m-4.2-4.4L12 15.2l4.2-4.4" />
      <path d="M4.4 16.8v1.6a2 2 0 0 0 2 2h11.2a2 2 0 0 0 2-2v-1.6" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3.2a8.8 8.8 0 1 0 0 17.6c1.4 0 2.3-1 2.3-2.2 0-.8-.4-1.4-.4-2 0-1 .8-1.6 1.8-1.6h1.4a3.7 3.7 0 0 0 3.7-3.7c0-4.5-4-8.1-8.8-8.1Z" />
      <circle cx="7.6" cy="11.4" r="1" />
      <circle cx="10.4" cy="7.8" r="1" />
      <circle cx="14.6" cy="8.2" r="1" />
      <circle cx="16.9" cy="11.8" r="1" />
    </>
  ),
  settings: (
    <>
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  heart: (
    <>
      <path d="M12 20.3s-7.2-4.5-7.2-9.5A4.3 4.3 0 0 1 12 7.7a4.3 4.3 0 0 1 7.2 3.1c0 5-7.2 9.5-7.2 9.5Z" />
    </>
  ),
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="3" />
      <path d="M4.5 8.2 12 13.6l7.5-5.4" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="9.5" rx="2.6" />
      <path d="M8 10.5V7.8a4 4 0 0 1 8 0v2.7" />
    </>
  ),
  copy: (
    <>
      <rect x="9" y="9" width="11" height="11" rx="2.4" />
      <path d="M5 15V6.2A2.2 2.2 0 0 1 7.2 4H15" />
    </>
  ),
  pin: (
    <>
      <path d="M9 3.5h6l-1 5 3 3v2H7v-2l3-3-1-5Z" />
      <path d="M12 13.5V20" />
    </>
  ),
  home: (
    <>
      <path d="M3.5 10.6 12 3.5l8.5 7.1" />
      <path d="M5.5 9.2V19a1.5 1.5 0 0 0 1.5 1.5h3.2v-5.3h3.6v5.3H17a1.5 1.5 0 0 0 1.5-1.5V9.2" />
    </>
  ),
  library: (
    <>
      <rect x="4" y="4" width="4" height="16" rx="1.2" />
      <rect x="10" y="4" width="4" height="16" rx="1.2" />
      <path d="m16.6 5.3 3.2 14.4" />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.2 20c.5-3.9 3.8-6.3 7.8-6.3s7.3 2.4 7.8 6.3" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  upload: (
    <>
      <path d="M12 15.5V4.5m-4.2 4.2L12 4.5l4.2 4.2" />
      <path d="M4.5 16.5v2A2 2 0 0 0 6.5 20.5h11a2 2 0 0 0 2-2v-2" />
    </>
  ),
  chevronRight: <path d="m9 5.5 6.5 6.5L9 18.5" />,
  chevronLeft: <path d="M15 5.5 8.5 12 15 18.5" />,
  chevronDown: <path d="m5.5 9 6.5 6.5L18.5 9" />,
  star: (
    <path d="M12 3.4l2.66 5.4 5.96.87-4.31 4.2 1.02 5.93L12 17.03 6.67 19.8l1.02-5.93-4.31-4.2 5.96-.87z" />
  ),
  starFill: (
    <path
      d="M12 3.4l2.66 5.4 5.96.87-4.31 4.2 1.02 5.93L12 17.03 6.67 19.8l1.02-5.93-4.31-4.2 5.96-.87z"
      fill="currentColor"
      stroke="none"
    />
  ),
  close: <path d="M6 6l12 12M18 6 6 18" />,
  trash: (
    <>
      <path d="M4 7h16M9.5 7V5.2a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7" />
      <path d="m6.2 7 .9 12a2 2 0 0 0 2 1.8h5.8a2 2 0 0 0 2-1.8l.9-12" />
      <path d="M10 11v6M14 11v6" />
    </>
  ),
  check: <path d="m5 12.5 4.5 4.5L19 6.8" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.2V12l3.2 2" />
    </>
  ),
  bolt: <path d="M13.2 2.8 4.6 13.6h6.1l-.9 7.6 8.6-10.8h-6.1z" />,
  book: (
    <>
      <path d="M2.8 5.6C5.2 4.2 8 4.2 12 6c4-1.8 6.8-1.8 9.2-.4V19c-2.4-1.4-5.2-1.4-9.2.4-4-1.8-6.8-1.8-9.2-.4z" />
      <path d="M12 6v13.4" />
    </>
  ),
  chart: (
    <>
      <path d="M4 20h16" />
      <path d="M7 20v-6M12 20V6M17 20v-9" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.8" />
      <path d="m20 20-4.2-4.2" />
    </>
  ),
  logout: (
    <>
      <path d="M10 4.5H6.5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H10" />
      <path d="m15.5 16 4-4-4-4M19.5 12H9.5" />
    </>
  ),
  phone: (
    <>
      <rect x="7" y="2.6" width="10" height="18.8" rx="2.4" />
      <path d="M11 18.4h2" />
    </>
  ),
  wechat: (
    <>
      <path d="M9.6 4.4c-3.8 0-6.9 2.5-6.9 5.7 0 1.8 1 3.4 2.6 4.5l-.6 2.2 2.5-1.3c.7.2 1.5.3 2.3.3" />
      <path d="M21.3 14.2c0-2.8-2.6-5-5.8-5s-5.8 2.2-5.8 5 2.6 5 5.8 5c.6 0 1.2-.1 1.8-.2l2.1 1.1-.5-1.8c1.5-.9 2.4-2.4 2.4-4.1z" />
    </>
  ),
  sparkles: (
    <>
      <path d="M11 3.5 12.7 8l4.5 1.7-4.5 1.7L11 15.9l-1.7-4.5L4.8 9.7 9.3 8z" />
      <path d="m18.5 14.5.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9z" />
    </>
  ),
  file: (
    <>
      <path d="M14 3.2H7.5a2 2 0 0 0-2 2v13.6a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2V7.7z" />
      <path d="M14 3.2v4.5h4.5" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.6 11.2A7.8 7.8 0 0 0 5.1 8.3M4.4 4.2v4.1h4.1" />
      <path d="M4.4 12.8a7.8 7.8 0 0 0 14.5 2.9M19.6 19.8v-4.1h-4.1" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <path d="M12 7.6v5.2M12 16.3h.01" />
    </>
  ),
  arrowRight: <path d="M5 12h14m-5.2-5.2L19 12l-5.2 5.2" />,
  flame: (
    <path d="M12.2 2.8c.7 3 4.8 4.9 4.8 9.7a5 5 0 0 1-10 0c0-2 .9-3.1 1.9-4.1.1 1.8.9 2.8 1.9 3.1 0-3.6.2-5.7 1.4-8.7z" />
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <circle cx="12" cy="12" r="4.8" />
      <circle cx="12" cy="12" r="1" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8.2" r="3.4" />
      <path d="M2.6 19.6c.4-3.3 3-5.4 6.4-5.4s6 2.1 6.4 5.4" />
      <path d="M15.8 5.2a3.4 3.4 0 0 1 0 6.4M17.6 14.6c2.1.7 3.5 2.5 3.8 5" />
    </>
  ),
  list: (
    <>
      <path d="M8.5 6.5h11M8.5 12h11M8.5 17.5h11" />
      <path d="M4.6 6.5h.01M4.6 12h.01M4.6 17.5h.01" />
    </>
  ),
  shuffle: (
    <>
      <path d="M3.5 7h3.2c4.8 0 6 10 10.8 10h3" />
      <path d="M3.5 17h3.2c1.6 0 2.8-1.1 3.8-2.6M14.4 9.6c1-1.5 2-2.6 3.6-2.6h2.5" />
      <path d="m18 3.5 2.5 2.5L18 8.5M18 14.5l2.5 2.5L18 19.5" />
    </>
  ),
  repeat: (
    <>
      <path d="M4 12a8 8 0 0 1 13.7-5.6L20 8.6" />
      <path d="M20 4v4.6h-4.6" />
      <path d="M20 12a8 8 0 0 1-13.7 5.6L4 15.4" />
      <path d="M4 20v-4.6h4.6" />
    </>
  ),
  exam: (
    <>
      <rect x="5" y="3.5" width="14" height="17" rx="2.2" />
      <path d="M9 8.5h6M9 12.5h6M9 16.5h3.5" />
    </>
  ),
  eye: (
    <>
      <path d="M2.6 12S6 5.8 12 5.8 21.4 12 21.4 12 18 18.2 12 18.2 2.6 12 2.6 12z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20h4.2L19 9.2a2.1 2.1 0 0 0 0-3L17.8 5a2.1 2.1 0 0 0-3 0L4 15.8V20z" />
      <path d="m13 6.4 4.6 4.6" />
    </>
  ),
  trophy: (
    <>
      <path d="M8 4h8v5.2a4 4 0 0 1-8 0V4z" />
      <path d="M8 5.2H5.2a2.6 2.6 0 0 0 2.8 4" />
      <path d="M16 5.2h2.8a2.6 2.6 0 0 1-2.8 4" />
      <path d="M12 13.2V17" />
      <path d="M8.6 20.2h6.8" />
      <path d="M9.6 17h4.8l.6 3.2H9z" />
    </>
  ),
}

interface IconProps {
  name: IconName
  size?: number
  color?: string
  strokeWidth?: number
  style?: CSSProperties
  className?: string
}

export function Icon({ name, size = 22, color, strokeWidth = 1.8, style, className }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color ?? 'currentColor'}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      style={style}
      className={className}
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  )
}
