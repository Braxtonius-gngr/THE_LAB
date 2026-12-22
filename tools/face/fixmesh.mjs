#!/usr/bin/env node
// Repair face files made by transfer.mjs before the head got a mesh of its own.
//
//   node tools/face/fixmesh.mjs [--check] a.glb [b.glb ...]
//
// The old files kept body and head as two primitives of one mesh, the head with the shapes and the
// body with none, which glTF does not allow (MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT). They also left
// 0 out of the min/max of sparse shapes (ACCESSOR_MIN_MISMATCH). This moves the head primitive into
// a mesh of its own on a node of its own (same skin, same transform) and corrects the bounds. Only
// the JSON chunk changes; vertex data is copied byte for byte. With --check nothing is written.
import { readFileSync, writeFileSync } from 'node:fs';
import { splitShapedPrimitives, fixSparseBounds } from './headmesh.mjs';

const args = process.argv.slice(2), check = args.includes('--check'), files = args.filter(a => a !== '--check');
if (!files.length) { console.error('usage: fixmesh.mjs [--check] a.glb [b.glb ...]'); process.exit(2); }

let needs = 0;
for (const f of files) {
  const buf = readFileSync(f);
  if (buf.readUInt32LE(0) !== 0x46546c67) { console.error(`${f}: not a GLB`); process.exit(1); }
  const jl = buf.readUInt32LE(12), json = JSON.parse(buf.subarray(20, 20 + jl).toString());
  const rest = buf.subarray(20 + jl);   // the BIN chunk (and anything after it), untouched
  const split = splitShapedPrimitives(json), bounds = fixSparseBounds(json);
  if (!split && !bounds) { console.log(`${f}: ok`); continue; }
  needs++;
  const what = `${split} mesh${split === 1 ? '' : 'es'} split, ${bounds} accessor bound${bounds === 1 ? '' : 's'} fixed`;
  if (check) { console.log(`${f}: needs repair (${what})`); continue; }
  let js = Buffer.from(JSON.stringify(json)); while (js.length % 4) js = Buffer.concat([js, Buffer.from(' ')]);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(20 + js.length + rest.length, 8);
  head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  writeFileSync(f, Buffer.concat([head, js, rest]));
  console.log(`${f}: repaired (${what})`);
}
if (check && needs) process.exit(1);
