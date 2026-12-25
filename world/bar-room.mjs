// The bar's own surfaces: limestone, Saltillo tile, plaster, a beamed ceiling and the kitchen's pass window. All of it is drawn
// or built here, so there is nothing to download but the furniture. world/apartment.html calls it through the place's `dress`.
import * as THREE from '../assets/vendor/three/three.module.js';
// the same room every time: a small random source with a fixed start
const dice = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const sheet = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); return c; };
const tex = (c, x, y, colour = true) => { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; return t; };
const shade = (r, g, b, k) => `rgb(${r * k | 0},${g * k | 0},${b * k | 0})`;
// soft stains, wrapped at the edges so the pattern repeats without a seam
const stains = (g, w, h, roll, n, size, alpha) => { for (let i = 0; i < n; i++) { const x = roll() * w, y = roll() * h, s = size * (0.4 + roll()), dark = roll() < 0.55; for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { const q = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, s); q.addColorStop(0, dark ? `rgba(40,22,10,${alpha})` : `rgba(255,240,215,${alpha})`); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(x + dx - s, y + dy - s, s * 2, s * 2); } } };

// hand-made clay tiles, 30 cm, four by four to a sheet; bump: the grout sits lower
function saltillo() {
  const N = 4, S = 1024, T = S / N, tiles = (g, bump) => { const roll = dice(11); g.fillStyle = bump ? '#000' : '#8d7a66'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const k = 0.82 + roll() * 0.3, red = roll(); g.fillStyle = bump ? shade(255, 255, 255, 0.8 + roll() * 0.2) : shade(160 - red * 16, 98 - red * 18, 70 - red * 12, k); g.beginPath(); g.roundRect(i * T + 7, j * T + 7, T - 14, T - 14, 16); g.fill(); } if (!bump) stains(g, S, S, roll, 90, 90, 0.07); };
  return [sheet(S, S, g => tiles(g)), sheet(S, S, g => tiles(g, true))];
}
// coursed limestone: rows of blocks of different lengths, 2.4 m wide and 1.6 m high to a sheet
function limestone() {
  const W = 1536, H = 1024, rows = [170, 210, 150, 190, 160, 144], stones = (g, bump) => { const roll = dice(29); g.fillStyle = bump ? '#111' : '#a3957c'; g.fillRect(0, 0, W, H); let y = 0;
    for (const h of rows) { const start = roll() * 300; let x = start; while (x < start + W - 1) { let w = 150 + roll() * 260; if (start + W - (x + w) < 120) w = start + W - x; const k = 0.86 + roll() * 0.2, warm = roll(), fill = bump ? shade(255, 255, 255, 0.6 + roll() * 0.4) : shade(214, 199 - warm * 10, 166 - warm * 22, k); for (const dx of [0, -W]) { g.fillStyle = fill; g.beginPath(); g.roundRect(x + dx + 5, y + 5, w - 10, h - 10, 12); g.fill(); } x += w; } y += h; }
    stains(g, W, H, roll, bump ? 160 : 220, bump ? 46 : 70, bump ? 0.16 : 0.08); };
  return [sheet(W, H, g => stones(g)), sheet(W, H, g => stones(g, true))];
}
const plaster = () => sheet(512, 512, (g, w, h) => { g.fillStyle = '#cdb793'; g.fillRect(0, 0, w, h); stains(g, w, h, dice(5), 90, 60, 0.022); });

// what you see through the pass: white tile, a shelf of pans, a hood and the line below it, a little out of focus
const kitchen = () => sheet(512, 408, (g, w, h) => { const roll = dice(17); g.filter = 'blur(2px)'; g.fillStyle = '#8f7a58'; g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 26) for (let x = -(y / 26 % 2) * 26; x < w; x += 52) { const k = 0.8 + roll() * 0.25; g.fillStyle = shade(176, 156, 118, k); g.fillRect(x + 1, y + 1, 50, 24); }
  g.fillStyle = '#4d4a45'; g.beginPath(); g.moveTo(250, 0); g.lineTo(512, 0); g.lineTo(512, 92); g.lineTo(215, 92); g.fill(); g.fillStyle = '#ffe3ae'; g.fillRect(290, 84, 150, 10);
  g.fillStyle = '#5a5650'; g.fillRect(0, 150, 205, 9); for (let i = 0; i < 4; i++) { const r = 17 + roll() * 9, x = 28 + i * 48; g.fillStyle = shade(120, 108, 92, 0.6 + roll() * 0.5); g.fillRect(x - r, 150 - r * 1.2, r * 2, r * 1.2); }
  for (let i = 0; i < 4; i++) { const x = 34 + i * 44, r = 15 + roll() * 7; g.fillStyle = '#2f2b27'; g.fillRect(x - 2, 159, 4, 34); g.beginPath(); g.arc(x, 200 + r, r, 0, 7); g.fill(); }
  g.fillStyle = '#6b6760'; g.fillRect(0, 300, w, 108); g.fillStyle = '#a39c8e'; g.fillRect(0, 294, w, 12); g.fillStyle = '#26231f'; for (const x of [262, 352, 440]) g.fillRect(x, 262, 62, 34); });

// the menu, chalked on a blackboard: written here so every word is spelled right
const menu = () => sheet(768, 1024, (g, w, h) => { const roll = dice(41), chalk = (s, x, y, size, align = 'left', c = '#ece7da') => { g.font = `${size}px 'Segoe Print', 'Bradley Hand', 'Chalkboard SE', cursive`; g.textAlign = align; g.fillStyle = c; g.fillText(s, x, y); };
  g.fillStyle = '#1d211f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(230,230,220,${0.01 + roll() * 0.025})`; g.lineWidth = 20 + roll() * 60; g.beginPath(); const y = roll() * h; g.moveTo(roll() * w * 0.4, y); g.lineTo(w * (0.5 + roll() * 0.5), y + (roll() - 0.5) * 160); g.stroke(); }
  chalk('Tonight', w / 2, 140, 96, 'center', '#f2c879'); g.strokeStyle = '#d9d3c4'; g.lineWidth = 5; g.beginPath(); g.moveTo(210, 180); g.quadraticCurveTo(w / 2, 200, 560, 176); g.stroke();
  [['Paloma', 11], ['Ranch Water', 10], ['Margarita', 12], ['Michelada', 8], ['Old Fashioned', 13], ['Mezcal Mule', 12]].forEach(([s, p], i) => { chalk(s, 80, 300 + i * 96, 56); chalk(String(p), w - 80, 300 + i * 96, 56, 'right'); });
  chalk('Kitchen open till 11', w / 2, 930, 46, 'center', '#a9cfc0'); });

// scene, the page's floor, ceiling and walls ({ back, front, left, right }), the room's size
export function dressBar({ scene, floor, ceil, walls, windows = [], W, D, H }) {
  const box = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; scene.add(o); return o; };
  const std = (color, roughness, metalness = 0, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more });
  const [tile, tileBump] = saltillo(); floor.material = std(0xffffff, 0.55, 0, { map: tex(tile, W / 1.2, D / 1.2), bumpMap: tex(tileBump, W / 1.2, D / 1.2, false), bumpScale: 1.5 });
  const [stone, stoneBump] = limestone(); walls.back.material = std(0xffffff, 0.95, 0, { map: tex(stone, W / 2.4, H / 1.6), bumpMap: tex(stoneBump, W / 2.4, H / 1.6, false), bumpScale: 3 });
  const wash = plaster(); for (const [k, w] of [['front', W], ['left', D], ['right', D]]) walls[k].material = std(0xffffff, 0.95, 0, { map: tex(wash, w / 2, H / 2) });
  // boards and beams overhead, a skirting board along the plaster
  const dark = std(0x2f2018, 0.8); ceil.material = std(0x4b3726, 0.9); for (let i = 0; i < 5; i++) box(0.16, 0.2, D, -W / 2 + (i + 0.5) * W / 5, H - 0.1, 0, dark);
  box(W, 0.12, 0.03, 0, 0.06, D / 2 - 0.015, dark); box(0.03, 0.12, D, -W / 2 + 0.015, 0.06, 0, dark); box(0.03, 0.12, D, W / 2 - 0.015, 0.06, 0, dark);
  // the river windows: dark wood round each pane, one post, one rail and a sill (the glass is the page's, just behind)
  const wood = std(0x3a261a, 0.6); for (const { x, y, w: a, h: b } of windows) { const f = D / 2 - 0.05, t = 0.07; for (const s of [-1, 1]) { box(t, b + t * 2, 0.1, x + s * (a + t) / 2, y, f, wood); box(a, t, 0.1, x, y + s * (b + t) / 2, f, wood); } box(0.04, b, 0.05, x, y, f, wood); box(a, 0.035, 0.05, x, y + b * 0.18, f, wood); box(a + 0.26, 0.045, 0.2, x, y - b / 2 - t - 0.02, D / 2 - 0.1, wood); }
  // the bar is two counters end to end: their tops meet but the bodies below stop short, so close the gap between them with three
  // planks in line with the counters' own and in their colours (measured from the prop), a kick board, and the foot rail carried across
  const grain = tex(sheet(128, 1024, (g, w, h) => { const roll = dice(53); g.fillStyle = '#ececec'; g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { const x = roll() * w, k = 90 + roll() * 165 | 0; g.strokeStyle = `rgba(${k},${k},${k},${0.08 + roll() * 0.16})`; g.lineWidth = 1 + roll() * 5; g.beginPath(); g.moveTo(x, -10); g.bezierCurveTo(x + roll() * 14 - 7, h * 0.3, x + roll() * 14 - 7, h * 0.7, x + roll() * 10 - 5, h + 10); g.stroke(); } }), 1, 1);
  const mid = -1.495, planks = -0.378; box(0.33, 0.96, 0.58, mid, 0.48, planks - 0.305, std(0x24170f, 0.7)); [0x93693f, 0x654a35, 0x80593a].forEach((c, i) => box(0.105, 0.97, 0.61, mid + (i - 1) * 0.108, 0.485, planks - 0.305, std(c, 0.42, 0.28, { map: grain }))); box(0.33, 0.09, 0.02, mid, 0.045, planks, std(0x624834, 0.42, 0.28));
  const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.33, 24), std(0xc4a066, 0.22, 0.95)); rail.rotation.z = Math.PI / 2; rail.position.set(mid, 0.125, -0.305); rail.castShadow = true; scene.add(rail);
  box(0.03, 0.02, 0.92, mid, 1.052, -0.6, std(0x3a1c10, 0.45));   // under the seam of the two tops
  // three amber glass lamps over the bar, where the place's lights are: cord, brass cap, a blown shade and a lit bulb (plain
  // colours on purpose: the lights sit right beside them and would bleach anything they shine on)
  const brass = new THREE.MeshBasicMaterial({ color: 0x8f4f1c }), cord = std(0x15120f, 0.8), amber = new THREE.MeshBasicMaterial({ color: 0xb4560c, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }), lit = std(0xffe2b0, 1, 0, { emissive: 0xffc77a, emissiveIntensity: 3 });
  const curve = [[0.03, 0.135], [0.07, 0.128], [0.108, 0.1], [0.132, 0.06], [0.142, 0.015], [0.143, 0], [0.148, -0.004]].map(([x, y]) => new THREE.Vector2(x, y)), shade = new THREE.LatheGeometry(curve, 40), bulb = new THREE.SphereGeometry(0.032, 16, 12), cap = new THREE.CylinderGeometry(0.026, 0.034, 0.07, 20), ring = new THREE.TorusGeometry(0.146, 0.004, 8, 40);
  for (const lx of [-3.3, -1.45, 0.4]) { const g = new THREE.Group(), add = (geo, m, y) => { const o = new THREE.Mesh(geo, m); o.position.y = y; g.add(o); return o; }; add(shade, amber, 0).renderOrder = 2; add(bulb, lit, 0.055); add(cap, brass, 0.165); add(ring, brass, 0).rotation.x = Math.PI / 2; const top = H - 2.12 - 0.2; add(new THREE.CylinderGeometry(0.004, 0.004, top, 6), cord, 0.2 + top / 2); add(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 20), brass, H - 2.12 - 0.01); g.position.set(lx, 2.12, -0.55); scene.add(g); }
  // two kinds of drink, set down along the bar and on a table: real clear glass, which a picture-made prop cannot have
  const spin = (points, m, order) => { const o = new THREE.Mesh(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 36), m); o.renderOrder = order; return o; }, clear = new THREE.MeshPhysicalMaterial({ color: 0xf4f7f5, roughness: 0.05, transparent: true, opacity: 0.24, side: THREE.DoubleSide, depthWrite: false, specularIntensity: 1 });
  const drink = (kind, x, y, z, turn = 0) => { const g = new THREE.Group(), pour = c => std(c, 0.2, 0, { transparent: true, opacity: 0.86 }), put = (m, px, py, pz, rx = 0, ry = 0, rz = 0) => { m.position.set(px, py, pz); m.rotation.set(rx, ry, rz); g.add(m); return m; };
    if (kind === 'coupe') { g.add(spin([[0, 0.002], [0.034, 0.003], [0.03, 0.006], [0.005, 0.012], [0.004, 0.075], [0.012, 0.084], [0.034, 0.098], [0.046, 0.118], [0.048, 0.142]], clear, 3), spin([[0, 0.086], [0.012, 0.0865], [0.033, 0.1], [0.044, 0.119], [0.0455, 0.13], [0, 0.13]], pour(0xe8806a), 1)); put(new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.005, 28), [std(0x3f7a24, 0.6), std(0xb9d36a, 0.5), std(0xb9d36a, 0.5)]), 0.05, 0.145, 0, Math.PI / 2, 0, 0.25); }
    else { g.add(spin([[0, 0.002], [0.034, 0.002], [0.037, 0.02], [0.041, 0.09]], clear, 3), spin([[0, 0.014], [0.034, 0.014], [0.0375, 0.058], [0, 0.058]], pour(0xc98a34), 1)); const ice = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, transparent: true, opacity: 0.4 }); put(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.03), ice), -0.006, 0.054, 0.004, 0.3, 0.5, 0.2).renderOrder = 2; put(new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.017, 20, 1, true, 0, 2.2), std(0xe07a1c, 0.6, 0, { side: THREE.DoubleSide })), 0.012, 0.072, -0.004, 0.5, 0, 1.1); }
    g.position.set(x, y, z); g.rotation.y = turn; scene.add(g); };
  drink('coupe', -2.7, 1.07, -0.3, 0.6); drink('rocks', -1.22, 1.07, -0.32, 1); drink('rocks', -2.0, 1.07, -0.35, 2.4); drink('coupe', -0.2, 0.76, 2.3, 2);
  // the menu board on the left wall, between the bar and the booth
  const mz = 1.1, my = 1.75, slate = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 1.12), std(0xffffff, 0.95, 0, { map: tex(menu(), 1, 1) })); slate.position.set(-W / 2 + 0.03, my, mz); slate.rotation.y = Math.PI / 2; slate.receiveShadow = true; scene.add(slate);
  for (const s of [-1, 1]) { box(0.05, 1.26, 0.07, -W / 2 + 0.025, my, mz + s * 0.455, wood); box(0.05, 0.07, 0.84, -W / 2 + 0.025, my + s * 0.595, mz, wood); }
  // the pass: a lit opening in the back wall, a steel shelf, a heat lamp over it and the tickets on their rail
  const px = 3.72, z = -D / 2, steel = std(0xb9bbbd, 0.38, 0.75), w = 1.2, y0 = 1.02, h = 0.95;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(w, h), std(0x000000, 1, 0, { emissive: 0xffffff, emissiveMap: tex(kitchen(), 1, 1), emissiveIntensity: 0.9 })); glow.position.set(px, y0 + h / 2, z + 0.012); scene.add(glow);
  for (const s of [-1, 1]) box(0.07, h + 0.14, 0.16, px + s * (w / 2 + 0.035), y0 + h / 2, z + 0.08, steel); box(w + 0.14, 0.07, 0.16, px, y0 + h + 0.035, z + 0.08, steel); box(w + 0.2, 0.05, 0.34, px, y0 - 0.025, z + 0.17, steel);
  box(w * 0.7, 0.05, 0.08, px, y0 + h - 0.1, z + 0.11, steel); const hot = box(w * 0.64, 0.02, 0.05, px, y0 + h - 0.135, z + 0.11, std(0xff9a4a, 1, 0, { emissive: 0xff7a2a, emissiveIntensity: 1.6 })); hot.castShadow = false;
  box(w * 0.9, 0.03, 0.03, px, y0 + h - 0.02, z + 0.175, steel); const paper = std(0xf6f1e4, 0.95), roll = dice(3); for (let i = 0; i < 5; i++) { const t = box(0.075, 0.15 + roll() * 0.07, 0.003, px - 0.4 + i * 0.19 + roll() * 0.03, 0, z + 0.193, paper); t.position.y = y0 + h - 0.035 - t.geometry.parameters.height / 2; t.rotation.z = (roll() - 0.5) * 0.08; t.castShadow = false; }
}
