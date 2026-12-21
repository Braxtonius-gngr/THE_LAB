// Self-test for the lab-fit node scripts: runs each one on a copy of a body in a
// throwaway $WORK, then checks every GLB it wrote with the glTF validator.
//   node selftest.mjs [body.glb] [anims.glb ...]
// Defaults: assets/bodies/cole/mobile.glb and the first two assets/anims packs.
// Prints PASS/FAIL per step and exits 1 if anything failed. Writes nothing in the repo.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { spawnSync } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path'; import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../..');
const body = process.argv[2] || path.join(repo, 'assets/bodies/cole/mobile.glb');
let anims = process.argv.slice(3);
if (!anims.length) anims = fs.readdirSync(path.join(repo, 'assets/anims')).filter(f => f.endsWith('.glb')).sort().slice(0, 2).map(f => path.join(repo, 'assets/anims', f));
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'labfit-selftest-'));
const env = { ...process.env, WORK: W };
const cli = path.join(here, 'node_modules/@gltf-transform/cli/bin/cli.js');
let failed = 0;
const report = (ok, name, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  ' + detail : ''}`); };
const run = (script, ...args) => {
  const r = spawnSync(process.execPath, [path.join(here, script), ...args], { env, encoding: 'utf8' });
  report(r.status === 0, `run ${script}`, r.status === 0 ? '' : (r.stderr || r.stdout).trim().split('\n').slice(-2).join(' | '));
  return r.status === 0;
};
const valid = file => {
  if (!fs.existsSync(file)) return report(false, `valid ${path.basename(file)}`, 'not written');
  const r = spawnSync(process.execPath, [cli, 'validate', file], { encoding: 'utf8', maxBuffer: 1 << 30 });   // bodies can print thousands of warnings
  if (r.error) return report(false, `valid ${path.basename(file)}`, `validator did not finish: ${r.error.message}`);
  const out = (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, "");   // errors are the table rows with severity 0
  const codes = [...new Set([...out.matchAll(/([A-Z][A-Z0-9_]+)\s*│[^│]*│\s*0\s*│/g)].map(m => m[1]))];
  report(r.status === 0, `valid ${path.basename(file)}`, r.status === 0 ? '' : codes.join(', '));
};
const npy = (file, arr, descr, shape) => {
  let h = `{'descr': '${descr}', 'fortran_order': False, 'shape': (${shape}), }`;
  h = h.padEnd(Math.ceil((h.length + 11) / 64) * 64 - 11, ' ') + '\n';
  const pre = Buffer.alloc(10); pre.write('\x93NUMPY', 'latin1'); pre[6] = 1; pre.writeUInt16LE(h.length, 8);
  fs.writeFileSync(file, Buffer.concat([pre, Buffer.from(h, 'latin1'), Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength)]));
};

console.log(`body ${body}\nwork ${W}\n`);
{ // the body itself: every normal must be unit length (fix with fixnormals.mjs)
  const src = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(body); let bad = 0;
  for (const m of src.getRoot().listMeshes()) for (const p of m.listPrimitives()) { const a = p.getAttribute('NORMAL')?.getArray() || [];
    for (let i = 0; i < a.length; i += 3) if (Math.abs(Math.hypot(a[i], a[i + 1], a[i + 2]) - 1) > 1e-3) bad++; }
  report(!bad, 'body normals unit length', bad ? bad + ' bad normals' : '');
}
fs.copyFileSync(body, path.join(W, 'fixed.glb'));
fs.copyFileSync(body, path.join(W, 'shape.glb'));
run('tree.mjs', path.join(W, 'fixed.glb'));
run('probe.mjs', path.join(W, 'fixed.glb'), W);
run('dump.mjs');
run('nrm.mjs');
// write: positions unchanged, so the only change is the recomputed normals
if (fs.existsSync(path.join(W, 'pos.bin'))) fs.copyFileSync(path.join(W, 'pos.bin'), path.join(W, 'newpos.bin'));
if (run('write.mjs', path.join(W, 'write_out.glb'))) valid(path.join(W, 'write_out.glb'));
if (run('write.mjs', path.join(W, 'write_tex.glb'), path.join(W, 'base.png'))) valid(path.join(W, 'write_tex.glb'));
// tex: put the dumped maps straight back (they are whatever format the body uses)
for (const [from, to] of [['base.png', 'base_new.png'], ['normal.png', 'normal_new.png'], ['base.png', 'mr_new.png']])
  if (fs.existsSync(path.join(W, from))) fs.copyFileSync(path.join(W, from), path.join(W, to));
if (run('tex.mjs')) valid(path.join(W, 'nude.glb'));
// reweight2: the body's own weights back in, every triangle kept
if (fs.existsSync(path.join(W, 'nude.glb'))) {
  const doc = await new NodeIO().registerExtensions(ALL_EXTENSIONS).read(path.join(W, 'nude.glb'));
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const w = prim.getAttribute('WEIGHTS_0').getArray(), j = prim.getAttribute('JOINTS_0').getArray(), t = prim.getIndices().getCount() / 3;
  npy(path.join(W, 'W_new.npy'), Float32Array.from(w), '<f4', `${w.length / 4}, 4`);
  npy(path.join(W, 'J_new.npy'), Uint8Array.from(j), '|u1', `${j.length / 4}, 4`);
  npy(path.join(W, 'keep_tris.npy'), new Uint8Array(t).fill(1), '|u1', `${t},`);
  if (run('reweight2.mjs')) valid(path.join(W, 'nude_rw.glb'));
}
if (run('automap.mjs', path.join(W, 'fixed.glb'), path.join(W, 'automap_out.glb'))) valid(path.join(W, 'automap_out.glb'));
if (anims.length && run('packanims.mjs', path.join(W, 'pack.glb'), ...anims.map((a, i) => `clip${i}=${a}`))) valid(path.join(W, 'pack.glb'));

console.log(`\n${failed ? failed + ' failed' : 'all passed'}`);
if (!failed) fs.rmSync(W, { recursive: true, force: true });
process.exit(failed ? 1 : 0);
