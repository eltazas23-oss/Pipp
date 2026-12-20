/**
 * Cinematic Hyperrealistic "Cataclysm" Meteor Power VFX Orchestrator for Umbra.
 * Replaces every toy silhouette with grounded atmospheric physics:
 *   1. Charge Ritual:
 *      - ZERO expanding red circle beneath the character! Replaced by dual counter-swirling
 *        volumetric crimson mist aura shells wrapping the monk + rising ember sparks + warm rim light.
 *      - Ground-zero target uses irregular domain-warped crimson-ash miasma pulling inward
 *        (plus subtle secondary mist markers for Tier 2+ satellite drops).
 *      - Overhead dark storm vortex torn open EXACTLY at zenith directly above the target.
 *      - Recursive Brownian-bridge fractal lightning with multi-stroke re-strike flicker.
 *   2. Pure Vertical Atmospheric Descent (dx === 0, dz === 0 for primary AND all satellites!):
 *      - Sculpted obsidian magma meteoroid + 3 shedding ablative shards
 *      - Rounded parabolic ionized bow-shock cap (blinding blue-white -> gold -> crimson)
 *      - Curl-shredded turbulent plasma wake + dense dark pyroclastic contrail
 *      - Prandtl-Glauert mid-air sonic condensation snap + unified 3-archetype spark trails.
 *   3. Multi-Stage Detonation:
 *      - Physical double-flash light signature (blue-white prompt flash -> dust dip -> amber surge)
 *      - Razor-thin Fresnel Mach condensation dome + eroded ground dust surge wall
 *      - 180-puff Perlin-Worley cauliflower mushroom cloud with internal fractal ash lightning
 *      - Direct emission into the unified 3-archetype GPU velocity-streaked SparkSystem.
 */

import * as THREE from 'three';
import {
  chargeToTier,
  consumeCataclysmLaunch,
  createCataclysmChargeState,
  pressCataclysmButton,
  releaseCataclysmButton,
  stepCataclysmCharge,
  type MeteorTierSpec,
} from './cataclysmMath';
import {
  computeVerticalDescentProgress,
  computeVerticalDropCoords,
  evaluateAuraBreath,
  evaluateDoubleFlashLight,
  evaluateLightningPhase,
  generateFractalLightning,
  generateGroundCrawlers,
} from './meteorVfxMath';
import {
  ABLAT_WAKE_FRAG,
  BOW_SHOCK_FRAG,
  BOW_SHOCK_VERT,
  buildCasterAuraGeo,
  buildParabolicBowShockGeo,
  buildTurbulentWakeGeo,
  CASTER_AURA_FRAG,
  CASTER_AURA_VERT,
  DOWNWASH_FRAG,
  DOWNWASH_VERT,
  DUST_WALL_FRAG,
  FRACTAL_BOLT_FRAG,
  FRACTAL_BOLT_VERT,
  SHOCK_DOME_FRAG,
  SHOCK_DOME_VERT,
  TARGET_MIASMA_FRAG,
  TARGET_MIASMA_VERT,
  ZENITH_VORTEX_FRAG,
} from './meteorVfxShaders';
import { buildVolcanicEjectaGeo } from './debrisGeometries';
import {
  createIncandescentRockMaterial,
  type IncandescentRockMaterialBundle,
} from './incandescentRockShader';
import { SparkKind } from './sparkSystem';
import {
  createPyroclasticSmokeMaterial,
  type PyroclasticSmokeMaterialBundle,
} from './volumetricFireShader';
import type { DestructionSystem } from './destructionSystem';

export interface MeteorSystemCallbacks {
  getGroundHeight: (x: number, z: number) => number;
  getPlayerAim: () => { px: number; pz: number; yaw: number; pitch: number };
  onLaunchAudio: (tier: number, descentSec: number) => void;
  onChargeAudio: (charge01: number, tier: number, active: boolean) => void;
  onImpactEffects: (tier: MeteorTierSpec, distance: number) => void;
}

const DROP_ALTITUDE = 94;
const MAX_PLUME = 180;
const MAX_BOLTS = 8;
const MAX_SEGS_PER_BOLT = 220;
const MAX_BOLT_SEGS = MAX_BOLTS * MAX_SEGS_PER_BOLT;
const MAX_SAT_MARKERS = 5;

interface ActiveMeteor {
  group: THREE.Group;
  rock: THREE.Mesh;
  bowShock: THREE.Mesh;
  wake: THREE.Mesh;
  shards: THREE.Mesh[];
  shardOffsets: Array<{ r: number; angle: number; speed: number; yOff: number }>;
  sonicSnapHigh: boolean;
  sonicSnapLow: boolean;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  age: number;
  delay: number;
  duration: number;
  scale: number;
  tier: MeteorTierSpec;
  isPrimary: boolean;
  impacted: boolean;
  spinAxis: THREE.Vector3;
}

interface ActiveShockwave {
  group: THREE.Group;
  dome: THREE.Mesh;
  domeMat: THREE.ShaderMaterial;
  dustRing: THREE.Mesh;
  dustMat: THREE.ShaderMaterial;
  vaporRing: THREE.Mesh;
  vaporMat: THREE.ShaderMaterial;
  x: number;
  y: number;
  z: number;
  age: number;
  maxAge: number;
  maxRadius: number;
  tier: MeteorTierSpec;
  flashPulse: number;
  isSonicSnapOnly: boolean;
}

interface PlumePuff {
  active: boolean;
  kind: 'stem' | 'cap' | 'skirt' | 'core';
  originX: number;
  originY: number;
  originZ: number;
  angle: number;
  vortexPhase: number;
  radiusBase: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  sizeStart: number;
  sizeEnd: number;
  age: number;
  maxAge: number;
  seed: number;
  heatInit: number;
  opacity: number;
  rotSpeed: number;
}

interface LightningBolt {
  active: boolean;
  age: number;
  maxAge: number;
  pulses: number;
  seed: number;
  segments: Float32Array;
  halfWidths: Float32Array;
  depths: Float32Array;
  progress: Float32Array;
  beads: Float32Array;
  segCount: number;
  originX: number;
  originY: number;
  originZ: number;
  strikeX: number;
  strikeY: number;
  strikeZ: number;
  struckGround: boolean;
  spawnGroundSparks: boolean;
}

const _zeroM4 = new THREE.Matrix4().makeScale(0, 0, 0);
const _m4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scl = new THREE.Vector3();
const _downVec = new THREE.Vector3(0, -1, 0);

export class MeteorSystem {
  public readonly group = new THREE.Group();
  public readonly meteorLight: THREE.PointLight;
  public readonly chargeState = createCataclysmChargeState();

  private readonly destruction: DestructionSystem;
  private readonly callbacks: MeteorSystemCallbacks;
  private readonly activeMeteors: ActiveMeteor[] = [];
  private readonly activeShockwaves: ActiveShockwave[] = [];

  // Act I: Organic volumetric crimson mist aura around caster (NO flat red circle!)
  private readonly casterAuraInner: THREE.Mesh;
  private readonly casterAuraOuter: THREE.Mesh;
  private readonly casterAuraInnerMat: THREE.ShaderMaterial;
  private readonly casterAuraOuterMat: THREE.ShaderMaterial;
  private readonly casterAuraLight: THREE.PointLight;

  // Act I: Ground-zero organic crimson-ash miasma + satellite drop focus markers
  private readonly targetMiasmaMesh: THREE.Mesh;
  private readonly targetMiasmaMat: THREE.ShaderMaterial;
  private readonly satMiasmaMeshes: THREE.Mesh[] = [];
  private readonly satOffsets: Array<{ dx: number; dz: number }> = [];
  private lastSatSeed = -1;

  // Act I: Atmospheric downwash whisper column & zenith storm vortex
  private readonly downwashMesh: THREE.Mesh;
  private readonly downwashMat: THREE.ShaderMaterial;
  private readonly zenithVortexMesh: THREE.Mesh;
  private readonly zenithVortexMat: THREE.ShaderMaterial;

  // Act II: Sculpted asteroid core, parabolic bow-shock cap, turbulent wake & shard geometry
  private readonly asteroidGeo: THREE.BufferGeometry;
  private readonly shardGeo: THREE.BufferGeometry;
  private readonly asteroidBundle: IncandescentRockMaterialBundle;
  private readonly asteroidMat: THREE.MeshPhysicalMaterial;
  private readonly bowShockGeo: THREE.BufferGeometry;
  private readonly wakeGeo: THREE.BufferGeometry;
  private readonly bowShockMat: THREE.ShaderMaterial;
  private readonly wakeMat: THREE.ShaderMaterial;
  private readonly domeGeo: THREE.BufferGeometry;
  private readonly waveGeo: THREE.BufferGeometry;
  private readonly noiseTex: THREE.Texture;
  private readonly shockwavePool: ActiveShockwave[] = [];

  // Act III: Volumetric cauliflower mushroom cloud pool
  private readonly plumeMesh: THREE.InstancedMesh;
  private readonly plumeAttr: THREE.InstancedBufferAttribute;
  private readonly plumeBundle: PyroclasticSmokeMaterialBundle;
  private readonly plumeMat: THREE.ShaderMaterial;
  private readonly plumes: PlumePuff[] = [];
  private plumeCursor = 0;

  // Fractal multi-stroke plasma lightning ribbons + synchronized flash light
  private readonly boltRibbonMesh: THREE.InstancedMesh;
  private readonly boltAttrA: THREE.InstancedBufferAttribute;
  private readonly boltAttrB: THREE.InstancedBufferAttribute;
  private readonly boltAttrMeta: THREE.InstancedBufferAttribute;
  private readonly boltAttrExtra: THREE.InstancedBufferAttribute;
  private readonly bolts: LightningBolt[] = [];
  private readonly boltFlashLight: THREE.PointLight;
  private ritualBoltTimer = 0;
  private wasAnyBolt = false;

  private readonly disposables: Array<{ dispose: () => void }> = [];

  private time = 0;
  private targetX = 0;
  private targetY = 0;
  private targetZ = 0;
  private lastImpactAge = 99;
  private lastImpactStrength = 0;
  private lastImpactX = 0;
  private lastImpactY = 0;
  private lastImpactZ = 0;
  private lightIntensity = 0;
  private skyGlowIntensity = 0;
  private castReleaseBurst = 0;
  private holdElapsed = 0;
  private meteorEmberTimer = 0;
  private auraEmberTimer = 0;

  constructor(destruction: DestructionSystem, callbacks: MeteorSystemCallbacks) {
    this.destruction = destruction;
    this.callbacks = callbacks;
    this.group.name = 'CataclysmMeteorSystem';

    this.noiseTex = destruction.vfxTextures.noiseAtlas;
    const smokeTex = destruction.vfxTextures.smokePuff;

    // Primary dynamic light for descending bolide & double-flash detonation
    this.meteorLight = new THREE.PointLight(0xff7224, 0, 150, 1.4);
    this.group.add(this.meteorLight);

    // Brief electric blue-white flash light pulsing strictly with fractal lightning re-strikes
    this.boltFlashLight = new THREE.PointLight(0x9bc4ff, 0, 95, 1.8);
    this.boltFlashLight.castShadow = false;
    this.group.add(this.boltFlashLight);

    // Subtle warm crimson rim light hugging the monk during charge (zero flat ground disc!)
    this.casterAuraLight = new THREE.PointLight(0xd92614, 0, 10, 2.0);
    this.casterAuraLight.castShadow = false;
    this.group.add(this.casterAuraLight);

    // ------------------------------------------------------------------
    // Act I: Dual Counter-Swirling Volumetric Crimson Mist Aura on Caster
    // ------------------------------------------------------------------
    const innerAuraGeo = buildCasterAuraGeo(1.18, 0.82, 1.08, 2.35);
    const outerAuraGeo = buildCasterAuraGeo(1.75, 1.24, 1.56, 2.85);
    const createAuraMat = (layerSign: number) =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uCharge: { value: 0 },
          uBreath: { value: 0 },
          uLayerSign: { value: layerSign },
          uNoiseTex: { value: this.noiseTex },
        },
        vertexShader: CASTER_AURA_VERT,
        fragmentShader: CASTER_AURA_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
      });

    this.casterAuraInnerMat = createAuraMat(-1.0);
    this.casterAuraOuterMat = createAuraMat(1.0);
    this.casterAuraInner = new THREE.Mesh(innerAuraGeo, this.casterAuraInnerMat);
    this.casterAuraOuter = new THREE.Mesh(outerAuraGeo, this.casterAuraOuterMat);
    this.casterAuraInner.visible = false;
    this.casterAuraOuter.visible = false;
    this.casterAuraInner.renderOrder = 10;
    this.casterAuraOuter.renderOrder = 11;
    this.group.add(this.casterAuraInner, this.casterAuraOuter);

    // ------------------------------------------------------------------
    // Act I: Organic Ground-Zero Crimson-Ash Miasma + Satellite Markers
    // ------------------------------------------------------------------
    const miasmaGeo = new THREE.PlaneGeometry(2, 2);
    miasmaGeo.rotateX(-Math.PI / 2);
    this.targetMiasmaMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCharge: { value: 0 },
        uOpacity: { value: 0 },
        uNoiseTex: { value: this.noiseTex },
      },
      vertexShader: TARGET_MIASMA_VERT,
      fragmentShader: TARGET_MIASMA_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.targetMiasmaMesh = new THREE.Mesh(miasmaGeo, this.targetMiasmaMat);
    this.targetMiasmaMesh.visible = false;
    this.targetMiasmaMesh.renderOrder = 9;
    this.group.add(this.targetMiasmaMesh);

    for (let i = 0; i < MAX_SAT_MARKERS; i++) {
      const m = new THREE.Mesh(miasmaGeo, this.targetMiasmaMat);
      m.visible = false;
      m.renderOrder = 9;
      this.group.add(m);
      this.satMiasmaMeshes.push(m);
      this.satOffsets.push({ dx: 0, dz: 0 });
    }

    // Feather-thin barometric downwash shimmer linking zenith vortex straight to target
    const dwGeo = new THREE.CylinderGeometry(1.6, 3.2, DROP_ALTITUDE, 20, 8, true);
    dwGeo.translate(0, DROP_ALTITUDE * 0.5, 0);
    this.downwashMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCharge: { value: 0 },
        uOpacity: { value: 0 },
        uNoiseTex: { value: this.noiseTex },
      },
      vertexShader: DOWNWASH_VERT,
      fragmentShader: DOWNWASH_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.downwashMesh = new THREE.Mesh(dwGeo, this.downwashMat);
    this.downwashMesh.visible = false;
    this.downwashMesh.renderOrder = 11;
    this.group.add(this.downwashMesh);

    // Overhead dark pyroclastic storm cloud vortex centered EXACTLY at zenith above target
    const vortexGeo = new THREE.PlaneGeometry(68, 68);
    vortexGeo.rotateX(Math.PI / 2);
    this.zenithVortexMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uOpen: { value: 0 },
        uNoiseTex: { value: this.noiseTex },
      },
      vertexShader: TARGET_MIASMA_VERT,
      fragmentShader: ZENITH_VORTEX_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
      side: THREE.DoubleSide,
    });
    this.zenithVortexMesh = new THREE.Mesh(vortexGeo, this.zenithVortexMat);
    this.zenithVortexMesh.visible = false;
    this.zenithVortexMesh.renderOrder = 13;
    this.group.add(this.zenithVortexMesh);

    // ------------------------------------------------------------------
    // Act II: Asteroid Core, Ablating Shards, Parabolic Bow-Shock & Wake
    // ------------------------------------------------------------------
    this.asteroidGeo = buildVolcanicEjectaGeo(777);
    this.shardGeo = buildVolcanicEjectaGeo(911);
    this.asteroidBundle = createIncandescentRockMaterial({
      crackFreq: 3.15,
      canyonDepth: 0.165,
      emissiveScale: 2.55,
      cooling: 0.0,
      isBolide: true,
      useRockMeta: true,
      useRockSeed: false,
    });
    this.asteroidMat = this.asteroidBundle.material;
    this.bowShockGeo = buildParabolicBowShockGeo();
    this.wakeGeo = buildTurbulentWakeGeo();

    this.bowShockMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.96 }, uNoiseTex: { value: this.noiseTex } },
      vertexShader: BOW_SHOCK_VERT,
      fragmentShader: BOW_SHOCK_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.wakeMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uOpacity: { value: 0.92 }, uNoiseTex: { value: this.noiseTex } },
      vertexShader: BOW_SHOCK_VERT,
      fragmentShader: ABLAT_WAKE_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor,
      blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });

    this.domeGeo = new THREE.SphereGeometry(1, 30, 18, 0, Math.PI * 2, 0, Math.PI * 0.56);
    this.waveGeo = new THREE.PlaneGeometry(2, 2);
    this.waveGeo.rotateX(-Math.PI / 2);

    // ------------------------------------------------------------------
    // Act III: Volumetric Cauliflower Mushroom Cloud Pool
    // ------------------------------------------------------------------
    const plumeGeo = new THREE.PlaneGeometry(1, 1);
    const plumeData = new Float32Array(MAX_PLUME * 4);
    this.plumeAttr = new THREE.InstancedBufferAttribute(plumeData, 4);
    this.plumeAttr.setUsage(THREE.DynamicDrawUsage);
    plumeGeo.setAttribute('aSmokeData', this.plumeAttr);
    this.plumeBundle = createPyroclasticSmokeMaterial(
      smokeTex,
      this.noiseTex,
      true,
      destruction.vfxTextures.blackbodyLut
    );
    this.plumeMat = this.plumeBundle.material;
    this.plumeMesh = new THREE.InstancedMesh(plumeGeo, this.plumeMat, MAX_PLUME);
    this.plumeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plumeMesh.frustumCulled = false;
    this.plumeMesh.renderOrder = 15;
    for (let i = 0; i < MAX_PLUME; i++) {
      this.plumeMesh.setMatrixAt(i, _zeroM4);
      this.plumes.push({
        active: false, kind: 'cap',
        originX: 0, originY: 0, originZ: 0, angle: 0, vortexPhase: 0, radiusBase: 1,
        x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0,
        sizeStart: 1, sizeEnd: 4, age: 0, maxAge: 1, seed: Math.random(),
        heatInit: 0.5, opacity: 0.9, rotSpeed: 0.5,
      });
    }
    this.plumeMesh.instanceMatrix.needsUpdate = true;
    this.group.add(this.plumeMesh);

    // ------------------------------------------------------------------
    // Fractal Tapered Multi-Stroke Plasma Lightning Ribbons
    // ------------------------------------------------------------------
    const boltGeo = new THREE.PlaneGeometry(1.0, 1.0);
    this.boltAttrA = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BOLT_SEGS * 3), 3);
    this.boltAttrB = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BOLT_SEGS * 3), 3);
    this.boltAttrMeta = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BOLT_SEGS * 3), 3);
    this.boltAttrExtra = new THREE.InstancedBufferAttribute(new Float32Array(MAX_BOLT_SEGS * 3), 3);
    this.boltAttrA.setUsage(THREE.DynamicDrawUsage);
    this.boltAttrB.setUsage(THREE.DynamicDrawUsage);
    this.boltAttrMeta.setUsage(THREE.DynamicDrawUsage);
    this.boltAttrExtra.setUsage(THREE.DynamicDrawUsage);
    boltGeo.setAttribute('aBoltA', this.boltAttrA);
    boltGeo.setAttribute('aBoltB', this.boltAttrB);
    boltGeo.setAttribute('aBoltMeta', this.boltAttrMeta);
    boltGeo.setAttribute('aBoltExtra', this.boltAttrExtra);
    const boltRibbonMat = new THREE.ShaderMaterial({
      vertexShader: FRACTAL_BOLT_VERT,
      fragmentShader: FRACTAL_BOLT_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    this.boltRibbonMesh = new THREE.InstancedMesh(boltGeo, boltRibbonMat, MAX_BOLT_SEGS);
    this.boltRibbonMesh.frustumCulled = false;
    this.boltRibbonMesh.renderOrder = 18;
    for (let i = 0; i < MAX_BOLTS; i++) {
      this.bolts.push({
        active: false,
        age: 0,
        maxAge: 0.34,
        pulses: 3,
        seed: Math.random(),
        segments: new Float32Array(MAX_SEGS_PER_BOLT * 6),
        halfWidths: new Float32Array(MAX_SEGS_PER_BOLT),
        depths: new Float32Array(MAX_SEGS_PER_BOLT),
        progress: new Float32Array(MAX_SEGS_PER_BOLT),
        beads: new Float32Array(MAX_SEGS_PER_BOLT),
        segCount: 0,
        originX: 0,
        originY: 0,
        originZ: 0,
        strikeX: 0,
        strikeY: 0,
        strikeZ: 0,
        struckGround: false,
        spawnGroundSparks: false,
      });
    }
    this.group.add(this.boltRibbonMesh);

    this.disposables.push(
      innerAuraGeo, outerAuraGeo, this.casterAuraInnerMat, this.casterAuraOuterMat,
      miasmaGeo, this.targetMiasmaMat,
      dwGeo, this.downwashMat,
      vortexGeo, this.zenithVortexMat,
      this.asteroidGeo, this.shardGeo, this.asteroidMat,
      this.bowShockGeo, this.wakeGeo, this.bowShockMat, this.wakeMat,
      this.domeGeo, this.waveGeo,
      plumeGeo, this.plumeMat,
      boltGeo, boltRibbonMat
    );
  }

  public onButtonDown(): boolean {
    const accepted = pressCataclysmButton(this.chargeState);
    if (accepted) {
      this.holdElapsed = 0;
      this.lastSatSeed = -1;
      this.updateAimTarget();
      const spec = chargeToTier(this.chargeState.charge);
      this.callbacks.onChargeAudio(this.chargeState.charge, spec.tier, true);
    }
    return accepted;
  }

  public onButtonUp(): void {
    const launchNow = releaseCataclysmButton(this.chargeState, this.holdElapsed);
    this.holdElapsed = 0;
    if (launchNow) {
      this.launchStrike();
    }
  }

  public getChargeHudState(): {
    active: boolean;
    charge: number;
    tier: number;
    tierLabel: string;
    countdownRatio: number;
    cooldownRatio: number;
    castPoseCharge: number;
    castPoseRelease: number;
  } {
    const spec = chargeToTier(this.chargeState.charge);
    return {
      active: this.chargeState.active,
      charge: this.chargeState.charge,
      tier: this.chargeState.active ? spec.tier : 0,
      tierLabel: this.chargeState.active ? spec.label : '',
      countdownRatio: this.chargeState.active ? Math.max(0, Math.min(1, this.chargeState.countdown / 1.35)) : 0,
      cooldownRatio: Math.max(0, Math.min(1, this.chargeState.cooldown / 1.1)),
      castPoseCharge: this.chargeState.active ? this.chargeState.charge : 0,
      castPoseRelease: this.castReleaseBurst,
    };
  }

  public getSkyGlow(): number {
    return this.skyGlowIntensity;
  }

  public getActiveCount(): { meteors: number; explosions: number } {
    return { meteors: this.activeMeteors.length, explosions: this.activeShockwaves.length };
  }

  private refreshSatelliteOffsets(tier: MeteorTierSpec, aim: { px: number; pz: number; yaw: number }): void {
    if (tier.tier === this.lastSatSeed) return;
    this.lastSatSeed = tier.tier;
    const fwdX = -Math.sin(aim.yaw);
    const fwdZ = -Math.cos(aim.yaw);
    for (let i = 0; i < MAX_SAT_MARKERS; i++) {
      if (i >= tier.satelliteCount) {
        this.satOffsets[i].dx = 0;
        this.satOffsets[i].dz = 0;
        continue;
      }
      const a = (i / Math.max(1, tier.satelliteCount)) * Math.PI * 2 + tier.tier * 0.61;
      const spread = tier.craterRadius * (0.62 + ((i * 37) % 10) * 0.04);
      let dx = Math.cos(a) * spread;
      let dz = Math.sin(a) * spread;
      // Keep every satellite safely forward away from the player camera
      const sx = this.targetX + dx;
      const sz = this.targetZ + dz;
      const dxP = sx - aim.px;
      const dzP = sz - aim.pz;
      const distP = Math.hypot(dxP, dzP);
      const minSafe = 20 + tier.tier * 2.0;
      if (distP < minSafe) {
        const push = distP > 0.1 ? minSafe / distP : 1;
        const safeX = aim.px + (distP > 0.1 ? dxP * push : fwdX * minSafe);
        const safeZ = aim.pz + (distP > 0.1 ? dzP * push : fwdZ * minSafe);
        dx = safeX - this.targetX;
        dz = safeZ - this.targetZ;
      }
      this.satOffsets[i].dx = dx;
      this.satOffsets[i].dz = dz;
    }
  }

  /** Launches primary meteor + Tier 2+ satellite cluster in 100% PURE VERTICAL DROP! */
  public launchStrike(overrideTier?: MeteorTierSpec): void {
    const tier = overrideTier ?? consumeCataclysmLaunch(this.chargeState);
    this.updateAimTarget();
    const aim = this.callbacks.getPlayerAim();
    this.refreshSatelliteOffsets(tier, aim);

    this.castReleaseBurst = 1.0;
    this.callbacks.onChargeAudio(0, 0, false);
    this.callbacks.onLaunchAudio(tier.tier, tier.descentDuration);

    // Primary bolide: exact zenith drop dead-center onto (targetX, targetY, targetZ)!
    const primaryDrop = computeVerticalDropCoords(this.targetX, this.targetY, this.targetZ, DROP_ALTITUDE);
    this.spawnMeteor(
      primaryDrop.startX, primaryDrop.startY, primaryDrop.startZ,
      primaryDrop.targetX, primaryDrop.targetY, primaryDrop.targetZ,
      tier,
      tier.meteorScale * 0.80,
      0,
      tier.descentDuration,
      true
    );

    // Dramatic sky-tear fractal bolt + ground crawlers striking straight down as vortex ruptures!
    this.spawnLightningBolt(
      this.targetX, this.targetY + DROP_ALTITUDE - 2, this.targetZ,
      this.targetX + (Math.random() - 0.5) * 3.5, this.targetY + 0.3, this.targetZ + (Math.random() - 0.5) * 3.5,
      11.5, 0.44, 4, true
    );

    // Flanking satellites ALSO plunge purely vertically onto their exact ground focus markers!
    for (let i = 0; i < tier.satelliteCount; i++) {
      const sx = this.targetX + this.satOffsets[i].dx;
      const sz = this.targetZ + this.satOffsets[i].dz;
      const sy = this.callbacks.getGroundHeight(sx, sz);
      const satDrop = computeVerticalDropCoords(sx, sy, sz, DROP_ALTITUDE + 4 + (i % 3) * 6);
      const satTier = chargeToTier(Math.max(0.05, (tier.tier - 2) / 5));
      this.spawnMeteor(
        satDrop.startX, satDrop.startY, satDrop.startZ,
        satDrop.targetX, satDrop.targetY, satDrop.targetZ,
        satTier,
        tier.meteorScale * (0.28 + Math.random() * 0.14),
        0.16 + i * 0.16,
        tier.descentDuration * (0.90 + Math.random() * 0.14),
        false
      );
    }
    this.lastSatSeed = -1;
  }

  private spawnMeteor(
    startX: number, startY: number, startZ: number,
    targetX: number, targetY: number, targetZ: number,
    tier: MeteorTierSpec,
    scale: number,
    delay: number,
    duration: number,
    isPrimary: boolean
  ): void {
    const group = new THREE.Group();
    const rock = new THREE.Mesh(this.asteroidGeo, this.asteroidMat);
    rock.scale.setScalar(scale * 1.12);
    group.add(rock);

    const bowShock = new THREE.Mesh(this.bowShockGeo, this.bowShockMat);
    bowShock.scale.setScalar(scale * 0.88);
    bowShock.position.y = -scale * 0.38;
    group.add(bowShock);

    const wake = new THREE.Mesh(this.wakeGeo, this.wakeMat);
    wake.scale.set(scale * 0.72, Math.max(0.85, scale * 0.78), scale * 0.72);
    wake.position.y = scale * 0.15;
    group.add(wake);

    // Shedding ablative boulder fragments orbiting & peeling behind primary bolide
    const shards: THREE.Mesh[] = [];
    const shardOffsets: Array<{ r: number; angle: number; speed: number; yOff: number }> = [];
    const shardCount = isPrimary ? 3 : 0;
    for (let i = 0; i < shardCount; i++) {
      const sh = new THREE.Mesh(this.shardGeo, this.asteroidMat);
      sh.scale.setScalar(scale * (0.16 + Math.random() * 0.14));
      group.add(sh);
      shards.push(sh);
      shardOffsets.push({
        r: scale * (1.25 + i * 0.42),
        angle: (i / shardCount) * Math.PI * 2,
        speed: 2.2 + Math.random() * 2.4,
        yOff: scale * (1.1 + i * 1.35),
      });
    }

    group.position.set(startX, startY, startZ);
    group.visible = delay <= 0;
    this.group.add(group);

    // Orientation stays exact vertical (ram nose pointing straight down -Y!)
    group.quaternion.identity();

    this.activeMeteors.push({
      group, rock, bowShock, wake, shards, shardOffsets,
      sonicSnapHigh: false, sonicSnapLow: false,
      startX, startY, startZ, targetX, targetY, targetZ,
      age: 0, delay, duration, scale, tier, isPrimary, impacted: false,
      spinAxis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(),
    });
  }

  private acquireShockwaveSlot(tier: MeteorTierSpec): ActiveShockwave {
    let sw = this.shockwavePool.pop();
    if (!sw) {
      const group = new THREE.Group();
      const domeMat = new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0.0 }, uFlash: { value: 0.0 } },
        vertexShader: SHOCK_DOME_VERT,
        fragmentShader: SHOCK_DOME_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const dome = new THREE.Mesh(this.domeGeo, domeMat);
      dome.renderOrder = 16;
      group.add(dome);

      const vaporMat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: this.time }, uOpacity: { value: 0.0 }, uColor: { value: new THREE.Color(1.05, 1.08, 1.18) }, uNoiseTex: { value: this.noiseTex } },
        vertexShader: TARGET_MIASMA_VERT,
        fragmentShader: DUST_WALL_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const vaporRing = new THREE.Mesh(this.waveGeo, vaporMat);
      vaporRing.renderOrder = 17;
      group.add(vaporRing);

      const dustMat = new THREE.ShaderMaterial({
        uniforms: { uTime: { value: this.time }, uOpacity: { value: 0.0 }, uColor: { value: new THREE.Color(0.85, 0.36, 0.14) }, uNoiseTex: { value: this.noiseTex } },
        vertexShader: TARGET_MIASMA_VERT,
        fragmentShader: DUST_WALL_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.NormalBlending,
        side: THREE.DoubleSide,
      });
      const dustRing = new THREE.Mesh(this.waveGeo, dustMat);
      dustRing.renderOrder = 16;
      group.add(dustRing);

      this.disposables.push(domeMat, vaporMat, dustMat);
      sw = {
        group, dome, domeMat, dustRing, dustMat, vaporRing, vaporMat,
        x: 0, y: 0, z: 0, age: 0, maxAge: 1, maxRadius: 1, tier,
        flashPulse: 0, isSonicSnapOnly: false,
      };
    }
    sw.group.visible = true;
    sw.tier = tier;
    sw.age = 0;
    return sw;
  }

  private spawnSonicRingSnap(x: number, y: number, z: number, radius: number, tier: MeteorTierSpec): void {
    const sw = this.acquireShockwaveSlot(tier);
    sw.group.position.set(x, y, z);
    sw.x = x; sw.y = y; sw.z = z;
    sw.dome.visible = false;
    sw.dustRing.visible = false;
    sw.vaporRing.visible = true;
    sw.vaporRing.position.y = 0;
    sw.vaporMat.uniforms.uTime.value = this.time;
    sw.vaporMat.uniforms.uOpacity.value = 0.52;
    sw.vaporMat.uniforms.uColor.value.setRGB(1.05, 1.15, 1.35);
    sw.maxAge = 0.65;
    sw.maxRadius = radius;
    sw.flashPulse = 0.5;
    sw.isSonicSnapOnly = true;
    this.group.add(sw.group);
    this.activeShockwaves.push(sw);
  }

  private spawnPlumePuff(p: Omit<PlumePuff, 'active' | 'age'>): void {
    const idx = this.plumeCursor;
    this.plumeCursor = (this.plumeCursor + 1) % MAX_PLUME;
    const slot = this.plumes[idx];
    slot.active = true;
    slot.kind = p.kind;
    slot.originX = p.originX; slot.originY = p.originY; slot.originZ = p.originZ;
    slot.angle = p.angle; slot.vortexPhase = p.vortexPhase; slot.radiusBase = p.radiusBase;
    slot.x = p.x; slot.y = p.y; slot.z = p.z;
    slot.vx = p.vx; slot.vy = p.vy; slot.vz = p.vz;
    slot.sizeStart = p.sizeStart; slot.sizeEnd = p.sizeEnd;
    slot.age = 0; slot.maxAge = p.maxAge; slot.seed = p.seed;
    slot.heatInit = p.heatInit; slot.opacity = p.opacity; slot.rotSpeed = p.rotSpeed;
  }

  private spawnLightningBolt(
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    roughness: number, maxAge: number, pulses = 3, withGroundCrawlers = false
  ): void {
    const slot = this.bolts.find((b) => !b.active) ?? this.bolts[0];
    slot.active = true;
    slot.age = 0;
    slot.maxAge = maxAge;
    slot.pulses = pulses;
    slot.seed = Math.random() * 100;
    slot.originX = 0.5 * (x0 + x1);
    slot.originY = Math.min(y0, y1) + 5.0;
    slot.originZ = 0.5 * (z0 + z1);
    slot.strikeX = x1;
    slot.strikeY = y1;
    slot.strikeZ = z1;
    slot.struckGround = false;
    slot.spawnGroundSparks = withGroundCrawlers;

    const crawlerBudget = withGroundCrawlers ? 36 : 0;
    const mainBudget = MAX_SEGS_PER_BOLT - crawlerBudget;
    const res = generateFractalLightning(
      x0, y0, z0, x1, y1, z1,
      roughness, slot.seed, mainBudget,
      slot.segments, slot.halfWidths, slot.depths,
      slot.progress, slot.beads
    );
    let totalSegs = res.segmentCount;

    if (withGroundCrawlers && totalSegs < MAX_SEGS_PER_BOLT - 8) {
      const cSegs = new Float32Array(crawlerBudget * 6);
      const cWidths = new Float32Array(crawlerBudget);
      const cDepths = new Float32Array(crawlerBudget);
      const cProg = new Float32Array(crawlerBudget);
      const cBeads = new Float32Array(crawlerBudget);
      const cRes = generateGroundCrawlers(
        x1, z1, 6.8 + Math.random() * 4.5, slot.seed + 7.3, crawlerBudget,
        this.callbacks.getGroundHeight,
        cSegs, cWidths, cDepths, cProg, cBeads
      );
      for (let k = 0; k < cRes.segmentCount && totalSegs < MAX_SEGS_PER_BOLT; k++) {
        const src = k * 6;
        const dst = totalSegs * 6;
        slot.segments[dst] = cSegs[src];
        slot.segments[dst + 1] = cSegs[src + 1];
        slot.segments[dst + 2] = cSegs[src + 2];
        slot.segments[dst + 3] = cSegs[src + 3];
        slot.segments[dst + 4] = cSegs[src + 4];
        slot.segments[dst + 5] = cSegs[src + 5];
        slot.halfWidths[totalSegs] = cWidths[k];
        slot.depths[totalSegs] = cDepths[k];
        slot.progress[totalSegs] = cProg[k];
        slot.beads[totalSegs] = cBeads[k];
        totalSegs++;
      }
    }
    slot.segCount = totalSegs;
  }

  private spawnExplosion(x: number, y: number, z: number, tier: MeteorTierSpec, isPrimary: boolean): void {
    // 1. Pooled razor-thin Fresnel condensation shock dome + eroded turbulent dust wall (ZERO shader alloc!)
    const sw = this.acquireShockwaveSlot(tier);
    sw.group.position.set(x, y, z);
    sw.x = x; sw.y = y; sw.z = z;
    sw.dome.visible = true;
    sw.domeMat.uniforms.uOpacity.value = isPrimary ? 0.86 : 0.55;
    sw.domeMat.uniforms.uFlash.value = 1.0;

    sw.vaporRing.visible = true;
    sw.vaporRing.position.y = 4.2;
    sw.vaporMat.uniforms.uTime.value = this.time;
    sw.vaporMat.uniforms.uOpacity.value = 0.58;
    sw.vaporMat.uniforms.uColor.value.setRGB(1.05, 1.08, 1.18);

    sw.dustRing.visible = true;
    sw.dustRing.position.y = 0.65;
    sw.dustMat.uniforms.uTime.value = this.time;
    sw.dustMat.uniforms.uOpacity.value = 0.82;
    sw.dustMat.uniforms.uColor.value.setRGB(0.85, 0.36, 0.14);

    sw.maxAge = 2.3 + tier.tier * 0.25;
    sw.maxRadius = tier.fireballRadius;
    sw.flashPulse = isPrimary ? 1.0 : 0.45;
    sw.isSonicSnapOnly = false;
    this.group.add(sw.group);
    this.activeShockwaves.push(sw);

    // 2. Choreographed volcanic cauliflower mushroom cloud
    const R = tier.fireballRadius;
    const scaleFactor = isPrimary ? 1.0 : 0.55;
    const coreCount = Math.round((isPrimary ? 14 : 6) * (0.7 + tier.tier * 0.14));
    const capCount = Math.round((isPrimary ? 34 : 12) * (0.75 + tier.tier * 0.15));
    const stemCount = Math.round((isPrimary ? 20 : 6) * (0.75 + tier.tier * 0.12));
    const skirtCount = Math.round((isPrimary ? 24 : 8) * (0.75 + tier.tier * 0.12));

    for (let i = 0; i < coreCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.random() * R * 0.42;
      this.spawnPlumePuff({
        kind: 'core', originX: x, originY: y, originZ: z, angle: a, vortexPhase: Math.random(), radiusBase: rr,
        x: x + Math.cos(a) * rr, y: y + 1.2 + Math.random() * R * 0.5, z: z + Math.sin(a) * rr,
        vx: Math.cos(a) * (2.6 + Math.random() * 5.0), vy: 5.5 + Math.random() * 9.5, vz: Math.sin(a) * (2.6 + Math.random() * 5.0),
        sizeStart: R * (0.52 + Math.random() * 0.34) * scaleFactor, sizeEnd: R * (1.28 + Math.random() * 0.52) * scaleFactor,
        maxAge: 2.9 + Math.random() * 2.1, seed: Math.random(), heatInit: 0.92 + Math.random() * 0.22, opacity: 0.95, rotSpeed: (Math.random() - 0.5) * 0.9,
      });
    }
    for (let i = 0; i < capCount; i++) {
      const a = (i / Math.max(1, capCount)) * Math.PI * 2 + (Math.random() - 0.5) * 0.32;
      const ringR = R * (0.52 + Math.random() * 0.62);
      this.spawnPlumePuff({
        kind: 'cap', originX: x, originY: y, originZ: z, angle: a, vortexPhase: Math.random() * 0.4, radiusBase: ringR,
        x: x + Math.cos(a) * ringR * 0.35, y: y + 1.8 + Math.random() * 2.8, z: z + Math.sin(a) * ringR * 0.35,
        vx: Math.cos(a) * (6.8 + Math.random() * 6.4) * scaleFactor, vy: (11.0 + Math.random() * 7.5) * scaleFactor, vz: Math.sin(a) * (6.8 + Math.random() * 6.4) * scaleFactor,
        sizeStart: R * (0.46 + Math.random() * 0.28) * scaleFactor, sizeEnd: R * (1.42 + Math.random() * 0.65) * scaleFactor,
        maxAge: 4.6 + Math.random() * 2.8, seed: Math.random(), heatInit: 0.48 + Math.random() * 0.48, opacity: 0.94, rotSpeed: (Math.random() - 0.5) * 1.1,
      });
    }
    for (let i = 0; i < stemCount; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = Math.random() * R * 0.34;
      this.spawnPlumePuff({
        kind: 'stem', originX: x, originY: y, originZ: z, angle: a, vortexPhase: i / Math.max(1, stemCount), radiusBase: rr,
        x: x + Math.cos(a) * rr, y: y + 0.8 + (i / Math.max(1, stemCount)) * 4.5, z: z + Math.sin(a) * rr,
        vx: Math.cos(a) * 1.5, vy: (6.8 + Math.random() * 6.2) * scaleFactor, vz: Math.sin(a) * 1.5,
        sizeStart: R * (0.42 + Math.random() * 0.20) * scaleFactor, sizeEnd: R * (1.05 + Math.random() * 0.42) * scaleFactor,
        maxAge: 4.8 + Math.random() * 2.8, seed: Math.random(), heatInit: 0.34 + Math.random() * 0.45, opacity: 0.92, rotSpeed: (Math.random() - 0.5) * 0.8,
      });
    }
    for (let i = 0; i < skirtCount; i++) {
      const a = (i / Math.max(1, skirtCount)) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const spd = (15 + Math.random() * 11) * scaleFactor;
      this.spawnPlumePuff({
        kind: 'skirt', originX: x, originY: y, originZ: z, angle: a, vortexPhase: Math.random(), radiusBase: R * 0.45,
        x: x + Math.cos(a) * R * 0.35, y: y + 0.8 + Math.random() * 1.4, z: z + Math.sin(a) * R * 0.35,
        vx: Math.cos(a) * spd, vy: 1.6 + Math.random() * 2.6, vz: Math.sin(a) * spd,
        sizeStart: R * (0.36 + Math.random() * 0.20) * scaleFactor, sizeEnd: R * (1.18 + Math.random() * 0.45) * scaleFactor,
        maxAge: 2.8 + Math.random() * 1.8, seed: Math.random(), heatInit: 0.16 + Math.random() * 0.26, opacity: 0.82, rotSpeed: (Math.random() - 0.5) * 0.6,
      });
    }

    // 3. Emit fireworks directly into the unified 3-archetype GPU velocity-streaked SparkSystem!
    const burstN = isPrimary ? 64 + tier.tier * 16 : 22;
    for (let i = 0; i < burstN; i++) {
      const a = Math.random() * Math.PI * 2;
      const elev = 0.24 + Math.random() * 1.08;
      const spd = (12 + Math.random() * 24) * (0.72 + tier.tier * 0.1);
      const r = Math.random();
      const kind = r < 0.20 ? SparkKind.AshFlake : r < 0.48 ? SparkKind.Cinder : SparkKind.Needle;
      this.destruction.emitSpark(
        kind,
        x + Math.cos(a) * 1.6,
        y + 1.0 + Math.random() * 2.4,
        z + Math.sin(a) * 1.6,
        Math.cos(a) * Math.cos(elev) * spd,
        Math.sin(elev) * spd,
        Math.sin(a) * Math.cos(elev) * spd,
        kind === SparkKind.AshFlake ? 3.2 + Math.random() * 3.0 : kind === SparkKind.Cinder ? 1.8 + Math.random() * 1.6 : 0.65 + Math.random() * 0.95,
        kind === SparkKind.AshFlake ? 0.12 + Math.random() * 0.09 : kind === SparkKind.Cinder ? 0.08 + Math.random() * 0.05 : 0.055 + Math.random() * 0.04,
        kind === SparkKind.Needle ? 2850 + Math.random() * 550 : undefined
      );
    }

    // 4. Fractal multi-pulse volcanic ash lightning crackling inside the eruption plume!
    const boltN = isPrimary ? 3 + Math.min(3, tier.tier) : 1;
    for (let i = 0; i < boltN; i++) {
      const a = Math.random() * Math.PI * 2;
      const rr = R * (0.55 + Math.random() * 0.85);
      this.spawnLightningBolt(
        x + (Math.random() - 0.5) * R * 0.45,
        y + 3 + Math.random() * R * 0.6,
        z + (Math.random() - 0.5) * R * 0.45,
        x + Math.cos(a) * rr,
        y + 12 + Math.random() * R * 1.9,
        z + Math.sin(a) * rr,
        5.8 + tier.tier * 1.4,
        0.32 + Math.random() * 0.24,
        3
      );
    }

    // Arm physical double-flash signature for primary impact
    if (isPrimary) {
      this.lastImpactAge = 0;
      this.lastImpactStrength = 44 + tier.tier * 16;
      this.lastImpactX = x;
      this.lastImpactY = y + 7.5;
      this.lastImpactZ = z;
    }
  }

  private updateAimTarget(): void {
    const aim = this.callbacks.getPlayerAim();
    const fwdX = -Math.sin(aim.yaw);
    const fwdZ = -Math.cos(aim.yaw);
    const dist = Math.max(20, Math.min(58, 34 + aim.pitch * 36));
    this.targetX = aim.px + fwdX * dist;
    this.targetZ = aim.pz + fwdZ * dist;
    this.targetY = this.callbacks.getGroundHeight(this.targetX, this.targetZ);
  }

  public update(dt: number): void {
    this.time += dt;
    this.castReleaseBurst = Math.max(0, this.castReleaseBurst - dt * 2.2);
    this.skyGlowIntensity = Math.max(0, this.skyGlowIntensity - dt * 0.36);
    this.lightIntensity = Math.max(0, this.lightIntensity - dt * 36);
    this.lastImpactAge += dt;

    this.plumeBundle.uniforms.uTime.value = this.time;
    this.asteroidBundle.update(this.time);
    this.bowShockMat.uniforms.uTime.value = this.time;
    this.wakeMat.uniforms.uTime.value = this.time;

    if (this.chargeState.holding) {
      this.holdElapsed += dt;
    }
    const autoLaunch = stepCataclysmCharge(this.chargeState, dt);
    if (autoLaunch) {
      this.holdElapsed = 0;
      this.launchStrike();
    }

    // ------------------------------------------------------------------
    // 1. Act I: Organic Crimson Mist Aura on Caster + Miasma Ground Zero
    // ------------------------------------------------------------------
    if (this.chargeState.active) {
      this.updateAimTarget();
      const aim = this.callbacks.getPlayerAim();
      const spec = chargeToTier(this.chargeState.charge);
      this.refreshSatelliteOffsets(spec, aim);
      this.callbacks.onChargeAudio(this.chargeState.charge, spec.tier, true);

      const c = this.chargeState.charge;
      const breath = evaluateAuraBreath(c, this.time);
      const casterY = this.callbacks.getGroundHeight(aim.px, aim.pz);

      // Dual counter-swirling crimson mist funnels enveloping the monk (zero flat circle!)
      this.casterAuraInner.visible = true;
      this.casterAuraOuter.visible = true;
      this.casterAuraInner.position.set(aim.px, casterY, aim.pz);
      this.casterAuraOuter.position.set(aim.px, casterY, aim.pz);
      const auraS = 0.88 + c * 0.42;
      this.casterAuraInner.scale.set(auraS, 0.78 + c * 0.38, auraS);
      this.casterAuraOuter.scale.set(auraS * 1.12, 0.82 + c * 0.48, auraS * 1.12);
      this.casterAuraInnerMat.uniforms.uTime.value = this.time;
      this.casterAuraInnerMat.uniforms.uCharge.value = c;
      this.casterAuraInnerMat.uniforms.uBreath.value = breath;
      this.casterAuraOuterMat.uniforms.uTime.value = this.time;
      this.casterAuraOuterMat.uniforms.uCharge.value = c;
      this.casterAuraOuterMat.uniforms.uBreath.value = breath;

      // Subtle warm crimson rim light hugging monk's robes
      this.casterAuraLight.position.set(aim.px, casterY + 1.15, aim.pz);
      this.casterAuraLight.intensity = 1.4 + breath * 3.8;

      // Swirling ash flakes & ember needles rising straight from around the monk's cloak
      this.auraEmberTimer -= dt;
      if (this.auraEmberTimer <= 0) {
        this.auraEmberTimer = Math.max(0.035, 0.14 - c * 0.09);
        const ang = Math.random() * Math.PI * 2;
        const rad = 0.55 + Math.random() * (0.95 + c * 0.65);
        const isFlake = Math.random() < 0.45;
        this.destruction.emitSpark(
          isFlake ? SparkKind.AshFlake : SparkKind.Needle,
          aim.px + Math.cos(ang) * rad,
          casterY + 0.12 + Math.random() * 0.55,
          aim.pz + Math.sin(ang) * rad,
          -Math.sin(ang) * (1.2 + c * 1.8),
          1.8 + c * 3.2 + Math.random() * 1.6,
          Math.cos(ang) * (1.2 + c * 1.8),
          isFlake ? 1.4 + Math.random() * 1.2 : 0.45 + Math.random() * 0.4,
          isFlake ? 0.068 + Math.random() * 0.048 : 0.032 + Math.random() * 0.022,
          isFlake ? 1480 : 2150 + c * 600
        );
      }

      // Ground-zero organic crimson-ash miasma at exact drop point
      this.targetMiasmaMesh.visible = true;
      this.targetMiasmaMesh.position.set(this.targetX, this.targetY + 0.25, this.targetZ);
      this.targetMiasmaMesh.scale.setScalar(spec.craterRadius * 1.18);
      this.targetMiasmaMat.uniforms.uTime.value = this.time;
      this.targetMiasmaMat.uniforms.uCharge.value = c;
      this.targetMiasmaMat.uniforms.uOpacity.value = 0.68 + c * 0.30;

      // Secondary subtle miasma focus markers showing exact vertical drop spots of satellites!
      for (let i = 0; i < MAX_SAT_MARKERS; i++) {
        const sm = this.satMiasmaMeshes[i];
        if (i < spec.satelliteCount) {
          const sx = this.targetX + this.satOffsets[i].dx;
          const sz = this.targetZ + this.satOffsets[i].dz;
          sm.visible = true;
          sm.position.set(sx, this.callbacks.getGroundHeight(sx, sz) + 0.22, sz);
          sm.scale.setScalar(Math.max(3.6, spec.craterRadius * 0.42));
        } else {
          sm.visible = false;
        }
      }

      // Feather-thin barometric downwash column linking zenith storm vortex to target ground
      this.downwashMesh.visible = true;
      this.downwashMesh.position.set(this.targetX, this.targetY, this.targetZ);
      this.downwashMesh.scale.set(0.72 + c * 0.52, 1, 0.72 + c * 0.52);
      this.downwashMat.uniforms.uTime.value = this.time;
      this.downwashMat.uniforms.uCharge.value = c;
      this.downwashMat.uniforms.uOpacity.value = 0.32 + c * 0.44;

      // Overhead dark storm cloud vortex centered DEAD CENTER at zenith over target!
      this.zenithVortexMesh.visible = true;
      this.zenithVortexMesh.position.set(this.targetX, this.targetY + DROP_ALTITUDE + 1.5, this.targetZ);
      this.zenithVortexMat.uniforms.uTime.value = this.time;
      this.zenithVortexMat.uniforms.uOpen.value = Math.min(1, 0.28 + c * 0.78);

      this.skyGlowIntensity = Math.max(this.skyGlowIntensity, 0.14 + c * 0.32);

      // Stepped-leader fractal lightning + ground crawlers arcing from storm eye to miasma!
      this.ritualBoltTimer -= dt;
      if (this.ritualBoltTimer <= 0) {
        this.ritualBoltTimer = 0.42 - c * 0.22;
        this.spawnLightningBolt(
          this.targetX + (Math.random() - 0.5) * 10,
          this.targetY + DROP_ALTITUDE,
          this.targetZ + (Math.random() - 0.5) * 10,
          this.targetX + (Math.random() - 0.5) * spec.craterRadius * 0.55,
          this.targetY + 0.3,
          this.targetZ + (Math.random() - 0.5) * spec.craterRadius * 0.55,
          10.8,
          0.36 + Math.random() * 0.14,
          3,
          true
        );
      }

      // Levitating glowing ash flakes pulled skyward out of the ground-zero miasma
      if (Math.random() < dt * (14 + c * 28)) {
        const a = Math.random() * Math.PI * 2;
        const rr = Math.random() * spec.craterRadius * 0.85;
        const ex = this.targetX + Math.cos(a) * rr;
        const ez = this.targetZ + Math.sin(a) * rr;
        const isFlake = Math.random() < 0.5;
        this.destruction.emitSpark(
          isFlake ? SparkKind.AshFlake : SparkKind.Needle,
          ex, this.callbacks.getGroundHeight(ex, ez) + 0.25, ez,
          (Math.random() - 0.5) * 2.2, 8 + Math.random() * 14, (Math.random() - 0.5) * 2.2,
          isFlake ? 1.8 + Math.random() * 1.4 : 0.65 + Math.random() * 0.65,
          isFlake ? 0.10 : 0.045,
          isFlake ? 1650 : 2550
        );
      }
    } else {
      this.casterAuraInner.visible = false;
      this.casterAuraOuter.visible = false;
      this.casterAuraLight.intensity = 0;
      this.targetMiasmaMesh.visible = false;
      this.downwashMesh.visible = false;
      for (let i = 0; i < MAX_SAT_MARKERS; i++) this.satMiasmaMeshes[i].visible = false;
      if (this.activeMeteors.length === 0) {
        this.zenithVortexMesh.visible = false;
      }
    }

    // ------------------------------------------------------------------
    // 2. Act II: Pure Vertical Hypervelocity Meteor Bolides
    // ------------------------------------------------------------------
    for (let i = this.activeMeteors.length - 1; i >= 0; i--) {
      const m = this.activeMeteors[i];
      if (m.delay > 0) {
        m.delay -= dt;
        if (m.delay <= 0) m.group.visible = true;
        continue;
      }
      m.age += dt;
      const t = Math.min(1, m.age / m.duration);
      const ease = computeVerticalDescentProgress(t);
      const px = m.startX; // exact vertical X!
      const py = m.startY + (m.targetY - m.startY) * ease;
      const pz = m.startZ; // exact vertical Z!

      m.group.position.set(px, py, pz);
      m.rock.rotateOnAxis(m.spinAxis, dt * 3.8);
      this.asteroidBundle.uniforms.uRamDirWorld.value.copy(_downVec);

      // Orbit & shed ablative rock fragments around primary bolide
      for (let k = 0; k < m.shards.length; k++) {
        const so = m.shardOffsets[k];
        const ang = so.angle + this.time * so.speed;
        const driftBack = so.yOff * (0.75 + ease * 1.15);
        m.shards[k].position.set(
          Math.cos(ang) * so.r * (0.85 + ease * 0.35),
          driftBack,
          Math.sin(ang) * so.r * (0.85 + ease * 0.35)
        );
        m.shards[k].rotation.x += dt * 5.2;
        m.shards[k].rotation.z += dt * 3.7;
      }

      // Dramatic Prandtl-Glauert mid-air sonic vapor snaps during vertical plunge
      if (m.isPrimary) {
        if (!m.sonicSnapHigh && ease >= 0.42) {
          m.sonicSnapHigh = true;
          this.spawnSonicRingSnap(px, py, pz, m.tier.fireballRadius * 0.65, m.tier);
        }
        if (!m.sonicSnapLow && ease >= 0.76) {
          m.sonicSnapLow = true;
          this.spawnSonicRingSnap(px, py, pz, m.tier.fireballRadius * 0.92, m.tier);
        }
        this.meteorLight.position.set(px, py - 2.5, pz);
        this.meteorLight.color.setRGB(1.0, 0.56 + ease * 0.25, 0.22 + ease * 0.45);
        this.lightIntensity = Math.max(this.lightIntensity, 16 + ease * 34);
        this.skyGlowIntensity = Math.max(this.skyGlowIntensity, 0.28 + ease * 0.42);
      }

      // Unified 3-archetype ablation sparks & dense dark pyroclastic entry contrail
      this.meteorEmberTimer -= dt;
      if (this.meteorEmberTimer <= 0) {
        this.meteorEmberTimer = 0.018;
        this.destruction.emitSpark(
          Math.random() < 0.28 ? SparkKind.Cinder : SparkKind.Needle,
          px + (Math.random() - 0.5) * m.scale * 1.45,
          py + m.scale * 0.45,
          pz + (Math.random() - 0.5) * m.scale * 1.45,
          (Math.random() - 0.5) * 11,
          16 + Math.random() * 18,
          (Math.random() - 0.5) * 11,
          0.45 + Math.random() * 0.55,
          0.065 + Math.random() * 0.045,
          3100
        );
        this.destruction.spawnSmoke(
          px + (Math.random() - 0.5) * m.scale * 0.65,
          py + m.scale * 3.4,
          pz + (Math.random() - 0.5) * m.scale * 0.65,
          (Math.random() - 0.5) * 2.2,
          1.2 + Math.random() * 2.0,
          (Math.random() - 0.5) * 2.2,
          m.scale * 2.35,
          3.8,
          5.2,
          0.86
        );
      }

      if (t >= 1 && !m.impacted) {
        m.impacted = true;
        this.group.remove(m.group);
        this.activeMeteors.splice(i, 1);

        const gy = this.callbacks.getGroundHeight(m.targetX, m.targetZ);
        this.destruction.detonate(m.targetX, m.targetZ, m.tier);
        this.spawnExplosion(m.targetX, gy, m.targetZ, m.tier, m.isPrimary);

        const aim = this.callbacks.getPlayerAim();
        const dist = Math.hypot(m.targetX - aim.px, m.targetZ - aim.pz);
        this.skyGlowIntensity = Math.min(0.95, 0.54 + m.tier.tier * 0.08);
        this.callbacks.onImpactEffects(m.tier, dist);
      }
    }

    // ------------------------------------------------------------------
    // 3. Step Shock Domes, Sonic Vapor Snaps & Eroded Ground Dust Walls
    // ------------------------------------------------------------------
    for (let i = this.activeShockwaves.length - 1; i >= 0; i--) {
      const sw = this.activeShockwaves[i];
      sw.age += dt;
      const t = Math.min(1, sw.age / sw.maxAge);
      if (t >= 1) {
        sw.group.visible = false;
        this.group.remove(sw.group);
        if (this.shockwavePool.length < 10) {
          this.shockwavePool.push(sw);
        }
        this.activeShockwaves.splice(i, 1);
        continue;
      }

      if (sw.isSonicSnapOnly) {
        sw.vaporRing.scale.setScalar(sw.maxRadius * (0.45 + Math.pow(t, 0.55) * 2.8));
        sw.vaporMat.uniforms.uTime.value = this.time;
        sw.vaporMat.uniforms.uOpacity.value = (1.0 - smoothstep01(0.0, 1.0, t)) * 0.54;
        continue;
      }

      const domeR = sw.maxRadius * (0.35 + Math.pow(t, 0.42) * 3.1);
      sw.dome.scale.set(domeR, domeR * 0.72, domeR);
      sw.domeMat.uniforms.uOpacity.value = (1.0 - smoothstep01(0.0, 0.34, t)) * sw.flashPulse * 0.88;
      sw.domeMat.uniforms.uFlash.value = Math.max(0, 1.0 - t * 3.4);

      const dustR = sw.maxRadius * (0.48 + Math.pow(t, 0.46) * 4.1);
      sw.dustRing.scale.setScalar(dustR);
      sw.dustMat.uniforms.uTime.value = this.time;
      sw.dustMat.uniforms.uOpacity.value = (1.0 - smoothstep01(0.0, 0.58, t)) * 0.82;

      const vaporR = sw.maxRadius * (0.55 + Math.pow(t, 0.54) * 3.4);
      sw.vaporRing.scale.setScalar(vaporR);
      sw.vaporRing.position.y = 3.2 + t * 14.5;
      sw.vaporMat.uniforms.uTime.value = this.time;
      sw.vaporMat.uniforms.uOpacity.value = (1.0 - smoothstep01(0.0, 0.46, t)) * 0.58;
    }

    // ------------------------------------------------------------------
    // 4. Step Volumetric Cauliflower Mushroom Cloud Puffs
    // ------------------------------------------------------------------
    const plumeData = this.plumeAttr.array as Float32Array;
    let plumeDirty = false;
    let maxPlumeIdx = -1;
    for (let i = 0; i < MAX_PLUME; i++) {
      const p = this.plumes[i];
      if (!p.active) continue;
      plumeDirty = true;
      if (i > maxPlumeIdx) maxPlumeIdx = i;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.plumeMesh.setMatrixAt(i, _zeroM4);
        plumeData[i * 4 + 3] = 0;
        continue;
      }
      const t = p.age / p.maxAge;
      const drag = Math.exp(-dt * (p.kind === 'skirt' ? 1.9 : 1.05));
      p.vx *= drag;
      p.vz *= drag;
      p.vy *= p.kind === 'skirt' ? Math.exp(-dt * 1.4) : Math.exp(-dt * 0.48);

      if (p.kind === 'cap') {
        const curlAngle = t * Math.PI * 1.15;
        const radialPush = Math.sin(curlAngle) * 5.2;
        p.vx += Math.cos(p.angle) * radialPush * dt;
        p.vz += Math.sin(p.angle) * radialPush * dt;
        p.vy += (Math.cos(curlAngle) * 4.5 + 1.2) * dt;
      } else if (p.kind === 'core') {
        p.vy += 1.6 * dt;
      } else if (p.kind === 'stem') {
        p.vy += 2.2 * dt;
      }

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const sz = p.sizeStart + (p.sizeEnd - p.sizeStart) * Math.pow(t, 0.55);
      _pos.set(p.x, p.y, p.z);
      _quat.identity();
      _scl.set(sz, sz, sz);
      _m4.compose(_pos, _quat, _scl);
      this.plumeMesh.setMatrixAt(i, _m4);

      const cool = p.kind === 'core' ? Math.pow(1 - t, 0.9) : p.kind === 'cap' ? Math.pow(1 - t, 1.35) : Math.pow(1 - t, 1.55);
      plumeData[i * 4] = p.seed;
      plumeData[i * 4 + 1] = t;
      plumeData[i * 4 + 2] = p.heatInit * cool;
      plumeData[i * 4 + 3] = p.opacity;
    }
    if (plumeDirty && maxPlumeIdx >= 0) {
      const cnt = maxPlumeIdx + 1;
      this.plumeMesh.instanceMatrix.clearUpdateRanges();
      this.plumeMesh.instanceMatrix.addUpdateRange(0, cnt * 16);
      this.plumeMesh.instanceMatrix.needsUpdate = true;
      this.plumeAttr.clearUpdateRanges();
      this.plumeAttr.addUpdateRange(0, cnt * 4);
      this.plumeAttr.needsUpdate = true;
    }

    // ------------------------------------------------------------------
    // 5. Step 4-Phase Stepped-Leader Fractal Lightning + Synced Flash Light
    // ------------------------------------------------------------------
    const arrA = this.boltAttrA.array as Float32Array;
    const arrB = this.boltAttrB.array as Float32Array;
    const arrMeta = this.boltAttrMeta.array as Float32Array;
    const arrExtra = this.boltAttrExtra.array as Float32Array;
    let anyBolt = false;
    let peakBoltFlash = 0;
    let flashX = 0, flashY = 0, flashZ = 0;

    let maxBoltIdx = -1;
    let boltDirty = false;
    for (let i = 0; i < MAX_BOLTS; i++) {
      const b = this.bolts[i];
      const segStart = i * MAX_SEGS_PER_BOLT;
      if (!b.active) {
        if (this.wasAnyBolt) {
          for (let s = 0; s < MAX_SEGS_PER_BOLT; s++) arrMeta[(segStart + s) * 3] = 0;
        }
        continue;
      }
      boltDirty = true;
      b.age += dt;
      const ph = evaluateLightningPhase(b.age, b.maxAge, b.pulses, b.seed);
      if (ph.phase === 'done') {
        b.active = false;
        for (let s = 0; s < MAX_SEGS_PER_BOLT; s++) arrMeta[(segStart + s) * 3] = 0;
        if (i > maxBoltIdx) maxBoltIdx = i;
        continue;
      }

      // Trigger electric white-blue spark splash exactly once when return stroke touches ground!
      if (!b.struckGround && ph.phase !== 'leader') {
        b.struckGround = true;
        if (b.spawnGroundSparks) {
          for (let k = 0; k < 12; k++) {
            const a = Math.random() * Math.PI * 2;
            const spd = 4.5 + Math.random() * 9.5;
            this.destruction.emitSpark(
              SparkKind.Needle,
              b.strikeX, b.strikeY + 0.18, b.strikeZ,
              Math.cos(a) * spd, 4.0 + Math.random() * 9.5, Math.sin(a) * spd,
              0.24 + Math.random() * 0.28,
              0.045 + Math.random() * 0.03,
              3750
            );
          }
        }
      }

      const boltLightStrength = ph.intensity * (0.65 + 0.85 * ph.returnFlash);
      if (boltLightStrength > peakBoltFlash) {
        peakBoltFlash = boltLightStrength;
        flashX = b.originX;
        flashY = b.originY;
        flashZ = b.originZ;
      }
      anyBolt = true;
      if (i > maxBoltIdx) maxBoltIdx = i;

      for (let s = 0; s < MAX_SEGS_PER_BOLT; s++) {
        const gi = segStart + s;
        if (s >= b.segCount) {
          arrMeta[gi * 3] = 0;
          continue;
        }
        const segProg = b.progress[s];
        // Stepped leader reveals top-to-bottom cleanly before return stroke!
        if (ph.phase === 'leader' && segProg > ph.leaderProgress) {
          arrMeta[gi * 3] = 0;
          continue;
        }
        const si = s * 6;
        arrA[gi * 3] = b.segments[si];
        arrA[gi * 3 + 1] = b.segments[si + 1];
        arrA[gi * 3 + 2] = b.segments[si + 2];
        arrB[gi * 3] = b.segments[si + 3];
        arrB[gi * 3 + 1] = b.segments[si + 4];
        arrB[gi * 3 + 2] = b.segments[si + 5];

        const depth = b.depths[s];
        // Return stroke races bottom-to-top (1 - segProg <= returnFront)
        const segReturn = ph.phase === 'return'
          ? ((1.0 - segProg) <= ph.returnFront ? ph.returnFlash : 0.15)
          : ph.returnFlash;
        const depthDim = depth === 0 ? 1.0 : depth === 1 ? 0.84 : 0.62;
        const segAlpha = ph.phase === 'afterglow'
          ? ph.intensity * (0.35 + 0.85 * b.beads[s])
          : ph.intensity * depthDim;

        arrMeta[gi * 3] = segAlpha;
        arrMeta[gi * 3 + 1] = b.halfWidths[s];
        arrMeta[gi * 3 + 2] = depth;
        arrExtra[gi * 3] = segReturn * (depth === 0 ? 1.0 : 0.55);
        arrExtra[gi * 3 + 1] = ph.beadGlow;
        arrExtra[gi * 3 + 2] = b.beads[s];
      }
    }
    this.boltRibbonMesh.visible = anyBolt;
    // Upload 0 bytes when lightning is idle; upload only active contiguous bolt slots when firing!
    if (boltDirty || this.wasAnyBolt) {
      const floatCount = anyBolt ? (maxBoltIdx + 1) * MAX_SEGS_PER_BOLT * 3 : MAX_BOLT_SEGS * 3;
      this.boltAttrMeta.clearUpdateRanges();
      this.boltAttrMeta.addUpdateRange(0, floatCount);
      this.boltAttrMeta.needsUpdate = true;
      if (anyBolt) {
        this.boltAttrA.clearUpdateRanges();
        this.boltAttrA.addUpdateRange(0, floatCount);
        this.boltAttrA.needsUpdate = true;
        this.boltAttrB.clearUpdateRanges();
        this.boltAttrB.addUpdateRange(0, floatCount);
        this.boltAttrB.needsUpdate = true;
        this.boltAttrExtra.clearUpdateRanges();
        this.boltAttrExtra.addUpdateRange(0, floatCount);
        this.boltAttrExtra.needsUpdate = true;
      }
    }
    this.wasAnyBolt = anyBolt;

    this.boltFlashLight.position.set(flashX, flashY, flashZ);
    this.boltFlashLight.intensity = peakBoltFlash * 32.0;

    // ------------------------------------------------------------------
    // 6. Physical Double-Flash Detonation Light Signature
    // ------------------------------------------------------------------
    if (this.lastImpactAge < 3.2 && this.lastImpactStrength > 0) {
      const df = evaluateDoubleFlashLight(this.lastImpactAge);
      const dfInt = df.intensity * this.lastImpactStrength;
      if (dfInt >= this.lightIntensity) {
        this.meteorLight.position.set(this.lastImpactX, this.lastImpactY, this.lastImpactZ);
        this.meteorLight.color.setRGB(df.r, df.g, df.b);
        this.meteorLight.intensity = dfInt;
      } else {
        this.meteorLight.intensity = this.lightIntensity;
      }
    } else {
      this.meteorLight.intensity = this.lightIntensity;
    }
  }

  public reset(): void {
    this.chargeState.active = false;
    this.chargeState.holding = false;
    this.chargeState.charge = 0;
    this.chargeState.countdown = 0;
    this.chargeState.cooldown = 0;
    this.castReleaseBurst = 0;
    this.skyGlowIntensity = 0;
    this.lightIntensity = 0;
    this.lastImpactAge = 99;
    this.lastSatSeed = -1;
    this.meteorLight.intensity = 0;
    this.boltFlashLight.intensity = 0;
    this.casterAuraLight.intensity = 0;
    this.casterAuraInner.visible = false;
    this.casterAuraOuter.visible = false;
    this.targetMiasmaMesh.visible = false;
    this.downwashMesh.visible = false;
    this.zenithVortexMesh.visible = false;
    this.boltRibbonMesh.visible = false;
    for (let i = 0; i < MAX_SAT_MARKERS; i++) this.satMiasmaMeshes[i].visible = false;

    for (const m of this.activeMeteors) this.group.remove(m.group);
    this.activeMeteors.length = 0;

    for (const sw of this.activeShockwaves) {
      sw.group.visible = false;
      this.group.remove(sw.group);
      if (this.shockwavePool.length < 10) {
        this.shockwavePool.push(sw);
      }
    }
    this.activeShockwaves.length = 0;

    for (let i = 0; i < MAX_PLUME; i++) {
      this.plumes[i].active = false;
      this.plumeMesh.setMatrixAt(i, _zeroM4);
    }
    this.plumeMesh.instanceMatrix.clearUpdateRanges();
    this.plumeMesh.instanceMatrix.needsUpdate = true;
    (this.plumeAttr.array as Float32Array).fill(0);
    this.plumeAttr.clearUpdateRanges();
    this.plumeAttr.needsUpdate = true;

    for (let i = 0; i < MAX_BOLTS; i++) this.bolts[i].active = false;
    this.wasAnyBolt = false;
    (this.boltAttrMeta.array as Float32Array).fill(0);
    this.boltAttrMeta.clearUpdateRanges();
    this.boltAttrMeta.needsUpdate = true;
    (this.boltAttrExtra.array as Float32Array).fill(0);
    this.boltAttrExtra.clearUpdateRanges();
    this.boltAttrExtra.needsUpdate = true;
  }

  public dispose(): void {
    this.reset();
    this.casterAuraLight.dispose();
    this.boltFlashLight.dispose();
    this.plumeMesh.dispose();
    this.boltRibbonMesh.dispose();
    for (const d of this.disposables) d.dispose();
  }
}

function smoothstep01(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}
