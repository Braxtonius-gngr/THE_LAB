#!/usr/bin/env node
// Are the joints found, and does the body then bend, in the poses and builds people really upload?
// Run: node tools/character/joints.mjs (about two minutes, no installs; add a name, such as cole or doll, for one set)
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as C from '../../lab/character.mjs';
import * as S from './shapes.mjs';

const BODIES = ['dante', 'adult-base-02', 'cole', 'rodin'];
const POSES = { 'as he stands': {}, 'arms hanging': S.arms(-22), 'arms half out': S.arms(45), 'arms raised': S.arms(95), 'arms overhead': S.arms(140), 'hands on hips': S.arms(35, 85), 'legs apart': S.legs(18), 'one arm up': { LeftArm: S.turn('z', 100) } };
const DOLLS = { 'arms straight out': {}, 'arms half out': { arm: 45 }, 'arms touching the body': { arm: 4 }, 'arms overhead': { arm: 135 }, 'long hair': { arm: 45, hair: .7 }, 'big head, short legs': { arm: 60, head: 2.2, leg: .55 }, 'broad body': { arm: 45, wide: 1.6 }, 'knee skirt': { arm: 45, skirt: .5 }, 'long dress': { arm: 45, skirt: .9 } };
const set = process.argv[2];
if (!set) {
  // each set in its own process, side by side
  const codes = await Promise.all(['doll', ...BODIES].map(s => new Promise(ok => { let out = ''; const p = spawn(process.execPath, [fileURLToPath(import.meta.url), s]); p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.on('close', c => { process.stdout.write(out); ok(c); }); })));
  const bad = codes.filter(Boolean).length; console.log(bad ? `\n${bad} sets failed` : '\nall passed'); process.exit(bad ? 1 : 0);
}
let failed = 0; const check = (label, ok, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}  ${note}`); };
const T = C.templateOf(S.body('adult-base-01')), own = set === 'doll' ? null : S.body(set);
for (const [name, how] of Object.entries(own ? POSES : DOLLS)) {
  const src = own ? S.posed(own, how) : S.doll(how), m = C.stand(src, { height: 1.78 }), q = C.findJoints(T, m), covered = /skirt|dress/.test(name);
  const cm = n => { const k = m.move(src.known[n]), p = q.points[n]; return Math.hypot(p[0] - k[0], p[1] - k[1]) * 100; }, off = C.POINTS.map(n => [n, cm(n)]).sort((a, b) => b[1] - a[1]), wrong = off.filter(([n, d]) => d >= 10 && !q.unsure.includes(n));
  const s = C.strain(C.rig(T, m, q.points), m), worst = C.PARTS.reduce((a, b) => s[a] > s[b] ? a : b), legs = C.POINTS.filter(n => /Leg|Foot/.test(n));
  check(`${set}, ${name}: every joint within 10 cm, or marked as unsure`, !wrong.length, `worst ${off[0][0]} ${off[0][1].toFixed(0)} cm`);
  check(`${set}, ${name}: ${covered ? 'the hidden legs are marked, the arms are not' : 'nothing is marked for no reason'}`, q.unsure.join() === (covered ? legs.join() : ''), q.unsure.join(' '));
  check(`${set}, ${name}: bends without stretching`, s[worst] < 60, `${worst} ${s[worst].toFixed(0)} mm`);
}
process.exit(failed ? 1 : 0);
