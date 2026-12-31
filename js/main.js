import * as THREE from 'three';
import {
  myHoodPos,
  reagentHoodPos,
  HCL_STOCK_MOLARITY,
  VOL_FLASK_TARGET_ML,
  PIPETTE_10_ML,
  PIPETTE_20_ML,
  BURETTE_MAX_ML,
  MAX_CYL_ML,
  MENISCUS_DEPTH,
  DROPPER_MAX_ML,
  DROPPER_LIQ_H,
  appState,
  pendingEquipment,
  placedEquipment,
  beakerContents,
  dilutionState,
  titrationState,
  resetAllLabState,
  calcPH,
  calcNeutralizationRatio,
  calcActualEquivalenceMl
} from './state.js';
import {
  roomW,
  roomD,
  scene,
  camera,
  renderer,
  collides,
  clickableMeshes,
  labClickableMeshes,
  trays,
  fallingDrops,
  reagentBeakerMesh,
  reagentNaohBeakerMesh,
  handBeaker,
  syncHandBeakerLiquid,
  VOL_FLASK_MARK_Y,
  getCylinderLiquidHeight,
  getVolFlaskLiquidHeight,
  createLiquidWithMeniscusGeometry,
  createMeniscusCapGeometry,
  createVolFlaskLiquidGeometry,
  createVolFlaskMeniscusCapGeometry,
  getPipetteInnerRadius,
  createPipetteLiquidGeometry,
  resetAllTrays,
  students,
  teacher,
  titrationSetupGroup,
  spawnDrop,
  spawnBuretteDrop,
  EXIT_DOOR_POS,
  buildExitRoute,
  triggerExitDoorOpen,
  updateExitDoor,
  setPersonScreamText,
  spawnSpillFx,
  updateSpillFx,
  resetAllCharacters,
  policeOfficers,
  buildPoliceRoute,
  isBlockedByRoom,
  updatePoliceLights,
  setHoodUpperVisible
} from './scene.js';
import { labSound } from './sound.js';
import { initMobileControls } from './mobile.js';

let mobileCtrl = null;
const VOL_FLASK_MAX_ML = 104.5;

const clock = new THREE.Clock();
const HAND_BEAKER_HOME = new THREE.Vector3(0.24, -0.22, -0.46);
function getHandBeakerHome() {
  const z = -0.46;
  const halfH = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)) * Math.abs(z);
  const halfW = halfH * camera.aspect;
  const x = Math.min(0.24, Math.max(0.085, halfW * 0.54));
  const y = camera.aspect < 0.8 ? -0.20 : -0.22;
  return HAND_BEAKER_HOME.set(x, y, z);
}
let handBeakerShakeTimer = 0;
let spillCooldown = 0;
const _spillOrigin = new THREE.Vector3();
const _spillTarget = new THREE.Vector3();
const _spillForward = new THREE.Vector3();
const _spillRight = new THREE.Vector3();
let yaw = 0;
let pitch = -0.14;
let messageTimer = 0;
let walkBobPhase = 0;
let isVolMeniscusView = false;

let activeDropperKey = null;
let pointerDownPos = { x: 0, y: 0 };
const ONE_DROP_ML = 0.05;
const STOPCOCK_OPEN_DRAG_PX = 240;  // 開く方向（重め：1滴ずつ狙いやすい）
const STOPCOCK_CLOSE_DRAG_PX = 240; // 閉じる方向（止めたいときに戻しやすい）
let draggingStopcock = false;
let stopcockDragStartY = 0;
let stopcockLastY = 0;
let stopcockDragged = false;
let lastPointerNdc = { x: 0, y: 0 };
let lastPointerClient = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
let hasPointerMoved = false;

const pourStream = new THREE.Mesh(
  new THREE.CylinderGeometry(0.0022, 0.0022, 1, 8),
  new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.78 })
);
pourStream.visible = false;
scene.add(pourStream);
const _streamFrom = new THREE.Vector3();
const _streamTo = new THREE.Vector3();
const _streamDir = new THREE.Vector3();
const _upVec = new THREE.Vector3(0, 1, 0);

function updatePourStream(visible, fromWorld, toWorld) {
  if (!visible) {
    pourStream.visible = false;
    return;
  }
  _streamDir.subVectors(toWorld, fromWorld);
  const len = _streamDir.length();
  if (len < 0.005) {
    pourStream.visible = false;
    return;
  }
  pourStream.visible = true;
  pourStream.position.copy(fromWorld).addScaledVector(_streamDir, 0.5);
  pourStream.scale.set(1, len, 1);
  pourStream.quaternion.setFromUnitVectors(_upVec, _streamDir.normalize());
}

const teacherCutscene = {
  active: false,
  until: 0,
  prevPos: new THREE.Vector3(),
  standPos: new THREE.Vector3(),
  prevYaw: 0,
  prevPitch: 0,
  prevMode: 'walk'
};

let isExperimentEnded = false;
let lastShareText = '';
let lastReportFile = null;
let stirrerUsedDuringTitration = false;

const evalCutscene = {
  active: false,
  done: false,
  elapsed: 0,
  stepTimer: 0,
  startPos: new THREE.Vector3(),
  inspectPos: new THREE.Vector3(),
  camPos: new THREE.Vector3()
};

const arrestCutscene = {
  active: false,
  phase: 'idle', // 'silence' | 'rush' | 'surround' | 'done'
  elapsed: 0,
  phaseTimer: 0,
  stepTimer: 0,
  cuffsPlayed: false,
  standPos: new THREE.Vector3()
};


const TITRATION_OVERVIEW_POS = new THREE.Vector3(myHoodPos.x, 1.48, myHoodPos.z + 1.08);
const TITRATION_OVERVIEW_PITCH = -0.22;

const PIPETTE_10_HOME = new THREE.Vector3(0.56, 0.015, 0.20);
const PIPETTE_20_HOME = new THREE.Vector3(0.56, 0.016, 0.27);
let pipette20AcidMl = 0;
let pipette20WaterMl = 0;
let ppDropCount = 0;
let ppDropTimer = 0;
const ppDropGeo = new THREE.SphereGeometry(0.0035, 8, 8);

const CYL_READY_ML = { acid: 10.0, base: 20.5 };

const pipetteSession = {
  active: false,
  kind: null, // 'p10' | 'p20'
  stage: 'idle', // 'idle' | 'draw' | 'carry' | 'deliver' | 'wall_touch'
  dragging: false,
  dragMode: null, // 'valve' | 'move_from_draw' | 'carry' | 'drain'
  valveAction: null, // null | 'S' | 'E' | 'A'
  bulbDeflate: 0,
  startX: 0,
  startY: 0,
  lastY: 0,
  carryPos: new THREE.Vector3(),
  wallTimer: 0
};
const _pipettePlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -(myHoodPos.z + 0.11));
const _pipetteHit = new THREE.Vector3();

const pourDrag = {
  active: false,
  type: null, // 'beaker_to_burette' | 'water_to_volflask' | 'pp_to_flask' | 'cyl_to_beaker'
  trayKey: null,
  startX: 0,
  startY: 0,
  tilt: 0,
  movedEnough: false,
  savedCamPos: new THREE.Vector3(),
  savedYaw: 0,
  savedPitch: 0
};

const raycaster = new THREE.Raycaster();
function isObjVisible(obj) {
  let cur = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}
function intersectVisible(objects) {
  return raycaster
    .intersectObjects(objects, true)
    .filter((h) => isObjVisible(h.object) && !(appState.activeMode === 'walk' && h.object.userData?.labRole === 'hand_beaker'));
}
const keys = {};

const byId = (id) => document.getElementById(id);

const DRAWER_TO_EQUIP = {
  stirrer: 'stirrer',
  stirbar: 'stirbar',
  burette: 'burette',
  vol_flask100: 'volFlask100',
  pipette10: 'pipette10',
  pipette20: 'pipette20',
  flask100: 'flask100',
  pp_dropper: 'ppDropper',
  pour_funnel: 'pourFunnel',
  beaker100: 'beaker100',
  beaker_naoh: 'beakerNaoh'
};

const ui = {
  overlay: byId('overlay'),
  startBtn: byId('startBtn'),
  muteBtn: byId('muteBtn'),
  crosshair: byId('crosshair'),
  hoverLabel: byId('hoverLabel'),
  msg: byId('labToast'),
  heldHud: byId('heldHud'),
  nextGuideText: byId('nextGuideText'),
  nextGuideToggleBtn: byId('nextGuideToggleBtn'),
  nextGuideDetail: byId('nextGuideDetail'),

  equipmentPanel: byId('labUI'),
  drawerPanel: byId('drawerUI'),
  drawerTitle: byId('drawerTitle'),
  drawerGridA: byId('drawerGridA'),
  drawerGridB: byId('drawerGridB'),
  tabDrawerA: byId('tabDrawerA'),
  tabDrawerB: byId('tabDrawerB'),
  installEquipmentBtn: byId('installEquipmentBtn'),
  btnCloseDrawer: byId('closeDrawerBtn'),

  buretteScaleHud: byId('buretteScaleHud'),
  scaleReadoutText: byId('scaleReadoutText'),
  scaleLiquidBar: byId('scaleLiquidBar'),
  scaleTicksContainer: byId('scaleTicksContainer'),
  scaleCloseBtn: byId('scaleCloseBtn'),
  exitDripViewBtn: byId('exitDripViewBtn'),

  openDrawerABtn: byId('openDrawerABtn'),
  openDrawerBBtn: byId('openDrawerBBtn'),
  exitLabBtn: byId('exitLabBtn'),
  endExperimentBtn: byId('endExperimentBtn'),

  confirmCallModal: byId('confirmCallModal'),
  confirmCallYesBtn: byId('confirmCallYesBtn'),
  confirmCallCancelBtn: byId('confirmCallCancelBtn'),
  scoreModal: byId('scoreModal'),
  scoreStamp: byId('scoreStamp'),
  teacherEvalComment: byId('teacherEvalComment'),
  scoreTotalText: byId('scoreTotalText'),
  scoreBreakdownList: byId('scoreBreakdownList'),
  resetLabBtn: byId('resetLabBtn'),
  shareXBtn: byId('shareXBtn'),

  vesselActionBar: byId('vesselActionBar'),
  holdBeakerBtn: byId('holdBeakerBtn'),
  holdNaohBeakerBtn: byId('holdNaohBeakerBtn'),
  closeVesselBarBtn: byId('closeVesselBarBtn'),

  reagentPanel: byId('reagentUI'),
  reagentTitle: byId('reagentTitle'),
  reagentHintText: byId('reagentHintText'),
  meniscusBtn: byId('meniscusBtn'),
  exitReagentBtn: byId('exitReagentBtn'),
  pickAcidBtn: byId('pickAcidBtn'),
  pickBaseBtn: byId('pickBaseBtn'),
  placeVesselBtn: byId('placeVesselBtn'),
  discardModeBtn: byId('discardModeBtn'),
  bringBackBtn: byId('bringBackBtn'),

  modeBanner: byId('prompt'),
  promptText: byId('promptText'),
  drawerItems: Array.from(document.querySelectorAll('.drawerItem'))
};

function initBuretteScaleTicks() {
  if (!ui.scaleTicksContainer || ui.scaleTicksContainer.childElementCount > 0) return;
  for (let ml = 0; ml <= BURETTE_MAX_ML; ml += 1) {
    const tick = document.createElement('div');
    tick.className = `scaleTick${ml % 5 === 0 ? ' major' : ''}`;
    tick.style.top = `${(ml / BURETTE_MAX_ML) * 100}%`;
    if (ml % 5 === 0) tick.textContent = `${ml}`;
    ui.scaleTicksContainer.appendChild(tick);
  }
}

function updateBuretteScaleHud() {
  if (!ui.buretteScaleHud) return;
  const visible = appState.activeMode === 'titration' && appState.isBuretteZoom && appState.isScaleHudVisible;
  ui.buretteScaleHud.style.display = visible ? 'block' : 'none';
  if (ui.exitDripViewBtn) {
    ui.exitDripViewBtn.style.display =
      appState.activeMode === 'titration' && (appState.isBuretteZoom || isVolMeniscusView || pipetteSession.active)
        ? 'inline-block'
        : 'none';
  }
  if (!visible) return;
  const used = THREE.MathUtils.clamp(titrationState.naohAddedMl, 0, BURETTE_MAX_ML);
  const remain = THREE.MathUtils.clamp(titrationState.buretteNaohMl, 0, BURETTE_MAX_ML);
  if (ui.scaleReadoutText) {
    ui.scaleReadoutText.textContent = `滴下: ${used.toFixed(2)} mL / 残: ${remain.toFixed(2)} mL`;
  }
  if (ui.scaleLiquidBar) {
    ui.scaleLiquidBar.style.height = `${(remain / BURETTE_MAX_ML) * 100}%`;
  }
}

function enterDripView() {
  if (appState.activeMode !== 'titration') return;
  isVolMeniscusView = false;
  appState.isBuretteZoom = true;
  appState.isScaleHudVisible = true;
  camera.position.set(myHoodPos.x + 0.095, 1.16, myHoodPos.z + 0.342);
  yaw = 0.35;
  pitch = -0.39;
  updateVesselActionBar();
  updateBuretteScaleHud();
  showNotice('画面を上下にドラッグしてコックをひねります（下＝開く／上＝閉じる）', 3.2);
}

function exitDripView() {
  closeBuretteValve(true);
  appState.isBuretteZoom = false;
  appState.isScaleHudVisible = false;
  isVolMeniscusView = false;
  pipetteSession.active = false;
  pipetteSession.stage = 'idle';
  pipetteSession.kind = null;
  pipetteSession.dragging = false;
  pipetteSession.dragMode = null;
  pipetteSession.valveAction = null;
  updatePourStream(false);
  if (appState.activeMode === 'titration') {
    camera.position.copy(TITRATION_OVERVIEW_POS);
    yaw = 0;
    pitch = TITRATION_OVERVIEW_PITCH;
  }
  updateVesselActionBar();
  updateBuretteScaleHud();
}

function toggleVolMeniscusView() {
  if (appState.activeMode !== 'titration') return;
  if (!placedEquipment.volFlask100) {
    showNotice('100mLメスフラスコを設置してください。');
    return;
  }
  appState.isBuretteZoom = false;
  appState.isScaleHudVisible = false;
  isVolMeniscusView = !isVolMeniscusView;
  if (!isVolMeniscusView) {
    camera.position.copy(TITRATION_OVERVIEW_POS);
    yaw = 0;
    pitch = TITRATION_OVERVIEW_PITCH;
  }
  updateBuretteScaleHud();
}

function updateHeldHud() {
  if (!ui.heldHud) return;
  if (appState.heldVessel === 'beaker' && placedEquipment.beakerSize !== null) {
    const st = getBeakerLiquidState('acid');
    ui.heldHud.textContent = `手持ち：塩酸用ビーカー ${placedEquipment.beakerSize}mL（${st.label}）`;
    ui.heldHud.style.display = 'block';
  } else if (appState.heldVessel === 'beaker_naoh' && placedEquipment.beakerNaoh) {
    const st = getBeakerLiquidState('base');
    ui.heldHud.textContent = `手持ち：NaOH用ビーカー 100mL（${st.label}）`;
    ui.heldHud.style.display = 'block';
  } else {
    ui.heldHud.textContent = '手持ち：なし';
    ui.heldHud.style.display = 'none';
  }
}

function renderEquipBadge(label, installed) {
  if (installed) {
    return `<span style="display:inline-block;margin:2px 4px 2px 0;padding:1px 6px;border-radius:4px;background:rgba(34,197,94,0.22);border:1px solid #4ade80;color:#86efac;font-weight:700;">✓ ${label}</span>`;
  }
  return `<span style="display:inline-block;margin:2px 4px 2px 0;padding:1px 6px;border-radius:4px;background:rgba(148,163,184,0.16);border:1px solid rgba(148,163,184,0.35);color:#cbd5e1;">${label}</span>`;
}

function updateNextGuide() {
  if (!ui.nextGuideText || !ui.nextGuideDetail) return;

  const hasBasicEquip =
    placedEquipment.stirrer &&
    placedEquipment.burette &&
    placedEquipment.flaskSize !== null &&
    placedEquipment.beakerSize !== null &&
    placedEquipment.beakerNaoh &&
    placedEquipment.volFlask100 &&
    placedEquipment.ppDropper &&
    placedEquipment.pourFunnel;

  const volFlaskTotal = dilutionState.flaskAcidMl + dilutionState.flaskWaterMl;

  let shortText = '';
  let detailHtml = '';

  if (!hasBasicEquip) {
    shortText = '自分のドラフトで引き出しA・Bから必要な器具を設置する';
    const badges = [
      renderEquipBadge('スターラー', placedEquipment.stirrer),
      renderEquipBadge('攪拌子', placedEquipment.stirbar),
      renderEquipBadge('ビュレット', placedEquipment.burette),
      renderEquipBadge('漏斗', placedEquipment.pourFunnel),
      renderEquipBadge('マイヤーフラスコ', placedEquipment.flaskSize !== null),
      renderEquipBadge('塩酸用ビーカー', placedEquipment.beakerSize !== null),
      renderEquipBadge('NaOH用ビーカー', placedEquipment.beakerNaoh),
      renderEquipBadge('100mLメスフラスコ', placedEquipment.volFlask100),
      renderEquipBadge('10mLピペット', placedEquipment.pipette10),
      renderEquipBadge('20mLピペット', placedEquipment.pipette20),
      renderEquipBadge('P-P', placedEquipment.ppDropper)
    ].join('');
    detailHtml =
      `中央手前のドラフトに近づいて操作に入り、引き出しA・Bから必要な器具を設置します。<div style="margin-top:6px;">${badges}</div>`;
  } else if (!titrationState.prepared && volFlaskTotal <= 0.05 && beakerContents.acidMl <= 0.05) {
    shortText = '塩酸を計量する';
    detailHtml =
      'ビーカーを手に取り、試薬ドラフトへ移動します。塩酸をスポイトで吸い、シリンダーで計量後にシリンダーを傾けビーカーへ移します。';
  } else if (!titrationState.prepared && dilutionState.flaskAcidMl <= 0.05) {
    shortText = '塩酸をメスフラスコへ移す';
    detailHtml =
      '10mLホールピペットを押し、Sバルブ長押しで吸う／Eバルブ長押しで出すで青い標線に合わせます。その後右へドラッグしてメスフラスコへ運び、Eバルブ長押しで出し切ってください。';
      '10mLホールピペットを掴み、上下ドラッグで青い標線に合わせます。そのまま右へドラッグしてメスフラスコへ運び、長押しで出し切ってください。';
  } else if (!titrationState.prepared && volFlaskTotal < VOL_FLASK_TARGET_ML - 0.8) {
    shortText = '蒸留水を注ぐ';
    detailHtml =
      'ドラフト右側の蒸留水をドラッグして傾け、青い標線に合うまで注いでください。';
  } else if (!titrationState.prepared && !dilutionState.mixed) {
    shortText = '100mLメスフラスコをクリックして振り混ぜる';
    detailHtml =
      '標線まで蒸留水を加えたら、メスフラスコをクリックして溶液を均一に振り混ぜます。';
  } else if (!titrationState.prepared) {
    shortText = '希釈塩酸をマイヤーフラスコへ移す';
    detailHtml =
      '20mLホールピペットをクリックし、Sバルブ長押しで吸う／Eバルブ長押しで出すで青い標線に合わせます。その後左へドラッグしてマイヤーフラスコへ運び、Eバルブ長押しで出し切ってください。';
  } else if (!titrationState.hasIndicator || !titrationState.stirrerOn) {
    shortText = 'フェノールフタレインを加え、スターラーをONにする';
    detailHtml =
      'P-Pボトルをドラッグして傾け2〜3滴加え、スターラーを押して攪拌子を回転させます。';
  } else if (!titrationState.buretteFilled) {
    shortText = 'NaOHを計量し、ビュレットへ注ぐ';
    detailHtml =
      'NaOH用ビーカーにNaOHを入れて持ち帰り、漏斗を押してビュレット上部にセットした後、NaOH用ビーカーをドラッグして傾けるとビュレットに注げます。';
  } else {
    shortText = 'NaOHを滴下し、溶液の色が変化して消えなくなったら「先生を呼ぶ（終了）」を押す';
    detailHtml =
      '漏斗を外してからコックをタップして滴下画面に入ります。画面を下へドラッグして開く／上へドラッグして閉じる操作で開度を微調整してください。<br>着水点のピンクが消えにくくなったらごくわずかに開いて1滴ずつ落とし、溶液全体が淡いピンクに変化して消えなくなったら「先生を呼ぶ（終了）」を押してください。';
  }

  ui.nextGuideText.textContent = shortText;
  ui.nextGuideDetail.innerHTML = detailHtml;
}

function showMessage(text, duration = 2.6) {
  if (!ui.msg) return;
  ui.msg.textContent = text;
  ui.msg.style.display = 'block';
  ui.msg.classList.add('show');
  messageTimer = duration;
}

function showNotice(text, duration = 3.2) {
  showMessage(text, duration);
  updateNextGuide();
}

function warpTeacherBehindPlayer() {
  const standPos = new THREE.Vector3();
  if (appState.activeMode === 'titration' || appState.activeMode === 'drawer') {
    standPos.set(myHoodPos.x, 1.50, myHoodPos.z + 1.08);
  } else if (appState.activeMode === 'reagent') {
    standPos.set(reagentHoodPos.x, 1.50, reagentHoodPos.z + 1.05);
  } else {
    standPos.set(camera.position.x, 1.50, camera.position.z);
  }
  teacherCutscene.standPos.copy(standPos);

  const baseYaw = appState.activeMode === 'walk' ? yaw : 0;

  const tRig = teacher.userData.personRig;
  teacher.userData.flee.active = false;
  teacher.userData.flee.exited = false;
  teacher.visible = true;
  teacher.position.y = 0;
  if (teacher.userData.collider) teacher.userData.collider.disabled = false;
  if (tRig) {
    tRig.head.rotation.x = 0;
    tRig.elbowPivots[0].rotation.x = 0;
    if (tRig.screamSprite) tRig.screamSprite.visible = false;
  }

  const oldPos = teacher.position.clone();
  teacher.position.set(0, 0, -999);

  const angleOffsets = [0.22, -0.22, 0, 0.55, -0.55, 1.0, -1.0, 1.57, -1.57, Math.PI];
  const dists = [1.45, 1.15];
  const limitX = roomW / 2 - 0.55;
  const limitZ = roomD / 2 - 0.55;

  let chosenX = oldPos.x;
  let chosenZ = oldPos.z;
  let found = false;

  for (const dist of dists) {
    for (const offset of angleOffsets) {
      const a = baseYaw + offset;
      const wx = standPos.x + Math.sin(a) * dist;
      const wz = standPos.z + Math.cos(a) * dist;
      if (Math.abs(wx) < limitX && Math.abs(wz) < limitZ && !collides(wx, wz)) {
        chosenX = wx;
        chosenZ = wz;
        found = true;
        break;
      }
    }
    if (found) break;
  }

  teacher.position.set(chosenX, 0, chosenZ);
  teacher.rotation.y = Math.atan2(standPos.x - chosenX, standPos.z - chosenZ);

  if (chosenZ > 3.2) {
    teacher.userData.waypointIndex = chosenX < 0 ? 1 : 2;
  }
  teacher.userData.pauseTimer = 0.6;
}

function showTeacherWarning(title, countSafety = true) {
  labSound.playWarning();
  if (countSafety) titrationState.safetyPenalty += 1;
  const duration = 3.0;
  const now = clock.elapsedTime;
  appState.warningUntil = now + duration;

  if (!teacherCutscene.active) {
    teacherCutscene.active = true;
    teacherCutscene.prevPos.copy(camera.position);
    teacherCutscene.prevYaw = yaw;
    teacherCutscene.prevPitch = pitch;
    teacherCutscene.prevMode = appState.activeMode;
    warpTeacherBehindPlayer();
  }
  teacherCutscene.until = now + duration;

  if (ui.drawerPanel) ui.drawerPanel.style.display = 'none';
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }

  const modal = byId('colleagueWarning');
  const textEl = byId('warningText');
  if (modal && textEl) {
    textEl.textContent = title;
    modal.style.display = 'flex';
  }
}

function updateTeacherCutscene(dt) {
  if (!teacherCutscene.active) return false;
  const now = clock.elapsedTime;
  if (now >= teacherCutscene.until) {
    teacherCutscene.active = false;
    const modal = byId('colleagueWarning');
    if (modal) modal.style.display = 'none';
    camera.position.copy(teacherCutscene.prevPos);
    yaw = teacherCutscene.prevYaw;
    pitch = teacherCutscene.prevPitch;
    setMode(teacherCutscene.prevMode);
    return false;
  }

  camera.position.lerp(teacherCutscene.standPos, Math.min(1, dt * 12));
  const dx = teacher.position.x - camera.position.x;
  const dz = teacher.position.z - camera.position.z;
  const dist = Math.hypot(dx, dz);
  const targetYaw = Math.atan2(-dx, -dz);
  const targetPitch = Math.atan2(1.38 - camera.position.y, Math.max(0.1, dist));

  let diffYaw = targetYaw - yaw;
  while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
  while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
  yaw += diffYaw * Math.min(1, dt * 11);
  pitch = THREE.MathUtils.lerp(pitch, targetPitch, Math.min(1, dt * 11));

  camera.rotation.order = 'YXZ';
  camera.rotation.y = yaw;
  camera.rotation.x = pitch;
  return true;
}

function getOpenReagentCaps() {
  return ['acid', 'base']
    .map((k) => trays[k])
    .filter((t) => t && t.capOpen)
    .map((t) => t.name);
}

function getUnreturnedDroppers() {
  return ['acid', 'base']
    .map((k) => trays[k])
    .filter((t) => t && t.dropperState !== 'holder')
    .map((t) => t.name);
}

function guardReagentExit() {
  const openCaps = getOpenReagentCaps();
  const unreturnedDroppers = getUnreturnedDroppers();
  const reasons = [];
  if (openCaps.length > 0) reasons.push('蓋を閉めろ！');
  if (unreturnedDroppers.length > 0) reasons.push('スポイトを戻せ！');
  if (reasons.length > 0) {
    showTeacherWarning(reasons.join('\n'));
    return false;
  }
  return true;
}

function exitReagentToWalk(holdBeakerOnExit = false) {
  if (!guardReagentExit()) return false;
  if (holdBeakerOnExit) {
    const preferNaoh =
      appState.heldVessel === 'beaker_naoh' ||
      (appState.selectedTrayKey === 'base' && placedEquipment.beakerNaoh && appState.naohBeakerLocation === 'reagent') ||
      (placedEquipment.beakerNaoh && appState.naohBeakerLocation === 'reagent' && appState.beakerLocation !== 'reagent');
    if (preferNaoh && placedEquipment.beakerNaoh) {
      appState.heldVessel = 'beaker_naoh';
      appState.naohBeakerLocation = 'hand';
    } else if (placedEquipment.beakerSize !== null) {
      appState.heldVessel = 'beaker';
      appState.beakerLocation = 'hand';
    }
  }
  appState.selectedTrayKey = null;
  appState.isMeniscusView = false;
  camera.position.set(reagentHoodPos.x, 1.55, reagentHoodPos.z + 1.65);
  yaw = 0;
  pitch = -0.14;
  syncBeakerVisuals();
  setMode('walk');
  return true;
}

function setDrawerTab(tabKey) {
  appState.currentDrawer = tabKey;
  const isA = tabKey !== 'B';
  if (ui.drawerTitle) {
    ui.drawerTitle.textContent = isA ? '🗄️ 引き出しA（小物）' : '🗄️ 引き出しB（ガラス・器具）';
  }
  if (ui.drawerGridA) ui.drawerGridA.style.display = isA ? 'grid' : 'none';
  if (ui.drawerGridB) ui.drawerGridB.style.display = isA ? 'none' : 'grid';
  ui.tabDrawerA?.classList.toggle('active', isA);
  ui.tabDrawerB?.classList.toggle('active', !isA);
  syncEquipmentPanelUI();
}

function updateReagentUI() {
  if (!ui.reagentPanel) return;
  const isReagent = appState.activeMode === 'reagent';
  ui.reagentPanel.style.display = isReagent ? 'block' : 'none';
  if (!isReagent) return;

  const beakerTotal = getBeakerTotalMl();
  const key = appState.selectedTrayKey;
  const tray = key ? trays[key] : null;

  if (ui.reagentTitle) {
    if (tray) {
      ui.reagentTitle.textContent = `💧 ${tray.name} を計量中（メスシリンダー: ${tray.volumeMl.toFixed(1)} mL）`;
    } else {
      ui.reagentTitle.textContent = '💧 計量する試薬を選んでください';
    }
  }
  if (ui.reagentHintText) {
    if (!tray) {
      ui.reagentHintText.textContent = '下のボタンで塩酸・NaOHを選ぶか、3Dの蓋・褐色瓶・スポイト・シリンダーを直接操作できます';
    } else if (tray.volumeMl > 0.05 && tray.dropperState === 'holder') {
      ui.reagentHintText.textContent = 'さらに足す場合は褐色瓶をクリック / ビーカーへ移す場合はシリンダーを左へドラッグして傾けます';
    } else {
      ui.reagentHintText.textContent = '蓋を開ける → 褐色瓶で吸う → シリンダー長押しで注ぐ → スポイトを戻し、シリンダーを左へドラッグして傾けビーカーへ移す';
    }
  }

  if (ui.meniscusBtn) {
    ui.meniscusBtn.style.display = tray ? 'inline-block' : 'none';
    ui.meniscusBtn.textContent = appState.isMeniscusView ? '通常視点に戻る' : '目盛りを水平に見る';
    ui.meniscusBtn.classList.toggle('active', appState.isMeniscusView);
  }
  if (ui.discardModeBtn) {
    ui.discardModeBtn.style.display = beakerTotal > 0.05 || appState.isDiscardMode ? 'inline-block' : 'none';
    ui.discardModeBtn.classList.toggle('activeMode', appState.isDiscardMode);
  }
}

function updateVesselActionBar() {
  if (!ui.vesselActionBar) return;
  const isTitration = appState.activeMode === 'titration';
  if (!isTitration || appState.isBuretteZoom || pipetteSession.active) {
    ui.vesselActionBar.style.display = 'none';
    return;
  }
  const hasAcidBeaker = placedEquipment.beakerSize !== null;
  const hasNaohBeaker = placedEquipment.beakerNaoh;
  const holdingAcid = appState.heldVessel === 'beaker';
  const holdingNaoh = appState.heldVessel === 'beaker_naoh';

  if (ui.holdBeakerBtn) {
    ui.holdBeakerBtn.style.display = hasAcidBeaker ? 'inline-block' : 'none';
    ui.holdBeakerBtn.textContent = holdingAcid ? '塩酸用ビーカーを置く' : '塩酸用ビーカーを持つ';
  }
  if (ui.holdNaohBeakerBtn) {
    ui.holdNaohBeakerBtn.style.display = hasNaohBeaker ? 'inline-block' : 'none';
    ui.holdNaohBeakerBtn.textContent = holdingNaoh ? 'NaOH用ビーカーを置く' : 'NaOH用ビーカーを持つ';
  }
  ui.vesselActionBar.style.display = hasAcidBeaker || hasNaohBeaker ? 'flex' : 'none';
}

function setMode(mode) {
  appState.activeMode = mode;
  setHoodUpperVisible('mine', mode !== 'titration' && mode !== 'drawer');
  setHoodUpperVisible('reagent', mode !== 'reagent');
  appState.isPouring = false;
  appState.isDripping = false;
  draggingStopcock = false;
  closeBuretteValve(true);
  appState.isDraggingLook = false;
  updatePourStream(false);
  if (mode !== 'titration') {
    appState.isBuretteZoom = false;
    appState.isScaleHudVisible = false;
    isVolMeniscusView = false;
    pipetteSession.active = false;
    pipetteSession.stage = 'idle';
    pipetteSession.dragging = false;
    pipetteSession.dragMode = null;
    pipetteSession.valveAction = null;
  }
  if (mode !== 'reagent') {
    appState.isMeniscusView = false;
  }

  if (mode !== 'walk' && document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }

  const isDrawer = mode === 'drawer';
  const isTitration = mode === 'titration';
  const isReagent = mode === 'reagent';
  const isWalk = mode === 'walk';

  if (ui.equipmentPanel) {
    ui.equipmentPanel.style.display = isTitration ? 'block' : 'none';
    ui.equipmentPanel.classList.toggle('show', isTitration);
  }
  if (ui.drawerPanel) {
    ui.drawerPanel.style.display = isDrawer ? 'flex' : 'none';
    ui.drawerPanel.classList.toggle('show', isDrawer);
  }
  if (ui.crosshair) ui.crosshair.style.display = isWalk ? 'block' : 'none';
  if (ui.hoverLabel && !isWalk && !isTitration && !isReagent) {
    ui.hoverLabel.style.display = 'none';
  }

  if (isDrawer) setDrawerTab(appState.currentDrawer);
  updateBuretteScaleHud();
  updateReagentUI();
  updateVesselActionBar();
  updateHeldHud();
  updateHoodPrompt();
  updateNextGuide();
}

function getHoodDistance(hoodPos) {
  return Math.hypot(
    camera.position.x - hoodPos.x,
    camera.position.z - (hoodPos.z + 0.5)
  );
}

function updateHoodPrompt() {
  if (!ui.modeBanner || !ui.promptText) return;
  if (appState.activeMode !== 'walk') {
    ui.modeBanner.style.display = 'none';
    return;
  }
  const distMine = getHoodDistance(myHoodPos);
  const distReagent = getHoodDistance(reagentHoodPos);
  if (distMine < 1.8) {
    ui.promptText.textContent = '自分のドラフトで滴定・希釈する';
    ui.modeBanner.style.display = 'block';
  } else if (distReagent < 1.8) {
    ui.promptText.textContent = '試薬ドラフトで計量・操作する';
    ui.modeBanner.style.display = 'block';
  } else {
    ui.modeBanner.style.display = 'none';
  }
}

function enterNearbyHood() {
  if (appState.activeMode !== 'walk') return;
  const distMine = getHoodDistance(myHoodPos);
  const distReagent = getHoodDistance(reagentHoodPos);
  if (distMine < 1.8) {
    camera.position.copy(TITRATION_OVERVIEW_POS);
    yaw = 0;
    pitch = TITRATION_OVERVIEW_PITCH;
    if (appState.heldVessel === 'beaker') {
      appState.heldVessel = null;
      appState.beakerLocation = 'mine';
      labSound.playGlassClink('normal');
    } else if (appState.heldVessel === 'beaker_naoh') {
      appState.heldVessel = null;
      appState.naohBeakerLocation = 'mine';
      labSound.playGlassClink('normal');
    }
    syncBeakerVisuals();
    setMode('titration');
  } else if (distReagent < 1.8) {
    camera.position.set(reagentHoodPos.x, 1.48, reagentHoodPos.z + 1.05);
    yaw = 0;
    pitch = -0.35;
    appState.selectedTrayKey = null;
    appState.isMeniscusView = false;
    if (appState.heldVessel === 'beaker') {
      appState.heldVessel = null;
      appState.beakerLocation = 'reagent';
      labSound.playGlassClink('normal');
    } else if (appState.heldVessel === 'beaker_naoh') {
      appState.heldVessel = null;
      appState.naohBeakerLocation = 'reagent';
      labSound.playGlassClink('normal');
    }
    syncBeakerVisuals();
    setMode('reagent');
  }
}

function tapWorldInWalk(e) {
  const rect = renderer.domElement.getBoundingClientRect();
  const tapNdc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(tapNdc, camera);
  let hits = intersectVisible(getRaycastTargets());
  if (hits.length === 0 || hits[0].distance >= 2.6) {
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    hits = intersectVisible(getRaycastTargets());
  }
  if (hits.length > 0 && hits[0].distance < 2.6) {
    const ud = hits[0].object.userData || {};
    if (appState.isDiscardMode && (ud.role === 'waste_acid' || ud.role === 'waste_base')) {
      handleWasteDiscard(ud.role);
    } else if (ud.trayKey && ud.role) {
      handleTrayClick(ud.trayKey, ud.role);
    } else if (ud.labRole) {
      handleLabClick(ud.labRole);
    }
  }
}

function getBeakerTotalMl() {
  return beakerContents.acidMl + beakerContents.baseMl;
}

function getBeakerLiquidState(kind = 'acid') {
  const vol = kind === 'base' ? beakerContents.baseMl : beakerContents.acidMl;
  if (vol <= 0.01) return { label: '空', colorHex: 0xffffff, opacity: 0 };
  const name = kind === 'base' ? 'NaOH' : '塩酸';
  return { label: `${name} ${vol.toFixed(1)}mL`, colorHex: 0xffffff, opacity: 0.30 };
}

function syncBeakerVisuals() {
  const acidVol = beakerContents.acidMl;
  const baseVol = beakerContents.baseMl;
  const acidSt = getBeakerLiquidState('acid');
  const baseSt = getBeakerLiquidState('base');
  const u = titrationSetupGroup.userData;

  const holdingAcid = appState.heldVessel === 'beaker' && placedEquipment.beakerSize !== null;
  const holdingNaoh = appState.heldVessel === 'beaker_naoh' && placedEquipment.beakerNaoh;

  const syncLiqMesh = (groupObj, vol, st) => {
    if (!groupObj?.userData?.liqMesh) return;
    const liq = groupObj.userData.liqMesh;
    liq.visible = vol > 0.05;
    liq.scale.set(1, THREE.MathUtils.clamp(vol / 100, 0.2, 1.5), 1);
    liq.userData.bodyMat.color.setHex(st.colorHex);
    liq.userData.bodyMat.opacity = st.opacity;
  };

  const acidHere = !holdingAcid && placedEquipment.beakerSize !== null && appState.beakerLocation === 'mine';
  u.beakerGroup.visible = acidHere;
  if (acidHere) syncLiqMesh(u.beakerGroup, acidVol, acidSt);

  if (reagentBeakerMesh) {
    const acidReagent = !holdingAcid && placedEquipment.beakerSize !== null && appState.beakerLocation === 'reagent';
    reagentBeakerMesh.visible = acidReagent;
    if (acidReagent) syncLiqMesh(reagentBeakerMesh, acidVol, acidSt);
  }

  const naohHere = !holdingNaoh && placedEquipment.beakerNaoh && appState.naohBeakerLocation === 'mine';
  u.naohBeakerGroup.visible = naohHere;
  if (naohHere) syncLiqMesh(u.naohBeakerGroup, baseVol, baseSt);

  if (reagentNaohBeakerMesh) {
    const naohReagent = !holdingNaoh && placedEquipment.beakerNaoh && appState.naohBeakerLocation === 'reagent';
    reagentNaohBeakerMesh.visible = naohReagent;
    if (naohReagent) syncLiqMesh(reagentNaohBeakerMesh, baseVol, baseSt);
  }

  handBeaker.visible = holdingAcid || holdingNaoh;
  if (holdingAcid) syncHandBeakerLiquid(acidVol, 0, 'acid');
  else if (holdingNaoh) syncHandBeakerLiquid(0, baseVol, 'base');
  else syncHandBeakerLiquid(0, 0, null);

  const acidHint = acidVol > 0.05 && placedEquipment.pipette10 ? '・10mLホールピペットをドラッグして採取' : '';
  const acidLabel = placedEquipment.beakerSize
    ? `塩酸用ビーカー ${placedEquipment.beakerSize}mL（${acidSt.label}${acidHint}）`
    : '塩酸用ビーカー（空）';
  u.beakerGroup.traverse((obj) => {
    if (obj.isMesh && obj.userData.labRole === 'beaker') obj.userData.label = acidLabel;
  });

  const naohHint = baseVol > 0.05 && appState.funnelOnBurette ? '・ドラッグで傾けてビュレットへ注ぐ' : '';
  const naohLabel = `NaOH用ビーカー 100mL（${baseSt.label}${naohHint}）`;
  u.naohBeakerGroup.traverse((obj) => {
    if (obj.isMesh && obj.userData.labRole === 'beaker_naoh') obj.userData.label = naohLabel;
  });

  updateHeldHud();
  updateReagentUI();
  updateVesselActionBar();
  updateNextGuide();
}

function getFlaskLiquidStyle() {
  const ph = calcPH();
  if (titrationState.hasIndicator && ph !== null && ph >= 8.2) {
    const s = THREE.MathUtils.clamp((ph - 9.4) / 1.4, 0, 1);
    const col = new THREE.Color(0xfce7f3).lerp(new THREE.Color(0xdb2777), s);
    return { colorHex: col.getHex(), opacity: THREE.MathUtils.lerp(0.38, 0.78, s) };
  }
  if (titrationState.hasIndicator && titrationState.flashPinkTimer > 0) {
    const fade = THREE.MathUtils.clamp(
      titrationState.flashPinkTimer / Math.max(0.05, titrationState.flashPinkDuration),
      0,
      1
    );
    const ratio = calcNeutralizationRatio();
    const bulkTint = THREE.MathUtils.clamp((ratio - 0.85) * 2.2, 0, 0.35) * fade;
    const col = new THREE.Color(0xffffff).lerp(new THREE.Color(0xf472b6), bulkTint);
    return { colorHex: col.getHex(), opacity: 0.28 + bulkTint * 0.25 };
  }
  return { colorHex: 0xffffff, opacity: 0.28 };
}

function getFlaskLiquidWorldY() {
  const totalFlaskMl = titrationState.hclMl + titrationState.waterMl + titrationState.naohAddedMl;
  const liqScaleY = THREE.MathUtils.clamp(totalFlaskMl / 60, 0.25, 2.2);
  return 0.91 + 0.037 + 0.005 + 0.038 * liqScaleY;
}

function closeBuretteValve(immediate = false) {
  titrationState.valveTargetOpenness = 0;
  if (immediate) {
    titrationState.valveOpenness = 0;
  }
  appState.isDripping = false;
  updateBuretteScaleHud();
}

function triggerLocalPinkFlash(isContinuous = false) {
  if (!titrationState.hasIndicator) return;
  const ph = calcPH();
  if (ph !== null && ph >= 8.2) return;

  const ratio = calcNeutralizationRatio();
  let dur = 0;
  if (ratio >= 0.985) dur = 2.1;
  else if (ratio >= 0.95) dur = 1.25;
  else if (ratio >= 0.88) dur = 0.65;
  else if (ratio >= 0.70) dur = 0.28;
  else if (isContinuous) dur = 0.14;

  if (dur <= 0) return;
  if (!titrationState.stirrerOn) dur *= 2.4;

  titrationState.flashPinkDuration = Math.max(titrationState.flashPinkDuration, dur);
  titrationState.flashPinkTimer = Math.max(titrationState.flashPinkTimer, dur);
}

function applyNaohToFlask(ml, isContinuous = false) {
  if (ml <= 0) return;
  if (titrationState.stirrerOn && titrationState.hasStirBar) {
    stirrerUsedDuringTitration = true;
  }
  titrationState.naohAddedMl += ml;
  triggerLocalPinkFlash(isContinuous);
  syncTitrationSetupVisuals();
  updateNextGuide();
}

function checkFunnelBeforeDrip() {
  if (appState.funnelOnBurette) {
    draggingStopcock = false;
    stopcockDragged = false;
    exitDripView();
    showTeacherWarning('先に漏斗を外せ！');
    return false;
  }
  return true;
}

function releaseSingleBuretteDrop(volMl = ONE_DROP_ML) {
  if (!checkFunnelBeforeDrip()) return;
  if (titrationState.buretteNaohMl <= 0.001) {
    showNotice('ビュレット内のNaOHが空です。漏斗をセットして補充してください。');
    closeBuretteValve(true);
    return;
  }
  const actualMl = Math.min(volMl, titrationState.buretteNaohMl);
  titrationState.buretteNaohMl = Math.max(0, titrationState.buretteNaohMl - actualMl);
  titrationState.pendingDropProgress = 0;

  spawnBuretteDrop(getFlaskLiquidWorldY(), 1.0, () => {
    applyNaohToFlask(actualMl, false);
  });
  syncTitrationSetupVisuals();
}

function updateBuretteFlow(dt) {
  const u = titrationSetupGroup.userData;
  if (!u?.stopcockHandle) return;

  const followRate = 9.0;
  titrationState.valveOpenness = THREE.MathUtils.lerp(
    titrationState.valveOpenness,
    titrationState.valveTargetOpenness,
    Math.min(1, dt * followRate)
  );
  if (titrationState.valveTargetOpenness === 0 && titrationState.valveOpenness < 0.01) {
    titrationState.valveOpenness = 0;
  }

  u.stopcockHandle.rotation.x = (Math.PI / 2) * (1 - titrationState.valveOpenness);

  const open = titrationState.valveOpenness;
  if (open < 0.04 || titrationState.buretteNaohMl <= 0.001) {
    if (titrationState.buretteNaohMl <= 0.001 && (open >= 0.04 || titrationState.valveTargetOpenness >= 0.04)) {
      closeBuretteValve(true);
      showNotice('ビュレットのNaOHが空になりました。');
    }
    u.buretteStream.visible = false;
    u.buretteTipDrop.visible = titrationState.pendingDropProgress > 0.12 && titrationState.buretteNaohMl > 0.001;
    if (u.buretteTipDrop.visible) {
      const s = 0.24 + titrationState.pendingDropProgress * 0.86;
      u.buretteTipDrop.scale.set(s, s * 1.25, s);
    }
    if (appState.isBuretteZoom) updateBuretteScaleHud();
    return;
  }

  if (open < 0.62) {
    u.buretteStream.visible = false;
    const t = (open - 0.04) / 0.58;
    const dropsPerSec = THREE.MathUtils.lerp(0.25, 5.2, t * t);
    titrationState.pendingDropProgress += dropsPerSec * dt;

    if (titrationState.pendingDropProgress >= 1.0) {
      titrationState.pendingDropProgress -= 1.0;
      releaseSingleBuretteDrop(ONE_DROP_ML);
    }
    u.buretteTipDrop.visible = true;
    const s = 0.22 + titrationState.pendingDropProgress * 0.88;
    u.buretteTipDrop.scale.set(s, s * 1.25, s);
  } else {
    u.buretteTipDrop.visible = false;
    titrationState.pendingDropProgress = 0;
    const t = (open - 0.62) / 0.38;
    const flowRate = THREE.MathUtils.lerp(0.45, 2.4, t);
    const dVol = Math.min(titrationState.buretteNaohMl, flowRate * dt);
    titrationState.buretteNaohMl = Math.max(0, titrationState.buretteNaohMl - dVol);

    const tipWorldY = 0.91 + 0.155;
    const streamLen = Math.max(0.02, tipWorldY - getFlaskLiquidWorldY());
    u.buretteStream.visible = true;
    u.buretteStream.scale.set(0.75 + t * 0.6, streamLen, 0.75 + t * 0.6);

    applyNaohToFlask(dVol, true);
  }
  updateBuretteScaleHud();
}

function syncTitrationSetupVisuals() {
  const u = titrationSetupGroup.userData;
  const hasStirrer = placedEquipment.stirrer;
  const hasBurette = placedEquipment.burette;
  const hasFlask = placedEquipment.flaskSize !== null;
  const hasVolFlask = placedEquipment.volFlask100;
  const hasPipette10 = placedEquipment.pipette10;
  const hasPipette20 = placedEquipment.pipette20;
  const hasPp = placedEquipment.ppDropper;
  const hasFunnel = placedEquipment.pourFunnel;

  u.stirrerGroup.visible = hasStirrer;
  u.buretteGroup.visible = hasBurette;
  u.flaskGroup.visible = hasFlask;
  u.volFlaskGroup.visible = hasVolFlask;
  u.pipette10Group.visible = hasPipette10;
  u.pipette20Group.visible = hasPipette20;
  if (u.pipette10Plate) u.pipette10Plate.visible = hasPipette10;
  if (u.pipette20Plate) u.pipette20Plate.visible = hasPipette20;
  u.ppGroup.visible = hasPp;
  u.pourFunnelGroup.visible = hasFunnel;

  if (hasFunnel) {
    if (appState.funnelOnBurette && hasBurette) u.pourFunnelGroup.position.set(0, 0.65, 0.032);
    else u.pourFunnelGroup.position.set(0.14, 0, 0.13);
  }

  u.stirrerLed.material.color.setHex(titrationState.stirrerOn ? 0x22c55e : 0x64748b);
  u.stirBar.visible = titrationState.hasStirBar;

  const totalFlaskMl = titrationState.hclMl + titrationState.waterMl + titrationState.naohAddedMl;
  u.flaskLiq.visible = totalFlaskMl > 0.05;
  u.flaskSurfaceRing.visible = totalFlaskMl > 0.05;
  const liqScaleY = THREE.MathUtils.clamp(totalFlaskMl / 60, 0.25, 2.2);
  u.flaskLiq.scale.set(1, liqScaleY, 1);
  u.flaskSurfaceRing.position.y = 0.005 + 0.038 * liqScaleY;
  const liqStyle = getFlaskLiquidStyle();
  u.flaskLiqMat.color.setHex(liqStyle.colorHex);
  u.flaskLiqMat.opacity = liqStyle.opacity;
  u.flaskSurfaceRing.material.color.setHex(liqStyle.colorHex === 0xffffff ? 0xffffff : liqStyle.colorHex);

  if (u.flaskPinkSpot && u.flaskPinkSpotMat) {
    const ph = calcPH();
    const showSpot =
      totalFlaskMl > 0.05 &&
      titrationState.hasIndicator &&
      titrationState.flashPinkTimer > 0 &&
      (ph === null || ph < 8.2);
    u.flaskPinkSpot.visible = showSpot;
    if (showSpot) {
      const fade = THREE.MathUtils.clamp(
        titrationState.flashPinkTimer / Math.max(0.05, titrationState.flashPinkDuration),
        0,
        1
      );
      const ratio = calcNeutralizationRatio();
      const spread = THREE.MathUtils.lerp(0.45, 1.25, 1 - fade) * (0.7 + Math.max(0, ratio - 0.7) * 1.4);
      u.flaskPinkSpot.position.y = u.flaskSurfaceRing.position.y + 0.0008;
      u.flaskPinkSpot.scale.set(spread, spread, 1);
      u.flaskPinkSpotMat.opacity = fade * THREE.MathUtils.clamp(0.45 + Math.max(0, ratio - 0.7) * 1.5, 0.45, 0.88);
    }
  }

  const flaskLabel =
    totalFlaskMl > 0.05
      ? `マイヤーフラスコ（${totalFlaskMl.toFixed(1)}mL${titrationState.hasIndicator ? '・P-P済' : ''}）`
      : 'マイヤーフラスコ（空）';
  u.flaskBodyMesh.userData.label = flaskLabel;

  u.liqCol.visible = titrationState.buretteNaohMl > 0.05;
  u.liqCol.scale.y = Math.max(0.001, (titrationState.buretteNaohMl / BURETTE_MAX_ML) * 0.40);

  // 100mLメスフラスコのリアルな内壁フィット液面＆凹メニスカス更新
  const volFlaskTotal = dilutionState.flaskAcidMl + dilutionState.flaskWaterMl;
  const showVolLiq = volFlaskTotal > 0.05;
  u.volFlaskObj.liqMesh.visible = showVolLiq;
  u.volFlaskObj.meniscusCap.visible = showVolLiq;
  if (Math.abs(volFlaskTotal - u.volFlaskObj.lastRenderedMl) > 0.03) {
    u.volFlaskObj.lastRenderedMl = volFlaskTotal;
    if (showVolLiq) {
      u.volFlaskObj.liqMesh.geometry.dispose();
      u.volFlaskObj.liqMesh.geometry = createVolFlaskLiquidGeometry(volFlaskTotal);
      u.volFlaskObj.meniscusCap.geometry.dispose();
      u.volFlaskObj.meniscusCap.geometry = createVolFlaskMeniscusCapGeometry(volFlaskTotal);
    }
  }
  u.volFlaskObj.bodyMesh.userData.label =
    volFlaskTotal > 0.05
      ? `100mL メスフラスコ（${volFlaskTotal.toFixed(1)}mL${dilutionState.mixed ? '・混和済' : '・クリックで振り混ぜ'}）`
      : '100mL メスフラスコ（空・10mLピペットで塩酸を入れ、蒸留水をドラッグで注ぐ）';

  u.volFlaskGroup.position.x = 0.38 + (dilutionState.isSwirling ? Math.sin(clock.elapsedTime * 22) * 0.018 : 0);
  u.volFlaskGroup.rotation.z = dilutionState.isSwirling ? Math.sin(clock.elapsedTime * 22) * 0.14 : 0;

  const syncPipette = (group, baseRole, ml, maxMl, drawLabel, deliverLabel) => {
    const liq = group.userData.liq;
    const ring = group.userData.meniscusRing;
    const showLiq = ml > 0.05;
    const yTop = 0.02 + (ml / maxMl) * 0.25;
    if (liq) liq.visible = showLiq;
    if (ring) ring.visible = showLiq;
    if (!showLiq) {
      group.userData.lastRenderedMl = -1;
    } else if (Math.abs(ml - (group.userData.lastRenderedMl ?? -1)) > 0.02) {
      group.userData.lastRenderedMl = ml;
      if (liq) {
        liq.geometry.dispose();
        liq.geometry = createPipetteLiquidGeometry(maxMl, yTop);
      }
      if (ring) {
        const rTop = getPipetteInnerRadius(maxMl, yTop);
        ring.geometry.dispose();
        ring.geometry = new THREE.TorusGeometry(rTop, 0.0006, 8, 24);
        ring.position.y = yTop;
      }
    }
    const label = showLiq ? `${deliverLabel}（現在 ${ml.toFixed(2)} / ${maxMl}mL）` : drawLabel;
    group.traverse((obj) => {
      if (obj.isMesh && obj.userData.labRole === baseRole) {
        obj.userData.label = label;
      }
    });
  };
  syncPipette(
    u.pipette10Group,
    'pipette10',
    dilutionState.pipette10Ml,
    PIPETTE_10_ML,
    '10mL ホールピペット（クリックで操作開始）',
    '10mL ホールピペット（右へドラッグでメスフラスコへ運ぶ）'
  );
  syncPipette(
    u.pipette20Group,
    'pipette20',
    dilutionState.pipette20Ml,
    PIPETTE_20_ML,
    '20mL ホールピペット（クリックで操作開始）',
    '20mL ホールピペット（左へドラッグでマイヤーフラスコへ運ぶ）'
  );
  syncBeakerVisuals();
  updateBuretteScaleHud();
}

function isEquipInstalled(key) {
  return (
    (key === 'stirrer' && placedEquipment.stirrer) ||
    (key === 'stirbar' && placedEquipment.stirbar) ||
    (key === 'burette' && placedEquipment.burette) ||
    (key === 'volFlask100' && placedEquipment.volFlask100) ||
    (key === 'pipette10' && placedEquipment.pipette10) ||
    (key === 'pipette20' && placedEquipment.pipette20) ||
    (key === 'flask100' && placedEquipment.flaskSize === 100) ||
    (key === 'ppDropper' && placedEquipment.ppDropper) ||
    (key === 'pourFunnel' && placedEquipment.pourFunnel) ||
    (key === 'beaker100' && placedEquipment.beakerSize === 100) ||
    (key === 'beakerNaoh' && placedEquipment.beakerNaoh)
  );
}

function syncEquipmentPanelUI() {
  for (const el of ui.drawerItems) {
    const item = el.dataset.item;
    const equipKey = DRAWER_TO_EQUIP[item];
    if (!equipKey) continue;
    const installed = isEquipInstalled(equipKey);
    const selected = pendingEquipment.has(equipKey);
    el.classList.toggle('installed', installed);
    el.classList.toggle('selected', selected);
  }
  if (ui.installEquipmentBtn) {
    ui.installEquipmentBtn.disabled = pendingEquipment.size === 0;
  }
}

function seedPendingFromPlaced() {
  pendingEquipment.clear();
  if (placedEquipment.stirrer) pendingEquipment.add('stirrer');
  if (placedEquipment.stirbar) pendingEquipment.add('stirbar');
  if (placedEquipment.burette) pendingEquipment.add('burette');
  if (placedEquipment.volFlask100) pendingEquipment.add('volFlask100');
  if (placedEquipment.pipette10) pendingEquipment.add('pipette10');
  if (placedEquipment.pipette20) pendingEquipment.add('pipette20');
  if (placedEquipment.flaskSize === 100) pendingEquipment.add('flask100');
  if (placedEquipment.ppDropper) pendingEquipment.add('ppDropper');
  if (placedEquipment.pourFunnel) pendingEquipment.add('pourFunnel');
  if (placedEquipment.beakerSize === 100) pendingEquipment.add('beaker100');
  if (placedEquipment.beakerNaoh) pendingEquipment.add('beakerNaoh');
}

function applyPendingEquipment() {
  placedEquipment.stirrer = pendingEquipment.has('stirrer');
  placedEquipment.stirbar = pendingEquipment.has('stirbar');
  placedEquipment.burette = pendingEquipment.has('burette');
  placedEquipment.volFlask100 = pendingEquipment.has('volFlask100');
  placedEquipment.pipette10 = pendingEquipment.has('pipette10');
  placedEquipment.pipette20 = pendingEquipment.has('pipette20');
  placedEquipment.ppDropper = pendingEquipment.has('ppDropper');
  placedEquipment.pourFunnel = pendingEquipment.has('pourFunnel');
  placedEquipment.flaskSize = pendingEquipment.has('flask100') ? 100 : null;

  const nextBeakerSize = pendingEquipment.has('beaker100') ? 100 : null;
  if (nextBeakerSize !== placedEquipment.beakerSize) {
    placedEquipment.beakerSize = nextBeakerSize;
    if (nextBeakerSize !== null) {
      appState.beakerLocation = 'mine';
      if (appState.heldVessel === 'beaker') appState.heldVessel = null;
    } else {
      if (appState.heldVessel === 'beaker') appState.heldVessel = null;
      beakerContents.acidMl = 0;
    }
  }
  const nextNaohBeaker = pendingEquipment.has('beakerNaoh');
  if (nextNaohBeaker !== placedEquipment.beakerNaoh) {
    placedEquipment.beakerNaoh = nextNaohBeaker;
    if (nextNaohBeaker) {
      appState.naohBeakerLocation = 'mine';
      if (appState.heldVessel === 'beaker_naoh') appState.heldVessel = null;
    } else {
      if (appState.heldVessel === 'beaker_naoh') appState.heldVessel = null;
      beakerContents.baseMl = 0;
    }
  }
  if (placedEquipment.stirbar) titrationState.hasStirBar = true;
  syncEquipmentPanelUI();
  syncTitrationSetupVisuals();
  labSound.playGlassClink('heavy');
}

function startTeacherEvaluation() {
  if (isExperimentEnded) return;
  isExperimentEnded = true;
  setHoodUpperVisible('mine', true);
  setHoodUpperVisible('reagent', true);
  if (ui.confirmCallModal) ui.confirmCallModal.style.display = 'none';
  closeBuretteValve(true);
  endPourDrag();
  pipetteSession.active = false;
  pipetteSession.stage = 'idle';
  pipetteSession.dragging = false;
  pipetteSession.dragMode = null;
  pipetteSession.valveAction = null;
  appState.isBuretteZoom = false;
  appState.isScaleHudVisible = false;
  isVolMeniscusView = false;
  appState.isMeniscusView = false;
  teacherCutscene.active = false;
  const warnModal = byId('colleagueWarning');
  if (warnModal) warnModal.style.display = 'none';
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }

  // 操作UIをすべて隠す
  if (ui.equipmentPanel) ui.equipmentPanel.style.display = 'none';
  if (ui.drawerPanel) ui.drawerPanel.style.display = 'none';
  if (ui.reagentPanel) ui.reagentPanel.style.display = 'none';
  if (ui.vesselActionBar) ui.vesselActionBar.style.display = 'none';
  if (ui.buretteScaleHud) ui.buretteScaleHud.style.display = 'none';
  if (ui.crosshair) ui.crosshair.style.display = 'none';
  if (ui.hoverLabel) ui.hoverLabel.style.display = 'none';
  if (ui.modeBanner) ui.modeBanner.style.display = 'none';

  evalCutscene.active = true;
  evalCutscene.done = false;
  evalCutscene.elapsed = 0;
  evalCutscene.stepTimer = 0.06;
  evalCutscene.startPos.set(myHoodPos.x + 1.05, 0, myHoodPos.z + 1.75);
  evalCutscene.inspectPos.set(myHoodPos.x + 0.56, 0, myHoodPos.z + 0.96);
  evalCutscene.camPos.set(myHoodPos.x - 0.14, 1.50, myHoodPos.z + 1.38);

  const tRig = teacher.userData.personRig;
  teacher.userData.flee.active = false;
  teacher.userData.flee.exited = false;
  teacher.visible = true;
  if (teacher.userData.collider) teacher.userData.collider.disabled = false;
  if (tRig) {
    tRig.elbowPivots[0].rotation.x = 0;
    tRig.elbowPivots[1].rotation.x = 0;
    if (tRig.screamSprite) tRig.screamSprite.visible = false;
  }

  teacher.position.copy(evalCutscene.startPos);
  teacher.rotation.y = Math.atan2(
    evalCutscene.inspectPos.x - evalCutscene.startPos.x,
    evalCutscene.inspectPos.z - evalCutscene.startPos.z
  );
  showMessage('先生が確認に来ています…', 2.2);
}

function updateEvalCutscene(dt, elapsed) {
  if (!evalCutscene.active) return false;
  evalCutscene.elapsed += dt;
  const t = evalCutscene.elapsed;
  const rig = teacher.userData.personRig;
  const rightFinger = rig.elbowPivots[1]?.userData?.pointFinger;
  if (rightFinger) rightFinger.visible = false;

  camera.position.lerp(evalCutscene.camPos, Math.min(1, dt * 8));

  const flaskFocus = new THREE.Vector3(myHoodPos.x + 0.18, 1.16, myHoodPos.z + 0.18);
  const teacherFace = new THREE.Vector3(teacher.position.x, 1.46, teacher.position.z);

  if (t < 0.95) {
    // 1) 先生がドラフト横まで歩いてくる
    evalCutscene.stepTimer -= dt;
    if (evalCutscene.stepTimer <= 0) {
      labSound.playTeacherStep();
      evalCutscene.stepTimer = 0.27;
    }
    const p = Math.min(1, t / 0.95);
    const ease = p * p * (3 - 2 * p);
    teacher.position.lerpVectors(evalCutscene.startPos, evalCutscene.inspectPos, ease);
    const swing = Math.sin(elapsed * 8.0) * 0.38 * (1 - p * 0.4);
    rig.legPivots[0].rotation.x = swing;
    rig.legPivots[1].rotation.x = -swing;
    rig.armPivots[0].rotation.x = -swing * 0.6;
    rig.armPivots[1].rotation.x = swing * 0.6;
    rig.head.rotation.x = 0;

    const lookPt = flaskFocus.clone().lerp(teacherFace, 0.55);
    camera.lookAt(lookPt);
  } else if (t < 1.95) {
    // 2) フラスコとビュレットをじっと覗き込む
    teacher.position.copy(evalCutscene.inspectPos);
    const toFlaskYaw = Math.atan2(
      myHoodPos.x - teacher.position.x,
      myHoodPos.z + 0.08 - teacher.position.z
    );
    let dy = toFlaskYaw - teacher.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    teacher.rotation.y += dy * Math.min(1, dt * 10);

    rig.legPivots[0].rotation.x *= 0.8;
    rig.legPivots[1].rotation.x *= 0.8;
    rig.armPivots[0].rotation.x = THREE.MathUtils.lerp(rig.armPivots[0].rotation.x, 0.12, Math.min(1, dt * 8));
    rig.armPivots[1].rotation.x = THREE.MathUtils.lerp(rig.armPivots[1].rotation.x, 0.12, Math.min(1, dt * 8));
    rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, 0.28, Math.min(1, dt * 8));

    const lookPt = flaskFocus.clone().lerp(teacherFace, 0.42);
    camera.lookAt(lookPt);
  } else {
    // 3) こちらに向き直って講評を出す
    const toPlayerYaw = Math.atan2(
      camera.position.x - teacher.position.x,
      camera.position.z - teacher.position.z
    );
    let dy = toPlayerYaw - teacher.rotation.y;
    while (dy > Math.PI) dy -= Math.PI * 2;
    while (dy < -Math.PI) dy += Math.PI * 2;
    teacher.rotation.y += dy * Math.min(1, dt * 10);
    rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, 0, Math.min(1, dt * 10));
    camera.lookAt(teacherFace);

    if (t >= 2.35 && !evalCutscene.done) {
      evalCutscene.done = true;
      openScoreModal();
    }
  }
  return true;
}

function wrapCanvasLines(ctx, text, maxWidth) {
  const lines = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const ch of para) {
      if (ctx.measureText(line + ch).width > maxWidth && line) {
        lines.push(line);
        line = ch;
      } else {
        line += ch;
      }
    }
    if (line) lines.push(line);
  }
  return lines;
}

function prepareReportImage(data) {
  lastReportFile = null;
  const W = 1080;
  const padX = 72;
  const innerW = W - padX * 2;
  const sans = '"Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
  const serif = '"Hiragino Mincho ProN", "Yu Mincho", serif';

  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d');
  mctx.font = `700 30px ${sans}`;
  const commentLines = wrapCanvasLines(mctx, data.comment, innerW - 64);
  mctx.font = `600 26px ${sans}`;
  const rowWrapped = data.rows.map((r) => ({
    bad: r.bad,
    lines: wrapCanvasLines(mctx, r.text, innerW - 24)
  }));

  const commentBoxH = 66 + commentLines.length * 42 + 24;
  const rowsTotalH = rowWrapped.reduce((sum, r) => sum + r.lines.length * 36 + 26, 0);
  const H = 225 + commentBoxH + 110 + rowsTotalH + 90;

  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');

  // 用紙背景と外枠
  ctx.fillStyle = '#fffdf7';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, W - 36, H - 36);

  // ヘッダー
  ctx.fillStyle = '#64748b';
  ctx.font = `700 24px ${sans}`;
  ctx.fillText(data.subTitle, padX, 86);

  ctx.fillStyle = '#0f172a';
  ctx.font = `900 48px ${serif}`;
  ctx.fillText(data.title, padX, 148);

  // 判子スタンプ
  const stampColors = {
    '': '#dc2626',
    'grade-good': '#ea580c',
    'grade-pass': '#0369a1',
    'grade-fail': '#991b1b'
  };
  const stampColor = stampColors[data.gradeClass] || '#dc2626';
  const sx = W - padX - 78;
  const sy = 112;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.rotate(-10 * (Math.PI / 180));
  ctx.strokeStyle = stampColor;
  ctx.fillStyle = stampColor;
  ctx.lineWidth = 7;
  if (data.gradeClass === 'grade-fail') {
    ctx.fillStyle = 'rgba(220, 38, 38, 0.06)';
    ctx.fillRect(-76, -46, 152, 92);
    ctx.strokeRect(-76, -46, 152, 92);
    ctx.fillStyle = stampColor;
    ctx.font = `900 38px ${serif}`;
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, 62, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 54, 0, Math.PI * 2);
    ctx.stroke();
    ctx.font = `900 58px ${serif}`;
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(data.gradeLabel, 0, 4);
  ctx.restore();

  // ヘッダー下線
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(padX, 192);
  ctx.lineTo(W - padX, 192);
  ctx.stroke();

  // 先生／警察官コメント枠
  let y = 225;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillRect(padX, y, innerW, commentBoxH);
  ctx.fillStyle = '#1e293b';
  ctx.fillRect(padX, y, 10, commentBoxH);

  ctx.fillStyle = '#475569';
  ctx.font = `700 24px ${sans}`;
  ctx.fillText(data.speaker, padX + 34, y + 40);

  ctx.fillStyle = '#0f172a';
  ctx.font = `700 30px ${sans}`;
  commentLines.forEach((line, i) => {
    ctx.fillText(line, padX + 34, y + 86 + i * 42);
  });

  // 総合評価行
  y += commentBoxH + 62;
  ctx.fillStyle = '#475569';
  ctx.font = `700 30px ${sans}`;
  ctx.fillText('総合評価', padX, y);

  ctx.save();
  ctx.fillStyle = '#dc2626';
  ctx.font = `900 62px ${serif}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${data.score} / 100 点`, W - padX, y + 4);
  ctx.restore();

  y += 28;
  ctx.save();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(padX, y);
  ctx.lineTo(W - padX, y);
  ctx.stroke();
  ctx.restore();

  // 内訳リスト
  y += 42;
  ctx.font = `600 26px ${sans}`;
  for (const r of rowWrapped) {
    ctx.fillStyle = r.bad ? '#b91c1c' : '#1e293b';
    r.lines.forEach((line, idx) => {
      ctx.fillText(line, padX + 12, y + idx * 36);
    });
    y += r.lines.length * 36 + 12;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(W - padX, y);
    ctx.stroke();
    y += 14;
  }

  // フッター表記
  ctx.save();
  ctx.fillStyle = '#94a3b8';
  ctx.font = `700 22px ${sans}`;
  ctx.textAlign = 'right';
  ctx.fillText('3D化学実験室シミュレーター', W - padX, H - 42);
  ctx.restore();

  c.toBlob((blob) => {
    if (blob) {
      lastReportFile = new File([blob], data.filename || 'chemlabo-result.png', { type: 'image/png' });
    }
  }, 'image/png');
}

function openScoreModal() {
  if (!ui.scoreModal) return;
  closeBuretteValve(true);
  const ph = calcPH();
  const actualEqMl = calcActualEquivalenceMl();
  const idealEqMl = 20.0;
  const addedMl = titrationState.naohAddedMl;
  const volFlaskTotal = dilutionState.flaskAcidMl + dilutionState.flaskWaterMl;

  // 1) 希釈・採取精度（30点満点）
  let dilErrPct = 0;
  let dilutionScore = 0;
  let dilutionComment = '未調製（0 / 30点）';
  if (actualEqMl !== null) {
    const dilDiffMl = actualEqMl - idealEqMl;
    dilErrPct = (Math.abs(dilDiffMl) / idealEqMl) * 100;
    if (dilErrPct <= 1.0) {
      dilutionScore = 30;
      dilutionComment = `★ 正確（真の当量点 ${actualEqMl.toFixed(2)} mL / 誤差 ${dilErrPct.toFixed(1)}%・30 / 30点）`;
    } else {
      dilutionScore = Math.max(10, Math.round(30 - (dilErrPct - 1.0) * 3));
      dilutionComment = `希釈ズレあり（真の当量点 ${actualEqMl.toFixed(2)} mL / 誤差 ${dilErrPct.toFixed(1)}%・${dilutionScore} / 30点）`;
    }
  } else if (dilutionState.flaskAcidMl > 0.05) {
    dilutionScore = dilutionState.mixed && volFlaskTotal >= VOL_FLASK_TARGET_ML - 1.0 ? 10 : 5;
    dilutionComment = `マイヤーへ未移送（希釈途中・${dilutionScore} / 30点）`;
  }

  // 2) 指示薬（P-P）（15点満点）
  let indicatorScore = 0;
  let indicatorComment = '未添加（0 / 15点）';
  if (titrationState.hasIndicator) {
    if (ppDropCount >= 4) {
      indicatorScore = 10;
      indicatorComment = `入れすぎ（${ppDropCount}滴・10 / 15点）`;
    } else {
      indicatorScore = 15;
      indicatorComment = '★ 適正（2〜3滴・15 / 15点）';
    }
  }

  // 3) 攪拌（スターラー）（10点満点）
  const stirrerScore = stirrerUsedDuringTitration ? 10 : 0;
  const stirrerComment = stirrerUsedDuringTitration
    ? '★ 滴定中に攪拌（10 / 10点）'
    : '未使用（0 / 10点）';

  // 4) 滴定精度（45点満点）
  let diffMl = null;
  let titrationScore = 0;
  let titrationComment = '未実施（0 / 45点）';
  if (actualEqMl !== null && addedMl > 0.01) {
    diffMl = addedMl - actualEqMl;
    if (diffMl < -0.05) {
      titrationScore = 10;
      titrationComment = `終点未到達（あと ${Math.abs(diffMl).toFixed(2)} mL 不足・10 / 45点）`;
    } else if (ph === null || ph < 8.2) {
      titrationScore = 30;
      titrationComment = `終点直前で停止（まだ無色のまま ${diffMl.toFixed(3)} mL・30 / 45点）`;
    } else if (diffMl <= 0.06) {
      titrationScore = 45;
      titrationComment = `★ 完璧な終点（+${diffMl.toFixed(3)} mL・45 / 45点）`;
    } else if (diffMl <= 0.20) {
      titrationScore = 38;
      titrationComment = `わずかに超過（+${diffMl.toFixed(2)} mL・38 / 45点）`;
    } else {
      titrationScore = Math.max(5, Math.round(35 - diffMl * 20));
      titrationComment = `オーバーラン（+${diffMl.toFixed(2)} mL・${titrationScore} / 45点）`;
    }
  }

  // 5) 減点項目
  const funnelPenalty = appState.funnelOnBurette ? 5 : 0;
  const safetyPenaltyPts = titrationState.safetyPenalty * 5;
  const dummyPenaltyPts = titrationState.dummyClicks * 3;
  const spillPenaltyPts =
    titrationState.spillStudentCount * 25 + titrationState.spillTeacherCount * 50;
  const totalPenalty = funnelPenalty + safetyPenaltyPts + dummyPenaltyPts + spillPenaltyPts;

  const rawScore = dilutionScore + indicatorScore + stirrerScore + titrationScore;
  const score = Math.max(0, Math.min(100, rawScore - totalPenalty));

  // 厳しめ先生の講評を選択
  let comment = '';
  if (titrationState.spillTeacherCount > 0) {
    comment = '「……洗い流してきたぞ。先生に薬品を浴びせるやつがあるか！即・再実験だ！」';
  } else if (titrationState.spillStudentCount > 0) {
    comment = '「他の学生に薬品を浴びせたな。実験以前に安全管理が最悪だ。再実験！」';
  } else if (rawScore === 0) {
    comment = '「何もしていないのに点が出ると思うな。0点だ。」';
  } else if (actualEqMl === null || addedMl <= 0.01) {
    comment = '「まだ終わっていないだろう。最後までやり切ってから呼べ。」';
  } else if (!titrationState.hasIndicator) {
    comment = '「フェノールフタレインを入れ忘れている。色も見ずに何を滴定したんだ。」';
  } else if (ph === null || ph < 8.2) {
    comment = '「まだ無色だ。終点を見極める前に呼ぶな。」';
  } else if (diffMl > 0.20) {
    comment = '「真っ赤じゃないか。コックの扱いが雑すぎる。再実験だ。」';
  } else if (titrationState.safetyPenalty >= 2) {
    comment = '「結果以前に基本操作がなっていない。安全意識を改めろ。」';
  } else if (dilErrPct > 3.0) {
    comment = '「止め方は悪くないが、そもそも希釈がズレている。標線合わせを甘く見るな。」';
  } else if (diffMl > 0.06) {
    comment = '「少し入れすぎたな。終点手前は1滴ずつ慎重にやれ。」';
  } else if (funnelPenalty > 0) {
    comment = '「ビュレットに漏斗を刺したままだぞ。最後まで気を抜くな。」';
  } else if (stirrerScore === 0) {
    comment = '「スターラーも回さずに滴定するな。均一に混ざらんだろう。」';
  } else if (ppDropCount >= 4) {
    comment = '「指示薬を入れすぎだ。2〜3滴で十分と言ったはずだ。」';
  } else if (score >= 95) {
    comment = '「……悪くない。きれいな淡いピンクだ。今回は合格にしておこう。」';
  } else if (score >= 80) {
    comment = '「まあ合格圏内だ。だが細部の精度はまだ詰められる。」';
  } else {
    comment = '「精度が甘い。最初からやり直してこい。」';
  }

  const reportTitleEl = document.querySelector('#scoreModal .reportTitle');
  const speakerEl = document.querySelector('#scoreModal .teacherSpeaker');
  if (reportTitleEl) reportTitleEl.textContent = '中和滴定 採点結果';
  if (speakerEl) speakerEl.textContent = '先生';

  if (ui.teacherEvalComment) ui.teacherEvalComment.textContent = comment;

  const gradeLabel = score >= 95 ? '優' : score >= 80 ? '良' : score >= 60 ? '可' : '再実験';
  const gradeClass = score >= 95 ? '' : score >= 80 ? 'grade-good' : score >= 60 ? 'grade-pass' : 'grade-fail';

  if (ui.scoreStamp) {
    ui.scoreStamp.className = gradeClass ? `gradeStamp ${gradeClass}` : 'gradeStamp';
    ui.scoreStamp.textContent = gradeLabel;
  }

  if (ui.scoreTotalText) ui.scoreTotalText.textContent = `${score} / 100 点`;
  const rows = [
    { text: `希釈・採取精度：${dilutionComment}`, bad: dilutionScore < 30 },
    { text: `指示薬（P-P）：${indicatorComment}`, bad: indicatorScore < 15 },
    { text: `攪拌（スターラー）：${stirrerComment}`, bad: stirrerScore < 10 },
    { text: `滴定結果：${titrationComment}`, bad: titrationScore < 45 },
    { text: `NaOH滴下量：${addedMl.toFixed(2)} mL / 最終pH：${ph === null ? '-' : ph.toFixed(2)}`, bad: false },
    { text: `安全注意：${titrationState.safetyPenalty}回（-${safetyPenaltyPts}点）`, bad: safetyPenaltyPts > 0 },
    { text: `不要器具クリック：${titrationState.dummyClicks}回（-${dummyPenaltyPts}点）`, bad: dummyPenaltyPts > 0 }
  ];
  if (funnelPenalty > 0) {
    rows.push({ text: '漏斗つけっぱなし：終了時に未取り外し（-5点）', bad: true });
  }
  if (spillPenaltyPts > 0) {
    const totalPeople = titrationState.spillStudentCount + titrationState.spillTeacherCount;
    rows.push({
      text: `薬品飛散（人に浴びせた）：${totalPeople}人（-${spillPenaltyPts}点）`,
      bad: true
    });
  }
  if (ui.scoreBreakdownList) {
    ui.scoreBreakdownList.innerHTML = rows
      .map((r) => `<li class="${r.bad ? 'is-penalty' : ''}">${r.text}</li>`)
      .join('');
  }

  lastShareText = `【3D化学実験室シミュレーター】\n中和滴定：${score} / 100点（評価：${gradeLabel}）\n先生${comment}\n#3D化学実験室シミュレーター`;
  prepareReportImage({
    subTitle: '有機・基礎化学実験 評価シート',
    title: '中和滴定 採点結果',
    speaker: '先生',
    comment,
    score,
    gradeLabel,
    gradeClass,
    rows,
    filename: 'chemlabo-report.png'
  });

  ui.scoreModal.style.display = 'flex';
  labSound.playStamp(score >= 60);
}

function pickPoliceSurroundSpots(px, pz) {
  const toDoor = Math.atan2(EXIT_DOOR_POS.x - px, EXIT_DOOR_POS.z - pz);
  const candidateAngles = [
    toDoor,
    toDoor - 0.62,
    toDoor + 0.62,
    toDoor - 1.25,
    toDoor + 1.25,
    toDoor + Math.PI,
    toDoor - 2.2,
    toDoor + 2.2
  ];
  const dists = [1.45, 1.15, 0.92];
  const chosen = [];

  for (const angle of candidateAngles) {
    if (chosen.length >= 3) break;
    for (const d of dists) {
      const tx = px + Math.sin(angle) * d;
      const tz = pz + Math.cos(angle) * d;
      const tooClose = chosen.some((p) => Math.hypot(p.x - tx, p.z - tz) < 0.72);
      if (!isBlockedByRoom(tx, tz) && !tooClose) {
        chosen.push(new THREE.Vector3(tx, 0, tz));
        break;
      }
    }
  }
  while (chosen.length < 3) {
    chosen.push(new THREE.Vector3(px + (chosen.length - 1) * 0.65, 0, pz + 1.0));
  }
  return chosen;
}

function openArrestModal() {
  if (!ui.scoreModal) return;
  labSound.setSiren(0);
  const reportTitleEl = document.querySelector('#scoreModal .reportTitle');
  const speakerEl = document.querySelector('#scoreModal .teacherSpeaker');
  if (reportTitleEl) reportTitleEl.textContent = '現行犯逮捕 調書';
  if (speakerEl) speakerEl.textContent = '警察官';

  const arrestComment = `「実験室の全員（生徒${students.length}名・教員1名）に劇物を浴びせた容疑で現行犯逮捕する！署まで来てもらおうか！」`;
  if (ui.teacherEvalComment) ui.teacherEvalComment.textContent = arrestComment;
  if (ui.scoreStamp) {
    ui.scoreStamp.className = 'gradeStamp grade-fail';
    ui.scoreStamp.textContent = '逮捕';
  }
  if (ui.scoreTotalText) ui.scoreTotalText.textContent = '0 / 100 点';
  const totalVictims = titrationState.spillStudentCount + titrationState.spillTeacherCount;
  const rows = [
    { text: `罪状：劇物飛散（被害者 ${totalVictims}名・全員逃走）`, bad: true },
    { text: `生徒への飛散：${titrationState.spillStudentCount}名（全員）`, bad: true },
    { text: `先生への飛散：${titrationState.spillTeacherCount}名`, bad: true },
    { text: '処分：現行犯逮捕・単位剥奪・実験室永久出禁', bad: true }
  ];
  if (ui.scoreBreakdownList) {
    ui.scoreBreakdownList.innerHTML = rows
      .map((r) => `<li class="is-penalty">${r.text}</li>`)
      .join('');
  }

  lastShareText = `【3D化学実験室シミュレーター】\n評価：逮捕（0 / 100点）\n実験室の全員に劇物を浴びせて現行犯逮捕されました🚨\n#3D化学実験室シミュレーター`;
  prepareReportImage({
    subTitle: '有機・基礎化学実験 事案調書',
    title: '現行犯逮捕 調書',
    speaker: '警察官',
    comment: arrestComment,
    score: 0,
    gradeLabel: '逮捕',
    gradeClass: 'grade-fail',
    rows,
    filename: 'chemlabo-arrest.png'
  });

  ui.scoreModal.style.display = 'flex';
  labSound.playStamp(false);
}

function startArrestCutscene() {
  if (isExperimentEnded || arrestCutscene.active) return;
  isExperimentEnded = true;
  setHoodUpperVisible('mine', true);
  setHoodUpperVisible('reagent', true);
  if (ui.confirmCallModal) ui.confirmCallModal.style.display = 'none';
  closeBuretteValve(true);
  endPourDrag();
  pipetteSession.active = false;
  pipetteSession.stage = 'idle';
  pipetteSession.dragging = false;
  pipetteSession.dragMode = null;
  pipetteSession.valveAction = null;
  appState.isBuretteZoom = false;
  appState.isScaleHudVisible = false;
  isVolMeniscusView = false;
  appState.isMeniscusView = false;
  teacherCutscene.active = false;
  const warnModal = byId('colleagueWarning');
  if (warnModal) warnModal.style.display = 'none';
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }

  if (ui.equipmentPanel) ui.equipmentPanel.style.display = 'none';
  if (ui.drawerPanel) ui.drawerPanel.style.display = 'none';
  if (ui.reagentPanel) ui.reagentPanel.style.display = 'none';
  if (ui.vesselActionBar) ui.vesselActionBar.style.display = 'none';
  if (ui.buretteScaleHud) ui.buretteScaleHud.style.display = 'none';
  if (ui.crosshair) ui.crosshair.style.display = 'none';
  if (ui.hoverLabel) ui.hoverLabel.style.display = 'none';
  if (ui.modeBanner) ui.modeBanner.style.display = 'none';

  // ドラフト操作中なら一歩引いた立ち位置に戻す
  if (appState.activeMode === 'titration' || appState.activeMode === 'drawer') {
    arrestCutscene.standPos.set(myHoodPos.x, 1.52, myHoodPos.z + 1.25);
  } else if (appState.activeMode === 'reagent') {
    arrestCutscene.standPos.set(reagentHoodPos.x, 1.52, reagentHoodPos.z + 1.25);
  } else {
    arrestCutscene.standPos.set(camera.position.x, 1.52, camera.position.z);
  }

  const spots = pickPoliceSurroundSpots(arrestCutscene.standPos.x, arrestCutscene.standPos.z);
  const lines = ['現行犯逮捕だ！', '動くな！', '確保！！'];
  policeOfficers.forEach((po, idx) => {
    po.group.position.set(EXIT_DOOR_POS.x + (idx - 1) * 0.16, 0, -roomD / 2 - 1.2 - idx * 0.35);
    po.group.rotation.set(0, 0, 0);
    po.group.visible = false;
    po.route = buildPoliceRoute(spots[idx].x, spots[idx].z);
    po.routeIndex = 0;
    po.delay = idx * 0.24;
    po.arrived = false;
    setPersonScreamText(po, lines[idx]);
    if (po.screamSprite) po.screamSprite.visible = false;
    if (po.elbowPivots[1]?.userData?.pointFinger) po.elbowPivots[1].userData.pointFinger.visible = false;
  });

  arrestCutscene.active = true;
  arrestCutscene.phase = 'silence';
  arrestCutscene.elapsed = 0;
  arrestCutscene.phaseTimer = 0;
  arrestCutscene.stepTimer = 0.08;
  arrestCutscene.cuffsPlayed = false;

  showMessage('……実験室から誰もいなくなった。', 1.6);
}

function checkAllEvacuatedTrigger() {
  if (isExperimentEnded || arrestCutscene.active || evalCutscene.active || teacherCutscene.active) return;
  if (!teacher.userData.flee?.exited) return;
  if (students.length === 0) return;
  if (students.every((st) => st.flee?.exited)) {
    startArrestCutscene();
  }
}

function updateArrestCutscene(dt, elapsed) {
  if (!arrestCutscene.active) return false;
  arrestCutscene.elapsed += dt;
  arrestCutscene.phaseTimer += dt;

  camera.position.lerp(arrestCutscene.standPos, Math.min(1, dt * 8));

  const smoothLookAt = (targetX, targetY, targetZ, rate = 6.5) => {
    const dx = targetX - camera.position.x;
    const dz = targetZ - camera.position.z;
    const dist = Math.max(0.1, Math.hypot(dx, dz));
    const targetYaw = Math.atan2(-dx, -dz);
    const targetPitch = Math.atan2(targetY - camera.position.y, dist);
    let diffYaw = targetYaw - yaw;
    while (diffYaw > Math.PI) diffYaw -= Math.PI * 2;
    while (diffYaw < -Math.PI) diffYaw += Math.PI * 2;
    yaw += diffYaw * Math.min(1, dt * rate);
    pitch = THREE.MathUtils.lerp(pitch, targetPitch, Math.min(1, dt * rate));
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
  };

  if (arrestCutscene.phase === 'silence') {
    if (arrestCutscene.phaseTimer > 0.65) {
      const sirenVol = Math.min(1, (arrestCutscene.phaseTimer - 0.65) / 1.1);
      labSound.setSiren(sirenVol);
      updatePoliceLights(true, elapsed);
    }
    smoothLookAt(EXIT_DOOR_POS.x, 1.35, EXIT_DOOR_POS.z, 3.2);

    if (arrestCutscene.phaseTimer >= 1.55) {
      arrestCutscene.phase = 'rush';
      arrestCutscene.phaseTimer = 0;
      triggerExitDoorOpen(3.2);
      showMessage('🚨 警察官3人が駆けつけた！！', 2.8);
    }
    return true;
  }

  if (arrestCutscene.phase === 'rush') {
    labSound.setSiren(1.0);
    updatePoliceLights(true, elapsed);

    arrestCutscene.stepTimer -= dt;
    if (arrestCutscene.stepTimer <= 0) {
      labSound.playTeacherStep();
      arrestCutscene.stepTimer = 0.14;
    }

    let allArrived = true;
    for (const po of policeOfficers) {
      if (po.delay > 0) {
        po.delay -= dt;
        allArrived = false;
        continue;
      }
      po.group.visible = true;
      if (po.arrived) {
        const toP = Math.atan2(
          arrestCutscene.standPos.x - po.group.position.x,
          arrestCutscene.standPos.z - po.group.position.z
        );
        po.group.rotation.y = THREE.MathUtils.lerp(po.group.rotation.y, toP, Math.min(1, dt * 10));
        po.group.position.y = 0;
        po.legPivots[0].rotation.x *= 0.75;
        po.legPivots[1].rotation.x *= 0.75;
        continue;
      }

      const target = po.route[po.routeIndex];
      if (!target) {
        po.arrived = true;
        continue;
      }
      const dx = target.x - po.group.position.x;
      const dz = target.z - po.group.position.z;
      const dist = Math.hypot(dx, dz);
      const speed = 4.6;
      if (dist < 0.22) {
        po.routeIndex += 1;
        if (po.routeIndex >= po.route.length) {
          po.arrived = true;
        }
      } else {
        po.group.position.x += (dx / dist) * speed * dt;
        po.group.position.z += (dz / dist) * speed * dt;
        po.group.rotation.y = Math.atan2(dx, dz);
      }

      po.group.position.y = Math.abs(Math.sin(elapsed * 12)) * 0.05;
      const swing = Math.sin(elapsed * 18) * 0.72;
      po.legPivots[0].rotation.x = swing;
      po.legPivots[1].rotation.x = -swing;
      po.armPivots[0].rotation.x = -swing * 0.75;
      po.armPivots[1].rotation.x = swing * 0.75;
      allArrived = false;
    }

    const leader = policeOfficers[0];
    if (leader.group.visible) {
      smoothLookAt(leader.group.position.x, 1.45, leader.group.position.z, 7.5);
    } else {
      smoothLookAt(EXIT_DOOR_POS.x, 1.35, EXIT_DOOR_POS.z, 5.0);
    }

    if (allArrived || arrestCutscene.phaseTimer >= 6.5) {
      arrestCutscene.phase = 'surround';
      arrestCutscene.phaseTimer = 0;
      labSound.playWarning();
      policeOfficers.forEach((po) => {
        po.group.visible = true;
        po.group.position.y = 0;
        if (po.screamSprite) po.screamSprite.visible = true;
      });
      showMessage('警察官「現行犯逮捕だ！！動くな！！」', 2.4);
    }
    return true;
  }

  if (arrestCutscene.phase === 'surround') {
    labSound.setSiren(0.65);
    updatePoliceLights(true, elapsed);

    policeOfficers.forEach((po, idx) => {
      const toP = Math.atan2(
        arrestCutscene.standPos.x - po.group.position.x,
        arrestCutscene.standPos.z - po.group.position.z
      );
      let dy = toP - po.group.rotation.y;
      while (dy > Math.PI) dy -= Math.PI * 2;
      while (dy < -Math.PI) dy += Math.PI * 2;
      po.group.rotation.y += dy * Math.min(1, dt * 12);

      po.legPivots[0].rotation.x *= 0.75;
      po.legPivots[1].rotation.x *= 0.75;
      po.armPivots[0].rotation.x = THREE.MathUtils.lerp(po.armPivots[0].rotation.x, 0.12, Math.min(1, dt * 10));
      const targetArm = idx === 0 ? -1.46 + Math.sin(elapsed * 14) * 0.06 : -1.25;
      po.armPivots[1].rotation.x = THREE.MathUtils.lerp(po.armPivots[1].rotation.x, targetArm, Math.min(1, dt * 14));
      po.elbowPivots[1].rotation.x = THREE.MathUtils.lerp(po.elbowPivots[1].rotation.x, -0.32, Math.min(1, dt * 14));
      if (idx === 0 && po.elbowPivots[1]?.userData?.pointFinger) {
        po.elbowPivots[1].userData.pointFinger.visible = true;
      }
    });

    const leader = policeOfficers[0];
    smoothLookAt(leader.group.position.x, 1.50, leader.group.position.z, 9.0);

    if (!arrestCutscene.cuffsPlayed && arrestCutscene.phaseTimer >= 1.0) {
      arrestCutscene.cuffsPlayed = true;
      labSound.playHandcuffs();
      showMessage('カチャッ……両手に手錠をかけられた。', 1.8);
    }
    if (arrestCutscene.phaseTimer >= 2.2) {
      arrestCutscene.phase = 'done';
      openArrestModal();
    }
    return true;
  }

  // 'done'（逮捕調書モーダル表示中も赤青ランプだけ控えめに点滅）
  updatePoliceLights(true, elapsed);
  return true;
}

function focusReagentTray(key) {
  appState.selectedTrayKey = key;
  appState.isMeniscusView = false;
  const tray = trays[key];
  if (!tray) return;
  camera.position.set(reagentHoodPos.x + tray.xOffset, 1.38, reagentHoodPos.z + 0.72);
  yaw = 0;
  pitch = -0.38;
  updateReagentUI();
}

// 水平視点カメラ追従（試薬保管庫のメスシリンダー & 自分のドラフトのメスフラスコ標線）
function updateMeniscusCamera(dt) {
  if (pourDrag.active || pipetteSession.active) return;

  if (appState.activeMode === 'reagent' && appState.isMeniscusView) {
    const key = appState.selectedTrayKey;
    const tray = key ? trays[key] : null;
    if (!tray) return;
    const targetMl = tray.volumeMl > 0.1 ? tray.volumeMl : 10.0;
    const h = getCylinderLiquidHeight(targetMl);
    const liqWorldY = Math.max(0.975, 0.91 + 0.014 + 0.016 + h);
    const targetPos = new THREE.Vector3(
      reagentHoodPos.x + tray.xOffset + tray.cylX,
      liqWorldY,
      reagentHoodPos.z + 0.44
    );
    camera.position.lerp(targetPos, Math.min(1, dt * 10));
    yaw = THREE.MathUtils.lerp(yaw, 0, Math.min(1, dt * 10));
    pitch = THREE.MathUtils.lerp(pitch, 0, Math.min(1, dt * 10));
    return;
  }

  if (appState.activeMode === 'titration' && isVolMeniscusView) {
    const markWorldY = 0.91 + VOL_FLASK_MARK_Y;
    const targetPos = new THREE.Vector3(myHoodPos.x + 0.41, markWorldY, myHoodPos.z + 0.44);
    camera.position.lerp(targetPos, Math.min(1, dt * 10));
    yaw = THREE.MathUtils.lerp(yaw, 0, Math.min(1, dt * 10));
    pitch = THREE.MathUtils.lerp(pitch, 0, Math.min(1, dt * 10));
  }
}

function enterPipetteCarry(kind) {
  pipetteSession.stage = 'carry';
  pipetteSession.dragMode = 'carry';
  if (kind === 'p10') {
    pipetteSession.carryPos.set(-0.24, 0.22, 0.065);
    showNotice('そのままメスフラスコへドラッグ（またはクリック）して差し込んでください', 2.4);
  } else {
    pipetteSession.carryPos.set(0.38, 0.24, 0.065);
    showNotice('そのままマイヤーフラスコへドラッグ（またはクリック）して差し込んでください', 2.4);
  }
}

function updatePipetteSession(dt) {
  const u = titrationSetupGroup.userData;
  if (!u?.pipette10Group || !u?.pipette20Group) return;

  const p10Active = pipetteSession.active && pipetteSession.kind === 'p10';
  const p20Active = pipetteSession.active && pipetteSession.kind === 'p20';

  if (!p10Active) {
    u.pipette10Group.position.lerp(PIPETTE_10_HOME, Math.min(1, dt * 12));
    u.pipette10Group.rotation.z = THREE.MathUtils.lerp(u.pipette10Group.rotation.z, Math.PI / 2, Math.min(1, dt * 12));
  }
  if (!p20Active) {
    u.pipette20Group.position.lerp(PIPETTE_20_HOME, Math.min(1, dt * 12));
    u.pipette20Group.rotation.z = THREE.MathUtils.lerp(u.pipette20Group.rotation.z, Math.PI / 2, Math.min(1, dt * 12));
  }
  if (!pipetteSession.active) return;

  const isP10 = pipetteSession.kind === 'p10';
  const pGroup = isP10 ? u.pipette10Group : u.pipette20Group;
  const { bulb, valveA, valveS, valveE } = pGroup.userData;

  const act = pipetteSession.dragging ? pipetteSession.valveAction : null;
  if (valveA) valveA.scale.z = THREE.MathUtils.lerp(valveA.scale.z, act === 'A' ? 0.45 : 1, Math.min(1, dt * 18));
  if (valveS) valveS.scale.z = THREE.MathUtils.lerp(valveS.scale.z, act === 'S' ? 0.45 : 1, Math.min(1, dt * 18));
  if (valveE) valveE.scale.z = THREE.MathUtils.lerp(valveE.scale.z, act === 'E' ? 0.45 : 1, Math.min(1, dt * 18));

  if (act === 'A') {
    pipetteSession.bulbDeflate = Math.min(1, pipetteSession.bulbDeflate + dt * 4.5);
  } else if (act === 'S') {
    pipetteSession.bulbDeflate = Math.max(0, pipetteSession.bulbDeflate - dt * 1.4);
  }
  if (bulb) {
    const d = pipetteSession.bulbDeflate;
    bulb.scale.set(1 - d * 0.16, 1 - d * 0.04, 1 - d * 0.28);
  }

  if (pipetteSession.stage === 'draw') {
    const basePos = isP10 ? new THREE.Vector3(-0.24, 0.025, 0.06) : new THREE.Vector3(0.38, 0.09, 0.07);
    pGroup.position.lerp(basePos, Math.min(1, dt * 14));
    pGroup.rotation.z = THREE.MathUtils.lerp(pGroup.rotation.z, 0, Math.min(1, dt * 14));

    // 青い標線と上部のA/S/Eバルブが両方クッキリ収まる正面ズーム
    const camGoal = isP10
      ? new THREE.Vector3(myHoodPos.x - 0.23, 0.91 + 0.025 + 0.34, myHoodPos.z + 0.43)
      : new THREE.Vector3(myHoodPos.x + 0.39, 0.91 + 0.09 + 0.34, myHoodPos.z + 0.44);
    camera.position.lerp(camGoal, Math.min(1, dt * 10));
    yaw = THREE.MathUtils.lerp(yaw, 0, Math.min(1, dt * 10));
    pitch = THREE.MathUtils.lerp(pitch, 0, Math.min(1, dt * 10));
    updatePourStream(false);

    if (act === 'S' || act === 'E') {
      const sign = act === 'S' ? 1 : -1;
      if (isP10) {
        const distToMark = Math.abs(dilutionState.pipette10Ml - PIPETTE_10_ML);
        const rate = distToMark < 1.5 ? 1.1 : 5.2;
        let delta = sign * rate * dt;
        if (delta > 0) {
          delta = Math.min(delta, PIPETTE_10_ML * 1.12 - dilutionState.pipette10Ml, beakerContents.acidMl);
        } else {
          delta = -Math.min(-delta, dilutionState.pipette10Ml);
        }
        if (Math.abs(delta) > 0.0001) {
          beakerContents.acidMl -= delta;
          dilutionState.pipette10Ml += delta;
          syncTitrationSetupVisuals();
        }
        const ml = dilutionState.pipette10Ml;
        if (Math.abs(ml - PIPETTE_10_ML) <= 0.08) {
          showMessage(`★ 標線ぴったり（${ml.toFixed(2)} mL）！右へドラッグしてメスフラスコへ運ぶ`, 0.8);
        } else if (ml > PIPETTE_10_ML + 0.08) {
          showMessage(`⚠ 標線超過（${ml.toFixed(2)} mL）Eバルブ長押しで微調整`, 0.5);
        } else if (beakerContents.acidMl <= 0.01 && ml < PIPETTE_10_ML - 0.1) {
          showMessage(`⚠ ビーカーの塩酸が足りません（${ml.toFixed(1)} / 10.0 mL）`, 0.6);
        } else {
          showMessage(`S長押し: 吸う / E長押し: 出す（${ml.toFixed(2)} / 10.0 mL）`, 0.4);
        }
      } else {
        const volFlaskTotal = dilutionState.flaskAcidMl + dilutionState.flaskWaterMl;
        const distToMark = Math.abs(dilutionState.pipette20Ml - PIPETTE_20_ML);
        const rate = distToMark < 2.2 ? 1.8 : 9.2;
        const delta = sign * rate * dt;
        if (delta > 0) {
          const takeVol = Math.min(delta, PIPETTE_20_ML * 1.12 - dilutionState.pipette20Ml, volFlaskTotal);
          if (takeVol > 0.0001 && volFlaskTotal > 0.0001) {
            const ratio = takeVol / volFlaskTotal;
            const acidTaken = dilutionState.flaskAcidMl * ratio;
            const waterTaken = dilutionState.flaskWaterMl * ratio;
            dilutionState.flaskAcidMl -= acidTaken;
            dilutionState.flaskWaterMl -= waterTaken;
            pipette20AcidMl += acidTaken;
            pipette20WaterMl += waterTaken;
            dilutionState.pipette20Ml = pipette20AcidMl + pipette20WaterMl;
            syncTitrationSetupVisuals();
          }
        } else {
          const retVol = Math.min(-delta, dilutionState.pipette20Ml);
          if (retVol > 0.0001 && dilutionState.pipette20Ml > 0.0001) {
            const frac = retVol / dilutionState.pipette20Ml;
            const acidRet = pipette20AcidMl * frac;
            const waterRet = pipette20WaterMl * frac;
            pipette20AcidMl -= acidRet;
            pipette20WaterMl -= waterRet;
            dilutionState.flaskAcidMl += acidRet;
            dilutionState.flaskWaterMl += waterRet;
            dilutionState.pipette20Ml = Math.max(0, pipette20AcidMl + pipette20WaterMl);
            syncTitrationSetupVisuals();
          }
        }
        const ml = dilutionState.pipette20Ml;
        if (Math.abs(ml - PIPETTE_20_ML) <= 0.12) {
          showMessage(`★ 標線ぴったり（${ml.toFixed(2)} mL）！左へドラッグしてマイヤーフラスコへ運ぶ`, 0.8);
        } else if (ml > PIPETTE_20_ML + 0.12) {
          showMessage(`⚠ 標線超過（${ml.toFixed(2)} mL）Eバルブ長押しで微調整`, 0.5);
        } else {
          showMessage(`S長押し: 吸う / E長押し: 出す（${ml.toFixed(2)} / 20.0 mL）`, 0.4);
        }
      }
    }
  } else if (pipetteSession.stage === 'carry') {
    pGroup.position.lerp(pipetteSession.carryPos, Math.min(1, dt * 18));
    pGroup.rotation.z = THREE.MathUtils.lerp(pGroup.rotation.z, 0, Math.min(1, dt * 14));
    camera.position.lerp(TITRATION_OVERVIEW_POS, Math.min(1, dt * 9));
    yaw = THREE.MathUtils.lerp(yaw, 0, Math.min(1, dt * 9));
    pitch = THREE.MathUtils.lerp(pitch, TITRATION_OVERVIEW_PITCH, Math.min(1, dt * 9));
    updatePourStream(false);
  } else if (pipetteSession.stage === 'deliver') {
    const destPos = isP10 ? new THREE.Vector3(0.38, 0.17, 0.07) : new THREE.Vector3(0.012, 0.155, 0.036);
    const destRotZ = isP10 ? 0 : -0.20;
    pGroup.position.lerp(destPos, Math.min(1, dt * 14));
    pGroup.rotation.z = THREE.MathUtils.lerp(pGroup.rotation.z, destRotZ, Math.min(1, dt * 14));

    const camGoal = isP10
      ? new THREE.Vector3(myHoodPos.x + 0.39, 1.33, myHoodPos.z + 0.56)
      : new THREE.Vector3(myHoodPos.x + 0.05, 1.29, myHoodPos.z + 0.58);
    camera.position.lerp(camGoal, Math.min(1, dt * 10));
    yaw = THREE.MathUtils.lerp(yaw, 0, Math.min(1, dt * 10));
    pitch = THREE.MathUtils.lerp(pitch, isP10 ? -0.05 : -0.08, Math.min(1, dt * 10));

    if (act === 'E') {
      if (isP10 && dilutionState.pipette10Ml > 0.005) {
        const dVol = Math.min(dilutionState.pipette10Ml, 5.5 * dt);
        dilutionState.pipette10Ml -= dVol;
        dilutionState.flaskAcidMl += dVol;
        dilutionState.mixed = false;
        const liqY = getVolFlaskLiquidHeight(dilutionState.flaskAcidMl + dilutionState.flaskWaterMl);
        pGroup.localToWorld(_streamFrom.set(0, 0, 0));
        titrationSetupGroup.localToWorld(_streamTo.set(0.38, liqY, 0.07));
        updatePourStream(true, _streamFrom, _streamTo);
        syncTitrationSetupVisuals();

        if (dilutionState.pipette10Ml <= 0.01) {
          dilutionState.flaskAcidMl += dilutionState.pipette10Ml;
          dilutionState.pipette10Ml = 0;
          pipetteSession.stage = 'wall_touch';
          pipetteSession.wallTimer = 1.2;
          pipetteSession.dragging = false;
          pipetteSession.dragMode = null;
          pipetteSession.valveAction = null;
          updatePourStream(false);
          syncTitrationSetupVisuals();
        } else {
          showMessage(`Eバルブで排出中（残り ${dilutionState.pipette10Ml.toFixed(1)} mL）`, 0.4);
        }
      } else if (!isP10 && dilutionState.pipette20Ml > 0.005) {
        const dVol = Math.min(dilutionState.pipette20Ml, 9.5 * dt);
        const frac = dVol / dilutionState.pipette20Ml;
        const acidDel = pipette20AcidMl * frac;
        const waterDel = pipette20WaterMl * frac;
        pipette20AcidMl -= acidDel;
        pipette20WaterMl -= waterDel;
        dilutionState.pipette20Ml = Math.max(0, pipette20AcidMl + pipette20WaterMl);
        titrationState.hclMl += dVol;
        titrationState.hclMoles += (acidDel / 1000) * HCL_STOCK_MOLARITY;
        titrationState.prepared = titrationState.hclMl > 0.05;

        pGroup.localToWorld(_streamFrom.set(0, 0, 0));
        titrationSetupGroup.localToWorld(_streamTo.set(0, 0.06, 0.032));
        updatePourStream(true, _streamFrom, _streamTo);
        syncTitrationSetupVisuals();

        if (dilutionState.pipette20Ml <= 0.01) {
          titrationState.hclMl += dilutionState.pipette20Ml;
          titrationState.hclMoles += (pipette20AcidMl / 1000) * HCL_STOCK_MOLARITY;
          pipette20AcidMl = 0;
          pipette20WaterMl = 0;
          dilutionState.pipette20Ml = 0;
          pipetteSession.stage = 'wall_touch';
          pipetteSession.wallTimer = 1.2;
          pipetteSession.dragging = false;
          pipetteSession.dragMode = null;
          pipetteSession.valveAction = null;
          updatePourStream(false);
          syncTitrationSetupVisuals();
        } else {
          showMessage(`Eバルブで排出中（残り ${dilutionState.pipette20Ml.toFixed(1)} mL）`, 0.4);
        }
      }
    } else {
      updatePourStream(false);
    }
  } else if (pipetteSession.stage === 'wall_touch') {
    const touchPos = isP10 ? new THREE.Vector3(0.386, 0.165, 0.07) : new THREE.Vector3(0.020, 0.148, 0.036);
    const touchRotZ = isP10 ? -0.10 : -0.32;
    pGroup.position.lerp(touchPos, Math.min(1, dt * 12));
    pGroup.rotation.z = THREE.MathUtils.lerp(pGroup.rotation.z, touchRotZ, Math.min(1, dt * 12));
    updatePourStream(false);

    pipetteSession.wallTimer -= dt;
    if (pipetteSession.wallTimer <= 0) {
      pipetteSession.active = false;
      pipetteSession.stage = 'idle';
      pipetteSession.kind = null;
      pipetteSession.valveAction = null;
      pipetteSession.bulbDeflate = 0;
      camera.position.copy(TITRATION_OVERVIEW_POS);
      yaw = 0;
      pitch = TITRATION_OVERVIEW_PITCH;
      syncTitrationSetupVisuals();
      updateNextGuide();
    }
  }
}

function updatePourDrag(dt) {
  const u = titrationSetupGroup.userData;

  if (!(pourDrag.active && pourDrag.type === 'water_to_volflask') && u.washBottleGroup) {
    u.washBottleGroup.position.lerp(u.washBottleHomePos, Math.min(1, dt * 12));
    u.washBottleGroup.rotation.z = THREE.MathUtils.lerp(u.washBottleGroup.rotation.z, 0, Math.min(1, dt * 12));
  }
  if (!(pourDrag.active && pourDrag.type === 'pp_to_flask') && u.ppGroup) {
    u.ppGroup.position.lerp(u.ppHomePos, Math.min(1, dt * 12));
    u.ppGroup.rotation.z = THREE.MathUtils.lerp(u.ppGroup.rotation.z, 0, Math.min(1, dt * 12));
  }

  if (!pourDrag.active || !pourDrag.movedEnough) {
    if (!pipetteSession.active) updatePourStream(false);
    return;
  }

  if (pourDrag.type === 'water_to_volflask') {
    const tiltAngle = pourDrag.tilt * 0.72;
    const tipLocal = u.washBottleGroup.userData.nozzleTipLocal;
    const cosT = Math.cos(tiltAngle);
    const sinT = Math.sin(tiltAngle);
    const rotTipX = tipLocal.x * cosT - tipLocal.y * sinT;
    const rotTipY = tipLocal.x * sinT + tipLocal.y * cosT;
    const wbTarget = new THREE.Vector3(0.38 - rotTipX, 0.220 - rotTipY, 0.07);
    u.washBottleGroup.position.lerp(wbTarget, Math.min(1, dt * 18));
    u.washBottleGroup.rotation.z = THREE.MathUtils.lerp(u.washBottleGroup.rotation.z, tiltAngle, Math.min(1, dt * 18));

    const markWorldY = 0.91 + VOL_FLASK_MARK_Y;
    const camGoal = new THREE.Vector3(myHoodPos.x + 0.42, markWorldY, myHoodPos.z + 0.44);
    camera.position.lerp(camGoal, Math.min(1, dt * 11));
    yaw = THREE.MathUtils.lerp(yaw, 0, Math.min(1, dt * 11));
    pitch = THREE.MathUtils.lerp(pitch, 0, Math.min(1, dt * 11));

    const volTotal = dilutionState.flaskAcidMl + dilutionState.flaskWaterMl;
    if (pourDrag.tilt > 0.20 && volTotal < VOL_FLASK_MAX_ML) {
      const strength = THREE.MathUtils.clamp((pourDrag.tilt - 0.18) / 0.82, 0.08, 1);
      let maxRate = 24.0;
      if (volTotal >= 96.0) maxRate = 2.0;
      else if (volTotal >= 88.0) maxRate = 6.5;

      const dVol = Math.min(VOL_FLASK_MAX_ML - volTotal, strength * maxRate * dt);
      dilutionState.flaskWaterMl += dVol;
      dilutionState.mixed = false;

      const nextTotal = dilutionState.flaskAcidMl + dilutionState.flaskWaterMl;
      const liqY = getVolFlaskLiquidHeight(nextTotal);
      u.washBottleGroup.localToWorld(_streamFrom.copy(u.washBottleGroup.userData.nozzleTipLocal));
      titrationSetupGroup.localToWorld(_streamTo.set(0.38, liqY, 0.07));
      updatePourStream(true, _streamFrom, _streamTo);
      syncTitrationSetupVisuals();

      if (Math.abs(nextTotal - VOL_FLASK_TARGET_ML) <= 0.35) {
        showMessage(`★ ちょうど標線（${nextTotal.toFixed(1)} mL）です！離してメスフラスコを振り混ぜてください`, 0.5);
      } else if (nextTotal > VOL_FLASK_TARGET_ML + 0.35) {
        showMessage(`⚠ 標線を超えています（${nextTotal.toFixed(1)} mL）`, 0.5);
      } else if (nextTotal >= 90) {
        showMessage(`標線（100mL）まであと少し…微調整中（${nextTotal.toFixed(1)} mL）`, 0.4);
      } else {
        showMessage(`蒸留水を注いでいます（現在 ${nextTotal.toFixed(1)} mL / 目標 100.0 mL）`, 0.4);
      }
    } else {
      updatePourStream(false);
    }
  } else if (pourDrag.type === 'pp_to_flask') {
    const tiltAngle = pourDrag.tilt * 2.15;
    const tipLocal = u.ppGroup.userData.tipLocal;
    const cosT = Math.cos(tiltAngle);
    const sinT = Math.sin(tiltAngle);
    const rotTipX = tipLocal.x * cosT - tipLocal.y * sinT;
    const rotTipY = tipLocal.x * sinT + tipLocal.y * cosT;
    const approach = THREE.MathUtils.clamp(pourDrag.tilt * 2.2, 0, 1);
    const tipGoalX = THREE.MathUtils.lerp(0.11, 0.014, approach);
    const tipGoalY = THREE.MathUtils.lerp(0.24, 0.195, approach);
    const ppTarget = new THREE.Vector3(tipGoalX - rotTipX, tipGoalY - rotTipY, 0.046);
    u.ppGroup.position.lerp(ppTarget, Math.min(1, dt * 16));
    u.ppGroup.rotation.z = THREE.MathUtils.lerp(u.ppGroup.rotation.z, tiltAngle, Math.min(1, dt * 16));

    const camGoal = new THREE.Vector3(myHoodPos.x + 0.05, 1.24, myHoodPos.z + 0.56);
    camera.position.lerp(camGoal, Math.min(1, dt * 10));
    yaw = THREE.MathUtils.lerp(yaw, 0, Math.min(1, dt * 10));
    pitch = THREE.MathUtils.lerp(pitch, -0.22, Math.min(1, dt * 10));
    updatePourStream(false);

    if (pourDrag.tilt > 0.48 && ppDropCount < 5) {
      ppDropTimer -= dt;
      if (ppDropTimer <= 0) {
        ppDropTimer = 0.38;
        ppDropCount += 1;
        u.ppGroup.localToWorld(_streamFrom.copy(tipLocal));
        const drop = new THREE.Mesh(
          ppDropGeo,
          new THREE.MeshBasicMaterial({ color: 0xf5d0fe, transparent: true, opacity: 0.85 })
        );
        drop.position.copy(_streamFrom);
        scene.add(drop);
        fallingDrops.push({ mesh: drop, vy: 0, stopY: 0.91 + 0.065 });

        if (ppDropCount >= 2) {
          titrationState.hasIndicator = true;
          titrationState.flashPinkTimer = 0.45;
          syncTitrationSetupVisuals();
        }
        if (ppDropCount === 1) {
          showMessage('フェノールフタレインを滴下中…（1滴）もう1〜2滴加えてください', 0.8);
        } else if (ppDropCount <= 3) {
          showMessage(`★ フェノールフタレインを${ppDropCount}滴加えました！（指示薬OK）`, 1.0);
        } else {
          showMessage(`フェノールフタレインを${ppDropCount}滴加えました（入れすぎ注意）`, 1.0);
        }
      }
    }
  } else if (pourDrag.type === 'beaker_to_burette') {
    const tiltAngle = pourDrag.tilt * 1.25;
    const targetPos = new THREE.Vector3(-0.10, 0.78, 0.032);
    u.naohBeakerGroup.position.lerp(targetPos, Math.min(1, dt * 14));
    u.naohBeakerGroup.rotation.z = THREE.MathUtils.lerp(u.naohBeakerGroup.rotation.z, -tiltAngle, Math.min(1, dt * 14));

    const camGoal = new THREE.Vector3(myHoodPos.x, 1.74, myHoodPos.z + 0.58);
    camera.position.lerp(camGoal, Math.min(1, dt * 10));
    pitch = THREE.MathUtils.lerp(pitch, -0.22, Math.min(1, dt * 10));

    if (pourDrag.tilt > 0.35 && beakerContents.baseMl > 0.01) {
      const space = BURETTE_MAX_ML - titrationState.buretteNaohMl;
      if (space > 0.01) {
        const rate = (pourDrag.tilt - 0.3) * 14.0;
        const dVol = Math.min(space, beakerContents.baseMl, rate * dt);
        beakerContents.baseMl -= dVol;
        titrationState.buretteNaohMl += dVol;
        titrationState.buretteFilled = titrationState.buretteNaohMl > 0.1;
        u.naohBeakerGroup.localToWorld(_streamFrom.set(0.044, 0.091, 0));
        titrationSetupGroup.localToWorld(_streamTo.set(0, 0.69, 0.032));
        updatePourStream(true, _streamFrom, _streamTo);
        syncTitrationSetupVisuals();
        showMessage(`NaOH用ビーカーを傾けてビュレットへ注いでいます（残量: ${titrationState.buretteNaohMl.toFixed(1)} mL）`, 0.4);
      } else {
        updatePourStream(false);
      }
    } else {
      updatePourStream(false);
    }
  } else if (pourDrag.type === 'cyl_to_beaker') {
    const tray = trays[pourDrag.trayKey];
    if (!tray || !tray.cylGroup) {
      updatePourStream(false);
      return;
    }

    const targetBeakerMesh = pourDrag.trayKey === 'base' ? reagentNaohBeakerMesh : reagentBeakerMesh;
    if (targetBeakerMesh) {
      const beakerTargetX = tray.xOffset - 0.08;
      targetBeakerMesh.position.lerp(new THREE.Vector3(beakerTargetX, 0.014, 0.21), Math.min(1, dt * 12));
    }

    const tiltAngle = pourDrag.tilt * 1.32;
    const blend = THREE.MathUtils.clamp(pourDrag.tilt * 2.5, 0, 1);
    const cylBaseX = THREE.MathUtils.lerp(0.04, -0.08 + 0.256 * Math.sin(tiltAngle), blend);
    const cylBaseY = THREE.MathUtils.lerp(0.08, Math.max(0.055, 0.155 - 0.256 * Math.cos(tiltAngle)), blend);
    tray.cylGroup.position.lerp(new THREE.Vector3(cylBaseX, cylBaseY, 0.21), Math.min(1, dt * 14));
    tray.cylGroup.rotation.z = THREE.MathUtils.lerp(tray.cylGroup.rotation.z, tiltAngle, Math.min(1, dt * 14));

    const camGoal = new THREE.Vector3(reagentHoodPos.x + tray.xOffset - 0.02, 1.34, reagentHoodPos.z + 0.64);
    camera.position.lerp(camGoal, Math.min(1, dt * 8));
    yaw = THREE.MathUtils.lerp(yaw, 0, Math.min(1, dt * 8));
    pitch = THREE.MathUtils.lerp(pitch, -0.56, Math.min(1, dt * 8));

    if (pourDrag.tilt > 0.30 && tray.volumeMl > 0.01) {
      const rate = (pourDrag.tilt - 0.25) * 16.0;
      const dVol = Math.min(tray.volumeMl, rate * dt);
      tray.volumeMl -= dVol;
      if (pourDrag.trayKey === 'acid') beakerContents.acidMl += dVol;
      else beakerContents.baseMl += dVol;
      if (targetBeakerMesh) {
        tray.cylGroup.localToWorld(_streamFrom.set(-0.025, 0.256, 0));
        targetBeakerMesh.localToWorld(_streamTo.set(0, 0.04, 0));
        updatePourStream(true, _streamFrom, _streamTo);
      }
      syncBeakerVisuals();
    } else {
      updatePourStream(false);
    }
  }
}

function endPourDrag() {
  if (!pourDrag.active) return;
  updatePourStream(false);
  const u = titrationSetupGroup.userData;
  if (pourDrag.type === 'beaker_to_burette') {
    u.naohBeakerGroup.position.copy(u.naohBeakerHomePos);
    u.naohBeakerGroup.rotation.z = 0;
    if (pourDrag.movedEnough && !isVolMeniscusView) {
      camera.position.copy(pourDrag.savedCamPos);
      yaw = pourDrag.savedYaw;
      pitch = pourDrag.savedPitch;
    }
  } else if (pourDrag.type === 'water_to_volflask' || pourDrag.type === 'pp_to_flask') {
    if (pourDrag.movedEnough && !isVolMeniscusView) {
      camera.position.copy(pourDrag.savedCamPos);
      yaw = pourDrag.savedYaw;
      pitch = pourDrag.savedPitch;
    }
  } else if (pourDrag.type === 'cyl_to_beaker') {
    if (pourDrag.movedEnough && !appState.isMeniscusView) {
      camera.position.copy(pourDrag.savedCamPos);
      yaw = pourDrag.savedYaw;
      pitch = pourDrag.savedPitch;
    }
  }
  pourDrag.active = false;
  pourDrag.type = null;
  pourDrag.trayKey = null;
  pourDrag.tilt = 0;
  pourDrag.movedEnough = false;
  syncTitrationSetupVisuals();
  updateReagentUI();
}

function updateTrayVisuals(dt, elapsed) {
  for (const key of ['acid', 'base']) {
    const t = trays[key];
    if (!t) continue;
    if (t.pourHintSprite) {
      const isActivelyPouring =
        pourDrag.active &&
        pourDrag.type === 'cyl_to_beaker' &&
        pourDrag.trayKey === key &&
        pourDrag.tilt > 0.30;
      const showHint =
        appState.activeMode === 'reagent' &&
        t.volumeMl > CYL_READY_ML[key] &&
        !isActivelyPouring;
      t.pourHintSprite.visible = showHint;
      if (showHint) {
        t.pourHintSprite.position.x = t.pourHintBaseX + Math.sin(elapsed * 10) * 0.024;
      }
    }
    const targetCap = t.capOpen ? t.capOpenPos : t.capClosedPos;
    t.cap.position.lerp(targetCap, Math.min(1, dt * 10));
    const targetCapRotX = t.capOpen ? Math.PI : 0;
    t.cap.rotation.x = THREE.MathUtils.lerp(t.cap.rotation.x, targetCapRotX, Math.min(1, dt * 10));

    if (!(pourDrag.active && pourDrag.type === 'cyl_to_beaker' && pourDrag.trayKey === key) && t.cylGroup) {
      t.cylGroup.position.lerp(t.cylHomePos, Math.min(1, dt * 12));
      t.cylGroup.rotation.z = THREE.MathUtils.lerp(t.cylGroup.rotation.z, 0, Math.min(1, dt * 12));
    }

    let targetDropper = t.dropperHolderPos;
    if (t.dropperState === 'bottle') targetDropper = t.dropperHoverBottlePos;
    else if (t.dropperState === 'cylinder') targetDropper = t.dropperHoverCylPos;
    t.dropper.position.lerp(targetDropper, Math.min(1, dt * 10));

    t.dropperLiquid.visible = t.dropperMl > 0.02;
    t.dropperLiquid.scale.y = Math.max(0.001, (t.dropperMl / DROPPER_MAX_ML) * DROPPER_LIQ_H);

    if (t.dropperState === 'cylinder' && appState.isPouring && activeDropperKey === key && t.dropperMl > 0.01) {
      const pourRate = 1.6;
      const dVol = Math.min(t.dropperMl, pourRate * dt);
      t.dropperMl -= dVol;
      t.volumeMl = Math.min(MAX_CYL_ML, t.volumeMl + dVol);
      t.dropTimer -= dt;
      if (t.dropTimer <= 0) {
        spawnDrop(t);
        t.dropTimer = 0.09;
      }
      updateReagentUI();
    }

    if (Math.abs(t.volumeMl - t.lastRenderedMl) > 0.02) {
      t.lastRenderedMl = t.volumeMl;
      const showLiq = t.volumeMl > 0.05;
      t.liquidMesh.visible = showLiq;
      if (t.meniscusCap) t.meniscusCap.visible = showLiq;
      const h = getCylinderLiquidHeight(t.volumeMl);
      t.liquidMesh.geometry.dispose();
      t.liquidMesh.geometry = createLiquidWithMeniscusGeometry(t.cylInnerR, h, MENISCUS_DEPTH);
      if (t.meniscusCap) {
        t.meniscusCap.geometry.dispose();
        t.meniscusCap.geometry = createMeniscusCapGeometry(t.cylInnerR, h, MENISCUS_DEPTH);
      }
    }
  }

  for (let i = fallingDrops.length - 1; i >= 0; i--) {
    const d = fallingDrops[i];
    d.vy += 9.8 * dt;
    d.mesh.position.y -= d.vy * dt;
    if (d.mesh.position.y <= d.stopY) {
      scene.remove(d.mesh);
      fallingDrops.splice(i, 1);
      labSound.playDrop(appState.activeMode === 'reagent' ? 'reagent' : 'titration');
      if (d.onLand) d.onLand();
    }
  }
}

const SCREAM_LINES = ['ぎゃあ！！', 'ぎゃあああ！！', 'うわああ！！'];

function startPersonFlee(group, rig, flee, collider) {
  flee.active = true;
  flee.exited = false;
  flee.route = buildExitRoute(group.position.x, group.position.z);
  flee.routeIndex = 0;
  if (collider) collider.disabled = true;
  if (rig?.elbowPivots?.[1]?.userData?.pointFinger) {
    rig.elbowPivots[1].userData.pointFinger.visible = false;
  }
  const line = SCREAM_LINES[Math.floor(Math.random() * SCREAM_LINES.length)];
  setPersonScreamText(rig, line);
  if (rig?.screamSprite) rig.screamSprite.visible = true;
}

function updateFleeingPerson(group, rig, flee, dt, elapsed) {
  const target = flee.route[flee.routeIndex];
  if (!target) {
    flee.active = false;
    flee.exited = true;
    group.visible = false;
    if (rig?.screamSprite) rig.screamSprite.visible = false;
    return;
  }

  const dx = target.x - group.position.x;
  const dz = target.z - group.position.z;
  const dist = Math.hypot(dx, dz);
  const speed = 4.1;

  if (Math.hypot(group.position.x - EXIT_DOOR_POS.x, group.position.z - EXIT_DOOR_POS.z) < 2.3) {
    triggerExitDoorOpen(2.4);
  }

  if (dist < 0.22) {
    flee.routeIndex += 1;
    if (flee.routeIndex >= flee.route.length) {
      flee.active = false;
      flee.exited = true;
      group.visible = false;
      if (rig?.screamSprite) rig.screamSprite.visible = false;
      return;
    }
  } else {
    group.position.x += (dx / dist) * speed * dt;
    group.position.z += (dz / dist) * speed * dt;
    group.rotation.y = Math.atan2(dx, dz);
  }

  group.position.y = Math.abs(Math.sin(elapsed * 11)) * 0.065;
  const legSwing = Math.sin(elapsed * 22) * 0.82;
  rig.legPivots[0].rotation.x = legSwing;
  rig.legPivots[1].rotation.x = -legSwing;
  rig.armPivots[0].rotation.x = -2.55 + Math.sin(elapsed * 20) * 0.42;
  rig.armPivots[1].rotation.x = -2.55 - Math.sin(elapsed * 20) * 0.42;
  rig.elbowPivots[0].rotation.x = -0.35;
  rig.elbowPivots[1].rotation.x = -0.35;
  rig.head.rotation.x = -0.15;
}

function triggerBeakerSpill(victimObj, isTeacher) {
  const heldKind =
    appState.heldVessel === 'beaker'
      ? 'acid'
      : appState.heldVessel === 'beaker_naoh'
        ? 'base'
        : null;
  if (!heldKind) return;
  const chemName = heldKind === 'acid' ? '塩酸' : 'NaOH';

  if (heldKind === 'acid') beakerContents.acidMl = 0;
  else beakerContents.baseMl = 0;
  syncBeakerVisuals();

  spillCooldown = 0.7;
  handBeakerShakeTimer = 0.52;

  const group = isTeacher ? victimObj : victimObj.group;
  const rig = isTeacher ? victimObj.userData.personRig : victimObj;
  const flee = isTeacher ? victimObj.userData.flee : victimObj.flee;
  const collider = isTeacher ? victimObj.userData.collider : victimObj.collider;

  if (isTeacher) titrationState.spillTeacherCount += 1;
  else titrationState.spillStudentCount += 1;

  camera.getWorldDirection(_spillForward);
  _spillRight.crossVectors(_spillForward, _upVec).normalize();
  _spillOrigin
    .copy(camera.position)
    .addScaledVector(_spillForward, 0.46)
    .addScaledVector(_spillRight, 0.18);
  _spillOrigin.y -= 0.16;
  _spillTarget.set(group.position.x, 1.25, group.position.z);

  spawnSpillFx(_spillOrigin, _spillTarget);
  labSound.playSplash();
  labSound.playScream();
  startPersonFlee(group, rig, flee, collider);

  showMessage(
    isTeacher
      ? `ぎゃあ！！先生に${chemName}を浴びせてしまった！`
      : `ぎゃあ！！他の生徒に${chemName}を浴びせてしまった！`,
    3.6
  );
}

function checkBeakerSpillCollision() {
  if (
    appState.activeMode !== 'walk' ||
    teacherCutscene.active ||
    evalCutscene.active ||
    isExperimentEnded ||
    spillCooldown > 0
  ) {
    return;
  }
  const heldVol =
    appState.heldVessel === 'beaker'
      ? beakerContents.acidMl
      : appState.heldVessel === 'beaker_naoh'
        ? beakerContents.baseMl
        : 0;
  if (heldVol <= 0.05) return;

  const tFlee = teacher.userData.flee;
  if (!tFlee.active && !tFlee.exited) {
    const dist = Math.hypot(camera.position.x - teacher.position.x, camera.position.z - teacher.position.z);
    if (dist < 0.88) {
      triggerBeakerSpill(teacher, true);
      return;
    }
  }

  for (const st of students) {
    if (st.flee.active || st.flee.exited) continue;
    const dist = Math.hypot(camera.position.x - st.group.position.x, camera.position.z - st.group.position.z);
    if (dist < 0.85) {
      triggerBeakerSpill(st, false);
      return;
    }
  }
}

function updateCharacters(dt, elapsed) {
  const hasHeldLiquid =
    (appState.heldVessel === 'beaker' && beakerContents.acidMl > 0.05) ||
    (appState.heldVessel === 'beaker_naoh' && beakerContents.baseMl > 0.05);

  for (const st of students) {
    if (st.flee.active) {
      updateFleeingPerson(st.group, st, st.flee, dt, elapsed);
      continue;
    }
    if (st.flee.exited) continue;

    if (st.moveState === 'work') {
      st.group.position.y = 0;
      st.head.rotation.y = Math.sin(elapsed * 0.7 + st.workPhase) * 0.25;
      st.armPivots[0].rotation.x = Math.sin(elapsed * 1.4 + st.workPhase) * 0.16;
      st.armPivots[1].rotation.x = -Math.sin(elapsed * 1.4 + st.workPhase) * 0.14;
      st.legPivots[0].rotation.x *= 0.85;
      st.legPivots[1].rotation.x *= 0.85;

      if (!teacherCutscene.active && !evalCutscene.active) {
        st.moveTimer -= dt;
        if (st.moveTimer <= 0) {
          if (st.hoodZ === 2.6) {
            st.moveTarget.set(-3.8 + Math.random() * 5.8, 0, 3.75 + Math.random() * 1.35);
          } else {
            st.moveTarget.set(
              st.baseX + (Math.random() - 0.5) * 1.65,
              0,
              st.baseZ + 0.25 + Math.random() * 0.85
            );
          }
          st.moveState = 'walk_out';
        }
      }
    } else if (st.moveState === 'walk_out' || st.moveState === 'walk_back') {
      const dx = st.moveTarget.x - st.group.position.x;
      const dz = st.moveTarget.z - st.group.position.z;
      const dist = Math.hypot(dx, dz);
      const distToPlayer = Math.hypot(camera.position.x - st.group.position.x, camera.position.z - st.group.position.z);

      if (!hasHeldLiquid && distToPlayer < 0.78 && appState.activeMode === 'walk') {
        st.legPivots[0].rotation.x *= 0.85;
        st.legPivots[1].rotation.x *= 0.85;
        continue;
      }

      if (dist < 0.08) {
        if (st.moveState === 'walk_out') {
          st.moveState = 'pause';
          st.moveTimer = 1.6 + Math.random() * 2.4;
        } else {
          st.moveState = 'work';
          st.moveTimer = 6.0 + Math.random() * 12.0;
          st.group.rotation.y = Math.PI;
        }
      } else {
        const speed = 0.78;
        st.group.position.x += (dx / dist) * speed * dt;
        st.group.position.z += (dz / dist) * speed * dt;
        st.group.rotation.y = Math.atan2(dx, dz);
        const swing = Math.sin(elapsed * 5.6) * 0.42;
        st.legPivots[0].rotation.x = swing;
        st.legPivots[1].rotation.x = -swing;
        st.armPivots[0].rotation.x = -swing * 0.55;
        st.armPivots[1].rotation.x = swing * 0.55;
      }
    } else if (st.moveState === 'pause') {
      st.legPivots[0].rotation.x *= 0.85;
      st.legPivots[1].rotation.x *= 0.85;
      st.armPivots[0].rotation.x *= 0.85;
      st.armPivots[1].rotation.x *= 0.85;
      st.head.rotation.y = Math.sin(elapsed * 1.1 + st.workPhase) * 0.45;
      st.moveTimer -= dt;
      if (st.moveTimer <= 0) {
        st.moveTarget.set(st.baseX, 0, st.baseZ);
        st.moveState = 'walk_back';
      }
    }
  }

  if (evalCutscene.active) return;
  const rig = teacher.userData.personRig;
  const tFlee = teacher.userData.flee;
  if (tFlee.active) {
    updateFleeingPerson(teacher, rig, tFlee, dt, elapsed);
    return;
  }
  if (tFlee.exited) return;

  const rightFinger = rig.elbowPivots[1]?.userData?.pointFinger;

  if (elapsed < appState.warningUntil) {
    if (!teacherCutscene.active) {
      const dxToPlayer = camera.position.x - teacher.position.x;
      const dzToPlayer = camera.position.z - teacher.position.z;
      const targetRotY = Math.atan2(dxToPlayer, dzToPlayer);
      teacher.rotation.y = THREE.MathUtils.lerp(teacher.rotation.y, targetRotY, Math.min(1, dt * 10));
    }

    rig.legPivots[0].rotation.x *= 0.8;
    rig.legPivots[1].rotation.x *= 0.8;
    rig.armPivots[0].rotation.x = THREE.MathUtils.lerp(rig.armPivots[0].rotation.x, 0.15, Math.min(1, dt * 10));
    rig.armPivots[1].rotation.x = THREE.MathUtils.lerp(
      rig.armPivots[1].rotation.x,
      -1.42 + Math.sin(elapsed * 14) * 0.08,
      Math.min(1, dt * 14)
    );
    rig.elbowPivots[1].rotation.x = THREE.MathUtils.lerp(rig.elbowPivots[1].rotation.x, -0.32, Math.min(1, dt * 14));
    if (rightFinger) rightFinger.visible = true;
    return;
  }

  if (rightFinger) rightFinger.visible = false;
  rig.elbowPivots[1].rotation.x = THREE.MathUtils.lerp(rig.elbowPivots[1].rotation.x, 0, Math.min(1, dt * 8));

  const wps = teacher.userData.waypoints;
  if (teacher.userData.pauseTimer > 0) {
    teacher.userData.pauseTimer -= dt;
    rig.legPivots[0].rotation.x *= 0.85;
    rig.legPivots[1].rotation.x *= 0.85;
    rig.armPivots[0].rotation.x *= 0.85;
    rig.armPivots[1].rotation.x *= 0.85;
    return;
  }
  const target = wps[teacher.userData.waypointIndex];
  const dx = target.x - teacher.position.x;
  const dz = target.z - teacher.position.z;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.18) {
    teacher.userData.waypointIndex = (teacher.userData.waypointIndex + 1) % wps.length;
    teacher.userData.pauseTimer = 1.2;
    return;
  }
  const speed = 0.72;
  teacher.position.x += (dx / dist) * speed * dt;
  teacher.position.z += (dz / dist) * speed * dt;
  teacher.rotation.y = Math.atan2(dx, dz);
  const swing = Math.sin(elapsed * 5.2) * 0.42;
  rig.legPivots[0].rotation.x = swing;
  rig.legPivots[1].rotation.x = -swing;
  rig.armPivots[0].rotation.x = -swing * 0.65;
  rig.armPivots[1].rotation.x = swing * 0.65;
}

function updatePlayerMovement(dt) {
  if (appState.activeMode !== 'walk' || teacherCutscene.active) return;
  let moveF = 0;
  let moveR = 0;
  if (keys['KeyW'] || keys['ArrowUp']) moveF += 1;
  if (keys['KeyS'] || keys['ArrowDown']) moveF -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) moveR += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) moveR -= 1;
  if (mobileCtrl) {
    moveF += mobileCtrl.moveF;
    moveR += mobileCtrl.moveR;
  }

  const baseEyeY = 1.55;
  const len = Math.hypot(moveF, moveR);
  if (len > 0) {
    if (len > 1) {
      moveF /= len;
      moveR /= len;
    }
    const forwardX = -Math.sin(yaw);
    const forwardZ = -Math.cos(yaw);
    const rightX = Math.cos(yaw);
    const rightZ = -Math.sin(yaw);
    const speed = 2.6;
    const nx = camera.position.x + (forwardX * moveF + rightX * moveR) * speed * dt;
    const nz = camera.position.z + (forwardZ * moveF + rightZ * moveR) * speed * dt;
    const limitX = roomW / 2 - 0.55;
    const limitZ = roomD / 2 - 0.55;
    const clampedX = THREE.MathUtils.clamp(nx, -limitX, limitX);
    const clampedZ = THREE.MathUtils.clamp(nz, -limitZ, limitZ);
    if (!collides(clampedX, camera.position.z)) camera.position.x = clampedX;
    if (!collides(camera.position.x, clampedZ)) camera.position.z = clampedZ;
    const prevStep = Math.floor(walkBobPhase / Math.PI);
    walkBobPhase += dt * 9;
    if (Math.floor(walkBobPhase / Math.PI) !== prevStep) {
      labSound.playFootstep(0.85);
    }
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, baseEyeY + Math.sin(walkBobPhase) * 0.025, dt * 12);
  } else {
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, baseEyeY, dt * 8);
  }
}

function getRaycastTargets() {
  if (appState.activeMode === 'titration') return labClickableMeshes;
  if (appState.activeMode === 'reagent') return clickableMeshes;
  return [...clickableMeshes, ...labClickableMeshes];
}

function updateHoverLabel() {
  if (!ui.hoverLabel) return;
  if (teacherCutscene.active || (appState.activeMode !== 'walk' && appState.activeMode !== 'titration' && appState.activeMode !== 'reagent')) {
    ui.hoverLabel.style.display = 'none';
    return;
  }
  const isPointerLocked = document.pointerLockElement === renderer.domElement;
  const ndc =
    (appState.activeMode === 'titration' || appState.activeMode === 'reagent') && hasPointerMoved
      ? lastPointerNdc
      : { x: 0, y: 0 };

  raycaster.setFromCamera(ndc, camera);
  const hits = intersectVisible(getRaycastTargets());
  if (hits.length > 0 && hits[0].object.userData?.label) {
    const label = hits[0].object.userData.label;
    ui.hoverLabel.textContent = appState.isDiscardMode ? `[廃液モード] ${label}` : label;
    ui.hoverLabel.style.display = 'block';
    if (appState.activeMode === 'walk' && isPointerLocked) {
      ui.hoverLabel.style.left = `${window.innerWidth / 2}px`;
      ui.hoverLabel.style.top = `${window.innerHeight / 2}px`;
    } else {
      ui.hoverLabel.style.left = `${lastPointerClient.x}px`;
      ui.hoverLabel.style.top = `${lastPointerClient.y}px`;
    }
  } else {
    ui.hoverLabel.style.display = 'none';
  }
}

function handleWasteDiscard(role) {
  const targetIsBase =
    appState.heldVessel === 'beaker_naoh' ||
    (appState.heldVessel !== 'beaker' && beakerContents.baseMl > 0.05 && beakerContents.acidMl <= 0.05) ||
    (appState.heldVessel !== 'beaker' && appState.selectedTrayKey === 'base' && beakerContents.baseMl > 0.05);
  const kind = targetIsBase ? 'base' : 'acid';
  const vol = targetIsBase ? beakerContents.baseMl : beakerContents.acidMl;
  const beakerSt = getBeakerLiquidState(kind);
  if (vol <= 0.05) {
    showNotice('廃棄するビーカーが空です。');
    return;
  }
  const isAcidWaste = role === 'waste_acid';
  if (targetIsBase) beakerContents.baseMl = 0;
  else beakerContents.acidMl = 0;
  appState.isDiscardMode = false;
  syncBeakerVisuals();
}

function getDilutedHclMolarity() {
  const totalMl = dilutionState.flaskAcidMl + dilutionState.flaskWaterMl;
  if (totalMl <= 0.05 || dilutionState.flaskAcidMl <= 0.05) return 0;
  return (dilutionState.flaskAcidMl * HCL_STOCK_MOLARITY) / totalMl;
}

function handleLabClick(role) {
  if (role === 'stirrer') {
    if (!titrationState.hasStirBar) {
      titrationState.hasStirBar = true;
      labSound.playGlassClink('light');
    } else {
      titrationState.stirrerOn = !titrationState.stirrerOn;
    }
  } else if (role === 'pour_funnel') {
    appState.funnelOnBurette = !appState.funnelOnBurette;
    labSound.playGlassClink('light');
  } else if (role === 'burette') {
    if (!appState.funnelOnBurette) {
      showNotice('先に漏斗をビュレット上部にセットしてください。');
    } else {
      showNotice('NaOH入りのビーカーをドラッグして傾けるとビュレットへ注げます。');
    }
  } else if (role === 'flask') {
    const totalFlaskMl = titrationState.hclMl + titrationState.waterMl + titrationState.naohAddedMl;
    if (totalFlaskMl > 0.05) {
      showNotice(`マイヤーフラスコ（現在 ${totalFlaskMl.toFixed(1)}mL）。指示薬とスターラーを準備して滴定してください。`);
    } else {
      showNotice('マイヤーフラスコは空です。20mLホールピペットで希釈塩酸を移してください。');
    }
  } else if (role === 'pp_dropper') {
    showNotice('フェノールフタレインはドラッグして傾けるとマイヤーフラスコに滴下できます。');
  } else if (role === 'wash_bottle') {
    showNotice('蒸留水洗浄瓶をドラッグして傾けると、水平目線でメスフラスコの標線まで注げます。');
  } else if (role === 'volumetric_flask') {
    const currentTotal = dilutionState.flaskAcidMl + dilutionState.flaskWaterMl;
    if (currentTotal <= 0.05) {
      showNotice('メスフラスコは空です。10mLホールピペットで塩酸を入れ、右の蒸留水をドラッグで傾けて注いでください。');
    } else {
      dilutionState.isSwirling = true;
      dilutionState.mixed = true;
      labSound.playSwirl();
      setTimeout(() => {
        dilutionState.isSwirling = false;
      }, 900);
    }
  } else if (role === 'pipette10' || role === 'pipette10_bulb') {
    showNotice('10mLホールピペットをドラッグして標線まで吸い、そのままメスフラスコへ運んでください。');
  } else if (role === 'pipette20' || role === 'pipette20_bulb') {
    showNotice('20mLホールピペットをドラッグして標線まで吸い、そのままマイヤーフラスコへ運んでください。');
  } else if (role === 'beaker') {
    if (appState.heldVessel === 'beaker') {
      appState.heldVessel = null;
      appState.beakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
      labSound.playGlassClink('normal');
    } else if (placedEquipment.beakerSize !== null) {
      if (appState.heldVessel === 'beaker_naoh') {
        appState.naohBeakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
      }
      appState.heldVessel = 'beaker';
      appState.beakerLocation = 'hand';
      labSound.playGlassClink('light');
    }
    syncBeakerVisuals();
  } else if (role === 'beaker_naoh') {
    if (appState.heldVessel === 'beaker_naoh') {
      appState.heldVessel = null;
      appState.naohBeakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
      labSound.playGlassClink('normal');
    } else if (placedEquipment.beakerNaoh) {
      if (appState.heldVessel === 'beaker') {
        appState.beakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
      }
      appState.heldVessel = 'beaker_naoh';
      appState.naohBeakerLocation = 'hand';
      labSound.playGlassClink('light');
    }
    syncBeakerVisuals();
 } else if (role === 'hand_beaker') {
    if (appState.activeMode !== 'titration' && appState.activeMode !== 'reagent') return;
    if (appState.heldVessel === 'beaker') {
      appState.heldVessel = null;
      appState.beakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
      labSound.playGlassClink('normal');
    } else if (appState.heldVessel === 'beaker_naoh') {
      appState.heldVessel = null;
      appState.naohBeakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
      labSound.playGlassClink('normal');
    }
    syncBeakerVisuals();
  }
  syncTitrationSetupVisuals();
  updateNextGuide();
}

function handleReagentBeakerClick(role) {
  if (role === 'reagent_beaker' && placedEquipment.beakerSize !== null) {
    if (appState.heldVessel === 'beaker_naoh') {
      appState.naohBeakerLocation = 'reagent';
    }
    appState.heldVessel = 'beaker';
    appState.beakerLocation = 'hand';
    labSound.playGlassClink('light');
    syncBeakerVisuals();
  } else if (role === 'reagent_beaker_naoh' && placedEquipment.beakerNaoh) {
    if (appState.heldVessel === 'beaker') {
      appState.beakerLocation = 'reagent';
    }
    appState.heldVessel = 'beaker_naoh';
    appState.naohBeakerLocation = 'hand';
    labSound.playGlassClink('light');
    syncBeakerVisuals();
  } else if (role === 'hand_beaker') {
    if (appState.heldVessel === 'beaker') {
      appState.heldVessel = null;
      appState.beakerLocation = 'reagent';
      labSound.playGlassClink('normal');
      syncBeakerVisuals();
    } else if (appState.heldVessel === 'beaker_naoh') {
      appState.heldVessel = null;
      appState.naohBeakerLocation = 'reagent';
      labSound.playGlassClink('normal');
      syncBeakerVisuals();
    }
  }
}

function checkBeakerForReagent(trayKey) {
  const isBase = trayKey === 'base';
  const name = isBase ? 'NaOH' : '塩酸';
  const installed = isBase ? placedEquipment.beakerNaoh : placedEquipment.beakerSize !== null;
  if (!installed) {
    showNotice(`計量した${name}を入れるビーカーがありません。先に自分のドラフトの引き出しBから${name}用ビーカーを設置して持ってきてください。`);
    return false;
  }
  const here = isBase
    ? appState.heldVessel === 'beaker_naoh' || appState.naohBeakerLocation === 'reagent'
    : appState.heldVessel === 'beaker' || appState.beakerLocation === 'reagent';
  if (!here) {
    showNotice(`${name}用ビーカーが自分のドラフトに置かれたままです。持ってきてから計量してください。`);
    return false;
  }
  return true;
}

function handleTrayClick(trayKey, role) {
  const tray = trays[trayKey];
  if (!tray) return;
  appState.selectedTrayKey = trayKey;

  if (role === 'cap') {
    if (!tray.capOpen && !checkBeakerForReagent(trayKey)) return;
    tray.capOpen = !tray.capOpen;
    labSound.playCap(tray.capOpen);
  } else if (role === 'bottle') {
    if (!checkBeakerForReagent(trayKey)) return;
    if (!tray.capOpen) {
      showNotice(`先に${tray.name}瓶の蓋を開けてください。`);
      return;
    }
    tray.dropperState = 'bottle';
    tray.dropperMl = DROPPER_MAX_ML;
    activeDropperKey = trayKey;
    labSound.playDropperSuck();
  } else if (role === 'dropper') {
    if (tray.dropperState === 'holder') {
      if (!checkBeakerForReagent(trayKey)) return;
      tray.dropperState = 'bottle';
      activeDropperKey = trayKey;
      labSound.playGlassClink('light');
    } else {
      tray.dropperState = 'holder';
      tray.dropperMl = 0;
      activeDropperKey = null;
      labSound.playDropperReturn();
    }
  } else if (role === 'holder') {
    if (tray.dropperState !== 'holder') {
      labSound.playDropperReturn();
    }
    tray.dropperState = 'holder';
    tray.dropperMl = 0;
    activeDropperKey = null;
  } else if (role === 'cylinder') {
    if (tray.dropperState !== 'holder' && tray.dropperMl > 0.05 && tray.dropperState !== 'cylinder') {
      tray.dropperState = 'cylinder';
      activeDropperKey = trayKey;
      showNotice('シリンダー上を長押しすると注ぎます。');
    }
  }
  updateReagentUI();
  updateNextGuide();
}

function onPointerDown(e) {
  labSound.unlock();
  if (teacherCutscene.active || evalCutscene.active || arrestCutscene.active || isExperimentEnded) return;
  if (e.target.closest('button, .drawerItem, #reagentGuide, #vesselActionBar, #nextGuideWrap, #buretteScaleHud, #muteBtn')) return;
  pointerDownPos = { x: e.clientX, y: e.clientY };

  const rect = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((e.clientX - rect.left) / rect.width) * 2 - 1,
    -((e.clientY - rect.top) / rect.height) * 2 + 1
  );
  lastPointerNdc = { x: ndc.x, y: ndc.y };
  lastPointerClient = { x: e.clientX, y: e.clientY };
  hasPointerMoved = true;

  if (appState.activeMode === 'titration') {
    if (appState.isBuretteZoom) {
      draggingStopcock = true;
      stopcockDragStartY = e.clientY;
      stopcockLastY = e.clientY;
      stopcockDragged = false;
      return;
    }
    raycaster.setFromCamera(ndc, camera);
    const hits = intersectVisible(labClickableMeshes);
    const hitRole = hits.length > 0 ? hits[0].object.userData?.labRole : null;

    if (pipetteSession.active) {
      if (pipetteSession.stage === 'wall_touch') return;
      const baseRole = pipetteSession.kind === 'p10' ? 'pipette10' : 'pipette20';

      if (pipetteSession.stage === 'draw') {
        if (hitRole === `${baseRole}_S`) {
          pipetteSession.dragging = true;
          pipetteSession.dragMode = 'valve';
          pipetteSession.valveAction = 'S';
          return;
        }
        if (hitRole === `${baseRole}_E`) {
          pipetteSession.dragging = true;
          pipetteSession.dragMode = 'valve';
          pipetteSession.valveAction = 'E';
          return;
        }
        if (hitRole === `${baseRole}_A`) {
          pipetteSession.dragging = true;
          pipetteSession.dragMode = 'valve';
          pipetteSession.valveAction = 'A';
          return;
        }
        pipetteSession.dragging = true;
        pipetteSession.dragMode = 'move_from_draw';
        pipetteSession.valveAction = null;
        pipetteSession.startX = e.clientX;
        pipetteSession.startY = e.clientY;
        return;
      }
      if (pipetteSession.stage === 'carry') {
        const destRole = pipetteSession.kind === 'p10' ? 'volumetric_flask' : 'flask';
        const srcRole = pipetteSession.kind === 'p10' ? 'beaker' : 'volumetric_flask';
        if (hitRole === destRole) {
          pipetteSession.stage = 'deliver';
          pipetteSession.dragging = false;
          pipetteSession.dragMode = null;
          pipetteSession.valveAction = null;
          return;
        }
        if (hitRole === srcRole) {
          pipetteSession.stage = 'draw';
          pipetteSession.dragging = false;
          pipetteSession.dragMode = null;
          pipetteSession.valveAction = null;
          return;
        }
        pipetteSession.dragging = true;
        pipetteSession.dragMode = 'carry';
        pipetteSession.valveAction = null;
        return;
      }
      if (pipetteSession.stage === 'deliver') {
        if (hitRole === `${baseRole}_E`) {
          pipetteSession.dragging = true;
          pipetteSession.dragMode = 'drain';
          pipetteSession.valveAction = 'E';
          return;
        }
        if (hitRole === `${baseRole}_A`) {
          pipetteSession.dragging = true;
          pipetteSession.dragMode = 'valve';
          pipetteSession.valveAction = 'A';
          return;
        }
        if (hitRole === `${baseRole}_S`) {
          showMessage('排出は横の E バルブを長押ししてください', 1.2);
          return;
        }
        return;
      }
    }

    if (hits.length > 0) {
      const role = hitRole;
      if (role === 'hand_beaker') return;
      if (role === 'stopcock') {
        enterDripView();
        return;
      }
      if (role === 'wash_bottle') {
        if (!placedEquipment.volFlask100) {
          showNotice('先に引き出しBから100mLメスフラスコを設置してください。');
          return;
        }
        if (dilutionState.flaskAcidMl <= 0.05) {
          showNotice('先に10mLホールピペットで塩酸をメスフラスコに入れてから、蒸留水で標線まで希釈してください。');
          return;
        }
        pourDrag.active = true;
        pourDrag.type = 'water_to_volflask';
        pourDrag.startX = e.clientX;
        pourDrag.startY = e.clientY;
        pourDrag.tilt = 0.08;
        pourDrag.movedEnough = true;
        pourDrag.savedCamPos.copy(camera.position);
        pourDrag.savedYaw = yaw;
        pourDrag.savedPitch = pitch;
        return;
      }
      if (role?.startsWith('pipette10')) {
        if (!placedEquipment.volFlask100) {
          showNotice('先に引き出しBから100mLメスフラスコを設置してください。');
          return;
        }
        if (dilutionState.pipette10Ml > 0.05) {
          pipetteSession.active = true;
          pipetteSession.kind = 'p10';
          pipetteSession.dragging = true;
          pipetteSession.valveAction = null;
          enterPipetteCarry('p10');
          updateVesselActionBar();
          updateBuretteScaleHud();
          return;
        }
        if (beakerContents.acidMl <= 0.05) {
          showNotice('ビーカーに塩酸が入っていません。試薬ドラフトで塩酸を計量して持ってきてください。');
          return;
        }
        if (appState.heldVessel === 'beaker') {
          appState.heldVessel = null;
          appState.beakerLocation = 'mine';
          syncBeakerVisuals();
        }
        pipetteSession.active = true;
        pipetteSession.kind = 'p10';
        pipetteSession.stage = 'draw';
        pipetteSession.dragging = false;
        pipetteSession.dragMode = null;
        pipetteSession.valveAction = null;
        labSound.playGlassClink('light');
        updateVesselActionBar();
        updateBuretteScaleHud();
        showMessage('S長押しで吸う / E長押しで出す → 青い標線(10.0mL)に合わせたら右へドラッグ', 3.2);
        return;
      }

      if (role?.startsWith('pipette20')) {
        if (placedEquipment.flaskSize === null) {
          showNotice('先に引き出しBからマイヤーフラスコを設置してください。');
          return;
        }
        if (dilutionState.pipette20Ml > 0.05) {
          pipetteSession.active = true;
          pipetteSession.kind = 'p20';
          pipetteSession.dragging = true;
          pipetteSession.valveAction = null;
          enterPipetteCarry('p20');
          updateVesselActionBar();
          updateBuretteScaleHud();
          return;
        }
        const volFlaskTotal = dilutionState.flaskAcidMl + dilutionState.flaskWaterMl;
        if (volFlaskTotal <= 0.05) {
          showNotice('メスフラスコが空です。先に10mLホールピペットと蒸留水で塩酸を希釈してください。');
          return;
        }
        if (!dilutionState.mixed) {
          showNotice('先に100mLメスフラスコをクリックして振り混ぜ、溶液を均一にしてください。');
          return;
        }
        pipetteSession.active = true;
        pipetteSession.kind = 'p20';
        pipetteSession.stage = 'draw';
        pipetteSession.dragging = false;
        pipetteSession.dragMode = null;
        pipetteSession.valveAction = null;
        labSound.playGlassClink('light');
        updateVesselActionBar();
        updateBuretteScaleHud();
        showMessage('S長押しで吸う / E長押しで出す → 青い標線(20.0mL)に合わせたら左へドラッグ', 3.2);
        return;
      }

      if (role === 'pp_dropper') {
        if (placedEquipment.flaskSize === null) {
          showNotice('先に引き出しBからマイヤーフラスコを設置してください。');
          return;
        }
        pourDrag.active = true;
        pourDrag.type = 'pp_to_flask';
        pourDrag.startX = e.clientX;
        pourDrag.startY = e.clientY;
        pourDrag.tilt = 0.08;
        pourDrag.movedEnough = false;
        pourDrag.savedCamPos.copy(camera.position);
        pourDrag.savedYaw = yaw;
        pourDrag.savedPitch = pitch;
        ppDropTimer = 0.15;
        return;
      }

      if (role === 'beaker_naoh' && appState.heldVessel !== 'beaker_naoh') {
        if (beakerContents.baseMl > 0.05 && placedEquipment.burette && appState.funnelOnBurette) {
          pourDrag.active = true;
          pourDrag.type = 'beaker_to_burette';
          pourDrag.startX = e.clientX;
          pourDrag.startY = e.clientY;
          pourDrag.tilt = 0;
          pourDrag.movedEnough = false;
          pourDrag.savedCamPos.copy(camera.position);
          pourDrag.savedYaw = yaw;
          pourDrag.savedPitch = pitch;
          return;
        }
      }
    }
    mobileCtrl?.tryStartCamSlide(e);
  }

  if (appState.activeMode === 'reagent') {
    raycaster.setFromCamera(ndc, camera);
    const hits = intersectVisible(clickableMeshes);
    if (hits.length > 0) {
      const ud = hits[0].object.userData || {};
      if (appState.isDiscardMode && (ud.role === 'waste_acid' || ud.role === 'waste_base')) {
        handleWasteDiscard(ud.role);
        return;
      }
      if (ud.role === 'reagent_beaker' || ud.role === 'reagent_beaker_naoh' || ud.role === 'hand_beaker') {
        handleReagentBeakerClick(ud.role);
        return;
      }
      if (ud.trayKey && ud.role === 'cylinder') {
        const t = trays[ud.trayKey];
        if (t) {
          appState.selectedTrayKey = ud.trayKey;
          if (t.dropperState !== 'holder' && t.dropperMl > 0.01) {
            if (t.dropperState !== 'cylinder') {
              t.dropperState = 'cylinder';
            }
            appState.isPouring = true;
            activeDropperKey = ud.trayKey;
            updateReagentUI();
            return;
          }
          if (t.volumeMl > 0.05) {
            if (ud.trayKey === 'base') {
              if (!placedEquipment.beakerNaoh) {
                showNotice('先に自分のドラフトの引き出しBからNaOH用ビーカーを設置して持ってきてください。');
                return;
              }
              if (appState.heldVessel === 'beaker_naoh') {
                appState.heldVessel = null;
                appState.naohBeakerLocation = 'reagent';
                syncBeakerVisuals();
              }
              if (appState.naohBeakerLocation !== 'reagent') {
                showNotice('NaOH用ビーカーを試薬ドラフトに持ってきて置いてください。');
                return;
              }
            } else {
              if (placedEquipment.beakerSize === null) {
                showNotice('先に自分のドラフトの引き出しBから塩酸用ビーカーを設置して持ってきてください。');
                return;
              }
              if (appState.heldVessel === 'beaker') {
                appState.heldVessel = null;
                appState.beakerLocation = 'reagent';
                syncBeakerVisuals();
              }
              if (appState.beakerLocation !== 'reagent') {
                showNotice('塩酸用ビーカーを自分のドラフトに置いたままです！持って試薬ドラフトへ来てください。');
                return;
              }
            }
            pourDrag.active = true;
            pourDrag.type = 'cyl_to_beaker';
            pourDrag.trayKey = ud.trayKey;
            pourDrag.startX = e.clientX;
            pourDrag.startY = e.clientY;
            pourDrag.tilt = 0;
            pourDrag.movedEnough = true;
            pourDrag.savedCamPos.copy(camera.position);
            pourDrag.savedYaw = yaw;
            pourDrag.savedPitch = pitch;
            return;
          }
        }
      }
      if (ud.trayKey && ud.role) {
        handleTrayClick(ud.trayKey, ud.role);
        return;
      }
    }
    mobileCtrl?.tryStartCamSlide(e);
  }

  if (appState.activeMode === 'walk') {
    if (e.pointerType === 'touch') {
      mobileCtrl?.handleWalkPointerDown(e);
      return;
    }
    if (document.pointerLockElement !== renderer.domElement && ui.overlay?.style.display === 'none') {
      renderer.domElement.requestPointerLock?.();
    }
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    const hits = intersectVisible(getRaycastTargets());
    if (hits.length > 0 && hits[0].distance < 2.4) {
      const ud = hits[0].object.userData || {};
      if (appState.isDiscardMode && (ud.role === 'waste_acid' || ud.role === 'waste_base')) {
        handleWasteDiscard(ud.role);
        return;
      }
      if (ud.trayKey && ud.role) {
        handleTrayClick(ud.trayKey, ud.role);
        return;
      }
      if (ud.labRole) {
        handleLabClick(ud.labRole);
        return;
      }
    }
    if (appState.fallbackDragLook) {
      appState.isDraggingLook = true;
      appState.lastLookX = e.clientX;
      appState.lastLookY = e.clientY;
    }
  }
}

function onPointerMove(e) {
  if (teacherCutscene.active || arrestCutscene.active) return;
  if (mobileCtrl?.handlePointerMove(e)) return;
  const rect = renderer.domElement.getBoundingClientRect();
  lastPointerNdc = {
    x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
    y: -((e.clientY - rect.top) / rect.height) * 2 + 1
  };
  lastPointerClient = { x: e.clientX, y: e.clientY };
  hasPointerMoved = true;

  if (appState.activeMode === 'walk' && document.pointerLockElement === renderer.domElement) {
    yaw -= e.movementX * 0.0022;
    pitch = THREE.MathUtils.clamp(pitch - e.movementY * 0.0022, -1.2, 1.2);
    return;
  }

  if (pipetteSession.active && pipetteSession.dragging) {
    const isP10 = pipetteSession.kind === 'p10';
    if (pipetteSession.dragMode === 'move_from_draw' && pipetteSession.stage === 'draw') {
      const dx = e.clientX - pipetteSession.startX;
      if (isP10 && dilutionState.pipette10Ml > 0.5 && dx > 45) {
        enterPipetteCarry('p10');
        return;
      }
      if (!isP10 && dilutionState.pipette20Ml > 0.5 && dx < -45) {
        enterPipetteCarry('p20');
        return;
      }
      return;
    }

    if (pipetteSession.dragMode === 'carry' && pipetteSession.stage === 'carry') {
      raycaster.setFromCamera(lastPointerNdc, camera);
      if (raycaster.ray.intersectPlane(_pipettePlane, _pipetteHit)) {
        titrationSetupGroup.worldToLocal(_pipetteHit);
        pipetteSession.carryPos.set(
          THREE.MathUtils.clamp(_pipetteHit.x, -0.35, 0.55),
          THREE.MathUtils.clamp(_pipetteHit.y, 0.18, 0.36),
          0.065
        );
        if (isP10 && pipetteSession.carryPos.x > 0.25) {
          pipetteSession.stage = 'deliver';
          pipetteSession.dragging = false;
          pipetteSession.dragMode = null;
          pipetteSession.valveAction = null;
        } else if (!isP10 && pipetteSession.carryPos.x < 0.13) {
          pipetteSession.stage = 'deliver';
          pipetteSession.dragging = false;
          pipetteSession.dragMode = null;
          pipetteSession.valveAction = null;
        }
      }
      return;
    }
    return;
  }

  if (pourDrag.active) {
    if (pourDrag.type === 'cyl_to_beaker') {
      const leftDx = pourDrag.startX - e.clientX;
      pourDrag.tilt = THREE.MathUtils.clamp(leftDx / 150, 0, 1);
      return;
    }
    const dx = e.clientX - pourDrag.startX;
    const dy = e.clientY - pourDrag.startY;
    const dist = Math.hypot(dx, dy);
    if (dist > 6) pourDrag.movedEnough = true;
    if (pourDrag.movedEnough) {
      const amount = Math.max(Math.abs(dx), Math.abs(dy));
      pourDrag.tilt = THREE.MathUtils.clamp(amount / 120, 0.08, 1);
    }
    return;
  }

  if (draggingStopcock) {
    const dy = e.clientY - stopcockLastY;
    stopcockLastY = e.clientY;
    if (Math.abs(e.clientY - stopcockDragStartY) > 4) stopcockDragged = true;
    if (stopcockDragged && dy !== 0) {
      const pxPerFull = dy > 0 ? STOPCOCK_OPEN_DRAG_PX : STOPCOCK_CLOSE_DRAG_PX;
      const nextOpen = THREE.MathUtils.clamp(
        titrationState.valveTargetOpenness + dy / pxPerFull,
        0,
        1
      );
      if (nextOpen >= 0.04 && !checkFunnelBeforeDrip()) return;
      titrationState.valveTargetOpenness = nextOpen;
      appState.isDripping = titrationState.valveTargetOpenness >= 0.04;
      updateBuretteScaleHud();
    }
    return;
  }

  if (appState.activeMode === 'walk' && appState.isDraggingLook) {
    const dx = e.clientX - appState.lastLookX;
    const dy = e.clientY - appState.lastLookY;
    appState.lastLookX = e.clientX;
    appState.lastLookY = e.clientY;
    yaw -= dx * 0.0055;
    pitch = THREE.MathUtils.clamp(pitch - dy * 0.0055, -1.2, 1.2);
  }
}

function onPointerUp(e) {
  if (teacherCutscene.active || arrestCutscene.active) return;
  if (mobileCtrl?.handlePointerUp(e)) return;
  const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);

  if (pipetteSession.active) {
    pipetteSession.dragging = false;
    pipetteSession.dragMode = null;
    pipetteSession.valveAction = null;
    updatePourStream(false);
    return;
  }

  if (pourDrag.active) {
    const wasTap = moved < 8;
    const prevType = pourDrag.type;
    endPourDrag();
    if (wasTap && prevType === 'beaker_to_burette') {
      handleLabClick('beaker_naoh');
    } else if (wasTap && prevType === 'pp_to_flask') {
      handleLabClick('pp_dropper');
    } else if (wasTap && prevType === 'water_to_volflask') {
      handleLabClick('wash_bottle');
    }
    return;
  }

  if (appState.activeMode === 'titration' && !draggingStopcock && moved < 8) {
    const rect = renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    raycaster.setFromCamera(ndc, camera);
    const hits = intersectVisible(labClickableMeshes);
    if (hits.length > 0 && hits[0].object.userData?.labRole) {
      handleLabClick(hits[0].object.userData.labRole);
    }
  }
  if (draggingStopcock) {
    if (titrationState.valveTargetOpenness < 0.04) {
      closeBuretteValve(false);
    }
    draggingStopcock = false;
    stopcockDragged = false;
    updateBuretteScaleHud();
    return;
  }
  draggingStopcock = false;
  appState.isPouring = false;
  appState.isDripping = false;
  appState.isDraggingLook = false;
}

ui.startBtn?.addEventListener('click', () => {
  labSound.unlock();
  if (ui.overlay) ui.overlay.style.display = 'none';
  setMode('walk');
  if (!mobileCtrl?.isTouchDevice) {
    renderer.domElement.requestPointerLock?.();
  }
});

ui.muteBtn?.addEventListener('click', () => {
  labSound.unlock();
  const muted = labSound.toggleMute();
  if (ui.muteBtn) ui.muteBtn.textContent = muted ? '🔇' : '🔊';
});

ui.nextGuideToggleBtn?.addEventListener('click', () => {
  const isOpen = ui.nextGuideDetail?.classList.toggle('open');
  if (ui.nextGuideToggleBtn) {
    ui.nextGuideToggleBtn.textContent = isOpen ? '閉じる ▴' : '詳細 ▾';
  }
});

ui.openDrawerABtn?.addEventListener('click', () => {
  seedPendingFromPlaced();
  appState.currentDrawer = 'A';
  setMode('drawer');
});
ui.openDrawerBBtn?.addEventListener('click', () => {
  seedPendingFromPlaced();
  appState.currentDrawer = 'B';
  setMode('drawer');
});
ui.tabDrawerA?.addEventListener('click', () => setDrawerTab('A'));
ui.tabDrawerB?.addEventListener('click', () => setDrawerTab('B'));
ui.installEquipmentBtn?.addEventListener('click', () => {
  applyPendingEquipment();
  setMode('titration');
});
ui.btnCloseDrawer?.addEventListener('click', () => setMode('titration'));
ui.exitLabBtn?.addEventListener('click', () => setMode('walk'));
ui.exitDripViewBtn?.addEventListener('click', exitDripView);
ui.scaleCloseBtn?.addEventListener('click', exitDripView);

ui.endExperimentBtn?.addEventListener('click', () => {
  if (isExperimentEnded || evalCutscene.active || arrestCutscene.active) return;
  closeBuretteValve(true);
  if (ui.confirmCallModal) ui.confirmCallModal.style.display = 'flex';
});
ui.confirmCallCancelBtn?.addEventListener('click', () => {
  if (ui.confirmCallModal) ui.confirmCallModal.style.display = 'none';
});
ui.confirmCallYesBtn?.addEventListener('click', startTeacherEvaluation);

ui.shareXBtn?.addEventListener('click', async () => {
  const isPublic =
    window.location.protocol.startsWith('http') &&
    !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname);
  const shareUrl = `${window.location.origin}${window.location.pathname}`;
  const fullText = isPublic ? `${lastShareText}\n${shareUrl}` : lastShareText;

  // スマホ（iOS / Android）：共有メニューからシート画像＋テキストをそのままXへ渡す
  if (lastReportFile && navigator.canShare && navigator.canShare({ files: [lastReportFile] })) {
    try {
      await navigator.share({
        files: [lastReportFile],
        text: fullText
      });
      return;
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
  }

  // PCなど：画像を自動保存＆クリップボードコピーしつつXの投稿画面を開く
  if (lastReportFile) {
    if (navigator.clipboard && window.ClipboardItem) {
      navigator.clipboard.write([new ClipboardItem({ 'image/png': lastReportFile })]).catch(() => {});
    }
    const dlUrl = URL.createObjectURL(lastReportFile);
    const a = document.createElement('a');
    a.href = dlUrl;
    a.download = lastReportFile.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(dlUrl), 3000);
    showMessage('評価シート画像を保存＆コピーしました！Xの画面に貼り付けてください', 4.5);
  }

  const intent = new URL('https://x.com/intent/tweet');
  intent.searchParams.set('text', lastShareText);
  if (isPublic) intent.searchParams.set('url', shareUrl);
  window.open(intent.toString(), '_blank', 'noopener,noreferrer');
});

ui.resetLabBtn?.addEventListener('click', () => {
  if (ui.scoreModal) ui.scoreModal.style.display = 'none';
  if (ui.confirmCallModal) ui.confirmCallModal.style.display = 'none';
  isExperimentEnded = false;
  stirrerUsedDuringTitration = false;
  evalCutscene.active = false;
  evalCutscene.done = false;
  evalCutscene.elapsed = 0;
  arrestCutscene.active = false;
  arrestCutscene.phase = 'idle';
  arrestCutscene.elapsed = 0;
  arrestCutscene.phaseTimer = 0;
  arrestCutscene.cuffsPlayed = false;
  labSound.setSiren(0);
  resetAllCharacters();
  handBeakerShakeTimer = 0;
  spillCooldown = 0;
  handBeaker.position.copy(getHandBeakerHome());
  handBeaker.rotation.set(0, 0, 0);

  resetAllLabState();
  resetAllTrays();
  titrationSetupGroup.userData.volFlaskObj.lastRenderedMl = -1;
  pendingEquipment.clear();
  isVolMeniscusView = false;
  pipette20AcidMl = 0;
  pipette20WaterMl = 0;
  pipetteSession.active = false;
  pipetteSession.stage = 'idle';
  pipetteSession.kind = null;
  pipetteSession.dragging = false;
  pipetteSession.dragMode = null;
  pipetteSession.valveAction = null;
  pipetteSession.bulbDeflate = 0;
  ppDropCount = 0;
  ppDropTimer = 0;
  camera.position.set(myHoodPos.x, 1.55, myHoodPos.z + 2.5);
  yaw = 0;
  pitch = -0.14;
  syncEquipmentPanelUI();
  syncTitrationSetupVisuals();
  setMode('walk');
});

ui.holdBeakerBtn?.addEventListener('click', () => {
  if (placedEquipment.beakerSize === null) return;
  if (appState.heldVessel === 'beaker') {
    appState.heldVessel = null;
    appState.beakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
    labSound.playGlassClink('normal');
    showNotice('塩酸用ビーカーをドラフトに置きました。');
  } else {
    if (appState.heldVessel === 'beaker_naoh') {
      appState.naohBeakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
    }
    appState.heldVessel = 'beaker';
    appState.beakerLocation = 'hand';
    labSound.playGlassClink('light');
    showNotice('塩酸用ビーカーを手に取りました。歩いて移動できます。');
  }
  syncBeakerVisuals();
});
ui.holdNaohBeakerBtn?.addEventListener('click', () => {
  if (!placedEquipment.beakerNaoh) return;
  if (appState.heldVessel === 'beaker_naoh') {
    appState.heldVessel = null;
    appState.naohBeakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
    labSound.playGlassClink('light');
    showNotice('NaOH用ビーカーを手に取りました。歩いて移動できます。');
  } else {
    if (appState.heldVessel === 'beaker') {
      appState.beakerLocation = appState.activeMode === 'reagent' ? 'reagent' : 'mine';
    }
    appState.heldVessel = 'beaker_naoh';
    appState.naohBeakerLocation = 'hand';
    showNotice('NaOH用ビーカーを手に取りました。歩いて移動できます。');
  }
  syncBeakerVisuals();
});
ui.closeVesselBarBtn?.addEventListener('click', () => {
  if (ui.vesselActionBar) ui.vesselActionBar.style.display = 'none';
});

ui.pickAcidBtn?.addEventListener('click', () => focusReagentTray('acid'));
ui.pickBaseBtn?.addEventListener('click', () => focusReagentTray('base'));
ui.meniscusBtn?.addEventListener('click', () => {
  const key = appState.selectedTrayKey;
  const tray = key ? trays[key] : null;
  if (!tray) return;
  appState.isMeniscusView = !appState.isMeniscusView;
  if (!appState.isMeniscusView) {
    camera.position.set(reagentHoodPos.x + tray.xOffset, 1.38, reagentHoodPos.z + 0.72);
    yaw = 0;
    pitch = -0.38;
  }
  updateReagentUI();
});
ui.placeVesselBtn?.addEventListener('click', () => {
  if (appState.heldVessel === 'beaker') {
    appState.heldVessel = null;
    appState.beakerLocation = 'reagent';
    labSound.playGlassClink('normal');
    showNotice('塩酸用ビーカーを試薬保管庫に置きました。');
    syncBeakerVisuals();
  } else if (appState.heldVessel === 'beaker_naoh') {
    appState.heldVessel = null;
    appState.naohBeakerLocation = 'reagent';
    labSound.playGlassClink('normal');
    showNotice('NaOH用ビーカーを試薬保管庫に置きました。');
    syncBeakerVisuals();
  }
});
ui.discardModeBtn?.addEventListener('click', () => {
  appState.isDiscardMode = !appState.isDiscardMode;
  if (appState.isDiscardMode) {
    showNotice('廃液モードON：左の酸性廃液・右の塩基性廃液をタップして廃棄');
  }
  updateReagentUI();
});
ui.bringBackBtn?.addEventListener('click', () => {
  if (placedEquipment.beakerSize === null && !placedEquipment.beakerNaoh) return;
  if (exitReagentToWalk(true)) {
    showNotice('ビーカーを手に持ちました。WASDで自分のドラフトへ歩いてください。');
  }
});
ui.exitReagentBtn?.addEventListener('click', () => {
  exitReagentToWalk(false);
});

for (const el of ui.drawerItems) {
  el.addEventListener('click', () => {
    const item = el.dataset.item;
    const equipKey = DRAWER_TO_EQUIP[item];
    if (!equipKey) {
      titrationState.dummyClicks += 1;
      showTeacherWarning('それは使いません。', false);
      return;
    }
    if (pendingEquipment.has(equipKey)) {
      pendingEquipment.delete(equipKey);
    } else {
      pendingEquipment.add(equipKey);
    }
    syncEquipmentPanelUI();
  });
}

window.addEventListener('keydown', (e) => {
  if (teacherCutscene.active || arrestCutscene.active || evalCutscene.active) return;
  keys[e.code] = true;
  if (e.code === 'Escape') {
    if (appState.activeMode === 'drawer') setMode('titration');
    else if (appState.activeMode === 'titration' && (pipetteSession.active || appState.isBuretteZoom || isVolMeniscusView)) {
      exitDripView();
    }
    else if (appState.activeMode === 'reagent') exitReagentToWalk(false);
    else if (appState.activeMode !== 'walk') setMode('walk');
  } else if (e.code === 'Enter') {
    if (appState.activeMode === 'titration' && pipetteSession.active && pipetteSession.stage === 'draw') {
      const ml = pipetteSession.kind === 'p10' ? dilutionState.pipette10Ml : dilutionState.pipette20Ml;
      if (ml > 0.5) enterPipetteCarry(pipetteSession.kind);
      return;
    }
    enterNearbyHood();
  } else if (e.code === 'KeyM') {
    if (appState.activeMode === 'reagent') ui.meniscusBtn?.click();
    else if (appState.activeMode === 'titration') toggleVolMeniscusView();
  }
});
window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});
window.addEventListener('resize', () => {
  if (mobileCtrl) {
    mobileCtrl.updateResponsiveCamera();
  } else {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
  }
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.domElement.addEventListener('pointerdown', onPointerDown);
window.addEventListener('pointermove', onPointerMove);
window.addEventListener('pointerup', onPointerUp);
window.addEventListener('pointercancel', onPointerUp);

mobileCtrl = initMobileControls({
  camera,
  appState,
  myHoodPos,
  reagentHoodPos,
  ui,
  getLook: () => ({ yaw, pitch }),
  setLook: (nextYaw, nextPitch) => {
    yaw = nextYaw;
    pitch = nextPitch;
  },
  isCutsceneActive: () =>
    teacherCutscene.active || evalCutscene.active || arrestCutscene.active || isExperimentEnded,
  canSlideCamera: () => {
    if (appState.activeMode === 'titration') {
      return (
        !appState.isBuretteZoom &&
        !isVolMeniscusView &&
        !pipetteSession.active &&
        !pourDrag.active &&
        !draggingStopcock
      );
    }
    if (appState.activeMode === 'reagent') {
      return !appState.isMeniscusView && !pourDrag.active && !appState.isPouring;
    }
    return false;
  },
  enterNearbyHood,
  tapWorldInWalk
});

initBuretteScaleTicks();
syncEquipmentPanelUI();
syncTitrationSetupVisuals();
updateNextGuide();
setMode('walk');

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (messageTimer > 0) {
    messageTimer -= dt;
    if (messageTimer <= 0) {
      ui.msg?.classList.remove('show');
      if (ui.msg) ui.msg.style.display = 'none';
    }
  }
  if (titrationState.flashPinkTimer > 0) {
    titrationState.flashPinkTimer = Math.max(0, titrationState.flashPinkTimer - dt);
    syncTitrationSetupVisuals();
  }
  if (titrationState.stirrerOn && titrationState.hasStirBar) {
    titrationSetupGroup.userData.stirBar.rotation.y += dt * 28;
  }

 if (spillCooldown > 0) spillCooldown = Math.max(0, spillCooldown - dt);
  if (handBeakerShakeTimer > 0) {
    handBeakerShakeTimer = Math.max(0, handBeakerShakeTimer - dt);
    handBeaker.position.set(0.14, -0.18 + Math.sin(elapsed * 42) * 0.03, -0.58);
    handBeaker.rotation.set(-0.68, 0, 0.92);
  } else {
    handBeaker.position.lerp(getHandBeakerHome(), Math.min(1, dt * 12));
    handBeaker.rotation.x = THREE.MathUtils.lerp(handBeaker.rotation.x, 0, Math.min(1, dt * 12));
    handBeaker.rotation.z = THREE.MathUtils.lerp(handBeaker.rotation.z, 0, Math.min(1, dt * 12));
  }

  updateCharacters(dt, elapsed);
  updateExitDoor(dt);
  updateSpillFx(dt);

  const inCutscene =
    updateArrestCutscene(dt, elapsed) ||
    updateEvalCutscene(dt, elapsed) ||
    updateTeacherCutscene(dt);
  if (!inCutscene) {
    updatePlayerMovement(dt);
    checkBeakerSpillCollision();
    checkAllEvacuatedTrigger();
    updatePipetteSession(dt);
    updatePourDrag(dt);
    updateMeniscusCamera(dt);
    updateHoodPrompt();
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
  }

  updateBuretteFlow(dt);
  updateTrayVisuals(dt, elapsed);
  updateHoverLabel();
  mobileCtrl?.updateUI();

  const isTitle = ui.overlay && ui.overlay.style.display !== 'none';
  if (isTitle) {
    labSound.setHoodAmbience(0);
    labSound.setStirrer(0);
    labSound.setPourIntensity(0);
    labSound.setPipetteState(null);
    labSound.setSiren(0);
  } else {
    // ドラフト排気音：近づくと聞こえ、約4m離れると完全に無音へ減衰
    const nearDist = Math.min(getHoodDistance(myHoodPos), getHoodDistance(reagentHoodPos));
    const hoodLinear =
      appState.activeMode === 'titration' || appState.activeMode === 'reagent'
        ? 1.0
        : THREE.MathUtils.clamp(1 - (nearDist - 1.0) / 3.2, 0, 1);
    labSound.setHoodAmbience(hoodLinear * hoodLinear);

    // スターラー回転音：自分のドラフトから離れると自然に減衰
    let stirrerLevel = 0;
    if (titrationState.stirrerOn && titrationState.hasStirBar && !isExperimentEnded) {
      if (appState.activeMode === 'titration' || appState.activeMode === 'drawer') {
        stirrerLevel = 1.0;
      } else {
        const myDist = getHoodDistance(myHoodPos);
        const sLinear = THREE.MathUtils.clamp(1 - (myDist - 1.0) / 3.0, 0, 1);
        stirrerLevel = sLinear * sLinear;
      }
    }
    labSound.setStirrer(stirrerLevel);

    // 注水・連続流
    let pourLevel = 0;
    if (!isExperimentEnded) {
      if (titrationState.valveOpenness >= 0.62 && titrationState.buretteNaohMl > 0.001) {
        pourLevel = 0.35 + ((titrationState.valveOpenness - 0.62) / 0.38) * 0.55;
      } else if (pourStream.visible && !pipetteSession.active) {
        pourLevel = 0.72;
      }
    }
    labSound.setPourIntensity(pourLevel);

    // ホールピペット（A: 空気抜き / S: 吸う / E: 出す）
    let pipAudioMode = null;
    if (!isExperimentEnded && pipetteSession.active && pipetteSession.dragging) {
      const act = pipetteSession.valveAction;
      const isP10 = pipetteSession.kind === 'p10';
      if (act === 'A' && pipetteSession.bulbDeflate < 0.98) {
        pipAudioMode = 'air';
      } else if (act === 'S' && pipetteSession.stage === 'draw') {
        const hasSource = isP10
          ? beakerContents.acidMl > 0.01 && dilutionState.pipette10Ml < PIPETTE_10_ML * 1.11
          : dilutionState.flaskAcidMl + dilutionState.flaskWaterMl > 0.01 &&
            dilutionState.pipette20Ml < PIPETTE_20_ML * 1.11;
        if (hasSource) pipAudioMode = 'suck';
      } else if (act === 'E' && (pipetteSession.stage === 'draw' || pipetteSession.stage === 'deliver')) {
        const hasLiquid = isP10 ? dilutionState.pipette10Ml > 0.01 : dilutionState.pipette20Ml > 0.01;
        if (hasLiquid) pipAudioMode = 'drain';
      }
    }
    labSound.setPipetteState(pipAudioMode);
    labSound.update(dt);
  }

  renderer.render(scene, camera);
}
animate();
