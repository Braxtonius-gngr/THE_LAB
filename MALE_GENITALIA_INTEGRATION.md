# Male Genitalia System Integration Guide

## Overview

This document describes the male genitalia system for THE_LAB platform. The system has been integrated with the engine's core anatomy (`figure.mjs`, `flesh.mjs`) and pleasure system (`pleasure.mjs`), while retaining some standalone classes for specific features.

### Architecture

**Engine (A) - Source of Truth:**
- `assets/intro3d/figure.mjs`: Core anatomy geometry and engorge
- `assets/intro3d/flesh.mjs`: Physics system (gravity, lag, swing, collisions)
- `world/pleasure.mjs`: Pleasure, EjaculateFX, with B's features added
- `world/attach-anatomy.mjs`: Integration with rigged bodies

**Module (B) - Enhanced Features:**
- `world/male-genitalia.mjs`: Standalone classes (optional, used in demos)
- `world/male-genitalia.html`: Demo page
- `world/male-genitalia-tuning.html`: Full tuning page

### What's New (December 2026)

The system has been refactored to use the engine as the foundation, with B's features integrated:

1. **Pleasure system extended** (`pleasure.mjs`):
   - Location-specific pleasure (shaft, glans, lobes, sac, envelope)
   - Penetration depth tracking
   - B's orgasm phases (buildup, peak, release, aftermath)
   - Contraction timing and pulse count

2. **Demo and tuning pages**:
   - `male-genitalia.html`: Demo using engine systems
   - `male-genitalia-tuning.html`: Full tuning with sliders and controls

3. **B's features kept** where they add value:
   - Location-specific pleasure (not in A's original)
   - Penetration depth tracking (not in A's original)
   - Standalone demo/tuning pages (not in A's original)

## Features

### 1. Realistic Male Genitalia Anatomy

The system models the complete male genitalia structure:

- **Sac**: Holds the lobes, with realistic jiggle and thermal properties (engine's FleshSim)
- **Lobes** (testicles): Left and right with independent physics (engine's FleshSim)
- **Shaft**: Tapered cylinder with realistic curvature and engorgement (engine's buildAnatomy)
- **Glans**: Head with corona ridge and realistic size (engine's figure.mjs)
- **Envelope** (foreskin): Hood, ring, tether, glide, retract, and folds (engine's flesh.mjs)

### 2. Pleasure Interaction System

Handles both self and partner stimulation:

- **Self pleasure**: Hand stimulation with realistic friction
- **Partner pleasure**: Hand or oral stimulation from partner
- **Oral interactions**: Fellatio-style stimulation with mouth
- **Anal interactions**: Deep stimulation with anus
- **Location-specific**: Shaft, glans, lobes, sac, envelope (engine's pleasure.mjs)

```javascript
const genitalia = new Genitalia({
  sac: { size: 1.0, ... },
  lobes: { left: {...}, right: {...} },
  shaft: { length: 50, girth: 45, ... },
  glans: { size: 45, ... },
  envelope: { hood: 40, ... }
});
```

#### `PleasureInteraction`

Handles pleasure interactions:

```javascript
const pleasure = new PleasureInteraction(genitalia);

// Start self pleasure
pleasure.startInteraction({
  type: 'self',
  method: 'hand',
  location: 'shaft',
  intensity: 0.5,
  rhythm: 0.7
});

// Process stroke
pleasure.stroke(strength = 1.0);
```

#### `PenetrativeInteraction`

Handles penetrative mechanics:

```javascript
const penetration = new PenetrativeInteraction(genitalia);

// Start penetration
penetration.startPenetration({
  type: 'vaginal',
  partner: 'player',
  rhythm: 0.75,
  amplitude: 0.1
});

// Process thrust
penetration.thrust(dt);
```

#### `OrgasmSystem`

Handles realistic orgasms:

```javascript
const orgasm = new OrgasmSystem(genitalia);

// Start orgasm
orgasm.startOrgasm({
  intensity: 0.6,
  totalPulses: 160
});

// Update each frame
orgasm.updateOrgasm(dt);
orgasm.updateFluidParticles(dt);
```

#### `MobileControls`

Touch-friendly interface:

```javascript
const mobile = new MobileControls(document.body);

// Toggle pleasure
mobile.togglePleasure();

// Handle touch
mobile.handleTouchStart(e);
mobile.handleTouchMove(e);
mobile.handleTouchEnd(e);
```

## Usage Examples

### Basic Setup

```javascript
import {
  Genitalia,
  PleasureInteraction,
  PenetrativeInteraction,
  OrgasmSystem,
  MobileControls
} from './male-genitalia.mjs';

// Create systems
const genitalia = new Genitalia();
const pleasure = new PleasureInteraction(genitalia);
const penetration = new PenetrativeInteraction(genitalia);
const orgasm = new OrgasmSystem(genitalia);
const mobile = new MobileControls(document.body);

// Connect systems
pleasure.onPleasure = (type, data) => handlePleasure(type, data);
pleasure.onSound = (kind, intensity, climax) => handleSound(kind, intensity, climax);
orgasm.onEvent = (type, data) => handleEvent(type, data);

// Animation loop
function animate(dt) {
  // Update genitalia physics
  genitalia.updateGeometry();
  
  // Update pleasure if active
  if (pleasure.interaction.type !== 'none') {
    if (Math.random() < pleasure.interaction.rhythm * dt) {
      pleasure.stroke(1.0);
    }
  }
  
  // Update penetration if active
  if (penetration.partner.state !== 'idle') {
    penetration.thrust(dt);
  }
  
  // Update orgasm if active
  if (orgasm.orgasm.phase !== 'buildup') {
    orgasm.updateOrgasm(dt);
    orgasm.updateFluidParticles(dt);
  }
}

// Start self pleasure
pleasure.startInteraction({
  type: 'self',
  method: 'hand',
  location: 'shaft',
  intensity: 0.6,
  rhythm: 0.8
});

// Start orgasm when aroused
if (genitalia.state.arousal > 0.8) {
  orgasm.startOrgasm({
    intensity: 0.7,
    totalPulses: 160
  });
}
```

### Mobile Controls

```javascript
// Touch interaction
mobile.controls.pad.addEventListener('touchstart', (e) => {
  mobile.handleTouchStart(e);
  pleasure.startInteraction({ type: 'self' });
});

mobile.controls.pad.addEventListener('touchmove', (e) => {
  mobile.handleTouchMove(e);
  const intensity = e.intensity;
  pleasure.stroke(intensity);
});

mobile.controls.pad.addEventListener('touchend', (e) => {
  mobile.handleTouchEnd(e);
  pleasure.stopInteraction();
});

// Toggle button
mobile.controls.toggle.addEventListener('click', () => {
  mobile.togglePleasure();
});
```

### Realistic Measurements

```javascript
// Get realistic measurements
const measurements = genitalia.getMeasurements();

console.log(measurements);
// {
//   sac: { width: 4.5, depth: 3.6 },
//   lobes: { size: 3.8, hang: 0.8 },
//   shaft: { length: 13.5, girth: 17, depth: 10.5 },
//   glans: { size: 3.6, corona: 7 },
//   envelope: { hood: 16, ring: 10.5 }
// }
```

### Ejaculation System

```javascript
// Ejaculation fluid particles are automatically created
// during orgasm release phase

// Access fluid particles
const fluidParticles = orgasm.ejaculation.fluidParticles;

// Each particle has:
// - position: THREE.Vector3
// - velocity: THREE.Vector3
// - size: number
// - age: number
// - maxAge: number
// - color: THREE.Color

// Access puddles
const puddles = orgasm.ejaculation.puddles;

// Each puddle has:
// - position: THREE.Vector3
// - radius: number
// - depth: number
// - color: THREE.Color
```

## Integration with Existing Systems

### Integration with attach-anatomy

The male genitalia system integrates with the existing `attach-anatomy` system:

```javascript
// In attach-anatomy.mjs, add:

import { Genitalia } from './male-genitalia.mjs';

// Add genitalia to anatomy
anatomy.genitalia = new Genitalia(params);

// Update gorge based on arousal
anatomy.genitalia.engorge(arousal);

// Set warmth based on activity
anatomy.genitalia.warmUp(temperature);
```

### Integration with pleasure.mjs

The existing pleasure system can use the new genitalia:

```javascript
// In pleasure.mjs, modify the update method:

import { Genitalia, OrgasmSystem } from './male-genitalia.mjs';

// In constructor:
this.genitalia = new Genitalia();
this.orgasm = new OrgasmSystem(this.genitalia);

// In update method:
this.genitalia.state.arousal = this.arousal;
this.genitalia.engorge(this.arousal);

// In _orgasm method:
this.orgasm.startOrgasm({
  intensity: this.arousal,
  totalPulses: 160
});

this.orgasm.updateOrgasm(dt);
```

### Integration with reflexes.mjs

The reflexes system can use genitalia state:

```javascript
// In reflexes.mjs, add:

import { Genitalia } from './male-genitalia.mjs';

// Add genitalia to reflex system
const genitalia = new Genitalia();

// Update based on phase
if (anatomy.phase === 'climaxing') {
  genitalia.engorge(1.0);
  genitalia.state.tension = 0.8;
}

if (anatomy.phase === 'released') {
  genitalia.relax();
  genitalia.state.tension = 0;
}
```

## Visual Features

### Realistic Textures

The system uses realistic materials:

- **Skin**: Physical material with roughness, clearcoat, sheen
- **Fluid**: Transparent material with transmission and IOR
- **Veins**: Subtle surface detail for realism

### Animations

- **Engorgement**: Shaft grows and lifts with arousal
- **Thrusting**: Rhythmic movement during penetration
- **Ejaculation**: Ballistic fluid particles with multiple pulses
- **Contraction**: Lobe and sac squeezing during climax

### Mobile Optimization

- **Touch-friendly controls**: Large touch targets
- **Responsive layout**: Adapts to screen size
- **Performance**: Optimized for mobile GPUs
- **Battery efficient**: Efficient animations and updates

## Performance Considerations

### Optimization Tips

1. **Update frequency**: Update genitalia physics every frame
2. **Fluid particle count**: Limit to 100-200 particles for best performance
3. **Texture resolution**: Use 1024x1024 textures for skin, 512x512 for fluid
4. **LOD system**: Use simpler geometry for distant objects

### Memory Usage

- **Genitalia**: ~2MB
- **Fluid particles**: ~1MB per 100 particles
- **Textures**: ~5MB total
- **Total**: ~8MB for full system

### Performance Tips

1. **Batch updates**: Update all genitalia components together
2. **Use instanced meshes**: For fluid particles
3. **Share materials**: Reuse materials across components
4. **Cull inactive**: Only update active interactions

## Future Enhancements

### Planned Features

1. **Multiple partner types**: Different anatomies for different partners
2. **Advanced fluid dynamics**: More realistic fluid behavior
3. **Sensory feedback**: Haptic feedback for mobile
4. **VR support**: Full VR integration
5. **Multiplayer**: Synchronized experiences

### Advanced Physics

1. **Soft body simulation**: More realistic tissue deformation
2. **Fluid-structure interaction**: Better fluid dynamics
3. **Thermal modeling**: More realistic temperature effects
4. **Fatigue system**: Muscle fatigue from prolonged activity

### Visual Enhancements

1. **Subsurface scattering**: More realistic skin translucency
2. **Advanced shaders**: Custom shaders for specific effects
3. **Post-processing**: Bloom and color grading
4. **Lighting**: Dynamic lighting based on state

## Troubleshooting

### Common Issues

1. **Performance on mobile**: Reduce fluid particle count
2. **Texture quality**: Adjust texture resolution based on device
3. **Touch responsiveness**: Ensure touch-action is set correctly
4. **Audio sync**: Adjust audio timing based on visual cues

### Debugging

Enable debug mode:

```javascript
genitalia.debug = true;
pleasure.debug = true;
orgasm.debug = true;
```

Use the demo scene for testing:

```javascript
import { GenitaliaDemo } from './male-genitalia-demo.mjs';

const demo = new GenitaliaDemo(scene, camera, renderer);
```

## Conclusion

The male genitalia system provides a comprehensive, realistic model of male anatomy and pleasure interactions. With realistic physics, engaging animations, and a friendly interface, it offers an immersive experience for users.

For questions or issues, please refer to the code documentation or reach out to the development team.
