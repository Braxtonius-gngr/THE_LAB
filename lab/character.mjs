// Turn a plain 3D model (a scan, a finished wish, any upload) into a lab character: find its joints, give it
// the lab's skeleton, tie its skin to the bones, stand it in the lab's pose, and write a GLB. No DOM and no
// Three.js, so tools/character/test.mjs runs the same code as lab/character.html.
//
// The skeleton and the way skin follows it come from Marco (the template): the animation packs were made on
// his rig, so a character with his bones, resting in his stance, plays every clip as it is.
import { reshape, SIZE } from './match.mjs';

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix = (a, b, t) => mad(a, sub(b, a), t);
// 3 x 3 rotations, by column
const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const rot = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]];
const flip = m => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const times = (a, b) => [0, 3, 6].flatMap(c => rot(a, [b[c], b[c + 1], b[c + 2]]));
// the shortest turn that takes direction a onto direction b
function turn(a, b) {
  a = unit(a); b = unit(b); const v = cross(a, b), c = dot(a, b);
  if (c < -.9999) { const n = unit(cross(a, Math.abs(a[0]) < .9 ? [1, 0, 0] : [0, 1, 0])); return [0, 1, 2].flatMap(j => [0, 1, 2].map(i => 2 * n[i] * n[j] - (i === j ? 1 : 0))); }
  const k = 1 / (1 + c), [x, y, z] = v;
  return [c + k * x * x, k * x * y + z, k * x * z - y, k * x * y - z, c + k * y * y, k * y * z + x, k * x * z + y, k * y * z - x, c + k * z * z];
}
function quat(m) {
  const [a, b, c, d, e, f, g, h, i] = m, t = a + e + i; let q;
  if (t > 0) { const s = 2 * Math.sqrt(t + 1); q = [(f - h) / s, (g - c) / s, (b - d) / s, s / 4]; }
  else if (a > e && a > i) { const s = 2 * Math.sqrt(1 + a - e - i); q = [s / 4, (d + b) / s, (g + c) / s, (f - h) / s]; }
  else if (e > i) { const s = 2 * Math.sqrt(1 + e - a - i); q = [(d + b) / s, s / 4, (h + f) / s, (g - c) / s]; }
  else { const s = 2 * Math.sqrt(1 + i - a - e); q = [(g + c) / s, (h + f) / s, s / 4, (b - d) / s]; }
  const l = Math.hypot(...q); return q.map(x => x / l);
}
const at = (P, i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];

// ---------- standing the model up ----------
// Models come in any size and may lie down or face away. quarter: turns to the left; tip: quarter turns
// forward. Afterwards: metres, feet on the floor, centred, facing +z (so its left hand is at +x).
export function stand(mesh, { height = 1.8, quarter = 0, tip = 0 } = {}) {
  const n = mesh.pos.length / 3, pos = new Float64Array(n * 3), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  const c = [1, 0, -1, 0], a = c[tip & 3], b = c[(tip + 3) & 3], d = c[quarter & 3], e = c[(quarter + 3) & 3];
  const R = times([d, 0, -e, 0, 1, 0, e, 0, d], [1, 0, 0, 0, a, b, 0, -b, a]);
  for (let i = 0; i < n; i++) { const p = rot(R, at(mesh.pos, i)); pos.set(p, i * 3); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } }
  const s = height / ((hi[1] - lo[1]) || 1), mid = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2];
  for (let i = 0; i < n * 3; i++) pos[i] = (pos[i] - mid[i % 3]) * s;
  const spin = (A, k) => { const o = new Float32Array(A.length); for (let i = 0; i < A.length; i += 3) o.set(rot(R, [A[i] * k, A[i + 1] * k, A[i + 2] * k]), i); return o; };
  return { ...mesh, pos, height, turned: R, move: p => { const q = rot(R, p); return q.map((x, k) => (x - mid[k]) * s); }, ...(mesh.normal?.length && { normal: spin(mesh.normal, 1) }), ...(mesh.parts && { parts: mesh.parts.map(p => p.morph?.length ? { ...p, morph: p.morph.map(m => ({ name: m.name, by: spin(m.by, s) })) } : p) }) };
}

// ---------- finding the joints ----------
export const POINTS = ['neck', ...['Left', 'Right'].flatMap(s => ['Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot'].map(b => s + b))];
export const LABEL = { neck: 'base of the neck', Arm: 'shoulder', ForeArm: 'elbow', Hand: 'wrist', UpLeg: 'hip', Leg: 'knee', Foot: 'ankle' };

// The model seen from the front, as a grid: how near and how far its surface is behind every square.
export function outline(mesh, rows = 240) {
  const { pos, tri, height } = mesh, s = height / rows; let half = 0;
  for (let i = 0; i < pos.length; i += 3) half = Math.max(half, Math.abs(pos[i]));
  const side = Math.ceil(half / s) + 2, cols = side * 2 + 1, h = rows + 3, near = new Float32Array(cols * h).fill(-1e9), far = new Float32Array(cols * h).fill(1e9);
  const mark = (x, y, z) => { const c = Math.round(x / s) + side, r = Math.round(y / s) + 1; if (c < 0 || c >= cols || r < 0 || r >= h) return; const k = r * cols + c; if (z > near[k]) near[k] = z; if (z < far[k]) far[k] = z; };
  for (let t = 0; t < tri.length; t += 3) {
    const a = at(pos, tri[t]), b = at(pos, tri[t + 1]), c = at(pos, tri[t + 2]);
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[0] - c[0]), Math.abs(a[1] - c[1]), Math.abs(b[0] - c[0]), Math.abs(b[1] - c[1])) / s * 1.5));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) { const u = i / n, v = j / n, w = 1 - u - v; mark(a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v); }
  }
  return { near, far, cols, rows: h, side, s, height };
}
const full = (o, c, r) => c >= 0 && c < o.cols && r >= 0 && r < o.rows && o.near[r * o.cols + c] > -1e8;
// A spot in the front view -> a point in the middle of the body there (or of the nearest bit of body).
export function inside(o, x, y) {
  const c = Math.round(x / o.s) + o.side, r = Math.round(y / o.s) + 1; let best = null;
  for (let q = 0; q < 30 && !best; q++) for (let i = -q; i <= q; i++) for (let j = -q; j <= q; j++) {
    if (Math.max(Math.abs(i), Math.abs(j)) !== q || !full(o, c + i, r + j)) continue;
    const d = Math.hypot(i, j); if (!best || d < best.d) { const k = (r + j) * o.cols + c + i; best = { d, z: (o.near[k] + o.far[k]) / 2 }; }
  }
  return [x, y, best ? best.z : 0];
}

// A first guess, from the front view alone. Arms are found by walking through the silhouette from the
// chest: the furthest square on each side is a fingertip, and squares equally far from that fingertip
// form a band across the arm, whose middle is on the bone. Works for arms down or straight out, as
// long as daylight shows between hand and hip. `sure` lists what it could not find and had to assume.
export function guess(o) {
  const { cols, rows, side, s, height: H } = o, P = {}, assumed = new Set(), row = y => Math.round(y / s) + 1, X = c => (c - side) * s, Y = r => (r - 1) * s;
  const run = (c, r) => { let a = c, b = c; while (full(o, a - 1, r)) a--; while (full(o, b + 1, r)) b++; return [a, b]; };
  // where the legs part: the lowest height with body across the middle
  let mid = side; { const [a, b] = full(o, side, row(H * .6)) ? run(side, row(H * .6)) : [side, side]; if ((b - a) * s < H * .35) mid = Math.round((a + b) / 2); }
  let fork = row(H * .62); while (fork > row(H * .3) && full(o, mid, fork - 1)) fork--;
  if (Y(fork) < H * .38 || Y(fork) > H * .56) { fork = row(H * .47); assumed.add('legs'); }
  const walk = (starts, wall) => {
    const d = new Float32Array(cols * rows).fill(1e9), Q = [starts.slice()]; for (const k of starts) d[k] = 0;
    // distances in tenths of a square, handled in order
    for (let q = 0; q < Q.length; q++) for (const k of Q[q] || []) {
      if (Math.round(d[k] * 10) !== q) continue;
      const c = k % cols, r = (k - c) / cols;
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
        if (!i && !j || !full(o, c + i, r + j)) continue;
        const m = (r + j) * cols + c + i, v = d[k] + (i && j ? 1.4 : 1); if (wall && wall(c + i, r + j)) continue;
        if (v < d[m] - .01) { d[m] = v; (Q[Math.round(v * 10)] ||= []).push(m); }
      }
    }
    return d;
  };
  const [ha, hb] = run(mid, fork + 2), legs = (c, r) => r === fork + 2 && c >= ha && c <= hb;   // don't go down into the legs
  const chest = walk([row(H * .72) * cols + mid], legs), neckY = H * .845;
  // the neck: the narrowest row between shoulders and chin
  let nk = row(neckY), slim = 1e9; for (let r = row(H * .8); r <= row(H * .89); r++) if (full(o, mid, r)) { const [a, b] = run(mid, r); if (b - a < slim) { slim = b - a; nk = r; } }
  P.neck = inside(o, X(mid), Math.min(Y(nk), neckY) - H * .008);
  for (const [name, dir] of [['Left', 1], ['Right', -1]]) {
    let tip = -1, best = 0;
    for (let k = 0; k < chest.length; k++) { const c = k % cols, r = (k - c) / cols; if ((c - mid) * dir * s < H * .1 || Y(r) > H * .95 || chest[k] > 1e8) continue; if (chest[k] > best) { best = chest[k]; tip = k; } }
    const L = tip < 0 ? 0 : best * s;
    if (L > H * .38 && L < H * .72) {
      const d = walk([tip], legs), band = f => { let x = 0, y = 0, n = 0; for (let k = 0; k < d.length; k++) if (Math.abs(d[k] * s - f * H) < s * 1.6) { const c = k % cols, r = (k - c) / cols; if ((c - mid) * dir <= 0) continue; x += X(c); y += Y(r); n++; } return n ? [x / n, y / n] : null; };
      const w = band(.108), e = band(.268), a = band(.345);
      if (w && e && a) {
        // the shoulder: carry on up the arm, level with the top of the chest
        P[name + 'Hand'] = inside(o, ...w); P[name + 'ForeArm'] = inside(o, ...e);
        const u = unit([a[0] - e[0], a[1] - e[1], 0]); let q = [e[0] + u[0] * H * .165, e[1] + u[1] * H * .165];
        q = [X(mid) + dir * Math.min(Math.abs(q[0] - X(mid)), H * .115), Math.min(q[1], H * .82)];
        P[name + 'Arm'] = inside(o, ...q);
      }
    }
    if (!P[name + 'Hand']) {
      assumed.add('arms');
      for (const [b, x, y] of [['Arm', .1, .81], ['ForeArm', .14, .64], ['Hand', .16, .5]]) P[name + b] = inside(o, X(mid) + dir * x * H, y * H);
    }
    // legs: the middle of each leg's own stretch of a row
    const leg = y => {
      const r = row(y); let sx = 0, n = 0;
      for (let q = r - 1; q <= r + 1; q++) for (let c = mid; Math.abs(c - mid) * s < H * .3; c += dir) if (full(o, c, q) && (c !== mid)) { const [a, b] = run(c, q); if ((b - a) * s > H * .02) { const lo = dir > 0 ? Math.max(a, mid) : a, hi = dir > 0 ? b : Math.min(b, mid); sx += X((lo + hi) / 2); n++; break; } }
      return n ? sx / n : X(mid) + dir * H * .06;
    };
    P[name + 'Foot'] = inside(o, leg(H * .075), H * .055); P[name + 'Leg'] = inside(o, leg(H * .29), H * .285);
    P[name + 'UpLeg'] = inside(o, X(mid) + (P[name + 'Leg'][0] - X(mid)) * .35 + dir * H * .038, H * .495);
  }
  // An arm that comes out with impossible lengths (a hand resting on the hip does that) is not to be trusted:
  // copy the other one across, or fall back to the usual proportions.
  const flat = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1]) / H, fine = n => { const u = flat(n + 'Arm', n + 'ForeArm'), f = flat(n + 'ForeArm', n + 'Hand'), out = Math.abs(P[n + 'Arm'][0] - X(mid)) / H; return u > .12 && u < .21 && f > .11 && f < .19 && out > .07 && P[n + 'Arm'][1] > H * .74; };
  const good = { Left: fine('Left'), Right: fine('Right') };
  for (const n of ['Left', 'Right']) if (!good[n]) {
    assumed.add('arms'); const m = n === 'Left' ? 'Right' : 'Left', dir = n === 'Left' ? 1 : -1;
    for (const [b, x, y] of [['Arm', .1, .81], ['ForeArm', .14, .64], ['Hand', .16, .5]]) P[n + b] = good[m] ? inside(o, 2 * X(mid) - P[m + b][0], P[m + b][1]) : inside(o, X(mid) + dir * x * H, y * H);
  }
  return { points: P, assumed: [...assumed] };
}

// ---------- the template ----------
const TOP = 'Hips';
// glb: Marco, read by readGlb. Bones in order, parents first, with each one's place and turn at rest.
export function templateOf(glb) {
  const names = [TOP], up = {}; for (let i = 0; i < names.length; i++) for (const n of glb.names) if (glb.up[n] === names[i]) { names.push(n); up[n] = names[i]; }
  const J = {}, turnOf = {};
  for (const n of names) { const m = glb.world[n], x = unit([m[0], m[1], m[2]]), y = [m[4], m[5], m[6]], z = unit(cross(x, y)); J[n] = glb.joints[n]; turnOf[n] = [...x, ...cross(z, x), ...z]; }
  const slot = glb.names.map(n => names.indexOf(n)), count = glb.pos.length / 3;
  const who = glb.who.map(w => slot[w]), of = names.map(limbOf), limb = new Uint8Array(count), may = [0, 1, 2, 3, 4].map(() => new Uint8Array(count));
  // limb: whose skin a point is; may[l]: skin that limb l can copy from, its own and the blended edge next to it
  for (let i = 0; i < count; i++) { const s = [0, 0, 0, 0, 0]; for (let c = 0; c < 4; c++) s[of[who[i * 4 + c]]] += glb.amt[i * 4 + c]; limb[i] = s.indexOf(Math.max(...s)); s.forEach((w, l) => { if (l === limb[i] || w > .05) may[l][i] = 1; }); }
  return { names, up, J, turnOf, limb, may, pos: glb.pos, tri: glb.tri, who, amt: glb.amt, normal: normals(glb.pos, weld(glb.pos), glb.tri), toes: [0, 1].map(q => toe(glb.pos, J[['Left', 'Right'][q] + 'Foot'])), top: high(glb.pos), count };
}
const high = P => { let y = -1e9; for (let i = 1; i < P.length; i += 3) y = Math.max(y, P[i]); return y; };
// the tip of a foot: the part of it below the ankle that is furthest from the ankle, seen from above
function toe(P, a) {
  let best = 0, t = [a[0], a[1], a[2] + .1];
  for (let i = 0; i < P.length; i += 3) { if (P[i + 1] > a[1] || Math.abs(P[i] - a[0]) > .13 || P[i + 2] < a[2]) continue; const d = Math.hypot(P[i] - a[0], P[i + 2] - a[2]); if (d > best && d < .32) { best = d; t = at(P, i / 3); } }
  return t;
}
// vertices in the same place count as one (seams in the picture split them): vertex -> first of its kind
export function weld(P) {
  const seen = new Map(), out = new Uint32Array(P.length / 3);
  for (let i = 0; i < out.length; i++) { const k = `${Math.round(P[i * 3] * 2e4)},${Math.round(P[i * 3 + 1] * 2e4)},${Math.round(P[i * 3 + 2] * 2e4)}`; let f = seen.get(k); if (f === undefined) seen.set(k, f = i); out[i] = f; }
  return out;
}
function normals(P, one, tri) {
  const N = new Float64Array(P.length);
  for (let t = 0; t < tri.length; t += 3) { const a = one[tri[t]], b = one[tri[t + 1]], c = one[tri[t + 2]], n = cross(sub(at(P, b), at(P, a)), sub(at(P, c), at(P, a))); for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v * 3 + k] += n[k]; }
  for (let i = 0; i < one.length; i++) { const n = unit(at(N, one[i])); if (one[i] === i) N.set(n, i * 3); else N.set(n, i * 3); }
  return N;
}

// ---------- fitting the skeleton ----------
const MAIN = new Set(POINTS), NEXT = { Arm: 'ForeArm', ForeArm: 'Hand', UpLeg: 'Leg', Leg: 'Foot' };
const parse = n => { const m = /^(Left|Right)(.*)$/.exec(n); return m ? [m[1], m[2]] : ['', n]; };
// Every template bone placed in the model, and how each one turned and grew on the way.
function place(T, mesh, points, known = {}) {
  const J = {}, R = {}, S = {}, hipsOf = K => mix(K.LeftUpLeg, K.RightUpLeg, .5), a0 = hipsOf(T.J), a1 = hipsOf(points);
  const trunk = turn(sub(T.J.neck, a0), sub(points.neck, a1)), up = len(sub(points.neck, a1)) / len(sub(T.J.neck, a0));
  const wide = len(sub(points.LeftArm, points.RightArm)) / len(sub(T.J.LeftArm, T.J.RightArm)), body = [wide, up, (wide + up) / 2];
  const crown = Math.max(.5, ((known.top ?? high(mesh.pos)) - points.neck[1]) / (T.top - T.J.neck[1])), toes = ['Left', 'Right'].map((s, q) => known.top === undefined ? toe(mesh.pos, points[s + 'Foot']) : mad(points[s + 'Foot'], sub(T.toes[q], T.J[s + 'Foot']), mesh.height / T.top));
  for (const n of T.names) {
    const [side, b] = parse(n), q = side === 'Right' ? 1 : 0;
    if (/^(neck|Head|head)/.test(n)) { R[n] = I3; S[n] = [crown, crown, crown]; }
    else if (NEXT[b]) { const c = side + NEXT[b], k = len(sub(points[c], points[n])) / len(sub(T.J[c], T.J[n])); R[n] = turn(sub(T.J[c], T.J[n]), sub(points[c], points[n])); S[n] = [k, k, k]; }
    else if (/^Hand/.test(b)) { R[n] = R[side + 'ForeArm']; S[n] = S[side + 'ForeArm']; }
    else if (/^(Foot|Toe)/.test(b)) { const u = sub(T.toes[q], T.J[side + 'Foot']), v = sub(toes[q], points[side + 'Foot']); u[1] = v[1] = 0; const k = Math.min(1.6, Math.max(.6, len(v) / len(u))); R[n] = turn(u, v); S[n] = [k, k, k]; }
    else { R[n] = trunk; S[n] = body; }
    if (MAIN.has(n)) J[n] = points[n];
    else if (n === TOP || R[n] === trunk) { const r = sub(T.J[n], a0); J[n] = mad(a1, rot(trunk, [r[0] * body[0], r[1] * body[1], r[2] * body[2]]), 1); }
    else { const p = T.up[n], r = sub(T.J[n], T.J[p]), k = S[p]; J[n] = mad(J[p], rot(R[p], [r[0] * k[0], r[1] * k[1], r[2] * k[2]]), 1); }
  }
  return { J, R, S };
}
// ---------- finding the joints by trying the body on ----------
// guess() only sees the outline, so it is lost when an arm hangs against the body, is raised, or a skirt hides the
// legs. This puts the template's skin on the model, joint by joint, and keeps the places where the two surfaces lie
// closest. Every arm is tried from several directions. `unsure` lists joints where another answer fits nearly as
// well, or where nothing fits well. No randomness: the same model gives the same joints.
const ARM = ['Arm', 'ForeArm', 'Hand'], LEG = ['UpLeg', 'Leg', 'Foot'], SIDES = ['Left', 'Right'];
const FITS = .16, LOST = .2;   // 0 is a perfect fit; bodies that were found right stay under .14, and a skirt gives .26 or more
export function findJoints(T, mesh, o = outline(mesh)) {
  const H = mesh.height, step = H / 110, FAR = H * .06, first = guess(o), room = field(mesh, step, FAR), top = high(mesh.pos), known = { top };
  // a thin, even sample of the template's skin, sorted by limb
  const cell = T.top / 45, seen = new Set(), S = [[], [], [], [], []];
  for (let i = 0; i < T.count; i++) { const k = `${T.limb[i]},${Math.floor(T.pos[i * 3] / cell)},${Math.floor(T.pos[i * 3 + 1] / cell)},${Math.floor(T.pos[i * 3 + 2] / cell)}`; if (!seen.has(k)) { seen.add(k); S[T.limb[i]].push(i); } }
  const B = T.names.length, bone = new Float64Array(B * 12), skinOf = S.map(l => { const v = []; for (const i of l) for (let c = 0; c < 4; c++) { const a = T.amt[i * 4 + c], b = T.who[i * 4 + c], j = T.J[T.names[b]]; v.push(a, b, T.pos[i * 3] - j[0], T.pos[i * 3 + 1] - j[1], T.pos[i * 3 + 2] - j[2]); } return Float64Array.from(v); });
  const within = (x, y, z) => { const c = Math.round(x / o.s) + o.side, r = Math.round(y / o.s) + 1; return full(o, c, r) && z < o.near[r * o.cols + c] && z > o.far[r * o.cols + c]; };
  // how badly the skin of these limbs lies on the model: mean squared distance, in units of FAR
  const off = (F, limbs, hidden) => {
    for (let b = 0; b < B; b++) { const n = T.names[b], R = F.R[n], k = F.S[n], q = F.J[n]; for (let c = 0; c < 9; c++) bone[b * 12 + c] = R[c] * k[c / 3 | 0]; for (let c = 0; c < 3; c++) bone[b * 12 + 9 + c] = q[c]; }
    let sum = 0, n = 0;
    for (const l of limbs) { const v = skinOf[l]; for (let i = 0; i < v.length; i += 20) {
      let x = 0, y = 0, z = 0, w = 0;
      for (let c = i; c < i + 20; c += 5) { const a = v[c]; if (!a) continue; const m = v[c + 1] * 12, p = v[c + 2], q = v[c + 3], t = v[c + 4]; x += a * (bone[m + 9] + bone[m] * p + bone[m + 3] * q + bone[m + 6] * t); y += a * (bone[m + 10] + bone[m + 1] * p + bone[m + 4] * q + bone[m + 7] * t); z += a * (bone[m + 11] + bone[m + 2] * p + bone[m + 5] * q + bone[m + 8] * t); w += a; }
      let d = room.far(x / w, y / w, z / w) / FAR; const deep = d > .3 && within(x / w, y / w, z / w); if (hidden) { sum += deep && d > .5 ? 1 : 0; n++; continue; }
      if (deep && l % 2 === 0) d = .3; sum += d * d; n++;   // legs and trunk may be hidden under clothes
    } }
    return sum / n;
  };
  // the model's surface that no limb explains: distance to the nearest limb, drawn as sausages
  const tube = (p, a, b, r) => { const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], u = p[0] - a[0], v = p[1] - a[1], w = p[2] - a[2], t = Math.max(0, Math.min(1, (u * x + v * y + w * z) / (x * x + y * y + z * z || 1))); return Math.max(0, Math.sqrt((u - t * x) ** 2 + (v - t * y) ** 2 + (w - t * z) ** 2) - r); };
  const tubes = (P, l) => {
    const h = mix(P.LeftUpLeg, P.RightUpLeg, .5), k = len(sub(P.neck, h)) / trunk0;
    if (l === 0) { const w = len(sub(P.LeftArm, P.RightArm)) * .33; return [[h, P.neck, w], [P.neck, [P.neck[0], Math.max(P.neck[1], top - .1 * k), P.neck[2]], Math.max(.1 * k, (top - P.neck[1]) * .3)], [P.LeftArm, P.RightArm, .075 * k]]; }
    const s = l === 1 || l === 2 ? 'Left' : 'Right', [a, b, c] = (l % 2 ? ARM : LEG).map(n => P[s + n]);
    return l % 2 ? [[a, b, .055 * k], [b, c, .045 * k], [c, mad(c, unit(sub(c, b)), .17 * k), .04 * k]] : [[a, b, .085 * k], [b, c, .06 * k], [c, [c[0], c[1] * .5, c[2] + .13 * k], .05 * k]];
  };
  const trunk0 = len(sub(T.J.neck, mix(T.J.LeftUpLeg, T.J.RightUpLeg, .5))), stray = new Float64Array(room.sample.length * 5);
  const explain = (P, l, out = stray) => { const t = tubes(P, l); for (let i = 0; i < room.sample.length; i++) { let d = FAR; for (const u of t) { const e = tube(room.sample[i], u[0], u[1], u[2]); if (e < d) d = e; } out[i * 5 + l] = d; } };
  const left = l => { let sum = 0; const n = room.sample.length; let m = 0; for (let i = 0; i < n; i++) { if (veil && room.sample[i][1] < H * .52) continue; m++; let d = FAR; for (let q = 0; q < 5; q++) if (stray[i * 5 + q] < d) d = stray[i * 5 + q]; d /= FAR; sum += d * d; } return sum / (m || 1); };
  // people's proportions, as a gentle pull: limb lengths against the trunk, and left against right
  const L = (J, a, b) => len(sub(J[a], J[b])), want = {}; for (const s of SIDES) for (const [a, b] of Object.entries(NEXT)) want[s + a] = L(T.J, s + a, s + b) / trunk0;
  const wide = L(T.J, 'LeftArm', 'RightArm') / trunk0, hipw = L(T.J, 'LeftUpLeg', 'RightUpLeg') / trunk0, ln = (a, b) => Math.log(Math.max(a, 1e-3) / b) ** 2;
  // the outline is good at legs it can see; otherwise stay near the build that was started from
  const seen0 = !first.assumed.includes('legs'), firm = ['neck', ...SIDES.flatMap(s => LEG.map(n => s + n))]; let start = first.points, hold = 0, veil = false;   // veil: something hides the legs, so only the upper body is fitted
  const odd = P => {
    const k = L({ n: P.neck, h: mix(P.LeftUpLeg, P.RightUpLeg, .5) }, 'n', 'h'); let e = 0;
    for (const s of SIDES) { const u = ['Arm', 'ForeArm', 'UpLeg', 'Leg'].map(a => L(P, s + a, s + NEXT[a])); e += ln(u[0] / u[1], want[s + 'Arm'] / want[s + 'ForeArm']) + ln(u[2] / u[3], want[s + 'UpLeg'] / want[s + 'Leg']) + .5 * ln((u[0] + u[1]) / k, want[s + 'Arm'] + want[s + 'ForeArm']) + .15 * ln((u[2] + u[3]) / k, want[s + 'UpLeg'] + want[s + 'Leg']); }
    for (const a of ['Arm', 'ForeArm', 'UpLeg', 'Leg']) e += .7 * ln(L(P, 'Left' + a, 'Left' + NEXT[a]), L(P, 'Right' + a, 'Right' + NEXT[a]));
    const mid = (P.LeftArm[0] + P.RightArm[0]) / 2; for (const n of firm) e += hold * (((P[n][0] - start[n][0]) / H) ** 2 + ((P[n][1] - start[n][1]) / H) ** 2); return .25 * (e + .5 * ln(L(P, 'LeftArm', 'RightArm') / k, wide) + .15 * ln((top - P.neck[1]) / k, (T.top - T.J.neck[1]) / trunk0) + .3 * ln(L(P, 'LeftUpLeg', 'RightUpLeg') / k, hipw) + 8 * ((mid - P.neck[0]) / k) ** 2 + 4 * ((P.LeftArm[1] + P.RightArm[1] - 2 * P.neck[1]) / 2 / k - (T.J.LeftArm[1] - T.J.neck[1]) / trunk0) ** 2);
  };
  const cost = (P, limbs) => { const F = place(T, mesh, P, known); for (const l of limbs) explain(P, l); return off(F, limbs) + 2 * left() + odd(P); };
  // walk each number up and down in ever smaller steps while that helps
  const settle = (P, moves, limbs, from, to) => {
    let P1 = P, e = cost(P1, limbs);
    for (let d = from; d >= to; d /= 2) for (let again = true, n = 0; again && n < 6; n++) { again = false; for (const m of moves) for (const sgn of [1, -1]) { const Q = m(P1, d * sgn * H), f = cost(Q, limbs); if (f < e - 1e-6) { P1 = Q; e = f; again = true; } } }
    cost(P1, limbs); return { P: P1, e };
  };
  const shift = (names, axis, mirror) => (P, d) => { const Q = { ...P }; for (const n of names) { const p = [...P[n]]; p[axis] += mirror && n.startsWith('Right') ? -d : d; Q[n] = p; } return Q; };
  const both = a => SIDES.map(s => s + a), all = [...ARM, ...LEG].flatMap(both), armsOf = s => ARM.map(a => s + a), legsOf = s => LEG.map(a => s + a);
  // the trunk and legs first, from the outline and from three usual builds
  const xs = []; for (let r = 0; r < o.rows; r++) for (let c = 0; c < o.cols; c++) if (full(o, c, r)) xs.push(c); xs.sort((a, b) => a - b); const middle = (xs[xs.length >> 1] - o.side) * o.s;
  const build = (neck, hip) => {
    const k = (neck - hip) * H / (T.J.neck[1] - T.J.LeftUpLeg[1]), P = {}, c = middle; for (const n of POINTS) { const j = T.J[n]; P[n] = [c + j[0] * k, neck * H + (j[1] - T.J.neck[1]) * k, 0]; }
    for (const s of SIDES) { const u = hip * H; P[s + 'Leg'][1] = u * .56; P[s + 'Foot'][1] = u * .1; for (const n of LEG) P[s + n] = inside(o, P[s + n][0], P[s + n][1]); for (const n of ['Arm']) P[s + n] = inside(o, P[s + n][0], P[s + n][1]); for (const n of ['ForeArm', 'Hand']) P[s + n][2] = P[s + 'Arm'][2]; } P.neck = inside(o, c, neck * H); return P;
  };
  const trunkMoves = [shift(POINTS, 0), shift(['neck', ...both('Arm'), ...both('ForeArm'), ...both('Hand')], 1), shift(both('UpLeg'), 1), shift(both('Leg'), 1), shift(both('Foot'), 1), shift(['neck'], 1), shift([...both('Arm'), ...both('ForeArm'), ...both('Hand')], 0, true), shift(both('UpLeg'), 0, true), shift(both('Leg'), 0, true), shift(both('Foot'), 0, true), shift(both('Arm'), 1)];
  const body = P => { const F = place(T, mesh, P, known); for (const l of [1, 3]) for (let i = 0; i < room.sample.length; i++) stray[i * 5 + l] = FAR; return F; };
  const attempt = (from, w) => {
    start = from; hold = w; body(from); let P = settle(from, trunkMoves, veil ? [0] : [0, 2, 4], .03, .008).P; const rivals = {};
    // then each arm, starting from hanging, out to the side, raised, and with the hand on the hip
    for (const [q, s] of SIDES.entries()) {
      const dir = q ? -1 : 1, l = q ? 3 : 1, k = len(sub(P.neck, mix(P.LeftUpLeg, P.RightUpLeg, .5))), a = want[s + 'Arm'] * k, f = want[s + 'ForeArm'] * k, tries = [], P0 = P;
      const aim = (u, v) => { const Q = { ...P0 }, A = P0[s + 'Arm'], at = (p, d, w) => { const t = w * Math.PI / 180; return [p[0] + dir * d * Math.sin(t), p[1] - d * Math.cos(t), p[2]]; }; Q[s + 'ForeArm'] = at(A, a, u); Q[s + 'Hand'] = at(Q[s + 'ForeArm'], f, v); for (const n of ['ForeArm', 'Hand']) Q[s + n] = inside(o, Q[s + n][0], Q[s + n][1]); return Q; };
      const moves = [...[0, 1, 2].map(x => shift([s + 'Hand'], x)), ...[0, 1, 2].map(x => shift([s + 'ForeArm', s + 'Hand'], x)), ...[0, 1, 2].map(x => shift([s + 'ForeArm'], x)), ...[0, 1].map(x => shift(armsOf(s), x))];
      for (const [u, v] of [[2, 0], [15, 10], [35, 35], [60, 60], [90, 90], [120, 120], [150, 150], [172, 172], [50, -40], [30, 100], [90, 170]]) { const Q = aim(u, v); tries.push({ P: Q, e: cost(Q, [l]) }); }
      const Q0 = { ...P0 }; for (const n of armsOf(s)) Q0[n] = first.points[n]; tries.push({ P: Q0, e: cost(Q0, [l]) });
      rivals[s] = tries.sort((x, y) => x.e - y.e).slice(0, 4).map(t => settle(t.P, moves, [l], .03, .006)).sort((x, y) => x.e - y.e); P = rivals[s][0].P; cost(P, [l]);
    }
    const fine = [...trunkMoves, ...all.flatMap(n => [0, 1, 2].map(x => shift([n], x)))], every = veil ? [0, 1, 3] : [0, 1, 2, 3, 4]; for (const l of every) explain(P, l); P = settle(P, fine, every, .012, .003).P; hold = 0; return { P, e: cost(P, every), rivals };
  };
  // the outline's own answer is kept unless it fits badly and another build fits clearly better
  let best = attempt(first.points, seen0 ? 30 : 10); if (!seen0 || best.e > FITS) for (const b of [[.845, .5], [.76, .42], [.68, .33]]) { if (best.e < .08) break; const x = attempt(build(...b), 10); if (x.e < best.e * .85) best = x; }
  const doubt = new Set();
  if (best.e > LOST) { veil = true; best = attempt(build(.845, .5), 60); for (const n of [...legsOf('Left'), ...legsOf('Right')]) doubt.add(n); }
  // what to doubt: everything after a poor fit, a limb that does not lie on the model, and joints where a rather different answer is about as good
  const { P, rivals } = best, F = place(T, mesh, P, known), names = l => l ? (l % 2 ? armsOf : legsOf)(SIDES[l > 2 ? 1 : 0]) : ['neck'], apart = (A, B, n) => Math.hypot(A[n][0] - B[n][0], A[n][1] - B[n][1]) / H;
  if (best.e > LOST) for (const n of POINTS) doubt.add(n);
  for (const l of [1, 2, 3, 4]) if (off(F, [l]) > .12) for (const n of names(l)) doubt.add(n);
  for (const s of SIDES) for (const r of rivals[s].slice(1)) if (r.e - rivals[s][0].e < .01) for (const n of armsOf(s)) if (apart(r.P, rivals[s][0].P, n) > .1) doubt.add(n);
  return { points: P, unsure: POINTS.filter(n => doubt.has(n)), fit: best.e };
}
// How far any spot is from the model's surface, up to `most`, read from boxes of size s. sample: spots spread evenly over the surface.
function field(mesh, s, most) {
  const { pos, tri } = mesh, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], pos[i]); hi[i % 3] = Math.max(hi[i % 3], pos[i]); }
  const pad = Math.ceil(most / s) + 1, n = lo.map((v, k) => Math.ceil((hi[k] - v) / s) + 1 + 2 * pad), D = new Float32Array(n[0] * n[1] * n[2]).fill(most), at0 = lo.map(v => v - pad * s), ix = (x, y, z) => (z * n[1] + y) * n[0] + x;
  const mark = (x, y, z) => { D[ix(Math.round((x - at0[0]) / s), Math.round((y - at0[1]) / s), Math.round((z - at0[2]) / s))] = 0; };
  for (let t = 0; t < tri.length; t += 3) { const a = at(pos, tri[t]), b = at(pos, tri[t + 1]), c = at(pos, tri[t + 2]), k = Math.max(1, Math.ceil(Math.max(len(sub(a, b)), len(sub(a, c)), len(sub(b, c))) / s)); for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) { const u = i / k, v = j / k, w = 1 - u - v; mark(a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v); } }
  const thin = new Set(), sample = []; for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) if (!D[ix(x, y, z)]) { const k = `${x >> 2},${y >> 2},${z >> 2}`; if (!thin.has(k)) { thin.add(k); sample.push([at0[0] + x * s, at0[1] + y * s, at0[2] + z * s]); } }
  // two sweeps, there and back, each box asking the thirteen neighbours already done
  const near = []; for (let z = -1; z <= 0; z++) for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) if (z < 0 || y < 0 || (y === 0 && x < 0)) near.push([(z * n[1] + y) * n[0] + x, Math.hypot(x, y, z) * s]);
  for (const way of [1, -1]) for (let zz = 1; zz < n[2] - 1; zz++) for (let yy = 1; yy < n[1] - 1; yy++) for (let xx = 1; xx < n[0] - 1; xx++) { const i = way > 0 ? ix(xx, yy, zz) : ix(n[0] - 1 - xx, n[1] - 1 - yy, n[2] - 1 - zz); let d = D[i]; for (const [k, l] of near) { const e = D[i + k * way] + l; if (e < d) d = e; } D[i] = d; }
  const far = (x, y, z) => { const a = Math.round((x - at0[0]) / s), b = Math.round((y - at0[1]) / s), c = Math.round((z - at0[2]) / s); return a < 0 || b < 0 || c < 0 || a >= n[0] || b >= n[1] || c >= n[2] ? most : D[ix(a, b, c)]; };
  return { far, sample };
}
function skin(P, who, amt, move) {
  const n = P.length / 3, out = new Float64Array(n * 3);
  for (let i = 0; i < n; i++) { const p = at(P, i); let q = [0, 0, 0], w = 0; for (let c = 0; c < 4; c++) { const a = amt[i * 4 + c]; if (a) { q = mad(q, move(who[i * 4 + c], p), a); w += a; } } out.set(w ? q.map(x => x / w) : p, i * 3); }
  return out;
}

// Each point of the model copies the weights of the template skin nearest to it that faces the same way,
// after the template has been posed and sized to the model's own joints. Then they are smoothed a little.
function follow(T, F, mesh, one, N) {
  const B = T.names.length, posed = skin(T.pos, T.who, T.amt, (b, p) => { const n = T.names[b], r = sub(p, T.J[n]), k = F.S[n]; return mad(F.J[n], rot(F.R[n], [r[0] * k[0], r[1] * k[1], r[2] * k[2]]), 1); });
  const M = normals(posed, weld(posed), T.tri), cell = .03, box = new Map(), key = (x, y, z) => (x + 512) * 1048576 + (y + 512) * 1024 + z + 512, g = x => Math.floor(x / cell);
  for (let i = 0; i < T.count; i++) { const k = key(g(posed[i * 3]), g(posed[i * 3 + 1]), g(posed[i * 3 + 2])); const l = box.get(k); if (l) l.push(i); else box.set(k, [i]); }
  const n = one.length, W = new Float32Array(n * B), KEEP = 6, first = []; for (let i = 0; i < n; i++) if (one[i] === i) first.push(i);
  // how far point i is from skin point t; facing the other way counts as up to 13 cm further
  const away = (i, t) => (posed[t * 3] - mesh.pos[i * 3]) ** 2 + (posed[t * 3 + 1] - mesh.pos[i * 3 + 1]) ** 2 + (posed[t * 3 + 2] - mesh.pos[i * 3 + 2]) ** 2 + .008 * (1 - (M[t * 3] * N[i * 3] + M[t * 3 + 1] * N[i * 3 + 1] + M[t * 3 + 2] * N[i * 3 + 2]));
  // the skin around point i, one shell of boxes after another, until enough(shell) says stop
  const around = (i, take, enough) => {
    const gx = g(mesh.pos[i * 3]), gy = g(mesh.pos[i * 3 + 1]), gz = g(mesh.pos[i * 3 + 2]);
    for (let r = 0; r < 40 && !enough(r); r++) for (let u = -r; u <= r; u++) for (let v = -r; v <= r; v++) for (let w = -r; w <= r; w += Math.max(Math.abs(u), Math.abs(v)) === r ? 1 : 2 * r || 1) { const l = box.get(key(gx + u, gy + v, gz + w)); if (l) for (const t of l) take(t, away(i, t)); }
  };
  const near = new Map(first.map(i => [i, new Set()]));
  for (let t = 0; t < mesh.tri.length; t += 3) { const v = [one[mesh.tri[t]], one[mesh.tri[t + 1]], one[mesh.tri[t + 2]]]; for (let k = 0; k < 3; k++) { near.get(v[k]).add(v[(k + 1) % 3]); near.get(v[k]).add(v[(k + 2) % 3]); } }
  const limb = limbs(first, near, mesh, T, around);
  for (const i of first) {
    const top = [], ok = T.may[limb[i]];
    around(i, (t, d) => { if (!ok[t] || top.length === KEEP && d >= top[KEEP - 1].d) return; let q = top.length; while (q && top[q - 1].d > d) q--; top.splice(q, 0, { d, t }); if (top.length > KEEP) top.pop(); }, r => top.length === KEEP && top[0].d < ((r - 1) * cell) ** 2);
    let sum = 0; for (const { d, t } of top) { const f = 1 / (d + 1e-5); sum += f; for (let k = 0; k < 4; k++) if (T.amt[t * 4 + k]) W[i * B + T.who[t * 4 + k]] += f * T.amt[t * 4 + k]; }
    if (sum) for (let k = 0; k < B; k++) W[i * B + k] /= sum;
  }
  stray(W, B, T, first, near);
  for (let turns = 0; turns < 6; turns++) { const old = W.slice(); for (const i of first) { const l = near.get(i); if (!l.size) continue; for (let k = 0; k < B; k++) { let s = 0; for (const j of l) s += old[j * B + k]; W[i * B + k] = old[i * B + k] * .5 + s / l.size * .5; } } }
  // four bones a point, the most a GLB holds
  const who = new Uint8Array(n * 4), amt = new Float32Array(n * 4);
  for (const i of first) { const l = []; for (let k = 0; k < B; k++) if (W[i * B + k] > .004) l.push([W[i * B + k], k]); l.sort((p, q) => q[0] - p[0]); const s = l.slice(0, 4).reduce((p, q) => p + q[0], 0) || 1; if (!l.length) l.push([1, 0]); l.slice(0, 4).forEach(([w, k], c) => { who[i * 4 + c] = k; amt[i * 4 + c] = w / s; }); }
  for (let i = 0; i < n; i++) if (one[i] !== i) for (let c = 0; c < 4; c++) { who[i * 4 + c] = who[one[i] * 4 + c]; amt[i * 4 + c] = amt[one[i] * 4 + c]; }
  return { who, amt };
}
// Which limb each point belongs to: 0 trunk and head, 1 left arm, 2 left leg, 3 right arm, 4 right leg. Where two
// limbs touch, being near says little: the palm is as near to the thigh as the thigh is. So only points that are
// clearly one or the other are decided by nearness, and the rest join whichever they reach first along the surface.
const limbOf = n => { const [s, b] = parse(n); return !s || b === 'Shoulder' ? 0 : (/Arm|Hand/.test(b) ? 1 : 2) + (s === 'Left' ? 0 : 2); };
function limbs(first, near, mesh, T, around) {
  const out = new Int8Array(mesh.pos.length / 3).fill(-1), cost = new Float64Array(out.length).fill(1e9), heap = [];
  const push = (d, i) => { let k = heap.length; heap.push([d, i]); while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; for (let k = 0; ;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[c], heap[k]] = [heap[k], heap[c]]; k = c; } } return top; };
  const lean = new Map();
  for (const i of first) {
    const d = [1e9, 1e9, 1e9, 1e9, 1e9]; let best = 1e9;
    around(i, (t, x) => { const l = T.limb[t]; if (x < d[l]) { d[l] = x; if (x < best) best = x; } }, r => best < 1e9 && ((r - 1) * .03) ** 2 > best * 4);
    const l = d.indexOf(best), rival = Math.min(...d.filter((_, k) => k !== l)); lean.set(i, l); if (rival > best * 4 + 1e-4) { cost[i] = 0; push(0, i); out[i] = l; }
  }
  while (heap.length) { const [d, i] = pop(); if (d > cost[i]) continue; for (const j of near.get(i)) { const e = d + Math.hypot(mesh.pos[i * 3] - mesh.pos[j * 3], mesh.pos[i * 3 + 1] - mesh.pos[j * 3 + 1], mesh.pos[i * 3 + 2] - mesh.pos[j * 3 + 2]); if (e < cost[j] - 1e-9) { cost[j] = e; out[j] = out[i]; push(e, j); } } }
  for (const i of first) if (out[i] < 0) out[i] = lean.get(i);   // a loose piece with nothing clear about it
  return out;
}
// A hand hanging by the hip can pick up a patch of thigh, or the other way round. Patches cut off from the
// rest of their own limb are handed to whatever surrounds them.
function stray(W, B, T, first, near) {
  const limb = T.names.map(limbOf);
  const of = new Map(); for (const i of first) { const s = [0, 0, 0, 0, 0]; for (let k = 0; k < B; k++) s[limb[k]] += W[i * B + k]; of.set(i, s.indexOf(Math.max(...s))); }
  const done = new Set(), groups = [];
  for (const i of first) { if (done.has(i)) continue; const l = [i], g = of.get(i); done.add(i); for (let q = 0; q < l.length; q++) for (const j of near.get(l[q])) if (!done.has(j) && of.get(j) === g) { done.add(j); l.push(j); } groups.push({ g, l }); }
  const biggest = [0, 1, 2, 3, 4].map(g => Math.max(0, ...groups.filter(x => x.g === g).map(x => x.l.length)));
  for (const { g, l } of groups) {
    if (l.length === biggest[g] || l.length > biggest[g] * .15) continue;
    const own = new Set(l); let edge = l.filter(i => [...near.get(i)].some(j => !own.has(j))); if (!edge.length) continue;   // a loose piece (a button, an eye) keeps what it has
    while (edge.length) { const next = new Set(); for (const i of edge) { const from = [...near.get(i)].filter(j => !own.has(j)); if (!from.length) continue; for (let k = 0; k < B; k++) W[i * B + k] = from.reduce((s, j) => s + W[j * B + k], 0) / from.length; } for (const i of edge) own.delete(i); for (const i of edge) for (const j of near.get(i)) if (own.has(j)) next.add(j); edge = [...next]; }
  }
}

// Model + thirteen points -> { pos, normal, who, amt, bones }, standing the way Marco stands.
export function rig(T, mesh, points) {
  for (const n of POINTS) if (!points[n]) throw new Error(`The ${LABEL[n] || LABEL[parse(n)[1]]} is missing.`);
  for (const s of ['Left', 'Right']) for (const [a, b] of Object.entries(NEXT)) if (len(sub(points[s + a], points[s + b])) < mesh.height * .04) throw new Error(`The ${LABEL[a]} and ${LABEL[b]} dots are on top of each other.`);
  if (points.neck[1] - Math.max(points.LeftUpLeg[1], points.RightUpLeg[1]) < mesh.height * .1) throw new Error('The neck dot has to be above the hip dots.');
  const F = place(T, mesh, points), one = weld(mesh.pos), N = normals(mesh.pos, one, mesh.tri), { who, amt } = follow(T, F, mesh, one, N);
  const bones = T.names.map(n => ({ name: n, up: T.up[n], at: F.J[n], turn: times(F.R[n], T.turnOf[n]), back: flip(F.R[n]) }));
  return { ...straighten(mesh, N, who, amt, bones), part: partsOf(T, { who, amt }) };
}
// Undo each bone's turn (`back`): that is the lab stance, with the model's own limb lengths. Normals and face shapes turn along.
function straighten(mesh, N, who, amt, bones) {
  const J = [], spot = new Map(bones.map((b, i) => [b.name, i]));
  bones.forEach((b, i) => { const u = spot.get(b.up); J[i] = u === undefined ? b.at : mad(J[u], rot(bones[u].back, sub(b.at, bones[u].at)), 1); });
  const pos = skin(mesh.pos, who, amt, (b, p) => mad(J[b], rot(bones[b].back, sub(p, bones[b].at)), 1));
  const lean = (A, base = 0) => { const o = new Float32Array(A.length); for (let k = 0; k < A.length / 3; k++) { const d = at(A, k), v = base + k; if (!d[0] && !d[1] && !d[2]) continue; let q = [0, 0, 0]; for (let c = 0; c < 4; c++) if (amt[v * 4 + c]) q = mad(q, rot(bones[who[v * 4 + c]].back, d), amt[v * 4 + c]); o.set(q, k * 3); } return o; };
  let low = 1e9; for (let i = 1; i < pos.length; i += 3) low = Math.min(low, pos[i]);
  for (let i = 1; i < pos.length; i += 3) pos[i] -= low;
  // the model's own normals keep its creases; points without one get a worked-out one
  const own = lean(mesh.normal || N), normal = new Float64Array(pos.length); for (let i = 0; i < pos.length / 3; i++) { let n = at(own, i); if (len(n) < .1) n = at(N, i); normal.set(unit(n), i * 3); }
  return { pos, normal, who, amt, bones: bones.map((b, i) => ({ name: b.name, up: b.up, at: [J[i][0], J[i][1] - low, J[i][2]], turn: times(b.back, b.turn) })), morph: (mesh.parts || []).map(p => (p.morph || []).map(m => ({ name: m.name, by: lean(m.by, p.base) }))) };
}

// ---------- a model that brings its own skeleton ----------
const PART = [[/shoulder|clavicle|collar/, 'Shoulder'], [/fore_?arm|lower_?arm|elbow/, 'ForeArm'], [/upper_?arm|up_?arm|^_?arm_?\d*_?$/, 'Arm'], [/up_?leg|upper_?leg|thigh/, 'UpLeg'], [/lower_?leg|low_?leg|calf|shin|knee|^_?leg_?\d*_?$/, 'Leg'], [/foot|ankle/, 'Foot'], [/toe|ball/, 'ToeBase'], [/hand|wrist/, 'Hand']];
const DIGIT = [[/thumb/, 'Thumb'], [/index/, 'Index'], [/middle|(^|_)mid(_|\d|$)/, 'Middle'], [/ring/, 'Ring'], [/pinky|little/, 'Pinky']];
// Bones go by many names (Mixamo, Unreal, Blender, VRM, Ready Player Me). names, up: index of each one's parent
// or -1. Returns the lab's name per bone, or null for bones the lab has no name for; those are kept as they are.
export function labNames(names, up) {
  const out = names.map(() => null), used = new Set(), give = (i, n) => { if (out[i] === null && !used.has(n)) { used.add(n); out[i] = n; } };
  const seen = names.map(raw => {
    let n = String(raw || '').replace(/^.*[:|]/, '').replace(/^mixamorig\d*_?/i, '').replace(/^(CC_Base|DEF|ORG|J_Bip_C|J_Bip|J_Sec|Bip0*1|Armature|ValveBiped)[-_. ]*/i, ''), side = '';
    const m = /left|right/i.exec(n); if (m) { side = /l/i.test(m[0][0]) ? 'Left' : 'Right'; n = n.replace(m[0], ''); } else { const q = /(^|[-_. ])([lr])(?=[-_. ]|$)/i.exec(n); if (q) { side = /l/i.test(q[2]) ? 'Left' : 'Right'; n = n.replace(q[0], '_'); } }
    return { side, n: n.replace(/([a-z])([A-Z])/g, '$1_$2').replace(/[-. ]+/g, '_').replace(/^_+/, '').toLowerCase() };
  });
  const skip = /twist|roll|helper|(^|_)ik(_|$)|pole|nub|_end|end$|share|target|bend|jiggle|sec_/;
  const depth = i => { let d = 0; for (let j = up[i]; j >= 0; j = up[j]) d++; return d; }, order = names.map((_, i) => i).sort((a, b) => depth(a) - depth(b));
  const digit = i => { const s = seen[i]; if (!s.side || skip.test(s.n)) return null; const f = DIGIT.find(([r]) => r.test(s.n)); return f && !/toe|foot/.test(s.n) ? f[1] : null; };
  for (const i of order) {
    const { side, n } = seen[i]; if (skip.test(n)) continue;
    const f = digit(i); if (f) { let k = 1; for (let j = up[i]; j >= 0 && digit(j) === f; j = up[j]) k++; give(i, `${side}Hand${f}${k}`); continue; }
    if (side) { const p = PART.find(([r]) => r.test(n)); if (p) give(i, side + p[1]); continue; }
    if (/^(hips?|pelvis)(_?\d+)?$/.test(n)) give(i, TOP); else if (/^neck/.test(n)) give(i, 'neck'); else if (/^head_?\d*$/.test(n)) give(i, 'Head');
  }
  // the spine: whatever lies between hips and neck, named from the bottom up the way the lab does
  const hips = out.indexOf(TOP), chain = []; for (let j = up[out.indexOf('neck')] ?? -1; j >= 0 && j !== hips; j = up[j]) if (out[j] === null) chain.unshift(j);
  const S = chain.length > 3 ? ['Spine02', 'Spine01', 'Spine', 'Chest'] : ['Spine02', 'Spine01', 'Spine'].slice(3 - chain.length); chain.forEach((i, k) => { if (S[k]) give(i, S[k]); });
  return out;
}
// The skeleton a model came with, or null when it has none, or one whose arms and legs can't be recognised.
export function ownSkeleton(glb) {
  const at0 = glb.jointAt || []; if (!at0.length) return null; const N = glb.json.nodes, over = []; N.forEach((n, i) => (n.children || []).forEach(c => { over[c] = i; }));
  const nodes = [...at0], spot = new Map(nodes.map((n, i) => [n, i])), parent = n => { for (let p = over[n]; p !== undefined; p = over[p]) if (spot.has(p)) return spot.get(p); return -1; }, up = nodes.map(parent);
  const lab = labNames(nodes.map(n => N[n].name), up), have = new Set(lab), missing = [TOP, ...POINTS].filter(n => !have.has(n)); if (missing.length) return null;
  const taken = new Set(lab.filter(Boolean)), names = nodes.map((n, i) => { if (lab[i]) return lab[i]; const base = String(N[n].name || 'bone').replace(/[\[\].:/\s]/g, '_'); let x = base, k = 2; while (taken.has(x)) x = `${base}_${k++}`; taken.add(x); return x; });
  return { nodes, up, names, known: lab.map(Boolean), over, spot, fingers: [...new Set(lab.filter(n => n && /Hand(Thumb|Index|Middle|Ring|Pinky)\d/.test(n)).map(n => n.replace(/\d+$/, '')))].length, at: nodes.map(n => glb.worldAt[n].slice(12, 15)) };
}
// Which way to turn a model so that its own skeleton stands up with its left hand at +x.
export function upright(S) {
  const J = n => S.at[S.names.indexOf(n)], h = mix(J('LeftUpLeg'), J('RightUpLeg'), .5), y = unit(sub(J('neck'), h)), x = unit(sub(J('LeftUpLeg'), J('RightUpLeg'))); let best = null;
  for (let tip = 0; tip < 4; tip++) for (let quarter = 0; quarter < 4; quarter++) { const R = stand({ pos: [0, 0, 0, 1, 1, 1] }, { quarter, tip }).turned, v = rot(R, y)[1] + rot(R, x)[0]; if (!best || v > best.v + .01) best = { v, quarter, tip }; }
  return { quarter: best.quarter, tip: best.tip };
}
export const ownPoints = (S, mesh) => Object.fromEntries(POINTS.map(n => [n, mesh.move(S.at[S.names.indexOf(n)])]));
// Like rig, but the model keeps its own bones and weights, so fingers and anything else it can move stay.
// Loose pieces (glasses, eyes) go with the bone they hang from; pieces hanging from nothing copy Marco's skin.
// `lab` names the parts (see PARTS) that should use the lab's rigging instead of the model's; the two fade into
// each other at the seam. Which part a point belongs to is judged by where it is, not by the model's own weights.
export function rigOwn(T, mesh, S, { lab = [] } = {}) {
  const F = place(T, mesh, ownPoints(S, mesh)), one = weld(mesh.pos), N = normals(mesh.pos, one, mesh.tri), n = mesh.pos.length / 3, who = Uint16Array.from(mesh.who), amt = Float32Array.from(mesh.amt), lent = follow(T, F, mesh, one, N), swap = T.names.map(x => lab.includes(partOf(x)));
  const order = [], visit = i => { if (order.includes(i)) return; if (S.up[i] >= 0) visit(S.up[i]); order.push(i); }; S.names.forEach((_, i) => visit(i)); const slot = []; order.forEach((o, i) => { slot[o] = i; });
  const home = name => { for (let x = name; x; x = T.up[x]) { const i = S.names.indexOf(x); if (i >= 0) return i; } return S.names.indexOf(TOP); };
  for (const p of mesh.parts) {
    let hang = -1; for (let q = p.node; q !== undefined && hang < 0; q = S.over[q]) if (S.spot.has(q)) hang = S.spot.get(q);
    for (let i = p.base; i < p.base + p.count; i++) {
      const sum = amt[i * 4] + amt[i * 4 + 1] + amt[i * 4 + 2] + amt[i * 4 + 3];
      if (sum > 0) {
        for (let c = 0; c < 4; c++) amt[i * 4 + c] /= sum;
        let s = 0; for (let c = 0; c < 4; c++) if (swap[lent.who[i * 4 + c]]) s += lent.amt[i * 4 + c]; if (!s) continue; s = Math.min(1, s * 2);   // whatever is mostly in the part changes over completely
       
        const mixed = new Map(), add = (b, w) => { if (w > 0) mixed.set(b, (mixed.get(b) || 0) + w); }; for (let c = 0; c < 4; c++) { add(who[i * 4 + c], amt[i * 4 + c] * (1 - s)); add(home(T.names[lent.who[i * 4 + c]]), lent.amt[i * 4 + c] * s); }
        const l = [...mixed].sort((a, b) => b[1] - a[1]).slice(0, 4), all = l.reduce((a, b) => a + b[1], 0); for (let c = 0; c < 4; c++) { who[i * 4 + c] = l[c]?.[0] ?? 0; amt[i * 4 + c] = l[c] ? l[c][1] / all : 0; } continue;
      }
      if (hang >= 0) { who[i * 4] = hang; amt[i * 4] = 1; continue; }
      for (let c = 0; c < 4; c++) { who[i * 4 + c] = home(T.names[lent.who[i * 4 + c]]); amt[i * 4 + c] = lent.amt[i * 4 + c]; }
    }
  }
  const bones = [];
  for (const i of order) {
    const m = mesh.worldAt[S.nodes[i]], x = unit([m[0], m[1], m[2]]), z = unit(cross(x, [m[4], m[5], m[6]])), up = S.up[i] < 0 ? undefined : S.names[S.up[i]], name = S.names[i];
    bones.push({ name, up, at: mesh.move(S.at[i]), turn: times(mesh.turned, [...x, ...cross(z, x), ...z]), back: S.known[i] && F.R[name] ? flip(F.R[name]) : up ? bones[slot[S.up[i]]].back : I3 });
  }
  return { ...straighten(mesh, N, who.map(w => slot[w]), amt, bones), part: partsOf(T, lent) };
}

// rigOwn, checked: a part that bends badly on the model's own rigging is moved to the lab's when that is better.
// `lab` is what the owner picked per part ({ Hands: true }); a part left out is decided here.
export function rigBest(T, mesh, S, lab = {}) {
  const asked = PARTS.filter(p => lab[p]); let c = rigOwn(T, mesh, S, { lab: asked }), s = strain(c, mesh); const bad = PARTS.filter(p => lab[p] === undefined && s[p] > TOO_FAR); if (!bad.length) return { c, strain: s, lab: asked, swapped: [] };
  let best = { c, strain: s, lab: asked, swapped: [] }; const total = x => PARTS.reduce((a, p) => a + Math.max(0, x[p] - TOO_FAR), 0);
  // one bad part drags its neighbour along at the seam, so the worst goes first and the rest only if still needed
  for (const p of bad.sort((a, b) => s[b] - s[a])) { if (best.strain[p] <= TOO_FAR) continue; const l = [...best.lab, p]; c = rigOwn(T, mesh, S, { lab: l }); s = strain(c, mesh); if (total(s) < total(best.strain) * .8) best = { c, strain: s, lab: l, swapped: [...best.swapped, p] }; }
  return best;
}

// ---------- does each part bend well? ----------
// the dots to look at when a part does not
export const BLAME = { Head: ['neck'], Body: ['neck', 'LeftArm', 'RightArm', 'LeftUpLeg', 'RightUpLeg'], Arms: ['LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'], Hands: ['LeftHand', 'RightHand', 'LeftForeArm', 'RightForeArm'], Legs: ['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'] };
export const PARTS = ['Head', 'Body', 'Arms', 'Hands', 'Legs'];
const partOf = n => /^(neck|[Hh]ead)/.test(n) ? 'Head' : /Hand/.test(n) ? 'Hands' : /Leg|Foot|Toe/.test(n) ? 'Legs' : /Arm|Shoulder/.test(n) ? 'Arms' : 'Body';
const partsOf = (T, { who, amt }) => { const of = T.names.map(n => PARTS.indexOf(partOf(n))), out = new Uint8Array(who.length / 4); for (let i = 0; i < out.length; i++) { const s = [0, 0, 0, 0, 0]; for (let c = 0; c < 4; c++) s[of[who[i * 4 + c]]] += amt[i * 4 + c]; out[i] = s.indexOf(Math.max(...s)); } return out; };
const bend = (ax, d) => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return ax === 'x' ? [1, 0, 0, 0, c, s, 0, -s, c] : ax === 'y' ? [c, 0, -s, 0, 1, 0, s, 0, c] : [c, s, 0, -s, c, 0, 0, 0, 1]; };
const TRY = [
  {}, { LeftUpLeg: bend('x', -95), RightUpLeg: bend('x', -95), LeftLeg: bend('x', 110), RightLeg: bend('x', 110), LeftArm: bend('x', -70), RightArm: bend('x', -70) },
  { LeftArm: bend('z', 95), RightArm: bend('z', -95), LeftHand: bend('z', 40), RightHand: bend('z', -40) },
  { LeftForeArm: bend('x', -110), RightForeArm: bend('x', -110), LeftHand: bend('x', 40), RightHand: bend('x', 40), Spine01: bend('y', 25), Head: bend('y', 40) },
];
export const TOO_FAR = 70;   // sound bodies stay under 45, a part tied to the wrong bone is in the hundreds
// Puts a finished character through a few hard poses and says how far its skin is pulled out of shape, per part:
// the worst one in five hundred edges, in mm on a 1.7 m body. `mesh` is the model it was made from.
export function strain(C, mesh) {
  const all = mesh.tri.length / 3, step = Math.max(1, Math.floor(all / 60000)), k = 1700 / mesh.height, spot = new Map(C.bones.map((b, i) => [b.name, i])), worst = {}, d = (A, a, b) => Math.hypot(A[a * 3] - A[b * 3], A[a * 3 + 1] - A[b * 3 + 1], A[a * 3 + 2] - A[b * 3 + 2]);
  for (const P of TRY) {
    const Q = [], J = []; C.bones.forEach((b, i) => { const u = spot.get(b.up), t = P[b.name]; J[i] = u === undefined ? b.at : mad(J[u], rot(Q[u], sub(b.at, C.bones[u].at)), 1); Q[i] = u === undefined ? t || I3 : t ? times(Q[u], t) : Q[u]; });
    const pos = skin(C.pos, C.who, C.amt, (b, p) => mad(J[b], rot(Q[b], sub(p, C.bones[b].at)), 1)), pulls = PARTS.map(() => []);
    for (let t = 0; t < all; t += step) for (let c = 0; c < 3; c++) { const a = mesh.tri[t * 3 + c], b = mesh.tri[t * 3 + (c + 1) % 3]; pulls[C.part[a]].push((d(pos, a, b) - d(mesh.pos, a, b)) * k); }
    pulls.forEach((l, i) => { l.sort((a, b) => b - a); worst[PARTS[i]] = Math.max(worst[PARTS[i]] || 0, l.length ? l[Math.floor(l.length * .002)] : 0); });
  }
  return worst;
}

// A lab body changed on the Match page -> the same shape of result. It keeps its own skeleton and weights; the
// bones move with the flesh by going through reshape as if they were points on the body.
export function fromMatch(glb, body, controls) {
  const names = [], add = n => { if (names.includes(n) || !glb.world[n]) return; if (glb.names.includes(glb.up[n])) add(glb.up[n]); names.push(n); }; glb.names.forEach(add);
  const G = body.held.length / (body.pos.length / 3), n = body.pos.length / 3, sum = names.map(() => new Float64Array(G)), spot = glb.names.map(x => names.indexOf(x));
  for (let i = 0; i < n * 4; i++) if (glb.amt[i]) for (let g = 0; g < G; g++) sum[spot[glb.who[i]]][g] += glb.amt[i] * body.held[(i >> 2) * G + g];
  // a bone belongs to the group most of its skin is in; one that holds no skin goes with its parent
  const pick = names.map((x, k) => Math.max(...sum[k]) > 0 ? sum[k].indexOf(Math.max(...sum[k])) : -1); names.forEach((x, k) => { if (pick[k] < 0) pick[k] = Math.max(0, pick[names.indexOf(glb.up[x])] ?? 0); });
  const pos = new Float64Array((n + names.length) * 3), held = new Float32Array((n + names.length) * G); pos.set(body.pos); held.set(body.held);
  names.forEach((x, k) => { pos.set(glb.joints[x], (n + k) * 3); held[(n + k) * G + pick[k]] = 1; });
  const out = reshape({ ...body, pos, held }, controls).pos, p = out.slice(0, n * 3), one = weld(body.pos);
  const bones = names.map((x, k) => { const m = glb.world[x], a = unit([m[0], m[1], m[2]]), c = unit(cross(a, [m[4], m[5], m[6]])); return { name: x, up: names.includes(glb.up[x]) ? glb.up[x] : undefined, at: at(out, n + k), turn: [...a, ...cross(c, a), ...c] }; });
  let low = 1e9; for (let i = 1; i < p.length; i += 3) low = Math.min(low, p[i]); for (let i = 1; i < p.length; i += 3) p[i] -= low; for (const b of bones) b.at[1] -= low;
  return { pos: p, normal: normals(p, one, body.tri), who: glb.who.map(w => spot[w]), amt: glb.amt, bones, morph: glb.parts.map(p => p.morph || []) };
}

// ---------- an example ----------
// A plain artist's mannequin with its arms straight out, built from rounded limbs: nothing like the template's
// stance, so it shows the whole job.
export function mannequin() {
  const pos = [], tri = [];
  // a tapered tube with round ends, from a to b; flat squeezes it front to back
  const limb = (a, b, ra, rb, flat = 1) => {
    const x = unit(sub(b, a)), u = unit(cross(x, Math.abs(x[2]) < .9 ? [0, 0, 1] : [0, 1, 0])), v = cross(x, u), L = len(sub(b, a)), rings = [], base = pos.length / 3, S = 28;
    for (let i = 0; i <= 7; i++) { const t = i / 7 * Math.PI / 2; rings.push([-ra * Math.cos(t), ra * Math.sin(t)]); }
    for (let i = 1; i < 14; i++) rings.push([L * i / 14, ra + (rb - ra) * i / 14]);
    for (let i = 7; i >= 0; i--) { const t = i / 7 * Math.PI / 2; rings.push([L + rb * Math.cos(t), rb * Math.sin(t)]); }
    for (const [h, r] of rings) for (let k = 0; k < S; k++) { const t = k / S * 2 * Math.PI, o = mad(mad([0, 0, 0], u, Math.cos(t) * r), v, Math.sin(t) * r); o[2] *= flat; pos.push(...mad(mad(a, x, h), o, 1)); }
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < S; k++) { const p = base + i * S + k, q = base + i * S + (k + 1) % S; tri.push(p, q, p + S, q, q + S, p + S); }
  };
  limb([0, 1.68, .01], [0, 1.62, .015], .085, .07); limb([0, 1.5, 0], [0, 1.6, 0], .045, .045);
  limb([0, 1.02, 0], [0, 1.36, 0], .13, .165, .72); limb([-.13, 1.42, 0], [.13, 1.42, 0], .07, .07); limb([0, .93, 0], [0, 1.0, 0], .15, .13, .8);
  for (const s of [1, -1]) {
    limb([.17 * s, 1.42, 0], [.45 * s, 1.42, 0], .055, .042); limb([.45 * s, 1.42, 0], [.7 * s, 1.42, 0], .042, .03); limb([.72 * s, 1.42, 0], [.86 * s, 1.42, 0], .036, .02, .8);
    limb([.09 * s, .92, 0], [.1 * s, .5, 0], .08, .055); limb([.1 * s, .5, 0], [.1 * s, .09, -.01], .055, .036); limb([.1 * s, .045, -.03], [.11 * s, .035, .15], .042, .034);
  }
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), known: { neck: [0, 1.49, 0], ...Object.fromEntries(['Left', 'Right'].flatMap((n, q) => { const s = q ? -1 : 1; return [['Arm', .17, 1.42], ['ForeArm', .45, 1.42], ['Hand', .7, 1.42], ['UpLeg', .09, .92], ['Leg', .1, .5], ['Foot', .1, .09]].map(([b, x, y]) => [n + b, [x * s, y, 0]]); })) } };
}

// ---------- writing it out ----------
export const idOf = name => name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'character';
// src: the model as read by readGlb or readObj (its pictures and materials are carried over untouched).
export function writeGlb(src, C, { name, source = 'upload' }) {
  const chunks = [], views = [], accessors = []; let size = 0;
  const view = (u8, target) => { const pad = (4 - size % 4) % 4; if (pad) { chunks.push(new Uint8Array(pad)); size += pad; } views.push({ buffer: 0, byteOffset: size, byteLength: u8.byteLength, ...(target && { target }) }); chunks.push(u8); size += u8.byteLength; return views.length - 1; };
  const put = (arr, componentType, type, target, extra = {}) => { accessors.push({ bufferView: view(new Uint8Array(arr.buffer, arr.byteOffset, arr.byteLength), target), componentType, count: arr.length / SIZE[type], type, ...extra }); return accessors.length - 1; };
  const old = src.json || {}, n = C.pos.length / 3, parts = src.parts || [{ base: 0, count: n, first: 0, last: src.tri.length, attributes: {} }];
  const big = C.bones.length > 255 ? Uint16Array : Uint8Array;
  // every piece is a mesh of its own, so a jacket can be switched off without touching what is under it
  const called = new Set(C.bones.map(b => b.name)), meshes = parts.map((p, w) => {
    const cut = (A, k, Type) => Type.from(A.slice(p.base * k, (p.base + p.count) * k)), P = cut(C.pos, 3, Float32Array), box = A => { const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9]; A.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3], v); max[i % 3] = Math.max(max[i % 3], v); }); return { min, max }; };
    const attributes = { POSITION: put(P, 5126, 'VEC3', 34962, box(P)), NORMAL: put(cut(C.normal, 3, Float32Array), 5126, 'VEC3', 34962), JOINTS_0: put(cut(C.who, 4, big), big === Uint8Array ? 5121 : 5123, 'VEC4', 34962), WEIGHTS_0: put(cut(C.amt, 4, Float32Array), 5126, 'VEC4', 34962) };
    for (const [k, i] of Object.entries(p.attributes)) if (/^(TEXCOORD|COLOR)_\d+$/.test(k)) attributes[k] = put(Float32Array.from(src.read(i)), 5126, old.accessors[i].type, 34962);
    const tri = Uint32Array.from(src.tri.slice(p.first, p.last), v => v - p.base), shapes = C.morph?.[w] || [];
    // face shapes move few points, so only those are written down
    const targets = shapes.map(({ by }) => {
      const k = []; for (let i = 0; i < p.count; i++) if (Math.abs(by[i * 3]) + Math.abs(by[i * 3 + 1]) + Math.abs(by[i * 3 + 2]) > 1e-6) k.push(i); if (!k.length) k.push(0);
      const val = new Float32Array(k.length * 3); k.forEach((i, q) => val.set(by.subarray(i * 3, i * 3 + 3), q * 3)); const b = box(val);
      accessors.push({ componentType: 5126, count: p.count, type: 'VEC3', min: b.min.map(x => Math.min(0, x)), max: b.max.map(x => Math.max(0, x)), sparse: { count: k.length, indices: { bufferView: view(new Uint8Array(Uint32Array.from(k).buffer)), componentType: 5125 }, values: { bufferView: view(new Uint8Array(val.buffer)) } } }); return { POSITION: accessors.length - 1 };
    });
    const base = String(p.name || 'Body').replace(/[\[\].:/]/g, '_').slice(0, 60) || 'Piece'; let nm = base, q = 2; while (called.has(nm)) nm = `${base}_${q++}`; called.add(nm);
    return { name: nm, ...(targets.length && { extras: { targetNames: shapes.map(x => x.name) }, weights: targets.map(() => 0) }), primitives: [{ attributes, indices: put(tri, 5125, 'SCALAR', 34963), material: p.material ?? (old.materials ? undefined : 0), ...(targets.length && { targets }) }] };
  });
  const images = (old.images || []).map(m => { if (m.bufferView === undefined) return m; const b = old.bufferViews[m.bufferView]; return { ...m, bufferView: view(src.data.slice(b.byteOffset || 0, (b.byteOffset || 0) + b.byteLength)) }; });
  if (images.some(m => m.uri && !m.uri.startsWith('data:'))) throw new Error('This model keeps its pictures in separate files. Export it as one GLB file with the pictures inside.');
  const spot = new Map(C.bones.map((b, i) => [b.name, i])), ibm = new Float32Array(C.bones.length * 16);
  const nodes = C.bones.map((b, i) => {
    const p = b.up === undefined ? null : C.bones[spot.get(b.up)], back = p ? flip(p.turn) : I3, inv = flip(b.turn), t = rot(inv, b.at);
    ibm.set([inv[0], inv[1], inv[2], 0, inv[3], inv[4], inv[5], 0, inv[6], inv[7], inv[8], 0, -t[0], -t[1], -t[2], 1], i * 16);
    const kids = C.bones.flatMap((c, k) => c.up === b.name ? [k] : []);
    return { name: b.name, translation: rot(back, p ? sub(b.at, p.at) : b.at), rotation: quat(times(back, b.turn)), ...(kids.length && { children: kids }) };
  });
  const roots = C.bones.flatMap((b, i) => b.up === undefined ? [i] : []), M = nodes.length, height = high(C.pos);
  const top = M + meshes.length; meshes.forEach((m, i) => nodes.push({ name: m.name, mesh: i, skin: 0 })); nodes.push({ name: 'Armature', children: [...roots, ...meshes.map((_, i) => M + i)] });
  const used = (old.extensionsUsed || []).filter(e => /^(EXT_texture|KHR_texture|KHR_materials)/.test(e)), need = (old.extensionsRequired || []).filter(e => used.includes(e));
  const g = {
    asset: { version: '2.0', generator: 'THE_LAB character maker', extras: { lab: { character: 1, id: idOf(name), name, source, heightM: Math.round(height * 100) / 100 } } },
    scene: 0, scenes: [{ nodes: [top] }], nodes, meshes,
    skins: [{ joints: C.bones.map((_, i) => i), skeleton: roots[0], inverseBindMatrices: put(ibm, 5126, 'MAT4') }],
    materials: old.materials || [{ name: 'Clay', pbrMetallicRoughness: { baseColorFactor: [.62, .55, .48, 1], metallicFactor: 0, roughnessFactor: .75 } }],
    ...(old.textures && { textures: old.textures }), ...(old.samplers && { samplers: old.samplers }), ...(images.length && { images }),
    ...(used.length && { extensionsUsed: used }), ...(need.length && { extensionsRequired: need }), accessors, bufferViews: views, buffers: [{ byteLength: size + (4 - size % 4) % 4 }],
  };
  let text = new TextEncoder().encode(JSON.stringify(g)); const jl = Math.ceil(text.length / 4) * 4, bl = g.buffers[0].byteLength, out = new Uint8Array(28 + jl + bl), v = new DataView(out.buffer);
  out.fill(32, 20, 20 + jl); out.set(text, 20); [0x46546c67, 2, out.length, jl, 0x4e4f534a].forEach((x, i) => v.setUint32(i * 4, x, true)); v.setUint32(20 + jl, bl, true); v.setUint32(24 + jl, 0x004e4942, true);
  let o = 28 + jl; for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}
// The note a saved character carries about itself; null when a file isn't one.
export function about(buffer) {
  const v = new DataView(buffer.buffer || buffer, buffer.byteOffset || 0); if (v.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) return null;
  try { return JSON.parse(new TextDecoder().decode(new Uint8Array(v.buffer, v.byteOffset + 20, v.getUint32(12, true)))).asset?.extras?.lab || null; } catch (_) { return null; }
}
// The same file under another name; `more` adds to its note (which pieces are switched off, say).
export function rename(glb, name, more = {}) {
  const v = new DataView(glb.buffer, glb.byteOffset), jl = v.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(glb.subarray(20, 20 + jl))); Object.assign(g.asset.extras.lab, { ...more, id: idOf(name), name });
  const text = new TextEncoder().encode(JSON.stringify(g)), n = Math.ceil(text.length / 4) * 4, out = new Uint8Array(20 + n + glb.length - 20 - jl), w = new DataView(out.buffer);
  out.set(glb.subarray(0, 20)); out.fill(32, 20, 20 + n); out.set(text, 20); out.set(glb.subarray(20 + jl), 20 + n); w.setUint32(8, out.length, true); w.setUint32(12, n, true); return out;
}
