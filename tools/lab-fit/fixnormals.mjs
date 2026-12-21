// Repair zero-length (or otherwise non-unit) vertex normals in GLB files, in place.
//   node fixnormals.mjs [--check] a.glb b.glb ...
// Only the bad normals' bytes are rewritten; every other byte of the file stays as it was
// (textures, skin, morph targets, extensions). A bad normal becomes, in order of preference:
//   1. the area-weighted normal of the triangles that use the vertex,
//   2. the average normal of vertices at the same position (UV-seam twins),
//   3. the normal of the nearest vertex that has a good one.
// --check only reports. Exit 1 if --check finds bad normals or a file can't be handled.
import fs from 'fs';

const check = process.argv.includes('--check');
const files = process.argv.slice(2).filter(a => a !== '--check');
const SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }, COMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
let status = 0;

for (const file of files) {
  const buf = fs.readFileSync(file);
  if (buf.readUInt32LE(0) !== 0x46546c67) { console.log(`${file}: not a GLB`); status = 1; continue; }
  const jsonLen = buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  // where element i of component c of an accessor lives in the file
  const view = acc => {
    const a = json.accessors[acc], bv = json.bufferViews[a.bufferView], cs = SIZE[a.componentType], n = COMP[a.type];
    if (a.sparse) throw new Error(`accessor ${acc} is sparse`);
    const stride = bv.byteStride || cs * n, base = binStart + (bv.byteOffset || 0) + (a.byteOffset || 0);
    const at = (i, c) => base + i * stride + c * cs;
    const get = (i, c) => { const o = at(i, c); switch (a.componentType) {
      case 5126: return buf.readFloatLE(o); case 5125: return buf.readUInt32LE(o); case 5123: return buf.readUInt16LE(o);
      case 5121: return buf[o]; default: throw new Error(`component type ${a.componentType} not handled`); } };
    return { count: a.count, n, type: a.componentType, at, get };
  };
  let found = 0, fixed = 0;
  try {
    for (const [mi, mesh] of (json.meshes || []).entries()) for (const [pi, prim] of mesh.primitives.entries()) {
      if (prim.attributes.NORMAL === undefined) continue;
      const N = view(prim.attributes.NORMAL), P = view(prim.attributes.POSITION);
      if (N.type !== 5126) throw new Error('normals are not float');
      const nrm = i => [N.get(i, 0), N.get(i, 1), N.get(i, 2)], pos = i => [P.get(i, 0), P.get(i, 1), P.get(i, 2)];
      const ok = v => Math.abs(Math.hypot(...v) - 1) <= 1e-3;
      const bad = []; for (let i = 0; i < N.count; i++) if (!ok(nrm(i))) bad.push(i);
      found += bad.length;
      if (!bad.length) continue;
      console.log(`${file}: mesh ${mi} primitive ${pi}: ${bad.length} bad normals`);
      if (check) continue;
      // triangles of the bad vertices (mode 4 = triangles, the only mode these bodies use)
      if ((prim.mode ?? 4) !== 4) throw new Error('primitive is not triangles');
      const badSet = new Set(bad), sum = new Map(bad.map(v => [v, [0, 0, 0]]));
      const I = prim.indices !== undefined ? view(prim.indices) : null, tri = I ? I.count / 3 : P.count / 3;
      for (let t = 0; t < tri; t++) {
        const v = [0, 1, 2].map(k => I ? I.get(3 * t + k, 0) : 3 * t + k);
        if (!v.some(x => badSet.has(x))) continue;
        const [a, b, c] = v.map(pos), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
        const f = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];   // length = 2x area
        for (const x of v) if (badSet.has(x)) { const s = sum.get(x); s[0] += f[0]; s[1] += f[1]; s[2] += f[2]; }
      }
      const unit = v => { const l = Math.hypot(...v); return l > 1e-12 ? v.map(x => x / l) : null; };
      const how = { faces: 0, twins: 0, nearest: 0 };
      for (const v of bad) {
        let out = unit(sum.get(v)); let src = 'faces';
        if (!out) { // twins at the same position
          const p = pos(v), acc = [0, 0, 0];
          for (let i = 0; i < N.count; i++) if (!badSet.has(i)) { const q = pos(i); if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < 1e-6) { const m = nrm(i); acc[0] += m[0]; acc[1] += m[1]; acc[2] += m[2]; } }
          out = unit(acc); src = 'twins';
        }
        if (!out) { // nearest good vertex
          const p = pos(v); let best = Infinity;
          for (let i = 0; i < N.count; i++) if (!badSet.has(i)) { const q = pos(i), d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2 + (q[2] - p[2]) ** 2; if (d < best) { best = d; out = nrm(i); } }
          src = 'nearest';
        }
        how[src]++;
        for (let c = 0; c < 3; c++) buf.writeFloatLE(out[c], N.at(v, c));
        fixed++;
      }
      console.log(`  fixed from ${Object.entries(how).filter(e => e[1]).map(e => e.join(' ')).join(', ')}`);
    }
  } catch (e) { console.log(`${file}: ${e.message}`); status = 1; continue; }
  if (check) { if (found) status = 1; else console.log(`${file}: ok`); continue; }
  if (fixed) fs.writeFileSync(file, buf); else console.log(`${file}: ok`);
}
process.exit(status);
