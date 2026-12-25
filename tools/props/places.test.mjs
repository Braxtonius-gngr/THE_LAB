// Checks every place in world/places.mjs without opening a browser:  node --test tools/props/places.test.mjs
// Its props exist, the furniture stands inside the walls, and people can walk to every spot and seat.
// The bar is held to more: nothing stands inside anything else, and its stools, chairs and booths can be sat on.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from '../../assets/vendor/three/three.module.js';
import { PLACES } from '../../world/places.mjs';
import { deriveSeats, seatWords } from '../../world/seats.mjs';
import { Nav } from '../../world/nav.mjs';
const root = new URL('../../', import.meta.url), CAT = JSON.parse(readFileSync(new URL('assets/props/props.json', root), 'utf8')).props, SIZES = Object.fromEntries(CAT.filter(p => p.size).map(p => [p.id, p.size]));
const box = p => { const [w, h, d] = SIZES[p.id], c = Math.abs(Math.cos(p.ry || 0)), s = Math.abs(Math.sin(p.ry || 0)), X = w * c + d * s, Z = w * s + d * c, y = p.y || 0; return { id: p.id, x0: p.x - X / 2, x1: p.x + X / 2, z0: p.z - Z / 2, z1: p.z + Z / 2, y0: y, y1: y + h }; };
const solid = p => { const [w, h, d] = SIZES[p.id], m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d)); m.position.set(p.x, (p.y || 0) + h / 2, p.z); m.rotation.y = p.ry || 0; return m; };
const setUp = P => { const props = P.props(P.W, P.D, P.H), sized = props.filter(p => SIZES[p.id]); return { props, sized, nav: new Nav(P.W, P.D, sized.map(solid)), seats: { ...deriveSeats(props, SIZES), ...P.seats } }; };
const canWalk = (nav, a, b) => { const path = nav.path(a, b); let p = a; for (const q of path.slice(0, -1)) { if (!nav.clear(p.x, p.z, q.x, q.z)) return false; p = q; } return path.length > 1 || nav.clear(a.x, a.z, b.x, b.z); };

for (const [key, P] of Object.entries(PLACES)) {
  test(`${key}: every prop is in the lab, with a desktop and a phone file`, () => { for (const p of P.props(P.W, P.D, P.H)) for (const t of ['desktop', 'mobile']) assert.ok(existsSync(new URL(`assets/props/${p.id}/${t}.glb`, root)), `${p.id} ${t}`); });
  test(`${key}: every standing spot is inside the walls`, () => { for (const [k, v] of Object.entries(P.spots)) assert.ok(Math.abs(v.x) < P.W / 2 - .2 && Math.abs(v.z) < P.D / 2 - .2, k); assert.ok(P.spots.door && P.spots[P.spawnHost.at] && P.spots[P.guest.first], 'door, the host\'s spot and the guest\'s first spot are needed'); });
}
const bar = () => { assert.ok(PLACES.bar, 'there is no bar yet'); return PLACES.bar; };
test('bar: it is where the men\'s lives say they are in the evening', () => { assert.equal(bar().location, 'the-bar'); assert.equal(bar().host, 'marco'); assert.equal(bar().guest.key, 'dante'); });
test('bar: the furniture stands inside the walls and not inside other furniture', () => {
  const P = bar(), b = setUp(P).sized.map(box), out = b.filter(x => x.x0 < -P.W / 2 - .02 || x.x1 > P.W / 2 + .02 || x.z0 < -P.D / 2 - .02 || x.z1 > P.D / 2 + .02 || x.y1 > P.H + .01).map(x => x.id); assert.deepEqual(out, []);
  const hits = []; for (let i = 0; i < b.length; i++) for (let j = i + 1; j < b.length; j++) { const o = (p, q) => Math.min(b[i][q], b[j][q]) - Math.max(b[i][p], b[j][p]); const onBackBar = (/backbar/.test(b[i].id) && b[j].y0 > 1) || (/backbar/.test(b[j].id) && b[i].y0 > 1); /* on its counter, under its shelves */ if (!onBackBar && Math.min(o('x0', 'x1'), o('z0', 'z1'), o('y0', 'y1')) > .03 && !(/chair|booth/.test(b[i].id + b[j].id) && /twotop/.test(b[i].id + b[j].id))) hits.push(`${b[i].id} in ${b[j].id}`); } assert.deepEqual(hits, []);
});
test('bar: everyone can walk from the door to every spot, and Marco can get behind the bar', () => { const P = bar(), { nav } = setUp(P); for (const [k, v] of Object.entries(P.spots)) { assert.ok(nav.freeAt(v.x, v.z), `${k} is inside furniture`); if (k !== 'door') assert.ok(canWalk(nav, P.spots.door, v), `no way to ${k}`); } });
test('bar: six stools, six chairs and a booth to sit on, stools at stool height, facing the bar', () => {
  const P = bar(), { seats } = setUp(P), of = g => Object.values(seats).filter(s => s.group === g); assert.equal(of('stool').length, 6); assert.equal(of('chair').length, 6); assert.ok(of('booth').length >= 2); assert.ok(seatWords(seats).sit.includes('stool') && seatWords(seats).lean.includes('counter'));
  for (const s of of('stool')) { assert.ok(s.y > .25 && s.y < .36, `hips at ${s.y}`); assert.ok(Math.cos(s.yaw) < -.99, 'a stool faces the bar (-z)'); }
});
test('bar: things on the counters rest on them', () => { const P = bar(), b = setUp(P).sized.map(box); for (const t of b.filter(x => x.y0 > .3 && x.y0 < 1.6 && !/window|menuboard/.test(x.id))) { const cx = (t.x0 + t.x1) / 2, cz = (t.z0 + t.z1) / 2; assert.ok(b.some(s => s !== t && cx > s.x0 && cx < s.x1 && cz > s.z0 && cz < s.z1 && s.y0 < .1 && t.y0 <= s.y1 + .02), `${t.id} floats`); } });
test('bar: nothing solid covers the river windows', () => { const P = bar(), b = setUp(P).sized.map(box); for (const w of [].concat(P.window)) assert.deepEqual(b.filter(x => x.x0 < w.x + w.w / 2 - .05 && x.x1 > w.x - w.w / 2 + .05 && x.y1 > w.y - w.h / 2 + .4 && x.z1 > P.D / 2 - .3).map(x => x.id), [], `window at ${w.x}`); });
test('bar: the ceiling fan hangs from the ceiling, clear of the beams and of heads', () => { const P = bar(), f = setUp(P).sized.map(box).find(x => x.id === 'b-ceilingfan'); assert.ok(f, 'there is no fan'); assert.ok(Math.abs(f.y1 - P.H) < .02, `its top is at ${f.y1}`); assert.ok(f.y0 > 2.2, `it hangs to ${f.y0}`); for (let i = 0; i < 5; i++) { const x = -P.W / 2 + (i + .5) * P.W / 5; assert.ok(f.x1 < x - .08 || f.x0 > x + .08, `it meets the beam at ${x}`); } });
test('bar: a bus tub, full size, up on the ice machine', () => { const b = setUp(bar()).sized.map(box), t = b.find(x => x.id === 'b-busbin'), m = b.find(x => x.id === 'b-icemachine'); assert.ok(t, 'there is no tub'); assert.ok(Math.max(t.x1 - t.x0, t.z1 - t.z0) > .4, 'it is too small'); assert.ok(Math.abs(t.y0 - m.y1) < .02, `it stands at ${t.y0}, the ice machine ends at ${m.y1}`); assert.ok(t.x0 > m.x0 - .02 && t.x1 < m.x1 + .02 && t.z0 > m.z0 - .02 && t.z1 < m.z1 + .02, 'it hangs over the edge'); });
test('bar: the garnish tray is on the bar, on Marco\'s side of it', () => { const P = bar(), t = setUp(P).sized.map(box).find(x => x.id === 'b-garnish'); assert.ok(t, 'there is no tray'); assert.ok(Math.abs(t.y0 - 1.07) < .02 && t.z1 < -.6 && t.z0 > -1.07, JSON.stringify(t)); });
test('bar: the till is on the back counter, in Marco\'s reach', () => { const P = bar(), t = setUp(P).sized.map(box).find(x => x.id === 'b-register'); assert.ok(t, 'there is no till'); assert.ok(Math.abs(t.y0 - 1.06) < .02 && t.z1 < -P.D / 2 + 1 && Math.abs((t.x0 + t.x1) / 2 - P.spots.well.x) < .8, JSON.stringify(t)); });
// The bar is two counters end to end, and world/bar-room.mjs closes the gap between their bodies. This reads the counter's own file, builds the room, and looks into the gap.
test('bar: the piece between the two counters matches them: planks in line with theirs, and the brass rail runs across', () => {
  const file = readFileSync(new URL('assets/props/b-barcounter/desktop.glb', root)), cut = file.readUInt32LE(12), g = JSON.parse(file.subarray(20, 20 + cut)), a = g.accessors[g.meshes[0].primitives[0].attributes.POSITION], bv = g.bufferViews[a.bufferView], P = [], nodes = g.nodes.map(n => { const o = new THREE.Object3D(); if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale); return o; });
  g.nodes.forEach((n, i) => (n.children || []).forEach(c => nodes[i].add(nodes[c]))); const holder = nodes[g.nodes.findIndex(n => n.mesh === 0)]; holder.updateWorldMatrix(true, false);
  for (let i = 0; i < a.count; i++) { const at = 28 + cut + (bv.byteOffset || 0) + (a.byteOffset || 0) + i * (bv.byteStride || 12); P.push(new THREE.Vector3(file.readFloatLE(at), file.readFloatLE(at + 4), file.readFloatLE(at + 8)).applyMatrix4(holder.matrixWorld)); }
  const max = (l, k, s = 1) => l.reduce((m, v) => Math.max(m, s * v[k]), -9) * s, mid = P.filter(v => Math.abs(v.x) < .85), planks = max(mid.filter(v => v.y > .3 && v.y < .8), 'z'), rail = mid.filter(v => v.y > .09 && v.y < .16 && v.z > planks + .03), railY = (max(rail, 'y') + max(rail, 'y', -1)) / 2, railZ = max(rail, 'z'), end = max(P.filter(v => v.y > .2 && v.y < .5), 'x');
  const B = bar(), [l, r] = B.props(B.W, B.D, B.H).filter(p => p.id === 'b-barcounter').sort((p, q) => p.x - q.x), x0 = l.x + end, x1 = r.x - end; assert.ok(rail.length > 20 && x1 - x0 > .1 && x1 - x0 < .5, `rail ${rail.length}, gap ${x1 - x0}`);
  const any = () => new Proxy(() => {}, { get: () => any(), set: () => true, apply: () => any() }), was = globalThis.document; globalThis.document = { createElement: () => ({ getContext: any }) }; const scene = new THREE.Scene(), wall = () => new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
  try { B.dress({ scene, floor: wall(), ceil: wall(), walls: { back: wall(), front: wall(), left: wall(), right: wall() }, windows: [].concat(B.window), W: B.W, D: B.D, H: B.H }); } finally { if (was) globalThis.document = was; else delete globalThis.document; } scene.updateMatrixWorld(true);
  const see = (x, y) => new THREE.Raycaster(new THREE.Vector3(x, y, l.z + 1), new THREE.Vector3(0, 0, -1), 0, 1.6).intersectObjects(scene.children, true)[0], tones = new Set();
  for (let i = 0; i < 12; i++) { const x = x0 + (i + .5) * (x1 - x0) / 12, w = see(x, .5), b = see(x, railY), c = w?.object.material.color.clone().convertLinearToSRGB();
    assert.ok(w && Math.abs(w.point.z - l.z - planks) < .015, `at ${x.toFixed(2)} the wood is ${w ? ((w.point.z - l.z - planks) * 100).toFixed(1) + ' cm off the planks' : 'missing'}`); const tone = (c.r + c.g + c.b) / 3 * 255; assert.ok(tone > 65 && tone < 125, `wood tone ${tone | 0}, the planks run from 65 to 120`); tones.add(c.getHexString());
    assert.ok(b && b.object.material.metalness > .5 && Math.abs(b.point.z - l.z - railZ) < .012, `the rail stops at ${x.toFixed(2)}`); }
  assert.ok(tones.size > 1, 'one flat colour, not planks');
});
