const paths = {
  monitor: 'M2 4h20v13H2ZM8 21h8m-4-4v4',
  timeline: 'M3 5h7v5H3Zm10 0h8v5h-8ZM3 14h13v5H3Zm16 0h2v5h-2Z',
  music: 'M9 17V6l11-3v12M9 17a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm11-2a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  folder: 'M3 19V5h7l2 2h9v12Z M3 10h18',
  plus: 'M5 12h14M12 5v14',
  down: 'm7 10 5 5 5-5',
  download: 'M12 3v12m-5-5 5 5 5-5M4 20h16',
  back: 'M4 10h12a5 5 0 0 1 0 10h-4M9 5l-5 5 5 5',
  next: 'M20 10H8a5 5 0 0 0 0 10h4M15 5l5 5-5 5',
  close: 'm6 6 12 12M18 6 6 18',
  volume: 'M3 9v6h4l5 4V5L7 9ZM16 9a4 4 0 0 1 0 6M18.500 6a8 8 0 0 1 0 12',
  muted: 'M3 9v6h4l5 4V5L7 9ZM16 9l6 6m0-6-6 6',
  prevCut: 'M19 5v14L8 12ZM5 5v14',
  nextCut: 'M5 5v14l11-7ZM19 5v14',
  card: 'M3 5h18v14H3ZM7 10h6m-6 4h10M17 8.500v3',
  play: 'M6 4v16l13-8Z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  stop: 'M5 5h14v14H5Z',
  video: 'M3 5h18v14H3ZM3 9h18M8 5l-2 4m8-4-2 4m8-4-2 4',
  doc: 'M5 3h9l5 5v13H5ZM14 3v6h5M9 13h6m-6 4h4',
  attach: 'm9 13 7-7a3 3 0 0 1 4 4L10 20A5 5 0 0 1 3 13L14 2M7 14l8-8',
  send: 'M12 20V4M5 11l7-7 7 7',
  caption: 'M2 5h20v14H2ZM6 11h4m4 0h4M6 15h12',
  marker: 'M6 3h12v18l-6-4-6 4Z',
  split: 'M12 2v20M8 6H3v12h5m8 0h5V6h-5',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  export: 'M4 14v6h16v-6M12 15V3M7 8l5-5 5 5',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM15 15l6 6',
  chat: 'M3 4h18v13H9l-5 4v-4H3ZM8 9h8m-8 4h5',
  image: 'M3 4h18v16H3ZM3 17l6-6 5 5 3-3 4 4M15 8h1v1h-1Z',
  sound: 'M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4',
  check: 'm4 12 5 5L20 6',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM12 11v5m0-9v.5',
  layers: 'm12 3 9 5-9 5-9-5ZM3 12l9 5 9-5M3 16l9 5 9-5',
  eye: 'M2 12c4-8 16-8 20 0-4 8-16 8-20 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
  eyeOff: 'M4 8c4-4 12-5 18 4-1 2-3 4-5 5M8 17c-2-1-4-3-6-5M4 3l16 18',
  lock: 'M5 11h14v10H5ZM8 11V7a4 4 0 0 1 8 0v4',
  unlock: 'M5 11h14v10H5ZM8 11V7a4 4 0 0 1 7-2',
  eraser: 'm4 15 10-10 6 6-9 9H8ZM9 10l6 6M11 20h10',
  pen: 'M4 20l1-5L16 4l4 4L9 19Z',
  left: 'M4 6h16M4 12h10M4 18h13',
  center: 'M4 6h16M7 12h10M5 18h14',
  right: 'M4 6h16M10 12h10M7 18h13',
  library: 'M3 4h7v7H3ZM14 4h7v7h-7ZM3 15h7v5H3ZM14 15h7v5h-7Z',
  portrait: 'M6 2h12v20H6Z',
  wide: 'M2 6h20v12H2Z',
  link: 'M9 7V2m6 5V2M6 7h12v5a6 6 0 0 1-12 0ZM12 18v4',
  gear: 'M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM10 2h4l.6 3 2 1.2 2.9-1 2 3.5L19.200 10.800v2.400l2.300 2.100-2 3.500-2.900-1-2 1.200-.6 3h-4l-.6-3-2-1.200-2.900 1-2-3.500 2.300-2.100v-2.400L2.500 8.700l2-3.500 2.900 1 2-1.200Z'
}

export function Icon({ name, size = 16 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
    fill={['play', 'pause', 'stop'].includes(name) ? 'currentColor' : 'none'}
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[name]} />
  </svg>
}