import * as THREE from 'three';

export function initMobileControls({
  camera,
  appState,
  myHoodPos,
  reagentHoodPos,
  ui,
  getLook,
  setLook,
  isCutsceneActive,
  canSlideCamera,
  enterNearbyHood,
  tapWorldInWalk
}) {
  const isTouchDevice =
    window.matchMedia('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0;

  const state = {
    moveF: 0,
    moveR: 0
  };

  // ===== 歩行用タッチUIを生成 =====
  const walkWrap = document.createElement('div');
  walkWrap.id = 'mobileWalkControls';

  const joyZone = document.createElement('div');
  joyZone.id = 'mobileJoyZone';
  const joyKnob = document.createElement('div');
  joyKnob.id = 'mobileJoyKnob';
  joyZone.appendChild(joyKnob);

  const crouchBtn = document.createElement('button');
  crouchBtn.id = 'mobileCrouchBtn';
  crouchBtn.type = 'button';
  crouchBtn.textContent = 'しゃがむ';

  walkWrap.append(joyZone, crouchBtn);
  document.body.appendChild(walkWrap);

  // ===== ドラフト・試薬保管庫の横スライドガイド =====
  const slideHint = document.createElement('div');
  slideHint.id = 'mobileSlideHint';
  slideHint.innerHTML =
    '<div id="mobileSlideHintText">◀ 横スワイプで左右を見る ▶</div>' +
    '<div id="mobileSlideTrack"><div id="mobileSlideThumb"></div></div>';
  document.body.appendChild(slideHint);
  const slideThumb = slideHint.querySelector('#mobileSlideThumb');

  const isPortraitOrNarrow = () =>
    window.innerHeight > window.innerWidth || window.innerWidth <= 820;

  const shouldUseTouchUI = () => isTouchDevice || window.innerWidth <= 820;

  // ===== 縦画面用カメラFOV調整 =====
  function updateResponsiveCamera() {
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    if (aspect < 0.78) {
      camera.fov = 75;
    } else if (aspect < 1.0) {
      camera.fov = 68;
    } else {
      camera.fov = 60;
    }
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }

  // ===== ジョイスティック制御（マルチタッチ独立） =====
  const joy = {
    pointerId: null,
    centerX: 0,
    centerY: 0,
    maxR: 40
  };

  function resetJoy() {
    joy.pointerId = null;
    state.moveF = 0;
    state.moveR = 0;
    joyKnob.style.transform = 'translate(0px, 0px)';
  }

  function updateJoyFromPoint(clientX, clientY) {
    let dx = clientX - joy.centerX;
    let dy = clientY - joy.centerY;
    const dist = Math.hypot(dx, dy);
    if (dist > joy.maxR) {
      dx = (dx / dist) * joy.maxR;
      dy = (dy / dist) * joy.maxR;
    }
    joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const dead = 0.14;
    const rx = dx / joy.maxR;
    const ry = -dy / joy.maxR;
    state.moveR = Math.abs(rx) < dead ? 0 : rx;
    state.moveF = Math.abs(ry) < dead ? 0 : ry;
  }

  joyZone.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    if (joy.pointerId !== null) return;
    const rect = joyZone.getBoundingClientRect();
    joy.pointerId = e.pointerId;
    joy.centerX = rect.left + rect.width / 2;
    joy.centerY = rect.top + rect.height / 2;
    joyZone.setPointerCapture?.(e.pointerId);
    updateJoyFromPoint(e.clientX, e.clientY);
  });

  joyZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joy.pointerId) return;
    e.stopPropagation();
    e.preventDefault();
    updateJoyFromPoint(e.clientX, e.clientY);
  });

  const onJoyEnd = (e) => {
    if (e.pointerId !== joy.pointerId) return;
    e.stopPropagation();
    resetJoy();
  };
  joyZone.addEventListener('pointerup', onJoyEnd);
  joyZone.addEventListener('pointercancel', onJoyEnd);

  // ===== しゃがみ切替 =====
  crouchBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    if (appState.activeMode !== 'walk' || isCutsceneActive()) return;
    appState.isCrouching = !appState.isCrouching;
    crouchBtn.classList.toggle('active', appState.isCrouching);
    crouchBtn.textContent = appState.isCrouching ? '立つ' : 'しゃがむ';
  });

  // ===== ドラフト接近プロンプトのタップ開始 =====
  ui.modeBanner?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (appState.activeMode !== 'walk' || isCutsceneActive()) return;
    enterNearbyHood();
  });

  // ===== 歩行時の視点ドラッグ（マルチタッチ対応） =====
  const walkLook = {
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false
  };

  function handleWalkPointerDown(e) {
    if (walkLook.active) return;
    walkLook.active = true;
    walkLook.pointerId = e.pointerId;
    walkLook.startX = e.clientX;
    walkLook.startY = e.clientY;
    walkLook.lastX = e.clientX;
    walkLook.lastY = e.clientY;
    walkLook.moved = false;
  }

  // ===== ドラフト・試薬保管庫の横カメラスライド =====
  const camSlide = {
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    moved: false
  };

  function getSlideBounds() {
    if (appState.activeMode === 'titration') {
      return {
        minX: myHoodPos.x - 0.44,
        maxX: myHoodPos.x + 0.58,
        speedScale: 1.05
      };
    }
    if (appState.activeMode === 'reagent') {
      return {
        minX: reagentHoodPos.x - 0.85,
        maxX: reagentHoodPos.x + 0.85,
        speedScale: 1.35
      };
    }
    return null;
  }

  function tryStartCamSlide(e) {
    if (!shouldUseTouchUI() && !isPortraitOrNarrow()) return false;
    if (!canSlideCamera()) return false;
    if (camSlide.active) return false;
    camSlide.active = true;
    camSlide.pointerId = e.pointerId;
    camSlide.startX = e.clientX;
    camSlide.startY = e.clientY;
    camSlide.lastX = e.clientX;
    camSlide.moved = false;
    return true;
  }

  function handlePointerMove(e) {
    // 1) 歩行中の視点ドラッグ
    if (walkLook.active && e.pointerId === walkLook.pointerId) {
      const dx = e.clientX - walkLook.lastX;
      const dy = e.clientY - walkLook.lastY;
      walkLook.lastX = e.clientX;
      walkLook.lastY = e.clientY;
      if (Math.hypot(e.clientX - walkLook.startX, e.clientY - walkLook.startY) > 8) {
        walkLook.moved = true;
      }
      const { yaw, pitch } = getLook();
      setLook(
        yaw - dx * 0.0052,
        THREE.MathUtils.clamp(pitch - dy * 0.0046, -1.2, 1.2)
      );
      return true;
    }

    // 2) ドラフト / 試薬保管庫のカメラスライド
    if (camSlide.active && e.pointerId === camSlide.pointerId) {
      if (!canSlideCamera()) {
        camSlide.active = false;
        camSlide.pointerId = null;
        camSlide.moved = false;
        return false;
      }
      const totalDx = e.clientX - camSlide.startX;
      const totalDy = e.clientY - camSlide.startY;
      if (!camSlide.moved && Math.abs(totalDx) > 8 && Math.abs(totalDx) > Math.abs(totalDy) * 0.75) {
        camSlide.moved = true;
      }
      if (camSlide.moved) {
        const bounds = getSlideBounds();
        if (bounds) {
          const dx = e.clientX - camSlide.lastX;
          const worldStep = -(dx / Math.max(280, window.innerWidth)) * bounds.speedScale;
          camera.position.x = THREE.MathUtils.clamp(
            camera.position.x + worldStep,
            bounds.minX,
            bounds.maxX
          );
          updateSlideThumb();
        }
      }
      camSlide.lastX = e.clientX;
      return camSlide.moved;
    }

    return false;
  }

  function handlePointerUp(e) {
    // 1) 歩行中の視点ドラッグ終了
    if (walkLook.active && e.pointerId === walkLook.pointerId) {
      const wasTap = !walkLook.moved && e.type !== 'pointercancel';
      walkLook.active = false;
      walkLook.pointerId = null;
      walkLook.moved = false;
      if (wasTap && appState.activeMode === 'walk' && !isCutsceneActive()) {
        tapWorldInWalk(e);
      }
      return true;
    }

    // 2) カメラスライド終了（実際にスライドしたときだけクリックを抑制）
    if (camSlide.active && e.pointerId === camSlide.pointerId) {
      const wasSlide = camSlide.moved;
      camSlide.active = false;
      camSlide.pointerId = null;
      camSlide.moved = false;
      return wasSlide;
    }

    return false;
  }

  function updateSlideThumb() {
    const bounds = getSlideBounds();
    if (!bounds || !slideThumb) return;
    const ratio = THREE.MathUtils.clamp(
      (camera.position.x - bounds.minX) / Math.max(0.001, bounds.maxX - bounds.minX),
      0,
      1
    );
    slideThumb.style.left = `${(10 + ratio * 80).toFixed(1)}%`;
  }

  let prevWalkShow = false;
  let prevSlideShow = false;

  function updateUI() {
    const overlayVisible = ui.overlay && ui.overlay.style.display !== 'none';
    const showWalk =
      shouldUseTouchUI() &&
      !overlayVisible &&
      !isCutsceneActive() &&
      appState.activeMode === 'walk';

    if (showWalk !== prevWalkShow) {
      prevWalkShow = showWalk;
      walkWrap.classList.toggle('show', showWalk);
      if (!showWalk) {
        resetJoy();
        walkLook.active = false;
        walkLook.pointerId = null;
      }
    }

    if (showWalk) {
      crouchBtn.classList.toggle('active', appState.isCrouching);
      crouchBtn.textContent = appState.isCrouching ? '立つ' : 'しゃがむ';
    }

    const showSlide =
      (shouldUseTouchUI() || isPortraitOrNarrow()) &&
      !overlayVisible &&
      !isCutsceneActive() &&
      canSlideCamera();

    if (showSlide !== prevSlideShow) {
      prevSlideShow = showSlide;
      slideHint.classList.toggle('show', showSlide);
    }
    if (showSlide) {
      updateSlideThumb();
    }
  }

  // スマホ時のスタート画面文言をタッチ向けに調整
  if (isTouchDevice && ui.overlay) {
    const p = ui.overlay.querySelector('p');
    if (p) {
      p.innerHTML =
        '左下スティックで移動・画面ドラッグで視点回転<br>ドラフト内は横スワイプで左右の器具を見られます';
    }
  }

  updateResponsiveCamera();

  return {
    isTouchDevice,
    get moveF() {
      return state.moveF;
    },
    get moveR() {
      return state.moveR;
    },
    updateResponsiveCamera,
    updateUI,
    handleWalkPointerDown,
    tryStartCamSlide,
    handlePointerMove,
    handlePointerUp
  };
}