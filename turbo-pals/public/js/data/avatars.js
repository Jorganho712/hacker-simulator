// 2D SVG portraits generated from the same descriptors as the 3D characters.
// Used on the phone controllers and in menus.
import { CHARACTERS } from './characters.js';

function ears(m, c) {
  const b = c.body, a = c.belly;
  switch (m.ears) {
    case 'fox': case 'cat':
      return `<path d="M14 30 20 6 34 22z" fill="${b}" stroke="#1b1033" stroke-width="2.5"/><path d="M66 30 60 6 46 22z" fill="${b}" stroke="#1b1033" stroke-width="2.5"/><path d="M19 24 21 13 28 21z" fill="${a}"/><path d="M61 24 59 13 52 21z" fill="${a}"/>`;
    case 'mouse':
      return `<circle cx="15" cy="20" r="13" fill="${b}" stroke="#1b1033" stroke-width="2.5"/><circle cx="65" cy="20" r="13" fill="${b}" stroke="#1b1033" stroke-width="2.5"/><circle cx="15" cy="20" r="7" fill="${a}"/><circle cx="65" cy="20" r="7" fill="${a}"/>`;
    case 'bear':
      return `<circle cx="18" cy="20" r="9" fill="${b}" stroke="#1b1033" stroke-width="2.5"/><circle cx="62" cy="20" r="9" fill="${b}" stroke="#1b1033" stroke-width="2.5"/>`;
    case 'bunny':
      return `<ellipse cx="28" cy="10" rx="7" ry="18" fill="${b}" stroke="#1b1033" stroke-width="2.5" transform="rotate(-12 28 10)"/><ellipse cx="52" cy="10" rx="7" ry="18" fill="${b}" stroke="#1b1033" stroke-width="2.5" transform="rotate(12 52 10)"/><ellipse cx="28" cy="10" rx="3" ry="12" fill="${a}" transform="rotate(-12 28 10)"/><ellipse cx="52" cy="10" rx="3" ry="12" fill="${a}" transform="rotate(12 52 10)"/>`;
    case 'small':
      return `<circle cx="20" cy="24" r="6" fill="${b}" stroke="#1b1033" stroke-width="2.5"/><circle cx="60" cy="24" r="6" fill="${b}" stroke="#1b1033" stroke-width="2.5"/>`;
    case 'bolts':
      return `<rect x="6" y="36" width="8" height="12" rx="2" fill="${c.accent}" stroke="#1b1033" stroke-width="2.5"/><rect x="66" y="36" width="8" height="12" rx="2" fill="${c.accent}" stroke="#1b1033" stroke-width="2.5"/>`;
    default:
      return '';
  }
}

function hat(m, c) {
  switch (m.hat) {
    case 'goggles':
      return `<rect x="16" y="24" width="48" height="8" rx="4" fill="#2b2d42"/><circle cx="31" cy="27" r="7" fill="${c.extra}" stroke="#2b2d42" stroke-width="3"/><circle cx="49" cy="27" r="7" fill="${c.extra}" stroke="#2b2d42" stroke-width="3"/>`;
    case 'cap':
      return `<path d="M18 30a22 18 0 0 1 44 0z" fill="${c.accent}" stroke="#1b1033" stroke-width="2.5"/><path d="M40 30h30a4 4 0 0 1-4 5H40z" fill="${c.accent}" stroke="#1b1033" stroke-width="2.5"/>`;
    case 'helmet':
      return `<path d="M14 40a26 26 0 0 1 52 0z" fill="${c.accent}" stroke="#1b1033" stroke-width="2.5"/><rect x="37" y="15" width="6" height="25" fill="#fff" opacity=".8"/>`;
    case 'astro':
      return `<circle cx="40" cy="44" r="33" fill="#bfe9ff" opacity=".35" stroke="#fff" stroke-width="3"/><line x1="40" y1="11" x2="40" y2="2" stroke="#ccc" stroke-width="3"/><circle cx="40" cy="3" r="4" fill="${c.accent}"/>`;
    case 'bow':
      return `<path d="M40 18 26 10v16zM40 18l14-8v16z" fill="${c.accent}" stroke="#1b1033" stroke-width="2.5"/><circle cx="40" cy="18" r="4" fill="${c.accent}" stroke="#1b1033" stroke-width="2"/>`;
    case 'beanie':
      return `<path d="M16 34a24 22 0 0 1 48 0z" fill="${c.accent}" stroke="#1b1033" stroke-width="2.5"/><rect x="15" y="30" width="50" height="8" rx="4" fill="${c.extra}" stroke="#1b1033" stroke-width="2"/><circle cx="40" cy="11" r="6" fill="#fff" stroke="#1b1033" stroke-width="2"/>`;
    case 'antenna':
      return `<line x1="40" y1="20" x2="40" y2="5" stroke="#1b1033" stroke-width="3"/><circle cx="40" cy="5" r="5" fill="${c.extra}"/>`;
    case 'pirate':
      return `<path d="M10 30q30-26 60 0q-30 -6-60 0z" fill="#1d1d1d" stroke="#1b1033" stroke-width="2"/><path d="M20 28q20-22 40 0z" fill="#1d1d1d"/><circle cx="40" cy="20" r="4" fill="#fff"/>`;
    case 'headband':
      return `<rect x="15" y="26" width="50" height="7" rx="3" fill="${c.accent}" stroke="#1b1033" stroke-width="2"/>`;
    case 'mushroom':
      return `<path d="M4 36a36 30 0 0 1 72 0z" fill="${c.accent}" stroke="#1b1033" stroke-width="2.5"/><circle cx="24" cy="22" r="5" fill="#fff"/><circle cx="46" cy="16" r="6" fill="#fff"/><circle cx="60" cy="28" r="4" fill="#fff"/>`;
    case 'crown':
      return `<path d="M22 24l4-16 8 10 6-14 6 14 8-10 4 16z" fill="${c.accent}" stroke="#1b1033" stroke-width="2.5"/><circle cx="40" cy="18" r="3" fill="#ff3b6b"/>`;
    default:
      return '';
  }
}

function face(m, c) {
  let eyes;
  if (m.eyes === 'visor') eyes = `<rect x="22" y="38" width="36" height="12" rx="6" fill="#10131c"/><rect x="26" y="41" width="28" height="5" rx="2.5" fill="${c.accent}"/>`;
  else if (m.eyes === 'top') eyes = `<circle cx="28" cy="32" r="9" fill="#fff" stroke="#1b1033" stroke-width="2.5"/><circle cx="52" cy="32" r="9" fill="#fff" stroke="#1b1033" stroke-width="2.5"/><circle cx="29" cy="33" r="4" fill="#1b1033"/><circle cx="51" cy="33" r="4" fill="#1b1033"/>`;
  else if (m.eyes === 'sleepy') eyes = `<path d="M26 44q5 4 10 0M44 44q5 4 10 0" stroke="#1b1033" stroke-width="3" fill="none" stroke-linecap="round"/>`;
  else {
    const r = m.eyes === 'small' ? 3.5 : 5.5;
    eyes = `<ellipse cx="31" cy="43" rx="${r}" ry="${r + 1.5}" fill="#1b1033"/><ellipse cx="49" cy="43" rx="${r}" ry="${r + 1.5}" fill="#1b1033"/><circle cx="32.5" cy="41" r="1.6" fill="#fff"/><circle cx="50.5" cy="41" r="1.6" fill="#fff"/>`;
    if (m.eyes === 'lash') eyes += `<path d="M25 37l-3-3M55 37l3-3" stroke="#1b1033" stroke-width="2.5" stroke-linecap="round"/>`;
  }
  let snout = '';
  if (m.snout === 'fox' || m.snout === 'bear' || m.snout === 'small') snout = `<ellipse cx="40" cy="55" rx="${m.snout === 'small' ? 7 : 10}" ry="7" fill="${c.belly}"/><ellipse cx="40" cy="52" rx="3.5" ry="2.5" fill="#1b1033"/>`;
  if (m.snout === 'rhino') snout = `<ellipse cx="40" cy="57" rx="13" ry="8" fill="${c.belly}"/><path d="M36 52l4-16 4 16z" fill="#f4f1e8" stroke="#1b1033" stroke-width="2"/>`;
  const mouth = m.snout === 'none' ? `<path d="M33 56q7 6 14 0" stroke="#1b1033" stroke-width="2.5" fill="none" stroke-linecap="round"/>` : '';
  return eyes + snout + mouth;
}

function head(m, c) {
  const s = `fill="${c.body}" stroke="#1b1033" stroke-width="2.5"`;
  switch (m.head) {
    case 'box': return `<rect x="14" y="22" width="52" height="46" rx="10" ${s}/>`;
    case 'wide': return `<ellipse cx="40" cy="48" rx="30" ry="21" ${s}/>`;
    case 'blob': return `<path d="M12 66q-2-40 28-44q30 4 28 44z" ${s}/>`;
    case 'dome': return `<path d="M12 60a28 34 0 0 1 56 0q-28 10-56 0z" ${s}/>`;
    case 'fluffy': return `<circle cx="40" cy="46" r="26" ${s}/><circle cx="20" cy="34" r="8" fill="${c.body}"/><circle cx="60" cy="34" r="8" fill="${c.body}"/>`;
    default: return `<circle cx="40" cy="46" r="25" ${s}/>`;
  }
}

export function avatarSVG(character, size = 64) {
  const m = character.model, c = character.colors;
  const horns = m.horns ? `<path d="M18 30 8 16l14 6zM62 30l10-14-14 6z" fill="#fff6dd" stroke="#1b1033" stroke-width="2"/>` : '';
  const tent = m.tentacles ? `<path d="M18 62q-4 10 2 14M30 66q-2 8 2 12M50 66q2 8-2 12M62 62q4 10-2 14" stroke="${c.body}" stroke-width="6" fill="none" stroke-linecap="round"/>` : '';
  const back = m.hat === 'astro' ? '' : ears(m, c);
  return `<svg viewBox="0 0 80 80" width="${size}" height="${size}" xmlns="http://www.w3.org/2000/svg">${tent}${horns}${back}${head(m, c)}${face(m, c)}${hat(m, c)}</svg>`;
}

export const AVATARS = Object.fromEntries(CHARACTERS.map((c) => [c.id, avatarSVG(c)]));
