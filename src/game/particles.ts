import * as THREE from 'three';

const _tempColor = new THREE.Color();

function createSoftParticleTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.8)');
  g.addColorStop(0.75, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export interface ParticleSystemHandle {
  spawnParticle: (
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    life?: number
  ) => void;
  spawnBurst: (
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed?: number,
    life?: number
  ) => void;
  update: (dt: number, elapsedTime: number) => void;
  dispose: () => void;
}

export function createParticleSystems(scene: THREE.Scene): ParticleSystemHandle {
  const particleTex = createSoftParticleTexture();

  // 800 常駐 Billboard 末世灰燼與全息微光粒子
  const AMBIENT_COUNT = 800;
  const ambGeo = new THREE.BufferGeometry();
  const ambPos = new Float32Array(AMBIENT_COUNT * 3);
  const ambCol = new Float32Array(AMBIENT_COUNT * 3);
  const ambVel = new Float32Array(AMBIENT_COUNT * 3);

  for (let i = 0; i < AMBIENT_COUNT; i++) {
    ambPos[i * 3] = (Math.random() - 0.5) * 80;
    ambPos[i * 3 + 1] = Math.random() * 26;
    ambPos[i * 3 + 2] = (Math.random() - 0.5) * 80;

    if (i < AMBIENT_COUNT / 2) {
      const shade = 0.16 + Math.random() * 0.16;
      ambCol[i * 3] = shade;
      ambCol[i * 3 + 1] = shade;
      ambCol[i * 3 + 2] = shade + 0.05;
      ambVel[i * 3] = (Math.random() - 0.5) * 0.9;
      ambVel[i * 3 + 1] = -(0.6 + Math.random() * 1.1);
      ambVel[i * 3 + 2] = (Math.random() - 0.5) * 0.9;
    } else {
      ambCol[i * 3] = 0.05;
      ambCol[i * 3 + 1] = 0.78 + Math.random() * 0.22;
      ambCol[i * 3 + 2] = 1.0;
      ambVel[i * 3] = (Math.random() - 0.5) * 0.4;
      ambVel[i * 3 + 1] = 0.7 + Math.random() * 1.2;
      ambVel[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
    }
  }

  ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
  ambGeo.setAttribute('color', new THREE.BufferAttribute(ambCol, 3));
  const ambMat = new THREE.PointsMaterial({
    size: 0.38,
    map: particleTex,
    vertexColors: true,
    transparent: true,
    opacity: 0.85,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const ambientParticles = new THREE.Points(ambGeo, ambMat);
  ambientParticles.frustumCulled = false;
  scene.add(ambientParticles);

  // 1800 戰鬥粒子池
  const MAX_FX_PARTICLES = 1800;
  const fxGeo = new THREE.BufferGeometry();
  const fxPos = new Float32Array(MAX_FX_PARTICLES * 3);
  const fxCol = new Float32Array(MAX_FX_PARTICLES * 3);
  const fxVel = new Float32Array(MAX_FX_PARTICLES * 3);
  const fxLife = new Float32Array(MAX_FX_PARTICLES);
  const fxMaxLife = new Float32Array(MAX_FX_PARTICLES);
  const fxBaseCol = new Float32Array(MAX_FX_PARTICLES * 3);
  let fxCursor = 0;

  for (let i = 0; i < MAX_FX_PARTICLES; i++) {
    fxPos[i * 3 + 1] = -999;
    fxLife[i] = 0;
  }

  fxGeo.setAttribute('position', new THREE.BufferAttribute(fxPos, 3));
  fxGeo.setAttribute('color', new THREE.BufferAttribute(fxCol, 3));
  const fxMat = new THREE.PointsMaterial({
    size: 0.45,
    map: particleTex,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const fxPoints = new THREE.Points(fxGeo, fxMat);
  fxPoints.frustumCulled = false;
  scene.add(fxPoints);

  function spawnParticle(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    r: number,
    g: number,
    b: number,
    life = 0.4
  ): void {
    const idx = fxCursor;
    fxCursor = (fxCursor + 1) % MAX_FX_PARTICLES;
    const i3 = idx * 3;
    fxPos[i3] = x;
    fxPos[i3 + 1] = y;
    fxPos[i3 + 2] = z;
    fxVel[i3] = vx;
    fxVel[i3 + 1] = vy;
    fxVel[i3 + 2] = vz;
    fxBaseCol[i3] = r;
    fxBaseCol[i3 + 1] = g;
    fxBaseCol[i3 + 2] = b;
    fxCol[i3] = r;
    fxCol[i3 + 1] = g;
    fxCol[i3 + 2] = b;
    fxLife[idx] = life;
    fxMaxLife[idx] = life;
  }

  function spawnBurst(
    x: number,
    y: number,
    z: number,
    count: number,
    colorHex: number,
    speed = 8,
    life = 0.45
  ): void {
    _tempColor.setHex(colorHex);
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const spd = speed * (0.35 + Math.random() * 0.75);
      spawnParticle(
        x,
        y,
        z,
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.abs(Math.cos(phi)) * spd * 0.8 + 1.2,
        Math.sin(phi) * Math.sin(theta) * spd,
        _tempColor.r,
        _tempColor.g,
        _tempColor.b,
        life * (0.7 + Math.random() * 0.5)
      );
    }
  }

  function update(dt: number, elapsedTime: number): void {
    const aPos = ambGeo.attributes.position as THREE.BufferAttribute;
    const pos = aPos.array as Float32Array;
    for (let i = 0; i < AMBIENT_COUNT; i++) {
      const ix = i * 3;
      pos[ix] += (ambVel[ix] + Math.sin(elapsedTime * 0.8 + i) * 0.25) * dt;
      pos[ix + 1] += ambVel[ix + 1] * dt;
      pos[ix + 2] += (ambVel[ix + 2] + Math.cos(elapsedTime * 0.7 + i) * 0.25) * dt;

      if (i < AMBIENT_COUNT / 2) {
        if (pos[ix + 1] < 0.1) {
          pos[ix + 1] = 25;
          pos[ix] = (Math.random() - 0.5) * 80;
          pos[ix + 2] = (Math.random() - 0.5) * 80;
        }
      } else if (pos[ix + 1] > 25) {
        pos[ix + 1] = 0.2;
        pos[ix] = (Math.random() - 0.5) * 70;
        pos[ix + 2] = (Math.random() - 0.5) * 70;
      }
    }
    aPos.needsUpdate = true;

    for (let i = 0; i < MAX_FX_PARTICLES; i++) {
      if (fxLife[i] <= 0) continue;
      fxLife[i] -= dt;
      const i3 = i * 3;
      if (fxLife[i] <= 0) {
        fxPos[i3 + 1] = -999;
        continue;
      }
      fxPos[i3] += fxVel[i3] * dt;
      fxPos[i3 + 1] += fxVel[i3 + 1] * dt;
      fxPos[i3 + 2] += fxVel[i3 + 2] * dt;
      fxVel[i3] *= 0.96;
      fxVel[i3 + 1] -= 4.5 * dt;
      fxVel[i3 + 2] *= 0.96;
      if (fxPos[i3 + 1] < 0.08) {
        fxPos[i3 + 1] = 0.08;
        fxVel[i3 + 1] *= -0.35;
      }
      const alpha = fxLife[i] / fxMaxLife[i];
      fxCol[i3] = fxBaseCol[i3] * alpha;
      fxCol[i3 + 1] = fxBaseCol[i3 + 1] * alpha;
      fxCol[i3 + 2] = fxBaseCol[i3 + 2] * alpha;
    }
    (fxGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (fxGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
  }

  function dispose(): void {
    ambGeo.dispose();
    ambMat.dispose();
    fxGeo.dispose();
    fxMat.dispose();
    particleTex.dispose();
    scene.remove(ambientParticles);
    scene.remove(fxPoints);
  }

  return { spawnParticle, spawnBurst, update, dispose };
}
