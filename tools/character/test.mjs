#!/usr/bin/env node
// Does a plain model come out as a working lab character? Run: node tools/character/test.mjs (no installs)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from '../../lab/character.mjs';
import * as M from '../../lab/match.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), buf = u8 => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length);
const file = id => M.readGlb(buf(readFileSync(`${ROOT}/assets/bodies/${id}/mobile.glb`))), T = C.templateOf(file('adult-base-01'));
let failed = 0; const check = (label, ok, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${note ? '  ' + note : ''}`); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), flat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), throws = f => { try { f(); return ''; } catch (e) { return e.message; } };

// ---------- bending ----------
const R = (ax, d) => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return ax === 'x' ? [1, 0, 0, 0, c, s, 0, -s, c] : ax === 'y' ? [c, 0, -s, 0, 1, 0, s, 0, c] : [c, s, 0, -s, c, 0, 0, 0, 1]; };
const rot = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]], mul = (a, b) => [0, 3, 6].flatMap(c => rot(a, [b[c], b[c + 1], b[c + 2]]));
const POSES = {
  squat: { LeftUpLeg: R('x', -95), RightUpLeg: R('x', -95), LeftLeg: R('x', 110), RightLeg: R('x', 110), LeftArm: R('x', -70), RightArm: R('x', -70) },
  reach: { LeftArm: R('z', 95), RightArm: R('z', -95) }, curl: { LeftForeArm: R('x', -110), RightForeArm: R('x', -110), Spine01: R('y', 25), Head: R('y', 40) },
  stride: { LeftUpLeg: R('x', -45), RightUpLeg: R('x', 30), RightLeg: R('x', 50), LeftArm: R('x', 40), RightArm: R('x', -40) },
};
// how much the worst thousandth of the edges stretch, in mm on a 1.7 m body, over all four poses
function stretch(g) {
  let lo = 1e9, hi = -1e9, worst = 0; for (let i = 1; i < g.pos.length; i += 3) { lo = Math.min(lo, g.pos[i]); hi = Math.max(hi, g.pos[i]); }
  for (const P of Object.values(POSES)) {
    const Q = {}, J = {}, go = n => {
      if (Q[n]) return; const u = g.up[n];
      if (g.names.includes(u)) { go(u); J[n] = rot(Q[u], g.joints[n].map((x, i) => x - g.joints[u][i])).map((x, i) => x + J[u][i]); Q[n] = P[n] ? mul(Q[u], P[n]) : Q[u]; } else { J[n] = g.joints[n]; Q[n] = P[n] || R('x', 0); }
    }; g.names.forEach(go);
    const p = new Float64Array(g.pos.length), e = [], at = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
    for (let i = 0; i < p.length / 3; i++) for (let c = 0; c < 4; c++) { const w = g.amt[i * 4 + c]; if (!w) continue; const b = g.names[g.who[i * 4 + c]], v = rot(Q[b], at(g.pos, i).map((x, k) => x - g.joints[b][k])); for (let k = 0; k < 3; k++) p[i * 3 + k] += w * (v[k] + J[b][k]); }
    for (let t = 0; t < g.tri.length; t += 3) for (let c = 0; c < 3; c++) { const a = g.tri[t + c], b = g.tri[t + (c + 1) % 3]; e.push(dist(at(p, a), at(p, b)) - dist(at(g.pos, a), at(g.pos, b))); }
    e.sort((a, b) => b - a); worst = Math.max(worst, e[Math.floor(e.length * .001)] * 1700 / (hi - lo));
  }
  return worst;
}
// the known joints of a lab body in the frame stand() puts it in
function truth(g, height) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], g.pos[i]); hi[i % 3] = Math.max(hi[i % 3], g.pos[i]); }
  const s = height / (hi[1] - lo[1]), o = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; return Object.fromEntries(C.POINTS.map(n => [n, g.joints[n].map((x, i) => (x - o[i]) * s)]));
}

// ---------- a mannequin with its arms straight out ----------
{
  const src = C.mannequin(), m = C.stand(src, { height: 1.78 }), q = C.guess(C.outline(m)), known = truth({ pos: src.pos, joints: src.known }, 1.78), off = C.POINTS.map(n => flat(q.points[n], known[n]) * 100);
  check('mannequin: joints found by themselves within 6 cm', Math.max(...off) < 6 && !q.assumed.length, `worst ${Math.max(...off).toFixed(1)} cm`);
  const glb = C.writeGlb(src, C.rig(T, m, q.points), { name: 'Test dummy' }), g = M.readGlb(buf(glb)), way = (J, a, b) => { const d = J[b].map((x, i) => x - J[a][i]), l = Math.hypot(...d); return d.map(x => x / l); };
  check('mannequin: stands the way Marco stands', ['LeftArm:LeftForeArm', 'RightForeArm:RightHand', 'LeftUpLeg:LeftLeg', 'RightLeg:RightFoot'].every(k => dist(way(g.joints, ...k.split(':')), way(T.J, ...k.split(':'))) < 1e-3));
  check('mannequin: keeps its own limb lengths', ['LeftArm:LeftForeArm', 'LeftForeArm:LeftHand', 'RightUpLeg:RightLeg', 'RightLeg:RightFoot'].every(k => { const [a, b] = k.split(':'); return Math.abs(dist(g.joints[a], g.joints[b]) - dist(q.points[a], q.points[b])) < 1e-3; }));
  check('mannequin: bends without tearing', stretch(g) < 30, `${stretch(g).toFixed(1)} mm`);
  let sum = 0, bad = 0; for (let i = 0; i < g.amt.length; i += 4) { sum = g.amt[i] + g.amt[i + 1] + g.amt[i + 2] + g.amt[i + 3]; if (Math.abs(sum - 1) > 1e-3) bad++; } check('every point is held by bones, fully', bad === 0, `${bad} wrong`);
  check('has every bone the moves and the Match page use', !throws(() => M.bodyOf(g, 'x')) && T.names.every(n => g.world[n]));
  const n = C.about(glb), r = C.rename(glb, 'Zoë & Co'); check('the file says who it is, and can be renamed', n.name === 'Test dummy' && n.id === 'test-dummy' && C.about(r).name === 'Zoë & Co' && C.about(r).id === 'zoe-co' && M.readGlb(buf(r)).pos.length === g.pos.length, JSON.stringify(C.about(r)));
  check('a lab body is not mistaken for a saved character', C.about(buf(readFileSync(`${ROOT}/assets/bodies/dante/mobile.glb`))) === null);

  // lying on its back and turned away: two presses put it right
  const lie = { ...src, pos: Float64Array.from(src.pos, (_, i) => i % 3 === 0 ? src.pos[i] : i % 3 === 1 ? -src.pos[i + 1] : src.pos[i - 1]) }, up = C.stand(lie, { height: 1.78, tip: 3 }), up2 = C.stand(lie, { height: 1.78, tip: 1 });
  check('a model lying down can be stood up', [up, up2].some(x => x.pos.every((v, i) => Math.abs(v - m.pos[i]) < 1e-6)));
  const obj = M.readObj([...Array(src.pos.length / 3).keys()].map(i => `v ${src.pos.slice(i * 3, i * 3 + 3).join(' ')}`).join('\n') + '\n' + [...Array(src.tri.length / 3).keys()].map(i => `f ${Array.from(src.tri.slice(i * 3, i * 3 + 3), v => v + 1).join(' ')}`).join('\n'));
  check('an OBJ works too', M.readGlb(buf(C.writeGlb(obj, C.rig(T, C.stand(obj, { height: 1.78 }), q.points), { name: 'o' }))).pos.length === g.pos.length);
  check('dots on top of each other are refused', /on top of each other/.test(throws(() => C.rig(T, m, { ...q.points, LeftHand: q.points.LeftForeArm }))), throws(() => C.rig(T, m, { ...q.points, LeftHand: q.points.LeftForeArm })));

  // adding one to the lab for good
  const dir = mkdtempSync(`${tmpdir()}/lab-`); try {
    const before = readFileSync(`${ROOT}/assets/bodies/bodies.json`, 'utf8'); writeFileSync(`${dir}/bodies.json`, before); writeFileSync(`${dir}/x.glb`, glb);
    const add = (...a) => { try { execFileSync(process.execPath, [`${ROOT}/tools/character/add.mjs`, ...a], { env: { ...process.env, LAB_BODIES: dir }, stdio: 'pipe' }); return 0; } catch (e) { return e.status; } };
    const one = add(`${dir}/x.glb`), after = readFileSync(`${dir}/bodies.json`, 'utf8'), L = JSON.parse(after), two = add(`${dir}/x.glb`), three = add(`${ROOT}/assets/bodies/dante/mobile.glb`);
    check('add.mjs lists it, leaves the rest alone, refuses repeats and other files', one === 0 && L.at(-1).id === 'test-dummy' && after.startsWith(before.trimEnd().replace(/\s*\]$/, '')) && two === 1 && three === 1, `${one} ${two} ${three}`);
  } finally { rmSync(dir, { recursive: true }); }
}

// ---------- the lab's own bodies, with their skeletons taken away ----------
// Tariq's elbow bones sit by his wrists, so his own joints are no answer key. Tommy's hands touch his thighs.
for (const id of ['dante', 'adult-base-02', 'cole', 'rodin', 'tommy']) {
  const g = file(id), m = C.stand(g, { height: 1.7 }), q = C.guess(C.outline(m)), real = truth(g, 1.7), off = C.POINTS.map(n => flat(q.points[n], real[n]) * 100), worst = Math.max(...off), mean = off.reduce((a, b) => a + b) / off.length;
  if (id === 'tommy') check('tommy: says it is not sure about the arms', q.assumed.includes('arms'), `worst ${worst.toFixed(1)} cm`);
  else check(`${id}: joints found by themselves within 6 cm`, worst < 6 && !q.assumed.length, `average ${mean.toFixed(1)}, worst ${worst.toFixed(1)} cm`);
  const own = stretch(g), now = M.readGlb(buf(C.writeGlb(g, C.rig(T, m, id === 'tommy' ? real : q.points), { name: id }))), s = stretch(now);
  check(`${id}: bends about as cleanly as on his own skeleton`, s < own * 1.25, `${s.toFixed(1)} mm, his own ${own.toFixed(1)} mm`);
}

// ---------- a body changed on the Match page ----------
{
  const g = file('cole'), b = M.bodyOf(g, 'cole'), same = M.readGlb(buf(C.writeGlb(g, C.fromMatch(g, b, M.neutral()), { name: 'c' })));
  const lift = same.pos[1] - g.pos[1]; let far = 0; for (let i = 0; i < g.pos.length; i++) far = Math.max(far, Math.abs(same.pos[i] - g.pos[i] - (i % 3 === 1 ? lift : 0)));
  check('match: nothing changed gives the same body back', far < 1e-5 && g.names.every(n => dist(same.joints[n], [g.joints[n][0], g.joints[n][1] + lift, g.joints[n][2]]) < 1e-5), `${(far * 1000).toFixed(3)} mm`);
  const d = M.bodyOf(file('dante'), 'dante'); let k = M.neutral(); for (const p of ['torso', 'leg', 'arm', 'hand']) k = M.fit(b, k, p, M.readBody(d, p)).controls;
  const want = M.reshape(b, k), glb = C.writeGlb(g, C.fromMatch(g, b, k), { name: 'c', source: 'match' }), got = M.readGlb(buf(glb)), up = got.pos[1] - want.pos[1]; far = 0; for (let i = 0; i < want.pos.length; i++) far = Math.max(far, Math.abs(got.pos[i] - want.pos[i] - (i % 3 === 1 ? up : 0)));
  const joint = Math.max(...['Left', 'Right'].flatMap((s, q) => [['Arm', 'arm', 0], ['ForeArm', 'arm', 1], ['Hand', 'arm', 2], ['UpLeg', 'leg', 0], ['Leg', 'leg', 1], ['Foot', 'leg', 2]].map(([n, p, i]) => { const w = want.at[p][q][i]; return dist(got.joints[s + n], [w[0], w[1] + up, w[2]]); }))) * 1000;
  check('match: Cole shaped like Dante saves with that shape', far < 1e-5, `${(far * 1000).toFixed(3)} mm`); check('match: his bones moved with him', joint < 8, `worst joint ${joint.toFixed(1)} mm off`);
  const s = stretch(got), own = stretch(g); check('match: and he still bends cleanly', s < own * 1.25, `${s.toFixed(1)} mm, before ${own.toFixed(1)} mm`);
}
console.log(failed ? `\n${failed} failed` : '\nall passed'); process.exit(failed ? 1 : 0);
