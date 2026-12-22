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

// 3. the face module drives ARKit-named shapes (eyeBlinkLeft, browInnerUp, ...) by the contract's ids
//    (eyeBlink_L, browInnerUp_L ...): no model, just meshes with a morphTargetDictionary
{
  const { FaceRig, ARKIT } = await import('../../world/face.mjs');
  const contract = JSON.parse(readFileSync(resolve(ROOT, 'assets/face/expressions.json'), 'utf8'));
  const fakeMesh = names => ({ isMesh: true, morphTargetDictionary: Object.fromEntries(names.map((n, i) => [n, i])), morphTargetInfluences: names.map(() => 0) });
  const fakeModel = meshes => ({ traverse: fn => meshes.forEach(fn) });
  const settle = (rig, n = 200) => { for (let i = 0; i < n; i++) rig.update(1 / 60); };
  const quiet = rig => { rig._blink.next = 1e9; rig.setMood({ valence: 0, energy: 0.5 }); };   // no blinks, neutral face

  // every contract id lands on an ARKit shape
  const ark = fakeMesh([...ARKIT, 'viseme_aa']), rig = new FaceRig(fakeModel([ark]), contract);
  const missing = contract.expressions.filter(id => !rig.index.has(id));
  if (missing.length) fail(`ARKit head: contract ids with no shape: ${missing.join(', ')}`); else pass(`ARKit head: all ${contract.expressions.length} contract ids find a shape (tier ${rig.tier})`);

  // a one-sided id moves only its side
  quiet(rig); rig.express('eyeBlink_L', 1, 10); settle(rig);
  const w = n => ark.morphTargetInfluences[ark.morphTargetDictionary[n]];
  if (w('eyeBlinkLeft') > 0.9 && w('eyeBlinkRight') < 0.01) pass('eyeBlink_L drives eyeBlinkLeft only');
  else fail(`eyeBlink_L: eyeBlinkLeft ${w('eyeBlinkLeft').toFixed(2)}, eyeBlinkRight ${w('eyeBlinkRight').toFixed(2)}`);

  // two contract ids on one shared ARKit shape: the stronger wins, the other side does not overwrite it
  const ark2 = fakeMesh(ARKIT), rig2 = new FaceRig(fakeModel([ark2]), contract); quiet(rig2);
  rig2.express({ browInnerUp_L: 1, browInnerUp_R: 0 }, 1, 10); settle(rig2);
  const b = ark2.morphTargetInfluences[ark2.morphTargetDictionary.browInnerUp];
  if (b > 0.9) pass('browInnerUp_L alone raises the shared browInnerUp'); else fail(`browInnerUp_L alone: browInnerUp ${b.toFixed(2)}`);

  // a head named by the contract itself still maps one to one, and an exact name beats an alias
  const ict = fakeMesh([...contract.expressions, 'eyeBlinkLeft']), rig3 = new FaceRig(fakeModel([ict]), contract); quiet(rig3);
  rig3.express('eyeBlink_L', 1, 10); settle(rig3);
  const wi = n => ict.morphTargetInfluences[ict.morphTargetDictionary[n]];
  if (rig3.tier === 'full' && wi('eyeBlink_L') > 0.9 && wi('eyeBlinkLeft') < 0.01) pass('contract-named head: exact names win over ARKit aliases');
  else fail(`contract-named head: tier ${rig3.tier}, eyeBlink_L ${wi('eyeBlink_L').toFixed(2)}, eyeBlinkLeft ${wi('eyeBlinkLeft').toFixed(2)}`);
}

if (failed) { console.log(`\n${failed} failed (temp files kept in ${work})`); process.exit(1); }
rmSync(work, { recursive: true, force: true });
console.log('\nall passed');
