import * as THREE from 'three';
import { MechaTier } from './types';

function createContactShadowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.7)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.3)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Creates a chamfered/tapered armored plate centered on X/Y, extruded along Z */
function createChamferPlate(
  topW: number,
  botW: number,
  h: number,
  depth: number,
  bevel = 0.03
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

/** Creates a LatheGeometry bell thruster nozzle pointing down (-Y) */
function createThrusterNozzle(radius: number, height: number): THREE.LatheGeometry {
  const pts = [
    new THREE.Vector2(radius * 0.45, height * 0.5),
    new THREE.Vector2(radius * 0.55, height * 0.2),
    new THREE.Vector2(radius * 0.85, -height * 0.2),
    new THREE.Vector2(radius, -height * 0.5),
    new THREE.Vector2(radius * 0.78, -height * 0.5),
    new THREE.Vector2(radius * 0.38, height * 0.4),
  ];
  return new THREE.LatheGeometry(pts, 12);
}

/** Creates a sleek swept wing blade shape */
function createWingBlade(length: number, rootChord: number, tipChord: number, thickness: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -rootChord * 0.5);
  shape.lineTo(length, -tipChord * 0.25);
  shape.lineTo(length * 1.05, tipChord * 0.45);
  shape.lineTo(0, rootChord * 0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.015,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -thickness / 2);
  return geo;
}

export interface GunnerModel {
  root: THREE.Group;
  legs: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  upper: THREE.Group;
  rifle: THREE.Group;
  baseArmorMat: THREE.MeshStandardMaterial;
  accentArmorMat: THREE.MeshStandardMaterial;
  mk2Group: THREE.Group;
  mk3Group: THREE.Group;
}

export interface ValkyrieModel {
  root: THREE.Group;
  legs: THREE.Group;
  legL: THREE.Group;
  legR: THREE.Group;
  upper: THREE.Group;
  ponytail: THREE.Group;
  bowGroup: THREE.Group;
  baseMat: THREE.MeshStandardMaterial;
  silverMat: THREE.MeshStandardMaterial;
  mk2Group: THREE.Group;
  mk3Group: THREE.Group;
}

export interface FunnelUnit {
  mesh: THREE.Group;
  angleOffset: number;
  cooldown: number;
}

export interface MechaSquad {
  gunner: GunnerModel;
  valkyrie: ValkyrieModel;
  funnels: FunnelUnit[];
}

export function createMechaSquad(scene: THREE.Scene): MechaSquad {
  const shadowTex = createContactShadowTexture();
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });

  // Shared mechanical joint & optic materials (calibrated roughness contrast >= 0.25)
  const frameMat = new THREE.MeshStandardMaterial({ color: 0x181c22, roughness: 0.72, metalness: 0.42 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xb6c7d6, roughness: 0.16, metalness: 0.94 });
  const gunMetalMat = new THREE.MeshStandardMaterial({ color: 0x2a333d, roughness: 0.36, metalness: 0.86 });
  const visorGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0x06202e,
    roughness: 0.1,
    metalness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
  });
  const glowCyanMat = new THREE.MeshBasicMaterial({ color: 0x00f0ff });
  const glowCoreMat = new THREE.MeshStandardMaterial({
    color: 0x00f0ff,
    emissive: 0x00e5ff,
    emissiveIntensity: 1.4,
    roughness: 0.2,
    metalness: 0.1,
  });

  // =========================================================================
  // 1. HEAVY MECHA GUNNER (Multi-part Armored Mecha with Pistons & Thrusters)
  // =========================================================================
  const gRoot = new THREE.Group();
  const gContact = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), shadowMat);
  gContact.rotation.x = -Math.PI / 2;
  gContact.position.y = 0.025;
  gRoot.add(gContact);

  const baseArmorMat = new THREE.MeshStandardMaterial({ color: 0x202a34, roughness: 0.48, metalness: 0.72 });
  const accentArmorMat = new THREE.MeshStandardMaterial({ color: 0x164a5c, roughness: 0.24, metalness: 0.86 });

  const gLegs = new THREE.Group();

  const buildGunnerLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.36, 1.04, 0);

    // Hip spherical rotor
    const hipDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.24, 10), frameMat);
    hipDrum.rotation.z = Math.PI / 2;
    leg.add(hipDrum);

    // Thigh inner frame + beveled thigh armor
    const thighFrame = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.48, 8), frameMat);
    thighFrame.position.y = -0.24;
    const thighPlate = new THREE.Mesh(createChamferPlate(0.32, 0.26, 0.44, 0.34, 0.03), baseArmorMat);
    thighPlate.position.set(0, -0.23, 0.02);
    thighPlate.castShadow = true;
    leg.add(thighFrame, thighPlate);

    // Knee actuator drum + pointed kneecap guard
    const kneeDrum = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 10), chromeMat);
    kneeDrum.rotation.z = Math.PI / 2;
    kneeDrum.position.y = -0.5;
    const kneeGuard = new THREE.Mesh(createChamferPlate(0.24, 0.16, 0.26, 0.16, 0.025), accentArmorMat);
    kneeGuard.position.set(0, -0.48, 0.18);
    kneeGuard.rotation.x = -0.15;
    leg.add(kneeDrum, kneeGuard);

    // Lower shin greave + rear calf hydraulic piston + side vent fin
    const shin = new THREE.Mesh(createChamferPlate(0.28, 0.36, 0.44, 0.36, 0.03), baseArmorMat);
    shin.position.set(0, -0.74, 0.02);
    shin.castShadow = true;
    const calfPiston = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.36, 8), chromeMat);
    calfPiston.position.set(0, -0.72, -0.2);
    calfPiston.rotation.x = 0.22;
    const sideFin = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.28, 0.18), accentArmorMat);
    sideFin.position.set(side * 0.2, -0.72, -0.04);
    leg.add(shin, calfPiston, sideFin);

    // Grounded armored sabaton foot (bottom sits flush at y = -1.04 => world y = 0)
    const ankleJoint = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), frameMat);
    ankleJoint.position.set(0, -0.92, 0);
    const footMain = new THREE.Mesh(createChamferPlate(0.32, 0.42, 0.14, 0.44, 0.02), accentArmorMat);
    footMain.position.set(0, -0.97, 0.08);
    footMain.castShadow = true;
    const toeGuard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.22), baseArmorMat);
    toeGuard.position.set(0, -0.99, 0.28);
    const heelSpur = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.18), frameMat);
    heelSpur.position.set(0, -0.99, -0.18);
    leg.add(ankleJoint, footMain, toeGuard, heelSpur);

    return leg;
  };

  const gLegL = buildGunnerLeg(-1);
  const gLegR = buildGunnerLeg(1);

  // Pelvis & articulated waist skirts
  const pelvis = new THREE.Mesh(createChamferPlate(0.76, 0.54, 0.3, 0.54, 0.03), frameMat);
  pelvis.position.y = 1.08;
  const crotchPlate = new THREE.Mesh(createChamferPlate(0.26, 0.18, 0.32, 0.18, 0.02), accentArmorMat);
  crotchPlate.position.set(0, 1.05, 0.26);

  [-1, 1].forEach((side) => {
    const hipSkirt = new THREE.Mesh(createChamferPlate(0.36, 0.44, 0.32, 0.08, 0.02), accentArmorMat);
    hipSkirt.position.set(side * 0.5, 1.04, 0.02);
    hipSkirt.rotation.y = side * (Math.PI / 2);
    hipSkirt.rotation.x = side * 0.22;
    gLegs.add(hipSkirt);
  });

  // Ribbed hydraulic waist column
  const waistCore = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.26, 12), frameMat);
  waistCore.position.y = 1.28;
  const waistRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.03, 6, 16), chromeMat);
  waistRing.rotation.x = Math.PI / 2;
  waistRing.position.y = 1.28;

  gLegs.add(gLegL, gLegR, pelvis, crotchPlate, waistCore, waistRing);
  gRoot.add(gLegs);

  // Upper Body
  const gUpper = new THREE.Group();
  gUpper.position.y = 1.32;

  // Inner torso frame + angled beveled chest breastplate
  const torsoHull = new THREE.Mesh(createChamferPlate(1.06, 0.78, 0.78, 0.68, 0.04), baseArmorMat);
  torsoHull.position.y = 0.42;
  torsoHull.castShadow = true;
  gUpper.add(torsoHull);

  const chestBevelL = new THREE.Mesh(createChamferPlate(0.38, 0.32, 0.46, 0.18, 0.025), accentArmorMat);
  chestBevelL.position.set(-0.28, 0.5, 0.34);
  chestBevelL.rotation.set(-0.18, -0.18, 0);
  const chestBevelR = new THREE.Mesh(createChamferPlate(0.38, 0.32, 0.46, 0.18, 0.025), accentArmorMat);
  chestBevelR.position.set(0.28, 0.5, 0.34);
  chestBevelR.rotation.set(-0.18, 0.18, 0);
  gUpper.add(chestBevelL, chestBevelR);

  // Recessed glowing reactor core & armored bezel
  const coreCollar = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.045, 8, 8), chromeMat);
  coreCollar.position.set(0, 0.48, 0.38);
  const coreCrystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), glowCoreMat);
  coreCrystal.position.set(0, 0.48, 0.39);
  gUpper.add(coreCollar, coreCrystal);

  // Dorsal tactical thruster backpack with Lathe nozzles
  const backpack = new THREE.Mesh(createChamferPlate(0.66, 0.58, 0.58, 0.32, 0.03), frameMat);
  backpack.position.set(0, 0.48, -0.44);
  gUpper.add(backpack);
  const nozzleGeo = createThrusterNozzle(0.13, 0.24);
  [-0.2, 0.2].forEach((nx) => {
    const nozzle = new THREE.Mesh(nozzleGeo, chromeMat);
    nozzle.position.set(nx, 0.18, -0.5);
    nozzle.rotation.x = 0.28;
    const exhaust = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), glowCyanMat);
    exhaust.position.set(nx, 0.12, -0.52);
    gUpper.add(nozzle, exhaust);
  });

  // Sculpted Mecha Head (Helmet cowl, clearcoat visor, optic slit, twin antennae)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.17, 0.16, 10), frameMat);
  neck.position.set(0, 0.85, 0.02);
  const gHeadGroup = new THREE.Group();
  gHeadGroup.position.set(0, 1.06, 0.04);

  const helmetMain = new THREE.Mesh(createChamferPlate(0.42, 0.36, 0.38, 0.48, 0.04), accentArmorMat);
  helmetMain.castShadow = true;
  const helmetCrest = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.44), chromeMat);
  helmetCrest.position.set(0, 0.2, -0.02);
  const visorShield = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.1), visorGlassMat);
  visorShield.position.set(0, 0.01, 0.24);
  const opticSlit = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.055, 0.05), glowCyanMat);
  opticSlit.position.set(0, 0.01, 0.27);
  gHeadGroup.add(helmetMain, helmetCrest, visorShield, opticSlit);

  [-1, 1].forEach((side) => {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.26, 0.1), chromeMat);
    fin.position.set(side * 0.24, 0.14, 0.04);
    fin.rotation.set(-0.25, 0, side * -0.2);
    gHeadGroup.add(fin);
  });
  gUpper.add(neck, gHeadGroup);

  // Multi-part Layered Shoulder Pauldrons & Articulated Arms
  [-1, 1].forEach((side) => {
    const shGroup = new THREE.Group();
    shGroup.position.set(side * 0.74, 0.68, 0);

    const shDrum = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 10), frameMat);
    const pauldronTop = new THREE.Mesh(createChamferPlate(0.46, 0.54, 0.34, 0.56, 0.03), accentArmorMat);
    pauldronTop.position.set(side * 0.06, 0.12, 0);
    pauldronTop.rotation.z = side * -0.22;
    pauldronTop.castShadow = true;

    const pauldronFlap = new THREE.Mesh(createChamferPlate(0.38, 0.44, 0.22, 0.46, 0.02), baseArmorMat);
    pauldronFlap.position.set(side * 0.16, -0.08, 0);
    pauldronFlap.rotation.z = side * -0.35;

    const shVent = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.22, 0.28), glowCyanMat);
    shVent.position.set(side * 0.3, 0.08, 0);

    // Upper arm + elbow + forearm gauntlet
    const bicep = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.1, 0.32, 8), frameMat);
    bicep.position.set(side * 0.05, -0.24, 0);
    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), chromeMat);
    elbow.position.set(side * 0.05, -0.42, 0);
    const forearm = new THREE.Mesh(createChamferPlate(0.24, 0.2, 0.38, 0.28, 0.02), baseArmorMat);
    forearm.position.set(side * 0.05, -0.42, 0.2);
    forearm.rotation.x = Math.PI / 2;

    shGroup.add(shDrum, pauldronTop, pauldronFlap, shVent, bicep, elbow, forearm);
    gUpper.add(shGroup);
  });

  // Heavy Ion Rail-Rifle (Receiver, Cooling Shroud, Twin Rails, Scope, Muzzle Brake)
  const rifle = new THREE.Group();
  rifle.position.set(0.76, 0.26, 0.42);
  const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.85), gunMetalMat);
  receiver.position.z = 0.25;
  receiver.castShadow = true;
  const barrelTop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.08, 1.05), chromeMat);
  barrelTop.position.set(0, 0.11, 0.72);
  const barrelBot = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.09, 0.95), gunMetalMat);
  barrelBot.position.set(0, -0.08, 0.68);
  const coilCore = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.92), glowCyanMat);
  coilCore.position.set(0, 0.02, 0.7);
  const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.18, 8), frameMat);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 0.02, 1.24);
  const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.065, 0.34, 8), frameMat);
  scope.rotation.x = Math.PI / 2;
  scope.position.set(0, 0.2, 0.28);
  const scopeLens = new THREE.Mesh(new THREE.CircleGeometry(0.045, 8), glowCyanMat);
  scopeLens.position.set(0, 0.2, 0.46);
  rifle.add(receiver, barrelTop, barrelBot, coilCore, muzzle, scope, scopeLens);
  gUpper.add(rifle);

  // Mk.II Dorsal Shoulder Plasma Rail Cannons
  const gMk2Group = new THREE.Group();
  [-0.56, 0.56].forEach((sx) => {
    const mountArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.38, 0.16), frameMat);
    mountArm.position.set(sx, 0.96, -0.25);
    const podHousing = new THREE.Mesh(createChamferPlate(0.32, 0.28, 0.28, 0.78, 0.025), gunMetalMat);
    podHousing.position.set(sx, 1.16, 0.05);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.085, 0.7, 10), chromeMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(sx, 1.16, 0.65);
    const muzzleRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.02, 6, 12), glowCyanMat);
    muzzleRing.position.set(sx, 1.16, 0.98);
    gMk2Group.add(mountArm, podHousing, barrel, muzzleRing);
  });
  gMk2Group.visible = false;
  gUpper.add(gMk2Group);

  // Mk.III Titan Gold V-Fin Crown & Layered Mechanical Flight Wings
  const gMk3Group = new THREE.Group();
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xffbe2e,
    roughness: 0.16,
    metalness: 0.94,
    clearcoat: 0.6,
  });

  // V-Fin Crown
  [-1, 1].forEach((side) => {
    const vFin = new THREE.Mesh(createWingBlade(0.46, 0.1, 0.03, 0.035), goldMat);
    vFin.position.set(side * 0.04, 1.24, 0.24);
    vFin.rotation.set(0.2, side * -0.25, side * 0.52);
    if (side === -1) vFin.scale.x = -1;
    gMk3Group.add(vFin);
  });

  // Multi-blade swept dorsal Titan Wings
  const mainWingGeo = createWingBlade(1.45, 0.42, 0.14, 0.06);
  const subWingGeo = createWingBlade(1.1, 0.28, 0.08, 0.04);
  [-1, 1].forEach((side) => {
    const wingBinder = new THREE.Group();
    wingBinder.position.set(side * 0.38, 0.72, -0.45);
    wingBinder.rotation.set(0.18, side * -0.42, side * 0.28);

    const upperBlade = new THREE.Mesh(mainWingGeo, goldMat);
    const upperGlow = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.09), glowCyanMat);
    upperGlow.position.set(side * 0.65, 0, 0);

    const lowerBlade = new THREE.Mesh(subWingGeo, accentArmorMat);
    lowerBlade.position.set(0, -0.26, -0.05);
    lowerBlade.rotation.z = side * -0.28;

    if (side === -1) {
      upperBlade.scale.x = -1;
      lowerBlade.scale.x = -1;
    }

    wingBinder.add(upperBlade, upperGlow, lowerBlade);
    gMk3Group.add(wingBinder);
  });
  gMk3Group.visible = false;
  gUpper.add(gMk3Group);

  gRoot.add(gUpper);
  scene.add(gRoot);

  // =========================================================================
  // 2. VALKYRIE LIGHT-BOW WARRIOR (Agile Cyber-Armor + Compound Light Bow)
  // =========================================================================
  const vRoot = new THREE.Group();
  vRoot.position.set(-1.8, 0, -1.2);
  const vContact = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), shadowMat);
  vContact.rotation.x = -Math.PI / 2;
  vContact.position.y = 0.025;
  vRoot.add(vContact);

  const baseMat = new THREE.MeshStandardMaterial({ color: 0x1a1f28, roughness: 0.65, metalness: 0.42 });
  const silverMat = new THREE.MeshStandardMaterial({ color: 0xaec3d6, roughness: 0.2, metalness: 0.9 });

  const vLegs = new THREE.Group();
  const buildValkyrieLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.2, 0.94, 0);

    const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.095, 0.26, 6, 10), baseMat);
    thigh.position.y = -0.22;
    thigh.castShadow = true;

    const thighGuard = new THREE.Mesh(createChamferPlate(0.16, 0.13, 0.28, 0.12, 0.015), silverMat);
    thighGuard.position.set(side * 0.04, -0.22, 0.08);

    const knee = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), chromeMat);
    knee.position.y = -0.44;
    const kneeCap = new THREE.Mesh(createChamferPlate(0.14, 0.1, 0.18, 0.1, 0.015), silverMat);
    kneeCap.position.set(0, -0.43, 0.09);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.068, 0.42, 10), silverMat);
    shin.position.y = -0.68;
    shin.castShadow = true;

    // Grounded sleek combat boot (bottom flush at y = -0.94 => world y = 0)
    const bootToe = new THREE.Mesh(createChamferPlate(0.14, 0.18, 0.1, 0.28, 0.015), baseMat);
    bootToe.position.set(0, -0.89, 0.06);
    const bootHeel = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.1), silverMat);
    bootHeel.position.set(0, -0.88, -0.09);

    leg.add(thigh, thighGuard, knee, kneeCap, shin, bootToe, bootHeel);
    return leg;
  };

  const vLegL = buildValkyrieLeg(-1);
  const vLegR = buildValkyrieLeg(1);

  const vPelvis = new THREE.Mesh(createChamferPlate(0.46, 0.34, 0.2, 0.34, 0.02), baseMat);
  vPelvis.position.y = 0.96;
  [-1, 1].forEach((side) => {
    const hipWing = new THREE.Mesh(createWingBlade(0.32, 0.18, 0.05, 0.03), silverMat);
    hipWing.position.set(side * 0.24, 0.96, -0.02);
    hipWing.rotation.set(0.2, side * -0.45, side * -0.55);
    if (side === -1) hipWing.scale.x = -1;
    vLegs.add(hipWing);
  });
  vLegs.add(vLegL, vLegR, vPelvis);
  vRoot.add(vLegs);

  const vUpper = new THREE.Group();
  vUpper.position.y = 1.02;

  // Slim contoured undersuit + sculpted silver breastplate
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.2, 0.56, 12), baseMat);
  torso.scale.set(1.15, 1, 0.78);
  torso.position.y = 0.32;
  torso.castShadow = true;
  vUpper.add(torso);

  const cuirass = new THREE.Mesh(createChamferPlate(0.56, 0.42, 0.36, 0.38, 0.03), silverMat);
  cuirass.position.set(0, 0.42, 0.03);
  const chestGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), glowCoreMat);
  chestGem.position.set(0, 0.44, 0.22);
  vUpper.add(cuirass, chestGem);

  // Micro dorsal thruster unit
  const vPack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.18), silverMat);
  vPack.position.set(0, 0.44, -0.22);
  const microNozzle = createThrusterNozzle(0.065, 0.14);
  [-0.1, 0.1].forEach((nx) => {
    const mn = new THREE.Mesh(microNozzle, chromeMat);
    mn.position.set(nx, 0.24, -0.26);
    mn.rotation.x = 0.28;
    vUpper.add(mn);
  });
  vUpper.add(vPack);

  // Cyber-Helmet Head + Clearcoat Visor + Swept Sensor Ears
  const vNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.1, 0.14, 8), baseMat);
  vNeck.position.y = 0.64;
  const vHeadGroup = new THREE.Group();
  vHeadGroup.position.set(0, 0.82, 0.02);

  const vHelmet = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 12), silverMat);
  vHelmet.scale.set(0.95, 1.05, 1.05);
  vHelmet.castShadow = true;
  const vVisorGlass = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.11, 12, 1, false, -1.1, 2.2), visorGlassMat);
  vVisorGlass.position.set(0, 0.01, 0.02);
  const vVisorGlow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.045, 0.04), glowCyanMat);
  vVisorGlow.position.set(0, 0.01, 0.19);
  vHeadGroup.add(vHelmet, vVisorGlass, vVisorGlow);

  [-1, 1].forEach((side) => {
    const earFin = new THREE.Mesh(createWingBlade(0.24, 0.12, 0.03, 0.025), silverMat);
    earFin.position.set(side * 0.17, 0.04, -0.02);
    earFin.rotation.set(0.2, side * -0.5, side * 0.35);
    if (side === -1) earFin.scale.x = -1;
    vHeadGroup.add(earFin);
  });
  vUpper.add(vNeck, vHeadGroup);

  // Articulated 3-segment Ponytail
  const ponytail = new THREE.Group();
  ponytail.position.set(0, 0.86, -0.18);
  const hairRing = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.022, 6, 12), glowCyanMat);
  const ptSeg1 = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.42, 8), baseMat);
  ptSeg1.rotation.x = -Math.PI * 0.72;
  ptSeg1.position.set(0, -0.16, -0.15);
  const ptSeg2 = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.46, 8), baseMat);
  ptSeg2.rotation.x = -Math.PI * 0.82;
  ptSeg2.position.set(0, -0.4, -0.28);
  const ptTip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.25, 6), glowCyanMat);
  ptTip.rotation.x = -Math.PI * 0.86;
  ptTip.position.set(0, -0.58, -0.34);
  ponytail.add(hairRing, ptSeg1, ptSeg2, ptTip);
  vUpper.add(ponytail);

  // Sculpted Left & Right Arms
  [-1, 1].forEach((side) => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.36, 0.48, 0);
    const shPad = new THREE.Mesh(createChamferPlate(0.2, 0.16, 0.16, 0.22, 0.02), silverMat);
    shPad.rotation.z = side * -0.3;
    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.26, 8), baseMat);
    upperArm.position.y = -0.16;
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.28, 8), silverMat);
    forearm.position.set(0, -0.26, 0.14);
    forearm.rotation.x = Math.PI / 2.2;
    arm.add(shPad, upperArm, forearm);
    vUpper.add(arm);
  });

  // Compound Holographic Energy Longbow
  const bowGroup = new THREE.Group();
  bowGroup.position.set(-0.42, 0.34, 0.38);

  const bowGrip = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.12), chromeMat);
  const limbGeo = createWingBlade(0.68, 0.12, 0.04, 0.04);
  const topLimb = new THREE.Mesh(limbGeo, glowCoreMat);
  topLimb.position.set(0, 0.12, 0.02);
  topLimb.rotation.set(0, -Math.PI / 2, 1.15);

  const botLimb = new THREE.Mesh(limbGeo, glowCoreMat);
  botLimb.position.set(0, -0.12, 0.02);
  botLimb.rotation.set(0, -Math.PI / 2, -1.15);
  botLimb.scale.y = -1;

  const bowString = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1.24, 6), glowCyanMat);
  bowString.position.set(0, 0, -0.16);
  const nockedArrow = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.88, 6), glowCyanMat);
  nockedArrow.rotation.x = Math.PI / 2;
  nockedArrow.position.set(0, 0, 0.22);

  bowGroup.add(bowGrip, topLimb, botLimb, bowString, nockedArrow);

  const vMk2Group = new THREE.Group();
  const bladeMat = new THREE.MeshBasicMaterial({ color: 0x55ffff, transparent: true, opacity: 0.85 });
  const arcBladeGeo = createWingBlade(0.85, 0.16, 0.03, 0.025);
  const bladeT = new THREE.Mesh(arcBladeGeo, bladeMat);
  bladeT.position.set(0, 0.2, 0.12);
  bladeT.rotation.set(0, -Math.PI / 2, 1.05);
  const bladeB = new THREE.Mesh(arcBladeGeo, bladeMat);
  bladeB.position.set(0, -0.2, 0.12);
  bladeB.rotation.set(0, -Math.PI / 2, -1.05);
  bladeB.scale.y = -1;
  vMk2Group.add(bladeT, bladeB);
  vMk2Group.visible = false;
  bowGroup.add(vMk2Group);
  vUpper.add(bowGroup);

  // Mk.III 3-Tier Feather-Blade Holographic Wings with Gold Wing Binders
  const vMk3Group = new THREE.Group();
  const wingHoloMat = new THREE.MeshBasicMaterial({
    color: 0x00f0ff,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  [-1, 1].forEach((side) => {
    const binder = new THREE.Mesh(createChamferPlate(0.18, 0.12, 0.36, 0.16, 0.02), goldMat);
    binder.position.set(side * 0.28, 0.5, -0.26);
    binder.rotation.z = side * -0.3;
    vMk3Group.add(binder);

    for (let layer = 0; layer < 3; layer++) {
      const featherGeo = createWingBlade(1.45 - layer * 0.24, 0.26, 0.06, 0.02);
      const wing = new THREE.Mesh(featherGeo, wingHoloMat);
      wing.position.set(side * 0.32, 0.56 - layer * 0.14, -0.28);
      wing.rotation.set(0.18, side * -0.35, side * (0.45 - layer * 0.32));
      if (side === -1) wing.scale.x = -1;
      vMk3Group.add(wing);
    }
  });
  vMk3Group.visible = false;
  vUpper.add(vMk3Group);

  vRoot.add(vUpper);
  scene.add(vRoot);

  // =========================================================================
  // 3. 4 AUTONOMOUS BLACK-GOLD PRECISION FUNNELS
  // =========================================================================
  const funnels: FunnelUnit[] = [];
  const fBlackMat = new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.36, metalness: 0.85 });
  const fGoldMat = new THREE.MeshPhysicalMaterial({
    color: 0xffbe2e,
    roughness: 0.16,
    metalness: 0.94,
    clearcoat: 0.5,
  });

  for (let i = 0; i < 4; i++) {
    const fGroup = new THREE.Group();
    const hull = new THREE.Mesh(new THREE.OctahedronGeometry(0.26, 1), fBlackMat);
    hull.scale.set(0.85, 0.72, 1.55);
    const gyroRing = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.04, 8, 20), fGoldMat);
    const finTop = new THREE.Mesh(createWingBlade(0.34, 0.14, 0.04, 0.025), fGoldMat);
    finTop.rotation.set(0, Math.PI / 2, Math.PI / 2);
    finTop.position.set(0, 0.16, -0.1);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), glowCyanMat);
    lens.position.z = 0.34;
    const thruster = new THREE.Mesh(createThrusterNozzle(0.08, 0.14), chromeMat);
    thruster.rotation.x = Math.PI / 2;
    thruster.position.z = -0.36;
    fGroup.add(hull, gyroRing, finTop, lens, thruster);
    fGroup.visible = false;
    scene.add(fGroup);

    funnels.push({
      mesh: fGroup,
      angleOffset: (i * Math.PI) / 2,
      cooldown: Math.random() * 0.25,
    });
  }

  return {
    gunner: {
      root: gRoot,
      legs: gLegs,
      legL: gLegL,
      legR: gLegR,
      upper: gUpper,
      rifle,
      baseArmorMat,
      accentArmorMat,
      mk2Group: gMk2Group,
      mk3Group: gMk3Group,
    },
    valkyrie: {
      root: vRoot,
      legs: vLegs,
      legL: vLegL,
      legR: vLegR,
      upper: vUpper,
      ponytail,
      bowGroup,
      baseMat,
      silverMat,
      mk2Group: vMk2Group,
      mk3Group: vMk3Group,
    },
    funnels,
  };
}

export function applyMechaTierVisuals(squad: MechaSquad, tier: MechaTier): void {
  const { gunner: g, valkyrie: v, funnels } = squad;
  g.mk2Group.visible = tier >= 2;
  g.mk3Group.visible = tier >= 3;
  v.mk2Group.visible = tier >= 2;
  v.mk3Group.visible = tier >= 3;
  funnels.forEach((f) => {
    f.mesh.visible = tier >= 3;
  });

  if (tier === 1) {
    g.baseArmorMat.color.setHex(0x202a34);
    g.accentArmorMat.color.setHex(0x164a5c);
    v.baseMat.color.setHex(0x1a1f28);
    v.silverMat.color.setHex(0xaec3d6);
  } else if (tier === 2) {
    g.baseArmorMat.color.setHex(0x142434);
    g.accentArmorMat.color.setHex(0x008fb3);
    v.baseMat.color.setHex(0x122232);
    v.silverMat.color.setHex(0x6fdcf5);
  } else {
    g.baseArmorMat.color.setHex(0x101318);
    g.accentArmorMat.color.setHex(0xffbe2e);
    v.baseMat.color.setHex(0x101318);
    v.silverMat.color.setHex(0xffbe2e);
  }
}
