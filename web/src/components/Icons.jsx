const paths = {
  sprout:'M12 21v-6M4 21h16M12 15C6 15 3 12 3 7c6 0 9 3 9 8Zm0-3c0-6 3-9 10-9 0 6-4 9-10 9Z',
  music:'M9 17V6l12-3v12M9 10l12-3M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Zm12-2a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Z',
  copy:'M9 9h12v12H9ZM5 15H3V3h12v2',
  trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 4v7m4-7v7',
  create:'M12 3c1.4 6 3 7.6 9 9-6 1.4-7.6 3-9 9-1.4-6-3-7.6-9-9 6-1.4 7.6-3 9-9Z M19 2v5m-2.5-2.5h5M4 17v4m-2-2h4',
  compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Zm-5-5-3 7-7 3 3-7Z',
  folder:'M3 7V5a2 2 0 0 1 2-2h5l2.5 3H20a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9h20',
  history:'M3 11a9 9 0 1 1 2.6 7.4 M3 5v6h6m3-4v5l3 2',
  panel:'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm6 0v16',
  chat:'M21 14a4 4 0 0 1-4 4H9l-6 4V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4ZM8 9h8m-8 4h4',
  monitor:'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm8 14v4m-4 0h8',
  down:'m6 9 6 6 6-6', up:'M12 20V4m-7 7 7-7 7 7', right:'m9 6 6 6-6 6',
  arrow:'M4 12h16m-6-6 6 6-6 6',
  refresh:'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 16-1l1 2M3 14l1 2a8.5 8.5 0 0 0 16-1',
  game:'M7 6h10c3 0 4 3 5 10 .5 4-2.5 5-5 2l-2-2H9l-2 2c-2.5 3-5.5 2-5-2C3 9 4 6 7 6ZM6 11h4m-2-2v4m7-1h.2M18 10h.2',
  palette:'M21.5 12c0 2-1.8 3-3.5 3h-3c-2 0-2.4 1.2-1.5 3 1 2-.4 3.5-2 3.5a9.5 9.5 0 1 1 10-9.5ZM6.5 12h.3m2-4h.3m4-1h.3m3 3h.3',
  dice:'m4 6 11-3a3 3 0 0 1 3.5 2l3 11a3 3 0 0 1-2 3.5l-11 3a3 3 0 0 1-3.5-2L2 9.5A3 3 0 0 1 4 6ZM7 10h.3m4.5 2.5h.3m4.4 2.4h.3m-3.1-7h.3m-5 9h.3',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  heart:'M12 21 3.7 12.4C-2 5.3 6 0 11 5.2L12 6.3l1-1.1C18 0 26 5.3 20.3 12.4Z',
  play:'M6 4.6c0-.9 1-1.4 1.8-1L20 11a1.2 1.2 0 0 1 0 2L7.8 20.4c-.8.4-1.8-.1-1.8-1Z',
  close:'M6 6l12 12M6 18 18 6', plus:'M12 4v16M4 12h16',check:'m4 12 5 5L20 6',
  save:'M4 3h12l5 5v12H3V3Zm3 0v6h9V3M7 20v-7h10v7',
  settings:'M3 7h9m4 0h5M3 17h4m4 0h10M16 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm-5 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
  send:'M21 3 3 10l8 3 3 8 7-18ZM11 13 21 3',
  download:'M12 3v12m-5-5 5 5 5-5M3 16v4h18v-4',
  wand:'m3 17 13-13 4 4L7 21l-4-4ZM13 7l4 4M5 2v6M2 5h6m11 10v6m-3-3h6',
  plan:'M9 6h12M9 12h12M9 18h12M2 5l1 1 2-2M2 11l1 1 2-2M2 17l1 1 2-2',
  code:'m7 6-6 6 6 6m10-12 6 6-6 6M14 3l-4 18',
  user:'M16 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 5 0 0 1 16 0v2',
};
export function Icon({name,size=18,fill=false,...props}) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={fill?'currentColor':'none'} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}><path d={paths[name]}/></svg>;
}
export function Mark() {
  return <svg width="39" height="34" viewBox="0 0 40 34" aria-hidden="true">
    <path fill="var(--brand)" d="M9 5h22v3h4v6h3v14h-4v3h-6v-3h-3v-4H15v4h-3v3H6v-3H2V14h3V8h4Z"/>
    <path fill="#ffc389" d="M9 5h22v3H9zM5 8h4v6H5zM2 14h3v9H2z"/>
    <path fill="#ae420e" d="M35 14h3v14h-4v3h-6v-3h4v-4h3zM6 28h6v3H6zM12 21h16v3H12z"/>
    <path fill="var(--on-brand)" d="M11 11h3v3h3v3h-3v3h-3v-3H8v-3h3zM23 16h4v4h-4zM28 11h4v4h-4z"/>
  </svg>;
}
export function PixelStar() {
  return <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true" shapeRendering="crispEdges"><path fill="#ffba67" d="M11 1h4v6h3v4h6v4h-6v4h-3v6h-4v-6H8v-4H2v-4h6V7h3z"/><path fill="#ffed9f" d="M11 1h4v8h2v2h5v2H2v-2h6V8h3zM11 11h3v9h-3z"/></svg>
}
