// The Wish Room's real generator: a wish goes to Meshy text-to-3D through the `wish` edge function
// (supabase/functions/wish), which shapes it, paints it, and keeps the GLB in Supabase storage. This file
// plugs that into lab/wish.mjs as window.WISH_GENERATOR.
//
// Only new things go to Meshy: a wish the built-in library already knows (donuts, pizza, coffee...) stays
// the free procedural model, so opening the page never spends credits. A bar prop (lab/bar-props.mjs) always
// goes to Meshy, with its id and real size so tools/props/fetch-wishes.mjs can bake it into the catalog.
// A textured model costs about 30 Meshy credits and takes a few minutes.
import { GLTFLoader } from '../assets/vendor/three/three.addons.js';
import { barPropFor } from './bar-props.mjs';

const URL_ = 'https://qyphdwcjzhgobsfpeonh.supabase.co/functions/v1/wish';
const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InF5cGhkd2Nqemhnb2JzZnBlb25oIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTM1OTUxMzksImV4cCI6MjEwOTE3MTEzOX0.amjwhpx3GG4GSenJ2F0KErfAvZXw7636YAltYfhGlWs';
const H = { Authorization: `Bearer ${ANON}`, apikey: ANON, 'Content-Type': 'application/json' };
const wait = ms => new Promise(r => setTimeout(r, ms));

// is Meshy connected (a key set, and Meshy takes it), and how many credits are left
export const meshy = { connected: null, balance: null, error: null };
export async function checkMeshy() {
  try {
    const d = await (await fetch(`${URL_}?account=1`, { headers: H })).json();
    Object.assign(meshy, { connected: !!d.connected, balance: d.balance ?? null, error: d.error || null });
  } catch (e) { Object.assign(meshy, { connected: false, error: `can't reach the wish function: ${e.message}` }); }
  return meshy;
}

// everything finished so far, newest first (lab/match.html offers these as references)
export async function finishedWishes() {
  const r = await fetch(`${URL_}?list=1&limit=100`, { headers: H }), d = await r.json();
  if (!r.ok) throw new Error(d.error || `the wish function answered ${r.status}`);
  return (d.wishes || []).filter(w => w.status === 'done' && w.glb_url && !w.test);
}

const loader = new GLTFLoader();
// raw: the wish as typed; known: the built-in library can make it; progress(text): a line for the status pill
async function generate(raw, { known = false, progress = () => {} } = {}) {
  const prop = barPropFor(raw);
  if (known && !prop) return null;                     // the free built-in model will do
  if (meshy.connected === false) { progress(meshy.error || "Meshy isn't connected"); return null; }
  progress('Asking Meshy… (about 30 credits, a few minutes)');
  const r = await fetch(URL_, { method: 'POST', headers: H, body: JSON.stringify(prop ? { prompt: prop.prompt, prop_id: prop.id, size_cm: prop.size } : { prompt: raw }) });
  const d = await r.json();
  if (!r.ok) { if (d.code === 'no_key') meshy.connected = false; meshy.error = d.error; progress(d.error || `the wish function answered ${r.status}`); throw new Error(d.error || `wish ${r.status}`); }
  // poll until Meshy has shaped and painted it (each poll also moves it along server-side)
  const t0 = Date.now();
  for (let w = d; ; ) {
    if (w.status === 'done' && w.glb_url) {
      progress('Unpacking the model…');
      const g = await loader.loadAsync(w.glb_url);
      g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      g.scene.userData.wish = w;
      return { object: g.scene, wish: w };
    }
    if (w.status === 'failed') { progress(w.error || 'Meshy could not make it'); throw new Error(w.error || 'failed'); }
    const step = w.status === 'refine' ? 'Painting it' : 'Shaping it';
    progress(`${step} with Meshy · ${w.progress || 0}% · ${Math.round((Date.now() - t0) / 1000)} s`);
    if (Date.now() - t0 > 15 * 60e3) throw new Error('Meshy took over 15 minutes; it may still finish - check later');
    await wait(5000);
    try { w = await (await fetch(`${URL_}?id=${d.id}`, { headers: H })).json(); } catch (_) { /* a blip: try again next round */ }
  }
}

window.WISH_GENERATOR = generate;
