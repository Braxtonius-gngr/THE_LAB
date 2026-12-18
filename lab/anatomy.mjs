// The lab: an empty room with a line of men of every build, for tuning the
// app's figures (figure.mjs with `build`) - general-purpose people, meant
// for every scene once they are polished, not for any one of them (the
// valley is one scene that may take them up; it does not yet). Opened
// from the authenticator (?lab sends the owner here); nothing in it moves
// unless you move it - the camera goes only where you send it, and the
// walk is the only pose that animates (and it pauses).
//
//   - the line: eight builds (figure.mjs `build`: height, mass, muscle, age)
//     from a slight eighteen-year-old to an old man, a heavy man, a big one
//   - poses: standing, walking (in place, on a loop), seated on a block,
//     hung head-down from a beam as the sawyer is in the valley
//   - wear: the loincloth, a shirt, hose, a shirt and hose
//   - looks: the valley's engraving (ink), or plain grey clay (studio)
//   - the anatomy's rest: how far it swings forward off the vertical in each
//     pose, and for the hung man how it falls - swung forward over the
//     belly, or the valley's present flip (turned end for end about the
//     body's depth, which keeps the front out but mirrors left and right)
// The dev overlay's sliders act on every man in the room; a pose or an
// outfit rebuilds the men with the values the sliders hold. Its sliders are
// grouped by part (the weight pouch, the lobes), each part its own tab.
//   - compare: two models side by side, each with its own build, face and
//     slider values (their panels docked at the sides of the view on a wide
//     screen, under it on a phone); the same or different values
//   - faces: each man a face variant of his own, or one for all
//   - None paints the anatomy as the physics proxy: orange see-through,
//     the lobes blue (L) and red (R) with the pouch orange, or opaque brown
//   - every panel and the settings dock fold away for a clear view
import * as THREE from '../assets/vendor/three/three.module.js';
import { valleyKit, KEY_SEAT } from '../assets/intro3d/valley.mjs';
import { buildFigure, buildAnatomy, BODY_HIPS, getAnatomy, updateSleeves, FACE_VARIANTS } from '../assets/intro3d/figure.mjs';
import { FleshSim } from '../assets/intro3d/flesh.mjs';
import { burinTick, engravingMaterial, paperMaterial, BONE } from '../assets/intro3d/burin.mjs';
import { UC_MODE } from '../assets/intro3d/universal-cloth-material.mjs';
import { initDevOverlay, inCm } from '../assets/intro3d/dev-overlay.mjs';
import { loadRodinGeometry, attachRodin, RODIN_BUILD } from '../assets/intro3d/rodin-body.mjs';

const PI = Math.PI, DEG = PI / 180;
const KNEE_BACK = -1;
const SPACING = 96;   // between the men, cm

// ---------- the line ----------
const MEN = [
  { name: '18, slight', build: { height: 0.97, mass: -0.35, muscle: -0.2, age: -0.3 } },
  { name: '30s, fit', build: { height: 1.02, mass: -0.15, muscle: 0.9, age: 0 } },
  { name: '30s, average', build: { height: 1.0, mass: 0.25, muscle: 0.15, age: 0.05 }, beard: true },
  { name: 'Middle age', build: { height: 0.99, mass: 0.55, muscle: 0.1, age: 0.45 }, beard: true, recede: 0.4 },
  { name: 'Elderly', build: { height: 0.95, mass: 0.15, muscle: -0.4, age: 1 }, grey: true, recede: 0.9, beard: true },
  { name: 'Big & tall', build: { height: 1.1, mass: 0.45, muscle: 0.85, age: 0.2 } },
  { name: 'Heavy', build: { height: 1.0, mass: 1, muscle: 0.2, age: 0.3 }, beard: true },
  { name: 'Small', build: { height: 0.88, mass: 0.05, muscle: 0.1, age: 0.1 } },
  // (a body made in Rodin, on this man's skeleton: his poses, his anatomy and
  // its physics on its mesh - see rodin-body.mjs; garments are not yet fitted to it)
  { name: 'Rodin (lean)', build: RODIN_BUILD, rodin: true }
];
let rodinGeo = null;   // (the Rodin body's mesh, once loaded)
// (tightest hold to loosest; see FABRIC in figure.mjs)
const OUTFITS = { compression: { under: 'compression' }, minimal: { brief: true }, hose: { hose: true }, both: { shirt: true, hose: true }, boxerBriefs: { under: 'boxerBriefs' }, longJohns: { under: 'longJohns' }, boxers: { under: 'boxers' }, loin: {}, shirt: { shirt: true }, none: { nude: true } };
// (with no fabric at all - None - the anatomy is drawn as the physics proxy,
// never as a body; in a cloth it can slip out of, it is painted brown)
const bare = () => state.outfit === 'none';
// the anatomy's rest, degrees forward off the body's down: with physics on,
// a bias the tissue leans toward (gravity and the body do the rest); with it
// off, the fixed angle it is held at
const ANIMATED = { walk: 1, jog: 1, rope: 1, jump: 1, climb: 1 };
const REST = { stand: 0, walk: 0, jog: 0, rope: 0, jump: 0, climb: 0, seat: 40, hung: 0 };
const REST_FIXED = { stand: 0, walk: 0, jog: 0, rope: 0, jump: 0, climb: 0, seat: 80, hung: 150 };

const VARS = Object.keys(FACE_VARIANTS);
const state = {
  look: 'ink', pose: 'stand', outfit: 'loin', face: 'auto', focus: -1, frame: 'all', physics: true,
  rest: Object.assign({}, REST), restFixed: Object.assign({}, REST_FIXED),
  // the rest bias of the pouch (the shaft) on its own, when it is unlinked
  // from the lobes' (Link off): each its own slider and its own target in
  // the physics; linked, the pouch takes the lobes' value
  // where his hands go standing: 'behind' (clasped at the small of his back,
  // out of a close-up's way - the default), 'folded' (across his chest) or
  // 'sides' (slack, as they were - in front of the fork from three-quarters)
  hands: 'behind',
  restLink: true, restShaft: Object.assign({}, REST), restShaftFixed: Object.assign({}, REST_FIXED), hungMode: 'physics', paused: false,
  // the GPU cloth's hydrostatic state over the fork, 0 slack to 1 firm (the Firm slider)
  firm: 0.4,
  // Firm (the garment's hydrostatic state) linked to the anatomy's own Gorge
  // (its engorgement): one slider moving both, shown unclothed too - so the
  // state is the body's, and a garment over it shows what it does to it
  firmLink: false,
  // how the outfit is drawn over the anatomy: 'normal', 'semi' (a quarter
  // opaque), 'wire' or 'hidden' - the cloth still carried out by what is
  // under it, on the same uniforms, so the pouch's push reads from inside
  wearView: 'normal',
  // the ghost: each fitted garment again, as it is cut - posed with the man
  // but never carried out - as a wire over the live one (the baseline the
  // push is measured from)
  ghost: false,
  // the garment pushes back on the anatomy (flesh.mjs `press`: compression
  // and adhesion, by the fabric's cling) - on unless switched off
  clothPush: true,
  // Raw: the same anatomy again, in no garment at all - its own physics, the
  // same body and rest bias - as a ghost beside the garment-held one
  compareRaw: false,
  // (None's paint: 'orange' see-through, 'split' lobes blue/red and the
  // pouch orange, 'brown' opaque - nothing bare in a physics test)
  paint: 'orange',
  // (the Rodin man's own anatomy tuning - flesh.mjs's fleshTune: swing and
  // settle as multiples of every man's, and his lean out at rest, radians)
  rodinTune: { sway: 1, damp: 1, rest: 0.1 },
  // (the line's faces: 'auto' each man his own variant, or one for all)
  shape: 'auto',
  // two models side by side, each with its own build, face and values
  compare: false,
  models: [{ man: 2, face: 'plain', params: getAnatomy() }, { man: 2, face: 'square', params: getAnatomy() }]
};
const restOf = () => (state.physics && !(state.pose === 'hung' && state.hungMode === 'valley') ? state.rest : state.restFixed);
const restShaftOf = () => state.restLink ? restOf() : (state.physics && !(state.pose === 'hung' && state.hungMode === 'valley') ? state.restShaft : state.restShaftFixed);

// ---------- renderer, scene ----------
const canvas = document.getElementById('labCanvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
// (a shader this device cannot build shows its own words on screen: a phone
// cannot open a console, and a program that fails is simply not drawn)
const glReport = (() => {
  // (it stays, folded to its title with a tap - the fold kept for next time)
  const FOLD = 'lab_glreport_folded';
  const el = document.createElement('div');
  el.id = 'glReport';
  el.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:100000;max-width:calc(100vw - 12px);background:rgba(40,0,0,.92);color:#ffd9c8;font:10px/1.35 monospace;display:none;border-radius:6px;';
  const head = document.createElement('button');
  head.type = 'button';
  head.style.cssText = 'all:unset;display:block;cursor:pointer;padding:5px 8px;font:bold 10px monospace;color:#ffb3a0;';
  const body = document.createElement('pre');
  body.style.cssText = 'margin:0;padding:0 8px 8px;max-height:42vh;overflow:auto;white-space:pre-wrap;';
  el.append(head, body);
  let folded = false; try { folded = localStorage.getItem(FOLD) === '1'; } catch (e) { /* storage blocked */ }
  let count = 0;
  const show = () => { head.textContent = `${folded ? '▸' : '▾'} GL report (${count})`; body.style.display = folded ? 'none' : ''; el.style.right = folded ? '' : '6px'; };
  head.addEventListener('click', () => { folded = !folded; try { localStorage.setItem(FOLD, folded ? '1' : '0'); } catch (e) { /* storage blocked */ } show(); });
  const seen = new Set();
  const add = t => { if (seen.has(t)) return; seen.add(t); count++; body.textContent += t + '\n'; el.style.display = ''; show(); if (!el.isConnected) document.body.appendChild(el); };
  const gl = renderer.getContext();
  const limits = () => {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    return `${gpu} | attribs ${gl.getParameter(gl.MAX_VERTEX_ATTRIBS)} varyings ${gl.getParameter(gl.MAX_VARYING_VECTORS)} vUniforms ${gl.getParameter(gl.MAX_VERTEX_UNIFORM_VECTORS)} fUniforms ${gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS)} vTex ${gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS)}`;
  };
  renderer.debug.checkShaderErrors = true;
  renderer.debug.onShaderError = (g, program, vs, fs) => {
    const plog = (g.getProgramInfoLog(program) || '').trim(), vlog = (g.getShaderInfoLog(vs) || '').trim(), flog = (g.getShaderInfoLog(fs) || '').trim();
    const head = (g.getShaderSource(vs) || '').split('\n').filter(l => /^#define (UC_|USE_SKINNING|FLIP)/.test(l)).join(' ');
    add(`SHADER FAILED  ${head}\n program: ${plog.slice(0, 600)}\n vertex: ${vlog.slice(0, 900)}\n fragment: ${flog.slice(0, 600)}`);
    add(limits());
  };
  return { add, limits, el };
})();
// (?probe: the skin's shader built again with one piece of the cloth taken
// out at a time, on a real man's skin - which piece a device chokes on, in
// one screenshot: its table lands in the red panel)
let shaderFails = 0;
{ const was = renderer.debug.onShaderError; renderer.debug.onShaderError = (...a) => { shaderFails++; was(...a); }; }
const PROBES = [
  ['as is', v => v],
  ['no mask', v => v.replace(/#define UC_CUSTOM_MASK\n/, '').replace(/#define UC_MASK \w+\n/, '')],
  ['no sites', v => v.replace('+ ucSites(p)', '')],
  ['no skin matrix', v => v.replace(/mat4 ucSkin = [^;]*;/, 'mat4 ucSkin = mat4(1.0);')],
  ['no mask, no sites', v => v.replace(/#define UC_CUSTOM_MASK\n/, '').replace(/#define UC_MASK \w+\n/, '').replace('+ ucSites(p)', '')],
  ['no cloth at all', null],
];
function runProbe() {
  let skin = null; active()[0].man.traverse(o => { if (!skin && o.userData.skin && o.isSkinnedMesh) skin = o; });
  if (!skin) { glReport.add('probe: no skin mesh found'); return; }
  const base = skin.material, culled = skin.frustumCulled, rows = [];
  skin.frustumCulled = false;
  PROBES.forEach(([name, edit], k) => {
    let m;
    if (edit) {
      m = base.clone(); const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
      m.onBeforeCompile = (sh, r) => { prev.call(m, sh, r); sh.vertexShader = edit(sh.vertexShader); };
      m.customProgramCacheKey = () => key() + '|probe' + k;
    } else m = new THREE.MeshStandardMaterial({ color: 0xb8a28c });
    const before = shaderFails;
    skin.material = m; renderer.render(scene, camera);
    rows.push(`${shaderFails > before ? 'FAIL' : ' ok '}  ${name}`);
  });
  skin.material = base; skin.frustumCulled = culled; dirty = true;
  glReport.add('PROBE (' + (base.type || '') + ')\n' + rows.join('\n'));
}
// (?gl shows the device's limits even when nothing failed)
try { if (new URLSearchParams(location.search).has('gl')) setTimeout(() => glReport.add(glReport.limits()), 2000); } catch (e) { /* fine */ }
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 2, 9000);

const kit = valleyKit();
// (the old man's hair: the hair's own plate, cut lighter)
kit.hairGrey = kit.hair.clone(); kit.hairGrey.userData.burin = true; kit.hairGrey.uniforms.uTone.value = 0.08;

// the studio's clay, one per plate (the ink plates mapped by their kit name)
const clay = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.82, metalness: 0 }, o));
const STUDIO = {
  flesh: clay(0xb8a28c), fleshUV: clay(0xb8a28c), face: clay(0xbda792), skin: clay(0xb8a28c),
  linen: clay(0xd8d2c4), breech: clay(0x6f6457), hair: clay(0x3b332c), hairGrey: clay(0xb3afa8),
  bone: clay(0xe6dccb), raw: clay(0x7c2424), rawUV: clay(0x7c2424), muscle: clay(0x9a4a40), muscleUV: clay(0x9a4a40),
  ink: new THREE.MeshBasicMaterial({ color: 0x17110e }), post: clay(0x5c4a3a), wood: clay(0x5c4a3a), rope: clay(0x8a7a5e),
  areola: clay(0x9a7462), lip: clay(0xae8a78),
  floor: clay(0x34343a), wall: clay(0x45454c)
};
const toStudio = new Map(), toInk = new Map();
Object.keys(kit).forEach(k => { if (STUDIO[k]) { toStudio.set(kit[k], STUDIO[k]); toInk.set(STUDIO[k], kit[k]); } });

// lights for the studio (the ink plates light themselves from their own key)
const hemi = new THREE.HemisphereLight(0xf2ece2, 0x2a2826, 1.1); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff4e6, 2.4);
sun.position.set(-260, 420, -360); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -460, right: 460, top: 300, bottom: -60, near: 50, far: 1400 });
sun.shadow.bias = -0.0006; scene.add(sun); scene.add(sun.target);
const fill = new THREE.DirectionalLight(0xdfe6ff, 0.6); fill.position.set(320, 160, -200); scene.add(fill);

// ---------- the room ----------
const room = new THREE.Group(); scene.add(room);
const W = SPACING * (MEN.length + 1) + 200;
const floorInk = engravingMaterial({ freq: 0.9, angle: 0.5, tone: 0.06, wobble: 0.6, sky: 0.3, keyI: 0.9, axis: [1, 0, 0.35] });
const wallInk = paperMaterial();
const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, 900), floorInk); floor.rotation.x = -PI / 2; floor.position.z = 140; floor.receiveShadow = true; room.add(floor);
const wall = new THREE.Mesh(new THREE.PlaneGeometry(W, 520), wallInk); wall.position.set(0, 260, 190); wall.rotation.y = PI; wall.receiveShadow = true; room.add(wall);
floor.userData.ink = floorInk; floor.userData.studio = STUDIO.floor; wall.userData.ink = wallInk; wall.userData.studio = STUDIO.wall;

// ---------- the men ----------
const seeded = seed => () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
// (the first man on the left as you face the line: the camera looks down +z, so screen-left is +x)
const xOf = i => ((MEN.length - 1) / 2 - i) * SPACING;
function mkSlot(i, x, k) {
  const m = MEN[i];
  const g = new THREE.Group(); g.position.x = x; g.userData.slot = k == null ? i : k; scene.add(g);
  const h = m.build.height;
  // the seat: a block under the thighs, its top at the thighs' undersides
  const seat = new THREE.Mesh(new THREE.BoxGeometry(52 * h, 41 * h, 58 * h), kit.wood);
  seat.position.set(0, 20.5 * h, -6 * h); seat.castShadow = seat.receiveShadow = true; seat.visible = false; g.add(seat);
  // the gallows: two posts and a beam, the ankles roped to it
  const gal = new THREE.Group(); gal.visible = false; g.add(gal);
  const H = 214 * h;
  [-1, 1].forEach(s => { const p = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.6, H + 10, 8), kit.post); p.position.set(s * 44 * h, H / 2, 0); p.castShadow = true; gal.add(p); });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 96 * h, 8), kit.post); beam.position.y = H; beam.rotation.z = PI / 2; beam.castShadow = true; gal.add(beam);
  // the ladder (climbing in place: its rungs run down past him as he climbs)
  const lad = new THREE.Group(); lad.visible = false; lad.position.z = -30 * h; g.add(lad);
  [-1, 1].forEach(s => { const r = new THREE.Mesh(new THREE.BoxGeometry(4, 330 * h, 5), kit.wood); r.position.set(s * 26 * h, 165 * h, 0); r.castShadow = true; lad.add(r); });
  const rungs = []; for (let k = 0; k < 11; k++) { const r = new THREE.Mesh(new THREE.CylinderGeometry(1.7, 1.7, 52 * h, 8), kit.wood); r.rotation.z = PI / 2; r.castShadow = true; lad.add(r); rungs.push(r); }
  // the skipping rope (rebuilt each frame between his hands)
  const rope = new THREE.Mesh(new THREE.BufferGeometry(), kit.rope); rope.visible = false; rope.frustumCulled = false; g.add(rope);
  return { i, k, g, man: null, seat, gal, H, lad, rungs, rope, sim: null };
}
const slots = MEN.map((m, i) => mkSlot(i, xOf(i)));
// the comparison's two models, A on the left as you face them
const CMP_X = 62;
const cmpSlots = [null, null];
function makeCmp(k) {
  const old = cmpSlots[k];
  if (old) { scene.remove(old.g); old.g.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  const s = mkSlot(state.models[k].man, k ? -CMP_X : CMP_X, k); s.g.visible = state.compare; cmpSlots[k] = s;
  // (its place in the world now, before the first pose reads it: the joints'
  // sleeves are laid from it, and a new group's world matrix is stale until a render)
  s.g.updateMatrixWorld(true);
  return s;
}
makeCmp(0); makeCmp(1);
const active = () => state.compare ? cmpSlots : slots;
const nameOf = s => s.k != null ? `${'AB'[s.k]} · ${MEN[s.i].name}` : MEN[s.i].name;
const figures = [];   // (the overlay's live list - refilled in place on a rebuild)
const cmpFigs = [[], []];   // (each model's, likewise)

// (a man's face variant: a model's own, or the line's pick - each his own by default)
const faceVarOf = s => s.k != null ? state.models[s.k].face : (state.shape === 'auto' ? VARS[s.i % VARS.length] : state.shape);
function build(s) {
  const m = MEN[s.i], i = s.i;
  if (s.man) { s.g.remove(s.man); s.man.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  const man = buildFigure(kit, seeded(101 + i * 7), Object.assign({
    build: m.build, beard: !!m.beard, recede: m.recede || 0, hairMat: m.grey ? kit.hairGrey : kit.hair,
    // (every man the sliders' values exactly - no per-man scatter, so the
    // line compares; a model its own panel's)
    anatomy: s.k != null ? Object.assign({}, state.models[s.k].params) : getAnatomy(),
    face: state.face === 'valley' ? 'valley' : undefined, faceVar: faceVarOf(s)
  }, OUTFITS[state.outfit]));
  const u = man.userData;
  if (u.pouch) { u.pouch0 = u.pouch.position.clone(); }
  // the ropes round his ankles, for the gallows
  u.ropes = ['l', 'r'].map(k => { const r = new THREE.Mesh(new THREE.TorusGeometry(6.4, 0.9, 6, 12), kit.rope); r.position.y = 2; r.rotation.x = PI / 2; r.visible = false; u.legs[k].foot.add(r); return r; });
  s.g.add(man); s.man = man;
  if (m.rodin) {
    if (rodinGeo) attachRodin(man, rodinGeo, { material: kit.flesh, studio: STUDIO.flesh, fleshTune: state.rodinTune });
    else loadRodinGeometry().then(g => { rodinGeo = g; if (s.man === man) rebuildOne(s); }, e => console.error('lab: the Rodin body could not load', e));
  }
  if (u.cloth && u.cloth.setState) u.cloth.setState(state.firm);
  s.sim = u.pouch ? new FleshSim(man) : null;
  u.press = pressOf(u);
  syncRaw(s);
  if (bare()) proxy(man);
  setFaceOf(man);
  applyLook(man);
  return man;
}
// how hard the garment pushes back: a fitted fabric by its cling, a loose
// one at under half of it, none with nothing on (or Cloth push off)
function pressOf(u) { const h = u.hold; return state.clothPush && h && h.cling ? h.cling * (h.fit ? 1 : 0.4) : 0; }
// the raw ghost: the anatomy built again beside his own, from the same
// parameters, simulated as if he wore nothing - the fabric's hold cone, its
// lift and its push all left out - and drawn as a see-through shell over
// everything, so what the garment does to it reads as the gap between the two
const RAW = new THREE.MeshBasicMaterial({ color: 0xff3df0, transparent: true, opacity: 0.35, depthWrite: false, depthTest: false, side: THREE.DoubleSide });
function syncRaw(s) {
  if (s.raw) { s.raw.g.removeFromParent(); s.raw = null; }
  const u = s.man && s.man.userData, P = u && u.pouch;
  if (!state.compareRaw || !P || !s.sim || !P.children[0]) return;
  const g = new THREE.Group(); g.position.copy(P.position); g.scale.copy(P.scale);
  P.parent.add(g); buildAnatomy(g, RAW, P.children[0].userData.params);
  g.traverse(o => { o.userData.rawGhost = true; if (o.isMesh) { o.renderOrder = 3; if (o.userData.outline) o.visible = false; else o.material = RAW; } });
  const ud = Object.create(u, { pouch: { value: g }, support: { value: 180 }, lift: { value: 0 }, press: { value: 0 }, swing: { value: null, writable: true } });
  const sim = new FleshSim({ userData: ud, getWorldScale: v => s.man.getWorldScale(v) });
  s.raw = { g, sim };
}
function setCompareRaw(on) {
  state.compareRaw = on;
  const b = document.getElementById('rawCmp'); if (b) b.classList.toggle('on', on);
  active().forEach(syncRaw); pose(0, true);
}
function setClothPush(on) {
  state.clothPush = on;
  const b = document.getElementById('clothPush'); if (b) { b.classList.toggle('on', on); b.textContent = 'Cloth push ' + (on ? 'on' : 'off'); }
  active().forEach(s => { if (s.man) s.man.userData.press = pressOf(s.man.userData); }); awake = 1; pose(0);
}
// the garment's hydrostatic state on every man (and the Firm slider)
function setFirm(v) {
  state.firm = Math.round(Math.min(1, Math.max(0, v)) * 100) / 100;
  active().forEach(s => { const c = s.man && s.man.userData.cloth; if (c && c.setState) c.setState(state.firm); });
  const fa = document.getElementById('firmA'); if (fa && +fa.value !== state.firm) fa.value = state.firm;
  const fo = document.getElementById('firmO'); if (fo) fo.textContent = state.firm.toFixed(2);
  dirty = true;
}
// (linked: the anatomy's Gorge set to the same state, through every panel's
// own slider - so the panel shows it, the clamp holds it and the men rebuild)
function gorgeTo(v) {
  document.querySelectorAll('.dev-anatomy-panel input[data-key="gorge"]').forEach(sl => {
    const g = Math.round(v * 100); if (+sl.value === g) return;
    sl.value = g; sl.dispatchEvent(new Event('input'));
  });
}
let onChangeSeat = null, seatTimer = 0;
// the face: by the pose unless one is picked - calm standing, walking or
// seated; effort in a jog, a skip, a jump or a climb; strain hung head down
// ('valley': the valley's own head, its scream, for comparison - a rebuild)
const faceFor = () => state.face !== 'auto' ? state.face : ({ jog: 'effort', rope: 'effort', jump: 'effort', climb: 'effort', hung: 'pain' })[state.pose] || 'calm';
function setFaceOf(man) { if (man.userData.setFace && state.face !== 'valley') man.userData.setFace(faceFor()); }
function buildAll() {
  figures.length = 0; cmpFigs.forEach(a => { a.length = 0; });
  slots.forEach(s => { s.g.visible = !state.compare; }); cmpSlots.forEach(s => { s.g.visible = state.compare; });
  active().forEach(s => { const man = build(s); if (man.userData.pouch) (s.k != null ? cmpFigs[s.k] : figures).push(man); });
  pose(0, true);
}
// (one man again - a model whose build or face changed)
function rebuildOne(s) {
  const man = build(s), list = s.k != null ? cmpFigs[s.k] : figures;
  const at = list.indexOf(man); if (s.k != null) { list.length = 0; if (man.userData.pouch) list.push(man); } else if (at < 0 && man.userData.pouch) list.push(man);
  pose(0, true);
}

// ---------- None: the anatomy as a physics proxy ----------
// (with no fabric the lab draws the anatomy as see-through debug shapes - the
// mass, the shaft, the lobes - moving exactly as the simulation moves them,
// in either look: it is a readout of the physics, not a body)
const proxyMat = (c, e) => new THREE.MeshStandardMaterial({ color: c, emissive: e, transparent: true, opacity: 0.5, depthWrite: false, roughness: 0.6 });
const wireMat = c => new THREE.MeshBasicMaterial({ color: c, wireframe: true, transparent: true, opacity: 0.55 });
const PROXY = { orange: proxyMat(0xff7a1a, 0x5a2200), L: proxyMat(0x2f7bff, 0x0a2260), R: proxyMat(0xff2f2f, 0x5a0808) };
const PROXY_WIRE = { orange: wireMat(0xffb070), L: wireMat(0x8fb8ff), R: wireMat(0xff9a9a) };
// (brown: opaque paint, no wire - what the cloth's slip paint is in a garment)
// (the ink look has no lights: there it is a flat paint; the studio lights it)
const BROWN = { ink: new THREE.MeshBasicMaterial({ color: 0x5b4030 }), studio: new THREE.MeshStandardMaterial({ color: 0x5b4030, roughness: 0.9 }) };
function proxy(man) {
  const P = man.userData.pouch; if (!P) return;
  const brown = state.paint === 'brown';
  P.traverse(o => {
    if (!o.isMesh || o.userData.wire === true) return;
    if (o.userData.outline) { o.visible = false; o.userData.ink = o.userData.studio = null; o.userData.proxyHidden = true; return; }
    const part = state.paint === 'split' && o.userData.side ? o.userData.side : 'orange';
    const ink = brown ? BROWN.ink : PROXY[part], studio = brown ? BROWN.studio : PROXY[part];
    o.material = state.look === 'studio' ? studio : ink; o.userData.ink = ink; o.userData.studio = studio;
    if (!o.userData.wire) { const w = new THREE.Mesh(o.geometry, PROXY_WIRE[part]); w.userData.wire = true; o.userData.wire = w; o.add(w); }
    const w = o.userData.wire; w.material = PROXY_WIRE[part]; w.userData.ink = w.userData.studio = PROXY_WIRE[part]; w.visible = !brown; w.userData.proxyHidden = brown;
  });
}
function setPaint(p) { state.paint = p; if (bare()) active().forEach(s => { proxy(s.man); applyLook(s.man); }); dirty = true; }

// ---------- looks ----------
function applyLook(root) {
  const studio = state.look === 'studio';
  root.traverse(o => {
    if (!o.isMesh || o.userData.ghostOf || o.userData.rawGhost) return;
    if (o.userData.proxyHidden) { o.visible = false; return; }
    if (o.userData.wire === true) { o.visible = true; return; }
    if (o.userData.outline) { o.visible = !studio; return; }
    // (the GPU cloth: its ink plate and a studio clay on the same uniforms)
    if (o.userData.ucm && !o.userData.ink) { o.userData.ink = o.material; o.userData.studio = o.userData.ucm.twin(STUDIO[o.userData.studioKey] || STUDIO.linen).material; }
    if (o.userData.ink) { o.material = studio ? o.userData.studio : o.userData.ink; o.castShadow = o.receiveShadow = studio; return; }
    // (a mesh built since the last switch carries whichever plate it was
    // made with: find its ink plate either way)
    if (!o.userData.inkMat) o.userData.inkMat = toInk.get(o.material) || o.material;
    const ink = o.userData.inkMat;
    o.material = studio ? (toStudio.get(ink) || STUDIO[ink.userData && ink.userData.studioKey] || STUDIO.flesh) : ink;
    o.castShadow = o.receiveShadow = studio;
  });
  applyWearView(root);
}
// the garment view over the look: a see-through or wire twin of each
// garment's material (a cloth's on its own uniforms - the same push and the
// same normal - a plain one's skinned as it is), or the garment away; the
// anatomy under a fitted brief, not drawn in the normal view, shown
const WEAR_VIEWS = ['normal', 'semi', 'wire', 'heat', 'hidden'];
const WEAR_LABEL = { normal: 'Normal', semi: 'See-through', wire: 'Wire', heat: 'Heat', hidden: 'Hidden' };
// Heat: a fitted garment coloured by how far the cloth carried it out at
// each point (the shader's own push, ucLift, over its full depth): blue
// where it lies as cut, through green and yellow, to red at the full depth
// (laid over the cloth's own patch - a clone keeps no onBeforeCompile, so
// the twin is made first and its compile wrapped)
function heatMat(ucm) {
  const m = ucm.twin(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide })).material;
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey.bind(m);
  m.onBeforeCompile = (sh, r) => {
    prev.call(m, sh, r);
    sh.vertexShader = 'varying float vHeat;\n' + sh.vertexShader.replace('#include <project_vertex>', 'vHeat = ucLift / max(u_maxDepth, 1e-3);\n#include <project_vertex>');
    sh.fragmentShader = 'varying float vHeat;\n' + sh.fragmentShader.replace('vec4 diffuseColor = vec4( diffuse, opacity );',
      'float ht = clamp(vHeat, 0.0, 1.0);\n  vec3 heat = ht < 0.5 ? mix(vec3(0.10, 0.25, 0.85), vec3(0.15, 0.85, 0.35), ht * 2.0) : mix(vec3(0.15, 0.85, 0.35), vec3(0.95, 0.15, 0.10), ht * 2.0 - 1.0);\n  vec4 diffuseColor = vec4( heat, opacity );');
  };
  m.customProgramCacheKey = () => key() + '|lab-heat-1';
  return m;
}
function wearMat(o, view) {
  const studio = state.look === 'studio';
  // (a garment the cloth does not carry has no push to show: see-through)
  if (view === 'heat' && !o.userData.ucm) view = 'semi';
  const key = view + (studio ? 's' : 'i');
  const cache = o.userData.wearMats || (o.userData.wearMats = {});
  if (cache[key]) return cache[key];
  if (view === 'heat') return (cache[key] = heatMat(o.userData.ucm));
  const base = view === 'wire'
    ? new THREE.MeshBasicMaterial({ color: studio ? 0xe8dcc0 : 0x2a1d17, wireframe: true })
    : new (studio ? THREE.MeshStandardMaterial : THREE.MeshBasicMaterial)({ color: studio ? 0xd8d2c4 : 0x8a7a68, transparent: true, opacity: 0.25, depthWrite: false, side: THREE.DoubleSide });
  return (cache[key] = o.userData.ucm ? o.userData.ucm.twin(base).material : base);
}
const GHOST = new THREE.MeshBasicMaterial({ color: 0x35c8ff, wireframe: true, transparent: true, opacity: 0.55, depthWrite: false });
function applyWearView(root) {
  const v = state.wearView, cut = [];
  root.traverse(o => {
    if (o.userData.ghostOf) { o.visible = state.ghost && o.userData.ghostOf.visible; return; }
    if (o.userData.rawGhost) return;
    if (state.ghost && o.isSkinnedMesh && o.userData.garment && o.userData.ucm && !o.userData.outline && !o.userData.ghost) cut.push(o);
    if (o.userData.cloth && o.userData.cloth.covers && o.userData.pouch) o.userData.pouch.visible = v !== 'normal';
    if (!o.isMesh || !o.userData.garment) return;
    if (o.userData.outline) { if (v !== 'normal') o.visible = false; return; }
    if (v === 'hidden') { if (o.userData.wearWas == null) o.userData.wearWas = o.visible; o.visible = false; return; }
    if (o.userData.wearWas != null) { o.visible = o.userData.wearWas; o.userData.wearWas = null; }
    if (v === 'normal') return;
    o.material = wearMat(o, v); o.castShadow = false;
  });
  // (the ghost: the same geometry and bones, a plain wire - so it is posed
  // as the garment is and lies where the garment would without the push)
  cut.forEach(o => {
    const g = new THREE.SkinnedMesh(o.geometry, GHOST);
    g.frustumCulled = false; g.renderOrder = 2; g.userData.ghostOf = o;
    g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale);
    o.parent.add(g); g.bind(o.skeleton, o.bindMatrix);
    o.userData.ghost = g;
  });
}
function setGhost(on) {
  state.ghost = on;
  const b = document.getElementById('ghost'); if (b) b.classList.toggle('on', on);
  applyLook(scene); dirty = true;
}
function setWearView(v) {
  state.wearView = v;
  const b = document.getElementById('wearView'); if (b) { b.textContent = 'Garment: ' + WEAR_LABEL[v]; b.classList.toggle('on', v !== 'normal'); }
  applyLook(scene); dirty = true;
}
function setLook(look) {
  state.look = look;
  const studio = look === 'studio';
  renderer.toneMapping = studio ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = studio;
  scene.background = studio ? new THREE.Color(0x2b2b30) : BONE.clone();
  [hemi, sun, fill].forEach(l => { l.visible = studio; });
  applyLook(scene);
  dirty = true;
}

// ---------- poses ----------
function rest(u) {
  u.hips.position.y = BODY_HIPS; u.hips.rotation.set(0, 0, 0); u.neck.rotation.set(0, 0, 0); u.head.rotation.set(0, 0, 0);
  ['l', 'r'].forEach(s => {
    u.arms[s].sh.rotation.set(0, 0, 0); u.arms[s].el.rotation.set(0, 0, 0); u.arms[s].hand.rotation.set(0, 0, 0);
    u.legs[s].hip.rotation.set(0, 0, 0); u.legs[s].kn.rotation.set(0, 0, 0); u.legs[s].foot.rotation.set(0, 0, 0);
  });
  if (u.pouch) { u.pouch.position.copy(u.pouch0); u.pouch.rotation.set(0, 0, 0); }
}
// the anatomy held still at its rest (physics off, or the valley's flip):
// the shaft and the lobes back where they were built
function stillFlesh(u) {
  const g = u.pouch && u.pouch.children[0]; if (!g) return;
  const d = g.userData;
  if (d.bendShaft) d.bendShaft(null);
  else if (d.shaft) { d.shaft.quaternion.identity(); d.shaft.position.set(0, 0, 0); }
  (d.lobes || []).forEach(l => { if (l.userData.p0) l.position.copy(l.userData.p0); });
  if (d.updateSac) d.updateSac();
  // (no swing: the cloth hangs at its rest)
  u.swing = null;
}
// the standing man's hands, by the Hands chip ([sh x, y, z, elbow] for his
// left; the right mirrored - see state.hands)
const HANDS = { behind: [-0.42, 1.25, 0.08, 1.5], folded: [0.0, 1.35, 0.55, 1.9] };
function standHands(u, tilt) {
  const a = HANDS[state.hands]; if (!a) return;
  u.arms.l.sh.rotation.set(a[0], a[1], a[2] - tilt); u.arms.r.sh.rotation.set(a[0], -a[1], -a[2] - tilt);
  u.arms.l.el.rotation.x = a[3]; u.arms.r.el.rotation.x = a[3];
}
// (age carries the head forward and eases the knees; the face is lifted
// back to look ahead)
function posture(u, kneeToo) {
  const a = Math.max(0, (u.build && u.build.age) || 0);
  u.neck.rotation.x += -0.3 * a; u.head.rotation.x += 0.24 * a;
  if (kneeToo) { ['l', 'r'].forEach(s => { u.legs[s].hip.rotation.x += 0.1 * a; u.legs[s].kn.rotation.x += KNEE_BACK * 0.16 * a; u.legs[s].foot.rotation.x += 0.06 * a; }); u.hips.position.y -= 1.6 * a; }
}
const swayOf = u => { const g = u.pouch && u.pouch.children[0]; return (g && g.userData.sway) || 1; };
const clamp01 = x => Math.max(0, Math.min(1, x));
const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
// a crouch c 0..1: the hips sink, thighs forward, knees and ankles fold, the
// trunk leans over the knees (the legs turned back to keep the shins upright)
function crouch(u, c) {
  u.hips.position.y -= 24 * c;
  u.hips.rotation.x = -0.42 * c;
  ['l', 'r'].forEach(k => { u.legs[k].hip.rotation.x = 1.15 * c + 0.42 * c; u.legs[k].kn.rotation.x = KNEE_BACK * 1.9 * c; u.legs[k].foot.rotation.x = 0.33 * c; });
}

function poseMan(s, t) {
  const man = s.man, u = man.userData, h = MEN[s.i].build.height, P = state.pose;
  man.rotation.set(0, 0, 0); man.position.set(0, 0, 0);
  rest(u);
  s.seat.visible = P === 'seat'; s.gal.visible = P === 'hung'; s.lad.visible = P === 'climb'; s.rope.visible = P === 'rope';
  u.ropes.forEach(r => { r.visible = P === 'hung'; });
  const restA = restOf()[P] * DEG, restS = restShaftOf()[P] * DEG;
  const ph0 = s.i * 0.37;   // (each man a little out of step with the next)
  if (P === 'stand') {
    // at ease, his weight on one leg: the free hip dropped and that knee
    // eased forward, the arms slack at his sides
    const tilt = -0.12;
    u.hips.position.y = BODY_HIPS - 1.8; u.hips.rotation.z = tilt;
    u.arms.l.sh.rotation.set(0.06, 0, 0.1 - tilt); u.arms.r.sh.rotation.set(0.1, 0, -0.12 - tilt);
    u.arms.l.el.rotation.x = 0.28; u.arms.r.el.rotation.x = 0.35;
    standHands(u, tilt);
    u.legs.l.hip.rotation.set(0.24, 0, 0.05 - tilt); u.legs.l.kn.rotation.x = KNEE_BACK * 0.45; u.legs.l.foot.rotation.x = -0.28;
    u.legs.r.hip.rotation.set(-0.03, 0, -0.03 - tilt);
    posture(u, true);
  } else if (P === 'walk') {
    // a walk in place: the legs' swing, the knee folding behind, the arms
    // against the legs, the hips' rise and turn
    const w = (t + ph0) * 2 * PI * 0.85, sn = Math.sin(w), cs = Math.cos(w);
    u.hips.position.y = BODY_HIPS - 2.2 + Math.abs(cs) * 2.0;
    u.hips.rotation.y = sn * 0.07; u.hips.rotation.z = cs * 0.035;
    u.legs.l.hip.rotation.x = sn * 0.46; u.legs.r.hip.rotation.x = -sn * 0.46;
    u.legs.l.kn.rotation.x = KNEE_BACK * (Math.max(0, -cs) * 0.85 + 0.06); u.legs.r.kn.rotation.x = KNEE_BACK * (Math.max(0, cs) * 0.85 + 0.06);
    ['l', 'r'].forEach(k => { u.legs[k].foot.rotation.x = -(u.legs[k].hip.rotation.x + u.legs[k].kn.rotation.x) * 0.7; });
    u.arms.l.sh.rotation.set(-sn * 0.34, 0, 0.08); u.arms.r.sh.rotation.set(sn * 0.34, 0, -0.08);
    u.arms.l.el.rotation.x = 0.3 + Math.max(0, sn) * 0.3; u.arms.r.el.rotation.x = 0.3 + Math.max(0, -sn) * 0.3;
    posture(u, false);
    if (!state.physics && u.pouch) { const k = swayOf(u), q = w - 0.6; u.pouch.rotation.z = Math.sin(q) * 0.07 * k; u.pouch.rotation.x = Math.abs(Math.sin(q)) * 0.05 * k; }
  } else if (P === 'jog') {
    // a jog in place: knees driven up, the shin folding hard behind on the
    // swing, a flight between strides (the whole man off the floor), the
    // trunk a little forward, the arms bent at a right angle, driving
    const w = (t + ph0) * 2 * PI * 1.35, sn = Math.sin(w), cs = Math.cos(w);
    const air = Math.max(0, Math.abs(cs) - 0.55) / 0.45;   // (the flight, at each crossing)
    man.position.y = 4.5 * h * air * air;
    u.hips.position.y = BODY_HIPS - 3.5 + 2.5 * air;
    u.hips.rotation.x = -0.12; u.hips.rotation.y = sn * 0.1; u.hips.rotation.z = cs * 0.04;
    u.legs.l.hip.rotation.x = 0.12 + 0.62 * sn + 0.3 * Math.max(0, sn); u.legs.r.hip.rotation.x = 0.12 - 0.62 * sn + 0.3 * Math.max(0, -sn);
    u.legs.l.kn.rotation.x = KNEE_BACK * (0.2 + 1.55 * Math.max(0, -cs * 0.6 + sn * 0.8)); u.legs.r.kn.rotation.x = KNEE_BACK * (0.2 + 1.55 * Math.max(0, cs * 0.6 - sn * 0.8));
    ['l', 'r'].forEach(k => { u.legs[k].foot.rotation.x = -(u.legs[k].hip.rotation.x + u.legs[k].kn.rotation.x) * 0.55 + 0.2; });
    u.arms.l.sh.rotation.set(-sn * 0.62 + 0.1, 0, 0.12); u.arms.r.sh.rotation.set(sn * 0.62 + 0.1, 0, -0.12);
    u.arms.l.el.rotation.x = 1.45 + sn * 0.15; u.arms.r.el.rotation.x = 1.45 - sn * 0.15;
    u.arms.l.hand.userData.grip(0.7); u.arms.r.hand.userData.grip(0.7);
  } else if (P === 'rope') {
    // skipping: both feet together, a small hop each turn of the rope; up
    // on the toes in the air, the knees giving on the landing; the upper
    // arms close in, the hands out low turning the rope from the wrists
    const f = 2.0, q = ((t + ph0) * f) % 1, airT = 0.42;
    const air = q < airT ? Math.sin(PI * q / airT) : 0, give = q >= airT ? Math.sin(PI * (q - airT) / (1 - airT)) : 0;
    man.position.y = 9 * h * air;
    u.hips.position.y = BODY_HIPS - 4.5 * give;
    ['l', 'r'].forEach(k => { u.legs[k].hip.rotation.x = 0.06 + 0.32 * give; u.legs[k].kn.rotation.x = KNEE_BACK * (0.1 + 0.62 * give); u.legs[k].foot.rotation.x = 0.26 * give - 0.38 * air; });
    u.arms.l.sh.rotation.set(0.25, 0, 0.42); u.arms.r.sh.rotation.set(0.25, 0, -0.42);
    u.arms.l.el.rotation.x = 1.0; u.arms.r.el.rotation.x = 1.0;
    u.arms.l.hand.userData.grip(0.9); u.arms.r.hand.userData.grip(0.9);
    // the rope: through both hands, round the line between them, under his
    // feet while he is in the air (q = airT/2)
    man.updateMatrixWorld(true);
    const hl = new THREE.Vector3(0, -8, 2), hr = new THREE.Vector3(0, -8, 2);
    u.arms.l.hand.localToWorld(hl); u.arms.r.hand.localToWorld(hr); s.g.worldToLocal(hl); s.g.worldToLocal(hr);
    const th = 2 * PI * (q - airT / 2), mid = hl.clone().add(hr).multiplyScalar(0.5), R = mid.y + 4;
    const dir = new THREE.Vector3(0, -Math.cos(th), -Math.sin(th)), pts = [];
    for (let k = 0; k <= 24; k++) { const a = k / 24; pts.push(hl.clone().lerp(hr, a).addScaledVector(dir, R * Math.sin(PI * a) * 0.98)); }
    s.rope.geometry.dispose(); s.rope.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.55, 5, false);
  } else if (P === 'jump') {
    // a standing jump, every 2.6s: settle, crouch with the arms swung back,
    // drive up through the toes, the flight (a true fall: 980 cm/s/s), the
    // landing taken in a deep crouch, and up again
    const T = (t + ph0 * 1.7) % 2.6, Tf = 0.5, v0 = 980 * Tf / 2;
    let c = 0, y = 0, arms = 0;
    if (T < 0.35) { c = 0; arms = 0; }
    else if (T < 0.85) { const k = smooth((T - 0.35) / 0.5); c = 0.75 * k; arms = -k; }
    else if (T < 0.98) { const k = smooth((T - 0.85) / 0.13); c = 0.75 * (1 - k) - 0.12 * k; arms = -1 + 3.6 * k; }
    else if (T < 0.98 + Tf) { const tt = T - 0.98; y = v0 * tt - 490 * tt * tt; c = -0.12 + 0.3 * smooth(tt / Tf); arms = 2.6 - 1.2 * smooth(tt / Tf); }
    else if (T < 1.75) { const k = (T - 0.98 - Tf) / (1.75 - 0.98 - Tf); c = 0.85 * Math.sin(PI * Math.min(1, k * 1.4) * 0.5 + 0.0) * (1 - 0.15 * k); arms = 1.4 - 0.8 * k; }
    else { const k = smooth((T - 1.75) / 0.85); c = 0.72 * (1 - k); arms = 0.6 * (1 - k); }
    man.position.y = y * h;
    if (c >= 0) crouch(u, c); else ['l', 'r'].forEach(k => { u.legs[k].foot.rotation.x = 0.9 * c; });   // (up on the toes)
    u.arms.l.sh.rotation.set(arms, 0, 0.1); u.arms.r.sh.rotation.set(arms, 0, -0.1);
    u.arms.l.el.rotation.x = 0.25 + 0.2 * Math.abs(arms) / 2.6; u.arms.r.el.rotation.x = u.arms.l.el.rotation.x;
  } else if (P === 'climb') {
    // up a ladder in place (the rungs run down past him): one knee driven
    // high to the next rung, near the belly, while the other leg straightens
    // under him; the opposite hand reaching for the rung overhead
    const per = 1.7, q = ((t + ph0) / per) % 1, rise = 60 * h;
    man.position.y = 42 * h;
    s.rungs.forEach((r, k) => { r.position.y = ((k * 30 * h - q * rise) % (330 * h) + 330 * h) % (330 * h); });
    const side = q < 0.5 ? 1 : -1, k2 = (q % 0.5) / 0.5, lift = Math.sin(PI * k2);
    u.hips.rotation.x = -0.1;
    const up = { l: side > 0 ? lift : 0, r: side < 0 ? lift : 0 };
    ['l', 'r'].forEach(k => {
      const L = up[k], base = 0.35 * (1 - (up.l + up.r));
      u.legs[k].hip.rotation.x = 0.1 + 1.55 * L + base; u.legs[k].kn.rotation.x = KNEE_BACK * (0.25 + 2.0 * L + base * 1.4); u.legs[k].foot.rotation.x = 0.4 * L;
    });
    const reachL = side < 0 ? lift : 0, reachR = side > 0 ? lift : 0;
    u.arms.l.sh.rotation.set(2.25 + 0.6 * reachL, 0, 0.12); u.arms.r.sh.rotation.set(2.25 + 0.6 * reachR, 0, -0.12);
    u.arms.l.el.rotation.x = 0.95 - 0.7 * reachL; u.arms.r.el.rotation.x = 0.95 - 0.7 * reachR;
    u.arms.l.hand.userData.grip(1); u.arms.r.hand.userData.grip(1);
  } else if (P === 'seat') {
    // on the block: the thighs out level, the shins down, the hands on the knees
    u.hips.position.y = 53.3;
    ['l', 'r'].forEach(k => { u.legs[k].hip.rotation.x = 1.45; u.legs[k].kn.rotation.x = KNEE_BACK * 1.45; });
    u.legs.l.hip.rotation.z = 0.06; u.legs.r.hip.rotation.z = -0.06;
    u.arms.l.sh.rotation.set(0.95, 0, 0.16); u.arms.r.sh.rotation.set(0.95, 0, -0.16);
    u.arms.l.el.rotation.x = 0.45; u.arms.r.el.rotation.x = 0.45;
    posture(u, false);
  } else if (P === 'hung') {
    // head down from the beam by the ankles, as the sawyer hangs
    man.rotation.z = PI; man.position.y = s.H + 4 * h;
    u.legs.l.hip.rotation.z = 0.36; u.legs.r.hip.rotation.z = -0.36;
    u.legs.l.kn.rotation.x = KNEE_BACK * 0.2; u.legs.r.kn.rotation.x = KNEE_BACK * 0.2;
    u.arms.l.sh.rotation.set(0.1, 0, PI - 0.3); u.arms.r.sh.rotation.set(0.1, 0, -(PI - 0.34));
    u.arms.l.el.rotation.x = 0.38; u.arms.r.el.rotation.x = 0.44;
    u.neck.rotation.x = 0.55;
  }
  // the anatomy: simulated, or held
  if (u.pouch) {
    const valley = P === 'hung' && state.hungMode === 'valley';
    if (valley) { stillFlesh(u); u.pouch.rotation.set(0.14, 0, PI); u.pouch.position.set(0, -13.0, -11.0); }
    else if (!state.physics) {
      stillFlesh(u); const lift = u.lift || 0; if (P !== 'walk') u.pouch.rotation.x = restA + lift; else u.pouch.rotation.x += restA + lift;
      // (the pouch held at its own angle, turned about its root off the lobes')
      const d = u.pouch.children[0] && u.pouch.children[0].userData;
      if (restS !== restA && d && d.bendShaft) d.bendShaft(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), restS - restA));
    }
    else if (s.sim) { s.sim.rest = restA; s.sim.restShaft = restS; }
  }
  updateSleeves(man);
}
let tAnim = 0, awake = 0;
// the hold readout: for the man in focus (or the first), how far the anatomy
// is swung off its rest now, the most over the last three seconds, and how
// far his fabric lets it go
const holdLog = [];
function holdReadout(now) {
  const el = document.getElementById('hold'); if (!el) return;
  const s = active()[Math.max(0, state.focus)], u = s.man.userData, P = u.pouch;
  if (!P || !s.sim || !physicsOn(s)) { el.textContent = state.physics ? '' : 'Physics off: held at the rest angle'; return; }
  const swing = (s.sim.swing || 0) * 180 / Math.PI;
  holdLog.push([now, swing]); while (holdLog.length && now - holdLog[0][0] > 3000) holdLog.shift();
  const peak = Math.max(...holdLog.map(h => h[1]));
  const sup = u.support, fabric = state.outfit === 'both' ? 'Shirt + hose' : (u.hold && u.hold.name) || state.outfit;
  el.textContent = `${STAMP} · ${nameOf(s)} · ${fabric}: swing ${swing.toFixed(0)}° · peak ${peak.toFixed(0)}° (3s) · hold ${!sup || sup >= 180 ? 'none' : sup + '° max'}${u.lift ? ', lifted ' + Math.round(u.lift * 180 / Math.PI) + '°' : ''}`;
}
// the push readout: for the man in focus (or the first) under a fitted
// garment, what the Firm slider is doing to it - the same sums the shader
// does at the shape's crown: its depth at this firmness, less the drape gap
function pushReadout() {
  const el = document.getElementById('push'); if (!el) return;
  const s = active()[Math.max(0, state.focus)], c = s && s.man.userData.cloth;
  const d = c && c.covers && c.debug && c.debug().cloth;
  if (!d) { el.textContent = ''; return; }
  const st = d.u_state, depth = d.u_maxDepth * (0.3 + 0.7 * st), gap = (1 - d.u_clinginess) * d.u_drapeDistance;
  const peak = Math.max(0, depth - gap), wide = d.u_width * (1.5 + (0.8 - 1.5) * st);
  const sw = Math.hypot(d.u_swingVector[0], d.u_swingVector[1]);
  el.textContent = `push · firm ${st.toFixed(2)} · depth ${inCm(depth)} − drape ${inCm(gap)} = peak ${inCm(peak)} (${Math.round(100 * peak / Math.max(d.u_maxDepth, 1e-3))}% of full) · length ${inCm(d.u_length)} · width ${inCm(wide)} · trail ${inCm(sw)}`;
}
// raw against held: for the man in focus, both simulations side by side -
// how far each is swung, and how far the held mass and tip sit from the raw
// ones (cm, his own scale): the garment's whole effect, as numbers
function rawReadout() {
  const el = document.getElementById('rawcmp'); if (!el) return;
  const s = active()[Math.max(0, state.focus)];
  if (!s || !s.raw || !physicsOn(s)) { el.textContent = ''; return; }
  const k = 1 / s.man.getWorldScale(new THREE.Vector3()).x, H = s.sim, R = s.raw.sim;
  const dm = H.p[0].distanceTo(R.p[0]) * k, dt = H.p[1].distanceTo(R.p[1]) * k, dy = (H.p[0].y - R.p[0].y) * k;
  el.textContent = `raw vs held · swing ${((R.swing || 0) * 180 / PI).toFixed(0)}° raw / ${((H.swing || 0) * 180 / PI).toFixed(0)}° held · mass ${inCm(dm)} apart (held ${inCm(Math.abs(dy))} ${dy >= 0 ? 'higher' : 'lower'}) · tip ${inCm(dt)} apart · push ${(s.man.userData.press || 0).toFixed(2)}`;
}
function physicsOn(s) { return state.physics && s.sim && !(state.pose === 'hung' && state.hungMode === 'valley'); }
function pose(dt, fresh) {
  if (ANIMATED[state.pose] && !state.paused) tAnim += dt;
  active().forEach(s => {
    poseMan(s, tAnim);
    if (!physicsOn(s)) return;
    if (fresh) { s.sim.reset(); awake = 2; }   // (let it settle into the new pose under gravity)
    // (the seat and the floor to lie on)
    s.sim.boxes.length = 0;
    if (state.pose === 'seat') { s.seat.updateMatrixWorld(true); s.sim.boxes.push(new THREE.Box3().setFromObject(s.seat)); }
    if (s.sim.step(fresh ? 0 : dt)) awake = 0.6;
    if (s.raw) {
      const r = s.raw.sim; r.rest = s.sim.rest; r.restShaft = s.sim.restShaft; r.floor = s.sim.floor; r.boxes = s.sim.boxes;
      if (fresh) r.reset();
      if (r.step(fresh ? 0 : dt)) awake = Math.max(awake, 0.6);
    }
  });
  // (the raw ghost only means something while the physics runs)
  active().forEach(s => { if (s.raw) s.raw.g.visible = physicsOn(s); });
  // the cloth over each man, fitted to where his body and anatomy are now
  active().forEach(s => { const c = s.man && s.man.userData.cloth; if (c) c.update(fresh ? 0 : dt); });
  // (and the soft tissue of each skin, from the body's motion)
  active().forEach(s => { const f = s.man && s.man.userData.soft; if (f) { if (fresh) f.reset(); f.update(fresh ? 0 : dt); } });
  dirty = true;
}

// ---------- the camera: only where you send it ----------
const view = { target: new THREE.Vector3(0, 95, 0), dist: 900, yaw: 0, pitch: 0.12 };
const labKey = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
let tween = null;
// the clear strip of screen between the slider panel (or the top bar) and
// the dock: the view is centred in it and a man fitted to its height
function band() {
  const H = window.innerHeight, Wd = window.innerWidth, bar = $('#bar'), dock = $('#dock');
  let top = bar && !bar.classList.contains('hidden') ? bar.getBoundingClientRect().bottom : 0;
  // (a panel docked across the top pushes the strip down; one at a side
  // narrows it - while it is open; one under the view is in the dock)
  let left = 0, right = Wd;
  document.querySelectorAll('.dev-anatomy-panel').forEach(over => {
    const r = over.getBoundingClientRect(), d = over.dataset.dock;
    if (d === 'top') top = Math.max(top, r.bottom);
    else if (r.height > 60 && d === 'left') left = Math.max(left, r.right);
    else if (r.height > 60 && d === 'right') right = Math.min(right, r.left);
  });
  const bottom = dock && !dock.classList.contains('hidden') && !document.body.classList.contains('clear') ? dock.getBoundingClientRect().top : H;
  const t = Math.min(top + 8, H * 0.6), b = Math.max(bottom - 8, t + H * 0.25);
  const l = Math.min(left + 8, Wd * 0.4), rr = Math.max(right - 8, l + Wd * 0.3);
  return { H, W: Wd, cy: (t + b) / 2, frac: (b - t) / H, cx: (l + rr) / 2, fw: (rr - l) / Wd };
}
// (the projection's centre slid into the strip - down, and across past a
// side panel; its inverse kept for the taps' rays)
function aimIntoBand() {
  const { H, W, cy, cx } = band();
  camera.updateProjectionMatrix();
  camera.projectionMatrix.elements[9] = -(1 - 2 * cy / H);
  camera.projectionMatrix.elements[8] = -(2 * cx / W - 1);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}
function framing(frame, i) {
  const B = band(), tanV = Math.tan(camera.fov * DEG / 2), tanH = tanV * camera.aspect * B.fw, frac = B.frac;
  if (frame === 'all' || i < 0) {
    const half = state.compare ? CMP_X + 70 : SPACING * MEN.length / 2 + 40;
    // (the two models: fitted to their height in the strip, and to their width)
    if (state.compare) return { target: new THREE.Vector3(0, 98, 0), dist: Math.max(half / tanH, 112 / (tanV * frac)) * 1.04, yaw: 0, pitch: 0.08 };
    return { target: new THREE.Vector3(0, 100, 0), dist: Math.max(half / tanH, 600) * 1.02, yaw: 0, pitch: 0.12 };
  }
  const s = active()[i];
  s.man.updateMatrixWorld(true);
  if (frame === 'close' && s.man.userData.pouch) {
    const p = new THREE.Vector3(); s.man.userData.pouch.getWorldPosition(p);
    const look = state.pose === 'hung' ? p.clone().add(new THREE.Vector3(0, -8, 0)) : p.clone().add(new THREE.Vector3(0, -6, 0));
    // (from the side for the hung man - which way it falls is front or
    // back; three-quarters for the rest; a little from above on the seat)
    const yaw = state.pose === 'hung' ? 1.35 : 0.6, pitch = state.pose === 'seat' ? 0.45 : 0.08;
    return { target: look, dist: Math.max(60, (state.pose === 'hung' ? 30 : 22) / (tanV * frac)), yaw, pitch };
  }
  const box = new THREE.Box3().setFromObject(s.man), c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
  const d = Math.max((sz.y * 0.54) / (tanV * frac), (Math.max(sz.x, 60) * 0.62) / tanH) + sz.z / 2;
  return { target: c, dist: d, yaw: view.yaw, pitch: 0.08 };
}
function goTo(frame, i) {
  state.frame = frame; state.focus = i;
  // (a close-up has the man to himself: the rest of the line steps out of
  // the way, so a side view isn't looking down a row of men)
  active().forEach((s, j) => { s.g.visible = frame !== 'close' || i < 0 || j === i; });
  const to = framing(frame, i);
  tween = { t0: performance.now(), from: { target: view.target.clone(), dist: view.dist, yaw: view.yaw, pitch: view.pitch }, to };
  ui.syncFrame();
}
const ease = x => x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
function placeCamera() {
  const { target, dist, yaw, pitch } = view;
  camera.position.set(target.x - Math.sin(yaw) * Math.cos(pitch) * dist, target.y + Math.sin(pitch) * dist, target.z - Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.lookAt(target);
}

// drag to look round, pinch (or the wheel) to come closer, two fingers
// together (or a right- or shift-drag) to slide the view, tap a man to go to him
const pts = new Map(); let gesture = null;
const midPt = () => { const [a, b] = [...pts.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
const PAN_R = new THREE.Vector3(), PAN_U = new THREE.Vector3();
function pan(dx, dy) {
  const k = 2 * view.dist * Math.tan(camera.fov * DEG / 2) / Math.max(1, canvas.clientHeight);
  PAN_R.setFromMatrixColumn(camera.matrixWorld, 0); PAN_U.setFromMatrixColumn(camera.matrixWorld, 1);
  view.target.addScaledVector(PAN_R, -dx * k).addScaledVector(PAN_U, dy * k);
}
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  gesture = { moved: 0, t0: performance.now(), pinch: pts.size === 2 ? pinchDist() : 0, dist: view.dist, mid: pts.size === 2 ? midPt() : null, pan: e.button === 2 || e.shiftKey };
});
canvas.addEventListener('pointermove', e => {
  const p = pts.get(e.pointerId); if (!p || !gesture) return;
  const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
  gesture.moved += Math.abs(dx) + Math.abs(dy);
  tween = null;
  if (pts.size === 2) {
    if (gesture.pinch) view.dist = Math.min(4200, Math.max(15, gesture.dist * gesture.pinch / pinchDist()));
    const m = midPt(); if (gesture.mid) pan(m.x - gesture.mid.x, m.y - gesture.mid.y); gesture.mid = m;
  } else if (gesture.pan) pan(dx, dy);
  else { view.yaw -= dx * 0.006; view.pitch = Math.min(1.45, Math.max(-1.2, view.pitch + dy * 0.005)); }
  dirty = true;
});
const end = e => {
  pts.delete(e.pointerId);
  if (gesture && pts.size === 0 && gesture.moved < 8 && performance.now() - gesture.t0 < 350) tapAt(e.clientX, e.clientY);
  if (pts.size === 0) gesture = null; else if (gesture) { gesture.pinch = 0; gesture.mid = null; }
};
canvas.addEventListener('pointerup', end); canvas.addEventListener('pointercancel', end);
canvas.addEventListener('wheel', e => { e.preventDefault(); tween = null; view.dist = Math.min(4200, Math.max(15, view.dist * Math.exp(e.deltaY * 0.001))); dirty = true; }, { passive: false });
function pinchDist() { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; }
const ray = new THREE.Raycaster();
function tapAt(x, y) {
  const r = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
  const hits = ray.intersectObjects(active().map(s => s.man), true);
  for (const h of hits) { let o = h.object; while (o && o.userData.slot == null) o = o.parent; if (o) { goTo(state.frame === 'close' ? 'close' : 'full', o.userData.slot); return; } }
}

// ---------- the dock ----------
const $ = sel => document.querySelector(sel);
const ui = {
  syncFrame() {
    $('#who').textContent = state.focus < 0 ? (state.compare ? 'A · B' : 'All') : nameOf(active()[state.focus]);
    document.querySelectorAll('[data-frame]').forEach(b => b.classList.toggle('on', b.dataset.frame === (state.focus < 0 ? 'all' : state.frame)));
  },
  tools() {
    const box = $('#tools'); box.innerHTML = '';
    const p = state.pose;
    const add = html => { const d = document.createElement('div'); d.innerHTML = html; while (d.firstChild) box.appendChild(d.firstChild); };
    if (ANIMATED[p]) add(`<button type="button" class="chip" id="pause">${state.paused ? '▶ Play' : '❚❚ Pause'}</button>`);
    add(`<button type="button" class="chip ${state.physics ? 'on' : ''}" id="phys">Physics ${state.physics ? 'on' : 'off'}</button>`);
    if (p === 'stand') add(`<button type="button" class="chip" id="handsB" title="Where his hands go standing: behind his back (out of a close-up's way), folded across his chest, or at his sides">Hands: ${{ behind: 'behind', folded: 'folded', sides: 'at sides' }[state.hands]}</button>`);
    add(`<button type="button" class="chip ${state.clothPush ? 'on' : ''}" id="clothPush" title="The garment pushes back on the anatomy: compression and adhesion, by the fabric's cling">Cloth push ${state.clothPush ? 'on' : 'off'}</button>`);
    add(`<button type="button" class="chip ${state.compareRaw ? 'on' : ''}" id="rawCmp" title="The same anatomy in no garment, simulated beside his own, as a pink ghost">Compare raw</button>`);
    if (p === 'hung') add(`<span class="seg"><button type="button" data-hm="physics" class="${state.hungMode === 'physics' ? 'on' : ''}">Falls</button><button type="button" data-hm="valley" class="${state.hungMode === 'valley' ? 'on' : ''}">Valley flip</button></span>`);
    const live = !(p === 'hung' && state.hungMode === 'valley'), R = restOf();
    if (live) {
      const nm = state.physics ? 'Rest bias' : 'Rest angle', RS = restShaftOf();
      add(`<button type="button" class="chip ${state.restLink ? 'on' : ''}" id="restLink" title="Linked: one rest for the lobes and the pouch together. Unlinked: each its own">${state.restLink ? '🔗 Linked' : '⛓ Unlinked'}</button>`);
      add(`<label>${nm}${state.restLink ? '' : ' · lobes'} <input type="range" id="restA" min="0" max="180" step="1" value="${R[p]}"><output id="restO">${R[p]}°</output></label>`);
      if (!state.restLink) add(`<label>${nm} · pouch <input type="range" id="restS" min="0" max="180" step="1" value="${RS[p]}"><output id="restSO">${RS[p]}°</output></label>`);
    }
    // (a snug fabric: the cloth's hydrostatic state over the fork)
    const snug = active().some(s => s.man && s.man.userData.cloth && s.man.userData.cloth.covers);
    // (the link chip always shows - unclothed is where the body's own state
    // is seen; Firm's slider with a snug garment or the link on)
    add(`<button type="button" class="chip ${state.firmLink ? 'on' : ''}" id="firmLink" title="Linked: Firm and the anatomy's Gorge move together - the body's own state, shown with or without a garment. Unlinked: Firm is the garment's alone">${state.firmLink ? '🔗 Firm = Gorge' : '⛓ Firm alone'}</button>`);
    if (snug || state.firmLink) add(`<label>${state.firmLink ? 'State' : 'Firm'} <input type="range" id="firmA" min="0" max="1" step="0.01" value="${state.firm}"><output id="firmO">${state.firm.toFixed(2)}</output></label>`);
    // (the Rodin man's own tuning: his anatomy's swing and settle against
    // every man's, and how far out it rests - always shown, as he is in the line)
    {
      const T = state.rodinTune;
      add(`<label title="The Rodin man's swing: a multiple of every man's looseness">Rodin · swing <input type="range" id="rtSway" min="0.2" max="4" step="0.05" value="${T.sway}"><output id="rtSwayO">${T.sway.toFixed(2)}×</output></label>`);
      add(`<label title="The Rodin man's settle: a multiple of every man's damping (lower settles slower)">Rodin · settle <input type="range" id="rtDamp" min="0.2" max="3" step="0.05" value="${T.damp}"><output id="rtDampO">${T.damp.toFixed(2)}×</output></label>`);
      add(`<label title="The Rodin man's anatomy at rest: degrees out from his body (negative: back against him)">Rodin · lean out <input type="range" id="rtRest" min="-30" max="60" step="1" value="${Math.round(T.rest * 180 / Math.PI)}"><output id="rtRestO">${Math.round(T.rest * 180 / Math.PI)}°</output></label>`);
    }
    add(`<span class="lbl" id="hold" style="text-transform:none;letter-spacing:0;flex:1 1 100%"></span>`);
    add(`<span class="lbl" id="push" style="text-transform:none;letter-spacing:0;flex:1 1 100%"></span>`);
    add(`<span class="lbl" id="rawcmp" style="text-transform:none;letter-spacing:0;flex:1 1 100%"></span>`);
    box.classList.toggle('hidden', !box.children.length);
    const pz = $('#pause'); if (pz) pz.onclick = () => { state.paused = !state.paused; ui.tools(); };
    const ph = $('#phys'); if (ph) ph.onclick = () => { state.physics = !state.physics; ui.tools(); pose(0, true); };
    const hb = $('#handsB'); if (hb) hb.onclick = () => { const o = ['behind', 'folded', 'sides']; state.hands = o[(o.indexOf(state.hands) + 1) % o.length]; ui.tools(); pose(0); };
    const cp = $('#clothPush'); if (cp) cp.onclick = () => setClothPush(!state.clothPush);
    const rc = $('#rawCmp'); if (rc) rc.onclick = () => setCompareRaw(!state.compareRaw);
    box.querySelectorAll('[data-hm]').forEach(b => { b.onclick = () => { state.hungMode = b.dataset.hm; ui.tools(); pose(0, true); }; });
    const ra = $('#restA'); if (ra) ra.oninput = () => { restOf()[p] = +ra.value; $('#restO').textContent = ra.value + '°'; awake = 1; pose(0); };
    const rs = $('#restS'); if (rs) rs.oninput = () => { restShaftOf()[p] = +rs.value; $('#restSO').textContent = rs.value + '°'; awake = 1; pose(0); };
    // (unlinking starts the pouch where the lobes are, in every pose)
    const rl = $('#restLink'); if (rl) rl.onclick = () => {
      state.restLink = !state.restLink;
      if (!state.restLink) { Object.assign(state.restShaft, state.rest); Object.assign(state.restShaftFixed, state.restFixed); }
      ui.tools(); awake = 1; pose(0);
    };
    const fa = $('#firmA'); if (fa) fa.oninput = () => { setFirm(+fa.value); if (state.firmLink) gorgeTo(state.firm); };
    // (each a live change to his tuning - flesh.mjs reads it every step)
    const rt = (id, key, fmt, k = 1) => { const el = $('#' + id); if (!el) return; el.oninput = () => {
      state.rodinTune[key] = +el.value * k; $('#' + id + 'O').textContent = fmt(+el.value);
      active().forEach(s => { if (s.man && s.man.userData.rodin) s.man.userData.fleshTune = Object.assign({}, state.rodinTune); });
      awake = 1; pose(0);
    }; };
    rt('rtSway', 'sway', v => v.toFixed(2) + '×'); rt('rtDamp', 'damp', v => v.toFixed(2) + '×'); rt('rtRest', 'rest', v => v + '°', Math.PI / 180);
    const fl = $('#firmLink'); if (fl) fl.onclick = () => { state.firmLink = !state.firmLink; if (state.firmLink) gorgeTo(state.firm); ui.tools(); };
  }
};
// (every panel away for a clear view, and back)
$('#clear').addEventListener('click', () => {
  const on = document.body.classList.toggle('clear');
  $('#clear').textContent = on ? '◳ Show' : '◱ Hide'; $('#clear').classList.toggle('on', on);
  aimIntoBand(); if (state.focus < 0) Object.assign(view, framing('all', -1)); dirty = true;
});
document.querySelectorAll('[data-look]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('[data-look]').forEach(x => x.classList.toggle('on', x === b)); setLook(b.dataset.look);
}));
document.querySelectorAll('[data-pose]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('[data-pose]').forEach(x => x.classList.toggle('on', x === b));
  state.pose = b.dataset.pose; active().forEach(s => s.man && setFaceOf(s.man)); pose(0, true); ui.tools();
  if (state.focus >= 0) goTo(state.frame, state.focus);   // (the man's moved: the view follows, once)
}));
$('#wearView').addEventListener('click', () => setWearView(WEAR_VIEWS[(WEAR_VIEWS.indexOf(state.wearView) + 1) % WEAR_VIEWS.length]));
$('#ghost').addEventListener('click', () => setGhost(!state.ghost));
document.querySelectorAll('[data-outfit]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('[data-outfit]').forEach(x => x.classList.toggle('on', x === b));
  state.outfit = b.dataset.outfit; $('#paintRow').classList.toggle('hidden', !bare()); buildAll();
}));
document.querySelectorAll('[data-face]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('[data-face]').forEach(x => x.classList.toggle('on', x === b));
  const was = state.face; state.face = b.dataset.face;
  if (was === 'valley' || state.face === 'valley') buildAll(); else { active().forEach(s => s.man && setFaceOf(s.man)); dirty = true; }
}));
document.querySelectorAll('[data-frame]').forEach(b => b.addEventListener('click', () => {
  const f = b.dataset.frame;
  if (f === 'all') goTo('all', -1); else goTo(f, state.focus < 0 ? 0 : state.focus);
}));
$('#prev').addEventListener('click', () => goTo(state.frame === 'all' ? 'full' : state.frame, state.focus <= 0 ? active().length - 1 : state.focus - 1));
$('#next').addEventListener('click', () => goTo(state.frame === 'all' ? 'full' : state.frame, state.focus < 0 || state.focus >= active().length - 1 ? 0 : state.focus + 1));

// None's paint
document.querySelectorAll('[data-paint]').forEach(b => b.addEventListener('click', () => {
  document.querySelectorAll('[data-paint]').forEach(x => x.classList.toggle('on', x === b)); setPaint(b.dataset.paint);
}));
// Cut or uncut: the anatomy panel's Hood slider (0 is cut), set from a chip -
// Uncut back to the last uncut value it held (55 at first, Randomize's mean);
// the slider moved by hand moves the chips with it
{
  const hoodSlider = () => document.querySelector('.dev-anatomy-panel input[data-key="hood"]');
  let lastUncut = 55;
  const syncHood = () => { const sl = hoodSlider(), v = sl ? +sl.value : getAnatomy().hood || 0; if (v > 0) lastUncut = v; document.querySelectorAll('[data-hood]').forEach(x => x.classList.toggle('on', (x.dataset.hood === 'cut') === !(v > 0))); };
  document.querySelectorAll('[data-hood]').forEach(b => b.addEventListener('click', () => {
    const sl = hoodSlider(); if (!sl) return;
    sl.value = b.dataset.hood === 'cut' ? 0 : lastUncut;
    sl.dispatchEvent(new Event('input', { bubbles: true })); sl.dispatchEvent(new Event('change', { bubbles: true }));
    syncHood();
  }));
  document.addEventListener('input', e => { if (e.target && e.target.dataset && e.target.dataset.key === 'hood') syncHood(); });
  setTimeout(syncHood, 1500);
}
// the line's face variants: each his own, or one for all
{
  const row = $('#shapeRow');
  VARS.forEach(v => { const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.dataset.shape = v; b.textContent = FACE_VARIANTS[v].name; row.appendChild(b); });
  row.querySelectorAll('[data-shape]').forEach(b => b.addEventListener('click', () => {
    row.querySelectorAll('[data-shape]').forEach(x => x.classList.toggle('on', x === b));
    state.shape = b.dataset.shape; if (!state.compare) buildAll();
  }));
}
// the comparison: two models, each its own build, face and values
function setCompare(on) {
  state.compare = on;
  $('#cmp').classList.toggle('on', on); $('#cmpPicks').classList.toggle('hidden', !on); $('#shapeRow').classList.toggle('hidden', on);
  buildAll(); layoutPanels();
  goTo('all', -1);
}
{
  const fill = sel => { sel.innerHTML = MEN.map((m, i) => `<option value="${i}">${m.name}</option>`).join(''); };
  ['cmpA', 'cmpB'].forEach((id, k) => {
    const sel = $('#' + id); fill(sel); sel.value = String(state.models[k].man);
    sel.addEventListener('change', () => { state.models[k].man = +sel.value; const s = makeCmp(k); rebuildOne(s); if (state.focus >= 0) goTo(state.frame, state.focus); });
  });
  $('#cmp').addEventListener('click', () => setCompare(!state.compare));
  // (the same values on both: A's copied to B)
  $('#cmpCopy').addEventListener('click', () => { state.models[1].params = Object.assign({}, state.models[0].params); rebuildOne(cmpSlots[1]); layoutPanels(); });
}
// (a model's face, picked in its own panel)
function faceExtra(k) {
  const box = document.createElement('label');
  box.style.cssText = 'display:flex;gap:8px;align-items:center;margin-top:6px;border-top:1px solid #333;padding-top:6px;';
  box.innerHTML = `<span style="color:#d9b45a;text-transform:uppercase;letter-spacing:.06em;font-weight:bold">Face</span>`;
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', `Model ${'AB'[k]}: face`);
  sel.style.cssText = 'flex:1;padding:4px;background:#111;color:#ddd;border:1px solid #555;border-radius:4px;font:11px monospace;';
  sel.innerHTML = VARS.map(v => `<option value="${v}">${FACE_VARIANTS[v].name}</option>`).join(''); sel.value = state.models[k].face;
  sel.addEventListener('change', () => { state.models[k].face = sel.value; rebuildOne(cmpSlots[k]); });
  box.appendChild(sel);
  return box;
}
// the settings fold away, all but their own toggle, for a clear view
$('#dockFold').addEventListener('click', () => {
  const folded = $('#dock').classList.toggle('folded');
  $('#dockFold').textContent = folded ? '▸ Settings' : '▾ Settings';
  layoutPanels();
});

// ---------- the sliders' panels: docked at the sides, or under the view ----------
let overlay = null;
const wide = () => window.innerWidth >= 900;
function layoutPanels() {
  const bar = $('#bar'), dock = $('#dock');
  const topPx = Math.round(bar.getBoundingClientRect().bottom + 8) + 'px';
  document.documentElement.style.setProperty('--dev-top', topPx);
  document.documentElement.style.setProperty('--dev-bottom', Math.round(window.innerHeight - dock.getBoundingClientRect().top + 8) + 'px');
  if (!overlay) return;
  overlay.clear();
  const pm = $('#panels'); pm.innerHTML = '';
  const W = wide();
  if (!state.compare) {
    overlay.make({ key: 'line', label: 'Anatomy · all', figures, params: null }, { dock: W ? 'right' : 'top', top: topPx });
    pm.classList.add('hidden');
  } else {
    state.models.forEach((M, k) => overlay.make({ key: 'model' + 'AB'[k], label: `Model ${'AB'[k]}`, figures: cmpFigs[k], params: M.params },
      { dock: W ? (k ? 'right' : 'left') : 'below', mount: W ? null : pm, top: topPx, accent: k ? '#ff6a4a' : '#4aa8ff', folded: !W, extra: () => faceExtra(k) }));
    pm.classList.toggle('hidden', W);
  }
  aimIntoBand(); if (state.focus < 0) Object.assign(view, framing('all', -1)); dirty = true;
}
let wasWide = wide();
window.addEventListener('resize', () => { if (wide() !== wasWide) { wasWide = wide(); layoutPanels(); } });

// ---------- ?perf: what the ink costs ----------
// (?perf, or ?perf=4 to draw the scene four times a frame so the cost
// shows through the display's cap: the scene drawn every frame, each frame
// timed to the GPU's finish (a one-pixel read), the median and worst over
// the last two seconds, the draws and triangles one draw makes; and a
// switch that turns the wrapped skin's lines off (uForm 0: the plate's own
// triplanar hatch) and on again, so the two can be read side by side on
// the device itself)
const PERF = (() => { try { const q = new URLSearchParams(location.search); if (!q.has('perf')) return 0; return Math.max(1, Math.min(8, Math.round(+q.get('perf') || 1))); } catch (e) { return 0; } })();
const perf = { times: [], el: null, wrap: true, px: new Uint8Array(4), shown: 0 };
function perfWrap(on) {
  perf.wrap = on;
  scene.traverse(o => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    ms.forEach(m => {
      const u = m && m.uniforms; if (!u || !u.uForm) return;
      // (kept as it stood when turned off, so the Ink panel's pitch survives the switch)
      if (!on) { if (u.uForm.value > 0) m.userData.formWas = u.uForm.value; u.uForm.value = 0; }
      else if (m.userData.formWas != null) u.uForm.value = m.userData.formWas;
    });
  });
  dirty = true;
}
function perfPanel() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;right:max(8px,env(safe-area-inset-right));bottom:calc(max(8px,env(safe-area-inset-bottom)) + 4px);z-index:50;background:rgba(20,14,10,0.86);color:#E8DCC0;font:11px/1.45 ui-monospace,monospace;padding:7px 9px;border-radius:7px;min-width:190px;white-space:pre;';
  const out = document.createElement('div'); el.appendChild(out);
  const b = document.createElement('button'); b.type = 'button';
  b.style.cssText = 'margin-top:6px;width:100%;font:11px ui-monospace,monospace;padding:5px;border-radius:5px;border:1px solid #8a7a5a;background:#2a1f18;color:#E8DCC0;';
  const label = () => { b.textContent = perf.wrap ? 'Wrapped skin: on (tap for off)' : 'Wrapped skin: off (tap for on)'; };
  b.onclick = () => { perfWrap(!perf.wrap); perf.times.length = 0; label(); };
  label(); el.appendChild(b); document.body.appendChild(el);
  perf.el = el; perf.out = out;
}
function perfFrame(now) {
  const gl = renderer.getContext();
  const t0 = performance.now();
  for (let i = 0; i < PERF; i++) renderer.render(scene, camera);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, perf.px);   // (waits for the GPU)
  const ms = performance.now() - t0;
  perf.times.push([now, ms]);
  while (perf.times.length && now - perf.times[0][0] > 2000) perf.times.shift();
  if (now - perf.shown > 500 && perf.times.length > 4) {
    perf.shown = now;
    if (!perf.wrap) perfWrap(false);   // (a rebuilt man's new plates come in wrapped)
    const v = perf.times.map(x => x[1]).sort((a, b) => a - b);
    const med = v[v.length >> 1], worst = v[v.length - 1];
    const info = renderer.info.render, buf = renderer.getDrawingBufferSize(new THREE.Vector2());
    perf.out.textContent =
      `ink ${perf.wrap ? 'wrapped' : 'plain'} · ${state.pose}\n` +
      `${PERF}× draw: ${med.toFixed(1)} ms median, ${worst.toFixed(1)} worst\n` +
      `one draw: ${(med / PERF).toFixed(2)} ms\n` +
      `${info.calls} calls · ${(info.triangles / 1000).toFixed(0)}k tris\n` +
      `${buf.x}×${buf.y} @${renderer.getPixelRatio().toFixed(2)}`;
  }
}
// ---------- the loop ----------
let dirty = true, last = performance.now();
function size() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; aimIntoBand();
  if (state.focus < 0) Object.assign(view, framing('all', -1));
  dirty = true;
}
window.addEventListener('resize', size);
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  // (the poses that move, and the flesh while it is still settling)
  if ((ANIMATED[state.pose] && !state.paused) || awake > 0) { awake = Math.max(0, awake - dt); pose(dt); }
  if (now - (loop.hold || 0) > 200) { loop.hold = now; holdReadout(now); pushReadout(); rawReadout(); }
  if (tween) {
    tween.t = Math.min(1, (now - tween.t0) / 750); const k = ease(tween.t);
    view.target.lerpVectors(tween.from.target, tween.to.target, k);
    view.dist = tween.from.dist + (tween.to.dist - tween.from.dist) * k;
    view.yaw = tween.from.yaw + (tween.to.yaw - tween.from.yaw) * k;
    view.pitch = tween.from.pitch + (tween.to.pitch - tween.from.pitch) * k;
    if (tween.t >= 1) tween = null;
    dirty = true;
  }
  if (PERF) dirty = true;
  if (dirty) {
    aimIntoBand();
    placeCamera();
    // (a fixed clock into the plates: the hatch holds still; the valley's key,
    // turned with the view as the valley turns it with the seat, so the men
    // are lit from the plate's upper left whichever way you look at them)
    burinTick(scene, camera, renderer, 0, labKey.copy(KEY_SEAT).applyAxisAngle(UP, view.yaw));
    if (PERF) perfFrame(now); else renderer.render(scene, camera);
    dirty = false;
  }
  requestAnimationFrame(loop);
}

// ---------- open: the gate first, then the room ----------
let opened = false;
function open() {
  if (opened) return; opened = true;
  $('#bar').classList.remove('hidden'); $('#dock').classList.remove('hidden');
  buildAll();
  setLook('ink');
  size();
  Object.assign(view, framing('all', -1));
  ui.tools(); ui.syncFrame();
  if (PERF) perfPanel();
  // (the panel folding or the tools row changing moves the strip: redraw)
  if (window.ResizeObserver) { const ro = new ResizeObserver(() => { aimIntoBand(); dirty = true; }); ro.observe($('#dock')); }
  requestAnimationFrame(loop);
  try { if (new URLSearchParams(location.search).has('probe')) setTimeout(runProbe, 2500); } catch (e) { /* fine */ }
}
// (the build and the cloth's mode, so a phone's screenshot says which it was)
let STAMP = `uc:${UC_MODE}`;
fetch('../VERSION', { cache: 'no-cache' }).then(r => r.text()).then(t => { STAMP = `${t.trim() || '?'} uc:${UC_MODE}`; const el = document.getElementById('stamp'); if (el) el.textContent = '· ' + STAMP; }).catch(() => {});
initDevOverlay(figures, {
  top: 'calc(max(10px, env(safe-area-inset-top)) + 46px)',
  compact: true,
  // (fold or unfold a panel or a tab: the view's strip may have moved)
  onFold() { aimIntoBand(); if (state.focus < 0) Object.assign(view, framing('all', -1)); dirty = true; },
  onAuthed(api) { overlay = api; open(); layoutPanels(); if (api.ink) setTimeout(() => api.ink.rescan(), 1500); },   // (the men are built after the panel: its saved and linked numbers land on a rescan)
  // (the ink panel: the burin's pitch and thresholds on the men's plates)
  ink: { root: scene, dock: 'left' },
  // (a slider moved: the overlay rebuilt each man's anatomy in place - give
  // the new pieces the room's look and put them back in the pose)
  onChange(patch) {
    // (the seat, the belly, the chest and the limbs are the trunk's and limbs' own lofts and the
    // skin's soft tissue: one of their sliders rebuilds the men, a moment after the slider stops moving)
    const seatNow = patch && JSON.stringify(Object.keys(patch).filter(k => /^(seat|belly|chest)|^(arm|forearm|hand|thigh|calf|foot)Size$/.test(k)).sort().map(k => [k, patch[k]]));
    if (seatNow && seatNow !== '[]' && seatNow !== onChangeSeat) { onChangeSeat = seatNow; clearTimeout(seatTimer); seatTimer = setTimeout(() => (state.compare ? cmpSlots : slots).forEach(rebuildOne), 160); }
    active().forEach(s => { if (bare()) proxy(s.man); applyLook(s.man); syncRaw(s); }); awake = 1; pose(0, !!state.compareRaw);
    // (linked: Gorge moved by hand moves the garment's Firm with it)
    if (state.firmLink && patch && patch.gorge != null) setFirm(patch.gorge / 100);
  },
  // (Randomize · realism: the lab's own physical values off their bell
  // curves too - the Firm about 0.4, the pose's rest bias about its
  // default, never under 0 - truncated like the overlay's at 2.2 spreads)
  onRandomize(g) {
    const t = () => { for (let i = 0; i < 20; i++) { const z = g(); if (Math.abs(z) <= 2.2) return z; } return 0; };
    // (linked, the state is the anatomy's own: Firm follows the Gorge just drawn)
    if (state.firmLink) { const sl = document.querySelector('.dev-anatomy-panel input[data-key="gorge"]'); setFirm(sl ? +sl.value / 100 : state.firm); }
    else setFirm(0.4 + 0.15 * t());
    const R = restOf(), p = state.pose; R[p] = Math.round(Math.min(180, Math.abs((state.physics ? REST : REST_FIXED)[p] + 8 * t())));
    // (unlinked: the pouch's own about the lobes', a little apart)
    if (!state.restLink) restShaftOf()[p] = Math.round(Math.min(180, Math.abs(R[p] + 6 * t())));
    ui.tools(); awake = 1; pose(0, true);
  }
});
// the lab's own hook for the visual checks (scripts in a headless browser)
window.__lab = { state, setFirm, gorgeTo, setLook, setWearView, setGhost, setCompareRaw, setClothPush, pose: (f) => pose(0, f), step: dt => pose(dt), redraw: () => { dirty = true; }, goTo, buildAll, slots, cmpSlots, active, setCompare, setPaint, layoutPanels, ui, view, camera, framing, perfWrap };
