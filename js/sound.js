class LabSoundEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.whiteBuffer = null;
    this.pinkBuffer = null;
    this.muted = false;
    this.unlocked = false;

    this.hoodGain = null;
    this.stirrerGain = null;

    this.pourGain = null;
    this.pourLowFilter = null;
    this.pourHighFilter = null;
    this.pourLevel = 0;
    this.pourBubbleTimer = 0;

    this.pipetteGain = null;
    this.pipetteFilter = null;
    this.pipetteMode = null; // null | 'air' | 'suck' | 'drain'
    this.pipetteBubbleTimer = 0;

    this.lastDropTime = 0;

    this.sirenOsc = null;
    this.sirenGain = null;
    this.sirenActive = false;
    this.sirenTimer = 0;
    this.sirenHigh = true;
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.85;
      this.masterGain.connect(this.ctx.destination);

      this.whiteBuffer = this._createWhiteNoiseBuffer(2.0);
      this.pinkBuffer = this._createPinkNoiseBuffer(2.5);
      this._initContinuousLoops();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime, 0.03);
    }
    return this.muted;
  }

  _createWhiteNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _createPinkNoiseBuffer(seconds) {
    const sampleRate = this.ctx.sampleRate;
    const len = Math.floor(sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, len, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  _makeLoopingNoise(buffer) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start();
    return src;
  }

  _initContinuousLoops() {
    // 1) ドラフト排気音（低いゴーッ）
    const hoodSrc = this._makeLoopingNoise(this.pinkBuffer);
    const hoodFilter = this.ctx.createBiquadFilter();
    hoodFilter.type = 'lowpass';
    hoodFilter.frequency.value = 185;
    hoodFilter.Q.value = 0.6;
    this.hoodGain = this.ctx.createGain();
    this.hoodGain.gain.value = 0;
    hoodSrc.connect(hoodFilter);
    hoodFilter.connect(this.hoodGain);
    this.hoodGain.connect(this.masterGain);

    // 2) スターラー回転音（控えめな低いモーター＋静かな攪拌子の回転音）
    this.stirrerGain = this.ctx.createGain();
    this.stirrerGain.gain.value = 0;
    this.stirrerGain.connect(this.masterGain);

    const motorOsc = this.ctx.createOscillator();
    motorOsc.type = 'sine';
    motorOsc.frequency.value = 64;
    const motorSubGain = this.ctx.createGain();
    motorSubGain.gain.value = 0.28;
    motorOsc.connect(motorSubGain);
    motorSubGain.connect(this.stirrerGain);
    motorOsc.start();

    const rattleSrc = this._makeLoopingNoise(this.pinkBuffer);
    const rattleFilter = this.ctx.createBiquadFilter();
    rattleFilter.type = 'bandpass';
    rattleFilter.frequency.value = 720;
    rattleFilter.Q.value = 2.6;
    const rattleGain = this.ctx.createGain();
    rattleGain.gain.value = 0.18;

    const rattleLfo = this.ctx.createOscillator();
    rattleLfo.frequency.value = 12.0;
    const rattleLfoDepth = this.ctx.createGain();
    rattleLfoDepth.gain.value = 0.11;
    rattleLfo.connect(rattleLfoDepth);
    rattleLfoDepth.connect(rattleGain.gain);
    rattleLfo.start();

    rattleSrc.connect(rattleFilter);
    rattleFilter.connect(rattleGain);
    rattleGain.connect(this.stirrerGain);

    // 3) 液体注水ベース（ピンクノイズの2帯域ブレンド）
    this.pourGain = this.ctx.createGain();
    this.pourGain.gain.value = 0;
    this.pourGain.connect(this.masterGain);

    const pourLowSrc = this._makeLoopingNoise(this.pinkBuffer);
    this.pourLowFilter = this.ctx.createBiquadFilter();
    this.pourLowFilter.type = 'bandpass';
    this.pourLowFilter.frequency.value = 480;
    this.pourLowFilter.Q.value = 1.4;
    const pourLowGain = this.ctx.createGain();
    pourLowGain.gain.value = 0.65;
    pourLowSrc.connect(this.pourLowFilter);
    this.pourLowFilter.connect(pourLowGain);
    pourLowGain.connect(this.pourGain);

    const pourHighSrc = this._makeLoopingNoise(this.pinkBuffer);
    this.pourHighFilter = this.ctx.createBiquadFilter();
    this.pourHighFilter.type = 'bandpass';
    this.pourHighFilter.frequency.value = 1450;
    this.pourHighFilter.Q.value = 2.0;
    const pourHighGain = this.ctx.createGain();
    pourHighGain.gain.value = 0.35;
    pourHighSrc.connect(this.pourHighFilter);
    this.pourHighFilter.connect(pourHighGain);
    pourHighGain.connect(this.pourGain);

    // 4) ホールピペット（A: 空気抜き / S: 吸い上げ / E: 細い排出）
    const pipSrc = this._makeLoopingNoise(this.pinkBuffer);
    this.pipetteFilter = this.ctx.createBiquadFilter();
    this.pipetteFilter.type = 'bandpass';
    this.pipetteFilter.frequency.value = 900;
    this.pipetteFilter.Q.value = 2.2;
    this.pipetteGain = this.ctx.createGain();
    this.pipetteGain.gain.value = 0;
    pipSrc.connect(this.pipetteFilter);
    this.pipetteFilter.connect(this.pipetteGain);
    this.pipetteGain.connect(this.masterGain);

    // 5) パトカーのサイレン（ピーポー）
    this.sirenOsc = this.ctx.createOscillator();
    this.sirenOsc.type = 'triangle';
    this.sirenOsc.frequency.value = 960;
    const sirenFilter = this.ctx.createBiquadFilter();
    sirenFilter.type = 'lowpass';
    sirenFilter.frequency.value = 1800;
    this.sirenGain = this.ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenOsc.connect(sirenFilter);
    sirenFilter.connect(this.sirenGain);
    this.sirenGain.connect(this.masterGain);
    this.sirenOsc.start();
  }

  setHoodAmbience(level) {
    if (!this.ctx || !this.hoodGain) return;
    const clamped = Math.max(0, Math.min(1, level));
    this.hoodGain.gain.setTargetAtTime(clamped * 0.055, this.ctx.currentTime, 0.2);
  }

  // スターラーの強さ（0〜1：距離減衰にも対応）
  setStirrer(level) {
    if (!this.ctx || !this.stirrerGain) return;
    const clamped = typeof level === 'boolean' ? (level ? 1 : 0) : Math.max(0, Math.min(1, level));
    this.stirrerGain.gain.setTargetAtTime(clamped * 0.032, this.ctx.currentTime, 0.08);
  }

  setPourIntensity(level) {
    this.pourLevel = Math.max(0, Math.min(1, level));
    if (!this.ctx || !this.pourGain) return;
    this.pourGain.gain.setTargetAtTime(this.pourLevel * 0.095, this.ctx.currentTime, 0.05);
    if (this.pourLevel > 0.01) {
      this.pourLowFilter.frequency.setTargetAtTime(420 + this.pourLevel * 240, this.ctx.currentTime, 0.08);
      this.pourHighFilter.frequency.setTargetAtTime(1250 + this.pourLevel * 550, this.ctx.currentTime, 0.08);
    }
  }

  setPipetteState(mode) {
    this.pipetteMode = mode;
    if (!this.ctx || !this.pipetteGain || !this.pipetteFilter) return;
    const now = this.ctx.currentTime;
    if (mode === 'air') {
      this.pipetteFilter.frequency.setTargetAtTime(1550, now, 0.04);
      this.pipetteFilter.Q.setTargetAtTime(1.4, now, 0.04);
      this.pipetteGain.gain.setTargetAtTime(0.085, now, 0.03);
    } else if (mode === 'suck') {
      this.pipetteFilter.frequency.setTargetAtTime(620, now, 0.05);
      this.pipetteFilter.Q.setTargetAtTime(2.8, now, 0.05);
      this.pipetteGain.gain.setTargetAtTime(0.068, now, 0.04);
    } else if (mode === 'drain') {
      this.pipetteFilter.frequency.setTargetAtTime(980, now, 0.05);
      this.pipetteFilter.Q.setTargetAtTime(2.4, now, 0.05);
      this.pipetteGain.gain.setTargetAtTime(0.055, now, 0.04);
    } else {
      this.pipetteGain.gain.setTargetAtTime(0, now, 0.04);
    }
  }

  // 注水・ピペット中の細かい気泡音（液体感の演出）
  update(dt) {
    if (!this.ctx || this.muted) return;

    if (this.pourLevel > 0.05) {
      this.pourBubbleTimer -= dt;
      if (this.pourBubbleTimer <= 0) {
        this._playLiquidBubble(this.pourLevel, 380, 980, 0.045);
        this.pourBubbleTimer = 0.032 + Math.random() * 0.048;
      }
    } else {
      this.pourBubbleTimer = 0;
    }

    if (this.pipetteMode === 'suck' || this.pipetteMode === 'drain') {
      this.pipetteBubbleTimer -= dt;
      if (this.pipetteBubbleTimer <= 0) {
        if (this.pipetteMode === 'suck') {
          this._playLiquidBubble(0.55, 320, 620, 0.022);
          this.pipetteBubbleTimer = 0.075 + Math.random() * 0.06;
        } else {
          this._playLiquidBubble(0.65, 580, 1180, 0.028);
          this.pipetteBubbleTimer = 0.055 + Math.random() * 0.055;
        }
      }
    } else {
      this.pipetteBubbleTimer = 0;
    }

    if (this.sirenActive && this.sirenOsc) {
      this.sirenTimer -= dt;
      if (this.sirenTimer <= 0) {
        this.sirenHigh = !this.sirenHigh;
        this.sirenOsc.frequency.setTargetAtTime(this.sirenHigh ? 960 : 770, this.ctx.currentTime, 0.015);
        this.sirenTimer = 0.42;
      }
    }
  }

  _playLiquidBubble(intensity, minFreq, maxFreq, maxVol) {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    const startF = minFreq + Math.random() * (maxFreq - minFreq);
    const dur = 0.022 + Math.random() * 0.026;
    const vol = maxVol * intensity * (0.45 + Math.random() * 0.55);

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * (1.28 + Math.random() * 0.28), now + dur);

    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(vol, now + dur * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.005);
  }

  // 雫の着水音（自然で柔らかい水滴音）
  playDrop(mode = 'titration') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastDropTime < 0.045) return;
    this.lastDropTime = now;

    const isReagent = mode === 'reagent';
    const base = isReagent ? 460 + Math.random() * 130 : 560 + Math.random() * 110;
    const rise = isReagent ? 1.42 : 1.58;
    const dur = isReagent ? 0.036 : 0.046;
    const vol = isReagent ? 0.065 : 0.095;

    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * rise, now + dur);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + dur + 0.008);

    // ごく短い水面の跳ねノイズ
    const nSrc = this.ctx.createBufferSource();
    nSrc.buffer = this.pinkBuffer;
    const nFilter = this.ctx.createBiquadFilter();
    nFilter.type = 'bandpass';
    nFilter.frequency.value = isReagent ? 1100 : 1400;
    nFilter.Q.value = 1.6;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(vol * 0.35, now);
    nGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.018);

    nSrc.connect(nFilter);
    nFilter.connect(nGain);
    nGain.connect(this.masterGain);
    nSrc.start(now);
    nSrc.stop(now + 0.022);
  }

  // 試薬瓶の蓋を開け閉めする音
  playCap(isOpening) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    // 1) 回す摩擦音（キュッ）
    const rubSrc = this.ctx.createBufferSource();
    rubSrc.buffer = this.pinkBuffer;
    const rubFilter = this.ctx.createBiquadFilter();
    rubFilter.type = 'bandpass';
    rubFilter.frequency.setValueAtTime(isOpening ? 900 : 1250, now);
    rubFilter.frequency.exponentialRampToValueAtTime(isOpening ? 1450 : 780, now + 0.065);
    rubFilter.Q.value = 3.2;

    const rubGain = this.ctx.createGain();
    rubGain.gain.setValueAtTime(0.001, now);
    rubGain.gain.linearRampToValueAtTime(0.09, now + 0.015);
    rubGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

    rubSrc.connect(rubFilter);
    rubFilter.connect(rubGain);
    rubGain.connect(this.masterGain);
    rubSrc.start(now);
    rubSrc.stop(now + 0.075);

    // 2) 開く「ポン」／閉まる「コッ」
    const popTime = now + 0.055;
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    if (isOpening) {
      osc.frequency.setValueAtTime(240, popTime);
      osc.frequency.exponentialRampToValueAtTime(480, popTime + 0.045);
    } else {
      osc.frequency.setValueAtTime(340, popTime);
      osc.frequency.exponentialRampToValueAtTime(140, popTime + 0.05);
    }
    oscGain.gain.setValueAtTime(0.001, popTime);
    oscGain.gain.linearRampToValueAtTime(0.11, popTime + 0.006);
    oscGain.gain.exponentialRampToValueAtTime(0.001, popTime + 0.06);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(popTime);
    osc.stop(popTime + 0.065);
  }

  // スポイトをガラスホルダーに戻す音（カラン）
  playDropperReturn() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const hits = [
      { delay: 0, freqs: [2650, 3920], vol: 0.055, dur: 0.065 },
      { delay: 0.058, freqs: [2980, 4340], vol: 0.038, dur: 0.055 }
    ];
    for (const h of hits) {
      const t = now + h.delay;
      for (const f of h.freqs) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f * (0.98 + Math.random() * 0.04), t);
        gain.gain.setValueAtTime(h.vol, t);
        gain.gain.exponentialRampToValueAtTime(0.0008, t + h.dur);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + h.dur + 0.01);
      }
    }
  }

  // スポイトで吸い取る軽い音
  playDropperSuck() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.pinkBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 0.14);
    filter.Q.value = 2.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.17);

    this._playLiquidBubble(0.7, 360, 560, 0.035);
  }

  // 振り混ぜ音（チャプチャプ）
  playSwirl() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 4; i++) {
      const t = now + i * 0.17;
      const src = this.ctx.createBufferSource();
      src.buffer = this.pinkBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(460 + (i % 2) * 140, t);
      filter.frequency.exponentialRampToValueAtTime(920, t + 0.12);
      filter.Q.value = 2.4;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      src.start(t);
      src.stop(t + 0.15);
    }
  }

  // ガラス接触音（カチャン／コン）
  playGlassClink(kind = 'normal') {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const freqs =
      kind === 'light'
        ? [2850, 4120]
        : kind === 'heavy'
          ? [1780, 2740]
          : [2280, 3460];
    const vol = kind === 'light' ? 0.055 : kind === 'heavy' ? 0.095 : 0.075;
    const dur = kind === 'heavy' ? 0.105 : 0.07;

    for (const f of freqs) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * (0.97 + Math.random() * 0.06), now);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    }
  }

  // 足音（コツ・コツ）
  playFootstep(volume = 0.8) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340 + Math.random() * 90;
    filter.Q.value = 1.8;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.10 * volume, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.075);
  }

  // 先生の足音（革靴っぽく少し硬め）
  playTeacherStep() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 620 + Math.random() * 110;
    filter.Q.value = 2.4;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.13, now + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.065);
  }

  // 先生の警告音（ビシッ／低いブザー）
  playWarning() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const tones = [
      { f: 215, start: 0, dur: 0.14 },
      { f: 162, start: 0.12, dur: 0.24 }
    ];
    for (const t of tones) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(t.f, now + t.start);
      filter.type = 'lowpass';
      filter.frequency.value = 780;

      gain.gain.setValueAtTime(0.001, now + t.start);
      gain.gain.linearRampToValueAtTime(0.14, now + t.start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t.start + t.dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur + 0.02);
    }
  }

  // 評価シートの判子音（ポンッ）
  playStamp(passed = true) {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(passed ? 190 : 135, now);
    osc.frequency.exponentialRampToValueAtTime(passed ? 68 : 48, now + 0.11);

    oscGain.gain.setValueAtTime(0.26, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.15);

    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.15, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);

    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.masterGain);
   src.start(now);
    src.stop(now + 0.055);
  }

  // ビーカーの液がバッシャーンとかかる音
  playSplash() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1900, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.28);
    filter.Q.value = 1.1;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.32);

    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.exponentialRampToValueAtTime(54, now + 0.09);
    oscGain.gain.setValueAtTime(0.18, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(oscGain);
    oscGain.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.12);

    for (let i = 0; i < 3; i++) {
      setTimeout(() => this.playDrop('titration'), 65 + i * 55);
    }
  }

  // 「ぎゃあああ！」風のコミカルな絶叫
  playScream() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime + 0.05;
    const dur = 0.78;

    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(360, now);
    osc.frequency.exponentialRampToValueAtTime(760, now + 0.10);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.42);
    osc.frequency.exponentialRampToValueAtTime(480, now + dur);

    const lfo = this.ctx.createOscillator();
    lfo.frequency.value = 17;
    const lfoGain = this.ctx.createGain();
    lfoGain.gain.value = 26;
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);

    const formant = this.ctx.createBiquadFilter();
    formant.type = 'bandpass';
    formant.frequency.setValueAtTime(980, now);
    formant.frequency.exponentialRampToValueAtTime(1480, now + 0.14);
    formant.frequency.exponentialRampToValueAtTime(1060, now + dur);
    formant.Q.value = 3.2;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.04);
    gain.gain.setValueAtTime(0.10, now + 0.36);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + dur);

    osc.connect(formant);
    formant.connect(gain);
    gain.connect(this.masterGain);

    osc.start(now);
    lfo.start(now);
    osc.stop(now + dur + 0.03);
    lfo.stop(now + dur + 0.03);
  }

  // パトカーサイレンの強さ（0 で停止、0〜1 で音量）
  setSiren(level) {
    const clamped = Math.max(0, Math.min(1, level));
    const wasActive = this.sirenActive;
    this.sirenActive = clamped > 0.01;
    if (!this.ctx || !this.sirenGain || !this.sirenOsc) return;
    const now = this.ctx.currentTime;
    if (this.sirenActive && !wasActive) {
      this.sirenHigh = true;
      this.sirenTimer = 0.42;
      this.sirenOsc.frequency.setValueAtTime(960, now);
    }
    this.sirenGain.gain.setTargetAtTime(clamped * 0.085, now, 0.14);
  }

  // 手錠をかける音（カチャッ・カチャッ）
  playHandcuffs() {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const clicks = [0, 0.075, 0.155, 0.25];
    for (let i = 0; i < clicks.length; i++) {
      const t = now + clicks[i];
      const freqs = i === 3 ? [2400, 3900, 5600] : [2900, 4600, 6200];
      for (const f of freqs) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(f + Math.random() * 140, t);
        gain.gain.setValueAtTime(i === 3 ? 0.055 : 0.038, t);
        gain.gain.exponentialRampToValueAtTime(0.0006, t + 0.042);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(t);
        osc.stop(t + 0.05);
      }
    }
  }
}

export const labSound = new LabSoundEngine();