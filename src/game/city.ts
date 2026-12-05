import * as THREE from 'three';

function createArmorPlateTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#252d36';
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 450; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const s = 2 + Math.random() * 14;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(15,20,26,0.35)' : 'rgba(70,88,104,0.22)';
    ctx.fillRect(x, y, s, 2 + Math.random() * 6);
  }

  ctx.strokeStyle = '#12181f';
  ctx.lineWidth = 8;
  ctx.strokeRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(0, 240, 255, 0.16)';
  ctx.lineWidth = 2;
  ctx.strokeRect(10, 10, 236, 236);

  ctx.fillStyle = '#48596a';
  const rivets = [
    [18, 18],
    [238, 18],
    [18, 238],
    [238, 238],
  ];
  rivets.forEach(([rx, ry]) => {
    ctx.beginPath();
    ctx.arc(rx, ry, 4, 0, Math.PI * 2);
    ctx.fill();
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createSpt1SignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = 'rgba(2, 16, 26, 0.92)';
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = '#00f0ff';
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 10, 492, 236);

  ctx.shadowColor = '#00f0ff';
  ctx.shadowBlur = 24;
  ctx.fillStyle = '#00f0ff';
  ctx.font = 'bold 112px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SPT-1', 256, 145);

  ctx.shadowBlur = 10;
  ctx.fillStyle = '#a8f8ff';
  ctx.font = 'bold 28px monospace';
  ctx.fillText('SECTOR-09 // QUARANTINE ZONE', 256, 205);

  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  for (let y = 0; y < 256; y += 6) {
    ctx.fillRect(0, y, 512, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export interface RuinedCityHandle {
  update: (elapsedTime: number) => void;
}

export function buildRuinedCity(scene: THREE.Scene, renderer: THREE.WebGLRenderer): RuinedCityHandle {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const cityGroup = new THREE.Group();

  // Extended dark wasteland foundation blending seamlessly into horizon fog
  const baseGround = new THREE.Mesh(
    new THREE.PlaneGeometry(240, 240),
    new THREE.MeshStandardMaterial({ color: 0x0d131a, roughness: 0.94, metalness: 0.2 })
  );
  baseGround.rotation.x = -Math.PI / 2;
  baseGround.position.y = -0.15;
  baseGround.receiveShadow = true;
  cityGroup.add(baseGround);

  // 16x16 斑駁鋼鐵裝甲板與破碎水泥地 (48x48 combat sector)
  const plateTex = createArmorPlateTexture(maxAniso);
  const tileGeo = new THREE.BoxGeometry(2.94, 0.26, 2.94);
  const tileMat = new THREE.MeshStandardMaterial({
    map: plateTex,
    roughness: 0.58,
    metalness: 0.62,
  });
  const gridInst = new THREE.InstancedMesh(tileGeo, tileMat, 256);
  gridInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let idx = 0;
  for (let gx = 0; gx < 16; gx++) {
    for (let gz = 0; gz < 16; gz++) {
      const wx = (gx - 7.5) * 3;
      const wz = (gz - 7.5) * 3;
      dummy.position.set(wx, -0.13 + (Math.random() - 0.5) * 0.04, wz);
      dummy.rotation.set(
        (Math.random() - 0.5) * 0.015,
        ((gx + gz) % 4) * (Math.PI / 2),
        (Math.random() - 0.5) * 0.015
      );
      dummy.updateMatrix();
      gridInst.setMatrixAt(idx, dummy.matrix);

      const isConcrete = (gx + gz) % 3 === 0 && Math.random() > 0.4;
      if (isConcrete) {
        color.setRGB(0.45, 0.48, 0.5);
      } else {
        const s = 0.7 + Math.random() * 0.35;
        color.setRGB(s * 0.72, s * 0.85, s * 0.95);
      }
      gridInst.setColorAt(idx, color);
      idx++;
    }
  }
  gridInst.instanceMatrix.needsUpdate = true;
  if (gridInst.instanceColor) gridInst.instanceColor.needsUpdate = true;
  gridInst.computeBoundingSphere();
  cityGroup.add(gridInst);

  // Glowing Perimeter Defense Ring Lines (raised slightly to prevent Z-fighting)
  const borderMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.45,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const borderCoords: [number, number, number, number, number][] = [
    [0, 0.05, -24.1, 48.2, 0.12],
    [0, 0.05, 24.1, 48.2, 0.12],
    [-24.1, 0.05, 0, 0.12, 48.2],
    [24.1, 0.05, 0, 0.12, 48.2],
  ];
  borderCoords.forEach(([x, y, z, w, d]) => {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, 0.06, d), borderMat);
    bar.position.set(x, y, z);
    cityGroup.add(bar);
  });

  // 殘破鋼鐵摩天樓群 + 外圍廢墟剪影
  const bldgMat = new THREE.MeshStandardMaterial({ color: 0x1a222b, roughness: 0.78, metalness: 0.42 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x2b3642, roughness: 0.42, metalness: 0.82 });
  const winCyanMat = new THREE.MeshBasicMaterial({ color: 0x00d9ff });
  const winWarnMat = new THREE.MeshBasicMaterial({ color: 0xff4422 });

  const buildingSpecs = [
    { x: -32, z: -32, w: 12, h: 34, d: 12, hasSign: true },
    { x: -12, z: -36, w: 10, h: 24, d: 10 },
    { x: 14, z: -38, w: 14, h: 30, d: 11 },
    { x: 34, z: -30, w: 11, h: 27, d: 12 },
    { x: 37, z: -6, w: 12, h: 22, d: 13 },
    { x: 35, z: 20, w: 13, h: 29, d: 11 },
    { x: 18, z: 36, w: 11, h: 20, d: 10 },
    { x: -15, z: 37, w: 14, h: 26, d: 12 },
    { x: -35, z: 26, w: 12, h: 31, d: 12 },
    { x: -38, z: 2, w: 11, h: 25, d: 14 },
    // Outer skyline silhouettes fading into horizon fog
    { x: -58, z: -48, w: 16, h: 42, d: 16 },
    { x: 2, z: -62, w: 18, h: 38, d: 14 },
    { x: 56, z: -46, w: 15, h: 44, d: 15 },
    { x: 60, z: 30, w: 16, h: 36, d: 16 },
    { x: -56, z: 44, w: 16, h: 40, d: 14 },
  ];

  let spt1SignMaterial: THREE.MeshBasicMaterial | null = null;

  buildingSpecs.forEach((b) => {
    const group = new THREE.Group();
    group.position.set(b.x, 0, b.z);

    const body = new THREE.Mesh(new THREE.BoxGeometry(b.w, b.h, b.d), bldgMat);
    body.position.y = b.h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    const topH = 4 + Math.random() * 5;
    const topBlock = new THREE.Mesh(new THREE.BoxGeometry(b.w * 0.65, topH, b.d * 0.7), bldgMat);
    topBlock.position.set((Math.random() - 0.5) * 2, b.h + topH / 2 - 1, (Math.random() - 0.5) * 2);
    topBlock.rotation.z = (Math.random() - 0.5) * 0.08;
    group.add(topBlock);

    for (let r = 0; r < 4; r++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.35, 3 + Math.random() * 4, 0.35), steelMat);
      beam.position.set((Math.random() - 0.5) * b.w * 0.7, b.h + 1.5, (Math.random() - 0.5) * b.d * 0.7);
      beam.rotation.set((Math.random() - 0.5) * 0.35, 0, (Math.random() - 0.5) * 0.35);
      group.add(beam);
    }

    for (let w = 0; w < 5; w++) {
      const win = new THREE.Mesh(
        new THREE.PlaneGeometry(1.6, 0.45),
        Math.random() > 0.25 ? winCyanMat : winWarnMat
      );
      const faceZ = b.z < 0 ? b.d / 2 + 0.05 : -b.d / 2 - 0.05;
      win.position.set((Math.random() - 0.5) * (b.w - 3), 5 + Math.random() * (b.h - 8), faceZ);
      if (b.z >= 0) win.rotation.y = Math.PI;
      group.add(win);
    }

    if (b.hasSign) {
      const signTex = createSpt1SignTexture(maxAniso);
      spt1SignMaterial = new THREE.MeshBasicMaterial({
        map: signTex,
        transparent: true,
        opacity: 0.94,
        side: THREE.DoubleSide,
      });
      const signMesh = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 6.8), spt1SignMaterial);
      signMesh.position.set(4.5, 19.5, b.d / 2 + 0.6);
      signMesh.rotation.y = 0.42;
      group.add(signMesh);

      const signGlow = new THREE.PointLight(0x00f0ff, 2.2, 26);
      signGlow.position.set(4.5, 19.5, b.d / 2 + 2.5);
      group.add(signGlow);
    }

    cityGroup.add(group);
  });

  // 大型廢棄塔吊 (2座)
  const craneHooks: THREE.Group[] = [];
  const mastMat = new THREE.MeshStandardMaterial({ color: 0x3b4248, roughness: 0.52, metalness: 0.78 });
  const rustMat = new THREE.MeshStandardMaterial({ color: 0x4b3328, roughness: 0.78, metalness: 0.45 });

  function createTowerCrane(x: number, z: number, rotY: number) {
    const crane = new THREE.Group();
    crane.position.set(x, 0, z);
    crane.rotation.y = rotY;

    for (const ox of [-1, 1]) {
      for (const oz of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.32, 34, 0.32), mastMat);
        col.position.set(ox * 0.9, 17, oz * 0.9);
        crane.add(col);
      }
    }
    for (let y = 2; y < 34; y += 3.5) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.22, 2.1), rustMat);
      brace.position.y = y;
      crane.add(brace);
    }

    const jib = new THREE.Mesh(new THREE.BoxGeometry(28, 1.3, 1.4), mastMat);
    jib.position.set(7, 34.2, 0);
    jib.rotation.z = 0.04;
    crane.add(jib);

    const cw = new THREE.Mesh(new THREE.BoxGeometry(4.2, 2.4, 2.2), rustMat);
    cw.position.set(-5.8, 33.4, 0);
    crane.add(cw);

    const apex = new THREE.Mesh(new THREE.ConeGeometry(1.4, 5, 4), mastMat);
    apex.position.set(0, 37, 0);
    crane.add(apex);

    const hookPivot = new THREE.Group();
    hookPivot.position.set(17, 33.5, 0);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 13, 6), steelMat);
    cable.position.y = -6.5;
    hookPivot.add(cable);
    const hookBlock = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.4, 1.1), rustMat);
    hookBlock.position.y = -13.2;
    hookPivot.add(hookBlock);
    crane.add(hookPivot);
    craneHooks.push(hookPivot);

    cityGroup.add(crane);
  }

  createTowerCrane(29, -24, -2.35);
  createTowerCrane(-30, 20, 0.65);

  // Scattered Arena Cover Rubble (composite multi-part grounded props)
  const rubbleMat = new THREE.MeshStandardMaterial({ color: 0x262e36, roughness: 0.84, metalness: 0.38 });
  const rubblePositions: [number, number][] = [
    [-13, -12],
    [14, -10],
    [-14, 13],
    [12, 14],
  ];
  rubblePositions.forEach(([rx, rz]) => {
    const rubbleGroup = new THREE.Group();
    rubbleGroup.position.set(rx, 0, rz);
    rubbleGroup.rotation.y = Math.random() * Math.PI * 2;

    const slab = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.95, 1.7), rubbleMat);
    slab.position.y = 0.45;
    slab.rotation.set(0.08, 0.1, -0.06);
    slab.castShadow = true;
    slab.receiveShadow = true;

    const rebar1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 6), steelMat);
    rebar1.position.set(0.6, 0.9, 0.2);
    rebar1.rotation.z = -0.5;

    const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), rubbleMat);
    chunk.position.set(-0.9, 0.35, 0.45);
    chunk.castShadow = true;

    rubbleGroup.add(slab, rebar1, chunk);
    cityGroup.add(rubbleGroup);
  });

  scene.add(cityGroup);

  return {
    update(elapsedTime: number) {
      if (spt1SignMaterial) {
        spt1SignMaterial.opacity =
          0.86 + Math.sin(elapsedTime * 11) * 0.06 + (Math.random() > 0.97 ? -0.35 : 0);
      }
      craneHooks.forEach((hook, i) => {
        hook.rotation.z = Math.sin(elapsedTime * 0.85 + i * 2) * 0.07;
      });
    },
  };
}
