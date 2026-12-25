#!/usr/bin/env node
// Can the matcher copy an arm? Run: node tools/match/test.mjs   (no installs needed)
// Every reference here is made from a known shape, so the right answer is known before the fit starts.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as M from '../../lab/match.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const body = id => { const b = readFileSync(`${ROOT}/assets/bodies/${id}/mobile.glb`); return M.readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
let failed = 0;
const check = (label, ok, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${note ? '  ' + note : ''}`); };
const pc = x => x.toFixed(2) + '%';

// A drawn "photo": the arm's shape in a skin tone with shading and grain on a plain wall. The side
// one faces the upper arm square on, as when someone turns side-on and lets the arm hang.
function photo(mesh, joints, view, H = 900) {
  const F = M.frames(joints)[0], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const flat = p => view === 'front' ? [p[0], -p[1]] : [dot(p, F.deep), dot(p, F.axis)];
  const P = i => flat(mesh.pos.subarray(i * 3, i * 3 + 3));
  const n = mesh.pos.length / 3, pts = Array.from({ length: n }, (_, i) => P(i));
  const x0 = Math.min(...pts.map(p => p[0])), y0 = Math.min(...pts.map(p => p[1])), y1 = Math.max(...pts.map(p => p[1])), x1 = Math.max(...pts.map(p => p[0]));
  const s = (H - 80) / (y1 - y0), W = Math.ceil((x1 - x0) * s) + 400, on = new Uint8Array(W * H), at = p => [(p[0] - x0) * s + 200, (p[1] - y0) * s + 40];
  for (let k = 0; k < mesh.tri.length; k += 3) {
    const [a, b, c] = [0, 1, 2].map(q => at(pts[mesh.tri[k + q]])), area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!area) continue;
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++) for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
      const u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / area, v = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / area;
      if (u >= 0 && v >= 0 && u + v <= 1) on[y * W + x] = 1;
    }
  }
  const data = new Uint8ClampedArray(W * H * 4); let seed = 7;
  for (let i = 0; i < W * H; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; const g = (seed / 0x7fffffff - .5) * 24, c = on[i] ? [176, 128, 100] : [206, 210, 214]; for (let q = 0; q < 3; q++) data[i * 4 + q] = c[q] + g + (on[i] ? 14 * Math.sin((i % W) / 40) : 0); data[i * 4 + 3] = 255; }
  return { img: { data, width: W, height: H }, joints: joints.map(j => at(flat(j))) };
}
const armLength = j => M.frames(j).reduce((s, f) => s + f.length, 0);
function fromPhotos(mesh, joints, stations) {
  const [f, s] = ['front', 'side'].map(v => { const p = photo(mesh, joints, v); return { joints: p.joints, edges: M.tracePhoto(p.img, p.joints, stations) }; });
  return M.readPhotos(f, s, armLength(joints));
}

const marco = M.armOf(body('adult-base-01')), dante = body('dante'), danteArm = M.armOf(dante);
const own = M.readSurface(marco, marco.joints);
check('every station on the lab arm can be read', own.w.every(Boolean) && own.d.every(Boolean));

// 1. A made-up arm with known settings, read from a scan
const truth = { l: [1.08, .94], w: [1.3, 1.2, 1.1, 1.15, 1.2, 1.1, 1, .95], d: [1.2, 1.25, 1.1, 1.05, 1.1, 1.05, 1, .95] };
const made = M.reshape(marco, truth), scan = M.readSurface(made, made.joints);
const a = M.fit(marco, scan);
const off = Math.max(...a.k.l.map((x, i) => Math.abs(x - truth.l[i])), ...a.k.w.map((x, i) => Math.abs(x - truth.w[i])), ...a.k.d.map((x, i) => Math.abs(x - truth.d[i])));
check('made-up arm, scan: finds the settings it was made with', off < .01, `worst control off by ${(off * 100).toFixed(2)} points, gap ${pc(M.gap(own, scan))} -> ${pc(a.gap)} in ${a.rounds} rounds`);

// the score used everywhere below: stations the fit never saw
const held = (r, mesh, joints) => { const t = M.readSurface(mesh, joints, M.CHECK); return [M.gap(M.readSurface(marco, marco.joints, M.CHECK), t), M.gap(M.readSurface(r.mesh, r.mesh.joints, M.CHECK), t)]; };

// 2. The same arm from two drawn photos
const b = M.fit(marco, fromPhotos(made, made.joints, M.FIT)), hb = held(b, made, made.joints);
check('made-up arm, photos: unseen stations within 4%', hb[1] < 4, `${pc(hb[0])} -> ${pc(hb[1])}, missing ${b.missing.length}`);

// 3. A different body altogether: copy Dante's arm onto Marco
const c = M.fit(marco, M.readSurface(dante, danteArm.joints)), hc = held(c, dante, danteArm.joints);
check("Dante's arm on Marco, scan of the whole body: unseen stations within 3%", hc[1] < 3, `${pc(hc[0])} -> ${pc(hc[1])}, missing ${c.missing.length}`);
const d = M.fit(marco, fromPhotos(danteArm, danteArm.joints, M.FIT)), hd = held(d, dante, danteArm.joints);
check("Dante's arm on Marco, photos: unseen stations within 5%", hd[1] < 5, `${pc(hd[0])} -> ${pc(hd[1])}, missing ${d.missing.length}`);

// How much do sloppy taps cost? Every joint tapped about 1 cm off, in every mix of directions.
let worst = 0; const shot = ['front', 'side'].map(v => photo(danteArm, danteArm.joints, v));
for (let n = 0; n < 16; n++) {
  const [f, s] = shot.map((p, v) => {
    const px = Math.hypot(p.joints[2][0] - p.joints[0][0], p.joints[2][1] - p.joints[0][1]) / (armLength(danteArm.joints) * 100);
    const joints = p.joints.map((q, i) => { const t = (n * 3 + i * 5 + v * 7) * Math.PI / 8; return [q[0] + Math.cos(t) * px, q[1] + Math.sin(t) * px]; });
    return { joints, edges: M.tracePhoto(p.img, joints, M.FIT) };
  });
  worst = Math.max(worst, held(M.fit(marco, M.readPhotos(f, s, armLength(danteArm.joints))), dante, danteArm.joints)[1]);
}
check('photos with every tap 1 cm off: worst of 16 still within 8%', worst < 8, pc(worst));

// 4. A scan in other units, turned round, comes out the same
const turn = p => [p[2] * 100, p[1] * 100, -p[0] * 100], T = { tri: dante.tri, pos: new Float64Array(dante.pos.length) };
for (let i = 0; i < dante.pos.length; i += 3) T.pos.set(turn(dante.pos.subarray(i, i + 3)), i);
const e = M.fit(marco, M.readSurface(T, danteArm.joints.map(turn), M.FIT, { front: [1, 0, 0], scale: .01 }));
check('turned and rescaled scan gives the same arm', Math.max(...e.k.w.map((x, i) => Math.abs(x - c.k.w[i]))) < 1e-3);

// 5. Same input, same answer; and the arm stays attached
check('same reference twice gives identical results', JSON.stringify(M.fit(marco, scan).k) === JSON.stringify(a.k));
let moved = 0; marco.weight.forEach((w, i) => { if (w[0] + w[1] + w[2] < .05) moved = Math.max(moved, Math.hypot(...[0, 1, 2].map(q => c.mesh.pos[i * 3 + q] - marco.pos[i * 3 + q]))); });
check('the shoulder seam hardly moves', moved < .004, `${(moved * 1000).toFixed(1)} mm`);

// 6. Bad references say so instead of making nonsense
check('a blank photo finds no edges', M.tracePhoto({ data: new Uint8ClampedArray(200 * 200 * 4).fill(128), width: 200, height: 200 }, [[100, 20], [100, 100], [100, 180]], M.FIT).every(x => x === null));
const huge = M.fit(marco, { ...scan, w: scan.w.map(x => x * 5) });
check('an impossible width is stopped at the limit and reported', huge.limited.length >= 8 && Math.max(...huge.k.w) <= 2);
check('OBJ files read, including negative indices', M.readObj('v 0 0 0\nv 1 0 0\nv 1 1 0\nv 0 1 0\nf 1/1 2/2 3/3 4/4\nf -4 -3 -2').tri.join() === '0,1,2,0,2,3,0,1,2');
for (const id of ['adult-base-02', 'cole', 'rodin', 'tommy', 'dante']) { const x = M.armOf(body(id)), r = M.readSurface(x, x.joints, [...M.FIT, ...M.CHECK]); check(`${id}: every station can be read`, r.w.every(Boolean)); }
// Every pairing, both ways: is every control still readable afterwards, and is the copy close?
const arms = ['adult-base-01', 'dante', 'adult-base-02', 'cole', 'rodin', 'tommy'].map(id => [id, M.armOf(body(id))]); let low = [0], blind = 0;
for (const [x, A] of arms) for (const [y, B] of arms) if (x !== y) {
  const r = M.fit(A, M.readSurface(B, B.joints)), g = M.gap(M.readSurface(r.mesh, r.mesh.joints, M.CHECK), M.readSurface(B, B.joints, M.CHECK));
  blind += r.missing.length; if (g > low[0]) low = [g, `${y} onto ${x}`];
}
check('all 30 body pairings: unseen stations within 5%, nothing unreadable', low[0] < 5 && !blind, `worst ${pc(low[0])} (${low[1]}), unreadable ${blind}`);
console.log(failed ? `\n${failed} failed` : '\nall passed'); process.exit(failed ? 1 : 0);
