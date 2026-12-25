#!/usr/bin/env node
// Add a downloaded character to the lab for good: node tools/character/add.mjs <file.character.glb> [name]
// It copies the file into assets/bodies/<id>/ and lists it in bodies.json. This repo is public, so
// anything added here can be seen and downloaded by anyone.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { about, idOf, rename } from '../../lab/character.mjs';
import { bodyOf, readGlb } from '../../lab/match.mjs';

const root = process.env.LAB_BODIES || resolve(dirname(fileURLToPath(import.meta.url)), '../../assets/bodies'), [file, given] = process.argv.slice(2);
const stop = t => { console.error(t); process.exit(1); };
if (!file) stop('usage: node tools/character/add.mjs <file.character.glb> [name]');
let glb = new Uint8Array(readFileSync(file)); const note = about(glb);
if (!note) stop('That is not a character file. Make one on lab/character.html and press Download file.');
const name = given || String(note.name), id = idOf(name), text = readFileSync(`${root}/bodies.json`, 'utf8'), list = JSON.parse(text);
if (list.some(b => b.id === id) || existsSync(`${root}/${id}`)) stop(`There is already a body called "${id}". Give this one another name.`);
glb = rename(glb, name); bodyOf(readGlb(glb.buffer), id);   // throws when a bone the lab needs is missing
mkdirSync(`${root}/${id}`); writeFileSync(`${root}/${id}/mobile.glb`, glb);
const entry = { id, name, source: `Made on lab/character.html (${note.source})`, pose: 'A-pose', heightM: note.heightM, rigged: true, notes: 'One file for desktop and phone.', desktop: `${id}/mobile.glb`, mobile: `${id}/mobile.glb` };
// added at the end as text, so nobody else's entry gets reformatted
writeFileSync(`${root}/bodies.json`, text.trimEnd().replace(/\s*\]$/, `,\n${JSON.stringify(entry, null, 2).replace(/^/gm, '  ')}\n]\n`));
console.log(`Added ${name} as assets/bodies/${id}/ (${(glb.length / 1e6).toFixed(1)} MB). It shows on the Bodies page.`);
