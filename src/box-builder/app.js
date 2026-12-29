/* ------------------------------------------------------------------
   Wombi box builder: the page.
   People describe their box, the AI draws it within the printer's
   rules, and they turn the real box in 3D before saving it.
   Built to box-builder/box-builder.min.js with esbuild:
     npx esbuild src/box-builder/app.js --bundle --minify --format=esm \
       --outfile=box-builder/box-builder.min.js
------------------------------------------------------------------ */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, BufferGeometry, BufferAttribute,
  MeshStandardMaterial, HemisphereLight, DirectionalLight, PlaneGeometry, MeshBasicMaterial,
  CanvasTexture, SRGBColorSpace, ACESFilmicToneMapping, Color, Vector3,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import Module from 'manifold-3d';
import { initGeometry, loadBox, buildBox, renderMesh, make3mf } from './core.js';
import { FILAMENTS, LIMITS, DEFAULT_DESIGN, PANELS } from './rules.js';

const $ = s => document.querySelector(s);
const ROOT = new URL('./', import.meta.url);           // box-builder/
const API = (document.documentElement.dataset.boxApi || '').trim();   // empty = preview mode
const MAKER = new URLSearchParams(location.search).has('maker');

const state = {
  design: structuredClone(DEFAULT_DESIGN),
  history: [],          // earlier versions, newest last
  tries: 0,
  busy: false,
  lidOpen: false,
  samples: [],
  sampleIdx: 0,
};

/* ---------------- 3D view ---------------- */

let renderer, scene, camera, controls, lidGroup, baseGroup, box, parts;
const mats = {
  body: new MeshStandardMaterial({ color: 0xd9c3a0, roughness: 0.82, metalness: 0 }),
  accent: new MeshStandardMaterial({ color: 0xe4bd68, roughness: 0.42, metalness: 0.35 }),
};

function geo(r) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(r.positions, 3));
  g.setAttribute('normal', new BufferAttribute(r.normals, 3));
  g.setIndex(new BufferAttribute(r.indices, 1));
  return g;
}

function contactShadow() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 8, 64, 64, 64);
  grd.addColorStop(0, 'rgba(40,30,15,.45)'); grd.addColorStop(1, 'rgba(40,30,15,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  const m = new Mesh(new PlaneGeometry(220, 150), new MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = -0.05;
  return m;
}

function initView() {
  const canvas = $('#view');
  renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.outputColorSpace = SRGBColorSpace;
  scene = new Scene();
  camera = new PerspectiveCamera(32, 1, 1, 2000);
  camera.position.set(150, 175, 230);
  controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 16, 0);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 160; controls.maxDistance = 480;
  controls.maxPolarAngle = Math.PI * 0.62;
  scene.add(new HemisphereLight(0xfff6e8, 0x8a7a66, 1.25));
  const key = new DirectionalLight(0xffffff, 2.1); key.position.set(120, 260, 160); scene.add(key);
  const rim = new DirectionalLight(0xffe2b0, 0.9); rim.position.set(-200, 120, -160); scene.add(rim);
  scene.add(contactShadow());
  // World frame is Z up; three is Y up.
  const world = new Group(); world.rotation.x = -Math.PI / 2; scene.add(world);
  baseGroup = new Group(); lidGroup = new Group();
  world.add(baseGroup, lidGroup);
  new ResizeObserver(resize).observe(canvas);
  resize();
  renderer.setAnimationLoop(tick);
}

function resize() {
  const c = renderer.domElement, w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}

let lidT = 0;
function tick() {
  const goal = state.lidOpen ? 1 : 0;
  lidT += (goal - lidT) * 0.12;
  // Lift the lid up and back, tilted, so the base band shows.
  lidGroup.position.set(0, 46 * lidT, 34 * lidT);
  lidGroup.rotation.x = -0.5 * lidT;
  controls.update();
  renderer.render(scene, camera);
}

function setMeshes(group, list) {
  for (const m of [...group.children]) { m.geometry.dispose(); group.remove(m); }
  for (const [manifold, mat] of list) {
    const r = renderMesh(manifold);
    if (r) group.add(new Mesh(geo(r), mat));
  }
}

function paint() {
  const body = FILAMENTS.find(f => f.id === state.design.body);
  const acc = FILAMENTS.find(f => f.id === state.design.accent);
  mats.body.color = new Color(body.hex);
  mats.accent.color = new Color(acc.hex);
  const shiny = acc.id === 'gold' || acc.id === 'silver';
  mats.accent.metalness = shiny ? 0.35 : 0; mats.accent.roughness = shiny ? 0.42 : 0.8;
}

// Rebuild the real print parts from the design and show them.
function rebuild() {
  if (!box) return;
  const t0 = performance.now();
  parts = buildBox(box, state.design);
  setMeshes(lidGroup, [[parts.lidBody, mats.body], [parts.lidInlay, mats.accent]]);
  setMeshes(baseGroup, [[parts.baseBody, mats.body], [parts.baseInlay, mats.accent]]);
  paint();
  const notes = [...new Set(Object.values(parts.notes).flat())];
  $('#notes').innerHTML = '';
  for (const n of notes) { const li = document.createElement('li'); li.textContent = n; $('#notes').append(li); }
  $('#notes').hidden = !notes.length;
  console.debug('box built in', Math.round(performance.now() - t0), 'ms');
}

/* ---------------- controls ---------------- */

function swatches(el, kind) {
  el.innerHTML = '';
  for (const f of FILAMENTS.filter(f => f[kind])) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'sw'; b.style.setProperty('--c', f.hex);
    b.setAttribute('aria-pressed', String(state.design[kind] === f.id));
    b.title = f.name + (f.inStock ? '' : ' (not in stock yet)');
    b.innerHTML = `<i></i><span></span>`;
    b.querySelector('span').textContent = f.name + (f.inStock ? '' : ' *');
    b.onclick = () => {
      if (kind === 'accent' && f.id === state.design.body) return toast('Pick an accent that differs from the box colour.');
      if (kind === 'body' && f.id === state.design.accent) return toast('Pick a box colour that differs from the accent.');
      state.design[kind] = f.id; syncControls(); paint();
    };
    el.append(b);
  }
}

function syncControls() {
  swatches($('#bodyC'), 'body');
  swatches($('#accC'), 'accent');
  const d = state.design;
  $('#keepLogo').checked = d.keepLogo;
  $('#sTop').checked = d.surfaces.top;
  $('#sLid').checked = d.surfaces.lidSides;
  $('#sBase').checked = d.surfaces.baseSides;
  $('#name').value = d.name;
  $('#title').textContent = d.title || 'Your Wombi box';
  const left = LIMITS.generationsPerDesign - state.tries;
  $('#triesLeft').textContent = state.tries ? `${left} change${left === 1 ? '' : 's'} left` : '';
  $('#changeRow').hidden = !state.tries;
  $('#undo').hidden = !state.history.length;
  $('#save').disabled = !state.tries;
  $('#go').textContent = state.tries ? 'Start over with this description' : 'Design my box';
  $('#maker').hidden = !MAKER;
}

let toastTimer;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 3800);
}

function busy(on, label) {
  state.busy = on;
  document.body.classList.toggle('busy', on);
  $('#status').textContent = on ? label : '';
  for (const b of document.querySelectorAll('[data-lock]')) b.disabled = on;
}

/* ---------------- the AI (or preview mode) ---------------- */

function pickSample(text) {
  const t = text.toLowerCase();
  const byWord = [[/sky|star|moon|night|space|galax/, 'night-sky'], [/ball|court|basket|hoop|nba|sport/, 'court'], [/wave|sea|ocean|water|surf|beach/, 'waves']];
  for (const [re, id] of byWord) if (re.test(t)) return state.samples.find(s => s.id === id);
  return state.samples[state.sampleIdx++ % state.samples.length];
}

async function generate(change) {
  const d = state.design;
  const prompt = $('#prompt').value.trim().slice(0, LIMITS.promptChars);
  if (!prompt && !change) return toast('Describe how you want your box to look.');
  if (state.tries >= LIMITS.generationsPerDesign && change) return toast('That was the last change for this design. Save it or start over.');
  busy(true, change ? 'Redrawing your box…' : 'Drawing your box…');
  try {
    let result;
    if (!API) {
      await new Promise(r => setTimeout(r, 900));
      const s = pickSample(change || prompt);
      result = { title: s.title, art: s.art, preview: true };
    } else {
      const res = await fetch(API, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'generate', prompt, change: change || null,
          previous: change ? { title: d.title, art: d.art } : null,
          body: d.body, accent: d.accent, keepLogo: d.keepLogo, surfaces: d.surfaces, designId: d.id || null,
        }),
      });
      result = await res.json().catch(() => ({ ok: false, message: 'Something went wrong. Try again in a moment.' }));
      if (!res.ok || result.ok === false) throw new Error(result.message || 'Something went wrong. Try again in a moment.');
    }
    if (state.tries) state.history.push(structuredClone(d));
    if (!change) { state.tries = 0; state.history = []; }
    Object.assign(d, { title: result.title || '', art: result.art, prompt, id: result.id || d.id });
    state.tries++;
    rebuild(); syncControls();
    if (API) $('#preview').hidden = !result.preview;
    if (result.note) toast(result.note);
    if (change) $('#change').value = '';
  } catch (e) {
    toast(e.message);
  } finally { busy(false); }
}

// Beta (no AI yet): the design is a ready-made one, so a plain summary
// is enough for Yauri to print it. The buyer copies it or emails it.
function summary(d) {
  const f = id => FILAMENTS.find(x => x.id === id).name;
  const where = [d.surfaces.top && 'lid top', d.surfaces.lidSides && 'lid sides', d.surfaces.baseSides && 'base sides'].filter(Boolean).join(', ') || 'no design';
  return [
    `Wombi box: ${d.title || 'plain'}`,
    `${f(d.body)} box, ${f(d.accent)} design`,
    `Design on: ${where}`,
    d.keepLogo ? 'Kangaroo on the lid: yes' : 'Kangaroo on the lid: no',
    d.name ? `Name tile: ${d.name}` : 'Name tile: none',
  ].join('\n');
}

async function save() {
  const d = state.design;
  d.name = $('#name').value.trim().slice(0, LIMITS.nameChars);
  if (!API) {
    const text = summary(d);
    $('#saved').hidden = false;
    $('#code').textContent = text; $('#code').classList.add('sum');
    $('#mail').href = 'mailto:hello@wombi.store?subject=' + encodeURIComponent('My Wombi box design') + '&body=' + encodeURIComponent(text);
    $('#saved').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  busy(true, 'Saving…');
  try {
    const res = await fetch(API, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'save', designId: d.id, name: d.name, body: d.body, accent: d.accent, keepLogo: d.keepLogo, surfaces: d.surfaces }) });
    const out = await res.json();
    if (!res.ok || !out.ok) throw new Error(out.message || 'Could not save. Try again.');
    $('#saved').hidden = false; $('#code').textContent = out.code;
  } catch (e) { toast(e.message); } finally { busy(false); }
}

function download(bytes, name, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([bytes], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

/* ---------------- start ---------------- */

async function main() {
  initView();
  syncControls();
  if (!API) {
    $('#preview').hidden = false;
    $('#save').textContent = 'Get my design summary';
    $('#saveNote').textContent = "Custom boxes are a beta. Send us your design summary when you order, and we'll confirm the details by email before we print it.";
    $('#savedH').textContent = 'Your design';
    $('#sendRow').hidden = false;
    $('#savedNote').textContent = 'Copy it into your order note, or email it to hello@wombi.store.';
  }
  $('#copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('#code').textContent); toast('Copied.'); }
    catch { toast('Select the text above and copy it.'); }
  };
  $('#prompt').maxLength = LIMITS.promptChars;
  $('#name').maxLength = LIMITS.nameChars;
  $('#prompt').addEventListener('input', () => { $('#count').textContent = `${$('#prompt').value.length}/${LIMITS.promptChars}`; });
  $('#go').onclick = () => generate(null);
  $('#changeGo').onclick = () => { const c = $('#change').value.trim(); if (c) generate(c); };
  $('#undo').onclick = () => { const prev = state.history.pop(); if (prev) { state.design = prev; rebuild(); syncControls(); } };
  $('#lid').onclick = () => { state.lidOpen = !state.lidOpen; $('#lid').textContent = state.lidOpen ? 'Close the lid' : 'Lift the lid'; };
  $('#save').onclick = save;
  $('#keepLogo').onchange = e => { state.design.keepLogo = e.target.checked; rebuild(); };
  for (const [id, k] of [['#sTop', 'top'], ['#sLid', 'lidSides'], ['#sBase', 'baseSides']]) {
    $(id).onchange = e => { state.design.surfaces[k] = e.target.checked; if (k === 'baseSides' && e.target.checked) state.lidOpen = true; rebuild(); };
  }
  $('#dl3mf').onclick = () => {
    const label = state.design.title || 'Wombi box';
    download(make3mf(parts, label), (label.replace(/[^\w]+/g, '-').toLowerCase() || 'wombi-box') + '.3mf', 'model/3mf');
  };
  $('#dlJson').onclick = () => download(JSON.stringify(state.design, null, 1), 'wombi-box-design.json', 'application/json');

  const [geometry, samples] = await Promise.all([
    fetch(new URL('box-geometry.json', ROOT)).then(r => r.json()),
    fetch(new URL('samples.json', ROOT)).then(r => r.json()),
    initGeometry(Module, new URL('manifold.wasm', ROOT).href),
  ]);
  state.samples = samples;
  box = loadBox(geometry);
  for (const s of samples) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'chip'; b.dataset.lock = ''; b.textContent = s.title;
    b.onclick = () => { $('#prompt').value = s.prompt; $('#prompt').dispatchEvent(new Event('input')); generate(null); };
    $('#examples').append(b);
  }
  rebuild();
  document.body.classList.add('ready');
}

main().catch(e => { console.error(e); $('#status').textContent = 'The 3D box could not load in this browser.'; });
