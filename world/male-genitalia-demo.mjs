// THE_LAB · male-genitalia-demo: Comprehensive demo of the male genitalia system
//
// This demo shows all features:
// - Realistic male genitalia anatomy
// - Self and partner pleasure interactions
// - Penetrative interactions (vaginal, anal, oral)
// - Realistic orgasms with ejaculation
// - Mobile controls with touch interface

import * as THREE from '../vendor/three/three.module.js';
import {
  Genitalia,
  PleasureInteraction,
  PenetrativeInteraction,
  OrgasmSystem,
  MobileControls,
  createGenitaliaMaterial,
  createFluidMaterial
} from './male-genitalia.mjs';

// -----------------------------------------------------------------------
// Demo Scene Setup
// -----------------------------------------------------------------------

export class GenitaliaDemo {
  constructor(scene, camera, renderer) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    
    // Setup scene
    this.setupScene();
    
    // Create systems
    this.genitalia = new Genitalia();
    this.pleasure = new PleasureInteraction(this.genitalia);
    this.penetration = new PenetrativeInteraction(this.genitalia);
    this.orgasm = new OrgasmSystem(this.genitalia);
    this.mobile = new MobileControls(document.body);
    
    // Setup integration
    this.setupIntegration();
    
    // Start demo
    this.start();
  }
  
  setupScene() {
    // Add ambient light
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
    this.scene.add(ambientLight);
    
    // Add directional light
    const dirLight = new THREE.DirectionalLight(0xffffff, 1);
    dirLight.position.set(10, 10, 10);
    this.scene.add(dirLight);
    
    // Add point lights for mood
    const pointLight1 = new THREE.PointLight(0xff6b6b, 2, 20);
    pointLight1.position.set(-5, 5, 5);
    this.scene.add(pointLight1);
    
    const pointLight2 = new THREE.PointLight(0x8e44ad, 2, 20);
    pointLight2.position.set(5, 5, 5);
    this.scene.add(pointLight2);
    
    // Add floor
    const floorGeo = new THREE.PlaneGeometry(50, 50);
    const floorMat = new THREE.MeshStandardMaterial({
      color: 0x2c2c2c,
      roughness: 0.8,
      metalness: 0.2
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -10;
    this.scene.add(floor);
    
    // Add grid
    const gridHelper = new THREE.GridHelper(50, 50, 0x444444, 0x222222);
    this.scene.add(gridHelper);
  }
  
  setupIntegration() {
    // Connect systems
    this.pleasure.onPleasure = (type, data) => this.handlePleasure(type, data);
    this.pleasure.onSound = (kind, intensity, climax) => this.handleSound(kind, intensity, climax);
    
    this.penetration.onPleasure = (type, data) => this.handlePleasure(type, data);
    this.penetration.onEvent = (type, data) => this.handleEvent(type, data);
    
    this.orgasm.onEvent = (type, data) => this.handleEvent(type, data);
    this.orgasm.onSound = (kind, intensity, climax) => this.handleSound(kind, intensity, climax);
    
    // Mobile controls integration
    this.mobile.onAction = (action, data) => this.handleMobileAction(action, data);
    
    // Setup UI
    this.setupUI();
  }
  
  setupUI() {
    // Create info panel
    this.ui = {
      info: document.createElement('div'),
      controls: document.createElement('div'),
      pleasureMeter: document.createElement('div'),
      status: document.createElement('div')
    };
    
    // Info panel
    this.ui.info.style.cssText = `
      position: fixed;
      top: 20px;
      left: 20px;
      width: 300px;
      padding: 15px;
      background: rgba(0, 0, 0, 0.7);
      color: white;
      border-radius: 10px;
      font-family: 'Segoe UI', sans-serif;
      backdrop-filter: blur(10px);
      z-index: 1000;
    `;
    
    this.ui.info.innerHTML = `
      <h2 style="margin: 0 0 10px 0;">Male Genitalia System</h2>
      <p style="margin: 5px 0; font-size: 14px;">
        <strong>Status:</strong> <span id="status">Ready</span>
      </p>
      <p style="margin: 5px 0; font-size: 14px;">
        <strong>Arousal:</strong> <span id="arousal">0.00</span>
      </p>
      <p style="margin: 5px 0; font-size: 14px;">
        <strong>Gorge:</strong> <span id="gorge">0</span>
      </p>
      <p style="margin: 5px 0; font-size: 14px;">
        <strong>Warmth:</strong> <span id="warmth">50</span>°C
      </p>
      <p style="margin: 5px 0; font-size: 14px;">
        <strong>Pleasure:</strong> <span id="pleasure">0</span>
      </p>
      <p style="margin: 5px 0; font-size: 14px;">
        <strong>Strokes:</strong> <span id="strokes">0</span>
      </p>
      <p style="margin: 5px 0; font-size: 14px;">
        <strong>Orgasms:</strong> <span id="orgasms">0</span>
      </p>
    `;
    
    // Controls panel
    this.ui.controls.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      width: 250px;
      padding: 15px;
      background: rgba(0, 0, 0, 0.7);
      color: white;
      border-radius: 10px;
      font-family: 'Segoe UI', sans-serif;
      backdrop-filter: blur(10px);
      z-index: 1000;
    `;
    
    this.ui.controls.innerHTML = `
      <h2 style="margin: 0 0 15px 0;">Controls</h2>
      <div style="margin-bottom: 15px;">
        <button id="btn-self" style="margin: 5px; padding: 8px 16px; background: #6bcb77; border: none; border-radius: 5px; color: white; cursor: pointer;">
          Self Pleasure
        </button>
        <button id="btn-partner" style="margin: 5px; padding: 8px 16px; background: #4ecdc4; border: none; border-radius: 5px; color: white; cursor: pointer;">
          Partner
        </button>
      </div>
      <div style="margin-bottom: 15px;">
        <button id="btn-oral" style="margin: 5px; padding: 8px 16px; background: #ff6b6b; border: none; border-radius: 5px; color: white; cursor: pointer;">
          Oral (Fellatio)
        </button>
        <button id="btn-anal" style="margin: 5px; padding: 8px 16px; background: #a8e6cf; border: none; border-radius: 5px; color: white; cursor: pointer;">
          Anal
        </button>
      </div>
      <div style="margin-bottom: 15px;">
        <button id="btn-orgasm" style="margin: 5px; padding: 8px 16px; background: #ff9f43; border: none; border-radius: 5px; color: white; cursor: pointer;">
          Start Orgasm
        </button>
        <button id="btn-climax" style="margin: 5px; padding: 8px 16px; background: #ff6b6b; border: none; border-radius: 5px; color: white; cursor: pointer;">
          Climax
        </button>
      </div>
      <div style="margin-bottom: 15px;">
        <button id="btn-penetration" style="margin: 5px; padding: 8px 16px; background: #54a0ff; border: none; border-radius: 5px; color: white; cursor: pointer;">
          Penetration
        </button>
        <button id="btn-exit" style="margin: 5px; padding: 8px 16px; background: #5f27cd; border: none; border-radius: 5px; color: white; cursor: pointer;">
          Exit Penetration
        </button>
      </div>
      <div>
        <button id="btn-relax" style="margin: 5px; padding: 8px 16px; background: #74b9ff; border: none; border-radius: 5px; color: white; cursor: pointer;">
          Relax
        </button>
      </div>
    `;
    
    // Pleasure meter
    this.ui.pleasureMeter.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      width: 200px;
      padding: 15px;
      background: rgba(0, 0, 0, 0.7);
      color: white;
      border-radius: 10px;
      backdrop-filter: blur(10px);
      z-index: 1000;
    `;
    
    this.ui.pleasureMeter.innerHTML = `
      <h3 style="margin: 0 0 10px 0;">Pleasure Meter</h3>
      <div style="background: rgba(255, 255, 255, 0.1); border-radius: 5px; padding: 10px;">
        <div style="display: flex; justify-content: space-between; margin-bottom: 5px;">
          <span id="pleasure-text">0%</span>
          <span id="pleasure-level">Calm</span>
        </div>
        <div style="background: rgba(255, 255, 255, 0.2); border-radius: 3px; overflow: hidden;">
          <div id="pleasure-bar" style="width: 0%; height: 15px; background: linear-gradient(90deg, #6bcb77, #ff6b6b); transition: width 0.3s ease;"></div>
        </div>
      </div>
    `;
    
    // Status panel
    this.ui.status.style.cssText = `
      position: fixed;
      bottom: 20px;
      left: 20px;
      padding: 15px;
      background: rgba(0, 0, 0, 0.7);
      color: white;
      border-radius: 10px;
      backdrop-filter: blur(10px);
      z-index: 1000;
    `;
    
    this.ui.status.innerHTML = `
      <h3 style="margin: 0 0 10px 0;">Current Status</h3>
      <p style="margin: 5px 0;"><strong>Phase:</strong> <span id="current-phase">buildup</span></p>
      <p style="margin: 5px 0;"><strong>Intensity:</strong> <span id="current-intensity">0.00</span></p>
      <p style="margin: 5px 0;"><strong>Ejaculation:</strong> <span id="ejaculation-status">Inactive</span></p>
    `;
    
    // Append all UI elements
    document.body.appendChild(this.ui.info);
    document.body.appendChild(this.ui.controls);
    document.body.appendChild(this.ui.pleasureMeter);
    document.body.appendChild(this.ui.status);
    
    // Bind buttons
    this.bindButtons();
  }
  
  bindButtons() {
    const { btnSelf, btnPartner, btnOral, btnAnal, btnOrgasm, btnClimax, btnPenetration, btnExit, btnRelax } = this.ui.controls;
    
    btnSelf.addEventListener('click', () => {
      this.pleasure.startInteraction({ type: 'self', method: 'hand', location: 'shaft' });
      this.updateUI();
    });
    
    btnPartner.addEventListener('click', () => {
      this.pleasure.startInteraction({ type: 'partner', method: 'hand', location: 'shaft' });
      this.updateUI();
    });
    
    btnOral.addEventListener('click', () => {
      this.pleasure.startInteraction({ type: 'oral', method: 'mouth', location: 'glans' });
      this.updateUI();
    });
    
    btnAnal.addEventListener('click', () => {
      this.pleasure.startInteraction({ type: 'anal', method: 'hand', location: 'sac' });
      this.updateUI();
    });
    
    btnOrgasm.addEventListener('click', () => {
      this.orgasm.startOrgasm({ intensity: 0.6, totalPulses: 160 });
      this.updateUI();
    });
    
    btnClimax.addEventListener('click', () => {
      this.orgasm.triggerOrgasmSound(1.0);
      this.updateUI();
    });
    
    btnPenetration.addEventListener('click', () => {
      this.penetration.startPenetration({ type: 'vaginal', partner: 'player', rhythm: 0.75, amplitude: 0.1 });
      this.updateUI();
    });
    
    btnExit.addEventListener('click', () => {
      this.penetration.exitPenetration();
      this.updateUI();
    });
    
    btnRelax.addEventListener('click', () => {
      this.genitalia.relax();
      this.updateUI();
    });
  }
  
  handlePleasure(type, data) {
    console.log('Pleasure:', type, data);
    this.updateUI();
  }
  
  handleSound(kind, intensity, climax) {
    console.log('Sound:', kind, intensity, climax);
    
    // Play appropriate sound effect
    if (kind === 'stroke') {
      this.playSoundEffect('stroke', intensity);
    } else if (kind === 'contraction') {
      this.playSoundEffect('contraction', intensity);
    } else if (kind === 'ejaculation') {
      this.playSoundEffect('ejaculation', intensity);
    } else if (kind === 'orgasm') {
      this.playSoundEffect('orgasm', intensity);
    }
  }
  
  handleEvent(type, data) {
    console.log('Event:', type, data);
    
    if (type === 'orgasmStarted') {
      this.ui.status.querySelector('#current-phase').textContent = 'buildup';
    } else if (type === 'orgasmFinished') {
      this.ui.status.querySelector('#current-phase').textContent = 'aftermath';
    } else if (type === 'ejaculationPulse') {
      this.ui.status.querySelector('#ejaculation-status').textContent = `Pulse ${data.pulseNumber}/${data.totalPulses}`;
    }
  }
  
  handleMobileAction(action, data) {
    console.log('Mobile action:', action, data);
    
    if (action === 'touchStart') {
      this.pleasure.startInteraction({ type: 'self', method: 'hand', location: 'shaft' });
    } else if (action === 'touchMove') {
      const intensity = data.intensity;
      this.pleasure.stroke(intensity);
    } else if (action === 'touchEnd') {
      this.pleasure.stopInteraction();
    } else if (action === 'pleasureToggled') {
      if (data.active) {
        this.pleasure.startInteraction({ type: 'self', method: 'hand', location: 'shaft' });
      } else {
        this.pleasure.stopInteraction();
      }
    }
    
    this.updateUI();
  }
  
  playSoundEffect(kind, intensity) {
    // Placeholder for sound effects
    // In a real implementation, you'd use Web Audio API
    console.log(`Playing ${kind} sound with intensity ${intensity}`);
  }
  
  updateUI() {
    const g = this.genitalia;
    const p = this.pleasure;
    const o = this.orgasm;
    
    // Update info panel
    document.getElementById('arousal').textContent = g.state.arousal.toFixed(2);
    document.getElementById('gorge').textContent = g.state.gorge;
    document.getElementById('warmth').textContent = g.state.warmth.toFixed(1);
    document.getElementById('pleasure').textContent = p.stats.totalPleasure.toFixed(2);
    document.getElementById('strokes').textContent = p.stats.strokes;
    document.getElementById('orgasms').textContent = o.stats.climaxCount;
    
    // Update pleasure meter
    const pleasureLevel = this.getPleasureLevel(g.state.arousal);
    document.getElementById('pleasure-text').textContent = `${(g.state.arousal * 100).toFixed(0)}%`;
    document.getElementById('pleasure-level').textContent = pleasureLevel;
    document.getElementById('pleasure-bar').style.width = `${g.state.arousal * 100}%`;
    
    // Update status panel
    document.getElementById('current-intensity').textContent = o.orgasm.intensity.toFixed(2);
  }
  
  getPleasureLevel(arousal) {
    if (arousal < 0.2) return 'Calm';
    if (arousal < 0.4) return 'Aroused';
    if (arousal < 0.6) return 'Building';
    if (arousal < 0.8) return 'Climaxing';
    return 'Released';
  }
  
  start() {
    // Animation loop
    const clock = new THREE.Clock();
    let lastTime = 0;
    
    const animate = () => {
      requestAnimationFrame(animate);
      
      const dt = clock.getDelta();
      
      // Update genitalia physics
      this.updateGenitaliaPhysics(dt);
      
      // Update pleasure interaction
      if (this.pleasure.interaction.type !== 'none') {
        const strokeRate = this.pleasure.interaction.rhythm;
        if (Math.random() < strokeRate * dt) {
          this.pleasure.stroke(1.0);
        }
      }
      
      // Update penetration
      if (this.penetration.partner.state !== 'idle') {
        this.penetration.thrust(dt);
      }
      
      // Update orgasm
      if (this.orgasm.orgasm.phase !== 'buildup' || this.orgasm.orgasm.intensity > 0) {
        this.orgasm.updateOrgasm(dt);
        this.orgasm.updateFluidParticles(dt);
      }
      
      // Update fluid particles
      if (this.orgasm.ejaculation.active) {
        this.orgasm.updateFluidParticles(dt);
      }
      
      // Update UI
      this.updateUI();
      
      lastTime = Date.now();
    };
    
    animate();
  }
  
  updateGenitaliaPhysics(dt) {
    const g = this.genitalia;
    
    // Update sac physics
    g.sac.physics.jiggle += (Math.random() - 0.5) * 0.05 * dt;
    g.sac.position.y += Math.sin(Date.now() * 0.002) * 0.01 * dt;
    
    // Update lobe physics
    g.lobes.left.position.x += Math.sin(Date.now() * 0.003) * 0.005 * dt;
    g.lobes.right.position.x += Math.cos(Date.now() * 0.003) * 0.005 * dt;
    
    // Update shaft based on arousal
    const arousalFactor = g.state.arousal;
    g.shaft.position.y += (g.state.gorge - g.shaft.position.y) * 0.1 * dt;
    g.shaft.rotation.x += (g.state.gorge * 0.02 - g.shaft.rotation.x) * 0.1 * dt;
  }
  
  // Get measurements for debugging
  getMeasurements() {
    return this.genitalia.getMeasurements();
  }
}

// -----------------------------------------------------------------------
// Helper functions
// -----------------------------------------------------------------------

// Create demo scene
export function createDemoScene(scene, camera, renderer) {
  return new GenitaliaDemo(scene, camera, renderer);
}

// Export everything
export default GenitaliaDemo;
