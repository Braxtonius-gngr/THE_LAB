#!/usr/bin/env node
// Does a plain model come out as a working lab character? Run: node tools/character/test.mjs (no installs)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as C from '../../lab/character.mjs';
import * as M from '../../lab/match.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..'), buf = u8 => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.length);
const file = id => M.readGlb(buf(readFileSync(`${ROOT}/assets/bodies/${id}/mobile.glb`))), T = C.templateOf(file('adult-base-01'));
let failed = 0; const check = (label, ok, note = '') => { if (!ok) failed++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${note ? '  ' + note : ''}`); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), flat = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), throws = f => { try { f(); return ''; } catch (e) { return e.message; } };

// ---------- bending ----------
const R = (ax, d) => { const a = d * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); return ax === 'x' ? [1, 0, 0, 0, c, s, 0, -s, c] : ax === 'y' ? [c, 0, -s, 0, 1, 0, s, 0, c] : [c, s, 0, -s, c, 0, 0, 0, 1]; };
const rot = (m, v) => [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]], mul = (a, b) => [0, 3, 6].flatMap(c => rot(a, [b[c], b[c + 1], b[c + 2]]));
const POSES = {
  squat: { LeftUpLeg: R('x', -95), RightUpLeg: R('x', -95), LeftLeg: R('x', 110), RightLeg: R('x', 110), LeftArm: R('x', -70), RightArm: R('x', -70) },
  reach: { LeftArm: R('z', 95), RightArm: R('z', -95) }, curl: { LeftForeArm: R('x', -110), RightForeArm: R('x', -110), Spine01: R('y', 25), Head: R('y', 40) },
  stride: { LeftUpLeg: R('x', -45), RightUpLeg: R('x', 30), RightLeg: R('x', 50), LeftArm: R('x', 40), RightArm: R('x', -40) },
};
// how much the worst thousandth of the edges stretch, in mm on a 1.7 m body, over all four poses
function stretch(g) {
  let lo = 1e9, hi = -1e9, worst = 0; for (let i = 1; i < g.pos.length; i += 3) { lo = Math.min(lo, g.pos[i]); hi = Math.max(hi, g.pos[i]); }
  for (const P of Object.values(POSES)) {
    const Q = {}, J = {}, go = n => {
      if (Q[n]) return; const u = g.up[n];
      if (g.names.includes(u)) { go(u); J[n] = rot(Q[u], g.joints[n].map((x, i) => x - g.joints[u][i])).map((x, i) => x + J[u][i]); Q[n] = P[n] ? mul(Q[u], P[n]) : Q[u]; } else { J[n] = g.joints[n]; Q[n] = P[n] || R('x', 0); }
    }; g.names.forEach(go);
    const p = new Float64Array(g.pos.length), e = [], at = (A, i) => [A[i * 3], A[i * 3 + 1], A[i * 3 + 2]];
    for (let i = 0; i < p.length / 3; i++) for (let c = 0; c < 4; c++) { const w = g.amt[i * 4 + c]; if (!w) continue; const b = g.names[g.who[i * 4 + c]], v = rot(Q[b], at(g.pos, i).map((x, k) => x - g.joints[b][k])); for (let k = 0; k < 3; k++) p[i * 3 + k] += w * (v[k] + J[b][k]); }
    for (let t = 0; t < g.tri.length; t += 3) for (let c = 0; c < 3; c++) { const a = g.tri[t + c], b = g.tri[t + (c + 1) % 3]; e.push(dist(at(p, a), at(p, b)) - dist(at(g.pos, a), at(g.pos, b))); }
    e.sort((a, b) => b - a); worst = Math.max(worst, e[Math.floor(e.length * .001)] * 1700 / (hi - lo));
  }
  return worst;
}
// the known joints of a lab body in the frame stand() puts it in
function truth(g, height) {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], g.pos[i]); hi[i % 3] = Math.max(hi[i % 3], g.pos[i]); }
  const s = height / (hi[1] - lo[1]), o = [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2]; return Object.fromEntries(C.POINTS.map(n => [n, g.joints[n].map((x, i) => (x - o[i]) * s)]));
}

// ---------- a mannequin with its arms straight out ----------
{
  const src = C.mannequin(), m = C.stand(src, { height: 1.78 }), q = C.guess(C.outline(m)), known = truth({ pos: src.pos, joints: src.known }, 1.78), off = C.POINTS.map(n => flat(q.points[n], known[n]) * 100);
  check('mannequin: joints found by themselves within 6 cm', Math.max(...off) < 6 && !q.assumed.length, `worst ${Math.max(...off).toFixed(1)} cm`);
  const glb = C.writeGlb(src, C.rig(T, m, q.points), { name: 'Test dummy' }), g = M.readGlb(buf(glb)), way = (J, a, b) => { const d = J[b].map((x, i) => x - J[a][i]), l = Math.hypot(...d); return d.map(x => x / l); };
  check('mannequin: stands the way Marco stands', ['LeftArm:LeftForeArm', 'RightForeArm:RightHand', 'LeftUpLeg:LeftLeg', 'RightLeg:RightFoot'].every(k => dist(way(g.joints, ...k.split(':')), way(T.J, ...k.split(':'))) < 1e-3));
  check('mannequin: keeps its own limb lengths', ['LeftArm:LeftForeArm', 'LeftForeArm:LeftHand', 'RightUpLeg:RightLeg', 'RightLeg:RightFoot'].every(k => { const [a, b] = k.split(':'); return Math.abs(dist(g.joints[a], g.joints[b]) - dist(q.points[a], q.points[b])) < 1e-3; }));
  check('mannequin: bends without tearing', stretch(g) < 30, `${stretch(g).toFixed(1)} mm`);
  let sum = 0, bad = 0; for (let i = 0; i < g.amt.length; i += 4) { sum = g.amt[i] + g.amt[i + 1] + g.amt[i + 2] + g.amt[i + 3]; if (Math.abs(sum - 1) > 1e-3) bad++; } check('every point is held by bones, fully', bad === 0, `${bad} wrong`);
  check('has every bone the moves and the Match page use', !throws(() => M.bodyOf(g, 'x')) && T.names.every(n => g.world[n]));
  const n = C.about(glb), r = C.rename(glb, 'Zoë & Co'); check('the file says who it is, and can be renamed', n.name === 'Test dummy' && n.id === 'test-dummy' && C.about(r).name === 'Zoë & Co' && C.about(r).id === 'zoe-co' && M.readGlb(buf(r)).pos.length === g.pos.length, JSON.stringify(C.about(r)));
  check('a lab body is not mistaken for a saved character', C.about(buf(readFileSync(`${ROOT}/assets/bodies/dante/mobile.glb`))) === null);

  // lying on its back and turned away: two presses put it right
  const lie = { ...src, pos: Float64Array.from(src.pos, (_, i) => i % 3 === 0 ? src.pos[i] : i % 3 === 1 ? -src.pos[i + 1] : src.pos[i - 1]) }, up = C.stand(lie, { height: 1.78, tip: 3 }), up2 = C.stand(lie, { height: 1.78, tip: 1 });
  check('a model lying down can be stood up', [up, up2].some(x => x.pos.every((v, i) => Math.abs(v - m.pos[i]) < 1e-6)));
  const obj = M.readObj([...Array(src.pos.length / 3).keys()].map(i => `v ${src.pos.slice(i * 3, i * 3 + 3).join(' ')}`).join('\n') + '\n' + [...Array(src.tri.length / 3).keys()].map(i => `f ${Array.from(src.tri.slice(i * 3, i * 3 + 3), v => v + 1).join(' ')}`).join('\n'));
  check('an OBJ works too', M.readGlb(buf(C.writeGlb(obj, C.rig(T, C.stand(obj, { height: 1.78 }), q.points), { name: 'o' }))).pos.length === g.pos.length);
  check('dots on top of each other are refused', /on top of each other/.test(throws(() => C.rig(T, m, { ...q.points, LeftHand: q.points.LeftForeArm }))), throws(() => C.rig(T, m, { ...q.points, LeftHand: q.points.LeftForeArm })));

  // adding one to the lab for good
  const dir = mkdtempSync(`${tmpdir()}/lab-`); try {
    const before = readFileSync(`${ROOT}/assets/bodies/bodies.json`, 'utf8'); writeFileSync(`${dir}/bodies.json`, before); writeFileSync(`${dir}/x.glb`, glb);
    const add = (...a) => { try { execFileSync(process.execPath, [`${ROOT}/tools/character/add.mjs`, ...a], { env: { ...process.env, LAB_BODIES: dir }, stdio: 'pipe' }); return 0; } catch (e) { return e.status; } };
    const one = add(`${dir}/x.glb`), after = readFileSync(`${dir}/bodies.json`, 'utf8'), L = JSON.parse(after), two = add(`${dir}/x.glb`), three = add(`${ROOT}/assets/bodies/dante/mobile.glb`);
    check('add.mjs lists it, leaves the rest alone, refuses repeats and other files', one === 0 && L.at(-1).id === 'test-dummy' && after.startsWith(before.trimEnd().replace(/\s*\]$/, '')) && two === 1 && three === 1, `${one} ${two} ${three}`);
  } finally { rmSync(dir, { recursive: true }); }
}

// ---------- a model that already has a skeleton, clothes, a face ----------
{
  // the many names bones go by
  const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'], cap = x => x[0].toUpperCase() + x.slice(1), chain = (...a) => a.map((n, i) => [n, i ? a[i - 1] : null]);
  const kinds = {
    Mixamo: [...chain(...['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head'].map(n => `mixamorig:${n}`)), ...['Left', 'Right'].flatMap(s => { const m = n => `mixamorig:${s}${n}`; return [[m('Shoulder'), 'mixamorig:Spine2'], [m('Arm'), m('Shoulder')], [m('ForeArm'), m('Arm')], [m('Hand'), m('ForeArm')], [m('UpLeg'), 'mixamorig:Hips'], [m('Leg'), m('UpLeg')], [m('Foot'), m('Leg')], [m('ToeBase'), m('Foot')], ...FINGERS.map(f => [m(`Hand${cap(f)}1`), m('Hand')])]; })],
    Unreal: [...chain('root', 'pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head'), ...['l', 'r'].flatMap(s => [[`clavicle_${s}`, 'spine_03'], [`upperarm_${s}`, `clavicle_${s}`], [`upperarm_twist_01_${s}`, `upperarm_${s}`], [`lowerarm_${s}`, `upperarm_${s}`], [`hand_${s}`, `lowerarm_${s}`], [`thigh_${s}`, 'pelvis'], [`calf_${s}`, `thigh_${s}`], [`foot_${s}`, `calf_${s}`], [`ball_${s}`, `foot_${s}`], ...FINGERS.map(f => [`${f}_01_${s}`, `hand_${s}`])])],
    Blender: [...chain('hips', 'spine', 'chest', 'neck', 'head'), ...['L', 'R'].flatMap(s => [[`shoulder.${s}`, 'chest'], [`upper_arm.${s}`, `shoulder.${s}`], [`forearm.${s}`, `upper_arm.${s}`], [`hand.${s}`, `forearm.${s}`], [`thigh.${s}`, 'hips'], [`shin.${s}`, `thigh.${s}`], [`foot.${s}`, `shin.${s}`], [`toe.${s}`, `foot.${s}`], ...FINGERS.map(f => [`${f}.01.${s}`, `hand.${s}`])])],
    VRM: [...chain('J_Bip_C_Hips', 'J_Bip_C_Spine', 'J_Bip_C_Chest', 'J_Bip_C_UpperChest', 'J_Bip_C_Neck', 'J_Bip_C_Head'), ...['L', 'R'].flatMap(s => { const m = n => `J_Bip_${s}_${n}`; return [[m('Shoulder'), 'J_Bip_C_UpperChest'], [m('UpperArm'), m('Shoulder')], [m('LowerArm'), m('UpperArm')], [m('Hand'), m('LowerArm')], [m('UpperLeg'), 'J_Bip_C_Hips'], [m('LowerLeg'), m('UpperLeg')], [m('Foot'), m('LowerLeg')], [m('ToeBase'), m('Foot')], ...['Thumb', 'Index', 'Middle', 'Ring', 'Little'].map(f => [m(f + '1'), m('Hand')])]; })],
  };
  for (const [kind, list] of Object.entries(kinds)) {
    const names = list.map(x => x[0]), got = C.labNames(names, list.map(x => x[1] === null ? -1 : names.indexOf(x[1]))), need = ['Hips', 'neck', 'Head', 'Spine', ...['Left', 'Right'].flatMap(s => ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'ToeBase', 'HandThumb1', 'HandIndex1', 'HandMiddle1', 'HandRing1', 'HandPinky1'].map(n => s + n))], gone = need.filter(n => !got.includes(n));
    const crossed = names.filter((n, i) => got[i] && /^(Left|Right)/.test(got[i]) && /^R/.test(got[i]) !== /Right|_r$|\.R$|_R_/.test(n));
    check(`${kind} bone names are understood`, !gone.length && !crossed.length, [...gone, ...crossed].join(' '));
  }
  check('a skeleton that is not a person is left alone', C.labNames(['root', 'tail1', 'tail2'], [-1, 0, 1]).every(x => x === null));

  // Adrian's own rig has fingers. Give his bones Mixamo's names, lay him down and make him 100 times too big.
  const edit = (u8, act) => { const v = new DataView(buf(u8)), n = v.getUint32(12, true), g = JSON.parse(new TextDecoder().decode(u8.subarray(20, 20 + n))), extra = act(g, u8.length - 28 - n) || new Uint8Array(0); g.buffers[0].byteLength = u8.length - 28 - n + extra.length; const t = Buffer.from(JSON.stringify(g)), j = Buffer.concat([t, Buffer.alloc((4 - t.length % 4) % 4, 32)]), h = Buffer.alloc(20), b = Buffer.alloc(8), body = Buffer.concat([u8.subarray(28 + n), extra]); [0x46546c67, 2, 28 + j.length + body.length, j.length, 0x4e4f534a].forEach((x, i) => h.writeUInt32LE(x, i * 4)); b.writeUInt32LE(body.length, 0); b.writeUInt32LE(0x004e4942, 4); return new Uint8Array(Buffer.concat([h, j, b, body])); };
  const bytes = f => new Uint8Array(readFileSync(`${ROOT}/assets/bodies/${f}.glb`)), S2 = { Spine02: 'Spine', Spine01: 'Spine1', Spine: 'Spine2', neck: 'Neck' };
  const lying = edit(bytes('adult-base-02/mobile'), g => { for (const i of g.skins[0].joints) g.nodes[i].name = `mixamorig:${S2[g.nodes[i].name] || g.nodes[i].name}`; g.nodes.push({ name: 'World', rotation: [-Math.SQRT1_2, 0, 0, Math.SQRT1_2], scale: [100, 100, 100], children: g.scenes[g.scene || 0].nodes }); g.scenes[g.scene || 0].nodes = [g.nodes.length - 1]; });
  const plain = file('adult-base-02'), a = M.readGlb(buf(lying), { all: true }), S = C.ownSkeleton(a); check('a model with a skeleton is recognised, fingers too (his rig has four a hand)', !!S && S.fingers === 8, S ? `${S.fingers} fingers` : 'not found');
  const m = C.stand(a, { height: 1.7, ...C.upright(S) }), glb = C.writeGlb(a, C.rigOwn(T, m, S), { name: 'own' }), g = M.readGlb(buf(glb), { all: true }), way = (J, p, q) => { const d = J[q].map((x, i) => x - J[p][i]), l = Math.hypot(...d); return d.map(x => x / l); };
  const PAIRS = [['LeftArm', 'LeftForeArm'], ['RightForeArm', 'RightHand'], ['LeftUpLeg', 'LeftLeg'], ['RightLeg', 'RightFoot']];
  check('own skeleton: stands up by itself, the way Marco stands', PAIRS.every(([p, q]) => dist(way(g.joints, p, q), way(T.J, p, q)) < 1e-3));
  const h = J => { let lo = 1e9, hi = -1e9; for (let i = 1; i < J.length; i += 3) { lo = Math.min(lo, J[i]); hi = Math.max(hi, J[i]); } return hi - lo; }, k = 1.7 / h(plain.pos);
  check('own skeleton: every bone kept, limbs the same length', g.names.length === a.names.length && PAIRS.every(([p, q]) => Math.abs(dist(g.joints[p], g.joints[q]) - k * dist(plain.joints[p], plain.joints[q])) < 1e-3), `${g.names.length} of ${a.names.length} bones`);
  const tips = g.names.map((n, i) => [n, i]).filter(([n]) => /Hand(Thumb|Index|Middle|Ring|Pinky)[12]$/.test(n)), skins = x => tips.filter(([n]) => { const i = x.names.indexOf(n); return x.who.some((w, c) => w === i && x.amt[c] > .5); }).length, held = skins(g); check('own skeleton: fingers still hold their own skin', tips.length === 16 && held === skins(plain), `${held}, before ${skins(plain)}`);
  const s = stretch(g), was = stretch(plain); check('own skeleton: bends as cleanly as it did', s < was * 1.1, `${s.toFixed(1)} mm, before ${was.toFixed(1)} mm`);

  // a part that did not take: every hand point tied to a foot
  {
    const good = C.rigBest(T, m, S); check('parts: a sound model keeps all its own rigging', !good.lab.length && !good.swapped.length, C.PARTS.map(p => `${p} ${good.strain[p].toFixed(0)}`).join(', '));
    const foot = a.names.findIndex(n => /LeftFoot$/.test(n)), who = Uint16Array.from(a.who); good.c.part.forEach((p, i) => { if (C.PARTS[p] === 'Hands') for (let c = 0; c < 4; c++) who[i * 4 + c] = foot; });
    const hurt = { ...a, who }, hm = C.stand(hurt, { height: 1.7, ...C.upright(S) }), raw = C.strain(C.rigOwn(T, hm, S), hm), fixed = C.rigBest(T, hm, S);
    check('parts: broken hands are noticed and swapped, nothing else is', raw.Hands > C.TOO_FAR && fixed.swapped.join() === 'Hands' && C.PARTS.every(p => fixed.strain[p] < C.TOO_FAR), `${raw.Hands.toFixed(0)} mm, then ${fixed.strain.Hands.toFixed(0)}; swapped ${fixed.swapped}`);
    const asked = C.rigBest(T, hm, S, { Hands: false }); check('parts: what the owner picks is not overruled', !asked.lab.includes('Hands'));
    const legs = C.rigBest(T, m, S, { Legs: true }).c; let same = true; good.c.part.forEach((p, i) => { if (['Head', 'Hands', 'Arms'].includes(C.PARTS[p])) for (let c = 0; c < 4; c++) if (Math.abs(legs.amt[i * 4 + c] - good.c.amt[i * 4 + c]) > 1e-6) same = false; }); check('parts: swapping the legs leaves head, arms and hands alone', legs && same);
    const noted = C.about(C.rename(glb, 'n', { off: { face: true, pieces: ['Coat'] } })); check('parts: what is switched off is remembered in the file', noted.off.face && noted.off.pieces[0] === 'Coat' && C.about(C.rename(C.rename(glb, 'n', { off: { face: true, pieces: [] } }), 'm')).off.face);
  }

  // the usual download: a skeleton saved with the arms straight out
  {
    const src = C.mannequin(), up = C.stand(src, { height: 1.78 }), K = truth({ pos: src.pos, joints: src.known }, 1.78), c = C.rig(T, up, K), mid = (a, b, t) => a.map((x, i) => x + (b[i] - x) * t), hips = mid(K.LeftUpLeg, K.RightUpLeg, .5), at = {};
    for (const b of c.bones) { const n = b.name, s = /^(Left|Right)/.exec(n)?.[0], sp = ['Spine02', 'Spine01', 'Spine'].indexOf(n); at[n] = K[n] || (n === 'Hips' ? hips : sp >= 0 ? mid(hips, K.neck, (sp + 1) / 4) : n === 'Head' ? mid(hips, K.neck, 1.15) : n === s + 'Shoulder' ? mid(K.neck, K[s + 'Arm'], .3) : at[b.up].map((x, i) => x + (i === 1 ? .02 : 0))); }
    const tee = M.readGlb(buf(C.writeGlb(src, { ...c, pos: up.pos, bones: c.bones.map(b => ({ name: b.name, up: b.up, at: at[b.name], turn: [1, 0, 0, 0, 1, 0, 0, 0, 1] })) }, { name: 't' })), { all: true }), s = C.ownSkeleton(tee), got = M.readGlb(buf(C.writeGlb(tee, C.rigOwn(T, C.stand(tee, { height: 1.78, ...C.upright(s) }), s), { name: 't' })));
    check('own skeleton, arms straight out: ends up standing like Marco', Math.abs(way(tee.joints, 'LeftArm', 'LeftForeArm')[0]) > .95 && PAIRS.every(([p, q]) => dist(way(got.joints, p, q), way(T.J, p, q)) < 1e-3), `${stretch(got).toFixed(1)} mm`);
    check('own skeleton, arms straight out: bends without tearing', stretch(got) < 30);
  }

  // Marco's face file (its bones are in centimetres), plus loose glasses hanging from his head and a coat with no bones at all
  const dressed = edit(bytes('adult-base-01/mobile-face'), (g, size) => {
    const src = M.readGlb(buf(bytes('adult-base-01/mobile-face'))), H = src.joints.Head, box = new Float32Array([0, 0, 0, .001, 0, 0, 0, .001, 0]), coat = new Float32Array(src.pos.length); for (let i = 0; i < coat.length; i++) coat[i] = src.pos[i]; const raw = new Uint8Array(box.byteLength + coat.byteLength + src.tri.byteLength); raw.set(new Uint8Array(box.buffer)); raw.set(new Uint8Array(coat.buffer), 36); raw.set(new Uint8Array(src.tri.buffer, src.tri.byteOffset, src.tri.byteLength), 36 + coat.byteLength);
    const bv = g.bufferViews.push({ buffer: 0, byteOffset: size, byteLength: 36 }, { buffer: 0, byteOffset: size + 36, byteLength: coat.byteLength }, { buffer: 0, byteOffset: size + 36 + coat.byteLength, byteLength: src.tri.byteLength }) - 3, ac = g.accessors.push({ bufferView: bv, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: bv + 1, componentType: 5126, count: coat.length / 3, type: 'VEC3' }, { bufferView: bv + 2, componentType: 5125, count: src.tri.length, type: 'SCALAR' }) - 3;
    const ms = g.meshes.push({ primitives: [{ attributes: { POSITION: ac } }] }, { primitives: [{ attributes: { POSITION: ac + 1 }, indices: ac + 2 }] }) - 2, nd = g.nodes.push({ name: 'Glasses', mesh: ms }, { name: 'Coat', mesh: ms + 1 }) - 2, head = g.nodes.findIndex(n => n.name === 'Head'); (g.nodes[head].children ||= []).push(nd); g.scenes[g.scene || 0].nodes.push(nd + 1); return raw;
  });
  if (process.env.KEEP) { writeFileSync(`${process.env.KEEP}/dressed.glb`, dressed); writeFileSync(`${process.env.KEEP}/lying.glb`, lying); }
  const d = M.readGlb(buf(dressed), { all: true }), D = C.ownSkeleton(d), dm = C.stand(d, { height: 1.8, ...C.upright(D) }), out = C.writeGlb(d, C.rigOwn(T, dm, D), { name: 'dressed' }), e = M.readGlb(buf(out), { all: true }), part = n => e.parts.find(p => p.name === n);
  check('clothes: every piece stays a piece of its own, by name', e.parts.length === d.parts.length && !!part('Coat') && !!part('Glasses'), e.parts.map(p => p.name).join(', '));
  const G = part('Glasses'), hd = e.names.indexOf('Head'); check('clothes: glasses hang from the head', [0, 1, 2].every(i => e.who[(G.base + i) * 4] === hd && e.amt[(G.base + i) * 4] === 1));
  const co = part('Coat'); let odd = 0; for (let i = co.base; i < co.base + co.count; i++) if (Math.abs(e.amt[i * 4] + e.amt[i * 4 + 1] + e.amt[i * 4 + 2] + e.amt[i * 4 + 3] - 1) > 1e-3) odd++;
  const arm = ['LeftForeArm', 'RightForeArm', 'LeftLeg', 'RightLeg'].every(n => { const b = e.names.indexOf(n); for (let i = co.base * 4; i < (co.base + co.count) * 4; i++) if (e.who[i] === b && e.amt[i] > .5) return true; return false; }); check('clothes: a coat with no bones gets the body\'s, sleeves and all', !odd && arm, `${odd} loose points`);
  const f0 = d.parts.find(p => p.morph.length), f1 = e.parts.find(p => p.morph.length), sc = dm.height / h(d.pos); let off = 0, big = 0; f0.morph.forEach((x, i) => x.by.forEach((v, j) => { off = Math.max(off, Math.abs(f1.morph[i].by[j] - v * sc)); big = Math.max(big, Math.abs(v * sc)); }));
  check('face: every shape is kept, by name, and moves the same', f1.morph.length === f0.morph.length && f0.morph.every((x, i) => x.name === f1.morph[i].name) && big > .003 && off < big * .05, `${f1.morph.length} shapes, off by ${(off * 1000).toFixed(2)} mm of ${(big * 1000).toFixed(0)}`);
  const again = M.readGlb(buf(C.rename(out, 'b')), { all: true }); check('face: still there after renaming', again.parts.find(p => p.morph.length)?.morph.length === f0.morph.length);
  const mt = C.writeGlb(e, C.fromMatch(e, M.bodyOf(e, 'x'), M.neutral()), { name: 'c' }), mm = M.readGlb(buf(mt), { all: true }); check('match: pieces and face survive a save from the Match page', mm.parts.length === e.parts.length && mm.parts.find(p => p.morph.length)?.morph.length === f0.morph.length);
  // the same model without using its bones: pieces and face shapes must survive that road too
  const r = C.rig(T, dm, C.ownPoints(D, dm)), z = M.readGlb(buf(C.writeGlb(d, r, { name: 'n' })), { all: true }); check('dots instead of its own bones keeps pieces and face too', z.parts.length === d.parts.length && z.parts.find(p => p.morph.length)?.morph.length === f0.morph.length);
}

// ---------- the lab's own bodies, with their skeletons taken away ----------
// Tariq's elbow bones sit by his wrists, so his own joints are no answer key. Tommy's hands touch his thighs.
for (const id of ['dante', 'adult-base-02', 'cole', 'rodin', 'tommy']) {
  const g = file(id), m = C.stand(g, { height: 1.7 }), q = C.guess(C.outline(m)), real = truth(g, 1.7), off = C.POINTS.map(n => flat(q.points[n], real[n]) * 100), worst = Math.max(...off), mean = off.reduce((a, b) => a + b) / off.length;
  if (id === 'tommy') check('tommy: says it is not sure about the arms', q.assumed.includes('arms'), `worst ${worst.toFixed(1)} cm`);
  else check(`${id}: joints found by themselves within 6 cm`, worst < 6 && !q.assumed.length, `average ${mean.toFixed(1)}, worst ${worst.toFixed(1)} cm`);
  const own = stretch(g), now = M.readGlb(buf(C.writeGlb(g, C.rig(T, m, id === 'tommy' ? real : q.points), { name: id }))), s = stretch(now);
  check(`${id}: bends about as cleanly as on his own skeleton`, s < own * 1.25, `${s.toFixed(1)} mm, his own ${own.toFixed(1)} mm`);
}

// ---------- a body changed on the Match page ----------
{
  const g = file('cole'), b = M.bodyOf(g, 'cole'), same = M.readGlb(buf(C.writeGlb(g, C.fromMatch(g, b, M.neutral()), { name: 'c' })));
  const lift = same.pos[1] - g.pos[1]; let far = 0; for (let i = 0; i < g.pos.length; i++) far = Math.max(far, Math.abs(same.pos[i] - g.pos[i] - (i % 3 === 1 ? lift : 0)));
  check('match: nothing changed gives the same body back', far < 1e-5 && g.names.every(n => dist(same.joints[n], [g.joints[n][0], g.joints[n][1] + lift, g.joints[n][2]]) < 1e-5), `${(far * 1000).toFixed(3)} mm`);
  const d = M.bodyOf(file('dante'), 'dante'); let k = M.neutral(); for (const p of ['torso', 'leg', 'arm', 'hand']) k = M.fit(b, k, p, M.readBody(d, p)).controls;
  const want = M.reshape(b, k), glb = C.writeGlb(g, C.fromMatch(g, b, k), { name: 'c', source: 'match' }), got = M.readGlb(buf(glb)), up = got.pos[1] - want.pos[1]; far = 0; for (let i = 0; i < want.pos.length; i++) far = Math.max(far, Math.abs(got.pos[i] - want.pos[i] - (i % 3 === 1 ? up : 0)));
  const joint = Math.max(...['Left', 'Right'].flatMap((s, q) => [['Arm', 'arm', 0], ['ForeArm', 'arm', 1], ['Hand', 'arm', 2], ['UpLeg', 'leg', 0], ['Leg', 'leg', 1], ['Foot', 'leg', 2]].map(([n, p, i]) => { const w = want.at[p][q][i]; return dist(got.joints[s + n], [w[0], w[1] + up, w[2]]); }))) * 1000;
  check('match: Cole shaped like Dante saves with that shape', far < 1e-5, `${(far * 1000).toFixed(3)} mm`); check('match: his bones moved with him', joint < 8, `worst joint ${joint.toFixed(1)} mm off`);
  const s = stretch(got), own = stretch(g); check('match: and he still bends cleanly', s < own * 1.25, `${s.toFixed(1)} mm, before ${own.toFixed(1)} mm`);
}
console.log(failed ? `\n${failed} failed` : '\nall passed'); process.exit(failed ? 1 : 0);
