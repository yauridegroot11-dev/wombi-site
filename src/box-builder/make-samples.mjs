// Makes box-builder/samples.json: three hand-drawn designs that show the
// builder before the AI is switched on. Run: node src/box-builder/make-samples.mjs
import fs from 'node:fs';
const f = n => +n.toFixed(2);
const star = (cx, cy, r, rot = -90) => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = (rot + i * 36) * Math.PI / 180, rr = i % 2 ? r * 0.45 : r;
    d += (i ? 'L' : 'M') + f(cx + rr * Math.cos(a)) + ' ' + f(cy + rr * Math.sin(a));
  }
  return `<path d="${d}Z"/>`;
};
const dot = (cx, cy, r) => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${r}"/>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"><g fill="#000">${body}</g></svg>`;

// 1. Night sky
const skyTop = svg(130, 66,
  // crescent: big circle minus offset white circle
  `<circle cx="20" cy="22" r="10"/><circle cx="24.5" cy="19" r="8.6" fill="#fff"/>` +
  [[14, 48, 3.2], [30, 40, 2], [33, 12, 2.4], [104, 14, 3.6], [118, 30, 2.2], [100, 46, 2.6], [116, 54, 3.4], [10, 34, 1.6]].map(s => star(...s)).join('') +
  [[26, 56], [36, 26], [8, 12], [112, 8], [96, 30], [123, 44], [108, 60]].map(([x, y]) => dot(x, y, 0.9)).join(''));
const skyLong = svg(130, 18, Array.from({ length: 13 }, (_, i) => i % 2 ? dot(10 + i * 9.2, 9, 1) : star(10 + i * 9.2, 9, 3.4)).join(''));
const skyShort = svg(66, 18, star(33, 9, 4.6) + dot(21, 9, 1) + dot(45, 9, 1) + star(13, 9, 2.6) + star(53, 9, 2.6));

// 2. Court: a basketball court seen from above, plus a ball on each end
const court = svg(130, 66,
  `<path fill="none" stroke="#000" stroke-width="1.2" d="M6 6H124V60H6Z"/>` +
  `<path fill="none" stroke="#000" stroke-width="1.2" d="M6 25H22V41H6"/>` +
  `<path fill="none" stroke="#000" stroke-width="1.2" d="M22 25A8 8 0 0 1 22 41"/>` +
  `<path fill="none" stroke="#000" stroke-width="1.2" d="M6 12H12A23 23 0 0 1 12 54H6"/>` +
  `<path fill="none" stroke="#000" stroke-width="1.2" d="M124 25H108V41H124"/>` +
  `<path fill="none" stroke="#000" stroke-width="1.2" d="M108 25A8 8 0 0 0 108 41"/>` +
  `<path fill="none" stroke="#000" stroke-width="1.2" d="M124 12H118A23 23 0 0 0 118 54H124"/>` +
  dot(10.5, 33, 1.4) + dot(119.5, 33, 1.4));
const ball = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#000" stroke-width="1.1"/>` +
  `<path fill="none" stroke="#000" stroke-width="1" d="M${cx - r} ${cy}H${cx + r}M${cx} ${cy - r}V${cy + r}M${f(cx - r * 0.62)} ${f(cy - r * 0.78)}Q${f(cx - r * 0.2)} ${cy} ${f(cx - r * 0.62)} ${f(cy + r * 0.78)}M${f(cx + r * 0.62)} ${f(cy - r * 0.78)}Q${f(cx + r * 0.2)} ${cy} ${f(cx + r * 0.62)} ${f(cy + r * 0.78)}"/>`;
const courtLong = svg(130, 18, `<path d="M8 4.2H122V5.6H8ZM8 12.4H122V13.8H8Z"/>` + [24, 48, 82, 106].map(x => dot(x, 9, 1.3)).join('') + ball(65, 9, 5.5));
const courtShort = svg(66, 18, ball(33, 9, 6) + `<path d="M8 8.3H21V9.7H8ZM45 8.3H58V9.7H45Z"/>`);

// 3. Waves
const wave = (x0, x1, y, amp, len, th) => {
  let up = `M${x0} ${y}`, n = Math.round((x1 - x0) / len);
  for (let i = 0; i < n; i++) up += `q${len / 4} ${-amp} ${len / 2} 0t${len / 2} 0`;
  return `<path fill="none" stroke="#000" stroke-width="${th}" stroke-linecap="round" d="${up}"/>`;
};
const wavesTop = svg(130, 66, wave(8, 122, 9, 3, 12, 1.3) + wave(8, 122, 14.5, 2.4, 12, 1.1) + wave(8, 122, 57, 3, 12, 1.3) + wave(8, 122, 51.5, 2.4, 12, 1.1) +
  wave(8, 38, 33, 2.2, 10, 1.1) + wave(92, 122, 33, 2.2, 10, 1.1));
const wavesLong = svg(130, 18, wave(9, 121, 7, 2.6, 14, 1.3) + wave(9, 121, 12, 2.6, 14, 1.3));
const wavesShort = svg(66, 18, wave(9, 57, 7, 2.6, 12, 1.3) + wave(9, 57, 12, 2.6, 12, 1.3));

const samples = [
  { id: 'night-sky', title: 'Night sky', prompt: 'A night sky with a crescent moon and stars, stars and dots running around the sides', body: 'desert-tan', accent: 'gold', art: { top: skyTop, long: skyLong, short: skyShort } },
  { id: 'court', title: 'Court lines', prompt: 'A basketball court seen from above on the lid, with basketballs on the sides', body: 'desert-tan', accent: 'gold', art: { top: court, long: courtLong, short: courtShort } },
  { id: 'waves', title: 'Waves', prompt: 'Calm ocean waves along the top and bottom of the lid and around the sides', body: 'desert-tan', accent: 'gold', art: { top: wavesTop, long: wavesLong, short: wavesShort } },
];
fs.writeFileSync(new URL('../../box-builder/samples.json', import.meta.url), JSON.stringify(samples, null, 1));
console.log('samples', samples.length);
