const base = {
  width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none',
  stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
};

export const Icon = {
  dashboard: (p) => (<svg {...base} {...p}><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>),
  users: (p) => (<svg {...base} {...p}><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>),
  shield: (p) => (<svg {...base} {...p}><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>),
  units: (p) => (<svg {...base} {...p}><path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/></svg>),
  medal: (p) => (<svg {...base} {...p}><circle cx="12" cy="15" r="6"/><path d="M8.2 9.5 5 2h5l2.5 5"/><path d="M15.8 9.5 19 2h-5l-1.2 2.4"/></svg>),
  radio: (p) => (<svg {...base} {...p}><circle cx="12" cy="12" r="2"/><path d="M4.9 4.9a10 10 0 0 0 0 14.2M19.1 4.9a10 10 0 0 1 0 14.2"/><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4"/></svg>),
  cad: (p) => (<svg {...base} {...p}><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 20h8M12 18v2"/><path d="M6 9h5M6 12h8"/></svg>),
  megaphone: (p) => (<svg {...base} {...p}><path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1z"/><path d="M16 9a4 4 0 0 1 0 6"/><path d="M19 6.5a8 8 0 0 1 0 11"/></svg>),
  settings: (p) => (<svg {...base} {...p}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4a1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 0 1-2-2 2 2 0 0 1 2-2 1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 4.6 2 2 0 0 1 11 3a2 2 0 0 1 2 2 1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V13a2 2 0 0 1 0 4z"/></svg>),
  log: (p) => (<svg {...base} {...p}><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>),
  personnel: (p) => (<svg {...base} {...p}><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2.2"/><path d="M5.5 17c.6-1.8 2-2.7 3.5-2.7s2.9.9 3.5 2.7"/><path d="M15 9h4M15 13h4"/></svg>),
  bell: (p) => (<svg {...base} {...p}><path d="M18 8a6 6 0 1 0-12 0c0 7-3 8-3 8h18s-3-1-3-8"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/></svg>),
  search: (p) => (<svg {...base} {...p}><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>),
  menu: (p) => (<svg {...base} {...p}><path d="M3 6h18M3 12h18M3 18h18"/></svg>),
  edit: (p) => (<svg {...base} {...p}><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>),
  trash: (p) => (<svg {...base} {...p}><path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>),
  plus: (p) => (<svg {...base} {...p}><path d="M12 5v14M5 12h14"/></svg>),
  upload: (p) => (<svg {...base} {...p}><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 9l5-5 5 5M12 4v12"/></svg>),
  logout: (p) => (<svg {...base} {...p}><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/></svg>),
  back: (p) => (<svg {...base} {...p}><path d="M19 12H5M12 19l-7-7 7-7"/></svg>),
  dots: (p) => (<svg {...base} {...p}><circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/></svg>),
  up: (p) => (<svg {...base} {...p}><path d="m18 15-6-6-6 6"/></svg>),
  down: (p) => (<svg {...base} {...p}><path d="m6 9 6 6 6-6"/></svg>),
  chat: (p) => (<svg {...base} {...p}><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>),
  close: (p) => (<svg {...base} {...p}><path d="M18 6 6 18M6 6l12 12"/></svg>),
  mic: (p) => (<svg {...base} {...p}><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v1a7 7 0 0 1-14 0v-1"/><path d="M12 18v4M8 22h8"/></svg>),
  siren: (p) => (<svg {...base} {...p}><path d="M12 2a5 5 0 0 0-5 5v6h10V7a5 5 0 0 0-5-5z"/><path d="M3 21v-2a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2"/><path d="M12 2v2M5 6l1.5 1.2M19 6l-1.5 1.2"/></svg>),
  archive: (p) => (<svg {...base} {...p}><rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8"/><path d="M10 12h4"/></svg>),
};

/** Original Texas-flag-inspired crest used as the default brand mark. */
export function Crest({ size = 78 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label="Texas Army National Guard">
      <defs>
        <linearGradient id="crestBg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#16324a" />
          <stop offset="100%" stopColor="#0b1620" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="46" fill="url(#crestBg)" stroke="#2c4a63" strokeWidth="2" />
      <circle cx="50" cy="50" r="38" fill="none" stroke="#7dd3fc" strokeWidth="1" opacity=".45" />
      <path d="M50 26 L56 43 H74 L59.5 53.5 L65 71 L50 60.5 L35 71 L40.5 53.5 L26 43 H44 Z"
            fill="#facc15" opacity=".92" />
      <path d="M50 26 L56 43 H74 L59.5 53.5 L65 71 L50 60.5 Z" fill="#eab308" opacity=".55" />
    </svg>
  );
}
