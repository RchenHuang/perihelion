const paths: Record<string, string> = {
  camera: 'M4 7h4l2-3h4l2 3h4v13H4z M15.5 13a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0',
  search: 'M8 3H3v5 M16 3h5v5 M3 16v5h5 M21 16v5h-5 M16 10a5 5 0 1 1-10 0 5 5 0 0 1 10 0 M15 14l4 4',
  disc: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M14 12a2 2 0 1 1-4 0 2 2 0 0 1 4 0 M7 9l-1 3 M18 12l-1 3',
  game: 'M6 7h12l3 11-3 2-4-4h-4l-4 4-3-2z M7 10v5 M4.5 12.5h5 M16 11h.01 M18 14h.01',
  chat: 'M3 4h13v11H8l-5 4z M19 8h3v14l-5-4h-6',
  store: 'M4 10h16v11H4z M3 10l2-7h14l2 7 M9 21v-7h6v7',
  app: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
  check: 'M4 12l5 5L20 6',
  brand: 'M8 4H4v5 M16 4h4v5 M4 15v5h4 M20 15v5h-4 M9 12h6',
};
export function CaseIcon({name, size = 24, color}: {name: string; size?: number; color?: string}) {
  if (name === 'none' || !paths[name]) return null;
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color ?? 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
