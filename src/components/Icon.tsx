import type { CSSProperties, ReactNode } from 'react';

/**
 * 통일된 얇은 선형 SVG 아이콘 (색은 currentColor → --ink #554B45)
 * 이모지 대신 모든 UI에서 사용한다.
 */

export type IconName =
  | 'home' | 'settings' | 'help' | 'coin' | 'star' | 'sun' | 'shop' | 'book' | 'sparkle' | 'lock' | 'check'
  | 'close' | 'arrowLeft' | 'arrowRight' | 'undo' | 'redo' | 'refresh' | 'rotate' | 'trash' | 'download' | 'upload'
  | 'music' | 'bell' | 'soundOff' | 'leaf' | 'palette' | 'pencil' | 'heart' | 'clock' | 'bread' | 'flower' | 'chair'
  | 'gift' | 'theme' | 'plus' | 'minus' | 'map' | 'tap' | 'info' | 'warn' | 'celebrate' | 'dice' | 'cake' | 'cookie'
  | 'user' | 'play' | 'eye' | 'sprout' | 'timer' | 'search' | 'flame' | 'paw' | 'hanger' | 'hotel' | 'drop'
  | 'strawberry' | 'blueberry' | 'candle' | 'chocochip' | 'toast' | 'pot' | 'stars' | 'chef' | 'move' | 'mirror'
  | 'brush' | 'frame' | 'telescope' | 'moon' | 'jar' | 'menu' | 'notebook' | 'caretDown' | 'snowflake' | 'cloud'
  | 'key' | 'footprint' | 'mail';

const ICONS: Record<IconName, ReactNode> = {
  home: <><path d="M4 11.5L12 4.5l8 7" /><path d="M6 10v9.5h12V10" /><path d="M10 19.5v-5h4v5" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2.3M12 18.2v2.3M3.5 12h2.3M18.2 12h2.3M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18" /></>,
  help: <><circle cx="12" cy="12" r="8.5" /><path d="M9.6 9.6a2.5 2.5 0 1 1 3.8 2.1c-.9.6-1.4 1.1-1.4 2.1" /><circle cx="12" cy="16.8" r="0.6" fill="currentColor" stroke="none" /></>,
  coin: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="4.2" /><path d="M12 9.2v5.6" /></>,
  star: <path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.7L12 16.8l-5.1 2.7 1-5.7-4.1-4 5.7-.8z" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4L18 18M18 6l-1.6 1.6M7.6 16.4L6 18" /></>,
  shop: <><path d="M5.5 8.5h13l-1.1 11H6.6z" /><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" /></>,
  book: <><path d="M5 5.5c2.4-.8 4.7-.7 7 .6 2.3-1.3 4.6-1.4 7-.6v13c-2.4-.8-4.7-.7-7 .6-2.3-1.3-4.6-1.4-7-.6z" /><path d="M12 6.1v13" /></>,
  sparkle: <><path d="M12 3.5l1.7 5.3 5.3 1.7-5.3 1.7L12 17.5l-1.7-5.3L5 10.5l5.3-1.7z" /><path d="M18.5 16.5v3M17 18h3" /></>,
  lock: <><rect x="5.5" y="10.5" width="13" height="9.5" rx="2.5" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /><path d="M12 14v2.5" /></>,
  check: <path d="M5 12.6l4.5 4.5L19 7.4" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  arrowLeft: <><path d="M19 12H5" /><path d="M11 6l-6 6 6 6" /></>,
  arrowRight: <><path d="M5 12h14" /><path d="M13 6l6 6-6 6" /></>,
  undo: <><path d="M9 6L4.5 10.5 9 15" /><path d="M5 10.5h8.5a4.5 4.5 0 0 1 0 9H10" /></>,
  redo: <><path d="M15 6l4.5 4.5L15 15" /><path d="M19 10.5h-8.5a4.5 4.5 0 0 0 0 9H14" /></>,
  refresh: <><path d="M19 12a7 7 0 1 1-2.1-5" /><path d="M19 4.5V9h-4.5" /></>,
  rotate: <><path d="M12 4.5a7.5 7.5 0 1 1-7.3 5.8" /><path d="M4.7 5.5v4.8h4.8" /></>,
  trash: <><path d="M5 7h14" /><path d="M9.5 7V5h5v2" /><path d="M7 7l.8 12h8.4L17 7" /><path d="M10 10.5v5M14 10.5v5" /></>,
  download: <><path d="M12 4v10" /><path d="M8 10.5l4 4 4-4" /><path d="M5 19.5h14" /></>,
  upload: <><path d="M12 16V5.5" /><path d="M8 9l4-4 4 4" /><path d="M5 19.5h14" /></>,
  music: <><path d="M9 17.5V6.5l9-2v11" /><circle cx="7" cy="17.5" r="2" /><circle cx="16" cy="15.5" r="2" /></>,
  bell: <><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 2H5z" /><path d="M10 19.5a2 2 0 0 0 4 0" /></>,
  soundOff: <><path d="M4 9.5h3l4-3.5v12l-4-3.5H4z" /><path d="M15 9.5l5 5M20 9.5l-5 5" /></>,
  leaf: <><path d="M5 19c0-8 5-12 14-14-1 9-5 14-12 14z" /><path d="M5 19c3-5 6-7 10-9" /></>,
  palette: <><path d="M12 4a8 8 0 1 0 0 16c1.4 0 2-.9 2-1.9 0-1.5-1.2-1.8-1.2-2.8 0-.8.7-1.3 1.6-1.3H16a4.5 4.5 0 0 0 4-4.5C20 6.5 16.4 4 12 4z" /><circle cx="8.5" cy="10" r="0.8" fill="currentColor" stroke="none" /><circle cx="11.5" cy="7.5" r="0.8" fill="currentColor" stroke="none" /><circle cx="15.5" cy="8.5" r="0.8" fill="currentColor" stroke="none" /></>,
  pencil: <><path d="M5 19l1-4L16.5 4.5l3 3L9 18z" /><path d="M14 7l3 3" /></>,
  heart: <path d="M12 19.5S5 15 5 9.8A3.9 3.9 0 0 1 12 7.7a3.9 3.9 0 0 1 7 2.1c0 5.2-7 9.7-7 9.7z" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
  bread: <><path d="M5 15.5c0-4.5 2.7-8 7-8s7 3.5 7 8c0 1.4-1 2.5-2.5 2.5h-9C6 18 5 17 5 15.5z" /><path d="M9 8.5l1.2 3M13 7.5l1 3.2" /></>,
  flower: <><circle cx="12" cy="10" r="2.2" /><path d="M12 4.2c1.7 0 2.8 1.4 2.4 3 1.5-.8 3.2.2 3.4 1.9.2 1.6-1.1 2.8-2.6 2.8 1.3.9 1.5 2.7.4 3.8-1.1 1.1-2.8.7-3.6 1.5-.8-.8-2.5-.4-3.6-1.5-1.1-1.1-.9-2.9.4-3.8-1.5 0-2.8-1.2-2.6-2.8.2-1.7 1.9-2.7 3.4-1.9-.4-1.6.7-3 2.4-3z" /><path d="M12 16.5V20.5" /></>,
  chair: <><path d="M7 4.5v9h10v-9" /><path d="M7 13.5l-1 6M17 13.5l1 6" /><path d="M7 10.5h10" /><path d="M4.5 13.5h15" /></>,
  gift: <><rect x="4.5" y="9.5" width="15" height="10" rx="1.5" /><path d="M4.5 9.5h15M12 9.5v10" /><path d="M12 9.5c-1-3-4.4-3.5-5-1.5-.4 1.6 2 2 5 1.5zM12 9.5c1-3 4.4-3.5 5-1.5.4 1.6-2 2-5 1.5z" /></>,
  theme: <><rect x="4" y="6" width="12" height="5" rx="1" /><path d="M16 8.5h3.5v4.5h-8.5V16" /><rect x="9.5" y="16" width="3" height="4.5" rx="1" /></>,
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  minus: <path d="M5.5 12h13" />,
  map: <><path d="M4 6.5l5-2 6 2 5-2v13l-5 2-6-2-5 2z" /><path d="M9 4.5v13M15 6.5v13" /></>,
  tap: <><path d="M9 11V5.5a1.8 1.8 0 0 1 3.6 0V11" /><path d="M12.6 11V9.5a1.7 1.7 0 0 1 3.4 0V11" /><path d="M16 11v-1a1.7 1.7 0 0 1 3.4 0v4.5c0 3-2.2 5.5-5.4 5.5H12c-2 0-3.4-1-4.6-2.7L5 13.5c-.7-1 .1-2.3 1.3-2.3.7 0 1.2.3 1.7 1l1 1.5" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5" /><circle cx="12" cy="8" r="0.7" fill="currentColor" stroke="none" /></>,
  warn: <><path d="M12 4.5l8.5 15h-17z" /><path d="M12 10v4" /><circle cx="12" cy="16.5" r="0.7" fill="currentColor" stroke="none" /></>,
  celebrate: <><path d="M4.5 19.5l4-11 7 7z" /><path d="M14 5v2.5M18.5 8.5l-2 1.5M19.5 13.5h-2.5M15 4l-1 2M10 3.5l.5 2" /></>,
  dice: <><rect x="5" y="5" width="14" height="14" rx="3" /><circle cx="9" cy="9" r="0.9" fill="currentColor" stroke="none" /><circle cx="15" cy="15" r="0.9" fill="currentColor" stroke="none" /><circle cx="15" cy="9" r="0.9" fill="currentColor" stroke="none" /><circle cx="9" cy="15" r="0.9" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="0.9" fill="currentColor" stroke="none" /></>,
  cake: <><path d="M5 19.5V11c0-1 .8-1.8 1.8-1.8h10.4c1 0 1.8.8 1.8 1.8v8.5z" /><path d="M5 14.5c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 5 0" /><path d="M12 9V6.8" /><path d="M12 4.2c.7.9.7 1.7 0 2.2-.7-.5-.7-1.3 0-2.2z" /></>,
  cookie: <><circle cx="12" cy="12" r="7.5" /><circle cx="9.5" cy="10" r="0.9" fill="currentColor" stroke="none" /><circle cx="14" cy="9.5" r="0.9" fill="currentColor" stroke="none" /><circle cx="10.5" cy="14.5" r="0.9" fill="currentColor" stroke="none" /><circle cx="14.5" cy="14" r="0.9" fill="currentColor" stroke="none" /></>,
  user: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c.8-3.4 3.5-5.2 7-5.2s6.2 1.8 7 5.2" /></>,
  play: <path d="M8 5.5l10 6.5-10 6.5z" />,
  eye: <><path d="M3.5 12S7 6.5 12 6.5 20.5 12 20.5 12 17 17.5 12 17.5 3.5 12 3.5 12z" /><circle cx="12" cy="12" r="2.6" /></>,
  sprout: <><path d="M12 20v-8" /><path d="M12 12C12 8 9 6 5 6c0 4 3 6 7 6z" /><path d="M12 13c0-3 2.5-4.8 6-4.8 0 3.2-2.5 4.8-6 4.8z" /></>,
  timer: <><circle cx="12" cy="13" r="7" /><path d="M12 9.5V13l2.5 1.5" /><path d="M9.5 3.5h5M12 3.5V6" /></>,
  search: <><circle cx="11" cy="11" r="6" /><path d="M15.5 15.5L20 20" /></>,
  flame: <path d="M12 20c3.3 0 5.5-2.2 5.5-5.2 0-2.6-1.8-4-2.6-6.1-.4 1.2-1 2-2 2.6.2-2.4-.8-5.3-2.6-7.1-.4 3-2 4.4-3.1 6.3-.8 1.4-1.2 2.6-1.2 4.3C6.5 17.8 8.7 20 12 20z" />,
  paw: <><circle cx="7" cy="10" r="2" /><circle cx="12" cy="7.5" r="2" /><circle cx="17" cy="10" r="2" /><path d="M7.5 15.5c0-2 2-3.5 4.5-3.5s4.5 1.5 4.5 3.5c0 1.8-1.6 3-3.5 3-.6 0-.9.3-1 .8-.1-.5-.4-.8-1-.8-1.9 0-3.5-1.2-3.5-3z" /></>,
  hanger: <><path d="M12 5.5a1.8 1.8 0 1 1 1.8 1.8L12 9" /><path d="M12 9l-7.5 6.5h15z" /></>,
  hotel: <><path d="M4.5 19.5V6l7-2v15.5" /><path d="M11.5 10H18c1 0 1.5.6 1.5 1.5v8" /><path d="M7 8h1.5M7 11.5h1.5M7 15h1.5M14.5 13.5h3" /></>,
  drop: <path d="M12 4c3 4 5 6.5 5 9.2a5 5 0 0 1-10 0C7 10.5 9 8 12 4z" />,
  strawberry: <><path d="M12 20c-4-1.5-6-4.8-6-8 0-2 1.5-3.5 3.5-3.5.9 0 1.8.4 2.5 1 .7-.6 1.6-1 2.5-1C16.5 8.5 18 10 18 12c0 3.2-2 6.5-6 8z" /><path d="M9.5 8.2L12 6l2.5 2.2M12 6V4" /><path d="M10 11.5v.5M14 11.5v.5M12 14.5v.5" /></>,
  blueberry: <><circle cx="12" cy="8.5" r="3" /><circle cx="8" cy="14.5" r="3" /><circle cx="16" cy="14.5" r="3" /><path d="M11 6.5l1 1 1-1M7 12.5l1 1 1-1M15 12.5l1 1 1-1" /></>,
  candle: <><rect x="9.5" y="10" width="5" height="10" rx="1.5" /><path d="M12 10V7.5" /><path d="M12 3.5c1.2 1.4 1.2 2.8 0 3.7-1.2-.9-1.2-2.3 0-3.7z" /><path d="M9.5 13l5-1.5" /></>,
  chocochip: <><path d="M6.5 8.5l8-2 3 4-2 8-8 1.5-2.5-4z" /><path d="M8 10l4 4M13 9.5l-2 5" /></>,
  toast: <><path d="M6 10.5c-1.3-.7-1.8-2.3-1-3.6.8-1.2 2.3-1.4 3.5-.8C9.5 4.5 11 3.8 12 3.8s2.5.7 3.5 2.3c1.2-.6 2.7-.4 3.5.8.8 1.3.3 2.9-1 3.6v8H6z" /><path d="M8.5 11.5v5M15.5 11.5v5" /></>,
  pot: <><path d="M6.5 11h11l-1.2 8.5H7.7z" /><path d="M5 11h14" /><path d="M12 11V7.5" /><path d="M12 8c-2.2 0-3.8-1.2-4-3.5 2.3 0 4 1.3 4 3.5zM12 8c2.2 0 3.8-1.2 4-3.5-2.3 0-4 1.3-4 3.5z" /></>,
  stars: <><path d="M9 4l1.3 2.8L13.3 8 10.3 9.2 9 12 7.7 9.2 4.7 8l3-1.2z" /><path d="M16.5 12l.9 2 2 .8-2 .8-.9 2-.9-2-2-.8 2-.8z" /><path d="M10.5 15.5l.7 1.5 1.5.6-1.5.6-.7 1.5-.7-1.5-1.5-.6 1.5-.6z" /></>,
  move: <><path d="M4 11.5L12 4.5l8 7" /><path d="M6 10v4.5" /><path d="M18 10v4.5" /><path d="M12 12.5v7" /><path d="M9.3 16.8L12 19.5l2.7-2.7" /></>,
  chef: <><path d="M7 13.5c-1.8-.6-3-2.2-3-4 0-2.3 2-4 4.3-4 .5 0 1 .1 1.4.3C10.7 4.7 12.2 4 14 4c3 0 5.5 2.2 5.5 5 0 .6-.1 1.2-.3 1.7 1.2.8 1.8 2 1.8 3.3 0 2.2-1.8 3.8-4 3.5" /><path d="M7 13.5V19h10v-5.5" /><path d="M7 16h10" /></>,
  mirror: <><ellipse cx="12" cy="9.5" rx="5.2" ry="6.2" /><path d="M9.5 7.5l4.5 4" /><path d="M12 15.7V20M9 20h6" /></>,
  brush: <><path d="M14.5 4.5l5 5-8.2 8.2-5-5z" /><path d="M6.3 12.7c-1.5.4-2.3 1.7-2.3 3.3 0 .8-.2 1.4-.8 1.9 1.9.6 4 .3 5.3-1 .9-.9 1-2 1-2.7z" /></>,
  menu: <><path d="M5 7.5h14M5 12h14M5 16.5h14" /></>,
  notebook: <><rect x="6" y="4" width="12" height="16" rx="2" /><path d="M9.5 4v16" /><path d="M12.5 9h3M12.5 12.5h3" /></>,
  caretDown: <path d="M6 9.5l6 6 6-6" />,
  snowflake: <><path d="M12 3.5v17M4.6 7.8l14.8 8.4M19.4 7.8L4.6 16.2" /><path d="M12 6.5l-2 1.6M12 6.5l2 1.6M12 17.5l-2-1.6M12 17.5l2-1.6" /></>,
  frame: <><rect x="3.5" y="4.5" width="17" height="15" rx="1.8" /><rect x="7" y="8" width="10" height="8" rx="0.8" /><path d="M8.2 14.2l2.8-2.8 1.8 1.8 1.4-1.4 1.6 1.6" /></>,
  telescope: <><path d="M4.5 13.5l9.5-7.5 2.4 3.2-9.5 7.5z" /><path d="M14.5 9.2l3.5-2.6 1.6 2.2-3.4 2.7" /><path d="M9.3 14.3l1.6 5.2M12.5 11.8l3.2 3.6" /><circle cx="6.6" cy="16.2" r="1.6" /></>,
  moon: <path d="M19.5 14.8A8 8 0 0 1 9.2 4.5a8 8 0 1 0 10.3 10.3z" />,
  cloud: <path d="M7.5 18.5h9.6a3.9 3.9 0 0 0 .6-7.8A5.6 5.6 0 0 0 6.9 9.2a4.7 4.7 0 0 0 .6 9.3z" />,
  key: <><circle cx="7.6" cy="15.8" r="3.4" /><path d="M10 13.2L19.5 3.7" /><path d="M15.2 8l2.4 2.4M17.8 5.4l2.2 2.2" /></>,
  footprint: <><ellipse cx="8.6" cy="8.6" rx="2.6" ry="4" /><path d="M6.3 14.2c1.3.9 3.4.9 4.7 0" /><ellipse cx="15.6" cy="12.4" rx="2.4" ry="3.6" /><path d="M13.5 17.4c1.2.8 3 .8 4.2 0" /></>,
  mail: <><rect x="3.5" y="6" width="17" height="12" rx="2" /><path d="M4.5 7.6L12 13l7.5-5.4" /></>,
  jar: <><path d="M9 3.5h6v2.5H9z" /><path d="M7.5 6h9c1.4 1.6 2.3 3.7 2.3 6.5 0 4-2.6 7.5-6.8 7.5s-6.8-3.5-6.8-7.5C5.2 9.7 6.1 7.6 7.5 6z" /><path d="M9.5 13.5l1.4 1.4 3.2-3.2" /></>,
};

export function Icon({
  name,
  size = 18,
  strokeWidth = 1.6,
  className = '',
  style,
  title,
}: {
  name: IconName;
  size?: number | string;
  strokeWidth?: number;
  className?: string;
  style?: CSSProperties;
  title?: string;
}) {
  return (
    <svg
      className={`icon ${className}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      style={style}
    >
      {title && <title>{title}</title>}
      {ICONS[name]}
    </svg>
  );
}

// ── 데이터 → 아이콘 이름 매핑 ─────────────────────────────────
export function jobIcon(jobId: string): IconName {
  switch (jobId) {
    case 'baker': return 'bread';
    case 'florist': return 'flower';
    case 'vet': return 'paw';
    case 'fashion': return 'hanger';
    case 'farmer': return 'sprout';
    case 'artist': return 'palette';
    case 'composer': return 'music';
    case 'stargazer': return 'telescope';
    case 'firefighter': return 'flame';
    case 'teacher': return 'book';
    case 'hotelier': return 'hotel';
    default: return 'home';
  }
}

export function engineIcon(engine: string): IconName {
  switch (engine) {
    case 'A': return 'palette';
    case 'B': return 'timer';
    case 'C': return 'search';
    case 'D': return 'music';
    default: return 'sparkle';
  }
}

export function shapeIcon(shapeId: string): IconName {
  switch (shapeId) {
    case 'star': return 'star';
    case 'heart': return 'heart';
    case 'toast': return 'toast';
    default: return 'cookie';
  }
}

export function toppingIcon(id: string): IconName {
  switch (id) {
    case 'strawberry': return 'strawberry';
    case 'blueberry': return 'blueberry';
    case 'candle': return 'candle';
    case 'chocochip': return 'chocochip';
    case 'star_candy': return 'star';
    case 'heart_candy': return 'heart';
    default: return 'sparkle';
  }
}

export function creamIcon(id: string | null): IconName {
  return id ? 'drop' : 'close';
}

export function conditionIcon(key: string, value: unknown): IconName {
  // ── 2차 개편: 빵집 단면 케이크 실험실 ──
  if (key === 'layers' || key === 'sponge') return 'cake';
  if (key === 'filling') {
    switch (value) {
      case 'strawberry': return 'strawberry';
      case 'blueberry': return 'blueberry';
      case 'choco_chip': return 'chocochip';
      case 'cherry': return 'heart';
      default: return 'cookie';
    }
  }
  if (key === 'icing' || key === 'icingStyle' || key === 'steam') return 'drop';
  if (key === 'cream' && (value === 'milk' || value === 'strawberry' || value === 'blueberry' || value === 'matcha')) {
    switch (value) {
      case 'strawberry': return 'strawberry';
      case 'blueberry': return 'blueberry';
      case 'matcha': return 'leaf';
      default: return 'drop';
    }
  }
  // ── 2차 개편: 동물병원 맞춤 영양제 실험실 ──
  if (key.startsWith('clue:')) return 'search';
  if (key === 'ingredient' || key === 'main') return 'leaf';
  if (key === 'grind') return 'cookie';
  if (key === 'heat') return 'flame';
  if (key === 'form') return 'drop';
  if (key === 'bake' && value === 'burnt') return 'flame';
  if (key === 'cream') {
    switch (value) {
      case 'pink': return 'drop';
      case 'choco': return 'chocochip';
      case 'mint': return 'leaf';
      case 'lavender': return 'flower';
      default: return 'drop';
    }
  }
  if (key === 'shape') return shapeIcon(String(value));
  // ── v3 6단계 예술가(화실) 조건 아이콘 ──
  if (key === 'topic') {
    switch (value) {
      case 'landscape': return 'sun';
      case 'flower': return 'flower';
      case 'animal': return 'paw';
      default: return 'palette';
    }
  }
  if (key === 'ratio' || key === 'frame' || key.startsWith('frame:')) return 'frame';
  if (key === 'seal') return 'pencil';
  // 라운드10-2차 — 화실 나무 조각·물레 도자기 조건 아이콘
  if (key === 'medium') return value === 'pottery' ? 'pot' : 'palette';
  if (key === 'carve') return 'pencil';
  if (key === 'wood_shape') return 'star';
  if (key === 'pottery_form') return 'pot';
  if (key === 'glaze') return 'drop';
  if (key === 'pottery_pattern') return 'star';
  if (key.startsWith('stamp:')) {
    switch (key.slice('stamp:'.length)) {
      case 'star': return 'star';
      case 'leaf': return 'leaf';
      default: return 'sparkle';
    }
  }
  // ── v3 7단계 농부(햇살 농장) 조건 아이콘 ──
  if (key === 'crop' || key === 'harvest' || key.startsWith('crop:') || key.startsWith('harvest:')) {
    const v = key.includes(':') ? key.slice(key.indexOf(':') + 1) : String(value);
    switch (v) {
      case 'strawberry': return 'strawberry';
      case 'carrot': return 'sprout';
      case 'tomato': return 'heart';
      case 'corn': return 'sun';
      case 'herb': return 'leaf';
      case 'sunflower': return 'flower';
      case 'rainbowcarrot': return 'sprout';
      case 'hearttomato': return 'heart';
      case 'candycorn': return 'sun';
      case 'moonberry': return 'star';
      default: return 'sprout';
    }
  }
  if (key === 'layout') return 'map';
  if (key === 'basket' || key.startsWith('basket:')) return 'pot';
  if (key === 'count') return 'stars';
  if (key === 'tag' || key.startsWith('tag:')) return 'frame';
  // ── 4차 개편: 농부 「물길 퍼즐 & 씨앗 교배 실험실」 조건 아이콘 ──
  if (key === 'seed' || key.startsWith('seed:')) return 'sprout';
  if (key === 'cross' || key.startsWith('cross:')) return 'sparkle';
  if (key === 'grid') return 'map';
  if (key === 'pests') return 'warn';
  if (key === 'kinds') return 'stars';
  // ── 4차 개편: 화실 「스텐실 아트 & 물레 가마」 조건 아이콘 ──
  if (key === 'stencil' || key.startsWith('stencil:')) return 'frame';
  if (key === 'parts' || key.startsWith('part:')) return 'star';
  if (key === 'texture') return 'brush';
  if (key === 'clay') return 'pot';
  if (key === 'glaze2' || key === 'glazeStyle') return 'drop';
  if (key === 'fired') return 'flame';
  // ── v3 8단계 작곡가(별빛 음악실) 조건 아이콘 ──
  if (key === 'instrument' || key.startsWith('instrument:')) return 'music';
  if (key === 'mood' || key.startsWith('mood:')) {
    const mv = key.includes(':') ? key.slice(key.indexOf(':') + 1) : String(value);
    switch (mv) {
      case 'bright': return 'sun';
      case 'cozy': return 'heart';
      default: return 'sparkle';
    }
  }
  if (key === 'pitch' || key.startsWith('pitch:')) return 'music';
  if (key === 'chord') return 'music';
  if (key === 'cover' || key.startsWith('cover:')) return 'book';
  if (key === 'sticker' || key.startsWith('sticker:')) return 'star';
  // ── 신규 직업 ① 별지기(별빛 천문대) 조건 아이콘 ──
  if (key === 'tone' || key.startsWith('tone:')) return 'moon';
  if (key === 'constellation' || key.startsWith('constellation:')) return 'stars';
  if (key === 'clarity') return 'search';
  if (key === 'edges') return 'stars';
  if (key === 'vessel' || key.startsWith('vessel:')) return 'jar';
  if (key === 'bead' || key.startsWith('bead:')) return 'sparkle';
  if (key === 'charm' || key.startsWith('charm:')) return 'star';
  // ── 신규 직업 ② 교사(무지개 학교) 조건 아이콘 ──
  if (key === 'hero' || key.startsWith('hero:')) return 'user';
  if (key === 'place' || key.startsWith('place:')) return 'home';
  if (key === 'event' || key.startsWith('event:')) return 'sparkle';
  if (key === 'coverSticker' || key.startsWith('coverSticker:')) return 'star';
  if (key === 'bubble') return 'pencil';
  // ── 신규 직업 ③ 호텔리어(구름 호텔) 조건 아이콘 ──
  if (key === 'theme' || key.startsWith('theme:')) return 'hotel';
  if (key === 'bedding' || key.startsWith('bedding:')) return 'theme';
  if (key === 'light' || key.startsWith('light:')) return 'sun';
  if (key === 'prop' || key.startsWith('prop:')) return 'gift';
  if (key === 'work' || key.startsWith('work:')) return 'palette';
  if (key === 'dough') {
    switch (value) {
      case 'cocoa': return 'chocochip';
      case 'strawberry': return 'strawberry';
      case 'matcha': return 'leaf';
      default: return 'cookie';
    }
  }
  if (key === 'bake') {
    switch (value) {
      case 'soft': return 'drop';
      case 'toasty': return 'sun';
      default: return 'sparkle';
    }
  }
  if (key.startsWith('topping:')) return toppingIcon(key.slice('topping:'.length));
  // ── 2단계 직업 3종 조건 아이콘 ──
  if (key === 'flower') return 'flower';
  if (key === 'style') return value === 'pot' ? 'pot' : 'flower';
  if (key === 'leaf') return 'leaf';
  if (key === 'water') return 'drop';
  if (key === 'wrap') return 'gift';
  if (key === 'ribbon') return 'sparkle';
  if (key === 'card') return 'heart';
  if (key === 'animal') return 'paw';
  if (key.startsWith('tool:')) {
    switch (key.slice('tool:'.length)) {
      case 'thermometer': return 'timer';
      case 'bandage': return 'heart';
      case 'warm_pack': return 'sun';
      case 'ointment': return 'drop';
      case 'water_bowl': return 'drop';
      case 'snack': return 'cake';
      default: return 'heart';
    }
  }
  if (key === 'base') {
    switch (value) {
      case 'dress': return 'hanger';
      case 'tee': return 'hanger';
      case 'jacket': return 'hanger';
      case 'hat': return 'stars';
      default: return 'hanger';
    }
  }
  if (key.startsWith('color:')) return 'palette';
  if (key.startsWith('deco:')) {
    switch (key.slice('deco:'.length)) {
      case 'flower': return 'flower';
      case 'star': return 'star';
      case 'heart': return 'heart';
      case 'ribbon': return 'gift';
      default: return 'sparkle';
    }
  }
  return 'sparkle';
}

export function tabIcon(tab: string): IconName {
  switch (tab) {
    case 'equipment': return 'chef';
    case 'furniture': return 'chair';
    case 'decor': return 'gift';
    case 'plant': return 'flower';
    case 'theme': return 'theme';
    default: return 'stars';
  }
}

export function bakeLevelIcon(level: string): IconName {
  switch (level) {
    case 'soft': return 'drop';
    case 'toasty': return 'sun';
    case 'burnt': return 'flame';
    default: return 'sparkle';
  }
}
