import * as THREE from 'three';
import {
  myHoodPos,
  reagentHoodPos,
  MAX_CYL_ML,
  CYL_INNER_H
} from './state.js';

export const roomW = 13.6;
export const roomD = 14.4;
export const playerRadius = 0.42;

export const GRAD_BOTTOM_RATIO = 0.99;
export const GRAD_TOP_RATIO = 0.06;

export const VOL_FLASK_MARK_Y = 0.155;

export function getCylinderLiquidHeight(volumeMl) {
  const frac = Math.max(0, Math.min(1, volumeMl / MAX_CYL_ML));
  const bottomOffset = (1 - GRAD_BOTTOM_RATIO) * CYL_INNER_H;
  const span = (GRAD_BOTTOM_RATIO - GRAD_TOP_RATIO) * CYL_INNER_H;
  return Math.max(0.004, bottomOffset + frac * span);
}

// 100mLメスフラスコ内の体積(mL) -> 凹メニスカス最下部の高さ(m)
// 100.0mL で標線(y = 0.155)にぴったり一致する
export function getVolFlaskLiquidHeight(volumeMl) {
  const v = Math.max(0, Math.min(105, volumeMl));
  if (v <= 0.05) return 0.008;
  if (v <= 90) {
    return 0.008 + (v / 90) * (0.088 - 0.008);
  }
  if (v <= 100) {
    return 0.088 + ((v - 90) / 10) * (VOL_FLASK_MARK_Y - 0.088);
  }
  return VOL_FLASK_MARK_Y + ((v - 100) / 5) * (0.188 - VOL_FLASK_MARK_Y);
}

const VOL_FLASK_INNER_PROFILE = [
  [0.008, 0.034],
  [0.028, 0.0385],
  [0.062, 0.0295],
  [0.088, 0.0102],
  [0.193, 0.0094]
];

function getVolFlaskInnerRadius(y) {
  if (y <= VOL_FLASK_INNER_PROFILE[0][0]) return VOL_FLASK_INNER_PROFILE[0][1];
  for (let i = 0; i < VOL_FLASK_INNER_PROFILE.length - 1; i++) {
    const [y0, r0] = VOL_FLASK_INNER_PROFILE[i];
    const [y1, r1] = VOL_FLASK_INNER_PROFILE[i + 1];
    if (y <= y1) {
      const t = (y - y0) / Math.max(0.0001, y1 - y0);
      return r0 + (r1 - r0) * t;
    }
  }
  return VOL_FLASK_INNER_PROFILE[VOL_FLASK_INNER_PROFILE.length - 1][1];
}

function getVolFlaskMeniscusDepth(h, rSurface) {
  const baseDepth = rSurface < 0.014 ? 0.0036 : 0.0022;
  return Math.min(baseDepth, Math.max(0.001, (h - 0.008) * 0.4));
}

// メスフラスコ内壁に沿った凹メニスカス付き液柱
export function createVolFlaskLiquidGeometry(volumeMl) {
  const yBottom = 0.008;
  const h = Math.max(yBottom + 0.003, getVolFlaskLiquidHeight(volumeMl));
  const rSurface = getVolFlaskInnerRadius(h);
  const depth = getVolFlaskMeniscusDepth(h, rSurface);
  const yRim = Math.min(0.192, h + depth);
  const rRim = getVolFlaskInnerRadius(yRim);

  const pts = [new THREE.Vector2(0, yBottom), new THREE.Vector2(getVolFlaskInnerRadius(yBottom), yBottom)];
  for (const [py, pr] of VOL_FLASK_INNER_PROFILE) {
    if (py > yBottom && py < yRim) {
      pts.push(new THREE.Vector2(pr, py));
    }
  }
  pts.push(new THREE.Vector2(rRim, yRim));

  const steps = 14;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps; // 0(壁際) -> 1(中央)
    const r = rRim * (1 - t);
    const y = h + (yRim - h) * Math.pow(1 - t, 2.4);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  return geo;
}

// メスフラスコ液面の凹メニスカス上面キャップ
export function createVolFlaskMeniscusCapGeometry(volumeMl) {
  const h = Math.max(0.011, getVolFlaskLiquidHeight(volumeMl));
  const rSurface = getVolFlaskInnerRadius(h);
  const depth = getVolFlaskMeniscusDepth(h, rSurface);
  const yRim = Math.min(0.192, h + depth);
  const rRim = getVolFlaskInnerRadius(yRim);

  const pts = [];
  const steps = 14;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0(中央) -> 1(壁際)
    const r = rRim * t;
    const y = h + (yRim - h) * Math.pow(t, 2.4);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  return geo;
}

const PIPETTE_INNER_PROFILES = {
  10: [
    [0.006, 0.0018],
    [0.030, 0.0031],
    [0.134, 0.0031],
    [0.152, 0.0078],
    [0.170, 0.0098],
    [0.188, 0.0078],
    [0.206, 0.0031],
    [0.335, 0.0031]
  ],
  20: [
    [0.006, 0.0018],
    [0.030, 0.0036],
    [0.105, 0.0036],
    [0.132, 0.0143],
    [0.168, 0.0183],
    [0.204, 0.0143],
    [0.230, 0.0036],
    [0.335, 0.0036]
  ]
};

export function getPipetteInnerRadius(capacityMl, y) {
  const profile = capacityMl === 20 ? PIPETTE_INNER_PROFILES[20] : PIPETTE_INNER_PROFILES[10];
  if (y <= profile[0][0]) return profile[0][1];
  for (let i = 0; i < profile.length - 1; i++) {
    const [y0, r0] = profile[i];
    const [y1, r1] = profile[i + 1];
    if (y <= y1) {
      const t = (y - y0) / Math.max(0.0001, y1 - y0);
      return r0 + (r1 - r0) * t;
    }
  }
  return profile[profile.length - 1][1];
}

export function createPipetteLiquidGeometry(capacityMl, yTop) {
  const profile = capacityMl === 20 ? PIPETTE_INNER_PROFILES[20] : PIPETTE_INNER_PROFILES[10];
  const yBottom = profile[0][0];
  const h = Math.max(yBottom + 0.003, Math.min(0.332, yTop));
  const rSurface = getPipetteInnerRadius(capacityMl, h);
  const depth = Math.min(0.0018, (h - yBottom) * 0.35, rSurface * 0.45);
  const yRim = Math.min(0.335, h + depth);
  const rRim = getPipetteInnerRadius(capacityMl, yRim);

  const pts = [new THREE.Vector2(0, yBottom), new THREE.Vector2(profile[0][1], yBottom)];
  for (const [py, pr] of profile) {
    if (py > yBottom && py < yRim) {
      pts.push(new THREE.Vector2(pr, py));
    }
  }
  pts.push(new THREE.Vector2(rRim, yRim));

  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const r = rRim * (1 - t);
    const y = h + (yRim - h) * Math.pow(1 - t, 2.4);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 24);
  geo.computeVertexNormals();
  return geo;
}

export const scene = new THREE.Scene();
scene.background = new THREE.Color(0xdbe4ee);
scene.fog = new THREE.FogExp2(0xdbe4ee, 0.018);

export const camera = new THREE.PerspectiveCamera(
  60,
  window.innerWidth / window.innerHeight,
  0.03,
  120
);
camera.position.set(myHoodPos.x, 1.55, myHoodPos.z + 2.5);

export const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
document.body.appendChild(renderer.domElement);

function createStudioEnvTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#f8fafc');
  grad.addColorStop(0.35, '#e0f2fe');
  grad.addColorStop(0.55, '#cbd5e1');
  grad.addColorStop(1.0, '#475569');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.fillRect(40, 26, 130, 48);
  ctx.fillRect(240, 20, 160, 56);
  ctx.fillStyle = 'rgba(186,230,253,0.6)';
  ctx.fillRect(90, 105, 320, 24);

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  return tex;
}
scene.environment = createStudioEnvTexture();
scene.environmentIntensity = 0.85;

const hemiLight = new THREE.HemisphereLight(0xf0f9ff, 0x94a3b8, 1.15);
hemiLight.position.set(0, 8, 0);
scene.add(hemiLight);

const dirLight = new THREE.DirectionalLight(0xfffbeb, 1.65);
dirLight.position.set(5, 11, 6);
dirLight.castShadow = true;
dirLight.shadow.mapSize.set(2048, 2048);
dirLight.shadow.camera.near = 1;
dirLight.shadow.camera.far = 35;
const d = 11;
dirLight.shadow.camera.left = -d;
dirLight.shadow.camera.right = d;
dirLight.shadow.camera.top = d;
dirLight.shadow.camera.bottom = -d;
dirLight.shadow.bias = -0.0005;
scene.add(dirLight);

const warmRimLight = new THREE.PointLight(0xfde68a, 1.2, 8);
warmRimLight.position.set(reagentHoodPos.x, 1.65, reagentHoodPos.z + 0.9);
scene.add(warmRimLight);

const fillLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
fillLight.position.set(-7, 6, -5);
scene.add(fillLight);

const policeRedLight = new THREE.PointLight(0xef4444, 0, 22);
policeRedLight.position.set(2.8, 3.1, -3.2);
const policeBlueLight = new THREE.PointLight(0x2563eb, 0, 22);
policeBlueLight.position.set(-2.8, 3.1, 2.2);
scene.add(policeRedLight, policeBlueLight);

const NORMAL_BG_COLOR = new THREE.Color(0xdbe4ee);
const POLICE_RED_BG = new THREE.Color(0x5b1b24);
const POLICE_BLUE_BG = new THREE.Color(0x162957);

export function updatePoliceLights(active, elapsed) {
  if (!active) {
    policeRedLight.intensity = 0;
    policeBlueLight.intensity = 0;
    hemiLight.intensity = 1.15;
    dirLight.intensity = 1.65;
    scene.background.copy(NORMAL_BG_COLOR);
    scene.fog.color.copy(NORMAL_BG_COLOR);
    return;
  }
  const redOn = Math.floor(elapsed * 5.2) % 2 === 0;
  policeRedLight.intensity = redOn ? 18 : 0.6;
  policeBlueLight.intensity = redOn ? 0.6 : 18;
  hemiLight.intensity = 0.52;
  dirLight.intensity = 0.62;
  const bg = redOn ? POLICE_RED_BG : POLICE_BLUE_BG;
  scene.background.copy(bg);
  scene.fog.color.copy(bg);
}

function makeFloorTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#cfd8e3';
  ctx.fillRect(0, 0, 512, 512);
  const tile = 64;
  for (let y = 0; y < 512; y += tile) {
    for (let x = 0; x < 512; x += tile) {
      const shade = (x / tile + y / tile) % 2 === 0 ? '#d7e0ea' : '#c9d3df';
      ctx.fillStyle = shade;
      ctx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      ctx.strokeStyle = '#aebbc9';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 0.5, y + 0.5, tile - 1, tile - 1);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 8);
  return tex;
}

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(roomW, roomD),
  new THREE.MeshStandardMaterial({ map: makeFloorTexture(), roughness: 0.72, metalness: 0.06 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const wallMat = new THREE.MeshStandardMaterial({ color: 0xe6edf4, roughness: 0.88 });
export const EXIT_DOOR_POS = new THREE.Vector3(5.45, 0, -roomD / 2 + 0.13);
const doorW = 1.10;
const doorH = 2.15;
const doorLeftX = EXIT_DOOR_POS.x - doorW / 2;
const doorRightX = EXIT_DOOR_POS.x + doorW / 2;

const wallNLeftW = doorLeftX - (-roomW / 2);
const wallNLeft = new THREE.Mesh(new THREE.BoxGeometry(wallNLeftW, 3.6, 0.25), wallMat);
wallNLeft.position.set(-roomW / 2 + wallNLeftW / 2, 1.8, -roomD / 2);

const wallNRightW = roomW / 2 - doorRightX;
const wallNRight = new THREE.Mesh(new THREE.BoxGeometry(wallNRightW, 3.6, 0.25), wallMat);
wallNRight.position.set(doorRightX + wallNRightW / 2, 1.8, -roomD / 2);

const wallNTopH = 3.6 - doorH;
const wallNTop = new THREE.Mesh(new THREE.BoxGeometry(doorW, wallNTopH, 0.25), wallMat);
wallNTop.position.set(EXIT_DOOR_POS.x, doorH + wallNTopH / 2, -roomD / 2);

const wallS = new THREE.Mesh(new THREE.BoxGeometry(roomW, 3.6, 0.25), wallMat);
wallS.position.set(0, 1.8, roomD / 2);
const wallW = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.6, roomD), wallMat);
wallW.position.set(-roomW / 2, 1.8, 0);
const wallE = new THREE.Mesh(new THREE.BoxGeometry(0.25, 3.6, roomD), wallMat);
wallE.position.set(roomW / 2, 1.8, 0);
scene.add(wallNLeft, wallNRight, wallNTop, wallS, wallW, wallE);

// 非常口ドア外の暗い廊下
const hallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.92, side: THREE.DoubleSide });
const hallBack = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 2.5), hallMat);
hallBack.position.set(EXIT_DOOR_POS.x, 1.25, -roomD / 2 - 1.45);
const hallSideL = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.5), hallMat);
hallSideL.rotation.y = Math.PI / 2;
hallSideL.position.set(EXIT_DOOR_POS.x - 0.85, 1.25, -roomD / 2 - 0.72);
const hallSideR = hallSideL.clone();
hallSideR.position.x = EXIT_DOOR_POS.x + 0.85;
const hallFloor = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.5), hallMat);
hallFloor.rotation.x = -Math.PI / 2;
hallFloor.position.set(EXIT_DOOR_POS.x, 0.005, -roomD / 2 - 0.72);
scene.add(hallBack, hallSideL, hallSideR, hallFloor);

// 非常口ドア枠・本体（右端蝶番で奥へ開く）
const frameMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.5, metalness: 0.35 });
const frameL = new THREE.Mesh(new THREE.BoxGeometry(0.06, doorH + 0.06, 0.30), frameMat);
frameL.position.set(doorLeftX - 0.02, doorH / 2, -roomD / 2);
const frameR = frameL.clone();
frameR.position.x = doorRightX + 0.02;
const frameT = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.10, 0.07, 0.30), frameMat);
frameT.position.set(EXIT_DOOR_POS.x, doorH + 0.03, -roomD / 2);
scene.add(frameL, frameR, frameT);

export const exitDoorPivot = new THREE.Group();
exitDoorPivot.position.set(doorRightX, 0, -roomD / 2 + 0.08);
const doorLeaf = new THREE.Mesh(
  new THREE.BoxGeometry(doorW - 0.02, doorH - 0.02, 0.05),
  new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.48, metalness: 0.25 })
);
doorLeaf.position.set(-(doorW - 0.02) / 2, (doorH - 0.02) / 2, 0);
const doorWindow = new THREE.Mesh(
  new THREE.BoxGeometry(0.28, 0.72, 0.06),
  new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.45, roughness: 0.1 })
);
doorWindow.position.set(-0.54, 1.46, 0);
const doorHandle = new THREE.Mesh(
  new THREE.BoxGeometry(0.16, 0.04, 0.08),
  new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 })
);
doorHandle.position.set(-0.92, 1.02, 0.05);
exitDoorPivot.add(doorLeaf, doorWindow, doorHandle);
scene.add(exitDoorPivot);

// 緑の「非常口 EXIT」誘導灯
const exitSignCanvas = document.createElement('canvas');
exitSignCanvas.width = 256;
exitSignCanvas.height = 96;
const esCtx = exitSignCanvas.getContext('2d');
esCtx.fillStyle = '#15803d';
esCtx.fillRect(0, 0, 256, 96);
esCtx.strokeStyle = '#dcfce7';
esCtx.lineWidth = 6;
esCtx.strokeRect(4, 4, 248, 88);
esCtx.fillStyle = '#ffffff';
esCtx.font = 'bold 34px sans-serif';
esCtx.textAlign = 'center';
esCtx.textBaseline = 'middle';
esCtx.fillText('非常口 EXIT', 128, 48);
const exitSign = new THREE.Mesh(
  new THREE.PlaneGeometry(0.76, 0.28),
  new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(exitSignCanvas) })
);
exitSign.position.set(EXIT_DOOR_POS.x, doorH + 0.28, -roomD / 2 + 0.14);
scene.add(exitSign);

let exitDoorOpenTimer = 0;
export function triggerExitDoorOpen(duration = 2.4) {
  exitDoorOpenTimer = Math.max(exitDoorOpenTimer, duration);
}
export function updateExitDoor(dt) {
  if (exitDoorOpenTimer > 0) exitDoorOpenTimer = Math.max(0, exitDoorOpenTimer - dt);
  const targetRotY = exitDoorOpenTimer > 0 ? -Math.PI * 0.62 : 0;
  exitDoorPivot.rotation.y = THREE.MathUtils.lerp(exitDoorPivot.rotation.y, targetRotY, Math.min(1, dt * 10));
}

const ceiling = new THREE.Mesh(
  new THREE.PlaneGeometry(roomW, roomD),
  new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.92 })
);
ceiling.rotation.x = Math.PI / 2;
ceiling.position.y = 3.55;
scene.add(ceiling);

const colliders = [];
export function addCharacterCollider(obj, radius = 0.28) {
  const entry = { type: 'circle', obj, radius, disabled: false };
  colliders.push(entry);
  return entry;
}
export function collides(x, z) {
  for (const c of colliders) {
    if (c.disabled) continue;
    if (c.type === 'box') {
      if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
    } else if (c.type === 'circle' && c.obj) {
      const dx = x - c.obj.position.x;
      const dz = z - c.obj.position.z;
      if (dx * dx + dz * dz < (c.radius + playerRadius) ** 2) return true;
    }
  }
  return false;
}

export function isBlockedByRoom(x, z) {
  if (Math.abs(x) > roomW / 2 - 0.55 || Math.abs(z) > roomD / 2 - 0.55) return true;
  for (const c of colliders) {
    if (c.type === 'box') {
      if (x > c.minX && x < c.maxX && z > c.minZ && z < c.maxZ) return true;
    }
  }
  return false;
}

export const clickableMeshes = [];
export const labClickableMeshes = [];
export const trays = {};
export const fallingDrops = [];
export let reagentBeakerMesh = null;
export let reagentNaohBeakerMesh = null;

function createLabelTexture(text, bg = '#ffffff', fg = '#0f172a') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 96);
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 5;
  ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = fg;
  ctx.font = 'bold 34px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 48);
  return new THREE.CanvasTexture(c);
}

function createReagentBottleLabelTexture(title, sub, accentColor) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 160;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, 256, 160);
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillRect(0, 146, 256, 14);
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 252, 156);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 42px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 68);
  ctx.fillStyle = '#475569';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(sub, 128, 114);
  return new THREE.CanvasTexture(c);
}

function createBuretteGradTexture() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 512);
  ctx.strokeStyle = '#0f172a';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  for (let ml = 0; ml <= 25; ml += 1) {
    const y = 24 + (ml / 25) * 464;
    const isMajor = ml % 5 === 0;
    ctx.lineWidth = isMajor ? 4 : 2;
    ctx.beginPath();
    ctx.moveTo(18, y);
    ctx.lineTo(isMajor ? 92 : 58, y);
    ctx.stroke();
    if (isMajor) ctx.fillText(`${ml}`, 102, y);
  }
  return new THREE.CanvasTexture(c);
}
const buretteGradTex = createBuretteGradTexture();

function createCylinderGradTexture() {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 1024;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 1024);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 52px sans-serif';
  ctx.lineJoin = 'round';

  for (let ml = 0; ml <= MAX_CYL_ML; ml += 1) {
    const ratio = GRAD_BOTTOM_RATIO - (ml / MAX_CYL_ML) * (GRAD_BOTTOM_RATIO - GRAD_TOP_RATIO);
    const y = ratio * 1024;
    const isMajor = ml % 5 === 0;
    const xEnd = isMajor ? 270 : 220;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = isMajor ? 11 : 7;
    ctx.beginPath();
    ctx.moveTo(156, y);
    ctx.lineTo(xEnd, y);
    ctx.stroke();

    ctx.strokeStyle = '#000000';
    ctx.lineWidth = isMajor ? 7 : 4;
    ctx.beginPath();
    ctx.moveTo(156, y);
    ctx.lineTo(xEnd, y);
    ctx.stroke();

    if (ml > 0 && isMajor) {
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      ctx.strokeText(`${ml}`, 280, y);

      ctx.fillStyle = '#000000';
      ctx.fillText(`${ml}`, 280, y);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.x = -1;
  tex.offset.x = 1;
  return tex;
}

function getMeniscusDepth(height, meniscusDepth = 0.002) {
  const h = Math.max(0.004, height);
  return Math.min(Math.max(meniscusDepth * 2.6, 0.0052), h * 0.48);
}

export function createLiquidWithMeniscusGeometry(radius, height, meniscusDepth = 0.002) {
  const h = Math.max(0.004, height);
  const depth = getMeniscusDepth(h, meniscusDepth);
  const pts = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(radius, 0),
    new THREE.Vector2(radius, h + depth)
  ];
  const steps = 16;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const r = radius * (1 - t);
    const y = h + depth * Math.pow(1 - t, 2.6);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.computeVertexNormals();
  return geo;
}

export function createMeniscusCapGeometry(radius, height, meniscusDepth = 0.002) {
  const h = Math.max(0.004, height);
  const depth = getMeniscusDepth(h, meniscusDepth);
  const pts = [];
  const steps = 16;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r = radius * t;
    const y = h + depth * Math.pow(t, 2.6);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 36);
  geo.computeVertexNormals();
  return geo;
}

function makeBorosilicateMat(tint = 0xe0f2fe, opacity = 0.28) {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    transparent: true,
    opacity,
    roughness: 0.06,
    metalness: 0.02,
    reflectivity: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.35,
    side: THREE.DoubleSide,
    depthWrite: false
  });
}

function makeClearLiquidMat(opacity = 0.28, tint = 0xffffff, doubleSide = false) {
  return new THREE.MeshPhysicalMaterial({
    color: tint,
    transparent: true,
    opacity,
    roughness: 0.08,
    metalness: 0.02,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.5,
    side: doubleSide ? THREE.DoubleSide : THREE.FrontSide,
    depthWrite: false
  });
}

function createBeakerTagTexture(text, accentColor) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, 256, 128);
  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 256, 22);
  ctx.fillRect(0, 106, 256, 22);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 58px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
const acidBeakerTagTex = createBeakerTagTexture('HCl', '#dc2626');
const baseBeakerTagTex = createBeakerTagTexture('NaOH', '#2563eb');

export function createRealisticBeaker(scale = 1.0, role = 'beaker', label = 'ビーカー', tagKind = null) {
  const group = new THREE.Group();
  const glassMat = makeBorosilicateMat(0xdbeafe, 0.28);

  const pts = [
    new THREE.Vector2(0.0, 0.004),
    new THREE.Vector2(0.0405, 0.004),
    new THREE.Vector2(0.0425, 0.011),
    new THREE.Vector2(0.042, 0.089),
    new THREE.Vector2(0.0455, 0.095),
    new THREE.Vector2(0.0435, 0.097),
    new THREE.Vector2(0.0405, 0.091),
    new THREE.Vector2(0.0405, 0.011),
    new THREE.Vector2(0.0, 0.011)
  ];
  const wall = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), glassMat);
  wall.castShadow = true;

  const spout = new THREE.Mesh(
    new THREE.CylinderGeometry(0.009, 0.012, 0.022, 14, 1, true, 0, Math.PI),
    glassMat
  );
  spout.rotation.z = Math.PI / 2 - 0.25;
  spout.position.set(0.044, 0.091, 0);

  const gradCanvas = document.createElement('canvas');
  gradCanvas.width = 256;
  gradCanvas.height = 256;
  const gctx = gradCanvas.getContext('2d');
  gctx.clearRect(0, 0, 256, 256);
  gctx.strokeStyle = 'rgba(255,255,255,0.85)';
  gctx.fillStyle = 'rgba(255,255,255,0.85)';
  gctx.font = 'bold 18px sans-serif';
  for (let i = 1; i <= 4; i++) {
    const y = 220 - i * 42;
    gctx.lineWidth = i % 2 === 0 ? 3.5 : 2;
    gctx.beginPath();
    gctx.moveTo(20, y);
    gctx.lineTo(i % 2 === 0 ? 78 : 56, y);
    gctx.stroke();
    if (i % 2 === 0) gctx.fillText(`${i * 25}`, 84, y + 6);
  }
  const gradRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0424, 0.0424, 0.068, 32, 1, true, -0.6, 1.2),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(gradCanvas),
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  gradRing.position.y = 0.052;

  const tagMat = new THREE.MeshStandardMaterial({
    map: tagKind === 'base' ? baseBeakerTagTex : acidBeakerTagTex,
    roughness: 0.55,
    side: THREE.DoubleSide
  });
  const tagMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0430, 0.0430, 0.030, 28, 1, true, -0.62, 1.24),
    tagMat
  );
  tagMesh.position.y = 0.056;
  tagMesh.visible = tagKind === 'acid' || tagKind === 'base';

  const bodyMat = makeClearLiquidMat(0.28);
  const liqMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.04, 28), bodyMat);
  liqMesh.position.y = 0.031;
  const liqRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.038, 0.0016, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
  );
  liqRim.rotation.x = Math.PI / 2;
  liqRim.position.y = 0.02;
  liqMesh.add(liqRim);
  liqMesh.visible = false;
  liqMesh.userData = { bodyMat };

  const ud = { labRole: role, role, label };
  wall.userData = { ...ud };
  spout.userData = { ...ud };
  gradRing.userData = { ...ud };
  tagMesh.userData = { ...ud };
  group.add(wall, spout, gradRing, tagMesh, liqMesh);
  group.userData = { liqMesh, tagMesh, tagMat };
  group.scale.setScalar(scale);
  return group;
}

export const handBeaker = createRealisticBeaker(0.85, 'hand_beaker', '手持ちビーカー（タップで台に置く）', 'acid');
handBeaker.traverse((obj) => {
  if (obj.isMesh && obj.userData.labRole === 'hand_beaker') {
    labClickableMeshes.push(obj);
    clickableMeshes.push(obj);
  }
});
const handBeakerLiqMat = makeClearLiquidMat(0.32);
const handBeakerLiq = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.035, 24), handBeakerLiqMat);
handBeakerLiq.position.y = 0.028;
const handBeakerRim = new THREE.Mesh(
  new THREE.TorusGeometry(0.036, 0.0015, 8, 24),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })
);
handBeakerRim.rotation.x = Math.PI / 2;
handBeakerRim.position.y = 0.0175;
handBeakerLiq.add(handBeakerRim);
handBeakerLiq.visible = false;
handBeaker.add(handBeakerLiq);
handBeaker.position.set(0.24, -0.22, -0.46);
handBeaker.visible = false;
camera.add(handBeaker);
scene.add(camera);

export function syncHandBeakerLiquid(acidMl = 0, baseMl = 0, kind = null) {
  const vol = Math.max(acidMl, baseMl);
  handBeakerLiq.visible = vol > 0.05;
  handBeakerLiq.scale.set(1, THREE.MathUtils.clamp(vol / 25, 0.2, 1.5), 1);
  handBeakerLiqMat.color.setHex(0xffffff);
  if (handBeaker.userData?.tagMesh && handBeaker.userData?.tagMat) {
    if (kind === 'acid' || kind === 'base') {
      handBeaker.userData.tagMat.map = kind === 'base' ? baseBeakerTagTex : acidBeakerTagTex;
      handBeaker.userData.tagMat.needsUpdate = true;
      handBeaker.userData.tagMesh.visible = true;
    } else {
      handBeaker.userData.tagMesh.visible = false;
    }
  }
}

function createRealisticErlenmeyer() {
  const group = new THREE.Group();
  const glassMat = makeBorosilicateMat(0xe0f2fe, 0.30);
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.056, 0.0),
    new THREE.Vector2(0.058, 0.011),
    new THREE.Vector2(0.051, 0.024),
    new THREE.Vector2(0.025, 0.084),
    new THREE.Vector2(0.022, 0.106),
    new THREE.Vector2(0.022, 0.132),
    new THREE.Vector2(0.0275, 0.138),
    new THREE.Vector2(0.025, 0.140),
    new THREE.Vector2(0.0205, 0.131),
    new THREE.Vector2(0.0205, 0.086),
    new THREE.Vector2(0.0, 0.012)
  ];
  const bodyMesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), glassMat);
  bodyMesh.castShadow = true;
  group.add(bodyMesh);
  return { group, bodyMesh };
}

function createVolumetricFlask100() {
  const group = new THREE.Group();
  const glassMat = makeBorosilicateMat(0xe0f2fe, 0.30);
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.036, 0.0),
    new THREE.Vector2(0.041, 0.028),
    new THREE.Vector2(0.032, 0.062),
    new THREE.Vector2(0.0125, 0.088),
    new THREE.Vector2(0.0112, 0.195),
    new THREE.Vector2(0.0165, 0.203),
    new THREE.Vector2(0.014, 0.205),
    new THREE.Vector2(0.010, 0.193),
    new THREE.Vector2(0.0, 0.012)
  ];
  const bodyMesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 36), glassMat);
  bodyMesh.renderOrder = 3;
  bodyMesh.userData = {
    labRole: 'volumetric_flask',
    label: '100mL メスフラスコ（クリックで振り混ぜ / Mキーで標線を水平確認）'
  };

  // クッキリ見える青い標線リング（y = 0.155）
  const markRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.0114, 0.0010, 10, 36),
    new THREE.MeshBasicMaterial({ color: 0x0284c7 })
  );
  markRing.rotation.x = Math.PI / 2;
  markRing.position.y = VOL_FLASK_MARK_Y;
  markRing.renderOrder = 4;

  const liqMesh = new THREE.Mesh(
    createVolFlaskLiquidGeometry(10),
    makeClearLiquidMat(0.32, 0xcce8ff, true)
  );
  liqMesh.renderOrder = 1;
  liqMesh.visible = false;

  const meniscusCap = new THREE.Mesh(
    createVolFlaskMeniscusCapGeometry(10),
    new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.46,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  meniscusCap.position.y = 0.0002;
  meniscusCap.renderOrder = 2;
  meniscusCap.visible = false;

  group.add(bodyMesh, markRing, liqMesh, meniscusCap);
  return { group, bodyMesh, liqMesh, meniscusCap, lastRenderedMl: -1 };
}

// ドラフト常設の蒸留水（純水）洗浄瓶
function createWashBottle() {
  const group = new THREE.Group();
  const label = '蒸留水（純水）洗浄瓶（ドラッグで傾けてメスフラスコの標線まで注ぐ）';

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf1f5f9,
    transparent: true,
    opacity: 0.78,
    roughness: 0.34,
    metalness: 0.0,
    clearcoat: 0.35,
    side: THREE.DoubleSide
  });

  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.036, 0.0),
    new THREE.Vector2(0.039, 0.006),
    new THREE.Vector2(0.039, 0.132),
    new THREE.Vector2(0.034, 0.150),
    new THREE.Vector2(0.017, 0.162),
    new THREE.Vector2(0.017, 0.175)
  ];
  const bodyMesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 32), bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.userData = { labRole: 'wash_bottle', label };

  // 中の蒸留水
  const innerWater = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.035, 0.105, 24),
    new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.42,
      roughness: 0.1
    })
  );
  innerWater.position.y = 0.056;

  // 青いキャップ
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.020, 0.021, 0.026, 24),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.38 })
  );
  cap.position.y = 0.184;
  cap.userData = { labRole: 'wash_bottle', label };

  // 左方向(-x)へ伸びるカーブノズル
  const nozzleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.194, 0),
    new THREE.Vector3(0, 0.228, 0),
    new THREE.Vector3(-0.024, 0.246, 0),
    new THREE.Vector3(-0.064, 0.236, 0),
    new THREE.Vector3(-0.082, 0.218, 0)
  ]);
  const nozzle = new THREE.Mesh(
    new THREE.TubeGeometry(nozzleCurve, 20, 0.0036, 10, false),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.4 })
  );
  nozzle.userData = { labRole: 'wash_bottle', label };

  // 正面ラベル
  const bottleLabel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0398, 0.0398, 0.068, 28, 1, true, -0.78, 1.56),
    new THREE.MeshStandardMaterial({
      map: createReagentBottleLabelTexture('純水', '蒸留水 H₂O', '#0284c7'),
      roughness: 0.55,
      side: THREE.DoubleSide
    })
  );
  bottleLabel.position.y = 0.074;
  bottleLabel.userData = { labRole: 'wash_bottle', label };

  // 掴みやすくする透明ヒットボックス
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.25, 0.10),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitMesh.position.set(-0.015, 0.125, 0);
  hitMesh.userData = { labRole: 'wash_bottle', label };

  group.add(bodyMesh, innerWater, cap, nozzle, bottleLabel, hitMesh);
  group.userData = { nozzleTipLocal: new THREE.Vector3(-0.082, 0.218, 0) };
  return group;
}

function createValveBadgeTexture(letter, ringColor, bgColor = '#1e293b') {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fillStyle = bgColor;
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = ringColor;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(letter, 64, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPointLeftSprite() {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);

  ctx.beginPath();
  ctx.arc(128, 128, 92, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#facc15';
  ctx.stroke();

  ctx.font = '112px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('👈', 128, 134);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({
    map: tex,
    transparent: true,
    depthTest: false,
    toneMapped: false
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.072, 0.072, 1);
  sprite.renderOrder = 10;
  sprite.visible = false;
  return sprite;
}

function createVolumetricPipette(capacityMl, bandColor) {
  const group = new THREE.Group();
  const glassMat = makeBorosilicateMat(0xe0f2fe, 0.36);
  const rubberMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e293b,
    roughness: 0.28,
    metalness: 0.04,
    clearcoat: 0.72,
    clearcoatRoughness: 0.22
  });
  const role = capacityMl === 10 ? 'pipette10' : 'pipette20';
  const roleA = `${role}_A`;
  const roleS = `${role}_S`;
  const roleE = `${role}_E`;
  const label = `${capacityMl}mL ホールピペット（クリックで操作 / 横へドラッグで運ぶ）`;
  const markY = 0.27;

  const is20 = capacityMl === 20;
  const pts = is20
    ? [
        new THREE.Vector2(0.0022, 0.0),
        new THREE.Vector2(0.0045, 0.03),
        new THREE.Vector2(0.0045, 0.105),
        new THREE.Vector2(0.0155, 0.132),
        new THREE.Vector2(0.0195, 0.168),
        new THREE.Vector2(0.0155, 0.204),
        new THREE.Vector2(0.0045, 0.230),
        new THREE.Vector2(0.0045, 0.34)
      ]
    : [
        new THREE.Vector2(0.0022, 0.0),
        new THREE.Vector2(0.0040, 0.03),
        new THREE.Vector2(0.0040, 0.134),
        new THREE.Vector2(0.0088, 0.152),
        new THREE.Vector2(0.0108, 0.170),
        new THREE.Vector2(0.0088, 0.188),
        new THREE.Vector2(0.0040, 0.206),
        new THREE.Vector2(0.0040, 0.34)
      ];
  const body = new THREE.Mesh(new THREE.LatheGeometry(pts, 20), glassMat);
  body.renderOrder = 3;
  body.userData = { labRole: role, label };

  const markRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.0047, 0.0007, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x0284c7, toneMapped: false })
  );
  markRing.rotation.x = Math.PI / 2;
  markRing.position.y = markY;
  markRing.renderOrder = 4;

  const band = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0056, 0.0056, 0.015, 16),
    new THREE.MeshStandardMaterial({ color: bandColor, roughness: 0.35 })
  );
  band.position.y = 0.31;
  band.userData = { labRole: role, label };

  // 3バルブ式 安全ピペッター（A: 上部空気抜き / S: 下ネック吸引 / E: 横枝管排出）
  const pipetter = new THREE.Group();

  const lowerStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0068, 0.0062, 0.052, 18), rubberMat);
  lowerStem.position.y = 0.356;
  lowerStem.userData = { labRole: role, label };

  const bottomLip = new THREE.Mesh(new THREE.TorusGeometry(0.0068, 0.0014, 8, 20), rubberMat);
  bottomLip.rotation.x = Math.PI / 2;
  bottomLip.position.y = 0.332;

  const bulb = new THREE.Group();
  bulb.position.y = 0.402;
  const bulbSphere = new THREE.Mesh(new THREE.SphereGeometry(0.022, 22, 18), rubberMat);
  bulbSphere.userData = { labRole: role, label };
  const bulbSeam = new THREE.Mesh(new THREE.TorusGeometry(0.0221, 0.0008, 8, 26), rubberMat);
  bulbSeam.rotation.x = Math.PI / 2;
  bulb.add(bulbSphere, bulbSeam);

  const upperStem = new THREE.Mesh(new THREE.CylinderGeometry(0.0064, 0.0072, 0.028, 18), rubberMat);
  upperStem.position.y = 0.434;
  upperStem.userData = { labRole: roleA, label: 'Aバルブ（長押しで空気抜き）' };

  const topLip = new THREE.Mesh(new THREE.TorusGeometry(0.0068, 0.0013, 8, 20), rubberMat);
  topLip.rotation.x = Math.PI / 2;
  topLip.position.y = 0.447;

  const sideBranch = new THREE.Mesh(new THREE.CylinderGeometry(0.0052, 0.0058, 0.036, 14), rubberMat);
  sideBranch.rotation.z = -Math.PI / 2 - 0.16;
  sideBranch.position.set(0.020, 0.348, 0);
  sideBranch.userData = { labRole: roleE, label: 'Eバルブ（長押しで出す）' };

  const sideSmallBulb = new THREE.Mesh(new THREE.SphereGeometry(0.0076, 14, 12), rubberMat);
  sideSmallBulb.position.set(0.037, 0.345, 0);
  sideSmallBulb.userData = { labRole: roleE, label: 'Eバルブ（長押しで出す）' };

  const sideTipLip = new THREE.Mesh(new THREE.TorusGeometry(0.0054, 0.0012, 8, 16), rubberMat);
  sideTipLip.rotation.y = Math.PI / 2;
  sideTipLip.position.set(0.045, 0.344, 0);

  const makeValveBtn = (letter, ringColor, pos, vRole, vLabel) => {
    const btnGroup = new THREE.Group();
    btnGroup.position.copy(pos);

    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0072, 0.0072, 0.0036, 18),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4 })
    );
    pad.rotation.x = Math.PI / 2;
    pad.userData = { labRole: vRole, label: vLabel };

    const face = new THREE.Mesh(
      new THREE.CircleGeometry(0.0068, 20),
      new THREE.MeshBasicMaterial({
        map: createValveBadgeTexture(letter, ringColor),
        toneMapped: false
      })
    );
    face.position.z = 0.0020;
    face.renderOrder = 5;
    face.userData = { labRole: vRole, label: vLabel };

    const hit = new THREE.Mesh(
      new THREE.SphereGeometry(0.0155, 10, 10),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hit.position.z = 0.003;
    hit.userData = { labRole: vRole, label: vLabel };

    btnGroup.add(pad, face, hit);
    return btnGroup;
  };

  const valveA = makeValveBtn('A', '#94a3b8', new THREE.Vector3(0, 0.434, 0.0072), roleA, 'Aバルブ（長押しで空気抜き）');
  const valveS = makeValveBtn('S', '#38bdf8', new THREE.Vector3(0, 0.366, 0.0072), roleS, 'Sバルブ（長押しで吸う）');
  const valveE = makeValveBtn('E', '#fb923c', new THREE.Vector3(0.025, 0.347, 0.0068), roleE, 'Eバルブ（長押しで出す）');

  pipetter.add(lowerStem, bottomLip, bulb, upperStem, topLip, sideBranch, sideSmallBulb, sideTipLip, valveA, valveS, valveE);

  const liq = new THREE.Mesh(
    createPipetteLiquidGeometry(capacityMl, 0.02),
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  liq.renderOrder = 1;
  liq.visible = false;

  const meniscusRing = new THREE.Mesh(
    new THREE.TorusGeometry(getPipetteInnerRadius(capacityMl, 0.02), 0.0006, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0x0369a1, toneMapped: false })
  );
  meniscusRing.rotation.x = Math.PI / 2;
  meniscusRing.position.y = 0.02;
  meniscusRing.renderOrder = 2;
  meniscusRing.visible = false;

  // ガラス管部分のみのヒットボックス（上部のA/S/Eバルブを邪魔しない高さ）
  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.048, 0.32, 0.048),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitMesh.position.y = 0.16;
  hitMesh.userData = { labRole: role, label };

  group.add(body, markRing, band, pipetter, liq, meniscusRing, hitMesh);
  group.userData = { liq, meniscusRing, bulb, valveA, valveS, valveE, markY, lastRenderedMl: -1 };
  return group;
}

function createRealisticPhenolphthaleinBottle() {
  const group = new THREE.Group();
  const amberMat = new THREE.MeshPhysicalMaterial({
    color: 0x92400e,
    roughness: 0.14,
    metalness: 0.02,
    clearcoat: 0.9,
    envMapIntensity: 1.2
  });
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.022, 0.0),
    new THREE.Vector2(0.023, 0.052),
    new THREE.Vector2(0.012, 0.068),
    new THREE.Vector2(0.012, 0.078)
  ];
  const bodyMesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), amberMat);
  bodyMesh.castShadow = true;

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0135, 0.0145, 0.030, 18),
    new THREE.MeshStandardMaterial({ color: 0x6d28d9, roughness: 0.42 })
  );
  cap.position.y = 0.088;

  const tip = new THREE.Mesh(
    new THREE.ConeGeometry(0.005, 0.016, 14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35 })
  );
  tip.position.y = 0.111;

  const label = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0236, 0.0236, 0.026, 20, 1, true, -0.7, 1.4),
    new THREE.MeshBasicMaterial({ map: createLabelTexture('P-P', '#f3e8ff', '#581c87'), side: THREE.DoubleSide })
  );
  label.position.y = 0.036;

  const hitMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.075, 0.14, 0.075),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitMesh.position.y = 0.065;

  group.add(bodyMesh, cap, tip, label, hitMesh);
  group.userData = { tipLocal: new THREE.Vector3(0, 0.119, 0) };
  return { group, bodyMesh, hitMesh };
}

function createFunnelMesh(role, label) {
  const group = new THREE.Group();
  const glassMat = makeBorosilicateMat(0xbae6fd, 0.44);
  const pts = [
    new THREE.Vector2(0.0055, 0.0),
    new THREE.Vector2(0.0055, 0.042),
    new THREE.Vector2(0.037, 0.086),
    new THREE.Vector2(0.040, 0.090),
    new THREE.Vector2(0.0375, 0.092),
    new THREE.Vector2(0.0345, 0.085),
    new THREE.Vector2(0.0072, 0.041),
    new THREE.Vector2(0.0072, 0.0)
  ];
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), glassMat);
  mesh.userData = { labRole: role, label };

  const rim = new THREE.Mesh(
    new THREE.TorusGeometry(0.0385, 0.0018, 8, 28),
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.9 })
  );
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.090;
  rim.userData = { labRole: role, label };

  const hitMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.025, 0.11, 14),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  hitMesh.position.y = 0.052;
  hitMesh.userData = { labRole: role, label };

  group.add(mesh, rim, hitMesh);
  return group;
}

function createWasteTank(title, bg, fg, role) {
  const g = new THREE.Group();
  const isAcid = role === 'waste_acid';
  const tankMat = new THREE.MeshStandardMaterial({
    color: isAcid ? 0x7f1d1d : 0x1e3a8a,
    roughness: 0.45,
    metalness: 0.12
  });
  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.16), tankMat);
  tank.position.y = 0.12;
  tank.castShadow = true;
  tank.userData = { trayKey: role, role, label: `${title}（クリックして捨てる）` };
  clickableMeshes.push(tank);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.032, 0.034, 0.032, 18),
    new THREE.MeshStandardMaterial({ color: isAcid ? 0xdc2626 : 0x2563eb, roughness: 0.4 })
  );
  cap.position.set(0, 0.256, 0);
  g.add(cap);

  const labelPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.15, 0.058),
    new THREE.MeshBasicMaterial({ map: createLabelTexture(title, bg, fg) })
  );
  labelPlane.position.set(0, 0.145, 0.082);
  labelPlane.userData = { trayKey: role, role, label: `${title}（クリックして捨てる）` };
  clickableMeshes.push(labelPlane);

  g.add(tank, labelPlane);
  return g;
}

const hoodSharedMats = {
  counter: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.48, metalness: 0.12 }),
  cabinet: new THREE.MeshStandardMaterial({ color: 0xdbe3ec, roughness: 0.62, metalness: 0.08 }),
  drawerFace: new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.52, metalness: 0.10 }),
  drawerEdge: new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.5, metalness: 0.25 }),
  kickplate: new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 }),
  handle: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.22 }),
  frame: new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.55, roughness: 0.35 }),
  panel: new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.3 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.14, roughness: 0.06 }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xf8fafc }),
  ledGreen: new THREE.MeshBasicMaterial({ color: 0x22c55e }),
  ledRed: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
  propGlass: new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.36, roughness: 0.08 }),
  propAmber: new THREE.MeshStandardMaterial({ color: 0x6b2c0c, roughness: 0.25, metalness: 0.05 }),
  propMetal: new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.75, roughness: 0.3 }),
  propBlue: new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 }),
  propRed: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
};
const drawerTagATex = createLabelTexture('引き出しA', '#e0f2fe', '#0369a1');
const drawerTagBTex = createLabelTexture('引き出しB', '#fef3c7', '#92400e');

const hoodUpperParts = { mine: null, reagent: null };
export function setHoodUpperVisible(type, visible) {
  if (hoodUpperParts[type]) hoodUpperParts[type].visible = visible;
}

function createFumeHood(x, z, type = 'other') {
  const g = new THREE.Group();
  const accentMat = new THREE.MeshStandardMaterial({
    color: type === 'mine' ? 0x0284c7 : type === 'reagent' ? 0xd97706 : 0x64748b,
    roughness: 0.45
  });

  // 天板＋下台キャビネット
  const cabBody = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.78, 0.88), hoodSharedMats.cabinet);
  cabBody.position.set(0, 0.47, -0.01);
  cabBody.castShadow = true;
  cabBody.receiveShadow = true;
  g.add(cabBody);

  const kick = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.08, 0.80), hoodSharedMats.kickplate);
  kick.position.set(0, 0.04, -0.03);
  g.add(kick);

  const counterTop = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.05, 0.92), hoodSharedMats.counter);
  counterTop.position.set(0, 0.885, 0);
  counterTop.castShadow = true;
  counterTop.receiveShadow = true;
  g.add(counterTop);

  const trim = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.024, 0.93), accentMat);
  trim.position.set(0, 0.905, 0);
  g.add(trim);

  // 引き出し＆開き戸ヘルパー
  const addDrawer = (dx, dy, dw, dh, tagTex = null) => {
    const face = new THREE.Mesh(new THREE.BoxGeometry(dw, dh, 0.022), hoodSharedMats.drawerFace);
    face.position.set(dx, dy, 0.44);
    face.castShadow = true;
    const handle = new THREE.Mesh(new THREE.BoxGeometry(Math.min(0.20, dw * 0.42), 0.014, 0.024), hoodSharedMats.handle);
    handle.position.set(dx, dy + dh * 0.16, 0.462);
    g.add(face, handle);
    if (tagTex) {
      const tag = new THREE.Mesh(
        new THREE.PlaneGeometry(0.18, 0.055),
        new THREE.MeshBasicMaterial({ map: tagTex })
      );
      tag.position.set(dx, dy - dh * 0.16, 0.453);
      g.add(tag);
    }
  };

  // 左側：引き出し3段（上段が引き出しA）
  addDrawer(-0.68, 0.75, 0.62, 0.16, type === 'mine' ? drawerTagATex : null);
  addDrawer(-0.68, 0.56, 0.62, 0.18);
  addDrawer(-0.68, 0.28, 0.62, 0.34);

  // 中央：観音開きキャビネット扉（下に通気ルーバー）
  for (const side of [-1, 1]) {
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.72, 0.022), hoodSharedMats.drawerFace);
    door.position.set(side * 0.18, 0.47, 0.44);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.16, 0.024), hoodSharedMats.handle);
    handle.position.set(side * 0.045, 0.64, 0.462);
    g.add(door, handle);
  }
  for (let i = 0; i < 3; i++) {
    const louver = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.012, 0.008), hoodSharedMats.drawerEdge);
    louver.position.set(0, 0.18 + i * 0.032, 0.454);
    g.add(louver);
  }

  // 右側：引き出し2段（上段が引き出しB）＋下段扉
  addDrawer(0.68, 0.75, 0.62, 0.16, type === 'mine' ? drawerTagBTex : null);
  addDrawer(0.68, 0.56, 0.62, 0.18);
  const rightDoor = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.34, 0.022), hoodSharedMats.drawerFace);
  rightDoor.position.set(0.68, 0.28, 0.44);
  const rightHandle = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.014, 0.024), hoodSharedMats.handle);
  rightHandle.position.set(0.68, 0.36, 0.462);
  g.add(rightDoor, rightHandle);

  // 上部ドラフトチャンバー本体
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(2.12, 1.38, 0.08), hoodSharedMats.frame);
  backWall.position.set(0, 1.6, -0.42);
  const leftSide = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.38, 0.88), hoodSharedMats.frame);
  leftSide.position.set(-1.03, 1.6, 0);
  const rightSide = leftSide.clone();
  rightSide.position.x = 1.03;
  const upperGroup = new THREE.Group();
  const topHood = new THREE.Mesh(new THREE.BoxGeometry(2.16, 0.14, 0.94), hoodSharedMats.frame);
  topHood.position.set(0, 2.34, 0);
  const sash = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.72, 0.02), hoodSharedMats.glass);
  sash.position.set(0, 1.88, 0.42);
  const sashBar = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.028, 0.032), hoodSharedMats.handle);
  sashBar.position.set(0, 1.52, 0.425);
  const hoodLamp = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.025, 0.08), hoodSharedMats.lamp);
  hoodLamp.position.set(0, 2.26, -0.05);
  upperGroup.add(topHood, sash, sashBar, hoodLamp);
  g.add(backWall, leftSide, rightSide, upperGroup);

  // 右柱の排気・照明スイッチパネル
  const swPanel = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.24, 0.024), hoodSharedMats.panel);
  swPanel.position.set(1.03, 1.20, 0.445);
  const led1 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.01), hoodSharedMats.ledGreen);
  led1.position.set(1.03, 1.26, 0.456);
  const led2 = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.014, 0.01), hoodSharedMats.ledRed);
  led2.position.set(1.03, 1.21, 0.456);
  g.add(swPanel, led1, led2);

  // 他のドラフトにも簡単な実験器具を飾る
  if (type === 'other') {
    const standB = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.014, 0.22), hoodSharedMats.propMetal);
    standB.position.set(-0.35, 0.917, -0.08);
    const standRod = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.56, 8), hoodSharedMats.handle);
    standRod.position.set(-0.35, 1.19, -0.14);
    const dummyFlask = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.11, 14), hoodSharedMats.propGlass);
    dummyFlask.position.set(-0.35, 0.965, -0.02);
    const dummyBeaker = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.085, 14), hoodSharedMats.propGlass);
    dummyBeaker.position.set(0.18, 0.952, 0.08);
    const dummyBottle = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.15, 12), hoodSharedMats.propAmber);
    dummyBottle.position.set(0.54, 0.985, -0.05);
    const dummyCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.024, 0.028, 10),
      (Math.round(x + z) % 2 === 0) ? hoodSharedMats.propBlue : hoodSharedMats.propRed
    );
    dummyCap.position.set(0.54, 1.074, -0.05);
    g.add(standB, standRod, dummyFlask, dummyBeaker, dummyBottle, dummyCap);
  }

  if (type === 'mine' || type === 'reagent') {
    const badgeText = type === 'mine' ? '自分のドラフト' : '試薬ドラフト';
    const badgeBg = type === 'mine' ? '#0369a1' : '#b45309';
    const badge = new THREE.Mesh(
      new THREE.PlaneGeometry(0.78, 0.19),
      new THREE.MeshBasicMaterial({ map: createLabelTexture(badgeText, badgeBg, '#ffffff') })
    );
    badge.position.set(0, 2.48, 0.46);
    upperGroup.add(badge);
    hoodUpperParts[type] = upperGroup;
  }

  g.position.set(x, 0, z);
  scene.add(g);
  colliders.push({
    type: 'box',
    minX: x - 1.12,
    maxX: x + 1.12,
    minZ: z - 0.52,
    maxZ: z + 0.54
  });
}

function createTraySet({ labelText, capColor, labelBg, labelFg, liquidColor, xOffset, key }) {
  const g = new THREE.Group();
  const trayMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.62 });
  const glassMat = makeBorosilicateMat(0xe0f2fe, 0.28);
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.72 });

  const trayBase = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.014, 0.42), trayMat);
  trayBase.position.y = 0.007;
  trayBase.receiveShadow = true;
  g.add(trayBase);

  const labelPlate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.075),
    new THREE.MeshBasicMaterial({ map: createLabelTexture(labelText, labelBg, labelFg) })
  );
  labelPlate.rotation.x = -Math.PI / 2;
  labelPlate.position.set(0, 0.016, -0.14);
  g.add(labelPlate);

  // 褐色試薬瓶
  const bottleX = -0.16;
  const bottleZ = -0.02;
  const bottleGroup = new THREE.Group();
  bottleGroup.position.set(bottleX, 0.014, bottleZ);

  const amberBottleMat = new THREE.MeshPhysicalMaterial({
    color: 0x5c2408,
    transparent: true,
    opacity: 0.78,
    roughness: 0.09,
    metalness: 0.04,
    reflectivity: 0.95,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    envMapIntensity: 1.6,
    side: THREE.DoubleSide
  });

  const bottlePts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.050, 0.0),
    new THREE.Vector2(0.055, 0.008),
    new THREE.Vector2(0.056, 0.022),
    new THREE.Vector2(0.056, 0.155),
    new THREE.Vector2(0.052, 0.180),
    new THREE.Vector2(0.040, 0.204),
    new THREE.Vector2(0.027, 0.220),
    new THREE.Vector2(0.027, 0.242),
    new THREE.Vector2(0.031, 0.246),
    new THREE.Vector2(0.031, 0.256),
    new THREE.Vector2(0.024, 0.256),
    new THREE.Vector2(0.023, 0.220),
    new THREE.Vector2(0.050, 0.160),
    new THREE.Vector2(0.050, 0.012),
    new THREE.Vector2(0.0, 0.012)
  ];
  const bottle = new THREE.Mesh(new THREE.LatheGeometry(bottlePts, 36), amberBottleMat);
  bottle.castShadow = true;
  bottle.receiveShadow = true;
  bottle.userData = { trayKey: key, role: 'bottle', label: `${labelText}褐色瓶（クリックして吸い取る）` };
  clickableMeshes.push(bottle);
  bottleGroup.add(bottle);

  const innerLiq = new THREE.Mesh(
    new THREE.CylinderGeometry(0.049, 0.049, 0.135, 28),
    new THREE.MeshPhysicalMaterial({
      color: 0x3b1504,
      transparent: true,
      opacity: 0.72,
      roughness: 0.12,
      clearcoat: 0.8
    })
  );
  innerLiq.position.y = 0.080;
  bottleGroup.add(innerLiq);

  const pourRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.029, 0.0032, 10, 28),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 })
  );
  pourRing.rotation.x = Math.PI / 2;
  pourRing.position.y = 0.251;
  bottleGroup.add(pourRing);

  const bottleLabelTex = createReagentBottleLabelTexture(
    key === 'acid' ? 'HCl' : 'NaOH',
    key === 'acid' ? '1.00 mol/L' : '0.10 mol/L',
    key === 'acid' ? '#dc2626' : '#2563eb'
  );
  const bottleLabel = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0568, 0.0568, 0.082, 28, 1, true, -0.78, 1.56),
    new THREE.MeshStandardMaterial({ map: bottleLabelTex, roughness: 0.65, side: THREE.DoubleSide })
  );
  bottleLabel.position.y = 0.095;
  bottleLabel.userData = { trayKey: key, role: 'bottle', label: `${labelText}褐色瓶（クリックして吸い取る）` };
  clickableMeshes.push(bottleLabel);
  bottleGroup.add(bottleLabel);

  g.add(bottleGroup);

  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.035, 0.038, 0.042, 28),
    new THREE.MeshStandardMaterial({ color: capColor, roughness: 0.35, metalness: 0.08 })
  );
  cap.position.set(bottleX, 0.278, bottleZ);
  cap.castShadow = true;
  cap.userData = { trayKey: key, role: 'cap', label: `${labelText}瓶の蓋（クリックで開閉）` };
  clickableMeshes.push(cap);
  g.add(cap);

  // メスシリンダー本体
  const cylX = 0.03;
  const cylZ = -0.02;
  const cylH = 0.24;
  const cylInnerR = 0.0235;
  const cylLabel = 'メスシリンダー（長押しで注ぐ / スポイト返却後はドラッグで傾けてビーカーへ）';

  const cylGroup = new THREE.Group();
  cylGroup.position.set(cylX, 0.014, cylZ);

  const cylFoot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.048, 0.052, 0.016, 6),
    new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45 })
  );
  cylFoot.position.set(0, 0.008, 0);
  cylFoot.userData = { trayKey: key, role: 'cylinder', label: cylLabel };
  clickableMeshes.push(cylFoot);
  cylGroup.add(cylFoot);

  const cylWall = new THREE.Mesh(
    new THREE.CylinderGeometry(0.029, 0.029, cylH, 32, 1, true),
    glassMat
  );
  cylWall.position.set(0, 0.016 + cylH / 2, 0);
  cylWall.renderOrder = 3;
  cylWall.userData = { trayKey: key, role: 'cylinder', label: cylLabel };
  clickableMeshes.push(cylWall);

  const cylGrad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0298, 0.0298, cylH, 32, 1, true, -0.75, 1.5),
    new THREE.MeshBasicMaterial({
      map: createCylinderGradTexture(),
      transparent: true,
      alphaTest: 0.05,
      depthWrite: false,
      toneMapped: false,
      side: THREE.DoubleSide
    })
  );
  cylGrad.position.copy(cylWall.position);
  cylGrad.rotation.y = Math.PI;
  cylGrad.renderOrder = 4;

  const liqMesh = new THREE.Mesh(
    createLiquidWithMeniscusGeometry(cylInnerR, 0.01, 0.002),
    makeClearLiquidMat(0.32, 0xcce8ff, true)
  );
  liqMesh.position.set(0, 0.016, 0);
  liqMesh.renderOrder = 1;
  liqMesh.visible = false;

  const meniscusCap = new THREE.Mesh(
    createMeniscusCapGeometry(cylInnerR, 0.01, 0.002),
    new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      transparent: true,
      opacity: 0.44,
      roughness: 0.08,
      metalness: 0.05,
      clearcoat: 1.0,
      side: THREE.DoubleSide,
      depthWrite: false
    })
  );
  meniscusCap.position.set(0, 0.0162, 0);
  meniscusCap.renderOrder = 1.5;
  meniscusCap.visible = false;

  cylGroup.add(cylWall, cylGrad, liqMesh, meniscusCap);
  g.add(cylGroup);

  const pourHintBaseX = cylX + 0.095;
  const pourHintSprite = createPointLeftSprite();
  pourHintSprite.position.set(pourHintBaseX, 0.028, cylZ + 0.045);
  g.add(pourHintSprite);

  const holderX = 0.19;
  const holderZ = 0.02;
  const holderPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.035, 0.0),
    new THREE.Vector2(0.036, 0.008),
    new THREE.Vector2(0.032, 0.078),
    new THREE.Vector2(0.035, 0.084),
    new THREE.Vector2(0.033, 0.086),
    new THREE.Vector2(0.030, 0.078),
    new THREE.Vector2(0.030, 0.008),
    new THREE.Vector2(0.0, 0.008)
  ];
  const holder = new THREE.Mesh(new THREE.LatheGeometry(holderPts, 28), glassMat);
  holder.position.set(holderX, 0.014, holderZ);
  holder.userData = { trayKey: key, role: 'holder', label: 'スポイト入れ（クリックして戻す）' };
  clickableMeshes.push(holder);
  g.add(holder);

  const dropper = new THREE.Group();
  const dTube = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.003, 0.19, 14), glassMat);
  dTube.position.y = 0.095;
  const dBulb = new THREE.Mesh(new THREE.SphereGeometry(0.018, 16, 14), rubberMat);
  dBulb.position.y = 0.205;
  const dLiqGeo = new THREE.CylinderGeometry(0.0044, 0.0022, 1, 10);
  dLiqGeo.translate(0, 0.5, 0);
  const dLiq = new THREE.Mesh(
    dLiqGeo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.65 })
  );
  dLiq.position.y = 0.012;
  dLiq.scale.y = 0.001;
  dLiq.visible = false;
  dTube.userData = { trayKey: key, role: 'dropper', label: 'スポイト（クリックして持つ/戻す）' };
  dBulb.userData = { trayKey: key, role: 'dropper', label: 'スポイト（クリックして持つ/戻す）' };
  clickableMeshes.push(dTube, dBulb);
  dropper.add(dTube, dBulb, dLiq);
  dropper.position.set(holderX, 0.035, holderZ);
  g.add(dropper);

  g.position.set(xOffset, 0, 0);
  trays[key] = {
    key,
    name: labelText,
    group: g,
    xOffset,
    liquidColor,
    cap,
    capOpen: false,
    capClosedPos: new THREE.Vector3(bottleX, 0.278, bottleZ),
    capOpenPos: new THREE.Vector3(bottleX - 0.05, 0.035, 0.15),
    bottleFrontBeakerPos: new THREE.Vector3(bottleX, 0.014, 0.21),
    dropper,
    dropperLiquid: dLiq,
    dropperState: 'holder',
    dropperMl: 0,
    dropperHolderPos: new THREE.Vector3(holderX, 0.035, holderZ),
    dropperHoverBottlePos: new THREE.Vector3(bottleX, 0.21, bottleZ),
    dropperHoverCylPos: new THREE.Vector3(cylX, 0.30, cylZ),
    cylGroup,
    cylHomePos: new THREE.Vector3(cylX, 0.014, cylZ),
    pourHintSprite,
    pourHintBaseX,
    liquidMesh: liqMesh,
    meniscusCap,
    cylInnerR,
    cylH,
    volumeMl: 0,
    lastRenderedMl: -1,
    cylX,
    cylZ,
    dropTimer: 0
  };
  return g;
}

export function resetAllTrays() {
  for (const key of ['acid', 'base']) {
    const t = trays[key];
    if (!t) continue;
    t.capOpen = false;
    t.cap.rotation.set(0, 0, 0);
    t.dropperState = 'holder';
    t.dropperMl = 0;
    t.volumeMl = 0;
    t.lastRenderedMl = -1;
    t.dropTimer = 0;
    t.dropperLiquid.visible = false;
    t.liquidMesh.visible = false;
    if (t.meniscusCap) t.meniscusCap.visible = false;
    if (t.pourHintSprite) t.pourHintSprite.visible = false;
    if (t.cylGroup) {
      t.cylGroup.position.copy(t.cylHomePos);
      t.cylGroup.rotation.set(0, 0, 0);
    }
  }
}

function createReagentHoodContents(x, y, z) {
  const group = new THREE.Group();
  group.add(
    createTraySet({
      labelText: '塩酸',
      capColor: 0xdc2626,
      labelBg: '#fef2f2',
      labelFg: '#991b1b',
      liquidColor: 0xffffff,
      xOffset: -0.34,
      key: 'acid'
    })
  );
  group.add(
    createTraySet({
      labelText: 'NaOH',
      capColor: 0x2563eb,
      labelBg: '#eff6ff',
      labelFg: '#1e3a8a',
      liquidColor: 0xffffff,
      xOffset: 0.34,
      key: 'base'
    })
  );

  const acidWaste = createWasteTank('酸性廃液', '#fef2f2', '#991b1b', 'waste_acid');
  acidWaste.position.set(-0.86, 0, 0.16);
  const baseWaste = createWasteTank('塩基性廃液', '#eff6ff', '#1e3a8a', 'waste_base');
  baseWaste.position.set(0.86, 0, 0.16);
  group.add(acidWaste, baseWaste);

  reagentBeakerMesh = createRealisticBeaker(0.85, 'reagent_beaker', '塩酸用ビーカー（タップして持つ）', 'acid');
  reagentBeakerMesh.position.set(-0.44, 0.014, 0.23);
  reagentBeakerMesh.visible = false;
  reagentBeakerMesh.traverse((obj) => {
    if (obj.isMesh && obj.userData.role === 'reagent_beaker') clickableMeshes.push(obj);
  });

  reagentNaohBeakerMesh = createRealisticBeaker(0.85, 'reagent_beaker_naoh', 'NaOH用ビーカー（タップして持つ）', 'base');
  reagentNaohBeakerMesh.position.set(0.26, 0.014, 0.23);
  reagentNaohBeakerMesh.visible = false;
  reagentNaohBeakerMesh.traverse((obj) => {
    if (obj.isMesh && obj.userData.role === 'reagent_beaker_naoh') clickableMeshes.push(obj);
  });

  group.add(reagentBeakerMesh, reagentNaohBeakerMesh);

  group.position.set(x, y, z);
  scene.add(group);
}

const hoodColXs = [-3.6, -0.6, 2.4];
const hoodRowZs = [-4.2, -0.8, 2.6];
for (const z of hoodRowZs) {
  for (const x of hoodColXs) {
    if (x === myHoodPos.x && z === myHoodPos.z) createFumeHood(x, z, 'mine');
    else if (x === reagentHoodPos.x && z === reagentHoodPos.z) {
      createFumeHood(x, z, 'reagent');
      createReagentHoodContents(x, 0.91, z + 0.04);
    } else createFumeHood(x, z, 'other');
  }
}

// ===== 実験室インテリア（褐色瓶の試薬棚・電子天秤台・黒板・天井蛍光灯） =====
function createLabDecor() {
  const shelfSteelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.55, metalness: 0.28 });
  const shelfInnerMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
  const shelfGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xdbeafe,
    transparent: true,
    opacity: 0.18,
    roughness: 0.08,
    depthWrite: false
  });
  const amberBottleMat = new THREE.MeshStandardMaterial({ color: 0x5c2408, roughness: 0.22, metalness: 0.06 });
  const darkAmberMat = new THREE.MeshStandardMaterial({ color: 0x3f1805, roughness: 0.24, metalness: 0.06 });
  const whiteBottleMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.42 });
  const clearBottleMat = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.45, roughness: 0.1 });
  const bottleLabelMat = new THREE.MeshStandardMaterial({ color: 0xfffbeb, roughness: 0.7 });
  const capMats = [
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42 }),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.42 }),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.45 }),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.42 })
  ];
  const cyl10Geo = new THREE.CylinderGeometry(1, 1, 1, 10);

  // 1) ガラス戸付き試薬棚（褐色瓶・試薬瓶入り）
  const createReagentShelf = (x, z, rotY = 0, seed = 1) => {
    const g = new THREE.Group();
    const w = 1.80, h = 2.12, d = 0.40;

    const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), shelfInnerMat);
    back.position.set(0, h / 2, -d / 2 + 0.015);
    const sideL = new THREE.Mesh(new THREE.BoxGeometry(0.04, h, d), shelfSteelMat);
    sideL.position.set(-w / 2 + 0.02, h / 2, 0);
    const sideR = sideL.clone();
    sideR.position.x = w / 2 - 0.02;
    const topP = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, d), shelfSteelMat);
    topP.position.set(0, h - 0.025, 0);
    const bottomP = new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), shelfSteelMat);
    bottomP.position.set(0, 0.06, 0);
    g.add(back, sideL, sideR, topP, bottomP);

    const shelfYs = [0.12, 0.56, 1.00, 1.44, 1.80];
    let s = seed * 97;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };

    for (let row = 0; row < shelfYs.length; row++) {
      const sy = shelfYs[row];
      if (row > 0) {
        const board = new THREE.Mesh(new THREE.BoxGeometry(w - 0.08, 0.024, d - 0.06), shelfSteelMat);
        board.position.set(0, sy, -0.01);
        g.add(board);
      }
      if (row === shelfYs.length - 1) continue;

      let bx = -w / 2 + 0.12;
      while (bx < w / 2 - 0.12) {
        const r = 0.028 + rand() * 0.016;
        const bh = 0.13 + rand() * 0.095;
        const typeRoll = rand();
        const bMat =
          typeRoll < 0.58 ? amberBottleMat :
          typeRoll < 0.78 ? darkAmberMat :
          typeRoll < 0.92 ? whiteBottleMat : clearBottleMat;

        const bz = -0.04 + (rand() - 0.5) * 0.09;
        const body = new THREE.Mesh(cyl10Geo, bMat);
        body.scale.set(r, bh, r);
        body.position.set(bx, sy + 0.012 + bh / 2, bz);

        const neck = new THREE.Mesh(cyl10Geo, bMat);
        neck.scale.set(r * 0.46, 0.026, r * 0.46);
        neck.position.set(bx, sy + 0.012 + bh + 0.012, bz);

        const cap = new THREE.Mesh(cyl10Geo, capMats[Math.floor(rand() * capMats.length)]);
        cap.scale.set(r * 0.54, 0.022, r * 0.54);
        cap.position.set(bx, sy + 0.012 + bh + 0.032, bz);

        const lbl = new THREE.Mesh(cyl10Geo, bottleLabelMat);
        lbl.scale.set(r * 1.03, bh * 0.36, r * 1.03);
        lbl.position.set(bx, sy + 0.012 + bh * 0.52, bz);

        g.add(body, neck, cap, lbl);
        bx += r * 2 + 0.022 + rand() * 0.032;
      }
    }

    // ガラス引き戸（左右2枚）
    for (const side of [-1, 1]) {
      const doorW = w / 2 - 0.03;
      const doorH = h - 0.20;
      const dz = side === -1 ? d / 2 - 0.025 : d / 2 - 0.008;
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(doorW - 0.04, doorH - 0.04), shelfGlassMat);
      pane.position.set(side * (doorW / 2 - 0.01), h / 2 + 0.03, dz);
      const railV = new THREE.Mesh(new THREE.BoxGeometry(0.024, doorH, 0.016), hoodSharedMats.handle);
      railV.position.set(side * (doorW - 0.02), h / 2 + 0.03, dz);
      const railInner = new THREE.Mesh(new THREE.BoxGeometry(0.020, doorH, 0.016), hoodSharedMats.handle);
      railInner.position.set(side * 0.01, h / 2 + 0.03, dz);
      g.add(pane, railV, railInner);
    }

    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.12),
      new THREE.MeshBasicMaterial({ map: createLabelTexture('試薬棚', '#334155', '#f8fafc') })
    );
    plate.position.set(0, h + 0.07, d / 2 - 0.02);
    g.add(plate);

    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    scene.add(g);

    const isSide = Math.abs(Math.sin(rotY)) > 0.5;
    const hw = isSide ? d / 2 : w / 2;
    const hd = isSide ? w / 2 : d / 2;
    colliders.push({ type: 'box', minX: x - hw, maxX: x + hw, minZ: z - hd, maxZ: z + hd });
  };

  // 北壁と西壁に試薬棚を配置（先生の巡回ルート・非常口を避けた位置）
  createReagentShelf(-3.3, -6.88, 0, 1);
  createReagentShelf(-1.2, -6.88, 0, 2);
  createReagentShelf(-6.50, -2.5, Math.PI / 2, 3);
  createReagentShelf(-6.50, 1.3, Math.PI / 2, 4);

  // 2) 電子天秤コーナー（東壁：分析用電子天秤×2＋上皿天秤×1＋薬包紙）
  const createLcdTexture = (readout) => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 256, 96);
    ctx.fillStyle = '#99f6e4';
    ctx.fillRect(14, 12, 168, 46);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 30px monospace';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(readout, 174, 36);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(194, 14, 48, 22);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(194, 42, 48, 18);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 13px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('TARE', 218, 26);
    ctx.fillText('ON', 218, 51);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const createAnalyticalBalance = (readout = '0.0000 g') => {
    const b = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.35, metalness: 0.08 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.25 });
    const panMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.9, roughness: 0.18 });
    const shieldMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.22,
      roughness: 0.06,
      side: THREE.DoubleSide,
      depthWrite: false
    });

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.068, 0.30), bodyMat);
    base.position.set(0, 0.034, 0);
    base.castShadow = true;
    b.add(base);

    const consolePanel = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.044, 0.075), trimMat);
    consolePanel.position.set(0, 0.040, 0.155);
    consolePanel.rotation.x = 0.42;
    b.add(consolePanel);

    const lcd = new THREE.Mesh(
      new THREE.PlaneGeometry(0.165, 0.052),
      new THREE.MeshBasicMaterial({ map: createLcdTexture(readout) })
    );
    lcd.position.set(0, 0.058, 0.164);
    lcd.rotation.x = -Math.PI / 2 + 0.42;
    b.add(lcd);

    // ガラス風防チャンバー
    const cw = 0.18, ch = 0.22, cd = 0.18, cz = -0.025, cy = 0.068;
    const postGeo = new THREE.BoxGeometry(0.010, ch, 0.010);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(postGeo, trimMat);
        post.position.set(sx * (cw / 2), cy + ch / 2, cz + sz * (cd / 2));
        b.add(post);
      }
    }
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(cw + 0.014, 0.014, cd + 0.014), bodyMat);
    topCap.position.set(0, cy + ch + 0.007, cz);
    const glassF = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), shieldMat);
    glassF.position.set(0, cy + ch / 2, cz + cd / 2);
    const glassL = new THREE.Mesh(new THREE.PlaneGeometry(cd, ch), shieldMat);
    glassL.rotation.y = Math.PI / 2;
    glassL.position.set(-cw / 2, cy + ch / 2, cz);
    const glassR = glassL.clone();
    glassR.position.x = cw / 2;
    const backCol = new THREE.Mesh(new THREE.BoxGeometry(cw, ch, 0.024), bodyMat);
    backCol.position.set(0, cy + ch / 2, cz - cd / 2);
    b.add(topCap, glassF, glassL, glassR, backCol);

    // 計量皿
    const panRing = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.056, 0.008, 20), trimMat);
    panRing.position.set(0, cy + 0.006, cz);
    const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.044, 0.006, 20), panMat);
    pan.position.set(0, cy + 0.014, cz);
    b.add(panRing, pan);
    return b;
  };

  const createTopBalance = () => {
    const b = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.4 });
    const panMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.88, roughness: 0.2 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.20, 0.055, 0.25), bodyMat);
    base.position.set(0, 0.0275, 0);
    base.castShadow = true;
    const pan = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.008, 0.15), panMat);
    pan.position.set(0, 0.062, -0.025);
    const lcd = new THREE.Mesh(
      new THREE.PlaneGeometry(0.15, 0.045),
      new THREE.MeshBasicMaterial({ map: createLcdTexture('0.00 g') })
    );
    lcd.position.set(0, 0.056, 0.088);
    lcd.rotation.x = -Math.PI / 2 + 0.25;
    b.add(base, pan, lcd);
    return b;
  };

  const station = new THREE.Group();
  const stW = 2.50, stH = 0.86, stD = 0.56;
  const stTop = new THREE.Mesh(
    new THREE.BoxGeometry(stW, 0.055, stD),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.42, metalness: 0.15 })
  );
  stTop.position.set(0, stH - 0.0275, 0);
  stTop.castShadow = true;
  stTop.receiveShadow = true;
  station.add(stTop);

  const legGeo = new THREE.BoxGeometry(0.06, stH - 0.055, 0.06);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = new THREE.Mesh(legGeo, shelfSteelMat);
      leg.position.set(sx * (stW / 2 - 0.06), (stH - 0.055) / 2, sz * (stD / 2 - 0.06));
      station.add(leg);
    }
  }
  const lowerShelf = new THREE.Mesh(new THREE.BoxGeometry(stW - 0.14, 0.03, stD - 0.14), shelfInnerMat);
  lowerShelf.position.set(0, 0.24, 0);
  station.add(lowerShelf);

  const bal1 = createAnalyticalBalance('0.0000 g');
  bal1.position.set(-0.78, stH, 0.0);
  const bal2 = createAnalyticalBalance('0.0002 g');
  bal2.position.set(-0.10, stH, 0.0);
  const bal3 = createTopBalance();
  bal3.position.set(0.56, stH, 0.02);

  // 薬包紙の箱と粉末試薬瓶
  const paperBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.14, 0.032, 0.14),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 })
  );
  paperBox.position.set(0.96, stH + 0.016, 0.06);
  const paperLabel = new THREE.Mesh(
    new THREE.PlaneGeometry(0.11, 0.045),
    new THREE.MeshBasicMaterial({ map: createLabelTexture('薬包紙', '#e0f2fe', '#0369a1') })
  );
  paperLabel.rotation.x = -Math.PI / 2;
  paperLabel.position.set(0.96, stH + 0.033, 0.06);

  const solidJar = new THREE.Mesh(cyl10Geo, whiteBottleMat);
  solidJar.scale.set(0.038, 0.11, 0.038);
  solidJar.position.set(1.04, stH + 0.055, -0.12);
  const solidCap = new THREE.Mesh(cyl10Geo, capMats[0]);
  solidCap.scale.set(0.032, 0.022, 0.032);
  solidCap.position.set(1.04, stH + 0.12, -0.12);

  const stationSign = new THREE.Mesh(
    new THREE.PlaneGeometry(0.68, 0.16),
    new THREE.MeshBasicMaterial({ map: createLabelTexture('電子天秤コーナー', '#0f766e', '#ffffff') })
  );
  stationSign.position.set(0, 1.82, -stD / 2 + 0.02);
  station.add(bal1, bal2, bal3, paperBox, paperLabel, solidJar, solidCap, stationSign);

  station.position.set(6.39, 0, 1.0);
  station.rotation.y = -Math.PI / 2;
  scene.add(station);
  colliders.push({ type: 'box', minX: 6.08, maxX: 6.72, minZ: -0.28, maxZ: 2.28 });

  // 3) 北壁の黒板（本日の実験内容）
  const boardCanvas = document.createElement('canvas');
  boardCanvas.width = 512;
  boardCanvas.height = 256;
  const bctx = boardCanvas.getContext('2d');
  bctx.fillStyle = '#14532d';
  bctx.fillRect(0, 0, 512, 256);
  bctx.strokeStyle = 'rgba(255,255,255,0.18)';
  bctx.lineWidth = 3;
  bctx.strokeRect(12, 12, 488, 232);
  bctx.fillStyle = '#f8fafc';
  bctx.font = 'bold 30px sans-serif';
  bctx.fillText('本日の実験：中和滴定', 34, 62);
  bctx.fillStyle = '#fde68a';
  bctx.font = 'bold 21px sans-serif';
  bctx.fillText('1. HCl (1.00 mol/L) を 10倍希釈 (100 mL)', 34, 118);
  bctx.fillText('2. 希釈 HCl 20.0 mL + フェノールフタレイン', 34, 156);
  bctx.fillText('3. 0.10 mol/L NaOH で滴定（淡いピンク）', 34, 194);
  bctx.fillStyle = '#fca5a5';
  bctx.font = 'bold 18px sans-serif';
  bctx.fillText('※ 試薬瓶の蓋・スポイト・漏斗の戻し忘れ注意！', 34, 230);

  const board = new THREE.Mesh(
    new THREE.PlaneGeometry(2.7, 1.32),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(boardCanvas) })
  );
  board.position.set(1.9, 1.92, -roomD / 2 + 0.14);
  const boardFrame = new THREE.Mesh(
    new THREE.BoxGeometry(2.82, 1.44, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.75 })
  );
  boardFrame.position.set(1.9, 1.92, -roomD / 2 + 0.115);
  const chalkTray = new THREE.Mesh(new THREE.BoxGeometry(2.82, 0.04, 0.11), hoodSharedMats.handle);
  chalkTray.position.set(1.9, 1.20, -roomD / 2 + 0.17);
  scene.add(boardFrame, board, chalkTray);

  // 4) 天井の蛍光灯（3列×3本）
  const fixtureGeo = new THREE.BoxGeometry(1.55, 0.04, 0.16);
  const tubeGeo = new THREE.BoxGeometry(1.48, 0.015, 0.10);
  for (const lz of [-4.2, -0.8, 2.6]) {
    for (const lx of [-3.6, -0.6, 2.4]) {
      const fix = new THREE.Mesh(fixtureGeo, shelfSteelMat);
      fix.position.set(lx, 3.52, lz);
      const tube = new THREE.Mesh(tubeGeo, hoodSharedMats.lamp);
      tube.position.set(lx, 3.495, lz);
      scene.add(fix, tube);
    }
  }
}
createLabDecor();

const hairColors = [0x1e293b, 0x451a03, 0x334155, 0x292524];
const trouserColors = [0x1e3a5f, 0x334155, 0x1e293b, 0x475569];
const screamTexCache = new Map();
function getScreamTexture(text) {
  if (screamTexCache.has(text)) return screamTexCache.get(text);
  const c = document.createElement('canvas');
  c.width = 360;
  c.height = 180;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 360, 180);

  ctx.beginPath();
  const cx = 180, cy = 84, rx = 152, ry = 60, spikes = 16;
  for (let i = 0; i <= spikes * 2; i++) {
    const a = (i / (spikes * 2)) * Math.PI * 2;
    const rScale = i % 2 === 0 ? 1.08 : 0.84;
    const px = cx + Math.cos(a) * rx * rScale;
    const py = cy + Math.sin(a) * ry * rScale;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fillStyle = '#fef9c3';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#dc2626';
  ctx.stroke();

  ctx.fillStyle = '#b91c1c';
  ctx.font = '900 50px "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, cx, cy + 4);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  screamTexCache.set(text, tex);
  return tex;
}

export function setPersonScreamText(rig, text) {
  if (!rig?.screamSprite) return;
  rig.screamSprite.material.map = getScreamTexture(text);
  rig.screamSprite.material.needsUpdate = true;
}

function makeLabPerson({ teacher = false, variant = 0 } = {}) {
  const group = new THREE.Group();
  const coatMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({
    color: [0xe9bd96, 0xd9a77e, 0xf0c8a0, 0xc98f68][variant % 4],
    roughness: 0.8
  });
  const hairMat = new THREE.MeshStandardMaterial({ color: hairColors[variant % hairColors.length], roughness: 0.92 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: trouserColors[variant % trouserColors.length], roughness: 0.88 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.8 });
  const shirtMat = new THREE.MeshStandardMaterial({
    color: teacher ? 0x93c5fd : [0x7dd3fc, 0xfde68a, 0x86efac, 0xc4b5fd][variant % 4],
    roughness: 0.78
  });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.34, 5, 10), coatMat);
  torso.position.y = 1.08;
  torso.castShadow = true;
  group.add(torso);
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.34, 0.025), shirtMat);
  shirt.position.set(0, 1.12, 0.183);
  group.add(shirt);
  const lapelGeo = new THREE.ConeGeometry(0.075, 0.22, 3);
  const lapelL = new THREE.Mesh(lapelGeo, coatMat);
  lapelL.position.set(-0.075, 1.28, 0.18);
  lapelL.rotation.z = -0.25;
  lapelL.rotation.x = Math.PI / 2;
  group.add(lapelL);
  const lapelR = lapelL.clone();
  lapelR.position.x = 0.075;
  lapelR.rotation.z = 0.25;
  group.add(lapelR);
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 12), skinMat);
  neck.position.y = 1.43;
  group.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.137, 20, 16), skinMat);
  head.position.y = 1.57;
  head.scale.set(0.92, 1.05, 0.96);
  head.castShadow = true;
  group.add(head);
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.142, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58),
    hairMat
  );
  hair.position.set(0, 1.61, -0.012);
  hair.rotation.x = -0.12;
  group.add(hair);
  const fringe = new THREE.Mesh(
    new THREE.SphereGeometry(0.105, 14, 8, 0, Math.PI, 0, Math.PI * 0.42),
    hairMat
  );
  fringe.position.set(0, 1.64, 0.09);
  fringe.rotation.x = 0.25;
  group.add(fringe);

  const legPivots = [];
  for (const side of [-1, 1]) {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.095, 0.77, 0);
    group.add(legPivot);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.067, 0.48, 4, 8), pantsMat);
    leg.position.y = -0.28;
    leg.castShadow = true;
    legPivot.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.075, 0.22), shoeMat);
    shoe.position.set(0, -0.55, 0.045);
    legPivot.add(shoe);
    legPivots.push(legPivot);
  }

  const armPivots = [];
  const elbowPivots = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.205, 1.31, 0.005);
    group.add(shoulder);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.057, 0.22, 4, 8), coatMat);
    upper.position.set(0, -0.145, 0.025);
    upper.rotation.x = 0.38;
    upper.castShadow = true;
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.285, 0.075);
    shoulder.add(elbow);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.20, 4, 8), coatMat);
    forearm.position.set(0, -0.115, 0.055);
    forearm.rotation.x = 0.45;
    elbow.add(forearm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.047, 12, 10), skinMat);
    hand.position.set(0, -0.235, 0.11);
    elbow.add(hand);

    const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.11, 8), skinMat);
    finger.rotation.x = Math.PI / 2;
    finger.position.set(0, -0.235, 0.185);
    finger.visible = false;
    elbow.add(finger);
    elbow.userData.pointFinger = finger;

    armPivots.push(shoulder);
    elbowPivots.push(elbow);
  }

  if (teacher) {
    const tie = new THREE.Mesh(
      new THREE.BoxGeometry(0.045, 0.24, 0.025),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55 })
    );
    tie.position.set(0, 1.10, 0.195);
    group.add(tie);
    const tagCanvas = document.createElement('canvas');
    tagCanvas.width = 256;
    tagCanvas.height = 80;
    const ctx = tagCanvas.getContext('2d');
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, 256, 80);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('先生', 128, 40);
    const tag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.40, 0.125),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(tagCanvas), transparent: true, side: THREE.DoubleSide })
    );
    tag.position.set(0, 1.82, 0.02);
    group.add(tag);
  }

  const screamSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getScreamTexture('ぎゃあ！！'),
      transparent: true,
      depthTest: false,
      toneMapped: false
    })
  );
  screamSprite.scale.set(0.84, 0.42, 1);
  screamSprite.position.set(0, 2.15, 0);
  screamSprite.renderOrder = 12;
  screamSprite.visible = false;
  group.add(screamSprite);

  return { group, head, armPivots, elbowPivots, legPivots, screamSprite, phase: variant * 1.17 };
}

export const students = [];
const studentSpots = [
  { x: -0.6, z: -4.2 }, // 奥列・中央
  { x: 2.4, z: -0.8 },  // 中央列・右
  { x: -3.6, z: 2.6 }   // 手前列・左
];
studentSpots.forEach(({ x, z }, studentIndex) => {
  const person = makeLabPerson({ variant: studentIndex });
  person.group.position.set(x + ((studentIndex % 3) - 1) * 0.12, 0, z + 0.91);
  person.group.rotation.y = Math.PI;
  scene.add(person.group);
  person.workPhase = studentIndex * 0.83;
  person.workStyle = studentIndex % 3;
  person.hoodX = x;
  person.hoodZ = z;
  person.baseX = person.group.position.x;
  person.baseZ = person.group.position.z;
  person.moveState = 'work';
  person.moveTimer = 3.5 + studentIndex * 1.8 + Math.random() * 4.0;
  person.moveTarget = new THREE.Vector3(person.baseX, 0, person.baseZ);
  person.flee = { active: false, exited: false, route: [], routeIndex: 0 };
  students.push(person);
  person.collider = addCharacterCollider(person.group, 0.27);
});

const teacherPerson = makeLabPerson({ teacher: true, variant: 3 });
export const teacher = teacherPerson.group;
teacher.position.set(-5.75, 0, -5.9);
teacher.rotation.y = 0;
teacher.userData.personRig = teacherPerson;
teacher.userData.waypoints = [
  new THREE.Vector3(-5.75, 0, -5.9),
  new THREE.Vector3(-5.75, 0, 5.9),
  new THREE.Vector3(5.45, 0, 5.9),
  new THREE.Vector3(5.45, 0, -5.9)
];
teacher.userData.waypointIndex = 1;
teacher.userData.pauseTimer = 0;
scene.add(teacher);
teacher.userData.collider = addCharacterCollider(teacher, 0.30);
teacher.userData.flee = { active: false, exited: false, route: [], routeIndex: 0 };

function makePoliceOfficer(index = 0) {
  const group = new THREE.Group();
  const uniformMat = new THREE.MeshStandardMaterial({ color: 0x172554, roughness: 0.78 });
  const darkPantsMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.85 });
  const skinMat = new THREE.MeshStandardMaterial({
    color: [0xe9bd96, 0xd9a77e, 0xf0c8a0][index % 3],
    roughness: 0.8
  });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, metalness: 0.72, roughness: 0.25 });
  const leatherMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.55 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: 0xbae6fd, roughness: 0.7 });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.195, 0.34, 5, 10), uniformMat);
  torso.position.y = 1.08;
  torso.castShadow = true;
  group.add(torso);

  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.24, 0.025), shirtMat);
  shirt.position.set(0, 1.20, 0.184);
  group.add(shirt);

  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.22, 0.028), darkPantsMat);
  tie.position.set(0, 1.15, 0.195);
  group.add(tie);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.20, 0.055, 16), leatherMat);
  belt.position.y = 0.89;
  group.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.045, 0.02), goldMat);
  buckle.position.set(0, 0.89, 0.202);
  group.add(buckle);

  const chestBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.012, 8), goldMat);
  chestBadge.rotation.x = Math.PI / 2;
  chestBadge.position.set(0.095, 1.22, 0.196);
  group.add(chestBadge);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.12, 12), skinMat);
  neck.position.y = 1.43;
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.137, 20, 16), skinMat);
  head.position.y = 1.57;
  head.scale.set(0.92, 1.05, 0.96);
  head.castShadow = true;
  group.add(head);

  // 警察官の制帽（キャップ本体＋つば＋金バッジ）
  const capCrown = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.132, 0.085, 20), uniformMat);
  capCrown.position.set(0, 1.71, -0.005);
  const capBand = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.135, 0.032, 20), leatherMat);
  capBand.position.set(0, 1.66, -0.002);
  const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.016, 0.11), leatherMat);
  capVisor.position.set(0, 1.648, 0.115);
  capVisor.rotation.x = 0.16;
  const capBadge = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.014, 10), goldMat);
  capBadge.rotation.x = Math.PI / 2;
  capBadge.position.set(0, 1.70, 0.145);
  group.add(capCrown, capBand, capVisor, capBadge);

  const legPivots = [];
  for (const side of [-1, 1]) {
    const legPivot = new THREE.Group();
    legPivot.position.set(side * 0.095, 0.77, 0);
    group.add(legPivot);
    const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.068, 0.48, 4, 8), darkPantsMat);
    leg.position.y = -0.28;
    leg.castShadow = true;
    legPivot.add(leg);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.075, 0.22), leatherMat);
    shoe.position.set(0, -0.55, 0.045);
    legPivot.add(shoe);
    legPivots.push(legPivot);
  }

  const armPivots = [];
  const elbowPivots = [];
  for (const side of [-1, 1]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.208, 1.31, 0.005);
    group.add(shoulder);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.058, 0.22, 4, 8), uniformMat);
    upper.position.set(0, -0.145, 0.025);
    upper.rotation.x = 0.38;
    upper.castShadow = true;
    shoulder.add(upper);
    const elbow = new THREE.Group();
    elbow.position.set(0, -0.285, 0.075);
    shoulder.add(elbow);
    const forearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.046, 0.20, 4, 8), uniformMat);
    forearm.position.set(0, -0.115, 0.055);
    forearm.rotation.x = 0.45;
    elbow.add(forearm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.047, 12, 10), skinMat);
    hand.position.set(0, -0.235, 0.11);
    elbow.add(hand);

    const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.013, 0.11, 8), skinMat);
    finger.rotation.x = Math.PI / 2;
    finger.position.set(0, -0.235, 0.185);
    finger.visible = false;
    elbow.add(finger);
    elbow.userData.pointFinger = finger;

    armPivots.push(shoulder);
    elbowPivots.push(elbow);
  }

  const screamSprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: getScreamTexture('現行犯逮捕だ！'),
      transparent: true,
      depthTest: false,
      toneMapped: false
    })
  );
  screamSprite.scale.set(0.98, 0.46, 1);
  screamSprite.position.set(0, 2.22, 0);
  screamSprite.renderOrder = 12;
  screamSprite.visible = false;
  group.add(screamSprite);

  group.position.set(EXIT_DOOR_POS.x, 0, -roomD / 2 - 1.3);
  group.visible = false;
  scene.add(group);

  return {
    group,
    head,
    armPivots,
    elbowPivots,
    legPivots,
    screamSprite,
    route: [],
    routeIndex: 0,
    delay: 0,
    arrived: false
  };
}

export const policeOfficers = [
  makePoliceOfficer(0),
  makePoliceOfficer(1),
  makePoliceOfficer(2)
];

function createTitrationSetup(x, y, z) {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.78, roughness: 0.3 });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.16 });
  const glassMat = makeBorosilicateMat(0xe0f2fe, 0.32);
  const liquidMat = makeClearLiquidMat(0.32);

  const stirrerGroup = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.032, 0.18), metalMat);
  base.position.set(0, 0.016, 0);
  base.castShadow = true;
  base.receiveShadow = true;
  const topPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(0.072, 0.075, 0.006, 28),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })
  );
  topPlate.position.set(0, 0.034, 0.032);
  base.userData = { labRole: 'stirrer', label: 'スターラー（クリックで攪拌子投入 / ON・OFF）' };
  labClickableMeshes.push(base);
  const stirrerLed = new THREE.Mesh(
    new THREE.SphereGeometry(0.006, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0x64748b })
  );
  stirrerLed.position.set(0.08, 0.022, 0.086);
  stirrerGroup.add(base, topPlate, stirrerLed);
  stirrerGroup.visible = false;

  const standBase = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.014, 0.24), metalMat);
  standBase.position.set(0, 0.007, -0.055);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.0065, 0.68, 16), chromeMat);
  rod.position.set(0, 0.34, -0.055);
  const buretteGroup = new THREE.Group();

  const bosshead = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.040, 0.036), metalMat);
  bosshead.position.set(0, 0.46, -0.055);
  const clampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.0048, 0.0048, 0.092, 12), chromeMat);
  clampArm.rotation.x = Math.PI / 2;
  clampArm.position.set(0, 0.46, -0.012);
  const clampRing = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0042, 12, 24), metalMat);
  clampRing.rotation.x = Math.PI / 2;
  clampRing.position.set(0, 0.46, 0.032);

  const burette = new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0095, 0.46, 28, 1, true), glassMat);
  burette.position.set(0, 0.43, 0.032);
  burette.userData = { labRole: 'burette', label: 'ビュレット（漏斗をセットしてNaOHを入れる）' };
  labClickableMeshes.push(burette);
  const buretteGrad = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0103, 0.0103, 0.42, 28, 1, true, -0.7, 1.4),
    new THREE.MeshBasicMaterial({
      map: buretteGradTex,
      transparent: true,
      alphaTest: 0.02,
      depthWrite: false,
      side: THREE.DoubleSide
    })
  );
  buretteGrad.position.set(0, 0.44, 0.032);
  const buretteTip = new THREE.Mesh(new THREE.ConeGeometry(0.007, 0.045, 16), glassMat);
  buretteTip.rotation.x = Math.PI;
  buretteTip.position.set(0, 0.178, 0.032);

  const liqColGeo = new THREE.CylinderGeometry(0.0074, 0.0074, 1, 16);
  liqColGeo.translate(0, 0.5, 0);
  const liqCol = new THREE.Mesh(liqColGeo, liquidMat);
  liqCol.position.set(0, 0.21, 0.032);
  liqCol.scale.y = 0.001;
  liqCol.visible = false;
  const stopcockBody = new THREE.Mesh(
    new THREE.CylinderGeometry(0.0098, 0.0098, 0.054, 16),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
  );
  stopcockBody.rotation.z = Math.PI / 2;
  stopcockBody.position.set(0, 0.21, 0.032);
  const stopcockLabel = 'コック（タップして滴下画面へ・上下ドラッグで開閉）';
  stopcockBody.userData = { labRole: 'stopcock', label: stopcockLabel };
  labClickableMeshes.push(stopcockBody);

  const stopcockHandle = new THREE.Mesh(
    new THREE.BoxGeometry(0.008, 0.046, 0.015),
    new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3 })
  );
  stopcockHandle.position.set(0.028, 0.21, 0.032);
  stopcockHandle.rotation.x = Math.PI / 2;
  stopcockHandle.userData = { labRole: 'stopcock', label: stopcockLabel };
  labClickableMeshes.push(stopcockHandle);

  const stopcockHit = new THREE.Mesh(
    new THREE.BoxGeometry(0.09, 0.068, 0.068),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  );
  stopcockHit.position.set(0.012, 0.21, 0.032);
  stopcockHit.userData = { labRole: 'stopcock', label: stopcockLabel };
  labClickableMeshes.push(stopcockHit);

  const buretteTipDrop = new THREE.Mesh(
    new THREE.SphereGeometry(0.0034, 12, 12),
    new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      transparent: true,
      opacity: 0.86,
      roughness: 0.06,
      clearcoat: 1.0
    })
  );
  buretteTipDrop.position.set(0, 0.153, 0.032);
  buretteTipDrop.visible = false;

  const buretteStreamGeo = new THREE.CylinderGeometry(0.0014, 0.0010, 1, 8);
  buretteStreamGeo.translate(0, -0.5, 0);
  const buretteStream = new THREE.Mesh(
    buretteStreamGeo,
    new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.74 })
  );
  buretteStream.position.set(0, 0.155, 0.032);
  buretteStream.visible = false;

  buretteGroup.add(
    standBase,
    rod,
    bosshead,
    clampArm,
    clampRing,
    burette,
    buretteGrad,
    buretteTip,
    liqCol,
    stopcockBody,
    stopcockHandle,
    stopcockHit,
    buretteTipDrop,
    buretteStream
  );
  buretteGroup.visible = false;

  const erl = createRealisticErlenmeyer();
  const flaskGroup = erl.group;
  flaskGroup.position.set(0, 0.037, 0.032);
  erl.bodyMesh.userData = { labRole: 'flask', label: 'マイヤーフラスコ（空）' };
  labClickableMeshes.push(erl.bodyMesh);
  const flaskLiqMat = makeClearLiquidMat(0.28);
  const flaskLiq = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.048, 0.038, 28), flaskLiqMat);
  flaskLiq.position.set(0, 0.024, 0);
  const flaskSurfaceRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.0315, 0.0016, 10, 28),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.82 })
  );
  flaskSurfaceRing.rotation.x = Math.PI / 2;
  flaskSurfaceRing.position.set(0, 0.043, 0);

  const flaskPinkSpotMat = new THREE.MeshBasicMaterial({
    color: 0xec4899,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const flaskPinkSpot = new THREE.Mesh(new THREE.CircleGeometry(0.024, 24), flaskPinkSpotMat);
  flaskPinkSpot.rotation.x = -Math.PI / 2;
  flaskPinkSpot.position.set(0, 0.044, 0);
  flaskPinkSpot.visible = false;

  const stirBar = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.0034, 0.018, 6, 10),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.25 })
  );
  stirBar.rotation.z = Math.PI / 2;
  stirBar.position.set(0, 0.009, 0);
  stirBar.visible = false;
  flaskGroup.add(flaskLiq, flaskSurfaceRing, flaskPinkSpot, stirBar);
  flaskGroup.visible = false;

  const volFlaskObj = createVolumetricFlask100();
  const volFlaskGroup = volFlaskObj.group;
  volFlaskGroup.position.set(0.38, 0, 0.07);
  volFlaskGroup.visible = false;
  labClickableMeshes.push(volFlaskObj.bodyMesh);

  // 蒸留水（純水）洗浄瓶をドラフト右側に常設
  const washBottleHomePos = new THREE.Vector3(0.56, 0, 0.02);
  const washBottleGroup = createWashBottle();
  washBottleGroup.position.copy(washBottleHomePos);
  washBottleGroup.traverse((obj) => {
    if (obj.isMesh && obj.userData.labRole === 'wash_bottle') {
      labClickableMeshes.push(obj);
    }
  });

  const pipette10Group = createVolumetricPipette(10, 0x0284c7);
  pipette10Group.position.set(0.56, 0.015, 0.20);
  pipette10Group.rotation.z = Math.PI / 2;
  pipette10Group.visible = false;
  pipette10Group.traverse((obj) => {
    if (obj.isMesh && obj.userData.labRole?.startsWith('pipette10')) {
      labClickableMeshes.push(obj);
    }
  });

  const pipette20Group = createVolumetricPipette(20, 0xeab308);
  pipette20Group.position.set(0.56, 0.016, 0.27);
  pipette20Group.rotation.z = Math.PI / 2;
  pipette20Group.visible = false;
  pipette20Group.traverse((obj) => {
    if (obj.isMesh && obj.userData.labRole?.startsWith('pipette20')) {
      labClickableMeshes.push(obj);
    }
  });

  const pipette10Plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.13, 0.052),
    new THREE.MeshBasicMaterial({ map: createLabelTexture('10 mL', '#e0f2fe', '#0369a1') })
  );
  pipette10Plate.rotation.x = -Math.PI / 2;
  pipette10Plate.position.set(0.63, 0.004, 0.20);
  pipette10Plate.visible = false;
  pipette10Plate.userData = { labRole: 'pipette10', label: '10mL ホールピペット' };
  labClickableMeshes.push(pipette10Plate);

  const pipette20Plate = new THREE.Mesh(
    new THREE.PlaneGeometry(0.13, 0.052),
    new THREE.MeshBasicMaterial({ map: createLabelTexture('20 mL', '#fef9c3', '#a16207') })
  );
  pipette20Plate.rotation.x = -Math.PI / 2;
  pipette20Plate.position.set(0.63, 0.004, 0.27);
  pipette20Plate.visible = false;
  pipette20Plate.userData = { labRole: 'pipette20', label: '20mL ホールピペット' };
  labClickableMeshes.push(pipette20Plate);

  const ppHomePos = new THREE.Vector3(0.22, 0, 0.05);
  const ppObj = createRealisticPhenolphthaleinBottle();
  const ppGroup = ppObj.group;
  ppGroup.position.copy(ppHomePos);
  ppGroup.visible = false;
  ppGroup.traverse((obj) => {
    if (obj.isMesh) {
      obj.userData = { labRole: 'pp_dropper', label: 'フェノールフタレイン（ドラッグで傾けて2〜3滴添加）' };
      labClickableMeshes.push(obj);
    }
  });

  const beakerGroup = createRealisticBeaker(1.0, 'beaker', '塩酸用ビーカー（空）', 'acid');
  beakerGroup.traverse((obj) => {
    if (obj.isMesh && obj.userData.labRole === 'beaker') labClickableMeshes.push(obj);
  });
  beakerGroup.position.set(-0.24, 0, 0.06);
  beakerGroup.visible = false;

  const naohBeakerHomePos = new THREE.Vector3(-0.37, 0, 0.06);
  const naohBeakerGroup = createRealisticBeaker(1.0, 'beaker_naoh', 'NaOH用ビーカー（空）', 'base');
  naohBeakerGroup.traverse((obj) => {
    if (obj.isMesh && obj.userData.labRole === 'beaker_naoh') labClickableMeshes.push(obj);
  });
  naohBeakerGroup.position.copy(naohBeakerHomePos);
  naohBeakerGroup.visible = false;

  const pourFunnelGroup = createFunnelMesh('pour_funnel', '漏斗（クリックでビュレット上部にセット/取り外し）');
  pourFunnelGroup.traverse((obj) => {
    if (obj.isMesh) labClickableMeshes.push(obj);
  });
  pourFunnelGroup.position.set(0.14, 0, 0.13);
  pourFunnelGroup.visible = false;

  g.add(
    stirrerGroup,
    buretteGroup,
    flaskGroup,
    volFlaskGroup,
    washBottleGroup,
    pipette10Group,
    pipette20Group,
    pipette10Plate,
    pipette20Plate,
    ppGroup,
    beakerGroup,
    naohBeakerGroup,
    pourFunnelGroup
  );
  g.userData = {
    stirrerGroup,
    buretteGroup,
    flaskGroup,
    flaskBodyMesh: erl.bodyMesh,
    volFlaskGroup,
    volFlaskObj,
    washBottleGroup,
    washBottleHomePos,
    pipette10Group,
    pipette20Group,
    pipette10Plate,
    pipette20Plate,
    flaskLiq,
    flaskLiqMat,
    flaskSurfaceRing,
    flaskPinkSpot,
    flaskPinkSpotMat,
    stirBar,
    liqCol,
    stirrerLed,
    ppGroup,
    ppHomePos,
    beakerGroup,
    naohBeakerGroup,
    naohBeakerHomePos,
    pourFunnelGroup,
    stopcockHandle,
    buretteTipDrop,
    buretteStream
  };
  g.position.set(x, y, z);
  scene.add(g);
  return g;
}

export const titrationSetupGroup = createTitrationSetup(myHoodPos.x, 0.91, myHoodPos.z + 0.05);

const dropGeo = new THREE.SphereGeometry(0.0045, 10, 10);
export function spawnDrop(tray) {
  const drop = new THREE.Mesh(
    dropGeo,
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72 })
  );
  const worldPos = new THREE.Vector3();
  tray.group.localToWorld(worldPos.set(tray.cylX, 0.29, tray.cylZ));
  drop.position.copy(worldPos);
  scene.add(drop);
  const stopY = 0.91 + 0.014 + 0.016 + getCylinderLiquidHeight(tray.volumeMl);
  fallingDrops.push({ mesh: drop, vy: 0, stopY });
}
const buretteDropGeo = new THREE.SphereGeometry(0.0034, 10, 10);
export function spawnBuretteDrop(stopY, scale = 1.0, onLand = null) {
  const drop = new THREE.Mesh(
    buretteDropGeo,
    new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.88 })
  );
  const worldPos = new THREE.Vector3();
  titrationSetupGroup.localToWorld(worldPos.set(0, 0.153, 0.032));
  drop.position.copy(worldPos);
  drop.scale.set(scale, scale * 1.25, scale);
  scene.add(drop);
 fallingDrops.push({ mesh: drop, vy: 0.16, stopY, onLand });
}

// ドラフトを避けて北東の非常口（x=5.45, z=-7.9）へ走るルート
export function buildExitRoute(startX, startZ) {
  const exitX = EXIT_DOOR_POS.x;
  const approachZ = -6.0;
  const outZ = -roomD / 2 - 0.7;

  if (startX >= 3.85) {
    return startZ <= approachZ
      ? [new THREE.Vector3(exitX, 0, outZ)]
      : [new THREE.Vector3(exitX, 0, approachZ), new THREE.Vector3(exitX, 0, outZ)];
  }
  if (startX <= -4.95) {
    const zTop = Math.min(startZ, -5.9);
    return [
      new THREE.Vector3(-5.75, 0, zTop),
      new THREE.Vector3(exitX, 0, zTop),
      new THREE.Vector3(exitX, 0, approachZ),
      new THREE.Vector3(exitX, 0, outZ)
    ];
  }
  let zAisle;
  if (startZ < -4.72) zAisle = -5.9;
  else if (startZ < -1.32) zAisle = -2.5;
  else if (startZ < 2.08) zAisle = 0.9;
  else zAisle = startZ >= 4.2 ? Math.min(5.9, startZ) : 4.6;

  return [
    new THREE.Vector3(startX, 0, zAisle),
    new THREE.Vector3(exitX, 0, zAisle),
    new THREE.Vector3(exitX, 0, approachZ),
    new THREE.Vector3(exitX, 0, outZ)
  ];
}

// 非常口からドラフトを避けて指定位置へ突入するルート
export function buildPoliceRoute(targetX, targetZ) {
  const exitX = EXIT_DOOR_POS.x;
  const approachZ = -6.0;
  const pts = [new THREE.Vector3(exitX, 0, approachZ)];

  if (targetX >= 3.85) {
    pts.push(new THREE.Vector3(targetX, 0, targetZ));
    return pts;
  }
  if (targetX <= -4.95) {
    pts.push(new THREE.Vector3(-5.75, 0, -5.9));
    pts.push(new THREE.Vector3(-5.75, 0, targetZ));
    pts.push(new THREE.Vector3(targetX, 0, targetZ));
    return pts;
  }

  let zAisle;
  if (targetZ < -4.72) zAisle = -5.9;
  else if (targetZ < -1.32) zAisle = -2.5;
  else if (targetZ < 2.08) zAisle = 0.9;
  else zAisle = targetZ >= 4.2 ? Math.min(5.9, targetZ) : 4.6;

  pts.push(new THREE.Vector3(exitX, 0, zAisle));
  pts.push(new THREE.Vector3(targetX, 0, zAisle));
  pts.push(new THREE.Vector3(targetX, 0, targetZ));
  return pts;
}

// 飛散しぶき＆床の水たまり
const splashDrops = [];
const spillPuddles = [];
const splashDropGeo = new THREE.SphereGeometry(0.011, 8, 8);
const splashDropMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.88 });
const puddleGeo = new THREE.CircleGeometry(0.28, 22);

export function spawnSpillFx(originWorld, victimWorld) {
  const dir = new THREE.Vector3().subVectors(victimWorld, originWorld);
  const dist = Math.max(0.25, dir.length());
  dir.normalize();
  for (let i = 0; i < 24; i++) {
    const drop = new THREE.Mesh(splashDropGeo, splashDropMat);
    drop.position.copy(originWorld);
    const speed = dist * 2.6 + Math.random() * 1.5;
    scene.add(drop);
    splashDrops.push({
      mesh: drop,
      vx: dir.x * speed + (Math.random() - 0.5) * 1.25,
      vy: Math.max(0.85, dir.y * speed) + Math.random() * 1.45,
      vz: dir.z * speed + (Math.random() - 0.5) * 1.25,
      life: 0.85 + Math.random() * 0.45
    });
  }
  const puddleMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.45,
    depthWrite: false
  });
  const puddle = new THREE.Mesh(puddleGeo, puddleMat);
  puddle.rotation.x = -Math.PI / 2;
  puddle.position.set(
    (originWorld.x + victimWorld.x) * 0.5,
    0.008,
    (originWorld.z + victimWorld.z) * 0.5
  );
  scene.add(puddle);
  spillPuddles.push({ mesh: puddle, life: 8.0, maxLife: 8.0 });
}

export function updateSpillFx(dt) {
  for (let i = splashDrops.length - 1; i >= 0; i--) {
    const d = splashDrops[i];
    d.vy -= 9.8 * dt;
    d.mesh.position.x += d.vx * dt;
    d.mesh.position.y += d.vy * dt;
    d.mesh.position.z += d.vz * dt;
    d.life -= dt;
    if (d.mesh.position.y <= 0.02 || d.life <= 0) {
      scene.remove(d.mesh);
      splashDrops.splice(i, 1);
    }
  }
  for (let i = spillPuddles.length - 1; i >= 0; i--) {
    const p = spillPuddles[i];
    p.life -= dt;
    p.mesh.material.opacity = Math.max(0, (p.life / p.maxLife) * 0.45);
    if (p.life <= 0) {
      scene.remove(p.mesh);
      p.mesh.material.dispose();
      spillPuddles.splice(i, 1);
    }
  }
}

export function clearSpillFx() {
  for (const d of splashDrops) scene.remove(d.mesh);
  splashDrops.length = 0;
  for (const p of spillPuddles) {
    scene.remove(p.mesh);
    p.mesh.material.dispose();
  }
  spillPuddles.length = 0;
}

export function resetAllCharacters() {
  exitDoorOpenTimer = 0;
  exitDoorPivot.rotation.y = 0;
  clearSpillFx();

  for (const st of students) {
    st.group.position.set(st.baseX, 0, st.baseZ);
    st.group.rotation.set(0, Math.PI, 0);
    st.group.visible = true;
    st.head.rotation.set(0, 0, 0);
    for (const lp of st.legPivots) lp.rotation.set(0, 0, 0);
    for (const ap of st.armPivots) ap.rotation.set(0, 0, 0);
    for (const ep of st.elbowPivots) ep.rotation.set(0, 0, 0);
    if (st.screamSprite) st.screamSprite.visible = false;
    if (st.collider) st.collider.disabled = false;
    st.moveState = 'work';
    st.moveTimer = 4.0 + Math.random() * 8.0;
    st.moveTarget.set(st.baseX, 0, st.baseZ);
    st.flee.active = false;
    st.flee.exited = false;
    st.flee.route = [];
    st.flee.routeIndex = 0;
  }

  const rig = teacher.userData.personRig;
  teacher.position.set(-5.75, 0, -5.9);
  teacher.rotation.set(0, 0, 0);
  teacher.visible = true;
  teacher.userData.waypointIndex = 1;
  teacher.userData.pauseTimer = 0;
  if (teacher.userData.collider) teacher.userData.collider.disabled = false;
  teacher.userData.flee.active = false;
  teacher.userData.flee.exited = false;
  teacher.userData.flee.route = [];
  teacher.userData.flee.routeIndex = 0;
  if (rig) {
    rig.head.rotation.set(0, 0, 0);
    for (const lp of rig.legPivots) lp.rotation.set(0, 0, 0);
    for (const ap of rig.armPivots) ap.rotation.set(0, 0, 0);
    for (const ep of rig.elbowPivots) ep.rotation.set(0, 0, 0);
    if (rig.screamSprite) rig.screamSprite.visible = false;
    if (rig.elbowPivots[1]?.userData?.pointFinger) rig.elbowPivots[1].userData.pointFinger.visible = false;
  }

  updatePoliceLights(false, 0);
  for (const po of policeOfficers) {
    po.group.position.set(EXIT_DOOR_POS.x, 0, -roomD / 2 - 1.3);
    po.group.rotation.set(0, 0, 0);
    po.group.visible = false;
    po.head.rotation.set(0, 0, 0);
    for (const lp of po.legPivots) lp.rotation.set(0, 0, 0);
    for (const ap of po.armPivots) ap.rotation.set(0, 0, 0);
    for (const ep of po.elbowPivots) {
      ep.rotation.set(0, 0, 0);
      if (ep.userData?.pointFinger) ep.userData.pointFinger.visible = false;
    }
    if (po.screamSprite) po.screamSprite.visible = false;
    po.route = [];
    po.routeIndex = 0;
    po.delay = 0;
    po.arrived = false;
  }
}
