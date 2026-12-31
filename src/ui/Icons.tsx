/** Small stroke icons (24px grid, currentColor). Original drawings. */
const paths: Record<string, string> = {
  home: 'M4 11l8-7 8 7M6 9.5V20h4.5v-5h3v5H18V9.5',
  plus: 'M12 5v14M5 12h14',
  share: 'M12 15V4M8 8l4-4 4 4M6 11H5a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7a1 1 0 0 0-1-1h-1',
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5L20 20',
  swipe: 'M7 5.5h7a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2zM9 10l2.5 2.5L9 15M19 8v9',
  stats: 'M5 20V11M10 20V5M15 20v-7M20 20V9',
  lands: 'M3 19l6-10 4 6 2.5-3.5L21 19z',
  deck: 'M8 4h10a2 2 0 0 1 2 2v12M5 7.5h10a2 2 0 0 1 2 2V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19V9A1.5 1.5 0 0 1 5 7.5z',
  overview: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z',
  anvil: 'M3 8h4.5V7H21v3.5h-3l-2 2.5v2.5l2.5 2.5v1.5h-11V18.5L10 16v-2.5C7 13 4 11 3 8z',
  heart: 'M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z',
  box: 'M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8',
  sync: 'M20 12a8 8 0 0 1-14 5.3M4 12a8 8 0 0 1 14-5.3M18 3v4h-4M6 21v-4h4',
  dice: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z',
  hammer: 'M13.5 3.5l7 7-2.5 2.5-7-7zM12 8L4.5 15.5a2.1 2.1 0 0 0 3 3L15 11',
  chevron: 'M9 6l6 6-6 6',
  upgrade: 'M6 18l6-6 6 6M6 12l6-6 6 6',
  bug: 'M9 7.5a3 3 0 0 1 6 0M8 10h8v4.5a4 4 0 0 1-8 0zM12 10v8.5M4 13.5h4M16 13.5h4M5 8.5l3 2M19 8.5l-3 2M5.5 19l2.8-2M18.5 19l-2.8-2',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0',
  back: 'M15 6l-6 6 6 6',
  arrow: 'M4 12h15M13 6l6 6-6 6',
  close: 'M6 6l12 12M18 6L6 18',
  more: '',
  view: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
  down: 'M6 9l6 6 6-6',
  filter: 'M4 5.5h16l-6.200 7.300V18l-3.600 1.800v-7z',
  table: 'M5 4.500h14a1.500 1.500 0 0 1 1.500 1.500v12a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 18V6A1.500 1.500 0 0 1 5 4.500zM3.500 9.500h17M3.500 14.500h17M10 9.500v10',
  grid: 'M4.500 4.500h6v6h-6zM13.500 4.500h6v6h-6zM4.500 13.500h6v6h-6zM13.500 13.500h6v6h-6z',
  stacks: 'M5 10V6.500A1.500 1.500 0 0 1 6.500 5h11A1.500 1.500 0 0 1 19 6.500V10M5 14v-2.500A1.500 1.500 0 0 1 6.500 10h11a1.500 1.500 0 0 1 1.500 1.500V14M6.500 14h11a1.500 1.500 0 0 1 1.500 1.500V19H5v-3.500A1.500 1.500 0 0 1 6.500 14z',
  browse: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.4 2.5 3.5 5.5 3.5 9s-1.1 6.5-3.5 9M12 3c-2.4 2.5-3.5 5.5-3.5 9s1.1 6.5 3.5 9',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  comment: 'M5 5h14a1.5 1.5 0 0 1 1.5 1.5v9A1.5 1.5 0 0 1 19 17h-7l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 5 5z',
  fork: 'M7 3v5a4 4 0 0 0 4 4h2a4 4 0 0 0 4-4V3M12 12v9',
  history: 'M12 21a9 9 0 1 0-9-9M3 7v5h5M12 7v5l3 2',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  check: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 12.5l3 3 5.5-6.5',
  spark: 'M10.5 3.5l2 5.5 5.5 2-5.5 2-2 5.5-2-5.5-5.5-2L8.5 9zM18.5 15.5v5M16 18h5',
  target: 'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  clipboard: 'M8.5 5H6a1.5 1.5 0 0 0-1.5 1.5V19A1.5 1.5 0 0 0 6 20.5h12a1.5 1.5 0 0 0 1.5-1.5V6.5A1.5 1.5 0 0 0 18 5h-2.5M8.5 3.5h7V7h-7z',
  doc: 'M7 3.5h7l4.5 4.5V19a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5zM14 3.5V8h4.5M8.5 12.5h7M8.5 16h7',
  note: 'M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19zM13.5 7l3.5 3.5',
  cart: 'M3 4.5h2.5l2.200 10.5h9.800l2-7.5H6.200',
  addCard: 'M11 20H7a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v5M8 7.5h6M17.5 14.5v6M14.5 17.5h6',
  refine: 'M5.5 4.5h7a2 2 0 0 1 2 2V11M10 20.5H5.5a2 2 0 0 1-2-2v-12a2 2 0 0 1 2-2M12.5 17.5l2.8 2.8 5.2-6',
  flag: 'M6 21V4M6 4.5h11.5l-2.5 4 2.5 4H6',
  card: 'M7.5 3.5h9a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2zM8.5 7h7M8.5 13.5h7M8.5 16h4.5',
};
const dots: Record<string, [number, number][]> = { more: [[6, 12], [12, 12], [18, 12]], cart: [[9, 19], [16.5, 19]], target: [[12, 12]], dice: [[8.5, 8.5], [15.5, 8.5], [12, 12], [8.5, 15.5], [15.5, 15.5]] };

export function Icon({ name, size = 22, className }: { name: keyof typeof paths | string; size?: number; className?: string }) {
  return (
    <svg className={'icon ' + (className || '')} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={paths[name]} />
      {dots[name]?.map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r={1.3} fill="currentColor" stroke="none" />)}
    </svg>
  );
}
