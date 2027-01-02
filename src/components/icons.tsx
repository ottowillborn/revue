const PATHS: Record<string, string> = {
  first: 'M6 5v14M18 6l-8 6 8 6z',
  prev: 'M16 6l-8 6 8 6z',
  next: 'M8 6l8 6-8 6z',
  last: 'M18 5v14M6 6l8 6-8 6z',
  flip: 'M7 4v14m0 0l-3-3m3 3l3-3M17 20V6m0 0l-3 3m3-3l3 3',
  close: 'M6 6l12 12M18 6L6 18',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0012 3z',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zm10 3a3 3 0 100-6 3 3 0 000 6z',
  skip: 'M5 6l7 6-7 6zM13 6l7 6-7 6z',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3',
  play: 'M8 5l11 7-11 7z',
  target: 'M12 21a9 9 0 100-18 9 9 0 000 18zm0-5a4 4 0 100-8 4 4 0 000 8z',
  back: 'M15 18l-6-6 6-6',
  refresh: 'M20 11a8 8 0 00-14.6-4.5M4 4v3h3M4 13a8 8 0 0014.6 4.5M20 20v-3h-3',
  user: 'M12 12a4 4 0 100-8 4 4 0 000 8zM4 20c1.5-3.5 4.4-5 8-5s6.5 1.5 8 5',
  search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
  puzzle: 'M9 6V5a2 2 0 014 0v1h4v4h1a2 2 0 010 4h-1v5h-5v-1a2 2 0 00-4 0v1H5v-5h1a2 2 0 000-4H5V6z',
  flag: 'M6 21V4M6 4h12l-3 4.5 3 4.5H6',
  filter: 'M4 6h16M7 12h10M10 18h4',
  train: 'M4 9v6M7 6v12M17 6v12M20 9v6M7 12h10',
  ladder: 'M8 3v18M16 3v18M8 7h8M8 12h8M8 17h8',
  sliders: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
};

export function Icon({ name, className = 'h-5 w-5' }: { name: keyof typeof PATHS | string; className?: string }) {
  const fill = ['first', 'prev', 'next', 'last', 'play', 'skip'].includes(name);
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d={PATHS[name] ?? ''}
        fill={fill ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth={fill ? 1 : 2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
