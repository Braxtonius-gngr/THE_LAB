// Characters you made, kept in this browser on this device (IndexedDB). Nothing here is sent anywhere.
// To move one to another device, download its file and open it there on lab/character.html.
const open = () => new Promise((ok, no) => {
  const q = indexedDB.open('the-lab-characters', 1);
  q.onupgradeneeded = () => q.result.createObjectStore('characters', { keyPath: 'id' });
  q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error);
});
async function run(mode, act) {
  const db = await open();
  try { return await new Promise((ok, no) => { const t = db.transaction('characters', mode), q = act(t.objectStore('characters')); t.oncomplete = () => ok(q.result); t.onabort = t.onerror = () => no(t.error || q.error); }); }
  finally { db.close(); }
}
// newest first; the model itself comes along as `glb`, an ArrayBuffer
export const listMine = async () => (await run('readonly', s => s.getAll())).sort((a, b) => b.savedAt - a.savedAt);
export const getMine = id => run('readonly', s => s.get(id));
export const removeMine = id => run('readwrite', s => s.delete(id));
// A name that is taken gets a number, so saving never overwrites another character. Returns what was saved.
export async function saveMine({ id, name, source, heightM, glb }) {
  const have = new Set((await listMine()).map(x => x.id)); let n = 1, key = `my-${id}`; while (have.has(key)) key = `my-${id}-${++n}`;
  const c = { id: key, name: n > 1 ? `${name} ${n}` : name, source, heightM, savedAt: Date.now(), glb: glb instanceof ArrayBuffer ? glb : glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength) };
  await run('readwrite', s => s.put(c)); try { await navigator.storage?.persist?.(); } catch { /* the browser may still clear it when space runs out */ }
  return c;
}
export function download(c) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([c.glb], { type: 'model/gltf-binary' })); a.download = `${c.id.replace(/^my-/, '')}.character.glb`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
