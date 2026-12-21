// THE_LAB · male-genitalia: Realistic male genitalia system with pleasure,
// interactions, physics, and animations.
//
// Features:
// - Realistic male genitalia anatomy (sac, lobes, shaft, glans, envelope)
// - Self and partner pleasure interactions (hands, mouth, anus)
// - Skin physics and state management
// - Penetrative interaction system
// - Realistic orgasms with ejaculation animations
// - Mobile-friendly controls

import * as THREE from '../assets/vendor/three/three.module.js';

const PI = Math.PI, HALF = PI / 2;

// -----------------------------------------------------------------------
// Realistic Male Genitalia Anatomy
// -----------------------------------------------------------------------

/**
 * Male genitalia anatomy with realistic parameters
 */
export class Genitalia {
  constructor(params = {}) {
    this.sac = {
      size: params.sac?.size ?? 1.0,
      position: new THREE.Vector3(0, -5, 0),
      rotation: new THREE.Euler(0, 0, 0),
      physics: { jiggle: 0.3, firmness: 0.5 }
    };
    
    this.lobes = {
      left: {
        size: params.lobes?.left?.size ?? 1.0,
        fullness: params.lobes?.left?.fullness ?? 50,
        hang: params.lobes?.left?.hang ?? 40,
        position: new THREE.Vector3(-1.5, -6, 0),
        rotation: new THREE.Euler(0, 0, 0),
        physics: { lag: 0.2, density: 0.6 }
      },
      right: {
        size: params.lobes?.right?.size ?? 1.0,
        fullness: params.lobes?.right?.fullness ?? 48,
        hang: params.lobes?.right?.hang ?? 42,
        position: new THREE.Vector3(1.5, -6, 0),
        rotation: new THREE.Euler(0, 0, 0),
        physics: { lag: 0.25, density: 0.6 }
      }
    };
    
    this.shaft = {
      length: params.shaft?.length ?? 50,
      girth: params.shaft?.girth ?? 45,
      depth: params.shaft?.depth ?? 35,
      gorge: params.shaft?.gorge ?? 0,
      taper: params.shaft?.taper ?? 50,
      elevation: params.shaft?.elevation ?? 40,
      pitch: params.shaft?.pitch ?? 45,
      twist: params.shaft?.twist ?? 40,
      curve: params.shaft?.curve ?? 30,
      modulus: params.shaft?.modulus ?? 50,
      position: new THREE.Vector3(0, -3, 0),
      rotation: new THREE.Euler(0, 0, 0)
    };
    
    this.glans = {
      size: params.glans?.size ?? 45,
      corona: params.glans?.corona ?? 35,
      ridge: params.glans?.ridge ?? 25,
      position: new THREE.Vector3(0, -12, 0),
      rotation: new THREE.Euler(0, 0, 0)
    };
    
    this.envelope = {
      hood: params.envelope?.hood ?? 40,
      ring: params.envelope?.ring ?? 35,
      tether: params.envelope?.tether ?? 30,
      glide: params.envelope?.glide ?? 50,
      retract: params.envelope?.retract ?? 40,
      folds: params.envelope?.folds ?? 45,
      position: new THREE.Vector3(0, -8, 0)
    };
    
    // State
    this.state = {
      arousal: 0,
      gorge: 0,
      warmth: 50,
      tension: 0,
      position: { x: 0, y: 0, z: 0, rotation: new THREE.Euler(0, 0, 0) }
    };
    
    // Build meshes
    this.meshes = {};
    this.buildMeshes();
  }
  
  buildMeshes() {
    // Plain physical skin materials (the engine's UniversalClothMaterial wraps
    // an existing material and is for garments, so it is not used here).
    const material = createGenitaliaMaterial();
    const glansMat = createGenitaliaMaterial(0xb87470);

    this.meshes.sac = this.createSacMesh(material);
    this.meshes.lobes = {
      left: this.createLobeMesh(material, 'left'),
      right: this.createLobeMesh(material, 'right')
    };
    this.meshes.shaft = this.createShaftMesh(material);
    this.meshes.glans = this.createGlansMesh(glansMat);
    this.meshes.envelope = this.createEnvelopeMesh(material);
    this.meshes.veins = this.createVeinsMesh(material);

    // Assemble. The root sits at the origin; the shaft hangs down (-y) from a
    // pivot at its root and swings forward (+z) as it engorges.
    if (this.group) this.group.clear(); else this.group = new THREE.Group();
    this.group.userData.name = 'genitalia';
    this.shaftPivot = new THREE.Group();
    this.shaftPivot.position.set(0, 0, 0.6);
    this.meshes.shaft.position.y = -3;
    this.meshes.glans.position.y = -6.3;
    this.meshes.envelope.rotation.x = PI;   // cone tip down, over the glans
    this.meshes.envelope.scale.set(0.85, 0.6, 0.85);
    this.meshes.envelope.position.y = -5.4;
    this.shaftPivot.add(this.meshes.shaft, this.meshes.glans, this.meshes.envelope, this.meshes.veins);
    this.meshes.sac.position.set(0, -2.6, -1.5);
    this.meshes.lobes.left.position.set(-0.8, -3.0, -1.4);
    this.meshes.lobes.right.position.set(0.8, -3.2, -1.4);
    this.group.add(this.meshes.sac, this.meshes.lobes.left, this.meshes.lobes.right, this.shaftPivot);
    this.shown = { gorge: this.state.gorge };
    this.t = 0;
    this.updateGeometry();
  }

  createSacMesh(material) {
    const sacGeo = new THREE.SphereGeometry(1.8, 32, 24);
    const sacMesh = new THREE.Mesh(sacGeo, material);
    sacMesh.userData.name = 'sac';
    sacMesh.userData.physical = true;
    return sacMesh;
  }
  
  createLobeMesh(material, side) {
    const lobeGeo = new THREE.SphereGeometry(1.4, 24, 20);
    const lobeMesh = new THREE.Mesh(lobeGeo, material);
    lobeMesh.userData.name = `lobe_${side}`;
    lobeMesh.userData.physical = true;
    lobeMesh.userData.side = side;
    return lobeMesh;
  }
  
  createShaftMesh(material) {
    // Shaft is a tapered cylinder with realistic curvature
    const shaftGeo = new THREE.CylinderGeometry(0.8, 0.6, 6, 24, 6, true);
    
    // Add realistic taper
    const positions = shaftGeo.attributes.position;
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i);
      const taper = 1 - (y + 3) / 6 * (this.shaft.taper / 100);
      positions.setX(i, positions.getX(i) * taper);
      positions.setZ(i, positions.getZ(i) * taper);
    }
    shaftGeo.computeVertexNormals();
    
    const shaftMesh = new THREE.Mesh(shaftGeo, material);
    shaftMesh.userData.name = 'shaft';
    shaftMesh.userData.physical = true;
    shaftMesh.userData.length = this.shaft.length;
    shaftMesh.userData.girth = this.shaft.girth;
    return shaftMesh;
  }
  
  createGlansMesh(material) {
    const glansGeo = new THREE.SphereGeometry(0.9, 24, 16);
    const glansMesh = new THREE.Mesh(glansGeo, material);
    glansMesh.userData.name = 'glans';
    glansMesh.userData.physical = true;
    
    // Add corona ridge
    const coronaGeo = new THREE.TorusGeometry(0.75, 0.18, 8, 24);
    const coronaMesh = new THREE.Mesh(coronaGeo, material);
    coronaMesh.position.y = 0.35;
    coronaMesh.rotation.x = PI / 2;
    glansMesh.add(coronaMesh);
    
    return glansMesh;
  }
  
  createEnvelopeMesh(material) {
    const envelopeGeo = new THREE.ConeGeometry(1.2, 4, 24);
    const envelopeMesh = new THREE.Mesh(envelopeGeo, material);
    envelopeMesh.userData.name = 'envelope';
    envelopeMesh.userData.physical = true;
    
    // Add rim
    const rimGeo = new THREE.TorusGeometry(1.0, 0.12, 8, 20);
    const rimMesh = new THREE.Mesh(rimGeo, material);
    rimMesh.position.y = -2.0;
    rimMesh.rotation.x = PI / 2;
    envelopeMesh.add(rimMesh);
    
    // Add tether (frenulum)
    const tetherGeo = new THREE.CapsuleGeometry(0.15, 0.8, 4, 8);
    const tetherMesh = new THREE.Mesh(tetherGeo, material);
    tetherMesh.position.set(0, -1.6, 0.9);
    envelopeMesh.add(tetherMesh);
    
    return envelopeMesh;
  }
  
  createVeinsMesh(material) {
    const veinsGroup = new THREE.Group();
    veinsGroup.userData.name = 'veins';
    
    // Create several veins along the shaft
    const veinCount = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < veinCount; i++) {
      const veinGeo = new THREE.CylinderGeometry(0.05, 0.04, 3, 8, 2);
      const veinMesh = new THREE.Mesh(veinGeo, material);
      const angle = (i / veinCount) * PI * 2;
      const length = 2 + Math.random() * 2;
      const offset = Math.random() * 3;
      
      veinMesh.position.set(
        Math.cos(angle) * 0.68,
        -0.6 - offset - length / 2 * 0.6,
        Math.sin(angle) * 0.68
      );
      veinMesh.scale.y = length / 3 * 0.6;
      veinMesh.userData.name = `vein_${i}`;
      veinsGroup.add(veinMesh);
    }
    
    return veinsGroup;
  }
  
  // Apply the current (eased) state to the meshes. Sizes come from the
  // params, never from the last frame, so nothing grows on its own.
  updateGeometry() {
    if (!this.group) return;
    const e = (this.shown?.gorge ?? this.state.gorge) / 100;
    const a = this.state.arousal;
    // shaft: longer and thicker, swings from hanging to forward and up
    this.shaftPivot.rotation.x = -1.95 * e * e * (3 - 2 * e);
    this.shaftPivot.scale.set(1 + 0.25 * e, 1 + 0.45 * e, 1 + 0.25 * e);
    // envelope retracts toward the root as it fills
    this.meshes.envelope.position.y = -5.4 + 1.6 * e;
    this.meshes.envelope.scale.set(0.85 + 0.1 * e, 0.6 - 0.25 * e, 0.85 + 0.1 * e);
    // sac tightens and lifts with arousal
    const sway = Math.sin(this.t * 1.7) * 0.06 * (1 - a) * (this.sac.physics.jiggle / 0.3);
    this.meshes.sac.scale.set(1.05 * this.sac.size, (0.95 - 0.2 * a) * this.sac.size, 0.8 * this.sac.size);
    this.meshes.sac.position.y = -2.6 + 0.5 * a;
    this.meshes.sac.rotation.z = sway;
    this.meshes.lobes.left.scale.setScalar(0.75 * this.lobes.left.size);
    this.meshes.lobes.right.scale.setScalar(0.75 * this.lobes.right.size);
    this.meshes.lobes.left.position.y = -3.0 + 0.6 * a + sway;
    this.meshes.lobes.right.position.y = -3.2 + 0.6 * a - sway;
  }

  // Every frame: ease the shown gorge toward the target and apply it.
  update(dt) {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 1.5);
    this.shown.gorge += (this.state.gorge - this.shown.gorge) * k;
    this.updateGeometry();
  }

  // Get realistic measurements in cm
  getMeasurements() {
    const sacCm = this.sac.size * 4.5;
    const lobeCm = this.lobes.left.size * 3.8;
    const shaftLength = 6 + this.shaft.length * 0.15;
    const shaftGirth = 8 + this.shaft.girth * 0.2;
    const glansCm = this.glans.size * 0.8;
    
    return {
      sac: { width: sacCm, depth: sacCm * 0.8 },
      lobes: { size: lobeCm, hang: this.lobes.left.hang * 0.2 },
      shaft: { length: shaftLength, girth: shaftGirth, depth: this.shaft.depth * 0.3 },
      glans: { size: glansCm, corona: this.glans.corona * 0.2 },
      envelope: { hood: this.envelope.hood * 0.4, ring: this.envelope.ring * 0.3 }
    };
  }
  
  // Engorge (erection) based on arousal
  engorge(arousal) {
    this.state.gorge = Math.min(100, Math.floor(arousal * 100));
    this.state.position.y = -5 + this.state.gorge * 0.05;
    this.state.position.rotation.z = this.state.gorge * 0.02;
    this.state.position.rotation.x = this.state.gorge * 0.015;
  }
  
  // Relax (flaccid) state
  relax() {
    this.state.gorge = Math.max(0, this.state.gorge - 0.5);
    this.state.position.y = -5 + this.state.gorge * 0.05;
    this.state.position.rotation.set(0, 0, 0);
  }
  
  // Warm up based on temperature and activity
  warmUp(temperature = 50) {
    this.state.warmth = temperature;
    const warmthFactor = 1 + (temperature - 50) / 200;
    
    // Warmth affects laxity
    this.sac.physics.jiggle = 0.3 * warmthFactor;
    this.lobes.left.physics.density = 0.6 * warmthFactor;
    this.lobes.right.physics.density = 0.6 * warmthFactor;
  }
  
  // Cool down
  coolDown() {
    this.state.warmth = Math.max(30, this.state.warmth - 0.3);
    this.sac.physics.jiggle = Math.max(0.2, this.sac.physics.jiggle * 0.95);
  }
}

// -----------------------------------------------------------------------
// Pleasure Interaction System
// -----------------------------------------------------------------------

/**
 * Handles pleasure interactions - self and partner stimulation
 */
export class PleasureInteraction {
  constructor(genitalia, opts = {}) {
    this.genitalia = genitalia;
    this.onPleasure = opts.onPleasure || (() => {});
    this.onSound = opts.onSound || (() => {});
    
    this.interaction = {
      type: 'none', // 'self', 'partner', 'oral', 'anal'
      method: 'hand', // 'hand', 'mouth', 'anus', 'fingers'
      location: 'shaft', // 'shaft', 'glans', 'lobes', 'sac', 'envelope'
      intensity: 0.5,
      rhythm: 0.7,
      duration: 0,
      pleasureAccumulator: 0
    };
    
    this.stats = {
      totalPleasure: 0,
      strokes: 0,
      climaxCount: 0,
      pleasurePerStroke: 0
    };
  }
  
  // Start a pleasure interaction
  startInteraction(opts = {}) {
    this.interaction = {
      type: opts.type || 'self',
      method: opts.method || 'hand',
      location: opts.location || 'shaft',
      intensity: opts.intensity ?? 0.5,
      rhythm: opts.rhythm ?? 0.7,
      duration: 0,
      pleasureAccumulator: 0,
      ...opts
    };
    
    this.stats.pleasurePerStroke = this.calculatePleasurePerStroke();
  }
  
  // Calculate pleasure gain per stroke
  calculatePleasurePerStroke() {
    const base = {
      hand: 0.035,
      mouth: 0.045,
      anus: 0.040,
      fingers: 0.030
    };
    
    const locationBonus = {
      shaft: 1.0,
      glans: 1.3,
      lobes: 1.1,
      sac: 0.9,
      envelope: 0.95
    };
    
    const typeBonus = {
      self: 1.0,
      partner: 1.1,
      oral: 1.2,
      anal: 1.15
    };
    
    const method = this.interaction.method;
    const location = this.interaction.location;
    const type = this.interaction.type;
    
    return base[method] * locationBonus[location] * typeBonus[type];
  }
  
  // Process a stroke
  stroke(strength = 1.0) {
    const i = this.interaction;
    const g = this.genitalia;
    
    // Calculate pleasure gain
    const pleasureGain = this.stats.pleasurePerStroke * strength * i.intensity;
    this.stats.pleasureAccumulator += pleasureGain;
    this.stats.totalPleasure += pleasureGain;
    this.stats.strokes++;
    
    // Update genitalia state
    g.state.arousal = Math.min(1, g.state.arousal + pleasureGain * 0.05);
    g.engorge(g.state.arousal);
    
    // Calculate intensity-based effects
    if (i.method === 'hand') {
      this.handleHandInteraction(strength);
    } else if (i.method === 'mouth') {
      this.handleMouthInteraction(strength);
    } else if (i.method === 'anus') {
      this.handleAnalInteraction(strength);
    }
    
    // Trigger events
    this.onPleasure('stroke', {
      pleasure: pleasureGain,
      arousal: g.state.arousal,
      location: i.location,
      method: i.method
    });
    
    // Play sound
    this.onSound('stroke', strength * i.intensity, g.state.arousal);
    
    return pleasureGain;
  }
  
  // Handle hand interaction (self or partner)
  handleHandInteraction(strength) {
    const g = this.genitalia;
    
    // Hand creates friction and warmth
    g.state.warmth = Math.min(80, g.state.warmth + strength * 2);
    
    // Position adjustment based on grip
    if (this.interaction.location === 'shaft') {
      g.shaft.position.x += (Math.random() - 0.5) * 0.1 * strength;
      g.shaft.position.z += (Math.random() - 0.5) * 0.1 * strength;
    }
  }
  
  // Handle mouth interaction (fellatio-style)
  handleMouthInteraction(strength) {
    const g = this.genitalia;
    
    // Mouth creates warm, moist environment
    g.state.warmth = Math.min(90, g.state.warmth + strength * 3);
    g.state.tension = Math.max(0, g.state.tension - strength * 0.5);
    
    // Mouth position affects stimulation pattern
    if (this.interaction.location === 'glans') {
      g.glans.rotation.y += (Math.random() - 0.5) * 0.2 * strength;
      g.glans.rotation.x += (Math.random() - 0.5) * 0.15 * strength;
    }
  }
  
  // Handle anal interaction
  handleAnalInteraction(strength) {
    const g = this.genitalia;
    
    // Anal creates deeper stimulation
    g.state.tension = Math.min(1, g.state.tension + strength * 0.3);
    g.state.warmth = Math.min(85, g.state.warmth + strength * 2.5);
    
    // Shaft engages more deeply
    g.shaft.position.y += strength * 0.2;
    g.shaft.rotation.z += (Math.random() - 0.5) * 0.15 * strength;
  }
  
  // Stop current interaction
  stopInteraction() {
    const i = this.interaction;
    this.onPleasure('interactionStopped', {
      type: i.type,
      duration: i.duration,
      totalPleasure: this.stats.pleasureAccumulator
    });
    i.type = 'none';
  }
  
  // Get current pleasure level (0-1)
  getPleasureLevel() {
    return clamp(this.stats.totalPleasure / 100, 0, 1);
  }
}

// -----------------------------------------------------------------------
// Penetrative Interaction System
// -----------------------------------------------------------------------

/**
 * Handles penetrative interactions (vaginal, anal, oral)
 */
export class PenetrativeInteraction {
  constructor(genitalia, opts = {}) {
    this.genitalia = genitalia;
    this.onEvent = opts.onEvent || (() => {});
    
    this.position = {
      angle: 0,
      depth: 0,
      rhythm: 0.75,
      amplitude: 0.1,
      phase: 0
    };
    
    this.partner = {
      position: new THREE.Vector3(0, 0, 0),
      rotation: new THREE.Euler(0, 0, 0),
      state: 'idle' // idle, entering, thrusting, climaxing
    };
    
    this.stats = {
      thrusts: 0,
      penetrationDepth: 0,
      pleasure: 0
    };
  }
  
  // Start penetrative interaction
  startPenetration(opts = {}) {
    this.position.rhythm = opts.rhythm ?? 0.75;
    this.position.amplitude = opts.amplitude ?? 0.1;
    this.partner.state = 'entering';
    
    this.onEvent('penetrationStarted', {
      type: opts.type || 'vaginal',
      partner: opts.partner,
      position: opts.position
    });
  }
  
  // Process thrust
  thrust(dt) {
    const p = this.position;
    const g = this.genitalia;
    
    // Update phase
    p.phase += p.rhythm * 2 * PI * dt;
    
    // Calculate thrust position
    const thrustY = Math.sin(p.phase) * p.amplitude;
    const thrustX = Math.sin(p.phase * 0.7) * p.amplitude * 0.5;
    
    // Update genitalia based on thrust
    g.shaft.position.y += thrustY * 0.5;
    g.shaft.position.x += thrustX * 0.3;
    g.shaft.rotation.x += thrustY * 0.2;
    g.shaft.rotation.z += thrustX * 0.2;
    
    // Engorge with penetration
    g.state.arousal = Math.min(1, g.state.arousal + 0.002);
    g.engorge(g.state.arousal);
    
    // Update stats
    this.stats.thrusts += dt * p.rhythm;
    this.stats.penetrationDepth = Math.abs(thrustY);
    
    // Trigger pleasure
    if (this.onPleasure) {
      this.onPleasure('thrust', {
        depth: this.stats.penetrationDepth,
        arousal: g.state.arousal,
        rhythm: p.rhythm
      });
    }
    
    return { y: thrustY, x: thrustX };
  }
  
  // Exit penetration
  exitPenetration() {
    const g = this.genitalia;
    this.partner.state = 'idle';
    
    // Gradually return to resting position
    g.shaft.position.y *= 0.9;
    g.shaft.position.x *= 0.9;
    g.shaft.rotation.multiplyScalar(0.9);
    
    this.onEvent('penetrationEnded', {
      totalThrusts: this.stats.thrusts,
      totalPleasure: this.stats.pleasure
    });
  }
}

// -----------------------------------------------------------------------
// Realistic Orgasm System
// -----------------------------------------------------------------------

/**
 * Handles realistic orgasms with ejaculation animations
 */
export class OrgasmSystem {
  constructor(genitalia, opts = {}) {
    this.genitalia = genitalia;
    this.onEvent = opts.onEvent || (() => {});
    this.onSound = opts.onSound || (() => {});
    
    this.orgasm = {
      phase: 'buildup', // buildup, peak, release, aftermath
      intensity: 0,
      pleasure: 0,
      duration: 0,
      rhythm: 0.8,
      contractions: [],
      ejaculation: {
        active: false,
        contractions: [],
        fluid: []
      }
    };
    
    this.ejaculation = {
      active: false,
      pulseIndex: 0,
      pulseInterval: 0.3,
      totalPulses: 160,
      currentPulse: 0,
      fluidParticles: [],
      puddles: []
    };
    
    this.stats = {
      climaxCount: 0,
      avgOrgasmDuration: 0,
      pleasurePerClimax: 0
    };
  }
  
  // Start orgasm build-up
  startOrgasm(opts = {}) {
    this.orgasm.phase = 'buildup';
    this.orgasm.intensity = opts.intensity ?? 0.5;
    this.orgasm.duration = 0;
    this.orgasm.contractions = [];
    
    // Prepare ejaculation system
    this.ejaculation.active = true;
    this.ejaculation.pulseIndex = 0;
    this.ejaculation.totalPulses = opts.totalPulses ?? 160;
    this.ejaculation.currentPulse = 0;
    this.ejaculation.fluidParticles = [];
    this.ejaculation.puddles = [];
    
    this.onEvent('orgasmStarted', {
      phase: this.orgasm.phase,
      intensity: this.orgasm.intensity
    });
  }
  
  // Update orgasm state
  updateOrgasm(dt) {
    const o = this.orgasm;
    const e = this.ejaculation;
    
    o.duration += dt;
    
    if (o.phase === 'buildup') {
      o.intensity = Math.min(1, o.intensity + dt * 0.5);
      
      if (o.intensity > 0.7) {
        o.phase = 'peak';
        this.triggerInitialEjaculation();
      }
    } else if (o.phase === 'peak') {
      // Main climax phase with contractions
      const contractionStrength = Math.sin(o.duration * o.rhythm * 2 * PI);
      
      if (contractionStrength > 0.8) {
        this.triggerContraction(contractionStrength);
        this.triggerEjaculationPulse();
      }
      
      // Check for peak intensity
      if (o.intensity > 0.95 && o.duration > 1.5) {
        o.phase = 'release';
      }
    } else if (o.phase === 'release') {
      // Full ejaculation phase
      e.pulseIndex += dt / e.pulseInterval;
      
      if (e.pulseIndex >= 1) {
        e.pulseIndex = 0;
        this.triggerEjaculationPulse();
      }
      
      // Gradual fade
      if (o.duration > 4 && o.intensity > 0.3) {
        o.intensity -= dt * 0.2;
      }
      
      if (o.intensity < 0.2) {
        o.phase = 'aftermath';
      }
    } else if (o.phase === 'aftermath') {
      // Come down from climax
      o.intensity *= 0.95;
      o.duration += dt;
      
      if (o.intensity < 0.05) {
        this.finishOrgasm();
      }
    }
    
    // Update genitalia state
    this.genitalia.state.arousal = o.intensity;
    this.genitalia.engorge(o.intensity);
    
    return o.intensity;
  }
  
  // Trigger a contraction
  triggerContraction(strength) {
    const g = this.genitalia;
    
    // Sac contraction
    g.sac.physics.jiggle = Math.max(0.1, g.sac.physics.jiggle * 0.7);
    
    // Lobe contraction
    g.lobes.left.physics.density = Math.min(1, g.lobes.left.physics.density * 1.2);
    g.lobes.right.physics.density = Math.min(1, g.lobes.right.physics.density * 1.2);
    
    // Shaft stiffening
    g.shaft.modulus = Math.min(100, g.shaft.modulus + 20);
    
    this.onSound('contraction', strength, g.state.arousal);
  }
  
  // Trigger initial ejaculation (pre-cum)
  triggerInitialEjaculation() {
    const g = this.genitalia;
    
    this.onEvent('preCumReleased', {
      volume: 0.5 + Math.random() * 0.5,
      viscosity: 0.7 + Math.random() * 0.3
    });
  }
  
  // Trigger ejaculation pulse
  triggerEjaculationPulse() {
    const e = this.ejaculation;
    const g = this.genitalia;
    
    e.currentPulse++;
    
    // Create fluid particles for this pulse
    const particleCount = 8 + Math.floor(Math.random() * 6);
    const force = 15 + Math.random() * 10;
    
    for (let i = 0; i < particleCount; i++) {
      const angle = (i / particleCount) * PI * 2 + (Math.random() - 0.5) * 0.5;
      const velocity = {
        x: Math.cos(angle) * force * (0.8 + Math.random() * 0.4),
        y: Math.sin(angle) * force * (0.8 + Math.random() * 0.4),
        z: force * (2 + Math.random() * 1.5)
      };
      
      e.fluidParticles.push({
        position: new THREE.Vector3(
          g.shaft.position.x + (Math.random() - 0.5) * 0.3,
          g.shaft.position.y + (Math.random() - 0.5) * 0.3,
          g.shaft.position.z + 1.5
        ),
        velocity: new THREE.Vector3(velocity.x, velocity.y, velocity.z),
        size: 0.15 + Math.random() * 0.25,
        age: 0,
        maxAge: 2 + Math.random() * 3,
        color: new THREE.Color(0xe8dcc5) // semen-like color
      });
    }
    
    // Sound effect
    this.onSound('ejaculation', e.currentPulse / e.totalPulses, g.state.arousal);
    
    // Trigger event
    this.onEvent('ejaculationPulse', {
      pulseNumber: e.currentPulse,
      totalPulses: e.totalPulses,
      particleCount
    });
  }
  
  // Update fluid particles
  updateFluidParticles(dt) {
    const e = this.ejaculation;
    
    for (let i = e.fluidParticles.length - 1; i >= 0; i--) {
      const p = e.fluidParticles[i];
      
      // Update position
      p.position.x += p.velocity.x * dt;
      p.position.y += p.velocity.y * dt;
      p.position.z += p.velocity.z * dt;
      
      // Apply gravity
      p.velocity.y -= 9.8 * dt * 0.5;
      p.velocity.z -= 9.8 * dt * 0.3;
      
      // Add some spread
      p.velocity.x += (Math.random() - 0.5) * 2 * dt;
      p.velocity.y += (Math.random() - 0.5) * 2 * dt;
      
      // Update age
      p.age += dt;
      
      // Shrink over time
      p.size *= 0.98;
      
      // Remove if old or small
      if (p.age > p.maxAge || p.size < 0.02) {
        e.fluidParticles.splice(i, 1);
        
        // Create puddle if it hit a surface
        if (p.position.y < -4) {
          e.puddles.push({
            position: new THREE.Vector3(p.position.x, -4.5, p.position.z),
            radius: p.size * 2,
            depth: p.size * 0.3,
            color: p.color.clone()
          });
        }
      }
    }
  }
  
  // Trigger orgasm sound
  triggerOrgasmSound(intensity) {
    this.onSound('orgasm', intensity, this.genitalia.state.arousal);
  }
  
  // Finish orgasm
  finishOrgasm() {
    const o = this.orgasm;
    const e = this.ejaculation;
    
    this.onEvent('orgasmFinished', {
      phase: o.phase,
      intensity: o.intensity,
      duration: o.duration,
      totalPulses: e.currentPulse
    });
    
    // Reset
    o.phase = 'buildup';
    o.intensity = 0;
    o.duration = 0;
    e.active = false;
    e.fluidParticles = [];
    
    this.stats.climaxCount++;
    this.stats.avgOrgasmDuration = 
      (this.stats.avgOrgasmDuration * (this.stats.climaxCount - 1) + o.duration) / this.stats.climaxCount;
    
    // Return genitalia to baseline
    this.genitalia.relax();
  }
  
  // Get current pleasure level
  getOrgasmPleasure() {
    return this.orgasm.intensity;
  }
}

// -----------------------------------------------------------------------
// Mobile Controls
// -----------------------------------------------------------------------

/**
 * Handles mobile-friendly controls with touch interface
 */
export class MobileControls {
  constructor(container, opts = {}) {
    this.container = container;
    this.onAction = opts.onAction || (() => {});
    
    this.touchPad = {
      active: false,
      origin: { x: 0, y: 0 },
      current: { x: 0, y: 0 },
      radius: 55
    };
    
    this.toggle = {
      position: 'bottom-left',
      autoFollowDirection: true,
      sensitivity: 0.5
    };
    
    this.controls = {};
    this.buildControls();
  }
  
  buildControls() {
    // Create touch pad container
    this.controls.padContainer = document.createElement('div');
    this.controls.padContainer.id = 'touch-pad';
    this.controls.padContainer.style.cssText = `
      position: fixed;
      bottom: 20px;
      left: 20px;
      width: 140px;
      height: 140px;
      z-index: 1000;
      touch-action: none;
      display: flex;
      align-items: center;
      justify-content: center;
    `;
    
    // Create main circular pad
    this.controls.pad = document.createElement('div');
    this.controls.pad.id = 'touch-pad-circle';
    this.controls.pad.style.cssText = `
      width: 110px;
      height: 110px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.15);
      backdrop-filter: blur(10px);
      border: 2px solid rgba(255, 255, 255, 0.3);
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
      transition: transform 0.1s ease;
    `;
    
    // Create knob (inner circle)
    this.controls.knob = document.createElement('div');
    this.controls.knob.id = 'touch-pad-knob';
    this.controls.knob.style.cssText = `
      width: 45px;
      height: 45px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.25);
      border: 2px solid rgba(255, 255, 255, 0.5);
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
      position: absolute;
      transform: translate(0, 0);
    `;
    
    // Create toggle button
    this.controls.toggle = document.createElement('div');
    this.controls.toggle.id = 'pleasure-toggle';
    this.controls.toggle.style.cssText = `
      position: fixed;
      bottom: 180px;
      left: 20px;
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background: linear-gradient(135deg, #ff6b6b, #ff8e8e);
      box-shadow: 0 8px 24px rgba(255, 107, 107, 0.4);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      transition: all 0.3s ease;
      z-index: 1001;
    `;
    this.controls.toggle.innerHTML = `
      <svg width="32" height="32" viewBox="0 0 24 24" fill="white">
        <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zm-5-9c2.76 0 5 2.24 5 5s-2.24 5-5 5-5-2.24-5-5 2.24-5 5-5zm10 0c2.76 0 5 2.24 5 5s-2.24 5-5 5-5-2.24-5-5 2.24-5 5-5zm-5-2c2.21 0 4 1.79 4 4s-1.79 4-4 4-4-1.79-4-4 1.79-4 4-4z"/>
      </svg>
    `;
    
    // Append elements
    this.controls.pad.appendChild(this.controls.knob);
    this.controls.padContainer.appendChild(this.controls.pad);
    this.container.appendChild(this.controls.padContainer);
    this.container.appendChild(this.controls.toggle);
    
    // Bind events
    this.bindEvents();
  }
  
  bindEvents() {
    const { pad, knob, toggle } = this.controls;
    
    // Touch pad events
    pad.addEventListener('touchstart', (e) => this.handleTouchStart(e));
    pad.addEventListener('touchmove', (e) => this.handleTouchMove(e));
    pad.addEventListener('touchend', (e) => this.handleTouchEnd(e));
    
    // Mouse events for desktop testing
    pad.addEventListener('mousedown', (e) => this.handleTouchStart(e));
    pad.addEventListener('mousemove', (e) => this.handleTouchMove(e));
    pad.addEventListener('mouseup', (e) => this.handleTouchEnd(e));
    
    // Toggle button events
    toggle.addEventListener('click', () => this.togglePleasure());
    toggle.addEventListener('touchstart', (e) => {
      e.preventDefault();
      this.togglePleasure();
    });
  }
  
  handleTouchStart(e) {
    e.preventDefault();
    this.touchPad.active = true;
    
    const touch = e.touches ? e.touches[0] : e;
    const rect = this.controls.pad.getBoundingClientRect();
    
    this.touchPad.origin.x = rect.left + rect.width / 2;
    this.touchPad.origin.y = rect.top + rect.height / 2;
    this.touchPad.current.x = touch.clientX - this.touchPad.origin.x;
    this.touchPad.current.y = touch.clientY - this.touchPad.origin.y;
    
    this.onAction('touchStart', {
      x: this.touchPad.current.x,
      y: this.touchPad.current.y,
      radius: this.touchPad.radius
    });
  }
  
  handleTouchMove(e) {
    if (!this.touchPad.active) return;
    e.preventDefault();
    
    const touch = e.touches ? e.touches[0] : e;
    const dx = touch.clientX - this.touchPad.origin.x;
    const dy = touch.clientY - this.touchPad.origin.y;
    
    // Limit to pad radius
    const distance = Math.sqrt(dx * dx + dy * dy);
    const maxDist = this.touchPad.radius - 25;
    const scale = Math.min(distance, maxDist) / distance || 1;
    
    this.touchPad.current.x = dx * scale;
    this.touchPad.current.y = dy * scale;
    
    // Update knob position
    this.controls.knob.style.transform = 
      `translate(${this.touchPad.current.x}px, ${this.touchPad.current.y}px)`;
    
    // Auto-follow direction if enabled
    if (this.toggle.autoFollowDirection) {
      this.updateTogglePosition(dx, dy);
    }
    
    this.onAction('touchMove', {
      x: this.touchPad.current.x,
      y: this.touchPad.current.y,
      angle: Math.atan2(dy, dx),
      intensity: Math.min(1, distance / maxDist)
    });
  }
  
  handleTouchEnd(e) {
    if (!this.touchPad.active) return;
    e.preventDefault();
    
    this.touchPad.active = false;
    
    // Animate knob back to center
    this.controls.knob.style.transform = 'translate(0, 0)';
    
    this.onAction('touchEnd', {
      x: this.touchPad.current.x,
      y: this.touchPad.current.y,
      direction: this.touchPad.current.x > 0 ? 'right' : 'left'
    });
  }
  
  updateTogglePosition(x, y) {
    const angle = Math.atan2(y, x);
    const distance = Math.min(Math.hypot(x, y), 100);
    
    this.controls.toggle.style.transform = `
      translate(${x * 0.3}px, ${y * 0.3}px)
      rotate(${angle}rad)
    `;
  }
  
  togglePleasure() {
    const isActive = this.controls.toggle.dataset.active === 'true';
    this.controls.toggle.dataset.active = !isActive;
    this.controls.toggle.style.background = !isActive 
      ? 'linear-gradient(135deg, #6bcb77, #84d694)'
      : 'linear-gradient(135deg, #ff6b6b, #ff8e8e)';
    
    this.onAction('pleasureToggled', {
      active: !isActive,
      timestamp: Date.now()
    });
  }
  
  // Show/hide controls
  show() {
    this.controls.padContainer.style.display = 'flex';
    this.controls.toggle.style.display = 'flex';
  }
  
  hide() {
    this.controls.padContainer.style.display = 'none';
    this.controls.toggle.style.display = 'none';
  }
  
  // Update toggle position based on direction
  updateToggleDirection(x, y) {
    const angle = Math.atan2(y, x);
    const distance = Math.hypot(x, y);
    
    // Smooth transition
    this.controls.toggle.style.transform = `
      translate(${x * this.toggle.sensitivity}px, ${y * this.toggle.sensitivity}px)
      rotate(${angle}rad)
    `;
  }
}

// -----------------------------------------------------------------------
// Utility functions
// -----------------------------------------------------------------------

// Clamp value between min and max
function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

// Skin material (MeshPhysicalMaterial: sheen for the fine-hair falloff, a
// faint clearcoat for moisture). No transmission or iridescence: skin is
// neither glass nor oil.
export function createGenitaliaMaterial(color = 0xc4917a) {
  const material = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.55,
    metalness: 0,
    clearcoat: 0.15,
    clearcoatRoughness: 0.5,
    sheen: 0.3,
    sheenColor: 0xffd2c2,
    sheenRoughness: 0.6
  });
  material.userData = { name: 'genitalia', physical: true };
  return material;
}

// Create realistic fluid material for ejaculation
export function createFluidMaterial() {
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xe8dcc5,
    roughness: 0.3,
    metalness: 0.05,
    clearcoat: 0.8,
    clearcoatRoughness: 0.2,
    transmission: 0.7,
    thickness: 1,
    ior: 1.4
  });
  
  material.userData = {
    name: 'ejaculate',
    physical: true
  };
  
  return material;
}

export { clamp };
