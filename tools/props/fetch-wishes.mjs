#!/usr/bin/env node
// Bring wished-for props home: download the finished Meshy models made in the Wish Room (lab/wish.html ->
// supabase/functions/wish) that are one of the bar props (tools/props/bar-brief.md), work out the scale
// that brings each to its real size, and bake them into assets/props/ with bake.mjs.
//
//   node tools/props/fetch-wishes.mjs            list what's there and print the bake commands
//   node tools/props/fetch-wishes.mjs --bake     also run them (needs the gltf-transform toolchain in tools/lab-fit)
//
// The newest finished wish per prop id wins (wish one again to replace it). Models land in
// tools/props/wished/<id>.glb (git-ignored). Add the baked ids to assets/props/props.json afterwards; the
// command prints the entries to paste. No dependencies: it reads the GLB's bounds itself.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(dirname(new URL(import.meta.url).pathname), '../..');
const URL_ = 'https://qyphdwcjzhgobsfpeonh.supabase.co/functions/v1/wish';
const ANON = (readFileSync(resolve(ROOT, 'lab/wish-meshy.mjs'), 'utf8').match(/const ANON = '([^']+)'/) || [])[1];
const H = { Authorization: `Bearer ${ANON}`, apikey: ANON };
const BAKE = process.argv.includes('--bake');

// the model's size as exported: the bounds of every POSITION accessor under the scene's node transforms
// (Meshy exports one mesh, usually without transforms; scale nodes are honoured, rotations are not)
function glbSize(buf) {
  const jl = buf.readUInt32LE(12), j = JSON.parse(buf.subarray(20, 20 + jl).toString());
  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  const walk = (ni, s) => { const n = j.nodes[ni], sc = n.scale || [1, 1, 1], t = n.translation || [0, 0, 0], S = s.map((v, i) => v * sc[i]);
    if (n.mesh != null) for (const p of j.meshes[n.mesh].primitives) { const a = j.accessors[p.attributes.POSITION]; if (!a.min) continue; for (let i = 0; i < 3; i++) { mn[i] = Math.min(mn[i], a.min[i] * S[i] + t[i]); mx[i] = Math.max(mx[i], a.max[i] * S[i] + t[i]); } }
    for (const c of n.children || []) walk(c, S); };
  for (const r of j.scenes[j.scene || 0].nodes) walk(r, [1, 1, 1]);
  return mx.map((v, i) => v - mn[i]);
}

const { wishes = [] } = await (await fetch(`${URL_}?list=1&limit=100`, { headers: H })).json();
const latest = new Map();
for (const w of wishes) if (w.status === 'done' && w.prop_id && w.glb_url && !latest.has(w.prop_id)) latest.set(w.prop_id, w);
if (!latest.size) { console.log('No finished bar-prop wishes yet. Wish one in lab/wish.html (Meshy connected), then run this again.'); process.exit(0); }
mkdirSync(resolve(ROOT, 'tools/props/wished'), { recursive: true });
const entries = [];
for (const [id, w] of latest) {
  const file = resolve(ROOT, `tools/props/wished/${id}.glb`);
  const buf = Buffer.from(await (await fetch(w.glb_url)).arrayBuffer()); writeFileSync(file, buf);
  const got = glbSize(buf), want = (w.size_cm || []).map(v => v / 100);
  // one uniform scale (the median of the three axis ratios) keeps the model's proportions; the README's
  // per-axis option is there for a prop Meshy got badly wrong
  const ratios = want.length === 3 ? want.map((v, i) => v / Math.max(got[i], 1e-6)).sort((a, b) => a - b) : [1, 1, 1];
  const s = +ratios[1].toFixed(4);
  const result = got.map(v => +(v * s).toFixed(2));
  console.log(`${id}: exported ${got.map(v => v.toFixed(3)).join(' x ')} -> scale ${s} -> ${result.join(' x ')} m (wanted ${want.join(' x ')})${w.test ? ' [test model]' : ''}`);
  const cmd = ['../props/bake.mjs', file, id, String(s), resolve(ROOT, `assets/props/${id}`)];
  console.log(`  (cd tools/lab-fit && node ${cmd.join(' ')})`);
  if (BAKE) execFileSync('node', cmd, { cwd: resolve(ROOT, 'tools/lab-fit'), stdio: 'inherit' });
  entries.push({ id, size: result, bakeScale: [s, s, s], desktop: `${id}/desktop.glb`, mobile: `${id}/mobile.glb`, source: `Meshy API via the Wish Room, ${w.created_at.slice(0, 10)}` });
}
console.log('\nprops.json entries (check the sizes against the bake output, then add them):');
for (const e of entries) console.log(JSON.stringify(e) + ',');
