import { gamePause } from '../pauseControl';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { buildRuinedCity } from './city';
import { createEnemyAssetLibrary, EnemyType } from './enemies';
import { applyMechaTierVisuals, createMechaSquad } from './mechs';
import { createParticleSystems } from './particles';
import { SciFiSoundManager } from './sound';
import { BannerState, ComboMultiplier, HudSnapshot, MechaTier, TIER_LABELS } from './types';

// Pre-allocated math helpers (zero GC inside animation loop)
const UP_VEC = new THREE.Vector3(0, 1, 0);
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _moveVec = new THREE.Vector3();
const _tempDir = new THREE.Vector3();
const _tempVec = new THREE.Vector3();
const _toPlayer = new THREE.Vector3();
const _flankOffset = new THREE.Vector3();
const _desiredValkPos = new THREE.Vector3();
const _toDesired = new THREE.Vector3();
const _barrelOffset = new THREE.Vector3();
const _muzzlePos = new THREE.Vector3();
const _bowOffset = new THREE.Vector3();
const _bowMuzzle = new THREE.Vector3();
const _funnelCenter = new THREE.Vector3();
const _missileOffset = new THREE.Vector3();
const _missilePos = new THREE.Vector3();
const _baseFwd = new THREE.Vector3();

type ProjectileKind = 'ion' | 'arrow' | 'missile' | 'funnel';

interface EnemyEntity {
  type: EnemyType;
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  scoreVal: number;
  damage: number;
  animPart: THREE.Group | null;
  warningRing: THREE.Mesh | null;
  beacon: THREE.Mesh | null;
  priming: boolean;
  fuseTimer: number;
  attackCd: number;
  bossLaserCd: number;
  flashTimer: number;
  dead?: boolean;
}

interface PlayerBullet {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  speed: number;
  damage: number;
  kind: ProjectileKind;
  pierce: boolean;
  homing: boolean;
  aoeRadius: number;
  life: number;
  hitSet: Set<EnemyEntity> | null;
}

interface EnemyBullet {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  damage: number;
  life: number;
}

interface GoldenCore {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  wireRing: THREE.Mesh;
  pos: THREE.Vector3;
  life: number;
}

interface OrbitalStrike {
  group: THREE.Group;
  outerRing: THREE.Mesh;
  innerRing: THREE.Mesh;
  beamMesh: THREE.Mesh;
  coreBeam: THREE.Mesh;
  shockwave: THREE.Mesh;
  pos: THREE.Vector3;
  timer: number;
  fired: boolean;
}

interface ShockExplosion {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  geo: THREE.RingGeometry;
  life: number;
  maxLife: number;
  maxRadius: number;
}

interface ExplosiveCanister {
  group: THREE.Group;
  coreBand: THREE.Mesh;
  beaconLight: THREE.PointLight;
  pos: THREE.Vector3;
  radius: number;
  detonated: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onBanner: (banner: BannerState) => void;
  onWebglError: (message: string) => void;
}

export interface Spt1GameController {
  isGameOver: () => boolean;
  toggleAimMode: () => void;
  toggleAudio: () => void;
  triggerEmergencyUpgrade: () => void;
  triggerOrbitalStrike: () => void;
  restartGame: () => void;
  dispose: () => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function rotateAngleTowards(current: number, target: number, maxStep: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  if (Math.abs(diff) <= maxStep) return target;
  return current + Math.sign(diff) * maxStep;
}

export function createSpt1GameEngine(
  container: HTMLElement,
  callbacks: EngineCallbacks
): Spt1GameController {
  const isSoftwareGl = detectSoftwareWebGL();
  const sfx = new SciFiSoundManager();

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
  } catch {
    callbacks.onWebglError('無法初始化 WebGL 3D 渲染器，請確認瀏覽器已啟用硬體加速。');
    return {
      isGameOver: () => true,
      toggleAimMode: () => {},
      toggleAudio: () => {},
      triggerEmergencyUpgrade: () => {},
      triggerOrbitalStrike: () => {},
      restartGame: () => {},
      dispose: () => {},
    };
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.12;
  renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
  renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
  renderer.shadowMap.enabled = !isSoftwareGl;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x101820);
  scene.fog = new THREE.FogExp2(0x101820, 0.0155);

  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  const envTarget = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = envTarget.texture;
  pmremGenerator.dispose();

  const aspect = (container.clientWidth || window.innerWidth) / (container.clientHeight || window.innerHeight);
  const camera = new THREE.PerspectiveCamera(52, aspect, 0.1, 240);
  camera.position.set(0, 17, 22);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.065;
  controls.minDistance = 7;
  controls.maxDistance = 52;
  controls.maxPolarAngle = Math.PI / 2 - 0.08;
  controls.minPolarAngle = 0.2;
  controls.enablePan = false;
  controls.target.set(0, 1.2, 0);

  // Balanced 3-Point Studio Lighting Rig
  const hemiLight = new THREE.HemisphereLight(0x6ba6c8, 0x161c24, 0.85);
  scene.add(hemiLight);

  const dirLight = new THREE.DirectionalLight(0xc2e6ff, 1.35);
  dirLight.position.set(22, 36, 18);
  dirLight.castShadow = !isSoftwareGl;
  dirLight.shadow.mapSize.width = 2048;
  dirLight.shadow.mapSize.height = 2048;
  dirLight.shadow.camera.near = 5;
  dirLight.shadow.camera.far = 95;
  const shadowBounds = 30;
  dirLight.shadow.camera.left = -shadowBounds;
  dirLight.shadow.camera.right = shadowBounds;
  dirLight.shadow.camera.top = shadowBounds;
  dirLight.shadow.camera.bottom = -shadowBounds;
  dirLight.shadow.bias = -0.0005;
  dirLight.shadow.normalBias = 0.02;
  scene.add(dirLight);

  const rimLight = new THREE.DirectionalLight(0x00d8ff, 0.55);
  rimLight.position.set(-24, 18, -22);
  scene.add(rimLight);

  // Dynamic PointLight Pool
  const dynamicLights: { light: THREE.PointLight; life: number; maxLife: number; intensity: number }[] = [];
  for (let i = 0; i < 5; i++) {
    const pl = new THREE.PointLight(0x00f0ff, 0, 14, 1.8);
    scene.add(pl);
    dynamicLights.push({ light: pl, life: 0, maxLife: 0.15, intensity: 0 });
  }

  function spawnFlashLight(
    x: number,
    y: number,
    z: number,
    color = 0x00f0ff,
    intensity = 3.5,
    distance = 12,
    duration = 0.14
  ) {
    let chosen = dynamicLights[0];
    for (const item of dynamicLights) {
      if (item.life <= 0) {
        chosen = item;
        break;
      }
      if (item.life < chosen.life) chosen = item;
    }
    chosen.light.color.setHex(color);
    chosen.light.position.set(x, y, z);
    chosen.light.distance = distance;
    chosen.intensity = intensity;
    chosen.life = duration;
    chosen.maxLife = duration;
    chosen.light.intensity = intensity;
  }

  const cityHandle = buildRuinedCity(scene, renderer);
  const particles = createParticleSystems(scene);
  const mechs = createMechaSquad(scene);

  // Manual Aim Holographic Reticle
  const reticleGeo = new THREE.RingGeometry(0.45, 0.65, 24);
  reticleGeo.rotateX(-Math.PI / 2);
  const reticleMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.78,
    side: THREE.DoubleSide,
  });
  const reticleMesh = new THREE.Mesh(reticleGeo, reticleMat);
  reticleMesh.position.y = 0.08;
  reticleMesh.visible = false;
  scene.add(reticleMesh);

  // Shared Projectile & Enemy Assets
  const ionBeamGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.35, 6);
  ionBeamGeo.rotateX(Math.PI / 2);
  const ionBeamMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });

  const missileGeo = new THREE.ConeGeometry(0.14, 0.72, 6);
  missileGeo.rotateX(Math.PI / 2);
  const missileMat = new THREE.MeshBasicMaterial({ color: 0x55ffff });

  const arrowGeo = new THREE.CylinderGeometry(0.045, 0.09, 1.9, 6);
  arrowGeo.rotateX(Math.PI / 2);
  const arrowMat = new THREE.MeshBasicMaterial({ color: 0x33ffff });

  const funnelLaserGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.95, 5);
  funnelLaserGeo.rotateX(Math.PI / 2);
  const funnelLaserMat = new THREE.MeshBasicMaterial({ color: 0xffd54f });

  const enemyLaserGeo = new THREE.CylinderGeometry(0.11, 0.11, 1.4, 6);
  enemyLaserGeo.rotateX(Math.PI / 2);
  const enemyLaserMat = new THREE.MeshBasicMaterial({ color: 0xff2a55 });

  const enemyAssets = createEnemyAssetLibrary();

  // Shared Explosive Canister Materials & Geometries
  const canisterBodyGeo = new THREE.CylinderGeometry(0.42, 0.46, 1.35, 12);
  const canisterCapGeo = new THREE.CylinderGeometry(0.48, 0.48, 0.14, 12);
  const canisterValveGeo = new THREE.CylinderGeometry(0.14, 0.18, 0.22, 8);
  const canisterRingGeo = new THREE.TorusGeometry(0.46, 0.045, 6, 16);
  canisterRingGeo.rotateX(Math.PI / 2);
  const canisterHazardRingGeo = new THREE.RingGeometry(0.55, 0.68, 24);
  canisterHazardRingGeo.rotateX(-Math.PI / 2);

  const canisterMetalMat = new THREE.MeshStandardMaterial({ color: 0x8f1d24, roughness: 0.42, metalness: 0.68 });
  const canisterTrimMat = new THREE.MeshStandardMaterial({ color: 0x222830, roughness: 0.35, metalness: 0.85 });
  const canisterCoreMat = new THREE.MeshBasicMaterial({ color: 0xff8811 });
  const canisterGroundMat = new THREE.MeshBasicMaterial({
    color: 0xff5500,
    transparent: true,
    opacity: 0.45,
    side: THREE.DoubleSide,
  });

  const enemies: EnemyEntity[] = [];
  const playerBullets: PlayerBullet[] = [];
  const enemyBullets: EnemyBullet[] = [];
  const goldenCores: GoldenCore[] = [];
  const orbitalStrikes: OrbitalStrike[] = [];
  const explosions: ShockExplosion[] = [];
  const canisters: ExplosiveCanister[] = [];
  let canisterSpawnTimer = 4.5;

  const state = {
    hp: 100,
    maxHp: 100,
    score: 0,
    wave: 1,
    tier: 1 as MechaTier,
    maxTierReached: 1 as MechaTier,
    overclockEnergy: 0,
    overclockThreshold: 100,
    autoAim: true,
    gameOver: false,
    orbitalCooldown: 0,
    orbitalMaxCooldown: 16,
    gunnerFireCd: 0,
    missileSalvoCd: 0,
    valkyrieFireCd: 0,
    waveSpawnRemaining: 0,
    waveSpawnTimer: 0,
    waveDelayTimer: 0,
    shakePower: 0,
    bossActive: false,
    bossHpPct: 100,
    comboCount: 0,
    comboMultiplier: 1 as ComboMultiplier,
    comboTimer: 0,
    comboMaxTimer: 3.0,
  };

  let bannerTimer = 0;

  function showBanner(title: string, subtitle = '', tone: BannerState['tone'] = 'cyan') {
    bannerTimer = 2.6;
    callbacks.onBanner({ title, subtitle, tone, visible: true });
  }

  function emitHud() {
    callbacks.onHudUpdate({
      hp: state.hp,
      maxHp: state.maxHp,
      score: state.score,
      wave: state.wave,
      tier: state.tier,
      maxTierReached: state.maxTierReached,
      overclockEnergy: state.overclockEnergy,
      overclockThreshold: state.overclockThreshold,
      autoAim: state.autoAim,
      orbitalCooldown: state.orbitalCooldown,
      orbitalMaxCooldown: state.orbitalMaxCooldown,
      audioEnabled: sfx.isEnabled(),
      gameOver: state.gameOver,
      bossActive: state.bossActive,
      bossHpPct: state.bossHpPct,
      comboCount: state.comboCount,
      comboMultiplier: state.comboMultiplier,
      comboTimer: state.comboTimer,
      comboMaxTimer: state.comboMaxTimer,
    });
  }

  function registerComboHit() {
    if (state.gameOver) return;
    state.comboCount += 1;
    state.comboTimer = state.comboMaxTimer;
    if (state.comboCount >= 30) state.comboMultiplier = 8;
    else if (state.comboCount >= 15) state.comboMultiplier = 4;
    else if (state.comboCount >= 5) state.comboMultiplier = 2;
    else state.comboMultiplier = 1;
  }

  function resetCombo() {
    if (state.comboCount !== 0 || state.comboMultiplier !== 1 || state.comboTimer !== 0) {
      state.comboCount = 0;
      state.comboMultiplier = 1;
      state.comboTimer = 0;
    }
  }

  function createEnemy(type: EnemyType, x: number, z: number) {
    let hp = 36;
    let speed = 6.2;
    let radius = 0.75;
    let scoreVal = 50;
    let damage = 8;
    const waveScale = 1 + (state.wave - 1) * 0.16;

    if (type === 'dog') {
      hp = Math.round(36 * waveScale);
      speed = 6.2 + Math.min(2.8, state.wave * 0.18);
      radius = 0.75;
      scoreVal = 50;
      damage = 8;
    } else if (type === 'bomber') {
      hp = Math.round(90 * waveScale);
      speed = 4.2 + Math.min(1.8, state.wave * 0.12);
      radius = 0.95;
      scoreVal = 110;
      damage = 22;
    } else {
      hp = Math.round(1450 * (1 + Math.floor(state.wave / 3) * 0.65));
      speed = 2.4;
      radius = 2.2;
      scoreVal = 1200;
      damage = 25;
      state.bossActive = true;
      state.bossHpPct = 100;
    }

    const { group, animPart, warningRing, beacon } = enemyAssets.buildEnemyMesh(type, !isSoftwareGl);
    group.position.set(x, 0, z);

    scene.add(group);
    enemies.push({
      type,
      mesh: group,
      pos: group.position,
      vel: new THREE.Vector3(),
      hp,
      maxHp: hp,
      speed,
      radius,
      scoreVal,
      damage,
      animPart,
      warningRing,
      beacon,
      priming: false,
      fuseTimer: 0.9,
      attackCd: 1.5,
      bossLaserCd: 2.0,
      flashTimer: 0,
    });
  }

  function spawnGoldenCore(x: number, z: number) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const coreMesh = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.62, 0),
      new THREE.MeshBasicMaterial({ color: 0xffd24c })
    );
    coreMesh.position.y = 1.25;

    const wireRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.9, 0.06, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0xffae00 })
    );
    wireRing.position.y = 1.25;

    const pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.75, 18, 16, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xffc833,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
    );
    pillar.position.y = 9;

    const light = new THREE.PointLight(0xffbe2e, 2.8, 14);
    light.position.y = 1.6;

    group.add(coreMesh, wireRing, pillar, light);
    scene.add(group);
    goldenCores.push({ group, coreMesh, wireRing, pos: group.position, life: 30 });

    showBanner('金色超頻能源核心出現', '操控機甲靠近拾取以進化武裝！', 'gold');
  }

  const CANISTER_EXPLOSION_RADIUS = 5.0;

  function spawnExplosiveCanister(x?: number, z?: number) {
    let cx = x;
    let cz = z;
    if (cx === undefined || cz === undefined) {
      const playerPos = mechs.gunner.root.position;
      for (let attempt = 0; attempt < 12; attempt++) {
        const tx = (Math.random() - 0.5) * 36;
        const tz = (Math.random() - 0.5) * 36;
        const dx = tx - playerPos.x;
        const dz = tz - playerPos.z;
        if (dx * dx + dz * dz < 25) continue;
        let overlaps = false;
        for (const c of canisters) {
          if ((c.pos.x - tx) ** 2 + (c.pos.z - tz) ** 2 < 16) {
            overlaps = true;
            break;
          }
        }
        if (!overlaps) {
          cx = tx;
          cz = tz;
          break;
        }
      }
      if (cx === undefined || cz === undefined) {
        cx = (Math.random() - 0.5) * 36;
        cz = (Math.random() - 0.5) * 36;
      }
    }

    const group = new THREE.Group();
    group.position.set(cx, 0, cz);

    const body = new THREE.Mesh(canisterBodyGeo, canisterMetalMat);
    body.position.y = 0.72;
    body.castShadow = !isSoftwareGl;
    body.receiveShadow = true;

    const baseCap = new THREE.Mesh(canisterCapGeo, canisterTrimMat);
    baseCap.position.y = 0.08;

    const topCap = new THREE.Mesh(canisterCapGeo, canisterTrimMat);
    topCap.position.y = 1.4;

    const valve = new THREE.Mesh(canisterValveGeo, canisterTrimMat);
    valve.position.y = 1.56;

    const coreBand = new THREE.Mesh(canisterRingGeo, canisterCoreMat);
    coreBand.position.y = 0.85;

    const hazardRing = new THREE.Mesh(canisterHazardRingGeo, canisterGroundMat);
    hazardRing.position.y = 0.03;

    const beaconLight = new THREE.PointLight(0xff6a00, 1.4, 6);
    beaconLight.position.y = 1.2;

    group.add(body, baseCap, topCap, valve, coreBand, hazardRing, beaconLight);
    scene.add(group);

    canisters.push({
      group,
      coreBand,
      beaconLight,
      pos: group.position,
      radius: 0.65,
      detonated: false,
    });
  }

  function detonateCanister(canister: ExplosiveCanister, triggeredByPlayer: boolean) {
    if (canister.detonated) return;
    canister.detonated = true;

    const cx = canister.pos.x;
    const cz = canister.pos.z;
    scene.remove(canister.group);

    sfx.playExplosion(1.45);
    particles.spawnBurst(cx, 1.1, cz, 56, 0xff6a00, 13, 0.65);
    particles.spawnBurst(cx, 1.4, cz, 32, 0xffd24c, 10, 0.5);
    spawnShockRing(cx, cz, 0xff6a00, CANISTER_EXPLOSION_RADIUS);
    spawnFlashLight(cx, 2.0, cz, 0xff6622, 6.5, 18, 0.35);
    state.shakePower = Math.max(state.shakePower, 0.45);

    const blastDamage = Math.round(240 * (1 + (state.wave - 1) * 0.12));
    let hitEnemyCount = 0;

    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.dead) continue;
      const dist = e.pos.distanceTo(canister.pos);
      if (dist <= CANISTER_EXPLOSION_RADIUS + e.radius) {
        hitEnemyCount++;
        const falloff = dist <= 2.5 ? 1.0 : 0.78;
        damageEnemy(e, Math.round(blastDamage * falloff), 0xff6a00);
      }
    }

    if (triggeredByPlayer && hitEnemyCount > 0) {
      registerComboHit();
    }

    // Chain-detonate nearby canisters within the 5-meter blast radius
    for (let i = canisters.length - 1; i >= 0; i--) {
      const other = canisters[i];
      if (!other.detonated && other !== canister) {
        if (other.pos.distanceTo(canister.pos) <= CANISTER_EXPLOSION_RADIUS) {
          detonateCanister(other, triggeredByPlayer);
        }
      }
    }
  }

  function evolveMecha(newTier: MechaTier) {
    state.tier = Math.min(3, newTier) as MechaTier;
    if (state.tier > state.maxTierReached) state.maxTierReached = state.tier;
    applyMechaTierVisuals(mechs, state.tier);
    sfx.playUpgradeChord();

    const p = mechs.gunner.root.position;
    particles.spawnBurst(p.x, 1.5, p.z, 90, 0xffbe2e, 14, 0.9);
    particles.spawnBurst(p.x, 1.5, p.z, 60, 0x00f0ff, 11, 0.8);
    spawnFlashLight(p.x, 2.5, p.z, 0xffbe2e, 6, 22, 0.45);
    state.hp = Math.min(state.maxHp, state.hp + 35);
    state.shakePower = Math.max(state.shakePower, 0.45);

    if (state.tier === 2) {
      showBanner('機甲進化：Mk.II 超頻重裝型', '解鎖肩載電漿砲 3 連發 & 雙刃光弓 3 向穿透箭雨！', 'gold');
    } else if (state.tier === 3) {
      showBanner('終極進化：Mk.III 終極泰坦神裝', '5 連發電漿 + 追蹤飛彈 + 7 向光翼箭雨 + 4 浮遊砲全彈發射！', 'gold');
    }
    emitHud();
  }

  function spawnPlayerProjectile(opts: {
    x: number;
    y: number;
    z: number;
    dir: THREE.Vector3;
    speed: number;
    damage: number;
    kind: ProjectileKind;
    pierce?: boolean;
    homing?: boolean;
    aoeRadius?: number;
  }) {
    let mesh: THREE.Mesh;
    if (opts.kind === 'ion') mesh = new THREE.Mesh(ionBeamGeo, ionBeamMat);
    else if (opts.kind === 'arrow') mesh = new THREE.Mesh(arrowGeo, arrowMat);
    else if (opts.kind === 'missile') mesh = new THREE.Mesh(missileGeo, missileMat);
    else mesh = new THREE.Mesh(funnelLaserGeo, funnelLaserMat);

    mesh.position.set(opts.x, opts.y, opts.z);
    mesh.lookAt(opts.x + opts.dir.x, opts.y + opts.dir.y, opts.z + opts.dir.z);
    scene.add(mesh);

    playerBullets.push({
      mesh,
      pos: mesh.position,
      vel: opts.dir.clone().normalize().multiplyScalar(opts.speed),
      speed: opts.speed,
      damage: opts.damage,
      kind: opts.kind,
      pierce: Boolean(opts.pierce),
      homing: Boolean(opts.homing),
      aoeRadius: opts.aoeRadius ?? 0,
      life: opts.kind === 'missile' ? 2.4 : 1.35,
      hitSet: opts.pierce ? new Set() : null,
    });
  }

  function spawnEnemyLaser(x: number, y: number, z: number, dir: THREE.Vector3, speed = 15, damage = 11) {
    const mesh = new THREE.Mesh(enemyLaserGeo, enemyLaserMat);
    mesh.position.set(x, y, z);
    mesh.lookAt(x + dir.x, y + dir.y, z + dir.z);
    scene.add(mesh);
    enemyBullets.push({
      mesh,
      pos: mesh.position,
      vel: dir.clone().normalize().multiplyScalar(speed),
      damage,
      life: 2.8,
    });
  }

  function spawnShockRing(x: number, z: number, colorHex: number, maxRadius: number) {
    const geo = new THREE.RingGeometry(0.4, 0.85, 24);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 0.12, z);
    scene.add(mesh);
    explosions.push({ mesh, mat, geo, life: 0.28, maxLife: 0.28, maxRadius });
  }

  function damageEnemy(enemy: EnemyEntity, dmg: number, hitColor = 0x00f0ff) {
    enemy.hp -= dmg;
    enemy.flashTimer = 0.08;
    if (enemy.hp <= 0 && !enemy.dead) {
      enemy.dead = true;
      state.score += enemy.scoreVal * state.comboMultiplier;

      if (state.tier < 3) {
        state.overclockEnergy += enemy.type === 'boss' ? 100 : enemy.type === 'bomber' ? 14 : 7;
        if (state.overclockEnergy >= state.overclockThreshold && goldenCores.length === 0) {
          state.overclockEnergy = 0;
          spawnGoldenCore(
            THREE.MathUtils.clamp(enemy.pos.x, -18, 18),
            THREE.MathUtils.clamp(enemy.pos.z, -18, 18)
          );
        }
      }

      if (enemy.type === 'boss') {
        state.bossActive = false;
        sfx.playExplosion(1.6);
        particles.spawnBurst(enemy.pos.x, 2.5, enemy.pos.z, 110, 0xff5522, 14, 0.9);
        particles.spawnBurst(enemy.pos.x, 2.5, enemy.pos.z, 70, 0xffbe2e, 11, 0.8);
        spawnFlashLight(enemy.pos.x, 3, enemy.pos.z, 0xff6622, 6, 22, 0.45);
        state.shakePower = Math.max(state.shakePower, 0.6);
        spawnGoldenCore(
          THREE.MathUtils.clamp(enemy.pos.x, -18, 18),
          THREE.MathUtils.clamp(enemy.pos.z, -18, 18)
        );
      } else {
        sfx.playExplosion(0.8);
        particles.spawnBurst(enemy.pos.x, 0.9, enemy.pos.z, 22, hitColor, 8, 0.42);
        spawnFlashLight(enemy.pos.x, 1.2, enemy.pos.z, hitColor, 2.5, 9, 0.12);
      }
      scene.remove(enemy.mesh);
    }
  }

  function damagePlayer(amount: number) {
    if (state.gameOver) return;
    state.hp = Math.max(0, state.hp - amount);
    state.shakePower = Math.max(state.shakePower, 0.32);
    resetCombo();
    const p = mechs.gunner.root.position;
    particles.spawnBurst(p.x, 1.2, p.z, 18, 0xff2a55, 7, 0.35);
    if (state.hp <= 0) {
      state.gameOver = true;
    }
    emitHud();
  }

  function findGunnerTarget(origin: THREE.Vector3): EnemyEntity | null {
    let best: EnemyEntity | null = null;
    let bestScore = -Infinity;
    for (const e of enemies) {
      if (e.dead) continue;
      const dist = origin.distanceTo(e.pos);
      if (dist > 23.5) continue;
      let priority = 10;
      if (e.type === 'bomber') priority = 48;
      else if (e.type === 'boss') priority = 40;
      const score = priority + (24 - dist) * 2.6;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }

  function findValkyrieBestPiercingDir(origin: THREE.Vector3): THREE.Vector3 | null {
    if (enemies.length === 0) return null;
    let bestDir: THREE.Vector3 | null = null;
    let bestScore = -Infinity;

    for (const e1 of enemies) {
      if (e1.dead) continue;
      const dx = e1.pos.x - origin.x;
      const dz = e1.pos.z - origin.z;
      const dist1Sq = dx * dx + dz * dz;
      if (dist1Sq > 900 || dist1Sq < 0.01) continue;

      const invLen = 1 / Math.sqrt(dist1Sq);
      const dirX = dx * invLen;
      const dirZ = dz * invLen;

      let lineScore = 0;
      for (const e2 of enemies) {
        if (e2.dead) continue;
        const vx = e2.pos.x - origin.x;
        const vz = e2.pos.z - origin.z;
        const proj = vx * dirX + vz * dirZ;
        if (proj > 0 && proj < 32) {
          const perpSq = vx * vx + vz * vz - proj * proj;
          const hitRad = e2.radius + 0.9;
          if (perpSq <= hitRad * hitRad) {
            const w = e2.type === 'boss' ? 3.2 : e2.type === 'bomber' ? 2.0 : 1.25;
            lineScore += w - proj * 0.012;
          }
        }
      }

      if (lineScore > bestScore) {
        bestScore = lineScore;
        if (!bestDir) bestDir = new THREE.Vector3();
        bestDir.set(dirX, 0, dirZ);
      }
    }
    return bestDir;
  }

  function startWave(waveNum: number) {
    state.wave = waveNum;
    const isBossWave = waveNum % 3 === 0;
    state.waveSpawnRemaining = 6 + waveNum * 3;
    state.waveSpawnTimer = 0.4;

    if (isBossWave) {
      const angle = Math.random() * Math.PI * 2;
      createEnemy('boss', Math.cos(angle) * 22, Math.sin(angle) * 22);
      showBanner(`WAVE ${waveNum} — BOSS 警報`, 'SPT-1 失控巨型機甲破牆而出！', 'danger');
    } else {
      showBanner(`WAVE ${waveNum}`, '機械變異獸潮正在逼近 SPT-1 防線', 'cyan');
    }
    emitHud();
  }

  function spawnWaveEnemy() {
    const angle = Math.random() * Math.PI * 2;
    const dist = 22.5 + Math.random() * 2;
    const x = THREE.MathUtils.clamp(Math.cos(angle) * dist, -23.2, 23.2);
    const z = THREE.MathUtils.clamp(Math.sin(angle) * dist, -23.2, 23.2);
    const bomberChance = Math.min(0.38, 0.14 + state.wave * 0.03);
    createEnemy(Math.random() < bomberChance ? 'bomber' : 'dog', x, z);
  }

  // Input & Raycasting
  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.0);
  const manualAimPoint = new THREE.Vector3(0, 1, 8);
  let isPointerDown = false;
  let pointerDownPos = { x: 0, y: 0 };
  let isDraggingCamera = false;
  const keys: Record<string, boolean> = {};

  function updateManualAimPoint(clientX: number, clientY: number) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointerNDC.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNDC.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNDC, camera);
    raycaster.ray.intersectPlane(aimPlane, manualAimPoint);
    reticleMesh.position.set(manualAimPoint.x, 0.08, manualAimPoint.z);
  }

  const onPointerDown = (e: PointerEvent) => {
    sfx.unlock();
    if (e.button === 0) {
      isPointerDown = true;
      isDraggingCamera = false;
      pointerDownPos = { x: e.clientX, y: e.clientY };
      updateManualAimPoint(e.clientX, e.clientY);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    updateManualAimPoint(e.clientX, e.clientY);
    if (isPointerDown) {
      const dx = e.clientX - pointerDownPos.x;
      const dy = e.clientY - pointerDownPos.y;
      if (dx * dx + dy * dy > 64) {
        isDraggingCamera = true;
      }
    }
  };

  const onPointerUp = () => {
    isPointerDown = false;
    isDraggingCamera = false;
  };

  const onKeyDown = (e: KeyboardEvent) => {
    sfx.unlock();
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (k === 'q') toggleAimMode();
    if (k === 'e') triggerEmergencyUpgrade();
    if (k === 'm') toggleAudio();
    if (e.code === 'Space') {
      e.preventDefault();
      triggerOrbitalStrike();
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys[e.key.toLowerCase()] = false;
  };

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };

  const onContextLost = (e: Event) => {
    e.preventDefault();
    callbacks.onWebglError('WebGL 繪圖裝置暫時中斷，請重新整理頁面恢復畫面。');
  };

  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('resize', onResize);

  // Actions
  function toggleAimMode() {
    sfx.unlock();
    state.autoAim = !state.autoAim;
    reticleMesh.visible = !state.autoAim;
    showBanner(
      state.autoAim ? '自動智慧鎖敵啟動' : '滑鼠手動瞄準模式',
      state.autoAim ? '高靈敏 AI 自動追蹤鎖定威脅目標' : '移動滑鼠鎖定地面並點擊左鍵開火',
      'cyan'
    );
    emitHud();
  }

  function toggleAudio() {
    sfx.unlock();
    sfx.setEnabled(!sfx.isEnabled());
    emitHud();
  }

  function triggerEmergencyUpgrade() {
    sfx.unlock();
    if (state.gameOver) return;
    if (state.tier === 1 && state.score >= 500) {
      state.score -= 500;
      evolveMecha(2);
    } else if (state.tier === 2 && state.score >= 1200) {
      state.score -= 1200;
      evolveMecha(3);
    } else if (state.tier === 3 && state.score >= 600) {
      state.score -= 600;
      state.hp = Math.min(state.maxHp, state.hp + 45);
      state.orbitalCooldown = Math.max(0, state.orbitalCooldown - 6);
      sfx.playUpgradeChord();
      const p = mechs.gunner.root.position;
      particles.spawnBurst(p.x, 1.4, p.z, 55, 0x00f0ff, 10, 0.6);
      showBanner('泰坦機體超載修復', '防線完整度恢復 +45%，衛星冷卻縮減！', 'gold');
      emitHud();
    }
  }

  function triggerOrbitalStrike() {
    sfx.unlock();
    if (state.gameOver || state.orbitalCooldown > 0) return;

    const targetPos = new THREE.Vector3();
    if (!state.autoAim) {
      targetPos.set(manualAimPoint.x, 0, manualAimPoint.z);
    } else if (enemies.length > 0) {
      let bestEnemy = enemies[0];
      let bestScore = -1;
      for (const e1 of enemies) {
        let count = 0;
        for (const e2 of enemies) {
          if (e1.pos.distanceToSquared(e2.pos) < 49) count += e2.type === 'boss' ? 4 : 1;
        }
        if (count > bestScore) {
          bestScore = count;
          bestEnemy = e1;
        }
      }
      targetPos.copy(bestEnemy.pos).setY(0);
    } else {
      targetPos.copy(mechs.gunner.root.position).setY(0);
    }

    state.orbitalCooldown = state.orbitalMaxCooldown;
    sfx.playOrbitalCharge();

    const group = new THREE.Group();
    group.position.copy(targetPos);

    const outerGeo = new THREE.RingGeometry(6.8, 7.3, 48);
    outerGeo.rotateX(-Math.PI / 2);
    const outerRing = new THREE.Mesh(
      outerGeo,
      new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    outerRing.position.y = 0.08;

    const innerGeo = new THREE.RingGeometry(2.8, 3.2, 32);
    innerGeo.rotateX(-Math.PI / 2);
    const innerRing = new THREE.Mesh(
      innerGeo,
      new THREE.MeshBasicMaterial({ color: 0x88ffff, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
    );
    innerRing.position.y = 0.09;

    const beamMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(2.6, 3.2, 46, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x00f0ff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    beamMesh.position.y = 23;

    const coreBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.3, 46, 16),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })
    );
    coreBeam.position.y = 23;

    const shockGeo = new THREE.RingGeometry(0.5, 1.2, 36);
    shockGeo.rotateX(-Math.PI / 2);
    const shockwave = new THREE.Mesh(
      shockGeo,
      new THREE.MeshBasicMaterial({ color: 0x00f0ff, transparent: true, opacity: 0, side: THREE.DoubleSide })
    );
    shockwave.position.y = 0.14;

    group.add(outerRing, innerRing, beamMesh, coreBeam, shockwave);
    scene.add(group);

    orbitalStrikes.push({
      group,
      outerRing,
      innerRing,
      beamMesh,
      coreBeam,
      shockwave,
      pos: targetPos,
      timer: 0,
      fired: false,
    });

    showBanner('軌道衛星鎖定完成', '高能離子光柱將於 1 秒後降臨！', 'cyan');
    emitHud();
  }

  function restartGame() {
    sfx.unlock();
    enemies.forEach((e) => scene.remove(e.mesh));
    enemies.length = 0;
    playerBullets.forEach((b) => scene.remove(b.mesh));
    playerBullets.length = 0;
    enemyBullets.forEach((b) => scene.remove(b.mesh));
    enemyBullets.length = 0;
    goldenCores.forEach((c) => scene.remove(c.group));
    goldenCores.length = 0;
    orbitalStrikes.forEach((o) => scene.remove(o.group));
    orbitalStrikes.length = 0;
    explosions.forEach((ex) => {
      scene.remove(ex.mesh);
      ex.geo.dispose();
      ex.mat.dispose();
    });
    explosions.length = 0;
    canisters.forEach((c) => scene.remove(c.group));
    canisters.length = 0;
    canisterSpawnTimer = 4.5;

    state.hp = 100;
    state.score = 0;
    state.tier = 1;
    state.maxTierReached = 1;
    state.overclockEnergy = 0;
    state.orbitalCooldown = 0;
    state.gameOver = false;
    state.shakePower = 0;
    state.bossActive = false;
    state.bossHpPct = 100;
    resetCombo();

    mechs.gunner.root.position.set(0, 0, 0);
    mechs.valkyrie.root.position.set(-1.8, 0, -1.2);
    controls.target.set(0, 1.2, 0);
    camera.position.set(0, 17, 22);
    applyMechaTierVisuals(mechs, 1);

    for (let i = 0; i < 4; i++) {
      spawnExplosiveCanister();
    }
    startWave(1);
    emitHud();
  }

  // Pre-warm shaders once on GPU devices
  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  const clock = new THREE.Clock();
  let elapsedTotal = 0;
  let hudTick = 0;
  let frameId = 0;
  let disposed = false;

  for (let i = 0; i < 4; i++) {
    spawnExplosiveCanister();
  }
  startWave(1);

  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const syncState = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (syncState === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 80);
    }
  }

  function tick() {
    if (disposed) return;

    const dt = Math.min(clock.getDelta(), 0.05);

    // 暫停中只畫面、不推進遊戲
    if (gamePause.isPaused()) {
      renderer.render(scene, camera);
      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
      return;
    }

    elapsedTotal += dt;

    cityHandle.update(elapsedTotal);
    particles.update(dt, elapsedTotal);

    for (const dl of dynamicLights) {
      if (dl.life > 0) {
        dl.life -= dt;
        dl.light.intensity = dl.intensity * Math.max(0, dl.life / dl.maxLife);
      } else {
        dl.light.intensity = 0;
      }
    }

    if (bannerTimer > 0) {
      bannerTimer -= dt;
      if (bannerTimer <= 0) {
        callbacks.onBanner({ title: '', subtitle: '', tone: 'cyan', visible: false });
      }
    }

    if (!state.gameOver) {
      // Combo timer decay
      if (state.comboTimer > 0) {
        state.comboTimer -= dt;
        if (state.comboTimer <= 0) {
          resetCombo();
        }
      }

      // Periodic explosive canister spawning (up to 7 active on arena)
      canisterSpawnTimer -= dt;
      if (canisterSpawnTimer <= 0) {
        canisterSpawnTimer = 6.5;
        if (canisters.length < 7) {
          spawnExplosiveCanister();
        }
      }
      for (let ci = canisters.length - 1; ci >= 0; ci--) {
        const c = canisters[ci];
        if (c.detonated) {
          canisters.splice(ci, 1);
          continue;
        }
        const pulse = 1 + Math.sin(elapsedTotal * 6 + ci) * 0.08;
        c.coreBand.scale.set(pulse, pulse, 1);
        c.beaconLight.intensity = 1.1 + Math.sin(elapsedTotal * 7 + ci) * 0.45;
      }

      // A. Camera-relative WASD Gunner movement
      camera.getWorldDirection(_camForward);
      _camForward.y = 0;
      _camForward.normalize();
      _camRight.crossVectors(_camForward, UP_VEC).normalize();

      _moveVec.set(0, 0, 0);
      if (keys['w'] || keys['arrowup']) _moveVec.add(_camForward);
      if (keys['s'] || keys['arrowdown']) _moveVec.sub(_camForward);
      if (keys['d'] || keys['arrowright']) _moveVec.add(_camRight);
      if (keys['a'] || keys['arrowleft']) _moveVec.sub(_camRight);

      const gunner = mechs.gunner;
      const moveSpeed = state.tier === 3 ? 9.6 : state.tier === 2 ? 8.8 : 8.2;

      if (_moveVec.lengthSq() > 0.001) {
        _moveVec.normalize();
        const dx = _moveVec.x * moveSpeed * dt;
        const dz = _moveVec.z * moveSpeed * dt;

        const oldX = gunner.root.position.x;
        const oldZ = gunner.root.position.z;
        gunner.root.position.x = THREE.MathUtils.clamp(oldX + dx, -22.2, 22.2);
        gunner.root.position.z = THREE.MathUtils.clamp(oldZ + dz, -22.2, 22.2);

        const actualDx = gunner.root.position.x - oldX;
        const actualDz = gunner.root.position.z - oldZ;
        camera.position.x += actualDx;
        camera.position.z += actualDz;
        controls.target.x += actualDx;
        controls.target.z += actualDz;

        const targetLegAngle = Math.atan2(_moveVec.x, _moveVec.z);
        gunner.legs.rotation.y = rotateAngleTowards(gunner.legs.rotation.y, targetLegAngle, 14 * dt);

        const walkCycle = Math.sin(elapsedTotal * 14);
        gunner.legL.rotation.x = walkCycle * 0.55;
        gunner.legR.rotation.x = -walkCycle * 0.55;
      } else {
        gunner.legL.rotation.x *= 0.85;
        gunner.legR.rotation.x *= 0.85;
      }

      // B. Heavy Gunner Smart Lead-Targeting & Mk.I~III Barrage
      state.gunnerFireCd -= dt;
      state.missileSalvoCd -= dt;

      let hasAimDir = false;
      let shouldFireGunner = false;

      if (state.autoAim) {
        const target = findGunnerTarget(gunner.root.position);
        if (target) {
          const dist = gunner.root.position.distanceTo(target.pos);
          const tImpact = dist / 42;
          const predX = target.pos.x + target.vel.x * tImpact * 0.78;
          const predZ = target.pos.z + target.vel.z * tImpact * 0.78;
          _tempDir
            .set(predX - gunner.root.position.x, 0, predZ - gunner.root.position.z)
            .normalize();
          hasAimDir = true;
          shouldFireGunner = true;
        }
      } else {
        _tempDir.set(
          manualAimPoint.x - gunner.root.position.x,
          0,
          manualAimPoint.z - gunner.root.position.z
        );
        if (_tempDir.lengthSq() > 0.01) {
          _tempDir.normalize();
        } else {
          _tempDir.set(0, 0, 1);
        }
        hasAimDir = true;
        if ((isPointerDown && !isDraggingCamera) || keys['f']) {
          shouldFireGunner = true;
        }
      }

      if (hasAimDir) {
        const desiredRot = Math.atan2(_tempDir.x, _tempDir.z);
        gunner.upper.rotation.y = rotateAngleTowards(gunner.upper.rotation.y, desiredRot, 20 * dt);
      }

      const fireInterval = state.tier === 3 ? 0.15 : state.tier === 2 ? 0.19 : 0.23;
      if (shouldFireGunner && state.gunnerFireCd <= 0 && hasAimDir) {
        state.gunnerFireCd = fireInterval;
        _barrelOffset.set(0.68, 1.55, 1.35).applyAxisAngle(UP_VEC, gunner.upper.rotation.y);
        _muzzlePos.copy(gunner.root.position).add(_barrelOffset);

        const fanCount = state.tier === 3 ? 5 : state.tier === 2 ? 3 : 1;
        const spreadStep = state.tier === 3 ? 0.095 : 0.11;
        const half = (fanCount - 1) / 2;
        const baseDmg = state.tier === 3 ? 28 : state.tier === 2 ? 24 : 26;
        const aoe = state.tier === 3 ? 2.2 : 0;

        for (let i = 0; i < fanCount; i++) {
          const angle = (i - half) * spreadStep;
          _tempVec.copy(_tempDir).applyAxisAngle(UP_VEC, angle);
          spawnPlayerProjectile({
            x: _muzzlePos.x,
            y: _muzzlePos.y,
            z: _muzzlePos.z,
            dir: _tempVec,
            speed: 42,
            damage: baseDmg,
            kind: 'ion',
            aoeRadius: aoe,
          });
        }

        sfx.playIonLaser(state.tier);
        particles.spawnBurst(_muzzlePos.x, _muzzlePos.y, _muzzlePos.z, 5, 0x00f0ff, 5, 0.18);
        spawnFlashLight(_muzzlePos.x, _muzzlePos.y, _muzzlePos.z, 0x00f0ff, 3.2, 10, 0.08);
      }

      if (state.tier === 3 && state.missileSalvoCd <= 0 && enemies.length > 0) {
        state.missileSalvoCd = 1.2;
        _baseFwd.set(0, 0, 1).applyAxisAngle(UP_VEC, gunner.upper.rotation.y);
        [-0.85, -0.35, 0.35, 0.85].forEach((sideAngle, idx) => {
          _tempVec.copy(_baseFwd).applyAxisAngle(UP_VEC, sideAngle);
          _tempVec.y = 0.28;
          _tempVec.normalize();
          const sideX = idx < 2 ? -0.78 : 0.78;
          _missileOffset.set(sideX, 2.45, 0.4).applyAxisAngle(UP_VEC, gunner.upper.rotation.y);
          _missilePos.copy(gunner.root.position).add(_missileOffset);
          spawnPlayerProjectile({
            x: _missilePos.x,
            y: _missilePos.y,
            z: _missilePos.z,
            dir: _tempVec,
            speed: 24,
            damage: 48,
            kind: 'missile',
            homing: true,
            aoeRadius: 2.8,
          });
        });
        sfx.playIonLaser(3);
      }

      // C. Valkyrie Flank AI & Dense Piercing Line Solver
      const valk = mechs.valkyrie;
      _flankOffset.set(-1.8, 0, -1.35).applyAxisAngle(UP_VEC, gunner.legs.rotation.y);
      _desiredValkPos.copy(gunner.root.position).add(_flankOffset);
      _desiredValkPos.x = THREE.MathUtils.clamp(_desiredValkPos.x, -22.2, 22.2);
      _desiredValkPos.z = THREE.MathUtils.clamp(_desiredValkPos.z, -22.2, 22.2);

      _toDesired.copy(_desiredValkPos).sub(valk.root.position);
      const distValk = _toDesired.length();
      if (distValk > 0.15) {
        const vStep = Math.min(distValk, 9.6 * dt);
        _toDesired.normalize();
        valk.root.position.addScaledVector(_toDesired, vStep);
        valk.legs.rotation.y = rotateAngleTowards(
          valk.legs.rotation.y,
          Math.atan2(_toDesired.x, _toDesired.z),
          14 * dt
        );
        const vWalk = Math.sin(elapsedTotal * 16);
        valk.legL.rotation.x = vWalk * 0.52;
        valk.legR.rotation.x = -vWalk * 0.52;
        valk.ponytail.rotation.x = 0.35 + Math.sin(elapsedTotal * 14) * 0.18;
      } else {
        valk.legL.rotation.x *= 0.85;
        valk.legR.rotation.x *= 0.85;
        valk.ponytail.rotation.x = 0.1 + Math.sin(elapsedTotal * 3) * 0.08;
      }

      state.valkyrieFireCd -= dt;
      const bestArrowDir = findValkyrieBestPiercingDir(valk.root.position);
      if (bestArrowDir) {
        const targetVRot = Math.atan2(bestArrowDir.x, bestArrowDir.z);
        valk.upper.rotation.y = rotateAngleTowards(valk.upper.rotation.y, targetVRot, 18 * dt);

        const bowCd = state.tier === 3 ? 0.34 : state.tier === 2 ? 0.42 : 0.52;
        if (state.valkyrieFireCd <= 0) {
          state.valkyrieFireCd = bowCd;
          const arrowCount = state.tier === 3 ? 7 : state.tier === 2 ? 3 : 1;
          const arrowStep = state.tier === 3 ? 0.11 : 0.13;
          const halfA = (arrowCount - 1) / 2;
          const arrowDmg = state.tier === 3 ? 34 : state.tier === 2 ? 32 : 34;
          const aoe = state.tier === 3 ? 2.0 : 0;

          _bowOffset.set(-0.35, 1.45, 0.7).applyAxisAngle(UP_VEC, valk.upper.rotation.y);
          _bowMuzzle.copy(valk.root.position).add(_bowOffset);

          for (let i = 0; i < arrowCount; i++) {
            const ang = (i - halfA) * arrowStep;
            _tempVec.copy(bestArrowDir).applyAxisAngle(UP_VEC, ang);
            spawnPlayerProjectile({
              x: _bowMuzzle.x,
              y: _bowMuzzle.y,
              z: _bowMuzzle.z,
              dir: _tempVec,
              speed: 48,
              damage: arrowDmg,
              kind: 'arrow',
              pierce: true,
              aoeRadius: aoe,
            });
          }
          sfx.playLightBow();
          particles.spawnBurst(_bowMuzzle.x, _bowMuzzle.y, _bowMuzzle.z, 6, 0x44ffff, 6, 0.22);
        }
      }

      // D. Mk.III 4 Autonomous Black-Gold Funnels
      if (state.tier === 3) {
        _funnelCenter.copy(gunner.root.position).lerp(valk.root.position, 0.35);
        mechs.funnels.forEach((f, idx) => {
          const orbitAngle = elapsedTotal * 2.4 + f.angleOffset;
          const r = 2.85 + Math.sin(elapsedTotal * 3 + idx) * 0.25;
          f.mesh.position.set(
            _funnelCenter.x + Math.cos(orbitAngle) * r,
            2.4 + Math.sin(elapsedTotal * 4 + idx * 1.5) * 0.32,
            _funnelCenter.z + Math.sin(orbitAngle) * r
          );

          f.cooldown -= dt;
          let target: EnemyEntity | null = null;
          let bestDist = 24;
          for (let ei = 0; ei < enemies.length; ei++) {
            const e = enemies[(ei + idx * 3) % enemies.length];
            if (e.dead) continue;
            const d = f.mesh.position.distanceTo(e.pos);
            if (d < bestDist) {
              bestDist = d;
              target = e;
              if (d < 10) break;
            }
          }

          if (target) {
            f.mesh.lookAt(target.pos.x, target.pos.y + 0.8, target.pos.z);
            if (f.cooldown <= 0) {
              f.cooldown = 0.28;
              _tempVec
                .set(
                  target.pos.x - f.mesh.position.x,
                  target.pos.y + 0.7 - f.mesh.position.y,
                  target.pos.z - f.mesh.position.z
                )
                .normalize();
              spawnPlayerProjectile({
                x: f.mesh.position.x,
                y: f.mesh.position.y,
                z: f.mesh.position.z,
                dir: _tempVec,
                speed: 45,
                damage: 16,
                kind: 'funnel',
                aoeRadius: 1.5,
              });
              sfx.playFunnelLaser();
            }
          } else {
            f.mesh.rotation.y += dt * 3;
          }
        });
      }

      // E. Player Projectile Update & Collision
      for (let i = playerBullets.length - 1; i >= 0; i--) {
        const b = playerBullets[i];
        b.life -= dt;
        if (b.life <= 0 || Math.abs(b.pos.x) > 34 || Math.abs(b.pos.z) > 34) {
          scene.remove(b.mesh);
          playerBullets.splice(i, 1);
          continue;
        }

        if (b.homing && enemies.length > 0) {
          let nearest: EnemyEntity | null = null;
          let minD = 30;
          for (const e of enemies) {
            if (e.dead) continue;
            const d = b.pos.distanceTo(e.pos);
            if (d < minD) {
              minD = d;
              nearest = e;
            }
          }
          if (nearest) {
            _tempVec
              .set(
                nearest.pos.x - b.pos.x,
                nearest.pos.y + 0.9 - b.pos.y,
                nearest.pos.z - b.pos.z
              )
              .normalize()
              .multiplyScalar(b.speed);
            b.vel.lerp(_tempVec, Math.min(1, dt * 8.5)).normalize().multiplyScalar(b.speed);
            b.mesh.lookAt(b.pos.x + b.vel.x, b.pos.y + b.vel.y, b.pos.z + b.vel.z);
          }
          particles.spawnParticle(
            b.pos.x,
            b.pos.y,
            b.pos.z,
            (Math.random() - 0.5) * 1.5,
            0.5,
            (Math.random() - 0.5) * 1.5,
            0.1,
            0.9,
            1.0,
            0.25
          );
        } else if (b.kind === 'arrow') {
          particles.spawnParticle(b.pos.x, b.pos.y, b.pos.z, 0, 0.3, 0, 0.2, 1.0, 1.0, 0.16);
        }

        b.pos.addScaledVector(b.vel, dt);
        if (b.pos.y < 0.45 && b.homing) b.pos.y = 0.45;

        let removeBullet = false;

        // Check collision with explosive canisters first
        for (let ci = canisters.length - 1; ci >= 0; ci--) {
          const canister = canisters[ci];
          if (canister.detonated) continue;
          const cdx = b.pos.x - canister.pos.x;
          const cdz = b.pos.z - canister.pos.z;
          const cHitR = canister.radius + 0.55;
          if (cdx * cdx + cdz * cdz <= cHitR * cHitR) {
            detonateCanister(canister, true);
            if (!b.pierce) {
              removeBullet = true;
              break;
            }
          }
        }

        if (!removeBullet) {
          for (const e of enemies) {
            if (e.dead) continue;
            if (b.hitSet && b.hitSet.has(e)) continue;
            const dx = b.pos.x - e.pos.x;
            const dz = b.pos.z - e.pos.z;
            const hitR = e.radius + 0.55;
            if (dx * dx + dz * dz <= hitR * hitR) {
              if (b.hitSet) b.hitSet.add(e);
              registerComboHit();

              if (b.aoeRadius > 0) {
                particles.spawnBurst(b.pos.x, 1.0, b.pos.z, 12, 0x00f0ff, 9, 0.3);
                spawnShockRing(b.pos.x, b.pos.z, 0x00f0ff, b.aoeRadius);
                for (const other of enemies) {
                  if (other.dead) continue;
                  if (other.pos.distanceTo(b.pos) <= b.aoeRadius + other.radius) {
                    damageEnemy(other, other === e ? b.damage : b.damage * 0.55, 0x00f0ff);
                  }
                }
              } else {
                damageEnemy(e, b.damage, 0x00f0ff);
                particles.spawnBurst(b.pos.x, b.pos.y, b.pos.z, 6, 0x00f0ff, 6, 0.22);
              }

              if (!b.pierce) {
                removeBullet = true;
                break;
              }
            }
          }
        }

        if (removeBullet) {
          scene.remove(b.mesh);
          playerBullets.splice(i, 1);
        }
      }

      // F. Enemy Spawning & AI
      if (state.waveSpawnRemaining > 0) {
        state.waveSpawnTimer -= dt;
        if (state.waveSpawnTimer <= 0) {
          spawnWaveEnemy();
          state.waveSpawnRemaining--;
          state.waveSpawnTimer = Math.max(0.32, 1.05 - state.wave * 0.06);
        }
      } else if (enemies.length === 0) {
        state.waveDelayTimer += dt;
        if (state.waveDelayTimer >= 2.2) {
          state.waveDelayTimer = 0;
          startWave(state.wave + 1);
        }
      }

      const playerPos = gunner.root.position;
      let activeBoss: EnemyEntity | null = null;

      for (let i = enemies.length - 1; i >= 0; i--) {
        const e = enemies[i];
        if (e.dead) {
          enemies.splice(i, 1);
          continue;
        }

        _toPlayer.set(playerPos.x - e.pos.x, 0, playerPos.z - e.pos.z);
        const dist = _toPlayer.length();
        if (dist > 0.01) _toPlayer.divideScalar(dist);

        if (e.type === 'dog') {
          e.vel.copy(_toPlayer).multiplyScalar(e.speed);
          e.pos.addScaledVector(e.vel, dt);
          e.mesh.rotation.y = Math.atan2(_toPlayer.x, _toPlayer.z);
          if (e.animPart) {
            const stride = Math.sin(elapsedTotal * 18 + i);
            e.animPart.position.y = Math.abs(stride) * 0.08;
            const legChildren = e.animPart.children;
            if (legChildren.length === 4) {
              legChildren[0].rotation.x = stride * 0.55;
              legChildren[1].rotation.x = stride * 0.55;
              legChildren[2].rotation.x = -stride * 0.55;
              legChildren[3].rotation.x = -stride * 0.55;
            }
          }
          e.attackCd -= dt;
          if (dist < e.radius + 0.85 && e.attackCd <= 0) {
            e.attackCd = 0.85;
            damagePlayer(e.damage);
          }
        } else if (e.type === 'bomber') {
          if (!e.priming) {
            e.vel.copy(_toPlayer).multiplyScalar(e.speed);
            e.pos.addScaledVector(e.vel, dt);
            e.mesh.rotation.y += dt * 2.5;
            if (e.beacon) e.beacon.scale.setScalar(1 + Math.sin(elapsedTotal * 10) * 0.25);
            if (dist < 3.2) {
              e.priming = true;
              if (e.warningRing) e.warningRing.visible = true;
              e.vel.set(0, 0, 0);
            }
          } else {
            e.fuseTimer -= dt;
            const progress = 1 - Math.max(0, e.fuseTimer) / 0.9;
            if (e.warningRing) e.warningRing.scale.setScalar(0.1 + progress * 0.9);
            if (e.beacon) e.beacon.scale.setScalar(1.3 + Math.sin(elapsedTotal * 35) * 0.45);
            if (e.fuseTimer <= 0) {
              sfx.playExplosion(1.3);
              particles.spawnBurst(e.pos.x, 1.2, e.pos.z, 35, 0xff2a55, 11, 0.55);
              spawnShockRing(e.pos.x, e.pos.z, 0xff2a55, 3.5);
              spawnFlashLight(e.pos.x, 1.5, e.pos.z, 0xff2a55, 4.5, 14, 0.25);
              if (e.pos.distanceTo(playerPos) <= 3.7) {
                damagePlayer(e.damage);
              }
              e.dead = true;
              scene.remove(e.mesh);
              enemies.splice(i, 1);
              continue;
            }
          }
        } else {
          activeBoss = e;
          e.mesh.rotation.y = rotateAngleTowards(
            e.mesh.rotation.y,
            Math.atan2(_toPlayer.x, _toPlayer.z),
            3.5 * dt
          );
          if (dist > 6.5) {
            e.vel.copy(_toPlayer).multiplyScalar(e.speed);
            e.pos.addScaledVector(e.vel, dt);
          } else {
            e.vel.set(0, 0, 0);
          }

          e.bossLaserCd -= dt;
          if (e.bossLaserCd <= 0) {
            e.bossLaserCd = 2.15;
            const fanCount = 7;
            const half = (fanCount - 1) / 2;
            for (let f = 0; f < fanCount; f++) {
              const ang = (f - half) * 0.16;
              _tempVec.copy(_toPlayer).applyAxisAngle(UP_VEC, ang);
              spawnEnemyLaser(e.pos.x, 2.3, e.pos.z, _tempVec, 15.5, 12);
            }
            sfx.playBossLaser();
            spawnFlashLight(e.pos.x, 2.8, e.pos.z, 0xff2a55, 4, 15, 0.2);
          }

          e.attackCd -= dt;
          if (dist < e.radius + 1.1 && e.attackCd <= 0) {
            e.attackCd = 1.1;
            damagePlayer(e.damage);
          }
        }
      }

      if (activeBoss) {
        state.bossActive = true;
        state.bossHpPct = Math.max(0, (activeBoss.hp / activeBoss.maxHp) * 100);
      } else {
        state.bossActive = false;
      }

      // G. Enemy Laser Collisions
      for (let i = enemyBullets.length - 1; i >= 0; i--) {
        const eb = enemyBullets[i];
        eb.life -= dt;
        eb.pos.addScaledVector(eb.vel, dt);
        if (eb.life <= 0 || Math.abs(eb.pos.x) > 30 || Math.abs(eb.pos.z) > 30) {
          scene.remove(eb.mesh);
          enemyBullets.splice(i, 1);
          continue;
        }

        // Enemy bullets hitting explosive canisters
        let hitCanister = false;
        for (let ci = canisters.length - 1; ci >= 0; ci--) {
          const canister = canisters[ci];
          if (canister.detonated) continue;
          const cdx = eb.pos.x - canister.pos.x;
          const cdz = eb.pos.z - canister.pos.z;
          const cHitR = canister.radius + 0.45;
          if (cdx * cdx + cdz * cdz <= cHitR * cHitR) {
            detonateCanister(canister, false);
            scene.remove(eb.mesh);
            enemyBullets.splice(i, 1);
            hitCanister = true;
            break;
          }
        }
        if (hitCanister) continue;

        const dx = eb.pos.x - playerPos.x;
        const dz = eb.pos.z - playerPos.z;
        if (dx * dx + dz * dz < 1.0) {
          damagePlayer(eb.damage);
          scene.remove(eb.mesh);
          enemyBullets.splice(i, 1);
        }
      }

      // H. Golden Overclock Core Pickup
      for (let i = goldenCores.length - 1; i >= 0; i--) {
        const c = goldenCores[i];
        c.coreMesh.rotation.y += dt * 2.4;
        c.coreMesh.rotation.x += dt * 1.2;
        c.wireRing.rotation.z -= dt * 2.0;
        c.wireRing.rotation.x = Math.sin(elapsedTotal * 2) * 0.4;

        if (c.pos.distanceTo(playerPos) < 2.2) {
          scene.remove(c.group);
          goldenCores.splice(i, 1);
          if (state.tier < 3) {
            evolveMecha((state.tier + 1) as MechaTier);
          } else {
            state.score += 800;
            state.hp = Math.min(state.maxHp, state.hp + 40);
            sfx.playUpgradeChord();
            particles.spawnBurst(playerPos.x, 1.5, playerPos.z, 70, 0xffbe2e, 12, 0.7);
            showBanner('泰坦核心超頻充能', '+800 積分 & 防線完整度大幅修復！', 'gold');
          }
        }
      }

      // I. Orbital Satellite Ion Strike
      if (state.orbitalCooldown > 0) {
        state.orbitalCooldown = Math.max(0, state.orbitalCooldown - dt);
      }

      for (let i = orbitalStrikes.length - 1; i >= 0; i--) {
        const os = orbitalStrikes[i];
        os.timer += dt;
        os.outerRing.rotation.z += dt * 2.5;
        os.innerRing.rotation.z -= dt * 4.0;

        if (!os.fired && os.timer >= 1.0) {
          os.fired = true;
          sfx.playOrbitalBoom();
          state.shakePower = 1.05;
          (os.beamMesh.material as THREE.MeshBasicMaterial).opacity = 0.92;
          (os.coreBeam.material as THREE.MeshBasicMaterial).opacity = 0.98;
          (os.shockwave.material as THREE.MeshBasicMaterial).opacity = 0.95;

          particles.spawnBurst(os.pos.x, 1.5, os.pos.z, 160, 0x00f0ff, 18, 1.0);
          spawnFlashLight(os.pos.x, 5, os.pos.z, 0x00f0ff, 10, 35, 0.75);

          for (let ei = enemies.length - 1; ei >= 0; ei--) {
            const e = enemies[ei];
            if (e.dead) continue;
            if (e.pos.distanceTo(os.pos) <= 9.2 + e.radius) {
              registerComboHit();
              damageEnemy(e, e.type === 'boss' ? 750 : 9999, 0x00f0ff);
            }
          }
          for (let ci = canisters.length - 1; ci >= 0; ci--) {
            const canister = canisters[ci];
            if (!canister.detonated && canister.pos.distanceTo(os.pos) <= 9.2) {
              detonateCanister(canister, true);
            }
          }
        } else if (os.fired) {
          const tAfter = os.timer - 1.0;
          const fade = Math.max(0, 1 - tAfter / 0.85);
          (os.beamMesh.material as THREE.MeshBasicMaterial).opacity = fade * 0.9;
          os.beamMesh.scale.set(1 + tAfter * 0.6, 1, 1 + tAfter * 0.6);
          (os.coreBeam.material as THREE.MeshBasicMaterial).opacity = fade;
          os.shockwave.scale.setScalar(1 + tAfter * 14);
          (os.shockwave.material as THREE.MeshBasicMaterial).opacity = fade * 0.85;
          (os.outerRing.material as THREE.MeshBasicMaterial).opacity = fade;
          (os.innerRing.material as THREE.MeshBasicMaterial).opacity = fade;

          if (tAfter >= 0.9) {
            scene.remove(os.group);
            orbitalStrikes.splice(i, 1);
          }
        }
      }

      // Shockwave rings
      for (let i = explosions.length - 1; i >= 0; i--) {
        const ex = explosions[i];
        ex.life -= dt;
        if (ex.life <= 0) {
          scene.remove(ex.mesh);
          ex.geo.dispose();
          ex.mat.dispose();
          explosions.splice(i, 1);
          continue;
        }
        const prog = 1 - ex.life / ex.maxLife;
        ex.mesh.scale.setScalar(1 + prog * ex.maxRadius);
        ex.mat.opacity = (ex.life / ex.maxLife) * 0.85;
      }

      hudTick += dt;
      if (hudTick >= 0.1) {
        hudTick = 0;
        emitHud();
      }
    }

    controls.update();

    let shakeX = 0;
    let shakeY = 0;
    if (state.shakePower > 0.01) {
      shakeX = (Math.random() - 0.5) * state.shakePower;
      shakeY = (Math.random() - 0.5) * state.shakePower;
      camera.position.x += shakeX;
      camera.position.y += shakeY;
      state.shakePower *= Math.pow(0.05, dt);
    } else {
      state.shakePower = 0;
    }

    renderer.render(scene, camera);

    if (shakeX !== 0 || shakeY !== 0) {
      camera.position.x -= shakeX;
      camera.position.y -= shakeY;
    }

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  emitHud();
  tick();

  function dispose() {
    disposed = true;
    cancelAnimationFrame(frameId);
    clearTimeout(frameId);

    renderer.domElement.removeEventListener('pointerdown', onPointerDown);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('resize', onResize);

    controls.dispose();
    particles.dispose();
    enemyAssets.dispose();
    sfx.dispose();

    envTarget.dispose();
    ionBeamGeo.dispose();
    ionBeamMat.dispose();
    missileGeo.dispose();
    missileMat.dispose();
    arrowGeo.dispose();
    arrowMat.dispose();
    funnelLaserGeo.dispose();
    funnelLaserMat.dispose();
    enemyLaserGeo.dispose();
    enemyLaserMat.dispose();
    reticleGeo.dispose();
    reticleMat.dispose();
    canisterBodyGeo.dispose();
    canisterCapGeo.dispose();
    canisterValveGeo.dispose();
    canisterRingGeo.dispose();
    canisterHazardRingGeo.dispose();
    canisterMetalMat.dispose();
    canisterTrimMat.dispose();
    canisterCoreMat.dispose();
    canisterGroundMat.dispose();

    renderer.dispose();
    if (renderer.domElement.parentNode === container) {
      container.removeChild(renderer.domElement);
    }
  }

  return {
    /** 給暫停功能判斷：遊戲結束後不能暫停 */
    isGameOver: () => state.gameOver,
    toggleAimMode,
    toggleAudio,
    triggerEmergencyUpgrade,
    triggerOrbitalStrike,
    restartGame,
    dispose,
  };
}

export { TIER_LABELS };
