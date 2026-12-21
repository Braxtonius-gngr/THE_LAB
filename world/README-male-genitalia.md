# Male Genitalia System

A comprehensive, realistic male genitalia system for THE_LAB platform with pleasure interactions, penetrative mechanics, and orgasm animations.

### Architecture

**Engine (A) - Source of Truth:**
- `assets/intro3d/figure.mjs`: Core anatomy geometry and engorge
- `assets/intro3d/flesh.mjs`: Physics system (gravity, lag, swing, collisions)
- `world/pleasure.mjs`: Pleasure, EjaculateFX (with B's features integrated)
- `world/attach-anatomy.mjs`: Integration with rigged bodies

**Standalone Classes (B - Optional):**
- `world/male-genitalia.mjs`: Standalone classes (Genitalia, PleasureInteraction, etc.)
- `world/male-genitalia.html`: Demo page
- `world/male-genitalia-tuning.html`: Full tuning page

The engine is the source of truth for production use (Marco, Dante). The standalone classes are optional and useful for:
- Custom scenes without the full engine
- Learning the system
- Testing specific features

## Features

### 🧬 Realistic Anatomy

- **Sac**: Holds lobes with thermal properties and jiggle physics (engine's FleshSim)
- **Lobes** (testicles): Independent left/right physics with hang and fullness (engine's FleshSim)
- **Shaft**: Tapered cylinder with realistic curvature, engorgement, and stiffness (engine's buildAnatomy)
- **Glans**: Head with corona ridge and realistic size variations (engine's figure.mjs)
- **Envelope** (foreskin): Hood, ring, tether, glide, retract, and folds (engine's flesh.mjs)

### 💖 Pleasure System

- **Self pleasure**: Hand stimulation with friction and warmth
- **Partner pleasure**: Hand or oral stimulation from partner
- **Oral interactions**: Fellatio-style with mouth control
- **Anal interactions**: Deep, intense stimulation
- **Location-specific**: Shaft, glans, lobes, sac, envelope (engine's pleasure.mjs)

### 🔥 Penetrative Mechanics

- **Vaginal penetration**: Natural fit with partner anatomy
- **Anal penetration**: Deep, intense stimulation
- **Oral penetration**: Fellatio with rhythmic thrusting
- **Realistic thrusting**: Position, rhythm, and amplitude control

### 🌟 Realistic Orgasms

- **Buildup phase**: Gradual arousal increase
- **Peak phase**: Main climax with contractions
- **Release phase**: Full ejaculation with multiple pulses
- **Aftermath phase**: Come down from climax
- **Ejaculation**: Realistic fluid particles and puddles (engine's EjaculateFX)

### 📱 Mobile Controls

- **Touch pad**: Circular control pad for gesture-based interaction
- **Toggle button**: Quick access to pleasure system
- **Auto-follow**: Controls follow touch direction
- **Responsive design**: Works on all screen sizes

## Quick Start

### Using the Engine (Recommended for Production)

```javascript
import * as THREE from '../assets/vendor/three/three.module.js';
import { buildAnatomy } from '../assets/intro3d/figure.mjs';
import { FleshSim } from '../assets/intro3d/flesh.mjs';
import { Pleasure, EjaculateFX } from './pleasure.mjs';

// Create systems
const genitalia = new Genitalia();
const pleasure = new PleasureInteraction(genitalia);
const penetration = new PenetrativeInteraction(genitalia);
const orgasm = new OrgasmSystem(genitalia);
const mobile = new MobileControls(document.body);

// Animation loop
function animate(dt) {
  // Update genitalia
  genitalia.updateGeometry();
  
  // Update pleasure
  if (pleasure.interaction.type !== 'none') {
    pleasure.stroke(1.0);
  }
  
  // Update penetration
  if (penetration.partner.state !== 'idle') {
    penetration.thrust(dt);
  }
  
  // Update orgasm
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

// Start orgasm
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

## Anatomy Parameters

### Sac

```javascript
sac: {
  size: 1.0,          // Scale factor (0.5-3)
  position: {...},    // World position
  rotation: {...},    // World rotation
  physics: {
    jiggle: 0.3,      // Jiggle amplitude
    firmness: 0.5     // Firmness factor
  }
}
```

### Lobes

```javascript
lobes: {
  left: {
    size: 1.0,        // Scale factor
    fullness: 50,     // 0-100: how full the lobe is
    hang: 40,         // 0-100: how low it hangs
    position: {...},
    rotation: {...},
    physics: {
      lag: 0.2,       // Lag behind right lobe
      density: 0.6    // Density for gravity response
    }
  },
  right: { /* same structure */ }
}
```

### Shaft

```javascript
shaft: {
  length: 50,         // 0-100: how long the shaft is
  girth: 45,          // 0-100: shaft thickness
  depth: 35,          // 0-100: how far it sticks out
  gorge: 0,           // 0-100: engorgement level
  taper: 50,          // 0-100: taper profile
  elevation: 40,      // 0-100: height position
  pitch: 45,          // 0-100: forward/back angle
  twist: 40,          // 0-100: left/right lean
  curve: 30,          // 0-100: natural curve
  modulus: 50,        // 0-100: stiffness gradient
  position: {...},
  rotation: {...}
}
```

### Glans

```javascript
glans: {
  size: 45,           // 0-100: glans size
  corona: 35,         // 0-100: corona ridge size
  ridge: 25,          // 0-100: ridge definition
  position: {...},
  rotation: {...}
}
```

### Envelope (Foreskin)

```javascript
envelope: {
  hood: 40,           // 0-100: foreskin coverage
  ring: 35,           // 0-100: opening tightness
  tether: 30,         // 0-100: frenulum strength
  glide: 50,          // 0-100: sliding freedom
  retract: 40,        // 0-100: springback force
  folds: 45,          // 0-100: fold complexity
  position: {...}
}
```

## Pleasure System

### Interaction Types

```javascript
// Self pleasure
pleasure.startInteraction({
  type: 'self',
  method: 'hand',
  location: 'shaft',
  intensity: 0.6,
  rhythm: 0.8
});

// Partner pleasure
pleasure.startInteraction({
  type: 'partner',
  method: 'hand',
  location: 'glans',
  intensity: 0.7,
  rhythm: 0.7
});

// Oral (fellatio)
pleasure.startInteraction({
  type: 'oral',
  method: 'mouth',
  location: 'glans',
  intensity: 0.8,
  rhythm: 0.6
});

// Anal
pleasure.startInteraction({
  type: 'anal',
  method: 'hand',
  location: 'sac',
  intensity: 0.6,
  rhythm: 0.7
});
```

### Stroke Processing

```javascript
// Process a stroke
const pleasureGain = pleasure.stroke(strength = 1.0);

// Returns pleasure gain and updates:
// - arousal
// - gorge (engorgement)
// - warmth
// - tension
```

## Penetrative System

### Penetration Types

```javascript
// Vaginal penetration
penetration.startPenetration({
  type: 'vaginal',
  partner: 'player',
  rhythm: 0.75,
  amplitude: 0.1
});

// Anal penetration
penetration.startPenetration({
  type: 'anal',
  partner: 'player',
  rhythm: 0.7,
  amplitude: 0.12
});

// Oral penetration (fellatio)
penetration.startPenetration({
  type: 'oral',
  partner: 'player',
  rhythm: 0.6,
  amplitude: 0.08
});
```

### Thrust Mechanics

```javascript
// Process thrust each frame
const thrust = penetration.thrust(dt);

// Returns:
// {
//   y: thrustY,    // Vertical displacement
//   x: thrustX     // Horizontal displacement
// }

// Updates:
// - genitalia position and rotation
// - arousal
// - gorge
// - penetration depth stats
```

## Orgasm System

### Orgasm Phases

```javascript
// Start orgasm
orgasm.startOrgasm({
  intensity: 0.6,
  totalPulses: 160
});

// Update each frame
orgasm.updateOrgasm(dt);

// Update fluid particles
orgasm.updateFluidParticles(dt);

// Check phase
console.log(orgasm.orgasm.phase);
// 'buildup', 'peak', 'release', or 'aftermath'
```

### Ejaculation

```javascript
// Access fluid particles
const particles = orgasm.ejaculation.fluidParticles;

// Each particle has:
// - position: THREE.Vector3
// - velocity: THREE.Vector3
// - size: number
// - age: number
// - maxAge: number
// - color: THREE.Color (semen-like)

// Access puddles
const puddles = orgasm.ejaculation.puddles;

// Each puddle has:
// - position: THREE.Vector3
// - radius: number
// - depth: number
// - color: THREE.Color
```

## Mobile Controls

### Touch Pad

```javascript
// Touch start
mobile.handleTouchStart(e);

// Touch move
mobile.handleTouchMove(e);

// Touch end
mobile.handleTouchEnd(e);
```

### Toggle Button

```javascript
// Toggle pleasure on/off
mobile.togglePleasure();

// Check state
const isActive = mobile.controls.toggle.dataset.active === 'true';
```

### Auto-Follow Direction

```javascript
// Enable auto-follow (default)
mobile.toggle.autoFollowDirection = true;

// Adjust sensitivity
mobile.toggle.sensitivity = 0.5;

// Update position based on touch direction
mobile.updateToggleDirection(x, y);
```

## Measurements

### Realistic Measurements

```javascript
const measurements = genitalia.getMeasurements();

// Returns:
// {
//   sac: {
//     width: 4.5,   // cm
//     depth: 3.6    // cm
//   },
//   lobes: {
//     size: 3.8,    // cm
//     hang: 0.8     // cm
//   },
//   shaft: {
//     length: 13.5, // cm
//     girth: 17,    // cm
//     depth: 10.5   // cm
//   },
//   glans: {
//     size: 3.6,    // cm
//     corona: 7     // cm
//   },
//   envelope: {
//     hood: 16,     // cm
//     ring: 10.5    // cm
//   }
// }
```

## Demo

Run the demo scene:

```javascript
import { GenitaliaDemo } from './male-genitalia-demo.mjs';

// Create demo
const demo = new GenitaliaDemo(scene, camera, renderer);

// Demo includes:
// - Realistic genitalia anatomy
// - Pleasure interactions
// - Penetrative mechanics
// - Orgasm system with ejaculation
// - Mobile controls
// - Interactive UI

// Access demo components
const genitalia = demo.genitalia;
const pleasure = demo.pleasure;
const penetration = demo.penetration;
const orgasm = demo.orgasm;
const mobile = demo.mobile;
```

## Performance

### Optimization

- **Update frequency**: Update all systems every frame
- **Fluid particles**: Limit to 100-200 particles for best performance
- **Texture resolution**: 1024x1024 for skin, 512x512 for fluid
- **Total memory**: ~8MB for full system

### Mobile Optimization

- **Touch-friendly**: Large touch targets
- **Responsive layout**: Adapts to screen size
- **Performance**: Optimized for mobile GPUs
- **Battery efficient**: Efficient animations

## Integration

### With attach-anatomy

```javascript
import { Genitalia } from './male-genitalia.mjs';

// Add to anatomy
anatomy.genitalia = new Genitalia(params);

// Update gorge
anatomy.genitalia.engorge(arousal);

// Set warmth
anatomy.genitalia.warmUp(temperature);
```

### With pleasure.mjs

```javascript
import { Genitalia, OrgasmSystem } from './male-genitalia.mjs';

// In pleasure constructor:
this.genitalia = new Genitalia();
this.orgasm = new OrgasmSystem(this.genitalia);

// In update:
this.genitalia.state.arousal = this.arousal;
this.genitalia.engorge(this.arousal);

// In orgasm:
this.orgasm.startOrgasm({
  intensity: this.arousal,
  totalPulses: 160
});
```

### With reflexes.mjs

```javascript
import { Genitalia } from './male-genitalia.mjs';

// Add to reflex system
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

## Future Enhancements

### Planned Features

- Multiple partner types with different anatomies
- Advanced fluid dynamics
- Haptic feedback for mobile
- VR integration
- Multiplayer support

### Advanced Physics

- Soft body simulation
- Fluid-structure interaction
- Thermal modeling
- Fatigue system

### Visual Enhancements

- Subsurface scattering
- Advanced shaders
- Post-processing
- Dynamic lighting

## License

MIT License - see LICENSE file for details.

## Contributing

Contributions welcome! Please read CONTRIBUTING.md for details.

## Acknowledgments

- Based on THE_LAB platform architecture
- Inspired by realistic anatomical models
- Optimized for performance and visual quality
