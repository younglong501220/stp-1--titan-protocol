import * as THREE from 'three';

export type EnemyType = 'dog' | 'bomber' | 'boss';

export interface EnemyMeshBundle {
  group: THREE.Group;
  animPart: THREE.Group | null;
  warningRing: THREE.Mesh | null;
  beacon: THREE.Mesh | null;
}

function createChamferPlate(
  topW: number,
  botW: number,
  h: number,
  depth: number,
  bevel = 0.025
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const ht = topW / 2;
  const hb = botW / 2;
  const hh = h / 2;
  shape.moveTo(-hb, -hh);
  shape.lineTo(hb, -hh);
  shape.lineTo(ht, hh);
  shape.lineTo(-ht, hh);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.02, depth - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

export interface EnemyAssetLibrary {
  buildEnemyMesh: (type: EnemyType, castShadow: boolean) => EnemyMeshBundle;
  dispose: () => void;
}

export function createEnemyAssetLibrary(): EnemyAssetLibrary {
  // Calibrated PBR material contrasts
  const darkFrameMat = new THREE.MeshStandardMaterial({ color: 0x1a1e24, roughness: 0.72, metalness: 0.45 });
  const gunmetalMat = new THREE.MeshStandardMaterial({ color: 0x3b444f, roughness: 0.4, metalness: 0.82 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0x9aa9b8, roughness: 0.18, metalness: 0.94 });

  const dogArmorMat = new THREE.MeshStandardMaterial({ color: 0x3d4650, roughness: 0.46, metalness: 0.76 });
  const sapperShellMat = new THREE.MeshStandardMaterial({ color: 0x38282e, roughness: 0.44, metalness: 0.74 });
  const bossArmorMat = new THREE.MeshStandardMaterial({ color: 0x611320, roughness: 0.36, metalness: 0.84 });
  const bossDarkMat = new THREE.MeshStandardMaterial({ color: 0x1c2026, roughness: 0.28, metalness: 0.9 });

  const redOpticMat = new THREE.MeshStandardMaterial({
    color: 0xff2244,
    emissive: 0xff1e3c,
    emissiveIntensity: 1.6,
    roughness: 0.18,
    metalness: 0.1,
  });
  const amberHazardMat = new THREE.MeshStandardMaterial({
    color: 0xff8800,
    emissive: 0xff6600,
    emissiveIntensity: 1.2,
    roughness: 0.22,
    metalness: 0.2,
  });
  const visorDarkMat = new THREE.MeshPhysicalMaterial({
    color: 0x1a060a,
    roughness: 0.1,
    metalness: 0.25,
    clearcoat: 1.0,
  });

  // Shared Geometries
  const dogChestGeo = createChamferPlate(0.66, 0.48, 0.44, 0.74, 0.03);
  const dogSkullGeo = createChamferPlate(0.42, 0.28, 0.3, 0.56, 0.025);
  const dogShoulderGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.14, 8);
  dogShoulderGeo.rotateZ(Math.PI / 2);

  const sapperDomeGeo = new THREE.SphereGeometry(0.68, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.65);
  const sapperCoreGeo = new THREE.OctahedronGeometry(0.42, 1);
  const sapperRibGeo = new THREE.TorusGeometry(0.58, 0.055, 6, 16, Math.PI);
  const sapperRingGeo = new THREE.RingGeometry(0.2, 3.2, 28);
  sapperRingGeo.rotateX(-Math.PI / 2);

  const bossTorsoGeo = createChamferPlate(2.7, 2.0, 2.1, 1.75, 0.08);
  const bossHeadGeo = createChamferPlate(1.0, 0.82, 0.78, 0.98, 0.05);
  const bossThighGeo = createChamferPlate(0.7, 0.58, 1.05, 0.8, 0.04);
  const bossShinGeo = createChamferPlate(0.76, 0.95, 1.15, 0.92, 0.05);

  const geometriesToDispose: THREE.BufferGeometry[] = [
    dogChestGeo,
    dogSkullGeo,
    dogShoulderGeo,
    sapperDomeGeo,
    sapperCoreGeo,
    sapperRibGeo,
    sapperRingGeo,
    bossTorsoGeo,
    bossHeadGeo,
    bossThighGeo,
    bossShinGeo,
  ];

  function buildMechHound(castShadow: boolean): EnemyMeshBundle {
    const group = new THREE.Group();

    // Ribbed spine chassis & beveled front chest armor
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 1.1, 8), darkFrameMat);
    spine.rotation.x = Math.PI / 2;
    spine.position.y = 0.58;

    const frontChest = new THREE.Mesh(dogChestGeo, dogArmorMat);
    frontChest.position.set(0, 0.62, 0.24);
    frontChest.castShadow = castShadow;

    const rearHip = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.34, 0.42), gunmetalMat);
    rearHip.position.set(0, 0.58, -0.38);
    rearHip.castShadow = castShadow;

    // Dorsal cooling fin blades
    for (let f = 0; f < 3; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.18), chromeMat);
      fin.position.set(0, 0.86, 0.25 - f * 0.25);
      fin.rotation.x = -0.35;
      group.add(fin);
    }

    // Articulated armored skull, jaws & glowing optic slit
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 0.28, 8), darkFrameMat);
    neck.position.set(0, 0.72, 0.62);
    neck.rotation.x = Math.PI / 3;

    const skull = new THREE.Mesh(dogSkullGeo, dogArmorMat);
    skull.position.set(0, 0.8, 0.84);
    skull.castShadow = castShadow;

    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.34), gunmetalMat);
    jaw.position.set(0, 0.65, 0.9);
    jaw.rotation.x = 0.12;

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.1), redOpticMat);
    visor.position.set(0, 0.82, 1.1);

    // Side sensor ears + armored whip tail
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.14), chromeMat);
      ear.position.set(side * 0.19, 0.96, 0.72);
      ear.rotation.set(-0.4, 0, side * -0.2);
      group.add(ear);
    });

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.62, 6), chromeMat);
    tail.position.set(0, 0.72, -0.82);
    tail.rotation.x = -Math.PI * 0.38;

    // 4 Articulated digitigrade legs (grounded claws at y = 0)
    const legs = new THREE.Group();
    const legSpecs: [number, number][] = [
      [-0.32, 0.42],
      [0.32, 0.42],
      [-0.28, -0.4],
      [0.28, -0.4],
    ];
    legSpecs.forEach(([lx, lz]) => {
      const legUnit = new THREE.Group();
      legUnit.position.set(lx, 0.56, lz);

      const drum = new THREE.Mesh(dogShoulderGeo, chromeMat);
      const upper = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.3, 0.15), dogArmorMat);
      upper.position.set(0, -0.14, -0.04);
      upper.rotation.x = 0.32;

      const knee = new THREE.Mesh(new THREE.SphereGeometry(0.075, 6, 6), darkFrameMat);
      knee.position.set(0, -0.28, -0.09);

      const lower = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.3, 0.11), gunmetalMat);
      lower.position.set(0, -0.41, 0.01);
      lower.rotation.x = -0.35;

      const paw = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.22), darkFrameMat);
      paw.position.set(0, -0.52, 0.1);

      legUnit.add(drum, upper, knee, lower, paw);
      legs.add(legUnit);
    });

    group.add(spine, frontChest, rearHip, neck, skull, jaw, visor, tail, legs);
    return { group, animPart: legs, warningRing: null, beacon: null };
  }

  function buildSapperBomber(castShadow: boolean): EnemyMeshBundle {
    const group = new THREE.Group();

    // Base tripod stabilizer ring & 3 splayed mechanical legs grounded at y = 0
    const chassisRing = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.8, 0.22, 12), darkFrameMat);
    chassisRing.position.y = 0.34;

    for (let i = 0; i < 3; i++) {
      const ang = (i * Math.PI * 2) / 3;
      const strut = new THREE.Group();
      strut.rotation.y = ang;
      const legBeam = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.42, 0.22), gunmetalMat);
      legBeam.position.set(0, 0.22, 0.72);
      legBeam.rotation.x = -0.45;
      const footPad = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.1, 8), darkFrameMat);
      footPad.position.set(0, 0.05, 0.84);
      strut.add(legBeam, footPad);
      group.add(strut);
    }

    // Pressurized glowing volatile plasma core inside protective roll-cage ribs
    const volatileCore = new THREE.Mesh(sapperCoreGeo, redOpticMat);
    volatileCore.position.y = 0.84;

    for (let r = 0; r < 2; r++) {
      const rib = new THREE.Mesh(sapperRibGeo, chromeMat);
      rib.position.y = 0.84;
      rib.rotation.y = (r * Math.PI) / 2;
      group.add(rib);
    }

    // Armored upper dome shell & hazard trim
    const upperCap = new THREE.Mesh(sapperDomeGeo, sapperShellMat);
    upperCap.position.y = 1.02;
    upperCap.castShadow = castShadow;

    const hazardCollar = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 6, 16), amberHazardMat);
    hazardCollar.rotation.x = Math.PI / 2;
    hazardCollar.position.y = 1.04;

    // Top pulsing strobe beacon
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), redOpticMat);
    beacon.position.y = 1.62;

    const warningRing = new THREE.Mesh(
      sapperRingGeo,
      new THREE.MeshBasicMaterial({
        color: 0xff2244,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
      })
    );
    warningRing.position.y = 0.06;
    warningRing.scale.setScalar(0.01);
    warningRing.visible = false;

    group.add(chassisRing, volatileCore, upperCap, hazardCollar, beacon, warningRing);
    return { group, animPart: null, warningRing, beacon };
  }

  function buildTitanBoss(castShadow: boolean): EnemyMeshBundle {
    const group = new THREE.Group();

    // Twin Heavy Siege Legs (grounded flush at y = 0)
    [-0.95, 0.95].forEach((sx) => {
      const leg = new THREE.Group();
      leg.position.set(sx, 0, 0);

      const foot = new THREE.Mesh(createChamferPlate(0.85, 1.05, 0.28, 1.25, 0.04), bossDarkMat);
      foot.position.set(0, 0.14, 0.12);
      const shin = new THREE.Mesh(bossShinGeo, bossArmorMat);
      shin.position.set(0, 0.8, 0.04);
      shin.castShadow = castShadow;
      const kneeDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.72, 12), chromeMat);
      kneeDrum.rotation.z = Math.PI / 2;
      kneeDrum.position.set(0, 1.38, 0.18);
      const thigh = new THREE.Mesh(bossThighGeo, bossDarkMat);
      thigh.position.set(0, 1.9, 0);
      thigh.castShadow = castShadow;

      leg.add(foot, shin, kneeDrum, thigh);
      group.add(leg);
    });

    // Armored Pelvis & Hip Skirts
    const pelvis = new THREE.Mesh(createChamferPlate(1.9, 1.5, 0.65, 1.4, 0.05), bossDarkMat);
    pelvis.position.y = 2.45;
    group.add(pelvis);

    // Massive Beveled Dreadnought Torso & Glowing Crimson Reactor Furnace
    const torso = new THREE.Mesh(bossTorsoGeo, bossArmorMat);
    torso.position.y = 3.55;
    torso.castShadow = castShadow;

    const furnaceFrame = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.1, 8, 12), chromeMat);
    furnaceFrame.position.set(0, 3.55, 0.92);
    const furnaceCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 1), redOpticMat);
    furnaceCore.position.set(0, 3.55, 0.94);

    // Horned Sensor Head & Sweeping Crimson Cyclops Visor
    const head = new THREE.Mesh(bossHeadGeo, bossDarkMat);
    head.position.set(0, 4.95, 0.12);
    const visorGlass = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.24, 0.14), visorDarkMat);
    visorGlass.position.set(0, 4.96, 0.62);
    const eyeBar = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.08), redOpticMat);
    eyeBar.position.set(0, 4.96, 0.68);
    [-1, 1].forEach((side) => {
      const horn = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.65, 5), chromeMat);
      horn.position.set(side * 0.48, 5.42, 0.18);
      horn.rotation.set(0.2, 0, side * -0.45);
      group.add(horn);
    });

    // Twin Shoulder 6-Tube Missile Pods & Dual Rotary Siege Arm Cannons
    [-1, 1].forEach((side) => {
      const pod = new THREE.Mesh(createChamferPlate(1.05, 0.92, 1.0, 1.45, 0.04), bossDarkMat);
      pod.position.set(side * 1.78, 4.38, 0.08);
      pod.castShadow = castShadow;

      // 6 missile warhead tips
      for (let r = 0; r < 2; r++) {
        for (let c = 0; c < 3; c++) {
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), amberHazardMat);
          tip.position.set(side * 1.78 + (c - 1) * 0.26, 4.2 + r * 0.34, 0.82);
          group.add(tip);
        }
      }

      // Massive Shoulder Pauldron + Rotary Arm Cannon
      const armHousing = new THREE.Mesh(createChamferPlate(0.72, 0.6, 0.82, 1.5, 0.04), bossArmorMat);
      armHousing.position.set(side * 1.92, 3.05, 0.45);
      for (let b = 0; b < 3; b++) {
        const ang = (b * Math.PI * 2) / 3;
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.35, 8), chromeMat);
        barrel.rotation.x = Math.PI / 2;
        barrel.position.set(
          side * 1.92 + Math.cos(ang) * 0.16,
          3.05 + Math.sin(ang) * 0.16,
          1.45
        );
        group.add(barrel);
      }
      const muzzleGlow = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.045, 6, 14), redOpticMat);
      muzzleGlow.position.set(side * 1.92, 3.05, 2.08);

      group.add(pod, armHousing, muzzleGlow);
    });

    group.add(torso, furnaceFrame, furnaceCore, head, visorGlass, eyeBar);
    return { group, animPart: null, warningRing: null, beacon: null };
  }

  return {
    buildEnemyMesh(type: EnemyType, castShadow: boolean): EnemyMeshBundle {
      if (type === 'dog') return buildMechHound(castShadow);
      if (type === 'bomber') return buildSapperBomber(castShadow);
      return buildTitanBoss(castShadow);
    },
    dispose() {
      geometriesToDispose.forEach((g) => g.dispose());
      darkFrameMat.dispose();
      gunmetalMat.dispose();
      chromeMat.dispose();
      dogArmorMat.dispose();
      sapperShellMat.dispose();
      bossArmorMat.dispose();
      bossDarkMat.dispose();
      redOpticMat.dispose();
      amberHazardMat.dispose();
      visorDarkMat.dispose();
    },
  };
}
