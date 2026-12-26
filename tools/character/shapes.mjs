// Test models with known joints: a mannequin of any build, and the lab's own bodies moved into another pose.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as M from '../../lab/match.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const sub = (a, b) => a.map((x, i) => x - b[i]), mad = (a, b, s) => a.map((x, i) => x + b[i] * s), len = a => Math.hypot(...a), unit = a => a.map(x => x / (len(a) || 1));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const rot = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]], mul = (a, b) => [0, 3, 6].flatMap(c => rot(a, [b[c], b[c + 1], b[c + 2]]));
export const turn = (ax, d) => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return ax === 'x' ? [1, 0, 0, 0, c, s, 0, -s, c] : ax === 'y' ? [c, 0, -s, 0, 1, 0, s, 0, c] : [c, s, 0, -s, c, 0, 0, 0, 1]; };

export const body = id => { const b = readFileSync(`${ROOT}/assets/bodies/${id}/mobile.glb`); return M.readGlb(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
// The same body with bones turned (P: bone -> turn): { pos, tri, known }
export function posed(g, P) {
  const Q = {}, J = {}, go = n => { if (Q[n]) return; const u = g.up[n]; if (g.names.includes(u)) { go(u); J[n] = mad(J[u], rot(Q[u], sub(g.joints[n], g.joints[u])), 1); Q[n] = P[n] ? mul(Q[u], P[n]) : Q[u]; } else { J[n] = [...g.joints[n]]; Q[n] = P[n] || turn('x', 0); } }; g.names.forEach(go);
  const pos = new Float64Array(g.pos.length);
  for (let i = 0; i < pos.length / 3; i++) { const p = [g.pos[i * 3], g.pos[i * 3 + 1], g.pos[i * 3 + 2]]; for (let c = 0; c < 4; c++) { const w = g.amt[i * 4 + c]; if (!w) continue; const n = g.names[g.who[i * 4 + c]], v = mad(J[n], rot(Q[n], sub(p, g.joints[n])), 1); for (let k = 0; k < 3; k++) pos[i * 3 + k] += v[k] * w; } }
  return { pos, tri: g.tri, known: J };
}
// Turns for both arms or legs at once. out: degrees sideways, away from the body; elbow: forearm turned inwards.
export const arms = (out, elbow = 0) => ({ LeftArm: turn('z', out), RightArm: turn('z', -out), LeftForeArm: turn('z', -elbow), RightForeArm: turn('z', elbow) });
export const legs = out => ({ LeftUpLeg: turn('z', out), RightUpLeg: turn('z', -out) });

// arm: degrees away from hanging straight down; head, leg, wide: sizes; skirt, hair: lengths in metres
export function doll({ arm = 90, skirt = 0, hair = 0, head = 1, leg = 1, wide = 1, dense = 1 } = {}) {
  const pos = [], tri = [], N = Math.round(28 * dense), along = Math.round(14 * dense);
  const limb = (a, b, ra, rb, flat = 1) => {
    const x = unit(sub(b, a)), u = unit(cross(x, Math.abs(x[2]) < .9 ? [0, 0, 1] : [0, 1, 0])), v = cross(x, u), L = len(sub(b, a)), R = [], base = pos.length / 3;
    for (let i = 0; i <= 7; i++) { const t = i / 7 * Math.PI / 2; R.push([-ra * Math.cos(t), ra * Math.sin(t)]); } for (let i = 1; i < along; i++) R.push([L * i / along, ra + (rb - ra) * i / along]); for (let i = 7; i >= 0; i--) { const t = i / 7 * Math.PI / 2; R.push([L + rb * Math.cos(t), rb * Math.sin(t)]); }
    for (const [h, r] of R) for (let k = 0; k < N; k++) { const t = k / N * 2 * Math.PI, o = mad(mad([0, 0, 0], u, Math.cos(t) * r), v, Math.sin(t) * r); o[2] *= flat; pos.push(...mad(mad(a, x, h), o, 1)); }
    for (let i = 0; i < R.length - 1; i++) for (let k = 0; k < N; k++) { const p = base + i * N + k, q = base + i * N + (k + 1) % N; tri.push(p, q, p + N, q, q + N, p + N); }
  };
  const Y = y => y <= .92 ? y * leg : y - .92 + .92 * leg, known = { neck: [0, Y(1.49), 0] }, a = arm * Math.PI / 180, S = .17 + .1 * (wide - 1);
  limb([0, Y(1.49) + .13 + .06 * head, .01], [0, Y(1.49) + .13, .015], .085 * head, .07 * head); limb([0, Y(1.46), 0], [0, Y(1.6), 0], .045, .045); limb([0, Y(1.02), 0], [0, Y(1.36), 0], .13 * wide, .165 * wide, .72); limb([-S + .04, Y(1.42), 0], [S - .04, Y(1.42), 0], .07, .07); limb([0, Y(.93), 0], [0, Y(1), 0], .15 * wide, .13 * wide, .8);
  for (const [n, s] of [['Left', 1], ['Right', -1]]) {
    const at = d => [(S + d * Math.sin(a)) * s, Y(1.42) - d * Math.cos(a), 0]; limb(at(0), at(.28), .055, .042); limb(at(.28), at(.53), .042, .03); limb(at(.55), at(.69), .036, .02, .8);
    limb([.09 * s, Y(.92), 0], [.1 * s, Y(.5), 0], .08, .055); limb([.1 * s, Y(.5), 0], [.1 * s, Y(.09), -.01], .055, .036); limb([.1 * s, .045, -.03], [.11 * s, .035, .15], .042, .034);
    Object.assign(known, { [n + 'Arm']: at(0), [n + 'ForeArm']: at(.28), [n + 'Hand']: at(.53), [n + 'UpLeg']: [.09 * s, Y(.92), 0], [n + 'Leg']: [.1 * s, Y(.5), 0], [n + 'Foot']: [.1 * s, Y(.09), 0] });
  }
  if (skirt) limb([0, Y(1.0), 0], [0, Y(1.0 - skirt), 0], .15, .15 + skirt * .3, .8); if (hair) limb([0, Y(1.66), -.08], [0, Y(1.66 - hair), -.15], .08, .1, .5);
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), known };
}
