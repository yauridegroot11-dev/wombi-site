/* ------------------------------------------------------------------
   Wombi box builder: geometry.
   Turns a design (one SVG per surface) into the real print parts:
   the lid and base from the packaging model, with the art cut in as a
   flush inlay in the accent colour. The page shows these same parts,
   so the preview is the print. Units are millimetres.

   World frame (closed box): origin at the centre of the bottom,
   X along the 130 mm length, Y across (front face at Y = -33),
   Z up (lid top at Z = 36, lid edge and base shoulder at Z = 18).
------------------------------------------------------------------ */
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import { PANELS, LOGO_ZONE, MIN_FEATURE, MIN_GAP, MAX_COVER } from './rules.js';

const EPS = 0.05;          // inlays start this far outside the face, so cuts are clean
const CURVE_STEPS = 10;    // points per curve segment

let W = null;              // manifold wasm module

export async function initGeometry(Module, wasmUrl) {
  if (W) return W;
  W = await Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined);
  W.setup();
  return W;
}

/* ---------------- box parts ---------------- */

// Print frame <-> world frame. The lid prints top-down (a 180 degree turn
// about Y), the base prints as it stands.
const LID_C = [103, 195.8], BASE_C = [103, 123.8];
const lidToWorld  = v => { const x = v[0], y = v[1], z = v[2]; v[0] = LID_C[0] - x; v[1] = y - LID_C[1]; v[2] = 36 - z; };
const lidToPrint  = v => { const X = v[0], Y = v[1], Z = v[2]; v[0] = LID_C[0] - X; v[1] = Y + LID_C[1]; v[2] = 36 - Z; };
const baseToWorld = v => { v[0] -= BASE_C[0]; v[1] -= BASE_C[1]; };
const baseToPrint = v => { v[0] += BASE_C[0]; v[1] += BASE_C[1]; };

function b64(s, T) {
  const bin = typeof atob === 'function' ? atob(s) : Buffer.from(s, 'base64').toString('binary');
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return new T(u8.buffer);
}

function toManifold(o) {
  const m = new W.Mesh({ numProp: 3, vertProperties: b64(o.positions, Float32Array), triVerts: b64(o.indices, Uint32Array) });
  m.merge();
  return new W.Manifold(m);
}

// geometry: the JSON from scripts/extract.mjs (lid, logo, base in print frame)
export function loadBox(geometry) {
  const lid = toManifold(geometry.lid).warp(lidToWorld);
  const logo = toManifold(geometry.logo).warp(lidToWorld);
  const base = toManifold(geometry.base).warp(baseToWorld);
  // The logo's outline on the lid top, in panel coordinates, with 1.5 mm around it.
  const outline = logo.project().toPolygons().map(c => c.map(([X, Y]) => [X + 65, 33 - Y]));
  const keepout = W.CrossSection.nonZero(outline).offset(1.5, 'Round', 2, 32);
  return { lid, logo, lidPlain: lid.add(logo), base, keepout };
}

/* ---------------- faces ---------------- */

// For each face: origin of panel (0,0), u direction, v direction, outward normal.
// Every [u, v, -n] set is a proper rotation, so extrusions keep their orientation.
const FACES = {
  top:        { panel: 'top',   o: [-65,  33, 36], u: [ 1, 0, 0], v: [0, -1,  0], n: [ 0,  0, 1] },
  lidFront:   { panel: 'long',  o: [-65, -33, 36], u: [ 1, 0, 0], v: [0,  0, -1], n: [ 0, -1, 0] },
  lidBack:    { panel: 'long',  o: [ 65,  33, 36], u: [-1, 0, 0], v: [0,  0, -1], n: [ 0,  1, 0] },
  lidLeft:    { panel: 'short', o: [-65,  33, 36], u: [ 0,-1, 0], v: [0,  0, -1], n: [-1,  0, 0] },
  lidRight:   { panel: 'short', o: [ 65, -33, 36], u: [ 0, 1, 0], v: [0,  0, -1], n: [ 1,  0, 0] },
  baseFront:  { panel: 'long',  o: [-65, -33, 18], u: [ 1, 0, 0], v: [0,  0, -1], n: [ 0, -1, 0] },
  baseBack:   { panel: 'long',  o: [ 65,  33, 18], u: [-1, 0, 0], v: [0,  0, -1], n: [ 0,  1, 0] },
  baseLeft:   { panel: 'short', o: [-65,  33, 18], u: [ 0,-1, 0], v: [0,  0, -1], n: [-1,  0, 0] },
  baseRight:  { panel: 'short', o: [ 65, -33, 18], u: [ 0, 1, 0], v: [0,  0, -1], n: [ 1,  0, 0] },
};
const LID_FACES = ['top', 'lidFront', 'lidBack', 'lidLeft', 'lidRight'];
const BASE_FACES = ['baseFront', 'baseBack', 'baseLeft', 'baseRight'];

function faceSolid(cs, face) {
  const F = FACES[face], d = PANELS[F.panel].depth;
  return cs.extrude(d + EPS).warp(p => {
    const u = p[0], v = p[1], w = EPS - p[2];
    p[0] = F.o[0] + u * F.u[0] + v * F.v[0] + w * F.n[0];
    p[1] = F.o[1] + u * F.u[1] + v * F.v[1] + w * F.n[1];
    p[2] = F.o[2] + u * F.u[2] + v * F.v[2] + w * F.n[2];
  });
}

/* ---------------- SVG to printable shapes ---------------- */

const rect = (x0, y0, x1, y1) => new W.CrossSection([[[x0, y0], [x1, y0], [x1, y1], [x0, y1]]]);

function isLight(fill) {
  const f = String(fill || '').trim().toLowerCase();
  if (f === 'white') return true;
  const m = f.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (!m) return false;
  const h = m[1].length === 3 ? m[1].replace(/./g, c => c + c) : m[1];
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 200;
}

function ccw(pts) {
  let a = 0;
  for (let i = 0, n = pts.length; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; }
  return a >= 0 ? pts : pts.slice().reverse();
}

// Reads the SVG with three's parser (never put into the page), draws it
// like a painter: dark fills and strokes add accent, white ones cut it back.
export function svgToShape(svgText, panelKey, opts = {}) {
  const P = PANELS[panelKey];
  const notes = [];
  let shape = new W.CrossSection([]);
  if (!svgText || !svgText.trim()) return { shape, notes, cover: 0 };

  let data;
  try { data = new SVGLoader().parse(svgText); }
  catch (e) { if (opts.debug) console.error(e); notes.push('The drawing could not be read.'); return { shape, notes, cover: 0 }; }

  // Fit the viewBox to the panel if the drawing used another size.
  const vb = (svgText.match(/viewBox\s*=\s*["']\s*([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)[\s,]+([-\d.eE]+)/) || []).slice(1).map(Number);
  let sx = 1, sy = 1, ox = 0, oy = 0;
  if (vb.length === 4 && vb[2] > 0 && vb[3] > 0) { sx = P.w / vb[2]; sy = P.h / vb[3]; ox = vb[0]; oy = vb[1]; }
  const map = pt => [(pt.x - ox) * sx, (pt.y - oy) * sy];
  let thinStrokes = 0;

  for (const path of data.paths) {
    const st = path.userData && path.userData.style || {};
    const fill = st.fill, stroke = st.stroke;
    // Fill
    if (fill && fill !== 'none' && fill !== 'transparent' && (st.fillOpacity ?? 1) > 0.05) {
      const contours = [];
      for (const sp of path.subPaths) {
        const pts = sp.getPoints(CURVE_STEPS).map(map);
        if (pts.length >= 3) contours.push(pts);
      }
      if (contours.length) {
        const rule = (st.fillRule || '').toLowerCase() === 'evenodd' ? 'evenOdd' : 'nonZero';
        const cs = W.CrossSection[rule](contours);
        shape = isLight(fill) ? shape.subtract(cs) : shape.add(cs);
      }
    }
    // Stroke, turned into filled outline
    if (stroke && stroke !== 'none' && (st.strokeOpacity ?? 1) > 0.05 && st.strokeWidth > 0) {
      const sw = st.strokeWidth * Math.min(sx, sy);
      const style = { ...st, strokeWidth: Math.max(sw, MIN_FEATURE + 0.1) / Math.min(sx, sy) };
      if (sw < MIN_FEATURE) thinStrokes++;
      const tris = [];
      for (const sp of path.subPaths) {
        const pts = sp.getPoints(CURVE_STEPS);
        if (pts.length < 2) continue;
        const g = SVGLoader.pointsToStroke(pts, style);
        if (!g) continue;
        const a = g.getAttribute('position').array;
        for (let i = 0; i + 8 < a.length; i += 9) {
          const t = [map({ x: a[i], y: a[i + 1] }), map({ x: a[i + 3], y: a[i + 4] }), map({ x: a[i + 6], y: a[i + 7] })];
          const ar = (t[1][0] - t[0][0]) * (t[2][1] - t[0][1]) - (t[2][0] - t[0][0]) * (t[1][1] - t[0][1]);
          if (Math.abs(ar) > 1e-6) tris.push(ccw(t));
        }
      }
      if (tris.length) {
        const cs = new W.CrossSection(tris);
        shape = isLight(stroke) ? shape.subtract(cs) : shape.add(cs);
      }
    }
  }
  if (thinStrokes) notes.push('Some lines were thinner than the printer can make, so they were thickened.');

  // Keep inside the safe area, and out of the logo when it stays.
  const [x0, y0, x1, y1] = P.safe;
  const drawn = shape.area();
  shape = shape.intersect(rect(x0, y0, x1, y1));
  if (drawn > 0 && shape.area() < drawn * 0.9) notes.push('Parts near the edges were trimmed to the printable area.');
  if (panelKey === 'top' && opts.keepLogo) {
    const a = shape.area();
    shape = shape.subtract(opts.keepout || rect(...LOGO_ZONE));
    if (a > 0 && shape.area() < a * 0.97) notes.push('Art under the Wombi logo was left out so the logo stays clear.');
  }

  // Close tiny gaps, then drop lines too thin to print.
  const before = shape.area();
  const g = MIN_GAP / 2, f = MIN_FEATURE / 2;
  shape = shape.offset(g, 'Round', 2, 32).offset(-g, 'Round', 2, 32)
               .offset(-f, 'Round', 2, 32).offset(f, 'Round', 2, 32)
               .intersect(rect(x0, y0, x1, y1)).simplify(0.02);
  if (before > 1 && shape.area() < before * 0.85) notes.push('Some details were too fine to print and were left out.');

  const safeArea = (x1 - x0) * (y1 - y0);
  const cover = shape.area() / safeArea;
  if (cover > MAX_COVER) notes.push(`The accent covers ${Math.round(cover * 100)}% of this side. Up to ${Math.round(MAX_COVER * 100)}% prints best.`);
  return { shape, notes, cover };
}

/* ---------------- whole box ---------------- */

// design: { art: {top,long,short}, keepLogo, surfaces: {top, lidSides, baseSides} }
export function buildBox(box, design) {
  const S = design.surfaces || {};
  const shapes = {}, notes = {};
  for (const k of ['top', 'long', 'short']) {
    const used = k === 'top' ? S.top : (S.lidSides || S.baseSides);
    const r = used ? svgToShape(design.art && design.art[k], k, { keepLogo: design.keepLogo, keepout: box.keepout }) : { shape: new W.CrossSection([]), notes: [], cover: 0 };
    shapes[k] = r.shape; notes[k] = r.notes;
  }
  const faces = f => {
    const F = FACES[f];
    if (f === 'top' && !S.top) return null;
    if (f.startsWith('lid') && f !== 'top' && !S.lidSides) return null;
    if (f.startsWith('base') && !S.baseSides) return null;
    const cs = shapes[F.panel];
    return cs.isEmpty() ? null : faceSolid(cs, f);
  };
  const lidCuts = LID_FACES.map(faces).filter(Boolean);
  const baseCuts = BASE_FACES.map(faces).filter(Boolean);

  const lidSolid = design.keepLogo ? box.lid : box.lidPlain;
  let lidInlay = lidCuts.length ? W.Manifold.union(lidCuts).intersect(lidSolid) : null;
  const lidBody = lidInlay ? lidSolid.subtract(lidInlay) : lidSolid;
  if (design.keepLogo) lidInlay = lidInlay ? lidInlay.add(box.logo) : box.logo;
  const baseInlay = baseCuts.length ? W.Manifold.union(baseCuts).intersect(box.base) : null;
  const baseBody = baseInlay ? box.base.subtract(baseInlay) : box.base;
  return { lidBody, lidInlay, baseBody, baseInlay, shapes, notes };
}

// For drawing: positions + normals (split at sharp edges) + indices.
export function renderMesh(m) {
  if (!m || m.isEmpty()) return null;
  const g = m.calculateNormals(35).getMesh();
  const n = g.numProp, vp = g.vertProperties, nv = vp.length / n;
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3);
  for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) { pos[i * 3 + j] = vp[i * n + j]; nor[i * 3 + j] = vp[i * n + 3 + j]; }
  return { positions: pos, normals: nor, indices: g.triVerts };
}

/* ---------------- print file (3MF for Bambu Studio) ---------------- */

function meshXml(m, toPrint) {
  const g = m.warp(toPrint).getMesh();
  const n = g.numProp, v = g.vertProperties, t = g.triVerts;
  let s = '<mesh><vertices>';
  for (let i = 0; i < v.length; i += n) s += `<vertex x="${v[i].toFixed(4)}" y="${v[i + 1].toFixed(4)}" z="${v[i + 2].toFixed(4)}"/>`;
  s += '</vertices><triangles>';
  for (let i = 0; i < t.length; i += 3) s += `<triangle v1="${t[i]}" v2="${t[i + 1]}" v3="${t[i + 2]}"/>`;
  return { xml: s + '</triangles></mesh>', tris: t.length / 3 };
}

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// parts from buildBox; label is e.g. the design code. Returns a Uint8Array (zip).
export function make3mf(parts, label = 'Wombi box') {
  const objs = [];  // {id, name, mesh?, components?}
  const cfg = [];
  let id = 1;
  const group = (name, body, inlay, toPrint, settings) => {
    const bodyId = id++, b = meshXml(body, toPrint);
    objs.push({ id: bodyId, name: `${name}`, xml: b.xml });
    const comps = [bodyId];
    const partsCfg = [`<part id="${bodyId}" subtype="normal_part"><metadata key="name" value="${esc(name)}"/><metadata key="extruder" value="1"/></part>`];
    if (inlay && !inlay.isEmpty()) {
      const inId = id++, i = meshXml(inlay, toPrint);
      objs.push({ id: inId, name: `${name} art`, xml: i.xml });
      comps.push(inId);
      partsCfg.push(`<part id="${inId}" subtype="normal_part"><metadata key="name" value="${esc(name)} art"/><metadata key="extruder" value="2"/></part>`);
    }
    const gid = id++;
    objs.push({ id: gid, name, comps });
    cfg.push(`<object id="${gid}"><metadata key="name" value="${esc(name)}"/><metadata key="extruder" value="1"/>${settings}${partsCfg.join('')}</object>`);
    return gid;
  };
  const set = '<metadata key="wall_loops" value="3"/><metadata key="sparse_infill_density" value="15%"/>';
  const items = [
    group('Box lid', parts.lidBody, parts.lidInlay, lidToPrint, set),
    group('Box base', parts.baseBody, parts.baseInlay, baseToPrint, set),
  ];
  let model = '<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">'
    + `<metadata name="Title">${esc(label)}</metadata><resources>`;
  for (const o of objs) {
    model += `<object id="${o.id}" name="${esc(o.name)}" type="model">`;
    model += o.comps ? `<components>${o.comps.map(c => `<component objectid="${c}"/>`).join('')}</components>` : o.xml;
    model += '</object>';
  }
  model += `</resources><build>${items.map(i => `<item objectid="${i}"/>`).join('')}</build></model>`;

  const files = [
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="application/xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="model" Target="/3D/3dmodel.model" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', model],
    ['Metadata/model_settings.config', `<?xml version="1.0" encoding="UTF-8"?><config>${cfg.join('')}</config>`],
  ];
  return zipStore(files);
}

/* ---------------- tiny zip writer (stored, no compression) ---------------- */

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };

function zipStore(files) {
  const enc = new TextEncoder();
  const chunks = [], central = [];
  let offset = 0;
  for (const [name, text] of files) {
    const nb = enc.encode(name), data = enc.encode(text), crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true);
    h.setUint32(14, crc, true); h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, nb.length, true);
    chunks.push(new Uint8Array(h.buffer), nb, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, nb.length, true); c.setUint32(42, offset, true);
    central.push(new Uint8Array(c.buffer), nb);
    offset += 30 + nb.length + data.length;
  }
  const cdSize = central.reduce((s, a) => s + a.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, cdSize, true); e.setUint32(16, offset, true);
  const all = [...chunks, ...central, new Uint8Array(e.buffer)];
  const out = new Uint8Array(all.reduce((s, a) => s + a.length, 0));
  let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
