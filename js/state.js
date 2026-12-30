export const myHoodPos = { x: -0.6, z: 2.6 };
export const reagentHoodPos = { x: 2.4, z: 2.6 };

export const HCL_STOCK_MOLARITY = 1.00; // 1.00 mol/L（10倍希釈→20mL採取で理想当量点 20.00 mL）
export const NAOH_NOMINAL_MOLARITY = 0.1;
export const VOL_FLASK_TARGET_ML = 100.0;
export const PIPETTE_10_ML = 10.0;
export const PIPETTE_20_ML = 20.0;
export const MAX_WATER_ML = 100;
export const BURETTE_MAX_ML = 25;

export const MAX_CYL_ML = 25;
export const CYL_INNER_H = 0.24;
export const MENISCUS_DEPTH = 0.002;
export const DROPPER_MAX_ML = 3.0;
export const DROPPER_LIQ_H = 0.11;

export const appState = {
  activeMode: 'walk',
  currentDrawer: 'A',
  selectedTrayKey: null,
  isMeniscusView: false,
  isBuretteZoom: false,
  isScaleHudVisible: false,
  isPouring: false,
  isDripping: false,
  isDiscardMode: false,
  dripHoldTimer: 0,
  fallbackDragLook: true,
  isDraggingLook: false,
  lastLookX: 0,
  lastLookY: 0,
  isCrouching: false,
  beakerLocation: 'mine', // 'mine' | 'reagent' | 'hand'
  naohBeakerLocation: 'mine', // 'mine' | 'reagent' | 'hand'
  heldVessel: null, // null | 'beaker' | 'beaker_naoh'
  funnelOnBurette: false,
  warningUntil: 0,
  warningReturnMode: 'titration'
};

export const pendingEquipment = new Set();

export const placedEquipment = {
  stirrer: false,
  stirbar: false,
  burette: false,
  volFlask100: false,
  pipette10: false,
  pipette20: false,
  flaskSize: null, // 50 | 100（ドラフト固定）
  ppDropper: false,
  pourFunnel: false,
  beakerSize: null, // 50 | 100 | 200（塩酸用・運搬可能）
  beakerNaoh: false // NaOH用ビーカー（運搬可能）
};

export const beakerContents = {
  acidMl: 0,
  baseMl: 0
};

export const dilutionState = {
  active: false,
  zoomed: false,
  pipette10Ml: 0,
  pipette20Ml: 0,
  flaskAcidMl: 0,
  flaskWaterMl: 0,
  holdingWater: false,
  completed: false,
  transferredToFlaskMl: 0,
  activePipetteAnim: null, // null | 'p10_draw' | 'p10_deliver' | 'p20_draw' | 'p20_deliver'
  p10BulbPrimed: false,
  p20BulbPrimed: false,
  swirlProgress: 0,
  isSwirling: false,
  mixed: false,
  delivered20ToFlask: false
};

export const titrationState = {
  prepared: false,
  hclMl: 0,
  waterMl: 0,
  hclMoles: 0,
  hasIndicator: false,
  hasStirBar: false,
  stirrerOn: false,
  buretteFilled: false,
  buretteNaohMl: 0,
  naohAddedMl: 0,
  stirSpin: 0,
  flashPinkTimer: 0,
  flashPinkDuration: 0.4,
  valveTargetOpenness: 0,
  valveOpenness: 0,
  pendingDropProgress: 0,
  stopcockSpinAnim: 0,
  safetyPenalty: 0,
  dummyClicks: 0,
  wasteErrors: 0,
  cleanupErrors: 0,
  spillStudentCount: 0,
  spillTeacherCount: 0
};

export function resetAllLabState() {
  pendingEquipment.clear();
  placedEquipment.stirrer = false;
  placedEquipment.stirbar = false;
  placedEquipment.burette = false;
  placedEquipment.volFlask100 = false;
  placedEquipment.pipette10 = false;
  placedEquipment.pipette20 = false;
  placedEquipment.flaskSize = null;
  placedEquipment.ppDropper = false;
  placedEquipment.pourFunnel = false;
  placedEquipment.beakerSize = null;
  placedEquipment.beakerNaoh = false;

  beakerContents.acidMl = 0;
  beakerContents.baseMl = 0;

  dilutionState.active = false;
  dilutionState.zoomed = false;
  dilutionState.pipette10Ml = 0;
  dilutionState.pipette20Ml = 0;
  dilutionState.flaskAcidMl = 0;
  dilutionState.flaskWaterMl = 0;
  dilutionState.holdingWater = false;
  dilutionState.completed = false;
  dilutionState.transferredToFlaskMl = 0;
  dilutionState.activePipetteAnim = null;
  dilutionState.p10BulbPrimed = false;
  dilutionState.p20BulbPrimed = false;
  dilutionState.swirlProgress = 0;
  dilutionState.isSwirling = false;
  dilutionState.mixed = false;
  dilutionState.delivered20ToFlask = false;

  titrationState.prepared = false;
  titrationState.hclMl = 0;
  titrationState.waterMl = 0;
  titrationState.hclMoles = 0;
  titrationState.hasIndicator = false;
  titrationState.hasStirBar = false;
  titrationState.stirrerOn = false;
  titrationState.buretteFilled = false;
  titrationState.buretteNaohMl = 0;
  titrationState.naohAddedMl = 0;
  titrationState.stirSpin = 0;
  titrationState.flashPinkTimer = 0;
  titrationState.flashPinkDuration = 0.4;
  titrationState.valveTargetOpenness = 0;
  titrationState.valveOpenness = 0;
  titrationState.pendingDropProgress = 0;
  titrationState.stopcockSpinAnim = 0;
  titrationState.safetyPenalty = 0;
  titrationState.dummyClicks = 0;
  titrationState.wasteErrors = 0;
  titrationState.cleanupErrors = 0;
  titrationState.spillStudentCount = 0;
  titrationState.spillTeacherCount = 0;

  appState.selectedTrayKey = null;
  appState.isMeniscusView = false;
  appState.isBuretteZoom = false;
  appState.isScaleHudVisible = false;
  appState.isPouring = false;
  appState.isDripping = false;
  appState.isDiscardMode = false;
  appState.isCrouching = false;
  appState.beakerLocation = 'mine';
  appState.naohBeakerLocation = 'mine';
  appState.heldVessel = null;
  appState.funnelOnBurette = false;
}

export function calcPH() {
  if (!titrationState.prepared || titrationState.hclMoles <= 0) return null;
  const totalL = (titrationState.hclMl + titrationState.waterMl + titrationState.naohAddedMl) / 1000;
  if (totalL <= 0) return null;
  const naohMoles = (titrationState.naohAddedMl / 1000) * NAOH_NOMINAL_MOLARITY;
  const diff = titrationState.hclMoles - naohMoles;
  if (Math.abs(diff) < 1e-12) return 7.0;
  if (diff > 0) return Math.max(0, Math.min(14, -Math.log10(diff / totalL)));
  return Math.max(0, Math.min(14, 14 + Math.log10(-diff / totalL)));
}
export function calcNeutralizationRatio() {
  if (!titrationState.prepared || titrationState.hclMoles <= 0) return 0;
  const naohMoles = (titrationState.naohAddedMl / 1000) * NAOH_NOMINAL_MOLARITY;
  return naohMoles / titrationState.hclMoles;
}

export function calcActualEquivalenceMl() {
  if (!titrationState.prepared || titrationState.hclMoles <= 0) return null;
  return (titrationState.hclMoles / NAOH_NOMINAL_MOLARITY) * 1000;
}