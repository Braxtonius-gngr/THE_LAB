#!/usr/bin/env node
// Can the matcher copy a body? Run: node tools/match/test.mjs   (no installs needed)
// Every reference here is made from a known shape, so the right answer is known before the fit starts.
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as M from '../../lab/match.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), PARTS = Object.keys(M.PARTS);
const file = id => { const b = readFileSync(`${ROOT}/assets/bodies/${id}/mobile.glb`); return M.readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
// Run with no arguments it starts every group side by side; `test.mjs basics` (or any other) runs one.
const GROUPS = ['basics', ...PARTS.flatMap(p => [`photos-${p}`, `pairs-${p}`]), 'whole'], ONE = process.argv[2];
if (!ONE) {
  const codes = await Promise.all(GROUPS.map(g => new Promise(done => { const c = spawn(process.execPath, [fileURLToPath(import.meta.url), g]); let t = ''; c.stdout.on('data', d => t += d); c.stderr.on('data', d => t += d); c.on('close', n => { process.stdout.write(t); done(n); }); })));
  console.log(codes.every(c => c === 0) ? '\nall passed' : '\nsome failed'); process.exit(codes.every(c => c === 0) ? 0 : 1);
}
if (!GROUPS.includes(ONE)) { console.error('groups: ' + GROUPS.join(' ')); process.exit(2); }
let failed = 0;
const check = (label, ok, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${note ? '  ' + note : ''}`); };
const pc = x => x === null ? 'nothing to score' : x.toFixed(2) + '%';

// A drawn "photo": the body's outline in a skin tone with shading and grain on a plain wall.
function photo(body, part, view, H = part === 'arm' || part === 'hand' ? 900 : 1500) {
  const { pts, tri, joints } = M.drawing(body, part, view), lo = c => pts.reduce((m, p) => Math.min(m, p[c]), 1e9), hi = c => pts.reduce((m, p) => Math.max(m, p[c]), -1e9);
  const x0 = lo(0), y0 = lo(1), s = (H - 80) / (hi(1) - y0), W = Math.ceil((hi(0) - x0) * s) + 400, on = new Uint8Array(W * H), at = p => [(p[0] - x0) * s + 200, (p[1] - y0) * s + 40];
  for (let k = 0; k < tri.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map(q => at(pts[tri[k + q]])), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!area) continue;
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
      const u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area, v = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) on[y * W + x] = 1;
    }
  }
  const data = new Uint8ClampedArray(W * H * 4); let seed = 7;
  for (let i = 0; i < W * H; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; const g = (seed / 0x7fffffff - .5) * 24, c = on[i] ? [176, 128, 100] : [206, 210, 214]; for (let q = 0; q < 3; q++) data[i * 4 + q] = c[q] + g + (on[i] ? 14 * Math.sin((i % W) / 40) : 0); data[i * 4 + 3] = 255; }
  return { img: { data, width: W, height: H }, joints: joints.map(at) };
}
const length = (b, part) => M.frames(M.jointsOf(b, part)).reduce((s, f) => s + f.length, 0);
const shoot = (b, part) => ['front', 'side'].map(v => photo(b, part, v));
const traced = (b, part, shots, move = q => q) => {
  const [f, s] = shots.map((p, v) => { const joints = p.joints.map((q, i) => move(q, i, v, p)); return { joints, edges: M.tracePhoto(p.img, part, joints) }; });
  return M.readPhotos(part, f, s, length(b, part));
};
// the score: stations the fit never saw, worst side
const held = (body, c, part, truth) => { const m = M.reshape(body, c), t = M.readBody(truth, part, 0, M.PARTS[part].check); return Math.max(...(part === 'torso' ? [0] : [0, 1]).map(s => M.gap(M.readBody(m, part, s, M.PARTS[part].check), t) ?? 1e9)); };

const ids = ['adult-base-01', 'dante', 'adult-base-02', 'cole', 'rodin', 'tommy'], glb = Object.fromEntries(ids.map(i => [i, file(i)])), all = Object.fromEntries(ids.map(i => [i, M.bodyOf(glb[i], i)]));
const marco = all['adult-base-01'], dante = all.dante, none = M.neutral();

if (ONE === 'basics') {
for (const id of ids) check(`${id}: every station can be read`, PARTS.every(p => [0, 1].every(s => ['fit', 'check'].every(k => { const st = M.PARTS[p][k], r = M.readBody(all[id], p, s, st); return r.w.every(Boolean) && r.d.every((x, i) => x || st[i][2]); }))));
{ const m = M.reshape(marco, none); let far = 0; m.pos.forEach((x, i) => { far = Math.max(far, Math.abs(x - marco.pos[i])); }); check('neutral controls change nothing', far < 1e-5, `${(far * 1000).toFixed(4)} mm`); }

// 1. A made-up body with known settings, read from a scan
const limb = { l: [1.08, .94], w: [1.3, 1.2, 1.1, 1.15, 1.2, 1.1, 1, .95], d: [1.2, 1.25, 1.1, 1.05, 1.1, 1.05, 1, .95] };
const fist = { l: [1.08, .94], w: [1.12], d: [1.2] }, truth = { hand: [fist, fist], arm: [limb, limb], leg: [limb, limb], torso: { l: [1.05], w: [1.12, 1.18, 1.25, 1.2, 1.1], d: [1.1, 1.2, 1.3, 1.25, 1], shoulder: 1.1 } };
const made = M.reshape(marco, truth);
for (const p of PARTS) {
  // (the other parts are already right, as thighs also depend on the hips)
  const r = M.fit(marco, truth, p, M.readBody(made, p)), k = p === 'torso' ? r.controls.torso : r.controls[p][0], t = p === 'torso' ? truth.torso : truth[p][0];
  const off = Math.max(...['l', 'w', 'd'].flatMap(c => k[c].map((x, i) => Math.abs(x - t[c][i]))), Math.abs((k.shoulder || 1) - (t.shoulder || 1)));
  check(`made-up ${p}, scan: finds the settings it was made with`, off < .02, `worst control off by ${(off * 100).toFixed(2)} points, ${r.rounds} rounds`);
}

}

// 2. A different body altogether: copy Dante onto Marco from drawn photos, then with sloppy taps
for (const p of PARTS) if (ONE === `photos-${p}`) {
  const shots = shoot(dante, p), r = M.fit(marco, none, p, traced(dante, p, shots)), g = held(marco, r.controls, p, dante);
  check(`Dante's ${p} on Marco, photos: unseen stations within 4%`, g < 4 && !r.missing.length, `${pc(held(marco, none, p, dante))} -> ${pc(g)}, missing ${r.missing.length}`);
  let worst = 0; const off = p === 'hand' ? .4 : 1;   // cm; a hand fills the photo, so taps land closer
  for (let n = 0; n < 8; n++) {
    const px = q => { const j = q.joints; return M.PARTS[p].segments.reduce((s, _, i) => s + Math.hypot(j[i][0] - j[i + 1][0], j[i][1] - j[i + 1][1]), 0) / (length(dante, p) * 100) * off; };
    const t = traced(dante, p, shots, (q, i, v, shot) => { const a = (n * 3 + i * 5 + v * 7) * Math.PI / 4; return [q[0] + Math.cos(a) * px(shot), q[1] + Math.sin(a) * px(shot)]; });
    worst = Math.max(worst, held(marco, M.fit(marco, none, p, t).controls, p, dante));
  }
  check(`Dante's ${p}, photos with every tap ${off} cm off: worst of 8 within 8%`, worst < 8, pc(worst));
}

if (ONE === 'whole') {
// 3. The whole physique, part after part, from one full-body scan in other units and turned round
const turn = p => [p[2] * 100, p[1] * 100, -p[0] * 100], T = { tri: glb.dante.tri, pos: new Float64Array(glb.dante.pos.length) };
for (let i = 0; i < T.pos.length; i += 3) T.pos.set(turn(glb.dante.pos.subarray(i, i + 3)), i);
const scan = p => M.readSurface(T, p, [...M.jointsOf(dante, p), ...(p === 'torso' ? [dante.at.arm[0][0]] : [])].map(turn), M.PARTS[p].fit, { front: p === 'hand' ? turn(M.facing(dante, p)) : [1, 0, 0], scale: .01 });
const go = order => order.reduce((c, p) => M.fit(marco, c, p, scan(p)).controls, none), c1 = go(['torso', 'leg', 'arm', 'hand']), c2 = go(['hand', 'arm', 'leg', 'torso']);
for (const p of PARTS) check(`whole body from one scan: ${p} within 4% at unseen stations`, held(marco, c1, p, dante) < 4, pc(held(marco, c1, p, dante)));
const apart = Math.max(...PARTS.map(p => Math.abs(held(marco, c1, p, dante) - held(marco, c2, p, dante))));
check('the order the parts are done in makes no real difference', apart < .5, `scores differ by ${apart.toFixed(3)} points`);
check('same reference twice gives identical results', JSON.stringify(go(['torso', 'leg', 'arm', 'hand'])) === JSON.stringify(c1));

// 4. The body stays in one piece: no edge of the surface gets torn long
{ const a = marco, b = M.reshape(marco, c1); let most = 0; const e = (m, i, j) => Math.hypot(...[0, 1, 2].map(q => m.pos[i * 3 + q] - m.pos[j * 3 + q]));
  for (let k = 0; k < a.tri.length; k += 3) for (const [x, y] of [[0, 1], [1, 2], [2, 0]]) most = Math.max(most, e(b, a.tri[k + x], a.tri[k + y]) - e(a, a.tri[k + x], a.tri[k + y]));
  check('no tears: no edge grows by more than 1 cm', most < .01, `${(most * 1000).toFixed(1)} mm`); }

// 5. Bad references say so instead of making nonsense
check('a blank photo finds no edges', M.tracePhoto({ data: new Uint8ClampedArray(200 * 200 * 4).fill(128), width: 200, height: 200 }, 'arm', [[100, 20], [100, 100], [100, 180]]).every(x => x === null));
{ const s = scan('arm'), r = M.fit(marco, none, 'arm', { ...s, w: s.w.map(x => x * 5) }); check('an impossible width is stopped at the limit and reported', r.limited.length >= 8 && Math.max(...r.controls.arm[0].w) <= 2); }
check('OBJ files read, including negative indices', M.readObj('v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1/1 2/2 3/3 4/4\nf -4 -3 -2').tri.join() === '0,1,2,0,2,3,0,1,2');

}

// 6. Every pairing, every part
for (const p of PARTS) if (ONE === `pairs-${p}`) {
  let low = [0], blind = 0;
  for (const x of ids) for (const y of ids) if (x !== y) { const r = M.fit(all[x], none, p, M.readBody(all[y], p)), g = held(all[x], r.controls, p, all[y]); blind += r.missing.length; if (g > low[0]) low = [g, `${y} onto ${x}`]; }
  check(`${p}: all 30 body pairings within 5% at unseen stations, nothing unreadable`, low[0] < 5 && !blind, `worst ${pc(low[0])} (${low[1]}), unreadable ${blind}`);
}
process.exit(failed ? 1 : 0);
