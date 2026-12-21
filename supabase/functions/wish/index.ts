// THE_LAB · wish: the Wish Room's generator. Text in, a textured 3D model out, made by Meshy.
//
// POST { prompt, prop_id?, size_cm? }         -> { id, status }    start a wish (Meshy preview task)
// GET  ?id=<wish id>                            -> { id, status, progress, glb_url?, thumbnail?, error? }
//      each poll moves it along: preview done -> start the refine (texture) task; refine done ->
//      copy the GLB into the public `wishes` bucket (Meshy's own links expire) -> status 'done'
// GET  ?list=1                                  -> the latest wishes, for the page's shelf and the bake script
// GET  ?account=1                               -> { connected, balance? , error? }: is a key set, does Meshy take it,
//      and how many credits are left (Meshy's /openapi/v1/balance; free accounts can't make API keys at all)
// POST { action: 'keep', id, prop_id? }         -> mark a finished wish as one to bake into the props
//
// The key lives in the MESHY_API_KEY secret (Supabase -> Edge Functions -> Secrets); keys are made at
// meshy.ai/developers/keys and need a Pro plan or above. Without one the function says so (412) and the page
// falls back to its built-in models. Meshy's answers about the account (key refused, no API access on the
// plan, out of credits, rate limited) come back to the page in plain words. A textured model costs about 30
// credits (20 for the shape, 10 for the paint). (Meshy's published test-mode key was refused in Dec 2026.)
// A daily cap (WISH_DAILY_CAP, default 20 real wishes a day) keeps a stuck page or a leaked anon key from
// spending the month's credits.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const MESHY = "https://api.meshy.ai/openapi/v2/text-to-3d", BALANCE = "https://api.meshy.ai/openapi/v1/balance";
const CAP = Number(Deno.env.get("WISH_DAILY_CAP") || 20);
const STYLE = "realistic, photoreal PBR materials, game-ready low-poly, single object, neutral studio lighting, no background, no text or logos";
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "GET, POST, OPTIONS" };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });

// what Meshy's status codes mean for the person wishing
function meshyError(status: number, body: string) {
  const said = body.slice(0, 200);
  if (status === 401) return `Meshy refused the API key (401). Check MESHY_API_KEY in the Supabase secrets. ${said}`;
  if (status === 402) return `Meshy says the account is out of credits (402). ${said}`;
  if (status === 403) return `Meshy says this account can't use the API (403) - the plan may not include API access. ${said}`;
  if (status === 429) return `Meshy is rate-limiting (429); wait a minute and wish again. ${said}`;
  return `Meshy answered ${status}: ${said}`;
}
async function meshy(key: string, path: string, init: RequestInit = {}) {
  const r = await fetch(MESHY + path, { ...init, headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", ...(init.headers || {}) } });
  const text = await r.text();
  if (!r.ok) throw Object.assign(new Error(meshyError(r.status, text)), { status: r.status });
  return JSON.parse(text);
}
const KEY = () => Deno.env.get("MESHY_API_KEY") || "";
const publicUrl = (path: string) => db.storage.from("wishes").getPublicUrl(path).data.publicUrl;
const view = (w: Record<string, unknown>) => ({ id: w.id, prompt: w.prompt, prop_id: w.prop_id, size_cm: w.size_cm, status: w.status, progress: w.progress, test: w.test, kept: w.kept, created_at: w.created_at, error: w.error || null, thumbnail: w.thumbnail || null, glb_url: w.glb_path ? publicUrl(String(w.glb_path)) : null });

// move a wish one step along, if Meshy has finished the step it's on
async function advance(w: Record<string, any>) {
  if (w.status === "done" || w.status === "failed") return w;
  const key = KEY();
  const set = async (patch: Record<string, unknown>) => { const { data } = await db.from("wishes").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", w.id).select().single(); return data || { ...w, ...patch }; };
  try {
    if (w.status === "preview") {
      const t = await meshy(key, `/${w.preview_task}`);
      if (t.status === "FAILED" || t.status === "CANCELED") return await set({ status: "failed", error: t.task_error?.message || `the shape ${t.status.toLowerCase()}` });
      if (t.status !== "SUCCEEDED") return await set({ progress: Math.round((t.progress || 0) / 2), thumbnail: t.thumbnail_url || w.thumbnail });
      // the shape is there: paint it (PBR textures)
      const r = await meshy(key, "", { method: "POST", body: JSON.stringify({ mode: "refine", preview_task_id: w.preview_task, enable_pbr: true, ai_model: "latest" }) });
      return await set({ status: "refine", refine_task: r.result, progress: 50, thumbnail: t.thumbnail_url || w.thumbnail });
    }
    if (w.status === "refine") {
      const t = await meshy(key, `/${w.refine_task}`);
      if (t.status === "FAILED" || t.status === "CANCELED") return await set({ status: "failed", error: t.task_error?.message || `the texture ${t.status.toLowerCase()}` });
      if (t.status !== "SUCCEEDED") return await set({ progress: 50 + Math.round((t.progress || 0) / 2), thumbnail: t.thumbnail_url || w.thumbnail });
      // finished: keep our own copy of the GLB (Meshy's download links expire)
      const url = t.model_urls?.glb; if (!url) return await set({ status: "failed", error: "Meshy finished but sent no GLB" });
      const glb = await fetch(url); if (!glb.ok) throw new Error(`could not download the model (${glb.status})`);
      const path = `${w.id}.glb`;
      const up = await db.storage.from("wishes").upload(path, new Uint8Array(await glb.arrayBuffer()), { contentType: "model/gltf-binary", upsert: true });
      if (up.error) throw new Error(`could not store the model: ${up.error.message}`);
      return await set({ status: "done", progress: 100, glb_path: path, thumbnail: t.thumbnail_url || w.thumbnail });
    }
  } catch (e) {
    const err = e as Error & { status?: number };
    // account problems end the wish; anything else (a network blip) leaves it to the next poll
    if (err.status && [400, 401, 402, 403, 404].includes(err.status)) return await set({ status: "failed", error: err.message });
    return { ...w, error: err.message };
  }
  return w;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const u = new URL(req.url);
    if (req.method === "GET") {
      if (u.searchParams.get("list")) {
        const { data } = await db.from("wishes").select("*").order("created_at", { ascending: false }).limit(Math.min(100, Number(u.searchParams.get("limit") || 30)));
        return json({ wishes: (data || []).map(view), connected: !!KEY() });
      }
      if (u.searchParams.get("account")) {
        if (!KEY()) return json({ connected: false, error: "No MESHY_API_KEY in the Supabase secrets yet." });
        const r = await fetch(BALANCE, { headers: { Authorization: `Bearer ${KEY()}` } }); const t = await r.text();
        if (!r.ok) return json({ connected: false, error: meshyError(r.status, t) });
        let balance = null; try { balance = JSON.parse(t).balance ?? null; } catch { /* keep null */ }
        return json({ connected: true, balance });
      }
      const id = u.searchParams.get("id"); if (!id) return json({ error: "id or list required" }, 400);
      const { data: w } = await db.from("wishes").select("*").eq("id", id).maybeSingle();
      if (!w) return json({ error: "no such wish" }, 404);
      return json(view(await advance(w)));
    }
    const b = await req.json().catch(() => ({}));
    if (b.action === "keep") {
      if (!b.id) return json({ error: "id required" }, 400);
      const patch: Record<string, unknown> = { kept: b.kept !== false, updated_at: new Date().toISOString() }; if (b.prop_id) patch.prop_id = String(b.prop_id).slice(0, 60);
      const { data } = await db.from("wishes").update(patch).eq("id", b.id).select().maybeSingle();
      return data ? json(view(data)) : json({ error: "no such wish" }, 404);
    }
    const prompt = String(b.prompt || "").trim().replace(/\s+/g, " ");
    if (!prompt) return json({ error: "nothing wished for" }, 400);
    if (!KEY()) return json({ error: "Meshy isn't connected: there's no MESHY_API_KEY in the Supabase secrets yet (Edge Functions -> Secrets). Keys come from meshy.ai/developers/keys and need a Pro plan or above.", code: "no_key" }, 412);
    {
      const since = new Date(Date.now() - 864e5).toISOString();
      const { count } = await db.from("wishes").select("id", { count: "exact", head: true }).eq("test", false).gte("created_at", since);
      if ((count || 0) >= CAP) return json({ error: `That's ${CAP} wishes in the last day, the daily cap (WISH_DAILY_CAP). Try again tomorrow.` }, 429);
    }
    // the style tail keeps every wish matching the rest of the props (tools/props/bar-brief.md)
    const full = (prompt.toLowerCase().includes("game-ready") ? prompt : `${prompt}, ${STYLE}`).slice(0, 600);
    let task: { result: string };
    try {
      task = await meshy(KEY(), "", { method: "POST", body: JSON.stringify({ mode: "preview", prompt: full, ai_model: "latest", topology: "triangle", target_polycount: 30000, should_remesh: true }) });
    } catch (e) {
      return json({ error: (e as Error).message }, (e as { status?: number }).status === 429 ? 429 : 502);
    }
    const size = Array.isArray(b.size_cm) && b.size_cm.length === 3 && b.size_cm.every((v: unknown) => Number(v) > 0) ? b.size_cm.map(Number) : null;
    const { data: w, error } = await db.from("wishes").insert({ prompt: full, prop_id: b.prop_id ? String(b.prop_id).slice(0, 60) : null, size_cm: size, preview_task: task.result }).select().single();
    if (error) return json({ error: error.message }, 500);
    return json(view(w));
  } catch (e) {
    return json({ error: String((e as Error).message || e) }, 500);
  }
});
