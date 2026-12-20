# World Layer

The agent and world layer: the places, the people in them, and the ways to reach them.

| File | What it is |
|---|---|
| [`apartment.html`](apartment.html) | The scene. `?place=marco` (default) or `?place=dante`: first-person, you walk, talk (typed or by mic), play him a song; the host lives there and the other one comes over at his hours (or `?dante=1` / `?marco=1`). |
| [`text.html`](text.html) | Your phone. `?who=marco` or `?who=dante`: a text thread with him, no 3D. Same mind and memory as the room, so each side remembers the other. He can text first (his off-screen life, below); the page picks it up on open and every minute, merges the thread as he remembers it on open (so phone, tablet and PC show the same conversation), and the bell subscribes the phone to push so it buzzes with the page closed ([`sw.js`](sw.js), [`manifest.webmanifest`](manifest.webmanifest); on an iPhone, from a Home Screen install). |
| [`places.mjs`](places.mjs) | Each place as data: room size, Meshy props by floor point and yaw, standing spots, seats, lights, host, guest hours. |
| [`seats.mjs`](seats.mjs) | Seats from the furniture: every sofa, chair, beanbag, bed and counter in a place's prop list becomes somewhere to sit, lie or lean, from its placement and catalog size. A place's hand-placed `seats` win where they exist. |
| [`props.mjs`](props.mjs) | Loads baked props (`assets/props/<id>/{desktop,mobile}.glb`, see [`tools/props`](../tools/props)). |
| [`mind.mjs`](mind.mjs) | Client for the [`mind`](../supabase/functions/mind) edge function: `send({ text, event, scene })`, [`hear()`](#mindmjs) what another mind said, [`Mind.inbox()`](#mindmjs) for texts he sent first. `channel: 'text'` for the phone. |
| [`reflexes.mjs`](reflexes.mjs) | Local, every frame: idle breathing and weight shifts, gaze, walking (through [`nav.mjs`](nav.mjs)), turning, gestures, sitting, lying, one-off clips, hand-built holds ([`poses.json`](poses.json), tuned on [`lab/pose.html`](../lab/pose.html)). |
| [`nav.mjs`](nav.mjs) | Pathfinding around the furniture. |
| [`garments.mjs`](garments.mjs) | Dresses a body in fitted Meshy garments ([`assets/garments`](../assets/garments)), inner to outer. |
| [`attach-anatomy.mjs`](attach-anatomy.mjs), [`retarget.mjs`](retarget.mjs) | The body engine on a rigged model; animation clips carried onto any rig. |
| [`face.mjs`](face.mjs) | His face: mood on it, blinks, glances, his mouth when he talks. ARKit blendshapes when a body has them; otherwise the skin path (lids, brows, iris on the fused head, from `bodies.json` `face` anchors) plus small head motion. Tuned on [`lab/face.html`](../lab/face.html). |
| [`voice.mjs`](voice.mjs), [`listen.mjs`](listen.mjs) | ElevenLabs voices and ears (browser fallback); the turntable's ear for a song you play. |

## Server-side functions

Server-side functions live in [`supabase/functions`](../supabase/functions):

- [`mind`](../supabase/functions/mind): thinks one turn (recall → Claude → say, actions, mood, memory, relationship)
- [`life`](../supabase/functions/life): lives the hours between visits every 2 h and reflects nightly
- [`voice`](../supabase/functions/voice): speaks (ElevenLabs)
- [`push`](../supabase/functions/push): keeps the phones that want a buzz

Schema in [`db/migrations`](../db/migrations).

---

**Tip**: For a quick overview of how things work together, check out [`world/apartment.html`](apartment.html) — it's the main stage where all these pieces come together!
