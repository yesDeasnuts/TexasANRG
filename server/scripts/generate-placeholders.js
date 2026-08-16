/**
 * Generates neutral, original SVG placeholder artwork for every unit, badge and
 * award in the database, writing to the paths already stored in *.icon_url /
 * units.logo_url.
 *
 * These are simple geometric marks drawn from scratch — nothing is downloaded
 * or scraped. Administrators replace them with official imagery through the
 * admin panel's upload control; the filenames are irrelevant to the app since
 * every image reference lives in the database.
 *
 * Run:  node scripts/generate-placeholders.js
 */
import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOAD_DIR } from '../src/db.js';

const PALETTE = {
  // badges by type
  qualification: { base: '#1f6f4a', accent: '#4ade80', ring: '#0f3d29' },
  combat:        { base: '#155e3f', accent: '#34d399', ring: '#0c3324' },
  specialty:     { base: '#0f5f5a', accent: '#2dd4bf', ring: '#0a3b38' },
  tab:           { base: '#0d5f52', accent: '#5eead4', ring: '#083a32' },
  // awards by category
  decoration:    { base: '#8a6a12', accent: '#facc15', ring: '#4a3a09' },
  service:       { base: '#7a5f14', accent: '#fbbf24', ring: '#443409' },
  campaign:      { base: '#6f5518', accent: '#fcd34d', ring: '#3d2f0b' },
  expeditionary: { base: '#7d6320', accent: '#fde68a', ring: '#453612' },
  unit:          { base: '#6b5a1a', accent: '#eab308', ring: '#3a310e' },
  ribbon:        { base: '#725c16', accent: '#fde047', ring: '#3f330c' },
  // units
  unitLogo:      { base: '#1c3a5e', accent: '#7dd3fc', ring: '#0f2440' },
};

/** Units cycle through a varied palette so the roster grid reads as distinct, not uniform. */
const UNIT_PALETTES = [
  { base: '#1c3a5e', accent: '#7dd3fc', ring: '#0f2440' }, // blue
  { base: '#4c1d6b', accent: '#c4b5fd', ring: '#2a0f3d' }, // purple
  { base: '#0f5f5a', accent: '#5eead4', ring: '#0a3b38' }, // teal
  { base: '#7a5f14', accent: '#fbbf24', ring: '#443409' }, // gold
  { base: '#155e3f', accent: '#4ade80', ring: '#0c3324' }, // green
  { base: '#7c2d12', accent: '#fb923c', ring: '#431708' }, // orange
];

const initials = (name) =>
  name
    .replace(/[^A-Za-z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !/^(the|of|and|a|st|nd|rd|th)$/i.test(w))
    .slice(0, 3)
    .map((w) => (/^\d/.test(w) ? w.replace(/\D/g, '').slice(0, 2) : w[0].toUpperCase()))
    .join('');

/** A shield-ish badge mark. */
function badgeSvg(label, p) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="${esc(label)}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.base}"/><stop offset="100%" stop-color="${p.ring}"/>
    </linearGradient>
  </defs>
  <path d="M64 8 L112 24 V64 C112 92 90 112 64 120 C38 112 16 92 16 64 V24 Z" fill="url(#g)" stroke="${p.accent}" stroke-width="4"/>
  <path d="M64 20 L100 32 V64 C100 86 84 101 64 108 C44 101 28 86 28 64 V32 Z" fill="none" stroke="${p.accent}" stroke-width="1.5" opacity="0.5"/>
  <text x="64" y="74" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="30" font-weight="700"
        fill="${p.accent}" text-anchor="middle" letter-spacing="1">${esc(label)}</text>
</svg>`;
}

/** A medal-and-ribbon mark for awards. */
function awardSvg(label, p) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="${esc(label)}">
  <defs>
    <linearGradient id="m" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${p.accent}"/><stop offset="100%" stop-color="${p.base}"/>
    </linearGradient>
  </defs>
  <rect x="42" y="8" width="44" height="34" rx="4" fill="${p.base}" stroke="${p.accent}" stroke-width="3"/>
  <rect x="50" y="8" width="6" height="34" fill="${p.accent}" opacity="0.65"/>
  <rect x="72" y="8" width="6" height="34" fill="${p.accent}" opacity="0.65"/>
  <circle cx="64" cy="80" r="34" fill="url(#m)" stroke="${p.ring}" stroke-width="3"/>
  <circle cx="64" cy="80" r="26" fill="none" stroke="${p.ring}" stroke-width="1.5" opacity="0.7"/>
  <text x="64" y="89" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="22" font-weight="700"
        fill="${p.ring}" text-anchor="middle" letter-spacing="1">${esc(label)}</text>
</svg>`;
}

/** A rounded crest for unit logos. */
function unitSvg(label, p) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="${esc(label)}">
  <defs>
    <linearGradient id="u" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${p.base}"/><stop offset="100%" stop-color="${p.ring}"/>
    </linearGradient>
  </defs>
  <rect x="12" y="12" width="104" height="104" rx="22" fill="url(#u)" stroke="${p.accent}" stroke-width="4"/>
  <path d="M64 26 L96 40 V70 C96 90 82 100 64 106 C46 100 32 90 32 70 V40 Z"
        fill="none" stroke="${p.accent}" stroke-width="2" opacity="0.55"/>
  <text x="64" y="76" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="26" font-weight="800"
        fill="${p.accent}" text-anchor="middle" letter-spacing="1">${esc(label)}</text>
</svg>`;
}

const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

function write(urlPath, svg) {
  if (!urlPath?.startsWith('/uploads/')) return false;
  const full = path.join(UPLOAD_DIR, urlPath.replace('/uploads/', ''));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, svg, 'utf8');
  return true;
}

let n = 0;
for (const b of db.prepare('SELECT * FROM badges').all()) {
  if (write(b.icon_url, badgeSvg(initials(b.name), PALETTE[b.type] || PALETTE.qualification))) n++;
}
for (const a of db.prepare('SELECT * FROM awards').all()) {
  if (write(a.icon_url, awardSvg(initials(a.name), PALETTE[a.category] || PALETTE.decoration))) n++;
}
db.prepare('SELECT * FROM units ORDER BY id').all().forEach((u, i) => {
  if (write(u.logo_url, unitSvg(u.abbreviation, UNIT_PALETTES[i % UNIT_PALETTES.length]))) n++;
});

console.log(`Wrote ${n} placeholder images into ${UPLOAD_DIR}`);
