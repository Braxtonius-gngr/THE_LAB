// Give a body's face shapes a mesh of their own. Used by transfer.mjs (new files) and fixmesh.mjs
// (files made before this). Works on glTF JSON only: no vertex data is read or moved.

// Add `head` as a new mesh and, beside every node that shows mesh `bodyMesh`, a node that shows the
// head with the same skin and transform (Three.js binds both to one skeleton). The body mesh loses its
// weights and target names when none of its primitives carry shapes any more.
export function splitHead(json, bodyMesh, head) {
  json.meshes.push(head);
  const headMesh = json.meshes.length - 1, body = json.meshes[bodyMesh];
  if (!body.primitives.some(p => p.targets?.length)) {
    delete body.weights;
    if (body.extras) { delete body.extras.targetNames; if (!Object.keys(body.extras).length) delete body.extras; }
  }
  const parent = new Map(); json.nodes.forEach((n, i) => (n.children || []).forEach(c => parent.set(c, i)));
  const users = json.nodes.map((n, i) => n.mesh === bodyMesh ? i : -1).filter(i => i >= 0);
  for (const i of users) {
    const n = json.nodes[i], copy = { name: `${n.name || head.name}_head` };
    for (const k of ['skin', 'matrix', 'translation', 'rotation', 'scale']) if (n[k] != null) copy[k] = JSON.parse(JSON.stringify(n[k]));
    copy.mesh = headMesh;
    json.nodes.push(copy); const ni = json.nodes.length - 1;
    if (parent.has(i)) json.nodes[parent.get(i)].children.push(ni);
    else for (const s of json.scenes || []) if ((s.nodes || []).includes(i)) s.nodes.push(ni);
  }
  return headMesh;
}

// A file made by the old transfer.mjs: one mesh whose primitives carry different numbers of shapes.
// Moves the shaped primitives into a mesh of their own. Returns how many meshes were split.
export function splitShapedPrimitives(json) {
  let split = 0;
  const count = json.meshes.length;
  for (let mi = 0; mi < count; mi++) {
    const m = json.meshes[mi], n = m.primitives.map(p => p.targets?.length || 0);
    if (n.every(x => x === n[0])) continue;
    const shaped = m.primitives.filter(p => p.targets?.length), plain = m.primitives.filter(p => !p.targets?.length);
    const k = shaped[0].targets.length;
    if (shaped.some(p => p.targets.length !== k)) throw new Error(`mesh ${mi} "${m.name}": shaped primitives disagree on the number of shapes`);
    const head = { name: `${m.name || 'body'}_head`, primitives: shaped };
    if (m.weights) head.weights = m.weights.slice(0, k).concat(Array(Math.max(0, k - m.weights.length)).fill(0));
    if (m.extras?.targetNames) head.extras = { targetNames: m.extras.targetNames.slice() };
    m.primitives = plain;
    splitHead(json, mi, head);
    split++;
  }
  return split;
}

// Vertices a sparse accessor leaves out read as 0 (when it has no bufferView), so 0 must sit inside
// its min/max. Returns how many accessors were corrected.
export function fixSparseBounds(json) {
  let fixed = 0;
  for (const a of json.accessors || []) {
    if (!a.sparse || a.bufferView != null || a.sparse.count >= a.count || !a.min || !a.max) continue;
    let changed = false;
    a.min = a.min.map(v => { if (v > 0) { changed = true; return 0; } return v; });
    a.max = a.max.map(v => { if (v < 0) { changed = true; return 0; } return v; });
    if (changed) fixed++;
  }
  return fixed;
}
