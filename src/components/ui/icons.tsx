const P: Record<string, React.ReactNode> = {
  back: <path d="M14 5l-7 7 7 7" />, close: <path d="M6 6l12 12M18 6L6 18" />, undo: <path d="M8 5L4 9l4 4M4 9h10a5.5 5.5 0 010 11h-3" />, redo: <path d="M16 5l4 4-4 4M20 9H10a5.5 5.5 0 000 11h3" />,
  dice: <><rect x="4" y="4" width="16" height="16" rx="3" /><path d="M8.5 8.5h.01M15.5 15.5h.01M12 12h.01M15.5 8.5h.01M8.5 15.5h.01" strokeWidth="2.4" /></>,
  reset: <path d="M5 12a7 7 0 107-7c-2.6 0-4.7 1.2-6 3M5 4v4.5h4.5" />,
  soundOn: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4zM15.5 9a4.5 4.5 0 010 6M18 6.5a8 8 0 010 11" />, soundOff: <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4zM16 10l4.5 4.5M20.5 10L16 14.5" />,
  heart: <path d="M12 19.5S4.5 15 4.5 9.4A4 4 0 0112 7.6a4 4 0 017.5 1.8c0 5.6-7.5 10.1-7.5 10.1z" />,
  copy: <><rect x="8.5" y="8.5" width="11" height="11" rx="2" /><path d="M15.5 5.5v-1h-11v11h1" /></>, download: <path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 19.5h14" />,
  chat: <path d="M4.5 19.5l1.2-4A7.8 7.8 0 1112 19.8c-1.2 0-2.4-.3-3.5-.8l-4 .5z" />, story: <><rect x="6.5" y="3.5" width="11" height="17" rx="2.5" /><path d="M12 9v6M9 12h6" /></>,
  gift: <path d="M4.5 9h15v3.5h-15zM6 12.5V20h12v-7.5M12 9v11M12 9S10.5 4 8 5s1 4 4 4zM12 9s1.5-5 4-4-1 4-4 4z" />, settings: <path d="M5 7h9M18 7h1M5 17h1M10 17h9M16 5v4M8 15v4M5 12h14" />,
  share: <path d="M12 14.5V4M8 7.5L12 3.5l4 4M6 12v7.5h12V12" />, brush: <path d="M19.5 4.5L11 13M8.5 13.5c2 0 3 1.2 3 2.8 0 2.4-2.3 3.7-7 3.2 1.4-1 1.2-2 1.4-3.2.2-1.6 1.2-2.8 2.6-2.8z" />,
  book: <path d="M12 7c-2-1.6-4.6-2-8-2v13c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2V5c-3.4 0-6 .4-8 2zM12 7v13" />, trash: <path d="M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7" />, search: <><circle cx="11" cy="11" r="6" /><path d="M15.5 15.5L20 20" /></>,
  photo: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M4 16l4.5-4 4 3.5 3-2.5 4.5 4M15 9.5h.01" /></>, lock: <><rect x="6" y="11" width="12" height="8.5" rx="1.5" /><path d="M8.5 11V8.5a3.5 3.5 0 017 0V11" /></>, plus: <path d="M12 5v14M5 12h14" />, user: <><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c.8-3.4 3.4-5 7-5s6.200 1.6 7 5" /></>,
};
export const Icon = ({ name, size = 22, fill }: { name: string; size?: number; fill?: boolean }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[name]}</svg>
);
