// Reference matching, arm first: read a reference (two photos, or a 3D scan), read the lab body the
// same way, and change the body's arm until the two sets of numbers agree. No DOM and no Three.js in
// here, so tools/match/test.mjs runs the same code as lab/match.html.
//
// Everything becomes one "reading": { lengths: [upper, fore], w: [...], d: [...] }, one width (seen
// from the front) and one depth (seen from the side) per station along the arm, in metres.
// There is no randomness anywhere: the same reference and settings always give the same arm.

// [segment, t]: segment 0 is shoulder to elbow, 1 is elbow to wrist; t runs 0..1 along it.
// They start past the armpit: higher up, a slice across the arm runs into the chest.
export const FIT = [[0, .58], [0, .7], [0, .85], [1, .15], [1, .3], [1, .5], [1, .7], [1, .9]];
// Never used by the fit. The score comes from these, so it can't just repeat what the fit was told.
export const CHECK = [[0, .64], [0, .78], [1, .225], [1, .4], [1, .6], [1, .8]];
const REACH = .42;   // how far from the bone to look, as a share of that segment's length

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(...a);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---------- files ----------
const COMP = { 5120: [1, 'getInt8', 127], 5121: [1, 'getUint8', 255], 5122: [2, 'getInt16', 32767], 5123: [2, 'getUint16', 65535], 5125: [4, 'getUint32', 1], 5126: [4, 'getFloat32', 1] };
const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
function local(n) {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], s = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0, t[0], t[1], t[2], 1];
}
const put = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];

// GLB -> { pos, tri, joints: {name: [x,y,z]}, influence(vertex, name) }, posed as the file stands.
export function readGlb(buffer) {
  const v = new DataView(buffer);
  if (buffer.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error('This is not a GLB file.');
  const jl = v.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jl))), bin = 28 + jl;
  const packed = (g.extensionsRequired || []).filter(e => /draco|meshopt/i.test(e));
  if (packed.length) throw new Error('This GLB is compressed. Export it again without compression.');
  const read = i => {
    const a = g.accessors[i], bv = g.bufferViews[a.bufferView], n = SIZE[a.type], [sz, get, max] = COMP[a.componentType];
    const step = bv.byteStride || sz * n, at = bin + (bv.byteOffset || 0) + (a.byteOffset || 0), out = new Float64Array(a.count * n);
    for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = v[get](at + k * step + c * sz, true) / (a.normalized ? max : 1);
    return out;
  };
  const world = [], joints = {};
  const walk = (i, up) => { world[i] = mul(up, local(g.nodes[i])); (g.nodes[i].children || []).forEach(c => walk(c, world[i])); };
  (g.scenes[g.scene || 0].nodes).forEach(i => walk(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  g.nodes.forEach((n, i) => { if (n.name && world[i]) joints[n.name] = world[i].slice(12, 15); });
  const pos = [], tri = [], who = [], amt = [], names = [];
  g.nodes.forEach((n, i) => {
    if (n.mesh === undefined || !world[i]) return;
    const skin = n.skin === undefined ? null : g.skins[n.skin];
    let mats, jn;
    if (skin) {
      const ibm = read(skin.inverseBindMatrices);
      mats = skin.joints.map((j, k) => mul(world[j], ibm.subarray(k * 16, k * 16 + 16)));
      jn = skin.joints.map(j => { const nm = g.nodes[j].name; let x = names.indexOf(nm); if (x < 0) x = names.push(nm) - 1; return x; });
    }
    for (const p of g.meshes[n.mesh].primitives) {
      if (p.mode !== undefined && p.mode !== 4) continue;
      const P = read(p.attributes.POSITION), base = pos.length / 3, count = P.length / 3;
      const J = skin && read(p.attributes.JOINTS_0), W = skin && read(p.attributes.WEIGHTS_0);
      for (let k = 0; k < count; k++) {
        let q = [0, 0, 0];
        if (skin) {
          for (let c = 0; c < 4; c++) {
            const w = W[k * 4 + c], j = J[k * 4 + c];
            if (w) q = mad(q, put(mats[j], P[k * 3], P[k * 3 + 1], P[k * 3 + 2]), w);
            who.push(jn[j]); amt.push(w);
          }
        } else { q = put(world[i], P[k * 3], P[k * 3 + 1], P[k * 3 + 2]); who.push(0, 0, 0, 0); amt.push(0, 0, 0, 0); }
        pos.push(q[0], q[1], q[2]);
      }
      if (p.indices === undefined) for (let k = 0; k < count; k++) tri.push(base + k);
      else for (const k of read(p.indices)) tri.push(base + k);
    }
  });
  if (!tri.length) throw new Error('No surface found in this file.');
  const influence = (k, name) => { const x = names.indexOf(name); let s = 0; for (let c = 0; c < 4; c++) if (who[k * 4 + c] === x) s += amt[k * 4 + c]; return s; };
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), joints, influence };
}

export function readObj(text) {
  const pos = [], tri = [];
  for (const line of text.split('\n')) {
    const p = line.trim().split(/\s+/);
    if (p[0] === 'v') pos.push(+p[1], +p[2], +p[3]);
    else if (p[0] === 'f') {
      const f = p.slice(1).map(s => { const i = parseInt(s, 10); return i < 0 ? pos.length / 3 + i : i - 1; });
      for (let k = 2; k < f.length; k++) tri.push(f[0], f[k - 1], f[k]);
    }
  }
  if (!tri.length) throw new Error('No surface found in this file.');
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri) };
}

// The lab body's left arm: its own small mesh plus how much each bone holds each vertex.
export function armOf(body) {
  const j = body.joints, need = ['LeftArm', 'LeftForeArm', 'LeftHand'];
  for (const n of need) if (!j[n]) throw new Error(`This body has no ${n} bone.`);
  const n = body.pos.length / 3, held = new Float64Array(n), w = [];
  const hand = Object.keys(j).filter(k => k.startsWith('LeftHand'));
  for (let k = 0; k < n; k++) {
    const u = body.influence(k, 'LeftArm'), f = body.influence(k, 'LeftForeArm'), h = hand.reduce((s, x) => s + body.influence(k, x), 0);
    w.push([u, f, h]); held[k] = u + f + h;
  }
  const map = new Map(), pos = [], tri = [], weight = [];
  for (let k = 0; k < body.tri.length; k += 3) {
    const t = [body.tri[k], body.tri[k + 1], body.tri[k + 2]];
    if (Math.min(held[t[0]], held[t[1]], held[t[2]]) < .02) continue;
    for (const i of t) {
      if (!map.has(i)) { map.set(i, map.size); pos.push(body.pos[i * 3], body.pos[i * 3 + 1], body.pos[i * 3 + 2]); weight.push(w[i]); }
      tri.push(map.get(i));
    }
  }
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), weight, joints: need.map(x => j[x]) };
}

// ---------- reading a surface ----------
// For each segment: its direction, the sideways direction seen from the front, and the depth direction.
export function frames(joints, front = [0, 0, 1]) {
  return [0, 1].map(s => {
    const a = sub(joints[s + 1], joints[s]), axis = unit(a), side = unit(cross(axis, front));
    return { from: joints[s], axis, side, deep: cross(side, axis), length: len(a) };
  });
}

// Is this triangle held mostly by the arm's own bones?
export const isArm = (m, k) => [0, 1, 2].every(c => { const w = m.weight[m.tri[k + c]]; return w[0] + w[1] + w[2] > .5; });

// Cut the surface at one station and measure the loop round the bone. Anything that reaches too far
// (the chest, the other arm) is a separate loop and is left out. null when the arm can't be told apart.
function cut(mesh, f, t) {
  const at = mad(f.from, f.axis, t * f.length), reach = REACH * f.length, { pos, tri } = mesh;
  const id = new Map(), up = [], pts = [], [ax, ay, az] = f.axis, base = dot(at, f.axis);
  const high = (p, i) => p[i] * ax + p[i + 1] * ay + p[i + 2] * az - base;
  const root = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const node = (a, b, ha, hb) => {
    // the same edge is met from both of its triangles: order its ends so both give the same point
    if (a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && a[2] > b[2])))) { [a, b] = [b, a]; [ha, hb] = [hb, ha]; }
    const p = mad(a, sub(b, a), ha / (ha - hb)), key = p.map(x => Math.round(x * 1e6)).join();
    if (!id.has(key)) { id.set(key, up.length); up.push(up.length); pts.push(p); }
    return id.get(key);
  };
  for (let k = 0; k < tri.length; k += 3) {
    const i = tri[k] * 3, j = tri[k + 1] * 3, l = tri[k + 2] * 3;   // most triangles miss the cut: find that out cheaply
    const h = [high(pos, i), high(pos, j), high(pos, l)];
    if ((h[0] > 0) === (h[1] > 0) && (h[1] > 0) === (h[2] > 0)) continue;
    // the lab arm knows which skin is arm: leave the chest out, or a shortened arm loses its top station
    if (mesh.weight && !isArm(mesh, k)) continue;
    const v = [i, j, l].map(q => [pos[q], pos[q + 1], pos[q + 2]]), e = [];
    for (let c = 0; c < 3; c++) { const n = (c + 1) % 3; if ((h[c] > 0) !== (h[n] > 0)) e.push(node(v[c], v[n], h[c], h[n])); }
    up[root(e[0])] = root(e[1]);
  }
  const loops = new Map();
  pts.forEach((p, i) => {
    const r = sub(p, at), x = dot(r, f.side), y = dot(r, f.deep), k = root(i);
    const o = loops.get(k) || { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, far: 0 };
    o.x0 = Math.min(o.x0, x); o.x1 = Math.max(o.x1, x); o.y0 = Math.min(o.y0, y); o.y1 = Math.max(o.y1, y); o.far = Math.max(o.far, Math.hypot(x, y));
    loops.set(k, o);
  });
  // start from the loop round the bone, then take in pieces that overlap it (a scan with a small hole
  // comes out in pieces); a scrap of chest off to one side doesn't overlap, so it stays out
  const all = [...loops.values()].filter(o => o.far < reach), miss = o => Math.hypot(Math.max(o.x0, -o.x1, 0), Math.max(o.y0, -o.y1, 0));
  if (!all.length) return null;
  const near = [all.reduce((a, b) => miss(b) < miss(a) || (miss(b) === miss(a) && b.far > a.far) ? b : a)];
  for (let grew = true; grew;) { grew = false; for (const o of all) if (!near.includes(o) && near.some(n => o.x0 < n.x1 && o.x1 > n.x0 && o.y0 < n.y1 && o.y1 > n.y0)) { near.push(o); grew = true; } }
  const x0 = Math.min(...near.map(o => o.x0)), x1 = Math.max(...near.map(o => o.x1)), y0 = Math.min(...near.map(o => o.y0)), y1 = Math.max(...near.map(o => o.y1));
  return { w: x1 - x0, d: y1 - y0, x0, x1, y0, y1 };
}

// scale: multiply the file's units by this to get metres.
export function readSurface(mesh, joints, stations = FIT, { front, scale = 1 } = {}) {
  const f = frames(joints, front), c = stations.map(([s, t]) => cut(mesh, f[s], t));
  return { lengths: f.map(x => x.length * scale), w: c.map(x => x && x.w * scale), d: c.map(x => x && x.d * scale) };
}

// ---------- reading a photo ----------
// img: { data, width, height } (canvas ImageData). joints: shoulder, elbow, wrist in pixels.
// Walks out from the bone line on both sides until the colour stops looking like the arm.
// Returns one { a, b } per station: the two edge points in pixels, or null when no edge was found.
export function tracePhoto(img, joints, stations) {
  const px = (x, y) => {
    x = Math.min(img.width - 1.001, Math.max(0, x)); y = Math.min(img.height - 1.001, Math.max(0, y));
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, o = [0, 0, 0];
    for (const [q, r, w] of [[i, j, (1 - u) * (1 - v)], [i + 1, j, u * (1 - v)], [i, j + 1, (1 - u) * v], [i + 1, j + 1, u * v]]) for (let c = 0; c < 3; c++) o[c] += img.data[(r * img.width + q) * 4 + c] * w;
    return o;
  };
  return stations.map(([s, t]) => {
    const A = joints[s], B = joints[s + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]), ax = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], n = [-ax[1], ax[0]];
    const at = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], R = REACH * L, step = .5;
    // average a little way along the arm: calms grain, and the arm hardly changes over that distance
    const tone = r => { const o = [0, 0, 0]; for (const k of [-2, -1, 0, 1, 2]) { const q = px(at[0] + n[0] * r + ax[0] * k * L * .006, at[1] + n[1] * r + ax[1] * k * L * .006); for (let c = 0; c < 3; c++) o[c] += q[c] / 5; } return o; };
    const core = []; for (let r = -.05 * L; r <= .05 * L; r += step) core.push(tone(r));
    const mid = [0, 1, 2].map(c => core.map(q => q[c]).sort((a, b) => a - b)[core.length >> 1]);
    const edge = dir => {
      const diff = []; for (let r = 0; r <= R; r += step) { const q = tone(dir * r); diff.push(Math.hypot(q[0] - mid[0], q[1] - mid[1], q[2] - mid[2])); }
      const top = Math.max(...diff); if (top < 24) return null;
      const lim = top / 2;
      for (let k = 1; k < diff.length - 4; k++) if (diff[k] >= lim && diff[k + 1] >= lim && diff[k + 2] >= lim && diff[k + 4] >= lim) return dir * step * (k - 1 + (lim - diff[k - 1]) / ((diff[k] - diff[k - 1]) || 1));
      return null;
    };
    const p = edge(-1), q = edge(1);
    return p === null || q === null ? null : { a: [at[0] + n[0] * p, at[1] + n[1] * p], b: [at[0] + n[0] * q, at[1] + n[1] * q] };
  });
}

// Two traced photos -> one reading. Each photo is scaled by its own shoulder-to-wrist length, so the
// two can be taken from different distances. That only holds when the arm lies flat to the camera: an
// arm pointing towards it looks short, and everything measured from it comes out too thick.
// armLength: the real one, in metres.
export function readPhotos(front, side, armLength) {
  const seg = p => [0, 1].map(s => Math.hypot(p.joints[s + 1][0] - p.joints[s][0], p.joints[s + 1][1] - p.joints[s][1]));
  const one = p => { const [u, f] = seg(p), k = armLength / (u + f); return { l: [u * k, f * k], e: p.edges.map(x => x && Math.hypot(x.a[0] - x.b[0], x.a[1] - x.b[1]) * k) }; };
  const a = one(front), b = one(side);
  return { lengths: [0, 1].map(s => (a.l[s] + b.l[s]) / 2), w: a.e, d: b.e };
}

// ---------- changing the arm ----------
export const neutral = () => ({ l: [1, 1], w: FIT.map(() => 1), d: FIT.map(() => 1) });

// Size at any point along the arm: straight lines between stations, easing back to the body's own
// size at the shoulder and the wrist so the arm still joins the chest and the hand.
function along(v, s, t) {
  const x = s + Math.min(1, Math.max(0, t)), P = [[.15, 1], ...FIT.map(([q, r], i) => [q + r, v[i]]), [2, 1 + (v[v.length - 1] - 1) * .6]];
  if (x <= P[0][0]) return 1;
  for (let i = 1; i < P.length; i++) if (x <= P[i][0]) { const u = (x - P[i - 1][0]) / (P[i][0] - P[i - 1][0]); return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * u; }
  return P[P.length - 1][1];
}

// Vertices follow their bones by the body's own skin weights, the way the rig itself bends them.
export function reshape(arm, k) {
  const f = frames(arm.joints), J = [arm.joints[0]];
  for (const s of [0, 1]) J.push(mad(J[s], f[s].axis, f[s].length * k.l[s]));
  const slide = sub(J[2], arm.joints[2]), pos = new Float64Array(arm.pos.length);
  for (let i = 0; i < arm.weight.length; i++) {
    const p = [arm.pos[i * 3], arm.pos[i * 3 + 1], arm.pos[i * 3 + 2]], W = arm.weight[i];
    let o = mad([0, 0, 0], p, 1 - W[0] - W[1] - W[2]);
    for (const s of [0, 1]) {
      if (!W[s]) continue;
      const r = sub(p, f[s].from), h = dot(r, f[s].axis), t = h / f[s].length;
      const run = t < 0 ? h : t > 1 ? f[s].length * k.l[s] + h - f[s].length : h * k.l[s];
      let q = mad(J[s], f[s].axis, run);
      q = mad(q, f[s].side, dot(r, f[s].side) * along(k.w, s, t));
      q = mad(q, f[s].deep, dot(r, f[s].deep) * along(k.d, s, t));
      o = mad(o, q, W[s]);
    }
    o = mad(o, mad(p, slide, 1), W[2]);
    pos.set(o, i * 3);
  }
  return { ...arm, pos, joints: J };
}

// Average gap between two readings, in percent, over the stations both of them have.
export function gap(a, b) {
  let s = 0, n = 0;
  for (const k of ['w', 'd']) a[k].forEach((x, i) => { if (x && b[k][i]) { s += Math.abs(x / b[k][i] - 1); n++; } });
  return n ? 100 * s / n : null;
}

// Adjust, measure, repeat until it stops improving. Limits keep a bad tap from making a broken arm;
// any control that hits one is listed in `limited`.
export function fit(arm, target, { rounds = 25, min = .5, max = 2 } = {}) {
  let k = neutral(), best = null; const history = [];
  const own = frames(arm.joints).map(f => f.length), hold = x => Math.min(max, Math.max(min, x));
  k.l = own.map((l, s) => hold(target.lengths[s] / l));
  for (let r = 0; r < rounds; r++) {
    const mesh = reshape(arm, k), now = readSurface(mesh, mesh.joints), g = gap(now, target);
    if (g === null) throw new Error('No usable measurements in this reference.');
    history.push(g);
    if (!best || g < best.gap - 1e-4) best = { k, gap: g, mesh }; else break;
    const next = { l: k.l, w: [], d: [] };
    for (const c of ['w', 'd']) next[c] = k[c].map((x, i) => now[c][i] && target[c][i] ? hold(x * target[c][i] / now[c][i]) : x);
    k = next;
  }
  const limited = [];
  best.k.l.forEach((x, s) => { if (x === min || x === max) limited.push(s ? 'forearm length' : 'upper arm length'); });
  for (const c of ['w', 'd']) best.k[c].forEach((x, i) => { if (x === min || x === max) limited.push(`${name(FIT[i])} ${c === 'w' ? 'width' : 'depth'}`); });
  const missing = FIT.flatMap((s, i) => ['w', 'd'].filter(c => !target[c][i]).map(c => `${name(s)} ${c === 'w' ? 'width' : 'depth'}`));
  const last = readSurface(best.mesh, best.mesh.joints);   // a control nobody could check is not a match
  for (const c of ['w', 'd']) last[c].forEach((x, i) => { if (!x && target[c][i]) missing.push(`${name(FIT[i])} ${c === 'w' ? 'width' : 'depth'}`); });
  return { ...best, rounds: history.length, history, limited, missing };
}
export const name = ([s, t]) => `${s ? 'forearm' : 'upper arm'} ${Math.round(t * 100)}%`;
