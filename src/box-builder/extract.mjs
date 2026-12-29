// Pull the lid, its logo inlay and the base out of the packaging 3MF (print frame, mm).
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const src = process.argv[2], out = process.argv[3];
const xml = execFileSync('unzip', ['-p', src, '3D/3dmodel.model'], { maxBuffer: 64 << 20 }).toString();
const objs = {};
for (const m of xml.matchAll(/<object id="(\d+)" name="([^"]*)"[^>]*>([\s\S]*?)<\/object>/g)) {
  const body = m[3];
  const v = [...body.matchAll(/<vertex x="([-\d.e]+)" y="([-\d.e]+)" z="([-\d.e]+)"/g)].flatMap(a => [+a[1], +a[2], +a[3]]);
  const t = [...body.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"/g)].flatMap(a => [+a[1], +a[2], +a[3]]);
  if (v.length) objs[m[2] + '#' + m[1]] = { v, t };
}
const pick = n => Object.entries(objs).find(([k]) => k.startsWith(n + '#'))[1];
const b64 = (arr, T) => Buffer.from(new T(arr).buffer).toString('base64');
const enc = o => ({ positions: b64(o.v, Float32Array), indices: b64(o.t, Uint32Array) });
const data = {
  source: src.split('/').pop(),
  note: 'Print-frame meshes in mm. Lid prints top-down (z=0 is the outside top). Base prints bottom-down.',
  lid: enc(pick('Box lid')), logo: enc(pick('Lid logo inlay')), base: enc(pick('Box base')),
};
fs.writeFileSync(out, JSON.stringify(data));
console.log('wrote', out, fs.statSync(out).size, 'bytes');
