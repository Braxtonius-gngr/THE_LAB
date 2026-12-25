// Reference matching: read a reference (two photos, or a 3D scan), read the lab body the same way, and
// change the body until the two sets of numbers agree. One part at a time: torso, leg, arm or hand. No DOM and
// no Three.js in here, so tools/match/test.mjs runs the same code as lab/match.html.
//
// Everything becomes one "reading": { lengths, w, d }, plus { shoulder } for the torso: one width (seen
// from the front) and one depth (seen from the side) per station along the part, in metres.
// There is no randomness anywhere: the same reference and settings always give the same body.

// A station is [segment, t]: t runs 0..1 along that segment. `fit` stations drive the matching; `check`
// stations never do, and the score comes from those, so it can't just repeat what the fit was told.
// A third value of 1 means width only. Around the hips only width is read, never depth: clothes and
// posture decide the depth there, and that area is not something this page copies.
// reach: how far from the bone to look, as a share of the segment. ease: where changes start to fade in.
const LIMB = [[1, .15], [1, .3], [1, .5], [1, .7], [1, .9]], LIMB_CHECK = [[1, .225], [1, .4], [1, .6], [1, .8]];
export const PARTS = {
  // from past the armpit: higher up, a slice across the arm runs into the chest
  arm: { segments: ['upper arm', 'forearm'], fit: [[0, .58], [0, .7], [0, .85], ...LIMB], check: [[0, .64], [0, .78], ...LIMB_CHECK], reach: .42, ease: .15 },
  // from halfway down the thigh: higher up, the legs touch
  leg: { segments: ['thigh', 'lower leg'], fit: [[0, .5], [0, .68], [0, .86], ...LIMB], check: [[0, .59], [0, .77], ...LIMB_CHECK], reach: .42, ease: .25 },
  // from the base of the neck to the middle of the hips, starting well below the armpits
  // across the knuckles, the only stretch clear of both the thumb and the gaps between fingers on every
  // lab body; so the check stations sit close to the fit one. Fingers get their length from the middle one: on some
  // lab bodies the fingers are joined together, so single fingers can't be read or changed
  hand: { segments: ['palm', 'fingers'], fit: [[0, .9]], check: [[0, .87], [0, .92]], reach: .85, ease: 0 },
  torso: { segments: ['torso'], fit: [[0, .5], [0, .59], [0, .68], [0, .78], [0, 1, 1]], check: [[0, .545], [0, .635], [0, .73], [0, .9, 1]], reach: .62, ease: 0 },
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mad = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(...a);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// ---------- files ----------
const COMP = { 5120: [1, 'getInt8', 127], 5121: [1, 'getUint8', 255], 5122: [2, 'getInt16', 32767], 5123: [2, 'getUint16', 65535], 5125: [4, 'getUint32', 1], 5126: [4, 'getFloat32', 1] };
export const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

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

// GLB -> { pos, tri, joints: {name: [x,y,z]}, names, who, amt } (who/amt: four bones per vertex), posed as the file stands.
// Also what lab/character.mjs needs to write the model out again: the file's own description, its data, each
// piece's place in pos, and every node's full transform (`world`, by name).
// all: also keep what only a new character needs, each vertex's normal and its face shapes (`morph`, per piece).
export function readGlb(buffer, { all = false } = {}) {
  const v = new DataView(buffer);
  if (buffer.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error('This is not a GLB file.');
  const jl = v.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jl))), bin = 28 + jl;
  const packed = (g.extensionsRequired || []).filter(e => /draco|meshopt/i.test(e));
  if (packed.length) throw new Error('This GLB is compressed. Export it again without compression.');
  const raw = (view, from, count, n, type, normalized) => {
    const bv = g.bufferViews[view], [sz, get, max] = COMP[type], step = bv.byteStride || sz * n, at = bin + (bv.byteOffset || 0) + (from || 0), out = new Float64Array(count * n);
    for (let k = 0; k < count; k++) for (let c = 0; c < n; c++) out[k * n + c] = v[get](at + k * step + c * sz, true) / (normalized ? max : 1);
    return out;
  };
  const read = i => {
    const a = g.accessors[i], n = SIZE[a.type], out = a.bufferView === undefined ? new Float64Array(a.count * n) : raw(a.bufferView, a.byteOffset, a.count, n, a.componentType, a.normalized), p = a.sparse;
    if (p) { const at = raw(p.indices.bufferView, p.indices.byteOffset, p.count, 1, p.indices.componentType), x = raw(p.values.bufferView, p.values.byteOffset, p.count, n, a.componentType, a.normalized); at.forEach((k, j) => { for (let c = 0; c < n; c++) out[k * n + c] = x[j * n + c]; }); }
    return out;
  };
  const world = [], joints = {};
  const walk = (i, up) => { world[i] = mul(up, local(g.nodes[i])); (g.nodes[i].children || []).forEach(c => walk(c, world[i])); };
  (g.scenes[g.scene || 0].nodes).forEach(i => walk(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]));
  g.nodes.forEach((n, i) => { if (n.name && world[i]) joints[n.name] = world[i].slice(12, 15); });
  const pos = [], tri = [], who = [], amt = [], names = [], jointAt = [], parts = [], normal = [];
  g.nodes.forEach((n, i) => {
    if (n.mesh === undefined || !world[i]) return;
    const skin = n.skin === undefined ? null : g.skins[n.skin];
    let mats, jn;
    if (skin) {
      const ibm = read(skin.inverseBindMatrices);
      mats = skin.joints.map((j, k) => mul(world[j], ibm.subarray(k * 16, k * 16 + 16)));
      jn = skin.joints.map(j => { let x = jointAt.indexOf(j); if (x < 0) { x = jointAt.push(j) - 1; names.push(g.nodes[j].name); } return x; });
    }
    for (const p of g.meshes[n.mesh].primitives) {
      if (p.mode !== undefined && p.mode !== 4) continue;
      const P = read(p.attributes.POSITION), base = pos.length / 3, count = P.length / 3, first = tri.length;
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
      const piece = { node: i };
      if (all) {
        // a direction turns with its vertex but doesn't travel with it
        const lean = (A, k) => { const d = [A[k * 3], A[k * 3 + 1], A[k * 3 + 2]], by = m => sub(put(m, ...d), put(m, 0, 0, 0)); if (!d[0] && !d[1] && !d[2]) return d; if (!skin) return by(world[i]); let q = [0, 0, 0]; for (let c = 0; c < 4; c++) if (W[k * 4 + c]) q = mad(q, by(mats[J[k * 4 + c]]), W[k * 4 + c]); return q; };
        const turned = A => { const o = new Float32Array(count * 3); for (let k = 0; k < count; k++) o.set(lean(A, k), k * 3); return o; };
        if (p.attributes.NORMAL !== undefined) for (const x of turned(read(p.attributes.NORMAL))) normal.push(x); else for (let k = 0; k < count * 3; k++) normal.push(0);
        const called = g.meshes[n.mesh].extras?.targetNames || [];
        piece.morph = (p.targets || []).flatMap((t, k) => t.POSITION === undefined ? [] : [{ name: String(called[k] ?? `shape ${k + 1}`), by: turned(read(t.POSITION)) }]);
        const many = g.meshes[n.mesh].primitives.length > 1, own = n.name || g.meshes[n.mesh].name; piece.name = String((many && g.materials?.[p.material]?.name) || own || 'Piece');
      }
      if (p.indices === undefined) for (let k = 0; k < count; k++) tri.push(base + k);
      else for (const k of read(p.indices)) tri.push(base + k);
      parts.push({ base, count, first, last: tri.length, attributes: p.attributes, material: p.material, ...piece });
    }
  });
  if (!tri.length) throw new Error('No surface found in this file.');
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), joints, names, who, amt, parts, normal, jointAt, worldAt: world, json: g, data: new Uint8Array(buffer, bin), read, world: Object.fromEntries(g.nodes.map((n, i) => [n.name, world[i]]).filter(x => x[0] && x[1])), up: Object.fromEntries(g.nodes.flatMap(n => (n.children || []).map(c => [g.nodes[c].name, n.name]))) };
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

// ---------- the lab body ----------
// Every vertex is shared out between 14 groups: torso, head, then six per side.
const TORSO = 0, HEAD = 1, G = 14, SIDES = ['Left', 'Right'], CHAIN = { arm: ['Arm', 'ForeArm', 'Hand'], leg: ['UpLeg', 'Leg', 'Foot'] }, FIRST = { arm: 2, leg: 5 };
const group = (part, side, k) => FIRST[part] + side * 6 + k;
function groupOf(bone) {
  if (/^(neck|head)/i.test(bone)) return HEAD;
  const m = /^(Left|Right)(ForeArm|Arm|Hand|UpLeg|Leg|Foot|Toe)/.exec(bone); if (!m) return TORSO;
  const k = m[2] === 'Toe' ? 'Foot' : m[2], part = CHAIN.arm.includes(k) ? 'arm' : 'leg';
  return group(part, SIDES.indexOf(m[1]), CHAIN[part].indexOf(k));
}
// How far along the hand, wrist to middle fingertip, the fingers begin. Read off each body by eye.
const FINGERS = { 'adult-base-01': .61, dante: .58, 'adult-base-02': .57, cole: .6, rodin: .47, tommy: .62 };
export function bodyOf(glb, id) {
  const J = glb.joints, n = glb.pos.length / 3, held = new Float32Array(n * G), g = glb.names.map(groupOf), at = {};
  const need = ['neck', ...SIDES.flatMap(s => [...CHAIN.arm, ...CHAIN.leg].map(b => s + b))];
  for (const b of need) if (!J[b]) throw new Error(`This body has no ${b} bone.`);
  for (let i = 0; i < n * 4; i++) if (glb.amt[i]) held[(i >> 2) * G + g[glb.who[i]]] += glb.amt[i];
  for (const p of ['arm', 'leg']) at[p] = SIDES.map(s => CHAIN[p].map(b => J[s + b]));
  at.torso = [J.neck, mad([0, 0, 0], J.LeftUpLeg.map((x, i) => x + J.RightUpLeg[i]), .5)];
  const palms = SIDES.map((_, q) => palm(glb.pos, held, at.arm[q][2], group('arm', q, 2), FINGERS[id] || .59));
  at.hand = palms.map(x => x.joints); at.normal = palms.map(x => x.normal);
  return { pos: glb.pos, tri: glb.tri, held, at };
}
// Hands have no usable bones on most bodies, so find them from the shape: the point furthest from the
// wrist is the middle fingertip, and the way the palm is thinnest is the way it faces.
function palm(pos, held, wrist, g, share) {
  const V = []; for (let i = 0; i < pos.length / 3; i++) if (held[i * G + g] > .5) V.push(sub([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]], wrist));
  const mean = L => L.reduce((s, v) => mad(s, v, 1 / L.length), [0, 0, 0]), reach = Math.max(...V.map(v => Math.hypot(...v)));
  const tip = mean(V.filter(v => Math.hypot(...v) > reach - .004)), L = Math.hypot(...tip), x = tip.map(c => c / L);
  const mid = V.filter(v => { const t = dot(v, x) / L; return t > .45 && t < .6; }), c = mean(mid);
  // spread of the palm across the hand, as a 2 x 2 matrix; its smaller axis is the thickness
  const [f] = frames([[0, 0, 0], tip]); let a = 0, b = 0, d = 0;
  for (const v of mid) { const q = sub(v, c), u = dot(q, f.side), w = dot(q, f.deep); a += u * u; b += u * w; d += w * w; }
  const turn = Math.atan2(2 * b, a - d) / 2 + Math.PI / 2, normal = mad(mad([0, 0, 0], f.side, Math.cos(turn)), f.deep, Math.sin(turn));
  const at = mad([0, 0, 0], x, L * share), slice = mean(V.filter(v => Math.abs(dot(v, x) / L - share) < .04));
  return { normal, joints: [wrist, mad(wrist, mad(at, normal, dot(sub(slice, at), normal)), 1), mad(wrist, tip, 1)] };
}
// Which way the front of a part faces: only hands have their own.
export const facing = (body, part, side = 0) => part === 'hand' ? body.at.normal[side] : undefined;
export const jointsOf = (body, part, side = 0) => part === 'torso' ? body.at.torso : body.at[part][side];

// How much of a vertex belongs to a part. For the torso that is everything but the arms.
function share(body, i, part, side) {
  const h = body.held, o = i * G; let s = 0;
  if (part === 'hand') return h[o + group('arm', side, 2)];
  if (part === 'torso') { s = 1; for (const q of [0, 1]) for (let k = 0; k < 3; k++) s -= h[o + group('arm', q, k)]; return s; }
  for (let k = 0; k < 3; k++) s += h[o + group(part, side, k)];
  return s;
}
// Just the triangles of one part, as a smaller body. min .5: the part itself; lower: with its surroundings.
export function only(body, part, side = 0, min = .5) {
  const map = new Map(), pos = [], tri = [], held = [];
  for (let k = 0; k < body.tri.length; k += 3) {
    let ok = true; for (let c = 0; c < 3; c++) if (share(body, body.tri[k + c], part, side) <= min) { ok = false; break; }
    if (!ok) continue;
    for (let c = 0; c < 3; c++) {
      const i = body.tri[k + c];
      if (!map.has(i)) { map.set(i, map.size); pos.push(body.pos[i * 3], body.pos[i * 3 + 1], body.pos[i * 3 + 2]); for (let q = 0; q < G; q++) held.push(body.held[i * G + q]); }
      tri.push(map.get(i));
    }
  }
  return { pos: Float64Array.from(pos), tri: Uint32Array.from(tri), held: Float32Array.from(held), at: body.at };
}

// ---------- reading a surface ----------
// For each segment: its direction, the sideways direction seen from the front, and the depth direction.
export function frames(joints, front = [0, 0, 1]) {
  return joints.slice(1).map((_, s) => {
    const a = sub(joints[s + 1], joints[s]), axis = unit(a), side = unit(cross(axis, front));
    return { from: joints[s], axis, side, deep: cross(side, axis), length: len(a) };
  });
}

// Cut the surface at one station and measure the loop round the bone. Anything that reaches too far
// (the chest, the other arm) is a separate loop and is left out. null when the arm can't be told apart.
function cut(mesh, f, t, share) {
  const at = mad(f.from, f.axis, t * f.length), reach = share * f.length, { pos, tri } = mesh;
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

// joints: along the part; for the torso a third one, the shoulder joint, may follow.
// scale: multiply the file's units by this to get metres.
export function readSurface(mesh, part, joints, stations = PARTS[part].fit, { front, scale = 1 } = {}) {
  const P = PARTS[part], n = P.segments.length, f = frames(joints.slice(0, n + 1), front), c = stations.map(([s, t]) => cut(mesh, f[s], t, P.reach));
  const r = { lengths: f.map(x => x.length * scale), w: c.map(x => x && x.w * scale), d: c.map((x, i) => x && !stations[i][2] ? x.d * scale : null) };
  if (part === 'torso' && joints[2]) r.shoulder = Math.abs(dot(sub(joints[2], joints[0]), f[0].side)) * scale;
  return r;
}
// The lab body read the same way.
export function readBody(body, part, side = 0, stations) {
  const j = jointsOf(body, part, side);
  return readSurface(only(body, part, side), part, part === 'torso' ? [...j, body.at.arm[0][0]] : j, stations, { front: facing(body, part, side) });
}

// ---------- reading a photo ----------
// img: { data, width, height } (canvas ImageData). joints: shoulder, elbow, wrist in pixels.
// Walks out from the bone line on both sides until the colour stops looking like the arm.
// Returns one { a, b } per station: the two edge points in pixels, or null when no edge was found.
export function tracePhoto(img, part, joints, stations = PARTS[part].fit) {
  const px = (x, y) => {
    x = Math.min(img.width - 1.001, Math.max(0, x)); y = Math.min(img.height - 1.001, Math.max(0, y));
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, o = [0, 0, 0];
    for (const [q, r, w] of [[i, j, (1 - u) * (1 - v)], [i + 1, j, u * (1 - v)], [i, j + 1, (1 - u) * v], [i + 1, j + 1, u * v]]) for (let c = 0; c < 3; c++) o[c] += img.data[(r * img.width + q) * 4 + c] * w;
    return o;
  };
  return stations.map(([s, t]) => {
    const A = joints[s], B = joints[s + 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]), ax = [(B[0] - A[0]) / L, (B[1] - A[1]) / L], n = [-ax[1], ax[0]];
    const at = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], R = PARTS[part].reach * L, step = .5;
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

// Two traced photos -> one reading. Each photo is scaled by the part's own length, so the two can be
// taken from different distances. That only holds when the part lies flat to the camera: an arm
// pointing towards it looks short, and everything measured from it comes out too thick.
// front, side: { joints, edges }. length: the real one from first joint to last, in metres.
export function readPhotos(part, front, side, length, stations = PARTS[part].fit) {
  const n = PARTS[part].segments.length, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const one = p => {
    const l = Array.from({ length: n }, (_, s) => far(p.joints[s], p.joints[s + 1])), k = length / l.reduce((a, b) => a + b, 0);
    return { k, l: l.map(x => x * k), e: p.edges.map(x => x && far(x.a, x.b) * k) };
  };
  const a = one(front), b = one(side), r = { lengths: a.l.map((x, s) => (x + b.l[s]) / 2), w: a.e, d: b.e.map((x, i) => stations[i][2] ? null : x) };
  if (part === 'torso') { const [p, q, s] = front.joints, L = far(p, q); r.shoulder = Math.abs((s[0] - p[0]) * (q[1] - p[1]) - (s[1] - p[1]) * (q[0] - p[0])) / L * a.k; }
  return r;
}

// ---------- changing the body ----------
const ones = part => ({ l: PARTS[part].segments.map(() => 1), w: PARTS[part].fit.map(() => 1), d: PARTS[part].fit.map(() => 1) });
export const neutral = () => ({ arm: [ones('arm'), ones('arm')], leg: [ones('leg'), ones('leg')], hand: [ones('hand'), ones('hand')], torso: { ...ones('torso'), shoulder: 1 } });

// Straight lines between [x, value] points, flat beyond both ends.
function line(P, x) {
  if (x <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++) if (x <= P[i][0]) return P[i - 1][1] + (P[i][1] - P[i - 1][1]) * (x - P[i - 1][0]) / (P[i][0] - P[i - 1][0]);
  return P[P.length - 1][1];
}
// Size along a limb: eases back to the body's own size at the top and the hand or foot, so it still joins.
const curve = (part, v) => { const p = PARTS[part].fit; return [[PARTS[part].ease, 1], ...p.map(([s, t], i) => [s + t, v[i]]), [2, 1 + (v[v.length - 1] - 1) * .6]]; };

// Vertices follow their bones by the body's own skin weights, the way the rig itself bends them. The
// hips stay put; the neck and head ride on the torso, and the limbs move out or in with its width.
export function reshape(body, c) {
  const [F] = frames(body.at.torso), k = c.torso, L = F.length, hips = body.at.torso[1];
  const shoulderAt = Math.max(.02, dot(sub(body.at.arm[0][0], F.from), F.axis) / L), fit = PARTS.torso.fit;
  const W = [[0, 1], [shoulderAt, k.shoulder], ...fit.map(([, t], i) => [t, k.w[i]])];
  const D = [[0, 1], ...fit.map((s, i) => [s[1], s[2] ? 1 : k.d[i]])];
  const trunk = p => {
    const r = sub(p, F.from), h = dot(r, F.axis), t = h / L, up = h < 0 ? h + L - L * k.l[0] : t > 1 ? h : L - (L - h) * k.l[0];
    return mad(mad(mad(F.from, F.axis, up), F.side, dot(r, F.side) * line(W, t)), F.deep, dot(r, F.deep) * line(D, t));
  };
  const at = { torso: [trunk(body.at.torso[0]), hips], arm: [], leg: [], hand: [], normal: body.at.normal }, limbs = [];
  for (const part of ['arm', 'leg']) for (const side of [0, 1]) {
    const own = body.at[part][side], f = frames(own), q = c[part][side], J = [trunk(own[0])];
    for (const s of [0, 1]) J.push(mad(J[s], f[s].axis, f[s].length * q.l[s]));
    at[part][side] = J; limbs.push({ part, side, f, q, J, w: curve(part, q.w), d: curve(part, q.d), g: group(part, side, 0), slide: sub(J[2], own[2]) });
  }
  const hands = [0, 1].map(side => {
    const own = body.at.hand[side], f = frames(own, body.at.normal[side]), q = c.hand[side], J = [at.arm[side][2]], P = PARTS.hand.fit;
    for (const s of [0, 1]) J.push(mad(J[s], f[s].axis, f[s].length * q.l[s]));
    at.hand[side] = J;
    // eases in from the wrist, then the fingers keep the size of the palm's far end
    const w = [[0, 1], ...P.map(([, t], i) => [t, q.w[i]])], d = [[0, 1], ...P.map(([, t], i) => [t, q.d[i]])];
    return p => {
      const h = dot(sub(p, f[0].from), f[0].axis) / f[0].length, u = Math.min(1, Math.max(0, (h - .85) / .3)), mix = u * u * (3 - 2 * u);
      const move = s => { const r = sub(p, f[s].from), along = dot(r, f[s].axis), t = s ? 1 : h; return mad(mad(mad(J[s], f[s].axis, along < 0 && !s ? along : along * q.l[s]), f[s].side, dot(r, f[s].side) * line(w, t)), f[s].deep, dot(r, f[s].deep) * line(d, t)); };
      return mad(mad([0, 0, 0], move(0), 1 - mix), move(1), mix);
    };
  });
  const lift = sub(at.torso[0], body.at.torso[0]), n = body.pos.length / 3, pos = new Float64Array(n * 3), H = body.held;
  for (let i = 0; i < n; i++) {
    const p = [body.pos[i * 3], body.pos[i * 3 + 1], body.pos[i * 3 + 2]], o = i * G;
    let out = [0, 0, 0], sum = 0; const add = (q, w) => { out = mad(out, q, w); sum += w; };
    if (H[o + TORSO]) add(trunk(p), H[o + TORSO]);
    if (H[o + HEAD]) add(mad(p, lift, 1), H[o + HEAD]);
    for (const b of limbs) {
      for (const s of [0, 1]) {
        const w = H[o + b.g + s]; if (!w) continue;
        const f = b.f[s], r = sub(p, f.from), h = dot(r, f.axis), t = h / f.length, x = s + Math.min(1, Math.max(0, t));
        const run = t < 0 ? h : t > 1 ? f.length * b.q.l[s] + h - f.length : h * b.q.l[s];
        add(mad(mad(mad(b.J[s], f.axis, run), f.side, dot(r, f.side) * line(b.w, x)), f.deep, dot(r, f.deep) * line(b.d, x)), w);
      }
      if (H[o + b.g + 2]) add(b.part === 'arm' ? hands[b.side](p) : mad(p, b.slide, 1), H[o + b.g + 2]);
    }
    pos.set(sum ? mad([0, 0, 0], out, 1 / sum) : p, i * 3);
  }
  return { ...body, pos, at };
}

// Average gap between two readings, in percent, over the stations both of them have.
export function gap(a, b) {
  let s = 0, n = 0;
  for (const k of ['w', 'd']) a[k].forEach((x, i) => { if (x && b[k][i]) { s += Math.abs(x / b[k][i] - 1); n++; } });
  return n ? 100 * s / n : null;
}
export const name = (part, [s, t]) => `${PARTS[part].segments[s]} ${Math.round(t * 100)}%`;

// Adjust, measure, repeat until it stops improving. `controls` are what other parts are already set to;
// a new set comes back with this part changed, on both sides for an arm or a leg. Limits keep a bad tap
// from making a broken body: any control that hits one is listed in `limited`.
export function fit(body, controls, part, target, { rounds = 25, min = .5, max = 2 } = {}) {
  const P = PARTS[part], hold = x => Math.min(max, Math.max(min, x)), limited = new Set(), missing = new Set();
  const what = (i, c) => `${name(part, P.fit[i])} ${c === 'w' ? 'width' : 'depth'}`, hit = x => x === min || x === max;
  if (!['w', 'd'].some(c => target[c].some(Boolean))) throw new Error('No usable measurements in this reference.');
  const sides = part === 'torso' ? [0] : [0, 1], near = sides.map(q => only(body, part, q, .02));
  let result = controls, took = 0;
  const get = q => part === 'torso' ? result.torso : result[part][q], put1 = (q, k) => part === 'torso' ? { ...result, torso: k } : { ...result, [part]: result[part].map((x, i) => i === q ? k : x) };
  const read = (q, c) => readBody(reshape(near[q], c), part, q);
  for (const q of sides) {
    const k = { ...ones(part), l: frames(jointsOf(body, part, q)).map((f, s) => hold(target.lengths[s] / f.length)) };
    if (part === 'torso') k.shoulder = target.shoulder ? hold(target.shoulder / readBody(body, 'torso').shoulder) : 1;
    result = put1(q, k);
  }
  // the inner thighs are partly held by the other leg's bone, so doing one leg nudges the other: take
  // turns until neither moves
  for (let turn = 0; turn < (sides.length > 1 ? 4 : 1); turn++) {
    let moved = 0;
    for (const q of sides) {
      let k = get(q), best = null; const before = k;
      for (let r = 0; r < rounds; r++) {
        const now = read(q, put1(q, k)), g = gap(now, target); took = Math.max(took, r + 1);
        if (g === null) throw new Error('No usable measurements in this reference.');
        if (!best || g < best.gap - 1e-3) best = { k, gap: g }; else break;
        const next = { ...k };
        for (const c of ['w', 'd']) next[c] = k[c].map((x, i) => now[c][i] && target[c][i] ? hold(x * target[c][i] / now[c][i]) : x);
        k = next;
      }
      for (const c of ['w', 'd']) best.k[c].forEach((x, i) => { moved = Math.max(moved, Math.abs(x - before[c][i])); });
      result = put1(q, best.k);
    }
    if (moved < 1e-3) break;
  }
  let worst = 0;
  for (const q of sides) {
    const k = get(q), now = read(q, result); worst = Math.max(worst, gap(now, target));
    k.l.forEach((x, s) => { if (hit(x)) limited.add(`${P.segments[s]} length`); });
    if (hit(k.shoulder)) limited.add('shoulder width');
    // a control nobody could check is not a match, so it is reported too
    for (const c of ['w', 'd']) k[c].forEach((x, i) => { if (hit(x)) limited.add(what(i, c)); if (!(c === 'd' && P.fit[i][2]) && (!target[c][i] || !now[c][i])) missing.add(what(i, c)); });
  }
  return { controls: result, gap: worst, rounds: took, limited: [...limited], missing: [...missing] };
}

// ---------- made-up references ----------
// One lab body as a flat drawing, posed the way the page asks for: for the example button and the tests.
// Returns { pts: [[x, y]], tri, joints } in metres, y down.
export function drawing(body, part, view) {
  if (part === 'hand') {
    const m = only(body, 'hand', 0, .02), [f] = frames(jointsOf(body, 'hand'), facing(body, 'hand')), flat = p => [dot(p, view === 'front' ? f.side : f.deep), dot(p, f.axis)], pts = [];
    for (let i = 0; i < m.pos.length; i += 3) pts.push(flat(m.pos.subarray(i, i + 3)));
    return { pts, tri: m.tri, joints: jointsOf(body, 'hand').map(flat) };
  }
  const m = part === 'arm' ? only(body, 'arm', 0, .02) : view === 'side' ? only(body, 'torso') : body;   // side-on, the arms are held out of the way
  const [F] = frames(jointsOf(body, 'arm', 0)), flat = p => view === 'front' ? [p[0], -p[1]] : part === 'arm' ? [dot(p, F.deep), dot(p, F.axis)] : [p[2], -p[1]];
  const pts = []; for (let i = 0; i < m.pos.length; i += 3) pts.push(flat(m.pos.subarray(i, i + 3)));
  const j = [...jointsOf(body, part, 0)]; if (part === 'torso' && view === 'front') j.push(body.at.arm[0][0]);
  return { pts, tri: m.tri, joints: j.map(flat) };
}
