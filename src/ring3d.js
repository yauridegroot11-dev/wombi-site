/* ------------------------------------------------------------------
   Wombi ring, in 3D.
   A stainless band with a silver liner, the press button, the
   microphone and the light. Drag to turn it. Press the button and the
   light comes on while gold "words" leave the microphone and drift
   up into the sky.
   Built to src/ring3d.js -> ring3d.min.js with esbuild (see README in
   the commit message). Units are millimetres.
------------------------------------------------------------------ */
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Vector2, Vector3, LatheGeometry, Mesh,
  MeshPhysicalMaterial, MeshStandardMaterial, CylinderGeometry, CapsuleGeometry, SphereGeometry,
  TorusGeometry, BoxGeometry, CanvasTexture, PMREMGenerator, ACESFilmicToneMapping, SRGBColorSpace,
  DoubleSide, BackSide, BufferGeometry, BufferAttribute, Points, PointsMaterial, AdditiveBlending,
  DirectionalLight, Raycaster, Color, Quaternion, MeshBasicMaterial, PlaneGeometry,
} from 'three';

const TAU = Math.PI * 2;
const R_OUT = 12.25, R_SHELL_IN = 10.95, R_LIN_IN = 9.9, R_LIN_OUT = 11.0;
const H_SHELL = 3.2, H_LIN = 3.42;
const MIC_A = 0.5;          // microphone angle from the button, radians
const FINISHES = {
  gold:  { color: 0xEBC27A, rough: 0.2 },
  black: { color: 0x1A1A1C, rough: 0.28 },
  silver:{ color: 0xD9DADC, rough: 0.16 },
  rose:  { color: 0xE8B49C, rough: 0.2 },
};

// Rounded rectangle in (r, y), counter-clockwise, for the lathe.
// c = [bottom-inner, bottom-outer, top-outer, top-inner] corner radii.
function profile(r0, r1, h, c, steps = 10) {
  const pts = [];
  const arc = (cx, cy, rad, a0, a1) => {
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (a1 - a0) * (i / steps);
      pts.push(new Vector2(cx + rad * Math.cos(a), cy + rad * Math.sin(a)));
    }
  };
  arc(r1 - c[1], -h + c[1], c[1], -Math.PI / 2, 0);
  arc(r1 - c[2],  h - c[2], c[2], 0, Math.PI / 2);
  arc(r0 + c[3],  h - c[3], c[3], Math.PI / 2, Math.PI);
  arc(r0 + c[0], -h + c[0], c[0], Math.PI, Math.PI * 1.5);
  pts.push(pts[0].clone());
  return pts;
}

function glowSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0.0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.22, 'rgba(255,255,255,1)');
  grd.addColorStop(0.32, 'rgba(255,255,255,0.5)');
  grd.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grd.addColorStop(1.0, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; return t;
}

// Text (and the kangaroo) as an alpha mask wrapped around a cylinder.
function engraveTexture(draw, w = 4096, h = 512) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; g.strokeStyle = '#fff';
  draw(g, w, h);
  const t = new CanvasTexture(c); t.anisotropy = 8; return t;
}

// Wrap a canvas around a cylinder of radius r and height hgt without
// stretching it, centred on the far side (u = 0.5). Edges clamp to clear.
function fitWrap(tex, r, hgt) {
  const img = tex.image, f = (img.width * hgt / img.height) / (TAU * r), rep = 1 / f;
  tex.repeat.set(rep, 1); tex.offset.set(0.5 - 0.5 * rep, 0);
}

// A small photo studio for the metal to reflect: a dark warm room, a big
// softbox overhead, a tall strip on the left, a warm light behind on the
// right and a low fill in front.
function studio() {
  const env = new Scene();
  const room = new Mesh(new SphereGeometry(30, 32, 16), new MeshBasicMaterial({ color: new Color(0.03, 0.025, 0.018), side: BackSide }));
  env.add(room);
  const panel = (w, h, rgb, pos, look) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(...rgb), side: DoubleSide }));
    m.position.set(...pos); m.lookAt(...look); env.add(m);
  };
  panel(26, 26, [3.2, 3.1, 2.9], [0, 20, 0], [0, 0, 0]);          // overhead
  panel(8, 22, [2.2, 2.15, 2.0], [-20, 2, 4], [0, 0, 0]);         // left strip
  panel(10, 14, [1.6, 1.2, 0.56], [18, 4, -12], [0, 0, 0]);       // warm, behind right
  panel(16, 5, [0.7, 0.68, 0.63], [0, 1, 22], [0, 0, 0]);         // front fill
  return env;
}

const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const wrapPi = a => { a = (a + Math.PI) % TAU; if (a < 0) a += TAU; return a - Math.PI; };

export async function mountRing(stage, opts = {}) {
  const o = Object.assign({
    finish: 'gold', interactive: true, engrave: true, number: '001',
    markSrc: null, spin: -0.35, tilt: 0.28, background: null, onFocus: null, still: false,
    camDist: 1, lookY: 0, playFor: 0, ledOn: false,
  }, opts);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const canvas = document.createElement('canvas');
  canvas.className = 'ring-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  let renderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: !o.background, preserveDrawingBuffer: !!o.still, powerPreference: 'high-performance' });
  } catch (e) { return null; }
  stage.prepend(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, o.still ? 3 : 2));
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  if (o.background) renderer.setClearColor(new Color(o.background), 1); else renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio(), 0.02).texture;
  const key = new DirectionalLight(0xFFE2B0, 0.6); key.position.set(-30, 50, 40); scene.add(key);

  const camera = new PerspectiveCamera(30, 1, 1, 400);
  camera.position.set(0, 14 * o.camDist + o.lookY, 62 * o.camDist); camera.lookAt(0, -0.5 + o.lookY, 0);

  // ---------- materials ----------
  const F = FINISHES[o.finish] || FINISHES.gold;
  const shellMat = new MeshPhysicalMaterial({ color: F.color, metalness: 1, roughness: F.rough, clearcoat: 0.35, clearcoatRoughness: 0.12 });
  const linerMat = new MeshPhysicalMaterial({ color: 0xDADCDF, metalness: 1, roughness: 0.14 });
  const darkMat  = new MeshStandardMaterial({ color: 0x0E0D0C, metalness: 0.4, roughness: 0.45 });
  const gapMat   = new MeshStandardMaterial({ color: 0x050505, metalness: 0.2, roughness: 0.8 });
  const ledMat   = new MeshStandardMaterial({ color: 0x1b1712, emissive: 0xFACE5C, emissiveIntensity: 0, roughness: 0.3 });

  // ---------- the ring ----------
  const tiltG = new Group(); scene.add(tiltG);
  const spinG = new Group(); tiltG.add(spinG);
  const SEG = 256;
  spinG.add(new Mesh(new LatheGeometry(profile(R_SHELL_IN, R_OUT, H_SHELL, [0.12, 0.62, 0.62, 0.12]), SEG), shellMat));
  spinG.add(new Mesh(new LatheGeometry(profile(R_LIN_IN, R_LIN_OUT, H_LIN, [0.75, 0.1, 0.1, 0.75]), SEG), linerMat));

  const anchor = (angle, child) => { const a = new Group(); a.rotation.y = angle; a.add(child); spinG.add(a); return a; };

  // Button: a domed disc on the outer face, with a shadow gap around it.
  const btn = new Group(); btn.position.set(0, -0.55, R_OUT - 0.08);
  const cap = new Mesh(new CylinderGeometry(1.5, 1.58, 0.5, 64), shellMat);
  cap.rotation.x = Math.PI / 2; btn.add(cap);
  const dome = new Mesh(new SphereGeometry(1.5, 48, 16, 0, TAU, 0, 0.42), shellMat);
  dome.scale.set(1, 0.55, 1); dome.rotation.x = Math.PI / 2; dome.position.z = 0.25 - 1.5 * Math.cos(0.42) * 0.55 + 0.02;
  btn.add(dome);
  const gap = new Mesh(new TorusGeometry(1.66, 0.11, 12, 64), gapMat); gap.position.z = 0.02; btn.add(gap);
  const btnPush = new Group(); btnPush.add(btn);
  anchor(0, btnPush);

  // Microphone grille (a dark pill) and the light just above it.
  const mic = new Group(); mic.position.set(0, 0.55, R_OUT - 0.05);
  const pill = new Mesh(new CapsuleGeometry(0.5, 1.0, 8, 24), darkMat); pill.scale.set(1, 1, 0.3); mic.add(pill);
  const pillRim = new Mesh(new CapsuleGeometry(0.62, 1.0, 8, 24), gapMat); pillRim.scale.set(1, 1, 0.2); pillRim.position.z = -0.04; mic.add(pillRim);
  anchor(MIC_A, mic);
  const led = new Mesh(new SphereGeometry(0.24, 24, 12), ledMat); led.scale.set(1, 1, 0.45);
  const ledG = new Group(); ledG.position.set(0, 2.05, R_OUT - 0.02); ledG.add(led);
  anchor(MIC_A, ledG);

  // Sensor window on the inside (faces your finger).
  const sens = new Group(); sens.position.set(0, -0.2, R_LIN_IN + 0.06);
  const win = new Mesh(new BoxGeometry(3.4, 1.6, 0.3), new MeshPhysicalMaterial({ color: 0x0b0a09, roughness: 0.08, metalness: 0.2, clearcoat: 1 }));
  sens.add(win);
  anchor(0, sens);

  // Engraving: "wombi" and the kangaroo outside, the number inside.
  let markImg = null;
  if (o.engrave && o.markSrc) {
    markImg = await new Promise(res => { const im = new Image(); im.onload = () => res(im); im.onerror = () => res(null); im.src = o.markSrc; });
  }
  if (o.engrave) {
    try { await document.fonts.load('600 220px Poppins'); } catch (e) {}
    const outTex = engraveTexture((g, w, h) => {
      g.font = '600 260px Poppins, "Helvetica Neue", Arial, sans-serif';
      g.textAlign = 'left'; g.textBaseline = 'middle';
      const word = 'wombi', tw = g.measureText(word).width;
      const mw = markImg ? 300 : 0, mh = markImg ? mw * markImg.height / markImg.width : 0, gapW = markImg ? 50 : 0;
      const total = mw + gapW + tw, x0 = w / 2 - total / 2;
      if (markImg) {
        // white silhouette of the mark
        const t = document.createElement('canvas'); t.width = mw; t.height = Math.round(mh);
        const tg = t.getContext('2d'); tg.drawImage(markImg, 0, 0, mw, mh);
        tg.globalCompositeOperation = 'source-in'; tg.fillStyle = '#fff'; tg.fillRect(0, 0, mw, mh);
        g.drawImage(t, x0, h / 2 - mh / 2);
      }
      g.fillText(word, x0 + mw + gapW, h / 2 + 8);
    });
    const outMat = new MeshPhysicalMaterial({ color: 0x3a2a12, metalness: 0.6, roughness: 0.6, alphaMap: outTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const outCyl = new Mesh(new CylinderGeometry(R_OUT + 0.012, R_OUT + 0.012, 3.6, SEG, 1, true), outMat);
    outCyl.scale.set(1, 1, 1);
    fitWrap(outTex, R_OUT, 3.6);
    spinG.add(outCyl);

    const inTex = engraveTexture((g, w, h) => {
      g.translate(w, 0); g.scale(-1, 1);  // read from inside the ring
      g.font = '500 200px Poppins, "Helvetica Neue", Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('No. ' + o.number, w / 2, h / 2 + 6);
    });
    fitWrap(inTex, R_LIN_IN, 3.0);
    const inMat = new MeshPhysicalMaterial({ color: 0x55585c, metalness: 0.7, roughness: 0.5, alphaMap: inTex, transparent: true, depthWrite: false, side: BackSide, polygonOffset: true, polygonOffsetFactor: -2 });
    spinG.add(new Mesh(new CylinderGeometry(R_LIN_IN - 0.012, R_LIN_IN - 0.012, 3.0, SEG, 1, true), inMat));
  }

  // ---------- particles: words leaving the microphone ----------
  const NP = 700;
  const pPos = new Float32Array(NP * 3), pCol = new Float32Array(NP * 3);
  const pVel = new Float32Array(NP * 3), pLife = new Float32Array(NP), pMax = new Float32Array(NP), pTint = new Float32Array(NP * 3);
  const pGeo = new BufferGeometry();
  pGeo.setAttribute('position', new BufferAttribute(pPos, 3));
  pGeo.setAttribute('color', new BufferAttribute(pCol, 3));
  const pts = new Points(pGeo, new PointsMaterial({ size: 0.6, map: glowSprite(), vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, sizeAttenuation: true }));
  pts.frustumCulled = false;
  scene.add(pts);
  const TINTS = [[1, 0.81, 0.36], [0.88, 0.64, 0.19], [0.96, 0.94, 0.89], [1, 0.81, 0.36]];
  let pHead = 0;
  const tmpV = new Vector3(), nrm = new Vector3(), t1 = new Vector3(), t2 = new Vector3(), up = new Vector3(0, 1, 0);
  function emitWave(strength = 1) {
    mic.getWorldPosition(tmpV);
    nrm.set(0, 0, 1).applyQuaternion(mic.getWorldQuaternion(new Quaternion()));
    t1.crossVectors(nrm, up).normalize(); t2.crossVectors(nrm, t1).normalize();
    const n = 34, phase = Math.random() * TAU;
    for (let k = 0; k < n; k++) {
      const i = pHead; pHead = (pHead + 1) % NP;
      const a = phase + (k / n) * TAU, sp = (10 + Math.random() * 4) * strength;
      const ca = Math.cos(a) * 0.9, sa = Math.sin(a) * 0.9;
      pPos[i * 3] = tmpV.x + nrm.x * 0.4; pPos[i * 3 + 1] = tmpV.y + nrm.y * 0.4; pPos[i * 3 + 2] = tmpV.z + nrm.z * 0.4;
      pVel[i * 3]     = (nrm.x * 0.6 + t1.x * ca + t2.x * sa) * sp;
      pVel[i * 3 + 1] = (nrm.y * 0.6 + t1.y * ca + t2.y * sa) * sp;
      pVel[i * 3 + 2] = (nrm.z * 0.6 + t1.z * ca + t2.z * sa) * sp;
      pMax[i] = pLife[i] = 2.2 + Math.random() * 1.6;
      const tc = TINTS[(Math.random() * TINTS.length) | 0];
      pTint[i * 3] = tc[0]; pTint[i * 3 + 1] = tc[1]; pTint[i * 3 + 2] = tc[2];
    }
  }
  function stepParticles(dt) {
    const damp = Math.pow(0.4, dt);
    for (let i = 0; i < NP; i++) {
      if (pLife[i] <= 0) { pCol[i * 3] = pCol[i * 3 + 1] = pCol[i * 3 + 2] = 0; continue; }
      pLife[i] -= dt;
      const k = Math.max(0, pLife[i] / pMax[i]);
      // slow down, then rise like the sky
      pVel[i * 3] *= damp; pVel[i * 3 + 2] *= damp; pVel[i * 3 + 1] = pVel[i * 3 + 1] * damp + 9 * dt;
      pPos[i * 3] += pVel[i * 3] * dt; pPos[i * 3 + 1] += pVel[i * 3 + 1] * dt; pPos[i * 3 + 2] += pVel[i * 3 + 2] * dt;
      const f = Math.min(1, (1 - k) * 8) * k;   // quick fade in, slow fade out
      pCol[i * 3] = pTint[i * 3] * f * 0.8; pCol[i * 3 + 1] = pTint[i * 3 + 1] * f * 0.8; pCol[i * 3 + 2] = pTint[i * 3 + 2] * f * 0.8;
    }
    pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
  }

  // LED glow halo
  const halo = new Points(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(3), 3)),
    new PointsMaterial({ size: 5, map: glowSprite(), color: 0xFACE5C, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending }));
  halo.frustumCulled = false; scene.add(halo);

  // ---------- state ----------
  let spin = o.spin, tilt = o.tilt, spinVel = 0;
  let anim = null;            // { from:{spin,tilt}, to:{spin,tilt}, t, dur, then }
  let rec = null;             // { t }
  let ledLevel = 0, idleT = 0, demoT = reduced ? Infinity : 3.2, visible = false, running = false, raf = 0;
  const REC_LEN = 2.6;

  function goTo(toSpin, toTilt, dur = 1.1, then) {
    const ds = wrapPi(toSpin - spin);
    anim = { s0: spin, s1: spin + ds, t0: tilt, t1: toTilt, t: 0, dur: reduced ? 0.001 : dur, then };
    spinVel = 0;
  }
  // hold = true keeps recording until release(); otherwise a held press of REC_LEN is played
  function record(hold = false) {
    if (rec) { if (hold) { rec.hold = true; rec.end = Infinity; } return; }
    rec = { t: 0, waveT: 0, hold, end: hold ? Infinity : REC_LEN };
  }
  function release() {
    if (rec && rec.hold) { rec.hold = false; rec.end = Math.max(rec.t, 0.5); }
  }

  const FEATURES = {
    button:   { spin: -0.0,  tilt: 0.12, play: true },
    mic:      { spin: -MIC_A, tilt: 0.12, play: true },
    light:    { spin: -MIC_A, tilt: 0.34, light: true },
    engraving:{ spin: Math.PI, tilt: 0.1 },
    inside:   { spin: 0.0,  tilt: 0.95 },
  };
  function focus(name) {
    const f = FEATURES[name]; if (!f) return;
    idleT = 0; demoT = reduced ? Infinity : 14;
    goTo(f.spin, f.tilt, 1.1, () => { if (f.play) record(); if (f.light) { rec = null; record(); } });
    o.onFocus && o.onFocus(name);
  }

  // Hotspot markers that follow the ring
  const markers = [];
  const spots = [
    { name: 'button', obj: btn, n: new Vector3(0, 0, 1) },
    { name: 'mic', obj: mic, n: new Vector3(0, 0, 1) },
    { name: 'light', obj: ledG, n: new Vector3(0, 0, 1) },
  ];
  if (o.interactive) {
    for (const s of spots) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ring-spot'; b.dataset.spot = s.name;
      b.setAttribute('aria-label', s.name === 'button' ? 'Hold the button' : s.name === 'mic' ? 'The microphone' : 'The light');
      if (s.name === 'button') {
        b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); idleT = 0; demoT = reduced ? Infinity : 12; record(true); o.onFocus && o.onFocus('button'); });
        const let_go = () => release();
        b.addEventListener('pointerup', let_go); b.addEventListener('pointercancel', let_go);
        b.addEventListener('click', e => { if (e.detail === 0) focus(s.name); });  // keyboard
      } else b.addEventListener('click', () => focus(s.name));
      stage.appendChild(b); markers.push({ el: b, ...s });
    }
  }

  // ---------- input ----------
  const ray = new Raycaster(), ndc = new Vector2();
  if (o.interactive) {
    let down = null, moved = 0, holding = false;
    const hitsButton = e => {
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      return ray.intersectObjects([cap, dome], false).length > 0;
    };
    canvas.addEventListener('pointerdown', e => {
      down = { x: e.clientX, y: e.clientY, t: performance.now() }; moved = 0; anim = null;
      canvas.setPointerCapture(e.pointerId);
      // holding the button records, like the real ring; anywhere else turns it
      holding = hitsButton(e);
      if (holding) { idleT = 0; demoT = reduced ? Infinity : 12; record(true); o.onFocus && o.onFocus('button'); }
      else canvas.classList.add('grabbing');
    });
    canvas.addEventListener('pointermove', e => {
      if (!down || holding) return;
      const dx = e.clientX - down.x, dy = e.clientY - down.y; moved += Math.abs(dx) + Math.abs(dy);
      const k = 0.009;
      spin += dx * k; spinVel = dx * k * 60;
      if (e.pointerType === 'mouse') tilt = Math.max(-0.35, Math.min(1.0, tilt + dy * 0.006));
      down.x = e.clientX; down.y = e.clientY; idleT = 0; demoT = reduced ? Infinity : 12;
    });
    const up = e => {
      if (!down) return;
      canvas.classList.remove('grabbing');
      if (holding) release();
      down = null; holding = false;
    };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  }

  // ---------- size ----------
  function size() {
    const w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // keep the whole ring in frame on narrow screens
    camera.fov = w / h < 0.85 ? 38 : 30;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(size); ro.observe(stage); size();

  // ---------- loop ----------
  let last = performance.now();
  const wp = new Vector3(), wn = new Vector3(), toCam = new Vector3(), q = new Quaternion();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (anim) {
      anim.t += dt; const k = ease(Math.min(1, anim.t / anim.dur));
      spin = anim.s0 + (anim.s1 - anim.s0) * k; tilt = anim.t0 + (anim.t1 - anim.t0) * k;
      if (anim.t >= anim.dur) { const th = anim.then; anim = null; th && th(); }
    } else if (!o.still) {
      spin += spinVel * dt; spinVel *= Math.pow(0.04, dt);
      idleT += dt;
      if (!reduced && idleT > 2.5 && !rec) spin += 0.16 * dt * Math.min(1, (idleT - 2.5) / 2);
      demoT -= dt;
      if (demoT <= 0 && !rec) { demoT = 11; goTo(-MIC_A * 0.5, 0.2, 1.4, record); }
    }
    spinG.rotation.y = spin; tiltG.rotation.x = tilt;
    // gentle float
    tiltG.position.y = (reduced || o.still) ? 0 : Math.sin(now / 1400) * 0.35;

    // recording: button press, light on, waves out of the microphone
    let ledTarget = o.ledOn ? 1 : 0;
    btnPush.position.z = 0;
    if (rec) {
      rec.t += dt;
      const t = rec.t;
      const end = rec.end;
      if (t < end) btnPush.position.z = -0.22;            // held down for as long as it records
      ledTarget = t > 0.12 && t < end ? 0.75 + 0.25 * Math.sin(t * 9) : 0;
      if (!reduced && t > 0.2 && t < end) { rec.waveT -= dt; if (rec.waveT <= 0) { emitWave(); rec.waveT = 0.17; } }
      if (t > end + 0.3) rec = null;
    }
    ledLevel += (ledTarget - ledLevel) * Math.min(1, dt * 14);
    ledMat.emissiveIntensity = ledLevel * 3.2;
    ledG.getWorldPosition(wp);
    halo.geometry.attributes.position.setXYZ(0, wp.x, wp.y, wp.z); halo.geometry.attributes.position.needsUpdate = true;
    halo.material.opacity = ledLevel * 0.9;
    stepParticles(dt);

    renderer.render(scene, camera);

    // markers
    if (markers.length) {
      const r = canvas.getBoundingClientRect(), W = canvas.clientWidth, H = canvas.clientHeight;
      for (const m of markers) {
        m.obj.getWorldPosition(wp);
        m.obj.getWorldQuaternion(q); wn.copy(m.n).applyQuaternion(q);
        toCam.copy(camera.position).sub(wp).normalize();
        const facing = wn.dot(toCam);
        wp.project(camera);
        const x = (wp.x * 0.5 + 0.5) * W, y = (-wp.y * 0.5 + 0.5) * H;
        const off = m.name === 'light' ? -18 : m.name === 'mic' ? 0 : 18;
        m.el.style.transform = `translate3d(${x.toFixed(1)}px, ${(y + off).toFixed(1)}px, 0)`;
        m.el.classList.toggle('show', facing > 0.35 && !rec);
      }
    }
    if (running) raf = requestAnimationFrame(frame);
  }
  function start() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }

  if (o.still) {
    let t = performance.now(); last = t;
    if (o.playFor) { record(); const n = Math.round(o.playFor * 60); for (let k = 0; k < n; k++) { t += 1000 / 60; frame(t); } }
    else frame(t + 16);
    stage.classList.add('ring-ready');
    return { record, focus, start, stop, renderer };
  }

  new IntersectionObserver(es => { visible = es.some(e => e.isIntersecting); (visible && !document.hidden) ? start() : stop(); }, { rootMargin: '120px 0px' }).observe(stage);
  document.addEventListener('visibilitychange', () => { (visible && !document.hidden) ? start() : stop(); });
  stage.classList.add('ring-ready');
  return { record, release, focus, start, stop };
}
