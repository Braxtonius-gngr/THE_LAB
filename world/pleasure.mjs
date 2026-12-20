// THE_LAB · pleasure: the body's side of the pleasure need.
//
// The mind (supabase/functions/mind) owns the *want* - desire, a need that
// drifts server-side like hunger. This file owns the *body*: arousal, the
// build, the climax, the refractory. The page feeds it what is happening (a
// touch, a stroke, the strokes of an act); it answers with what the body does -
// the anatomy engorges (the lab's `gorge`, driven through the attach-anatomy
// rebuild the same way warmth is), the breath, the heat, the sound, the
// shudder - and it calls back when something happens (an orgasm), so the page
// can let the mind know (event 'afterglow').
//
// One instance per character:
//   const p = new Pleasure({ name, sex, anat, onEvent, onSound });
//   p.setDesire(0.8); // from the mind's needs each reply
//   p.touch('thigh', 0.6); // a caress; 0-1 how much it lands
//   p.stroke(0.6); // a self-stroke
//   p.act({ mode: 'anal', position: 'bed', pace: 'fast', partner: 'player' });
//   p.stopAct();
//   p.update(dt); // every frame, after reflex.update
//   p.thrustOffset / p.thrustRoll // the page applies these to the body
//
// Nothing here is on a model call; it all runs locally. The sim is deliberately
// slow-burn: arousal fades over minutes, acts build over a few minutes of
// strokes, an orgasm is a moment, and the refractory is real (shorter when
// desire is high or openness is high).

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

// arousal gain per second at intensity 1, by kind of contact
const TOUCH = { hand: 0.020, face: 0.022, neck: 0.030, hip: 0.035, thigh: 0.038, chest: 0.026 };
// per-stroke arousal gain during an act, by mode (before position/pace/wetness)
const STROKE_GAIN = { vaginal: 0.030, anal: 0.045, fellatio: 0.052, oral: 0.052 };
// thrust frequency (Hz) and amplitude (m) by pace; position scales amplitude
const PACE = {
  slow: { freq: 0.45, amp: 0.075 },
  steady: { freq: 0.75, amp: 0.095 },
  fast: { freq: 1.05, amp: 0.115 },
};
const POSITION_AMP = {
  bed: 1.0,
  sofa: 0.9,
  standing: 0.85,
  counter: 0.95,
  spoon: 0.8,
  missionary: 1.0,
  cowgirl: 0.9,
  doggy: 1.0,
  kneeling: 0.9,
  lying: 0.85,
  sitting: 0.8,
};
const CLIMAX_AT = 0.92; // the edge, give or take a little
const isOralMode = (m) => m === 'fellatio' || m === 'oral';

export class Pleasure {
  constructor(opts = {}) {
    this.name = opts.name || '?';
    this.sex = opts.sex || {}; // { gender, orientation, penetrative, receptive, openness }
    this.anat = opts.anat || null; // attach-anatomy object (gorge/warmth)
    this.onEvent = opts.onEvent || (() => {}); // (type, data) => {}
    this.onSound = opts.onSound || (() => {}); // (kind, intensity, climax) => {}
    this.desire = clamp01(opts.desire ?? 0.3);
    this.arousal = 0.05;
    this.phase = 'calm'; // calm | aroused | building | climaxing | released
    this.wetness = 0.1; // lubrication 0-1 (matters for anal)
    this.strokes = 0;
    this.act = null; // { mode, position, partner, pace, role, startedAt }
    this.actT = 0;
    this.thrustPhase = 0;
    this.thrustOffset = 0; // metres along the facing
    this.thrustRoll = 0;
    this.headBob = 0; // radians pitch for fellatio (give role)
    this.headOffset = 0; // metres forward/back for fellatio (give role)
    this.mouthOpen = 0; // 0..1 jaw/funnel cue for fellatio (give role)
    this.refractoryUntil = 0; // ms (performance.now)
    this.gorgeNow = 0;
    this.gorgeTo = 0;
    this.lastMode = null;
    this.lastPartner = null;
    this.lastRole = null;
    this.breath = 1.0; // exposed for the face/reflex
    this._climaxJitter = Math.random() * 0.06 - 0.03;
    this._strokeAccum = 0;
    this._lastGorgeRebuild = 0;
    this._synth = new Synth();
    this.muted = false;
  }

  setDesire(d) {
    if (typeof d === 'number' && Number.isFinite(d)) this.desire = clamp01(d);
  }

  get inRefractory() {
    return performance.now() < this.refractoryUntil;
  }

  get inAct() {
    return !!this.act;
  }

  // --- stimulation (the page/mind calls these when contact happens) ---
  touch(kind, intensity = 0.6) {
    if (this.inRefractory) return;
    this.arousal = clamp01(this.arousal + (TOUCH[kind] ?? 0.025) * clamp01(intensity) * 0.1);
    this._bumpPhase();
  }

  stroke(intensity = 0.6) {
    if (this.inRefractory) return;
    this.arousal = clamp01(this.arousal + (0.05 + 0.02 * this.desire) * clamp01(intensity));
    this.strokes++;
    this._bumpPhase();
  }

  kiss(intensity = 0.6) {
    if (this.inRefractory) return;
    this.arousal = clamp01(this.arousal + 0.03 * clamp01(intensity));
    this._bumpPhase();
  }

  _bumpPhase() {
    if (this.phase === 'released' && !this.inRefractory) this.phase = 'calm';
    if (this.phase === 'climaxing') return;
    if (this.arousal >= 0.85) this.phase = 'building';
    else if (this.arousal >= 0.65) this.phase = 'aroused';
    else if (this.arousal < 0.5 && this.phase !== 'released') this.phase = 'calm';
  }

  // --- an act (intercourse, fellatio, or sustained self-pleasure) ---
  // Note: named startAct() rather than act() because `this.act` holds the active act state object.
  startAct({ mode = 'anal', position = 'bed', pace = 'steady', partner = null, role = 'receive' } = {}) {
    if (this.inRefractory) return false;
    const normMode = mode === 'oral' ? 'fellatio' : mode;
    // the mode has to work for this body
    const rec = this.sex.receptive || {};
    const canVaginal = Boolean(rec.vaginal || this.sex.gender === 'female');
    const canAnal = Boolean(rec.anal || this.sex.gender === 'male');
    if (normMode === 'vaginal' && !canVaginal) return false;
    if (normMode === 'anal' && !canAnal) return false;
    if (normMode === 'fellatio' && role === 'receive' && this.sex.penetrative === false) return false;
    const normRole = role === 'give' ? 'give' : 'receive';
    const normPos = normMode === 'fellatio' && normRole === 'give' && !position ? 'kneeling' : position;
    this.act = { mode: normMode, position: normPos, partner, pace, role: normRole, startedAt: performance.now() };
    this.actT = 0;
    this.strokes = 0;
    this.thrustPhase = 0;
    this._strokeAccum = 0;
    this.headBob = 0;
    this.headOffset = 0;
    this.mouthOpen = 0;
    this.lastMode = normMode;
    this.lastPartner = partner;
    this.lastRole = normRole;
    return true;
  }

  stopAct() {
    if (!this.act) return;
    this.act = null;
    this.actT = 0;
    this.thrustOffset = 0;
    this.thrustRoll = 0;
    this.headBob = 0;
    this.headOffset = 0;
    this.mouthOpen = 0;
  }

  // Trigger an immediate climax/ejaculation (also handy for console testing & player controls)
  climax() {
    this.arousal = 1.0;
    this.gorgeNow = 100;
    this.gorgeTo = 100;
    if (this.anat) this.anat.rebuild({ gorge: 100 });
    this._orgasm();
  }

  // --- every frame, after reflex.update ---
  update(dt) {
    dt = Math.min(dt, 0.05);
    const now = performance.now();

    // --- the act: thrust/head oscillator, strokes, per-stroke gain ---
    if (this.act) {
      this.actT += dt;
      const P = PACE[this.act.pace] || PACE.steady;
      const oral = isOralMode(this.act.mode);
      const amp = P.amp * (POSITION_AMP[this.act.position] ?? 1.0);
      this.thrustPhase += dt * P.freq * 2 * Math.PI;
      const s = Math.sin(this.thrustPhase);

      if (oral && this.act.role === 'give') {
        this.thrustOffset = 0;
        this.thrustRoll = Math.sin(this.thrustPhase * 0.5) * 0.02;
        this.headOffset = s * 0.06 * (POSITION_AMP[this.act.position] ?? 0.9);
        this.headBob = s * 0.16;
        this.mouthOpen = 0.55 + 0.35 * (0.5 + 0.5 * s);
      } else {
        this.thrustOffset = s * amp * (oral ? 0.55 : 1.0);
        this.thrustRoll = Math.sin(this.thrustPhase + 0.4) * (oral ? 0.035 : 0.06);
        this.headOffset = 0;
        this.headBob = 0;
        this.mouthOpen = 0;
      }

      // each full cycle is a stroke
      this._strokeAccum += dt * P.freq;
      while (this._strokeAccum >= 1) {
        this._strokeAccum -= 1;
        this.strokes++;
        let gain = STROKE_GAIN[this.act.mode] || 0.03;
        // anal wants warmth/patience: unprepared, it lands half
        if (this.act.mode === 'anal' && this.wetness < 0.5) gain *= 0.5;
        // giving oral builds arousal more slowly than receiving it
        if (oral && this.act.role === 'give') gain *= 0.42;
        gain *= 0.85 + 0.5 * this.desire;
        gain *= 0.8 + 0.4 * (this.sex.openness ?? 0.5);
        this.arousal = clamp01(this.arousal + gain);
        this.wetness = clamp01(this.wetness + (oral ? 0.035 : 0.02));
        if (this.strokes % 3 === 0) this._sound(oral ? 'oral' : 'stroke', 0.3 + 0.4 * this.arousal, false);
        if (this.arousal >= CLIMAX_AT + this._climaxJitter && !(oral && this.act.role === 'give')) {
          this._orgasm();
          break;
        }
      }
    } else {
      // no act: arousal fades toward a floor set by desire; refractory holds it down
      this.thrustOffset = 0;
      this.thrustRoll = 0;
      this.headOffset = 0;
      this.headBob = 0;
      this.mouthOpen = 0;
      const floor = this.inRefractory ? 0.08 : 0.05 + 0.25 * this.desire;
      const target = this.inRefractory ? 0.08 : Math.min(this.arousal, floor);
      this.arousal += (target - this.arousal) * Math.min(1, dt * 0.06);
      this.wetness = Math.max(0, this.wetness - dt * 0.01);
    }

    // --- phase, breath, sound ---
    this._bumpPhase();
    this.breath = 1 + 2.2 * this.arousal + (this.act ? 0.6 : 0);
    if (this.arousal > 0.7 && Math.random() < dt * 0.25) {
      this._sound('breath', this.arousal, false);
    }

    // --- the body: gorge eases toward arousal, rebuilt through attach-anatomy ---
    this.gorgeTo = this.arousal * 100;
    const dg = this.gorgeTo - this.gorgeNow;
    if (Math.abs(dg) >= 0.5) {
      this.gorgeNow += Math.sign(dg) * Math.min(Math.abs(dg), 14 * dt);
      if (this.anat && Math.abs(this.gorgeNow - (this.anat.params()?.gorge ?? 0)) >= 2) {
        this.anat.rebuild({ gorge: Math.round(this.gorgeNow) });
        this._lastGorgeRebuild = now;
      }
    }

    // --- heat: a working body runs warm ---
    if (this.anat && this.arousal > 0.5) this.anat.setWarmth(70 + 20 * this.arousal);
    else if (this.anat && this.arousal < 0.3) this.anat.setWarmth(55);
  }

  _orgasm() {
    const mode = this.act?.mode || this.lastMode;
    const partner = this.act?.partner || this.lastPartner;
    const role = this.act?.role || this.lastRole;
    const dur = this.act ? (performance.now() - this.act.startedAt) / 1000 : 0;
    this.phase = 'climaxing';
    this._sound('climax', 1, true);
    this.onEvent('orgasm', { mode, partner, role, strokes: this.strokes, duration_s: Math.round(dur) });
    const open = this.sex.openness ?? 0.5;
    // Fixed from 60x minutes bug to seconds (10-24s base scaled by openness)
    const refractorySec = (10 + 14 * (1 - this.desire)) * (1.25 - 0.5 * open);
    this.refractoryUntil = performance.now() + refractorySec * 1000;
    this.arousal = 0.12;
    this.phase = 'released';
    this.act = null;
    this.actT = 0;
    this.thrustOffset = 0;
    this.thrustRoll = 0;
    this.headOffset = 0;
    this.headBob = 0;
    this.mouthOpen = 0;
    this.lastMode = mode;
    this.lastPartner = partner;
    this.lastRole = role;
    this._climaxJitter = Math.random() * 0.06 - 0.03;
  }

  _sound(kind, intensity, climax) {
    if (this.muted) return;
    this.onSound(kind, intensity, climax);
    this._synth.moan(intensity, climax, kind);
  }

  setMuted(m) {
    this.muted = Boolean(m);
  }
}

// a small moan/breath/oral synth (WebAudio) - no assets, nothing to download
class Synth {
  constructor() {
    this.ctx = null;
  }

  _ctx() {
    if (!this.ctx) {
      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  moan(intensity = 0.5, climax = false, kind = 'moan') {
    const ctx = this._ctx();
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const oral = kind === 'oral';
    const dur = climax ? 1.5 : oral ? 0.24 + Math.random() * 0.14 : 0.45 + Math.random() * 0.25;
    const f0 = oral ? 115 + Math.random() * 45 : 165 + Math.random() * 55; // male register
    const osc = ctx.createOscillator();
    osc.type = oral ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(f0, t);
    osc.frequency.exponentialRampToValueAtTime(f0 * (climax ? 1.55 : oral ? 1.38 : 1.16), t + dur * 0.55);

    const vib = ctx.createOscillator();
    vib.frequency.value = oral ? 7.5 : 5.5;
    const vibG = ctx.createGain();
    vibG.gain.value = f0 * (oral ? 0.05 : 0.03);
    vib.connect(vibG);
    vibG.connect(osc.frequency);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = oral ? 420 : 720;
    bp.Q.value = oral ? 2.6 : 1.2;

    const g = ctx.createGain();
    const peak = climax ? 0.42 : oral ? 0.06 + 0.12 * intensity : 0.10 + 0.22 * intensity;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + (oral ? 0.04 : 0.06));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

    osc.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    osc.onended = () => {
      osc.disconnect();
      vib.disconnect();
      vibG.disconnect();
      bp.disconnect();
      g.disconnect();
    };
    osc.start(t);
    osc.stop(t + dur + 0.05);
    vib.start(t);
    vib.stop(t + dur + 0.05);
  }
}

// --- EjaculateFX: pulsed ballistic spurts + settling puddles (no top-level THREE import) ---
export class EjaculateFX {
  constructor({ scene, THREE, maxDrops = 160, maxPuddles = 80, floorY = 0.003 } = {}) {
    this.scene = scene;
    this.THREE = THREE;
    this.maxDrops = maxDrops;
    this.maxPuddles = maxPuddles;
    this.floorY = floorY;
    this.bursts = [];
    this.drops = [];
    this.puddles = [];

    this.dropGeo = new THREE.SphereGeometry(0.0075, 6, 5);
    this.dropMat = new THREE.MeshStandardMaterial({
      color: 0xf4f2eb,
      emissive: 0x22211e,
      emissiveIntensity: 0.25,
      roughness: 0.16,
      metalness: 0.0,
      transparent: true,
      opacity: 0.9,
    });
    this.puddleGeo = new THREE.CircleGeometry(1, 10);
    this.puddleGeo.rotateX(-Math.PI / 2);
    this._up = new THREE.Vector3(0, 1, 0);
    this._tmpP = new THREE.Vector3();
    this._tmpD = new THREE.Vector3();
    this._tmpV = new THREE.Vector3();
    this._tmpQ = new THREE.Quaternion();
  }

  // getOrigin: () => { pos: Vector3, dir: Vector3 }
  trigger(getOrigin, { pulses = 6, power = 1.0, onPulse = null, floorAt = null } = {}) {
    const now = 0;
    const schedule = [];
    let t = now;
    for (let i = 0; i < pulses; i++) {
      const k = 1 - (i / Math.max(1, pulses)) * 0.68; // initial spurts stronger, tapering down
      schedule.push({ t, power: k * power, count: Math.max(5, Math.round(16 * k)) });
      t += 0.34 + i * 0.07 + Math.random() * 0.08;
    }
    this.bursts.push({ getOrigin, schedule, elapsed: 0, idx: 0, onPulse, floorAt });
  }

  _spawnSpurt(origin, power, count, floorAt) {
    const { THREE } = this;
    const dir = origin.dir && origin.dir.lengthSq() > 1e-6 ? origin.dir.clone().normalize() : new THREE.Vector3(0, 0, -1);
    // slight upward bias so arcs read clearly even when the shaft points nearly horizontally
    dir.y += 0.28;
    dir.normalize();

    const baseSpeed = 1.05 + 0.85 * power;
    for (let i = 0; i < count; i++) {
      if (this.drops.length >= this.maxDrops) {
        const old = this.drops.shift();
        this.scene.remove(old.mesh);
      }
      const spread = (i === 0 ? 0.02 : 0.14);
      const v = dir.clone();
      v.x += (Math.random() - 0.5) * spread;
      v.y += (Math.random() - 0.5) * spread * 0.8;
      v.z += (Math.random() - 0.5) * spread;
      v.normalize().multiplyScalar(baseSpeed * (0.62 + 0.52 * Math.random()));

      const mesh = new THREE.Mesh(this.dropGeo, this.dropMat);
      mesh.position.copy(origin.pos);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      const r = (0.7 + 0.85 * Math.random()) * (0.7 + 0.4 * power);
      this.scene.add(mesh);
      this.drops.push({ mesh, vel: v, radius: r, life: 0, maxLife: 4.5, floorAt });
    }
  }

  _spawnPuddle(x, y, z, radius) {
    const { THREE } = this;
    if (this.puddles.length >= this.maxPuddles) {
      const old = this.puddles.shift();
      this.scene.remove(old.mesh);
      old.mesh.material.dispose();
    }
    const mat = new THREE.MeshStandardMaterial({
      color: 0xf4f2eb,
      emissive: 0x1c1b18,
      emissiveIntensity: 0.18,
      roughness: 0.12,
      metalness: 0.0,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.puddleGeo, mat);
    const s = 0.011 + radius * 0.012 + Math.random() * 0.008;
    mesh.position.set(x, y + 0.001 + Math.random() * 0.0005, z);
    mesh.scale.set(s * (0.85 + Math.random() * 0.35), 1, s * (0.85 + Math.random() * 0.35));
    mesh.rotation.y = Math.random() * Math.PI * 2;
    this.scene.add(mesh);
    this.puddles.push({ mesh, mat, life: 0, maxLife: 38 });
  }

  update(dt) {
    dt = Math.min(dt, 0.05);
    const G = -9.81;

    // scheduled pulses
    for (let bi = this.bursts.length - 1; bi >= 0; bi--) {
      const b = this.bursts[bi];
      b.elapsed += dt;
      while (b.idx < b.schedule.length && b.elapsed >= b.schedule[b.idx].t) {
        const s = b.schedule[b.idx++];
        const origin = b.getOrigin(this._tmpP, this._tmpD);
        if (origin?.pos) {
          this._spawnSpurt(origin, s.power, s.count, b.floorAt);
          b.onPulse?.(s.power, b.idx - 1);
        }
      }
      if (b.idx >= b.schedule.length) this.bursts.splice(bi, 1);
    }

    // ballistic droplets
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.life += dt;
      d.vel.y += G * dt;
      const drag = Math.max(0, 1 - 0.55 * dt);
      d.vel.x *= drag;
      d.vel.z *= drag;
      d.mesh.position.addScaledVector(d.vel, dt);

      const speed = d.vel.length();
      if (speed > 0.02) {
        this._tmpV.copy(d.vel).divideScalar(speed);
        this._tmpQ.setFromUnitVectors(this._up, this._tmpV);
        d.mesh.quaternion.copy(this._tmpQ);
        const stretch = Math.min(4.2, 1 + speed * 1.45);
        d.mesh.scale.set(d.radius * 0.85, d.radius * stretch, d.radius * 0.85);
      } else {
        d.mesh.scale.setScalar(d.radius);
      }

      const fy = d.floorAt ? d.floorAt(d.mesh.position.x, d.mesh.position.z) : this.floorY;
      if (d.mesh.position.y <= fy || d.life >= d.maxLife) {
        if (d.mesh.position.y <= fy) {
          this._spawnPuddle(d.mesh.position.x, fy, d.mesh.position.z, d.radius);
        }
        this.scene.remove(d.mesh);
        this.drops.splice(i, 1);
      }
    }

    // landed puddles slowly fade
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const p = this.puddles[i];
      p.life += dt;
      if (p.life > p.maxLife * 0.65) {
        const k = 1 - (p.life - p.maxLife * 0.65) / (p.maxLife * 0.35);
        p.mat.opacity = Math.max(0, 0.82 * k);
      }
      if (p.life >= p.maxLife) {
        this.scene.remove(p.mesh);
        p.mat.dispose();
        this.puddles.splice(i, 1);
      }
    }
  }

  clear() {
    this.bursts.length = 0;
    for (const d of this.drops) this.scene.remove(d.mesh);
    this.drops.length = 0;
    for (const p of this.puddles) { this.scene.remove(p.mesh); p.mat.dispose(); }
    this.puddles.length = 0;
  }

  dispose() {
    this.clear();
    this.dropGeo.dispose();
    this.dropMat.dispose();
    this.puddleGeo.dispose();
  }
}
