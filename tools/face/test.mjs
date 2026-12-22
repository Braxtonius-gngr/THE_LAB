#!/usr/bin/env node
// Face files must be valid glTF, not just loadable by Three.js.
//
//   node tools/face/test.mjs
//
// 1. runs the Khronos validator on every face file bodies.json lists (faceGlb);
// 2. runs transfer.mjs --selftest into a temp folder and validates what it writes;
// 3. checks that the face shapes sit on a mesh of their own (the head), not on the whole body,
//    so the GPU morph texture stays head-sized.
// Exits 1 on any failure. Needs `npm install` in tools/lab-fit (the validator lives there).
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CLI = resolve(ROOT, 'tools/lab-fit/node_modules/@gltf-transform/cli/bin/cli.js');
if (!existsSync(CLI)) { console.error('validator missing: run npm install in tools/lab-fit'); process.exit(2); }

let failed = 0;
const pass = m => console.log('PASS  ' + m), fail = m => { failed++; console.log('FAIL  ' + m); };

function validate(file, label) {
  const r = spawnSync(process.execPath, [CLI, 'validate', file], { encoding: 'utf8', maxBuffer: 1 << 30 });
  if (r.error) return fail(`${label}: validator did not finish (${r.error.message})`);
  const out = (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, '');
  const codes = [...out.matchAll(/│\s*([A-Z0-9_]+)\s*│[^│]*│\s*0\s*│/g)].map(m => m[1]);
  if (r.status === 0 && !codes.length) pass(`valid ${label}`);
  else fail(`${label}: ${[...new Set(codes)].join(', ') || 'validator exit ' + r.status}`);
}

function shapesOnHead(file, label) {
  const b = readFileSync(file), j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString());
  let ok = true, shaped = 0;
  for (const m of j.meshes) {
    const counts = m.primitives.map(p => p.targets?.length || 0);
    if (!counts.some(Boolean)) continue;
    shaped++;
    const verts = m.primitives.reduce((s, p) => s + j.accessors[p.attributes.POSITION].count, 0);
    if (verts > 30000) { ok = false; fail(`${label}: mesh "${m.name}" carries shapes on ${verts} vertices (head should be split off)`); }
    if ((m.weights?.length ?? counts[0]) !== counts[0] || (m.extras?.targetNames?.length ?? counts[0]) !== counts[0]) { ok = false; fail(`${label}: mesh "${m.name}" weights/targetNames do not match its ${counts[0]} shapes`); }
  }
  if (!shaped) return fail(`${label}: no mesh carries face shapes`);
  if (ok) pass(`shapes on a head-sized mesh in ${label}`);
}

// 1. the committed face files
const bodies = JSON.parse(readFileSync(resolve(ROOT, 'assets/bodies/bodies.json'), 'utf8'));
for (const b of bodies) for (const [tier, f] of Object.entries(b.faceGlb || {})) {
  if (tier === 'note') continue;
  const file = resolve(ROOT, 'assets/bodies', f);
  if (!existsSync(file)) { fail(`${f}: listed in bodies.json but missing`); continue; }
  validate(file, f); shapesOnHead(file, f);
}

// 2. a fresh file from the generator
const work = mkdtempSync(join(tmpdir(), 'face-test-'));
const out = join(work, 'selftest.glb');
const r = spawnSync(process.execPath, [resolve(ROOT, 'tools/face/transfer.mjs'), '--selftest', '--to', 'dante', '--out', out], { encoding: 'utf8', maxBuffer: 1 << 30 });
if (r.status !== 0 || !existsSync(out)) fail(`transfer.mjs --selftest: exit ${r.status}\n${(r.stderr || r.stdout || '').trim().split('\n').slice(-5).join('\n')}`);
else { pass('run transfer.mjs --selftest'); validate(out, 'transfer.mjs output'); shapesOnHead(out, 'transfer.mjs output'); }

if (failed) { console.log(`\n${failed} failed (temp files kept in ${work})`); process.exit(1); }
rmSync(work, { recursive: true, force: true });
console.log('\nall passed');
