# Anatomy Redesign Audit

**Date:** 2026-12-21  
**Branch:** `claude/dazzling-brahmagupta-mb833c`  
**Goal:** Merge two male anatomy designs into one cohesive system

---

## Overview

There are two male anatomy systems:

**A. The engine (on main, source of truth)**  
Bundled in `assets/intro3d/` and `world/`, this is the production system used by Marco and Dante.

**B. The module from last session**  
`world/male-genitalia.mjs` and friends, a standalone system with its own classes and demo page.

---

## Audit Table

| Feature | A (Engine) | B (Module) | Keep | Why |
|---------|-----------|------------|------|-----|
| **Core Anatomy Geometry** | | | | |
| Sac geometry | `buildAnatomy` creates sphere with realistic proportions | Sphere (plain geometry) | **A** | Realistic average measurements from `anatomyCm`, integrated with flesh physics |
| Lobes (testicles) | Two spheres, physics-driven by FleshSim | Two spheres, simpler physics | **A** | FleshSim's gravity hang, lag, swing back, pushed by thighs is more realistic |
| Shaft geometry | Tapered cylinder with realistic taper, engorgement | Tapered cylinder with simple taper | **A** | `engorge()` function adjusts length/girth/sway/bend/lift based on gorge |
| Glans geometry | Sphere with corona ridge (built into figure.mjs) | Sphere + corona torus | **A** | Built into engine, matches body's skin path |
| Envelope (foreskin) | Cone with ring, tether, glide in flesh.mjs | Cone + rim + tether capsule | **A** | Integrated with flesh physics, glide controlled by `sleeve` in FleshSim |
| **Physics System** | | | | |
| Gravity hang | FleshSim: small mass on spring, settles in ~1s | Simple sphere placement | **A** | Realistic spring-mass system with damping |
| Lag & swing | FleshSim: two particles (sac mass, shaft tip) with separate springs | Simple rotation | **A** | Independent lobe physics, shaft tip tracking |
| Thigh collision | FleshSim: capsules hip→knee, pushes aside | Not implemented | **A** | Important for realistic positioning during leg movement |
| Belly collision | FleshSim: capsule from hips to spine | Not implemented | **A** | Prevents anatomy from passing through belly |
| Seat/floor collision | FleshSim: boxes (seats), floor plane | Not implemented | **A** | Realistic settling on surfaces |
| **Arousal & State** | | | | |
| Gorge (engorgement) | `gorge` 0-100, affects length/girth/sway/bend/lift | `state.gorge` 0-100, same effect | **A** | Engine has tuned `engorge()` function with realistic scaling |
| Warmth | `warmth` 0-100, affects tension and physics | `state.warmth` 0-100, same | **A** | Integrated with FleshSim's rest bias and cloth push |
| Arousal | `Pleasure.arousal` 0-1, drives gorge, phases | `Genitalia.state.arousal` 0-1, similar | **A** | Engine has nuanced phase transitions (calm→aroused→building→climaxing→released) |
| **Pleasure Interactions** | | | | |
| Self pleasure | `Pleasure.stroke()` with intensity | `PleasureInteraction` with methods (hand/oral/anal) | **A** (B) | A has built-in, B adds method variety - keep both, B's methods in A |
| Partner pleasure | `Pleasure.touch()` with kind/intensity | `PleasureInteraction` with partner support | **A** (B) | A has touch kinds (hand/face/neck/hip/thigh/chest), B adds partner role |
| Oral interactions | `Pleasure.startAct({mode:'fellatio'})` | `PleasureInteraction` oral mode | **A** | A has full fellatio support with head bob/offset/mouthOpen |
| Anal interactions | `Pleasure.startAct({mode:'anal'})` | `PleasureInteraction` anal mode | **A** | A has anal-specific stroke gain and wetness |
| Location-specific | Not implemented | `PleasureInteraction.location` (shaft/glans/lobes/sac/envelope) | **B** | Adds realism - location affects arousal gain |
| **Penetrative Mechanics** | | | | |
| Vaginal penetration | `Pleasure.startAct({mode:'vaginal'})` | `PenetrativeInteraction` with partner | **A** (B) | A has position/pace support, B adds depth tracking |
| Anal penetration | `Pleasure.startAct({mode:'anal'})` | `PenetrativeInteraction` anal mode | **A** (B) | A has anal-specific settings, B adds depth tracking |
| Oral penetration | `Pleasure.startAct({mode:'fellatio'})` | `PenetrativeInteraction` oral mode | **A** (B) | A has fellatio support, B adds thrust mechanics |
| Thrust mechanics | `Pleasure` thrustOffset/thrustRoll/headBob | `PenetrativeInteraction.thrust()` with depth | **A** (B) | A has oscillator, B adds explicit depth tracking |
| Penetration depth | Not explicit | `PenetrativeInteraction` depth tracking | **B** | B tracks penetration depth separately from thrust - useful for feedback |
| **Orgasm System** | | | | |
| Buildup phase | `Pleasure.phase = 'building'` when arousal ≥0.85 | `OrgasmSystem` explicit buildup phase | **A** (B) | A has simple transition, B adds phases with contractions |
| Peak phase | `Pleasure._orgasm()` climax trigger | `OrgasmSystem` peak phase with contractions | **A** (B) | A has immediate climax, B adds contraction timing |
| Release phase | Ejaculation in `Pleasure._orgasm()` | `OrgasmSystem` release phase with pulses | **A** (B) | A has EjaculateFX, B adds pulse count control |
| Aftermath phase | `Pleasure.phase = 'released'` + refractory | `OrgasmSystem` aftermath phase | **A** | A has refractory period, B adds aftermath transition |
| Contraction timing | Not explicit | `OrgasmSystem` contractions with timing | **B** | B has detailed contraction pattern - add to A |
| Pulse count | Not explicit | `OrgasmSystem` totalPulses parameter | **B** | B allows pulse count control - add to A |
| Ejaculate particles | `EjaculateFX` (ballistic, pulsed, puddles) | `OrgasmSystem.ejaculation` fluid particles | **A** (B) | A's EjaculateFX is more polished, B's similar |
| **Mobile Controls** | | | | |
| Touch pad | Not implemented | `MobileControls` circular pad with knob | **B** | B adds touch-friendly interface - keep as standalone, or integrate into apartment.html |
| Toggle button | Not implemented | `MobileControls` toggle for pleasure | **B** | B adds quick access toggle - good for mobile |
| Auto-follow direction | Not implemented | `MobileControls` auto-follow on touch | **B** | B adds directional control - nice for mobile |
| Responsive design | Not implemented | `MobileControls` CSS adapts to screen | **B** | B has mobile-first design |
| **Geometry & Proportions** | | | | |
| Realistic measurements | `anatomyCm()` returns cm for sac/lobes/shaft/glans/envelope | `getMeasurements()` similar | **A** | A has more detailed measurements (corona, hood, ring, etc.) |
| Proportions | Engine uses realistic averages (shaft 13.5cm, girth 17cm, etc.) | Manual defaults | **A** | A's defaults come from realistic averages, B's are placeholder |
| Skin materials | `MeshStandardMaterial` with grain from body texture | `MeshPhysicalMaterial` with sheen/clearcoat | **A** (B) | A has body texture grain, B has more physical material properties |
| **Lighting** | | | | |
| Three-point setup | Apartment.html has key/fill/back lights | Demo has ambient/directional/point lights | **A** (B) | A has professional lighting in apartment, B has simpler demo setup |
| Color mood lights | Not used in engine (neutral) | Demo has colored mood lights (red/purple) | **A** | A keeps neutral lighting for realism, B's colors are decorative |
| **Integration** | | | | |
| Attach-anatomy | `attach-anatomy.mjs` integrates engine with rigged bodies | Not integrated with attach-anatomy | **A** | A is already integrated, B is standalone |
| Pleasure.mjs integration | `Pleasure` class is core system | `PleasureInteraction` parallel system | **A** | A is the core, B can be wrapped or integrated |
| Apartment.html | Full integration with reflexes/mind/voice | Not integrated | **A** | A is wired into apartment, B is demo-only |

---

## Summary of Decisions

### Default to A (Engine)

**Why A is the source of truth:**
1. **Tuned** - Parameters come from realistic averages and tested values
2. **In production** - Used by Marco and Dante in apartment.html
3. **Real physics** - FleshSim has gravity, lag, swing, collisions
4. **Integrated** - Works with attach-anatomy, reflexes, mind, voice

### Keep B's Features Where They Add Something A Lacks

#### 1. Orgasm Phases (contraction timing, pulse count)
- **Keep in B, integrate into A**
- A has basic phases, B has detailed contraction pattern
- **Action:** Add B's contraction timing and pulse count to A's `_orgasm()` in pleasure.mjs

#### 2. Penetration Depth Tracking
- **Keep in B, integrate into A**
- A has thrustOffset/thrustRoll, B tracks penetration depth separately
- **Action:** Add depth tracking to A's act system

#### 3. Standalone Tuning Page
- **Keep B's male-genitalia.html, convert to tuning page**
- B has a demo page, A's tuning is scattered in lab pages
- **Action:** Convert male-genitalia.html to use A's `buildAnatomy`, `FleshSim`, `Pleasure`

#### 4. Location-Specific Pleasure
- **Keep in B, integrate into A**
- B has location (shaft/glans/lobes/sac/envelope) affecting arousal
- **Action:** Add location parameter to A's `touch()` and `stroke()`

#### 5. Mobile Controls
- **Keep B's MobileControls as-is**
- B has touch-friendly interface, A doesn't need it in apartment.html
- **Action:** Keep as standalone, optionally integrate into apartment.html as mobile option

---

## Files to Keep / Remove

### Keep (Engine A)
- `assets/intro3d/figure.mjs` - Core anatomy geometry and engorge
- `assets/intro3d/flesh.mjs` - Physics system
- `world/attach-anatomy.mjs` - Integration with rigged bodies
- `world/pleasure.mjs` - Pleasure, EjaculateFX
- `world/apartment.html` - Main integration

### Keep (Module B, but integrated)
- `world/male-genitalia.mjs` - Keep but as wrapper over A or removed
- `world/male-genitalia-demo.mjs` - Keep for standalone demo/tuning
- `world/male-genitalia.html` - Keep as tuning page

### Remove (duplicate/redundant)
- `MALE_GENITALIA_INTEGRATION.md` - Fold into docs/anatomy-redesign.md
- `world/README-male-genitalia.md` - Fold into docs/anatomy-redesign.md

---

## Next Steps

1. **Extend pleasure.mjs** to add B's features:
   - Location-specific pleasure
   - Penetration depth tracking
   - Orgasm phases with contractions and pulse count

2. **Convert male-genitalia.html** to tuning page:
   - Use A's `buildAnatomy`, `FleshSim`, `Pleasure`
   - Show at rest, during build-up, at climax
   - Add to lab-nav.html

3. **Update documentation**:
   - Keep MALE_GENITALIA_INTEGRATION.md and README-male-genitalia.md for now, or remove
   - Add to docs/anatomy-redesign.md

4. **Check with headless browser** (if Playwright available):
   - Load male-genitalia.html
   - Screenshots at gorge 0, 50, 100
   - Front, side, three-quarter views
   - Close and full body

---

## Notes

- **Performance:** Both systems are lightweight, no heavy post-processing
- **Realism:** Engine A has better realism (physics, measurements, integration)
- **Extensibility:** Module B is more modular (separate classes)
- **Future:** Engine A is the foundation, Module B enhances it without duplicating
